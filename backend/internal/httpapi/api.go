// Package httpapi 提供 HTTP 路由、中间件与静态资源托管。
package httpapi

import (
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
	"time"

	"beanlabel/backend/internal/config"
	"beanlabel/backend/internal/logging"
	"beanlabel/backend/internal/store"
)

// maxBodyBytes 请求体上限，模板对象通常只有几 KB。
const maxBodyBytes = 1 << 20

// API 聚合各依赖，方法即 HTTP 处理器。
type API struct {
	cfg       *config.Config
	log       *logging.Logger
	templates *store.Templates
	history   *store.History
	sessions  *sessionStore

	// 限流与防滥用。各字段为 nil 表示对应档位未启用（阈值为 0）。
	ipResolver  *ipResolver
	aiLimit     *limiter
	aiBudget    *dailyBudget
	aiSlots     chan struct{}
	loginGuard  *loginGuard
	globalLimit *limiter
	rlLog       *throttledLog
}

// New 组装路由并套上 CORS、访问日志与限流中间件。
func New(cfg *config.Config, log *logging.Logger, templates *store.Templates, history *store.History) http.Handler {
	api := &API{
		cfg:         cfg,
		log:         log,
		templates:   templates,
		history:     history,
		sessions:    newSessionStore(),
		ipResolver:  newIPResolver(cfg.TrustedProxies, log),
		aiLimit:     newLimiter(cfg.AIIPLimitPerMinute),
		aiBudget:    newDailyBudget(cfg.AIDailyBudget, cfg.AIBudgetTZ, log),
		loginGuard:  newLoginGuard(cfg.LoginMaxFailures, time.Duration(cfg.LoginLockSeconds)*time.Second, cfg.LoginGlobalMaxFailures),
		globalLimit: newLimiter(cfg.GlobalRatePerMinute),
		rlLog:       newThrottledLog(),
	}
	if cfg.AIMaxConcurrency > 0 {
		api.aiSlots = make(chan struct{}, cfg.AIMaxConcurrency)
	}
	api.logRateLimitConfig()

	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/health", api.health)
	mux.HandleFunc("POST /api/auth/login", api.withLoginLimit(api.login))
	mux.HandleFunc("POST /api/ai/flavor", api.withAuth(api.withAISlot(api.withAIRateLimit(api.flavorAI))))
	mux.HandleFunc("POST /api/ai/name", api.withAuth(api.withAISlot(api.withAIRateLimit(api.nameAI))))
	// 模板读接口保持公开：打印台 #/print 免登录，依赖它拉取标签库。
	mux.HandleFunc("GET /api/templates", api.listTemplates)
	mux.HandleFunc("POST /api/templates", api.withAuth(api.saveTemplate))
	mux.HandleFunc("GET /api/templates/{id}", api.getTemplate)
	mux.HandleFunc("DELETE /api/templates/{id}", api.withAuth(api.deleteTemplate))
	// 打印历史与统计属于运营数据，打印台不使用，收紧为需登录。
	mux.HandleFunc("GET /api/print-history", api.withAuth(api.printHistory))
	mux.HandleFunc("GET /api/print-stats", api.withAuth(api.printStats))
	mux.HandleFunc("/api/export-pdf", api.exportPDFRetired)
	mux.HandleFunc("/api/", api.apiNotFound)

	mux.Handle("/public/", http.StripPrefix("/public/", staticDir(cfg.PublicDir)))
	mux.Handle("/", spaHandler{dist: cfg.DistDir, public: cfg.PublicDir})

	// 中间件由外到内：CORS → 访问日志 → 全局兜底限流 → 路由级限流 → 处理器。
	// CORS 在最外层，预检 OPTIONS 直接 204 返回，不参与限流；
	// 访问日志包住全局限流，429 才能以 status=429 落进日志。
	var handler http.Handler = mux
	handler = api.withGlobalLimit(handler)
	handler = api.withAccessLog(handler)
	return api.withCORS(handler)
}

