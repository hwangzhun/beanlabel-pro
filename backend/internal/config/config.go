// Package config 解析运行期配置：端口、目录、日志级别。
package config

import (
	"flag"
	"os"
	"path/filepath"
	"strings"
)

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
	// SiliconflowAPIKey 硅基流动 API Key，仅存服务端，绝不下发到前端。
	SiliconflowAPIKey string
	// SiliconflowBaseURL 硅基流动 API 地址，测试可指向本地 mock。
	SiliconflowBaseURL string
}

// Load 读取命令行与环境变量。优先级：命令行 > 环境变量 > 默认值。
func Load() *Config {
	rootFlag := flag.String("root", defaultRoot(), "项目根目录，需包含 data/ dist/ public/")
	flag.Parse()

	root, err := filepath.Abs(*rootFlag)
	if err != nil {
		root = *rootFlag
	}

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

	return &Config{
		Root:              root,
		Port:              port,
		LogLevel:          level,
		DataDir:           dataDir,
		TemplatesFile:     filepath.Join(dataDir, "templates.json"),
		HistoryFile:       filepath.Join(logDir, "print-history.json"),
		LogDir:            logDir,
		DistDir:           filepath.Join(root, "dist"),
		PublicDir:         filepath.Join(root, "public"),
		AdminPassword:     adminPassword,
		CORSOrigins:       splitCSV(os.Getenv("CORS_ORIGINS")),
		SiliconflowAPIKey: strings.TrimSpace(os.Getenv("SILICONFLOW_API_KEY")),
		SiliconflowBaseURL: strings.TrimSpace(defaultString(
			os.Getenv("SILICONFLOW_BASE_URL"), "https://api.siliconflow.cn/v1")),
	}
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
