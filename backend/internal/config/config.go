// Package config 解析运行期配置：端口、目录、日志级别。
package config

import (
	"bufio"
	"flag"
	"net"
	"os"
	"path/filepath"
	"strconv"
	"strings"
)

// defaultTrustedProxies 默认只信任本机回环：线上 OpenResty/1Panel 与后端同机部署时，
// 转发头由本机代理写入，远端无法伪造。部署形态变化（如加 CDN）需显式调整该列表。
const defaultTrustedProxies = "127.0.0.1/32,::1/128"

// Config 保存服务运行所需的全部路径与参数。
type Config struct {
	Root          string // 项目根目录（含 data/ dist/ public/ logs/）
	Port          string
	LogLevel      string
	DataDir       string
	TemplatesFile string
	HistoryFile   string
	LogDir        string
	DistDir       string
	PublicDir     string
	// AdminPassword 管理页登录密码，仅从环境变量 ADMIN_PASSWORD 读取，不设默认值；为空则无法登录。
	AdminPassword string
	// CORSOrigins 允许跨源访问的 Origin 白名单；为空表示仅同源（不设 CORS 头）。
	CORSOrigins []string
	// AIAPIKey 大模型 API Key，仅存服务端，绝不下发到前端。
	AIAPIKey string
	// AIBaseURL 大模型 API 地址（OpenAI 兼容），测试可指向本地 mock。
	AIBaseURL string
	// AIModel 大模型名称，如 Qwen/Qwen3-8B、deepseek-chat。
	AIModel string

	// AIIPLimitPerMinute 单 IP 每分钟 AI 调用次数上限；0 或负数表示关闭该档限流。
	AIIPLimitPerMinute int
	// AIDailyBudget 全站每自然日 AI 调用总次数上限（成本保险丝）；0 表示关闭。
	AIDailyBudget int
	// AIMaxConcurrency 同时在飞的大模型外呼数量上限；0 表示不限制。
	AIMaxConcurrency int
	// AIBudgetTZ 每日预算的重置时区（IANA 名称，如 Asia/Shanghai）；空则用服务器本地时区。
	AIBudgetTZ string
	// LoginMaxFailures 同一 IP 连续登录失败多少次后锁定；0 表示关闭防爆破。
	LoginMaxFailures int
	// LoginLockSeconds 登录锁定时长（秒），仅在 LoginMaxFailures > 0 时生效。
	LoginLockSeconds int
	// LoginGlobalMaxFailures 统计窗口内全站登录失败总数超过该值时统一增加响应延迟；0 表示关闭。
	LoginGlobalMaxFailures int
	// GlobalRatePerMinute 其余 /api 接口的单 IP 兜底配额；0 表示关闭。
	GlobalRatePerMinute int
	// TrustedProxies 可信反向代理地址或 CIDR 网段，只有来自这些地址的请求才采信转发头。
	TrustedProxies []string
	// Warnings 配置解析期发现的问题，由 main 在日志初始化后统一输出。
	Warnings []string
}

// Load 读取命令行与环境变量。优先级：命令行 > 环境变量 > .env 文件 > 默认值。
func Load() *Config {
	rootFlag := flag.String("root", defaultRoot(), "项目根目录，需包含 data/ dist/ public/")
	flag.Parse()

	root, err := filepath.Abs(*rootFlag)
	if err != nil {
		root = *rootFlag
	}

	// 先加载 .env / .env.local：仅在环境变量尚未设置时才注入，绝不覆盖已存在的系统环境变量。
	loadDotEnv(root)

	dataDir := filepath.Join(root, "data")
	logDir := filepath.Join(root, "logs")

	port := strings.TrimSpace(os.Getenv("PORT"))
	if port == "" {
		port = "2001"
	}

	level := strings.TrimSpace(os.Getenv("LOG_LEVEL"))
	if level == "" {
		level = "info"
	}

	// 密码不设默认值，一律从环境变量读取；未配置时 AdminPassword 为空。
	adminPassword := strings.TrimSpace(os.Getenv("ADMIN_PASSWORD"))

	// 限流参数解析期收集的告警，最后随 Config 返回给 main 统一输出。
	var warnings []string

	cfg := &Config{
		Root:          root,
		Port:          port,
		LogLevel:      level,
		DataDir:       dataDir,
		TemplatesFile: filepath.Join(dataDir, "templates.json"),
		HistoryFile:   filepath.Join(logDir, "print-history.json"),
		LogDir:        logDir,
		DistDir:       filepath.Join(root, "dist"),
		PublicDir:     filepath.Join(root, "public"),
		AdminPassword: adminPassword,
		CORSOrigins:   splitCSV(os.Getenv("CORS_ORIGINS")),
		AIAPIKey:      strings.TrimSpace(os.Getenv("AI_API_KEY")),
		AIBaseURL: strings.TrimSpace(defaultString(
			os.Getenv("AI_BASE_URL"), "https://api.siliconflow.cn/v1")),
		AIModel: strings.TrimSpace(defaultString(
			os.Getenv("AI_MODEL"), "Qwen/Qwen3-8B")),

		AIIPLimitPerMinute:     intEnv(&warnings, "AI_RATE_LIMIT_PER_MIN", 10),
		AIDailyBudget:          intEnv(&warnings, "AI_DAILY_BUDGET", 300),
		AIMaxConcurrency:       intEnv(&warnings, "AI_MAX_CONCURRENCY", 4),
		AIBudgetTZ:             strings.TrimSpace(os.Getenv("AI_BUDGET_TZ")),
		LoginMaxFailures:       intEnv(&warnings, "LOGIN_MAX_FAILURES", 5),
		LoginLockSeconds:       intEnv(&warnings, "LOGIN_LOCK_SECONDS", 600),
		LoginGlobalMaxFailures: intEnv(&warnings, "LOGIN_GLOBAL_MAX_FAILURES", 60),
		GlobalRatePerMinute:    intEnv(&warnings, "GLOBAL_RATE_LIMIT_PER_MIN", 240),
		TrustedProxies: parseTrustedProxies(&warnings, splitCSV(defaultString(
			os.Getenv("TRUSTED_PROXIES"), defaultTrustedProxies))),
	}
	// 各字段解析完成后再赋值，避免结构体字面量的求值顺序影响告警收集。
	cfg.Warnings = warnings
	return cfg
}