// logRateLimitConfig 在启动时回显限流配置，并对关闭的档位给出显式告警。
func (a *API) logRateLimitConfig() {
	if a.log == nil {
		return
	}
	a.log.Info("限流配置已加载", map[string]any{
		"ai_ip_per_min":      a.cfg.AIIPLimitPerMinute,
		"ai_daily_budget":    a.cfg.AIDailyBudget,
		"ai_max_concurrency": a.cfg.AIMaxConcurrency,
		"login_max_failures": a.cfg.LoginMaxFailures,
		"login_lock_seconds": a.cfg.LoginLockSeconds,
		"login_global_max":   a.cfg.LoginGlobalMaxFailures,
		"global_per_min":     a.cfg.GlobalRatePerMinute,
		"trusted_proxies":    a.cfg.TrustedProxies,
		"budget_tz":          a.aiBudget.tzName(),
		"budget_reset_at":    a.aiBudget.resetAtLabel(),
	})

	disabled := []struct {
		name  string
		value int
	}{
		{"AI_RATE_LIMIT_PER_MIN", a.cfg.AIIPLimitPerMinute},
		{"AI_DAILY_BUDGET", a.cfg.AIDailyBudget},
		{"AI_MAX_CONCURRENCY", a.cfg.AIMaxConcurrency},
		{"LOGIN_MAX_FAILURES", a.cfg.LoginMaxFailures},
		{"GLOBAL_RATE_LIMIT_PER_MIN", a.cfg.GlobalRatePerMinute},
	}
	for _, d := range disabled {
		if d.value <= 0 {
			a.log.Warn("限流档位未启用，存在被滥用风险", map[string]any{"env": d.name})
		}
	}
}

func (a *API) health(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

func (a *API) apiNotFound(w http.ResponseWriter, _ *http.Request) {
	writeError(w, http.StatusNotFound, "接口不存在")
}

// withCORS 仅对白名单内的 Origin 回显 CORS 头；默认白名单为空（同源部署，不设 CORS 头）。
func (a *API) withCORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if origin != "" && a.corsAllowed(origin) {
			header := w.Header()
			header.Set("Access-Control-Allow-Origin", origin)
			header.Add("Vary", "Origin")
			header.Set("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS")
			if requested := r.Header.Get("Access-Control-Request-Headers"); requested != "" {
				header.Set("Access-Control-Allow-Headers", requested)
			}
		}
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

// corsAllowed 判断 Origin 是否命中白名单；通配 "*" 显式表示允许任意来源。
func (a *API) corsAllowed(origin string) bool {
	for _, allowed := range a.cfg.CORSOrigins {
		if allowed == "*" || allowed == origin {
			return true
		}
	}
	return false
}

// withAccessLog 记录 /api 请求的状态码与耗时。
func (a *API) withAccessLog(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		recorder := &statusRecorder{ResponseWriter: w}
		next.ServeHTTP(recorder, r)

		if strings.HasPrefix(r.URL.Path, "/api") {
			status := recorder.status
			if status == 0 {
				status = http.StatusOK
			}
			a.log.Info(r.Method+" "+r.URL.Path, map[string]any{
				"status":   status,
				"duration": formatDuration(time.Since(start)),
			})
		}
	})
}

// withGlobalLimit 全局兜底限流：只覆盖 /api，并豁免有独立配额的接口。
// 放在访问日志内层，这样被拒的请求也能以 status=429 记入日志。
func (a *API) withGlobalLimit(next http.Handler) http.Handler {
	if a.globalLimit == nil {
		return next
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.URL.Path, "/api") || globalLimitExempt(r.URL.Path) {
			next.ServeHTTP(w, r)
			return
		}
		key, _ := a.ipResolver.clientIP(r)
		if ok, retry, _ := a.globalLimit.allow(key); !ok {
			a.warnRateLimited("global", r, key, retry)
			writeRateLimited(w, "请求过于频繁，请稍后再试", "rate_limited",
				retry, a.cfg.GlobalRatePerMinute, 0, time.Now().Add(retry))
			return
		}
		next.ServeHTTP(w, r)
	})
}

// globalLimitExempt 豁免有独立配额的接口，避免被兜底配额二次扣减。
func globalLimitExempt(path string) bool {
	return path == "/api/health" ||
		path == "/api/auth/login" ||
		strings.HasPrefix(path, "/api/ai/")
}

