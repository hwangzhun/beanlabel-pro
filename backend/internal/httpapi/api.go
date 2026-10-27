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
}

// New 组装路由并套上 CORS 与访问日志中间件。
func New(cfg *config.Config, log *logging.Logger, templates *store.Templates, history *store.History) http.Handler {
	api := &API{cfg: cfg, log: log, templates: templates, history: history, sessions: newSessionStore()}

	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/health", api.health)
	mux.HandleFunc("POST /api/auth/login", api.login)
	mux.HandleFunc("POST /api/ai/flavor", api.withAuth(api.flavorAI))
	mux.HandleFunc("POST /api/ai/name", api.withAuth(api.nameAI))
	mux.HandleFunc("GET /api/templates", api.listTemplates)
	mux.HandleFunc("POST /api/templates", api.withAuth(api.saveTemplate))
	mux.HandleFunc("GET /api/templates/{id}", api.getTemplate)
	mux.HandleFunc("DELETE /api/templates/{id}", api.withAuth(api.deleteTemplate))
	mux.HandleFunc("GET /api/print-history", api.printHistory)
	mux.HandleFunc("GET /api/print-stats", api.printStats)
	mux.HandleFunc("/api/export-pdf", api.exportPDFRetired)
	mux.HandleFunc("/api/", api.apiNotFound)

	mux.Handle("/public/", http.StripPrefix("/public/", staticDir(cfg.PublicDir)))
	mux.Handle("/", spaHandler{dist: cfg.DistDir, public: cfg.PublicDir})

	return api.withCORS(api.withAccessLog(mux))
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
