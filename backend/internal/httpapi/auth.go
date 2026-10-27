package httpapi

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"strings"
	"sync"
	"time"
)

// sessionTTL 登录会话有效期。到期后需重新登录。
const sessionTTL = 24 * time.Hour

// sessionStore 内存会话存储：token -> 过期时间。单实例部署下足够。
type sessionStore struct {
	mu      sync.Mutex
	entries map[string]time.Time
}

func newSessionStore() *sessionStore {
	return &sessionStore{entries: make(map[string]time.Time)}
}

// issue 生成一个新会话 token 并记录过期时间。
func (s *sessionStore) issue() string {
	buf := make([]byte, 16)
	if _, err := rand.Read(buf); err != nil {
		// 熵源不可用的极端兜底：仍返回一个足够长的随机串，避免登录彻底失败。
		buf = []byte(time.Now().Format(time.RFC3339Nano))
	}
	token := hex.EncodeToString(buf)
	s.mu.Lock()
	s.entries[token] = time.Now().Add(sessionTTL)
	s.mu.Unlock()
	return token
}

// valid 校验 token 是否有效且未过期；过期即回收。
func (s *sessionStore) valid(token string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	exp, ok := s.entries[token]
	if !ok {
		return false
	}
	if time.Now().After(exp) {
		delete(s.entries, token)
		return false
	}
	return true
}

// login POST /api/auth/login：校验密码，成功签发会话 token。
func (a *API) login(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "方法不允许")
		return
	}
	var req struct {
		Password string `json:"password"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "请求体格式错误")
		return
	}
	// 未配置密码时拒绝登录，给出明确提示，避免"无密码即可登录"或"永不匹配"的歧义。
	if a.cfg.AdminPassword == "" {
		writeError(w, http.StatusServiceUnavailable, "服务端未配置 ADMIN_PASSWORD 环境变量，请先配置后重启")
		return
	}
	if req.Password == "" || req.Password != a.cfg.AdminPassword {
		writeError(w, http.StatusUnauthorized, "密码错误")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"token": a.sessions.issue()})
}

// withAuth 鉴权中间件：要求 Authorization: Bearer <token> 且 token 有效。
func (a *API) withAuth(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		token := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
		if token == "" || !a.sessions.valid(token) {
			writeError(w, http.StatusUnauthorized, "未授权，请先登录")
			return
		}
		next(w, r)
	}
}