// withAIRateLimit AI 接口限流：先扣 IP 分钟配额，再扣全站每日预算。
// 必须位于 withAuth 内层，未授权请求不消耗任何额度。
func (a *API) withAIRateLimit(next http.HandlerFunc) http.HandlerFunc {
	if a.aiLimit == nil && a.aiBudget == nil {
		return next
	}
	return func(w http.ResponseWriter, r *http.Request) {
		key, _ := a.ipResolver.clientIP(r)

		if a.aiLimit != nil {
			ok, retry, remaining := a.aiLimit.allow(key)
			if !ok {
				a.warnRateLimited("ai_ip", r, key, retry)
				writeRateLimited(w, "AI 调用过于频繁，请稍后再试", "ai_rate_limited",
					retry, a.cfg.AIIPLimitPerMinute, 0, time.Now().Add(retry))
				return
			}
			// 成功路径也回显配额，便于在浏览器里观察是否逼近阈值。
			w.Header().Set("X-RateLimit-Limit", strconv.Itoa(a.cfg.AIIPLimitPerMinute))
			w.Header().Set("X-RateLimit-Remaining", strconv.Itoa(remaining))
		}

		if a.aiBudget != nil {
			ok, retry, remaining := a.aiBudget.take()
			if !ok {
				a.warnRateLimited("ai_daily", r, key, retry)
				writeRateLimited(w, "今日 AI 调用额度已用完，请明天再试", "ai_daily_budget_exhausted",
					retry, a.cfg.AIDailyBudget, 0, a.aiBudget.resetAt())
				return
			}
			w.Header().Set("X-AI-Daily-Remaining", strconv.Itoa(remaining))
		}

		next(w, r)
	}
}

// withAISlot AI 并发闸门：同时在飞的外呼不超过配置上限。
// 超限立即 429 而不排队——排队会把前端 30s 超时顶爆，用户看到的是「超时」而非「繁忙」。
func (a *API) withAISlot(next http.HandlerFunc) http.HandlerFunc {
	if a.aiSlots == nil {
		return next
	}
	return func(w http.ResponseWriter, r *http.Request) {
		select {
		case a.aiSlots <- struct{}{}:
			defer func() { <-a.aiSlots }()
			next(w, r)
		default:
			retry := 2 * time.Second
			a.warnRateLimited("ai_busy", r, "", retry)
			writeRateLimited(w, "AI 服务繁忙，请稍后重试", "ai_busy",
				retry, a.cfg.AIMaxConcurrency, 0, time.Now().Add(retry))
		}
	}
}

// withLoginLimit 登录防爆破：锁定检查在密码校验之前；通过响应码区分成败——
// 401 计入失败次数（响应体仍是统一的「密码错误」，不泄露剩余次数），200 清零。
func (a *API) withLoginLimit(next http.HandlerFunc) http.HandlerFunc {
	if a.loginGuard == nil {
		return next
	}
	return func(w http.ResponseWriter, r *http.Request) {
		key, _ := a.ipResolver.clientIP(r)

		if locked, retry := a.loginGuard.locked(key); locked {
			a.warnRateLimited("login", r, key, retry)
			writeRateLimited(w, "登录尝试过于频繁，请稍后再试", "login_locked",
				retry, 0, 0, time.Now().Add(retry))
			return
		}
		// 全站失败速率过高（疑似撞库）时统一加延迟：只拖慢，不阻断管理员。
		if a.loginGuard.overloaded() {
			time.Sleep(500 * time.Millisecond)
		}

		rec := &statusRecorder{ResponseWriter: w}
		next(rec, r)
		switch rec.status {
		case http.StatusOK:
			a.loginGuard.succeed(key)
		case http.StatusUnauthorized:
			if locked, retry := a.loginGuard.fail(key); locked {
				a.warnRateLimited("login", r, key, retry)
			}
		}
	}
}

// formatDuration 输出便于阅读的耗时，避免亚毫秒请求全部显示为 0s。
func formatDuration(d time.Duration) string {
	switch {
	case d < time.Millisecond:
		return strconv.FormatFloat(float64(d.Microseconds())/1000, 'f', 2, 64) + "ms"
	case d < time.Second:
		return strconv.FormatInt(d.Milliseconds(), 10) + "ms"
	default:
		return strconv.FormatFloat(d.Seconds(), 'f', 2, 64) + "s"
	}
}

type statusRecorder struct {
	http.ResponseWriter
	status int
}

func (s *statusRecorder) WriteHeader(code int) {
	if s.status == 0 {
		s.status = code
	}
	s.ResponseWriter.WriteHeader(code)
}

func (s *statusRecorder) Write(p []byte) (int, error) {
	if s.status == 0 {
		s.status = http.StatusOK
	}
	return s.ResponseWriter.Write(p)
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

// writeRawJSON 直接写出已编码的 JSON 字节。
// 不能用 writeJSON 传 []byte：encoding/json 会把 []byte 编成 base64 字符串。
func writeRawJSON(w http.ResponseWriter, status int, body []byte) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_, _ = w.Write(body)
}

func writeError(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]string{"error": message})
}