// intEnv 读取整型环境变量：缺省用 fallback；非法值回退默认值并记告警；
// 负数一律按 0 处理，语义统一为「关闭该档限流」。
func intEnv(warnings *[]string, key string, fallback int) int {
	raw := strings.TrimSpace(os.Getenv(key))
	if raw == "" {
		return fallback
	}
	v, err := strconv.Atoi(raw)
	if err != nil {
		*warnings = append(*warnings, key+"="+raw+" 不是整数，已回退默认值 "+strconv.Itoa(fallback))
		return fallback
	}
	if v < 0 {
		*warnings = append(*warnings, key+" 为负数，按 0（关闭）处理")
		return 0
	}
	return v
}

// parseTrustedProxies 校验可信代理列表，剔除非法项与 "none"/"off" 占位符并记录告警。
// 返回空切片表示不采信任何转发头（等价于直接使用 TCP 对端地址）。
func parseTrustedProxies(warnings *[]string, raw []string) []string {
	out := make([]string, 0, len(raw))
	for _, item := range raw {
		v := strings.TrimSpace(item)
		switch {
		case v == "", v == "none", v == "off":
			continue
		}
		if ip := net.ParseIP(v); ip != nil {
			out = append(out, v)
			continue
		}
		if _, _, err := net.ParseCIDR(v); err == nil {
			out = append(out, v)
			continue
		}
		*warnings = append(*warnings, "TRUSTED_PROXIES 中的 "+v+" 既不是 IP 也不是 CIDR 网段，已忽略")
	}
	return out
}

func defaultString(value, fallback string) string {
	if strings.TrimSpace(value) == "" {
		return fallback
	}
	return strings.TrimSpace(value)
}

// splitCSV 按逗号切分并去除空白与空项，用于解析白名单类环境变量。
func splitCSV(raw string) []string {
	if strings.TrimSpace(raw) == "" {
		return nil
	}
	parts := strings.Split(raw, ",")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		if v := strings.TrimSpace(p); v != "" {
			out = append(out, v)
		}
	}
	return out
}

func defaultRoot() string {
	if v := strings.TrimSpace(os.Getenv("APP_ROOT")); v != "" {
		return v
	}
	wd, err := os.Getwd()
	if err != nil {
		return "."
	}
	return wd
}

// loadDotEnv 在 root 目录下依次加载 .env 与 .env.local，把键值注入进程环境变量。
// 规则：已存在的系统环境变量优先（不覆盖）；文件缺失则跳过；解析到非法行直接忽略。
func loadDotEnv(root string) {
	for _, name := range []string{".env", ".env.local"} {
		path := filepath.Join(root, name)
		f, err := os.Open(path)
		if err != nil {
			continue // 文件不存在或不可读，静默跳过
		}
		scanner := bufio.NewScanner(f)
		for scanner.Scan() {
			key, val, ok := parseEnvLine(scanner.Text())
			if !ok || key == "" {
				continue
			}
			// 仅当环境变量尚未设置时才注入，避免覆盖系统/命令行传入的值。
			if _, exists := os.LookupEnv(key); !exists {
				_ = os.Setenv(key, val)
			}
		}
		f.Close()
	}
}

// parseEnvLine 解析单行 KEY=VALUE。支持 # 注释与空行，返回 (key, value, ok)。
// 值中的首尾引号会被剥离；不含 '=' 的行视为无效。
func parseEnvLine(line string) (key, value string, ok bool) {
	line = strings.TrimSpace(line)
	if line == "" || strings.HasPrefix(line, "#") {
		return "", "", false
	}
	idx := strings.Index(line, "=")
	if idx <= 0 {
		return "", "", false
	}
	key = strings.TrimSpace(line[:idx])
	value = strings.TrimSpace(line[idx+1:])
	if key == "" {
		return "", "", false
	}
	// 剥离首尾成对引号（单引号或双引号）。
	if len(value) >= 2 {
		if (value[0] == '"' && value[len(value)-1] == '"') ||
			(value[0] == '\'' && value[len(value)-1] == '\'') {
			value = value[1 : len(value)-1]
		}
	}
	return key, value, true
}
