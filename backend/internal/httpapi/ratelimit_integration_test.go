package httpapi_test

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"beanlabel/backend/internal/config"
)

// doWithHeaders 与 doAuthed 类似，但保留响应对象以便断言响应头。
func (e *testEnv) doWithHeaders(t *testing.T, method, path, body string, authed bool) (*http.Response, string) {
	t.Helper()
	var reader io.Reader
	if body != "" {
		reader = strings.NewReader(body)
	}
	req, err := http.NewRequest(method, e.server.URL+path, reader)
	if err != nil {
		t.Fatalf("构造请求失败: %v", err)
	}
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	if authed {
		req.Header.Set("Authorization", "Bearer "+e.token)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("请求失败: %v", err)
	}
	defer resp.Body.Close()
	payload, err := io.ReadAll(resp.Body)
	if err != nil {
		t.Fatalf("读取响应失败: %v", err)
	}
	return resp, string(payload)
}

// rateLimitBody 解析 429 响应体。
type rateLimitResp struct {
	Error      string `json:"error"`
	Code       string `json:"code"`
	RetryAfter int    `json:"retryAfter"`
}

func decodeRateLimit(t *testing.T, body string) rateLimitResp {
	t.Helper()
	var out rateLimitResp
	if err := json.Unmarshal([]byte(body), &out); err != nil {
		t.Fatalf("429 响应体应为合法 JSON: %v %s", err, body)
	}
	return out
}

func TestAIRateLimit(t *testing.T) {
	env := newTestEnvConfig(t, testAdminPassword, func(c *config.Config) {
		c.AIIPLimitPerMinute = 2
	})

	// 未配置 AI_API_KEY 时上游未调用，处理器返回 502；限流按请求次数扣减。
	for i := 0; i < 2; i++ {
		status, body := env.doAuthed(t, http.MethodPost, "/api/ai/flavor", `{"text":"柑橘"}`)
		if status != http.StatusBadGateway {
			t.Fatalf("第 %d 次应进入处理器（502），实际 %d %s", i+1, status, body)
		}
	}

	resp, body := env.doWithHeaders(t, http.MethodPost, "/api/ai/flavor", `{"text":"柑橘"}`, true)
	if resp.StatusCode != http.StatusTooManyRequests {
		t.Fatalf("超出每分钟配额应 429，实际 %d %s", resp.StatusCode, body)
	}
	if got := resp.Header.Get("Retry-After"); got == "" {
		t.Fatal("429 响应缺少 Retry-After")
	}
	if got := resp.Header.Get("X-RateLimit-Remaining"); got != "0" {
		t.Fatalf("429 的 X-RateLimit-Remaining 应为 0，实际 %q", got)
	}
	if parsed := decodeRateLimit(t, body); parsed.Code != "ai_rate_limited" || parsed.RetryAfter < 1 {
		t.Fatalf("429 响应体异常: %s", body)
	}
}

func TestAIUnauthorizedDoesNotConsumeQuota(t *testing.T) {
	env := newTestEnvConfig(t, testAdminPassword, func(c *config.Config) {
		c.AIIPLimitPerMinute = 1
	})

	// 未授权请求应在 withAuth 处被拦下，不扣减 AI 配额。
	if status, _ := env.do(t, http.MethodPost, "/api/ai/flavor", `{"text":"柑橘"}`); status != http.StatusUnauthorized {
		t.Fatalf("未授权应 401，实际 %d", status)
	}
	status, body := env.doAuthed(t, http.MethodPost, "/api/ai/flavor", `{"text":"柑橘"}`)
	if status == http.StatusTooManyRequests {
		t.Fatalf("401 不应消耗配额，带 token 的首次请求不该被限流: %s", body)
	}
	if status != http.StatusBadGateway {
		t.Fatalf("应进入处理器并因缺少 Key 返回 502，实际 %d %s", status, body)
	}
}

func TestAIDailyBudget(t *testing.T) {
	env := newTestEnvConfig(t, testAdminPassword, func(c *config.Config) {
		c.AIDailyBudget = 2
		c.AIBudgetTZ = "UTC"
	})

	for i := 0; i < 2; i++ {
		if status, body := env.doAuthed(t, http.MethodPost, "/api/ai/name", `{"nameCnPrefix":"浅烘"}`); status != http.StatusBadGateway {
			t.Fatalf("第 %d 次应进入处理器（502），实际 %d %s", i+1, status, body)
		}
	}

	resp, body := env.doWithHeaders(t, http.MethodPost, "/api/ai/name", `{"nameCnPrefix":"浅烘"}`, true)
	if resp.StatusCode != http.StatusTooManyRequests {
		t.Fatalf("每日预算用尽应 429，实际 %d %s", resp.StatusCode, body)
	}
	parsed := decodeRateLimit(t, body)
	if parsed.Code != "ai_daily_budget_exhausted" {
		t.Fatalf("code 应为 ai_daily_budget_exhausted，实际 %s", body)
	}
	if resp.Header.Get("X-RateLimit-Reset") == "" {
		t.Fatal("每日预算 429 应返回 X-RateLimit-Reset")
	}
}

// mockAIUpstream 起一个假的大模型服务：收到请求后阻塞到 release 关闭再返回合法结果。
func mockAIUpstream(t *testing.T, release <-chan struct{}, hits *int32) *httptest.Server {
	t.Helper()
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(hits, 1)
		if release != nil {
			<-release
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"choices":[{"message":{"content":"中文描述：柑橘、花香\n英文描述：Citrus, Floral"}}],"usage":{"total_tokens":42}}`))
	}))
	t.Cleanup(upstream.Close)
	return upstream
}

func TestAIConcurrencyGate(t *testing.T) {
	var hits int32
	release := make(chan struct{})
	upstream := mockAIUpstream(t, release, &hits)

	env := newTestEnvConfig(t, testAdminPassword, func(c *config.Config) {
		c.AIMaxConcurrency = 1
		c.AIAPIKey = "test-key"
		c.AIBaseURL = upstream.URL
		c.AIModel = "test-model"
	})
	// 无论并发结果如何，200ms 后放行上游，避免测试挂死。
	go func() {
		time.Sleep(200 * time.Millisecond)
		close(release)
	}()

	type result struct {
		status int
		body   string
	}
	results := make(chan result, 2)
	var wg sync.WaitGroup
	for i := 0; i < 2; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			req, err := http.NewRequest(http.MethodPost, env.server.URL+"/api/ai/flavor",
				strings.NewReader(`{"text":"柑橘"}`))
			if err != nil {
				results <- result{status: -1, body: err.Error()}
				return
			}
			req.Header.Set("Content-Type", "application/json")
			req.Header.Set("Authorization", "Bearer "+env.token)
			resp, err := http.DefaultClient.Do(req)
			if err != nil {
				results <- result{status: -1, body: err.Error()}
				return
			}
			defer resp.Body.Close()
			payload, _ := io.ReadAll(resp.Body)
			results <- result{status: resp.StatusCode, body: string(payload)}
		}()
	}
	wg.Wait()
	close(results)

	total, ok, busy := 0, 0, 0
	for r := range results {
		total++
		switch r.status {
		case http.StatusOK:
			ok++
		case http.StatusTooManyRequests:
			if decodeRateLimit(t, r.body).Code != "ai_busy" {
				t.Fatalf("并发被拒的 code 应为 ai_busy，实际 %s", r.body)
			}
			busy++
		}
	}
	if total != 2 || ok != 1 || busy != 1 {
		t.Fatalf("期望 1 个成功 + 1 个 ai_busy，实际 ok=%d busy=%d total=%d", ok, busy, total)
	}
	if got := atomic.LoadInt32(&hits); got != 1 {
		t.Fatalf("并发闸门应只放行 1 次上游调用，实际 %d", got)
	}
}

func TestAIRateLimitHeadersOnSuccess(t *testing.T) {
	var hits int32
	upstream := mockAIUpstream(t, nil, &hits)
	env := newTestEnvConfig(t, testAdminPassword, func(c *config.Config) {
		c.AIIPLimitPerMinute = 5
		c.AIDailyBudget = 10
		c.AIAPIKey = "test-key"
		c.AIBaseURL = upstream.URL
		c.AIModel = "test-model"
	})

	resp, body := env.doWithHeaders(t, http.MethodPost, "/api/ai/flavor", `{"text":"柑橘"}`, true)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("应成功，实际 %d %s", resp.StatusCode, body)
	}
	if got := resp.Header.Get("X-RateLimit-Remaining"); got != "4" {
		t.Fatalf("X-RateLimit-Remaining 应为 4，实际 %q", got)
	}
	if got := resp.Header.Get("X-AI-Daily-Remaining"); got != "9" {
		t.Fatalf("X-AI-Daily-Remaining 应为 9，实际 %q", got)
	}
}

func TestLoginLockout(t *testing.T) {
	const password = "correct-pass"
	env := newTestEnvConfig(t, password, func(c *config.Config) {
		c.LoginMaxFailures = 3
		c.LoginLockSeconds = 60
	})

	for i := 0; i < 3; i++ {
		if status, _ := env.do(t, http.MethodPost, "/api/auth/login", `{"password":"wrong"}`); status != http.StatusUnauthorized {
			t.Fatalf("第 %d 次错误密码应 401，实际 %d", i+1, status)
		}
	}

	// 锁定期间即使密码正确也必须 429，且响应体不能暴露「密码错误」这类信息。
	resp, body := env.doWithHeaders(t, http.MethodPost, "/api/auth/login", `{"password":"`+password+`"}`, false)
	if resp.StatusCode != http.StatusTooManyRequests {
		t.Fatalf("锁定期间应 429，实际 %d %s", resp.StatusCode, body)
	}
	if strings.Contains(body, "密码错误") {
		t.Fatalf("锁定响应不应泄露密码正确性: %s", body)
	}
	if parsed := decodeRateLimit(t, body); parsed.Code != "login_locked" || parsed.RetryAfter < 1 {
		t.Fatalf("锁定响应体异常: %s", body)
	}
}

func TestLoginSuccessResetsFailures(t *testing.T) {
	const password = "correct-pass"
	env := newTestEnvConfig(t, password, func(c *config.Config) {
		c.LoginMaxFailures = 3
		c.LoginLockSeconds = 60
	})

	for i := 0; i < 2; i++ {
		env.do(t, http.MethodPost, "/api/auth/login", `{"password":"wrong"}`)
	}
	if status, body := env.do(t, http.MethodPost, "/api/auth/login", `{"password":"`+password+`"}`); status != http.StatusOK {
		t.Fatalf("正确密码应登录成功，实际 %d %s", status, body)
	}
	// 计数已清零：再错 2 次仍未达阈值。
	for i := 0; i < 2; i++ {
		if status, _ := env.do(t, http.MethodPost, "/api/auth/login", `{"password":"wrong"}`); status != http.StatusUnauthorized {
			t.Fatalf("清零后第 %d 次错误应仍是 401", i+1)
		}
	}
	if status, body := env.do(t, http.MethodPost, "/api/auth/login", `{"password":"`+password+`"}`); status != http.StatusOK {
		t.Fatalf("未达阈值时应可正常登录，实际 %d %s", status, body)
	}
}

func TestPrintEndpointsRequireAuth(t *testing.T) {
	env := newTestEnv(t)
	for _, path := range []string{"/api/print-history", "/api/print-stats"} {
		if status, _ := env.do(t, http.MethodGet, path, ""); status != http.StatusUnauthorized {
			t.Fatalf("%s 未授权应 401，实际 %d", path, status)
		}
		if status, body := env.doAuthed(t, http.MethodGet, path, ""); status != http.StatusOK {
			t.Fatalf("%s 已授权应 200，实际 %d %s", path, status, body)
		}
	}
}

// TestTemplatesListStaysPublic 回归保护：打印台 #/print 免登录，依赖该接口公开。
func TestTemplatesListStaysPublic(t *testing.T) {
	env := newTestEnv(t)
	if status, body := env.do(t, http.MethodGet, "/api/templates", ""); status != http.StatusOK {
		t.Fatalf("GET /api/templates 应保持公开，实际 %d %s", status, body)
	}
}

func TestGlobalRateLimit(t *testing.T) {
	env := newTestEnvConfig(t, testAdminPassword, func(c *config.Config) {
		c.GlobalRatePerMinute = 3
	})

	for i := 0; i < 3; i++ {
		if status, body := env.do(t, http.MethodGet, "/api/templates", ""); status != http.StatusOK {
			t.Fatalf("第 %d 次应放行，实际 %d %s", i+1, status, body)
		}
	}
	resp, body := env.doWithHeaders(t, http.MethodGet, "/api/templates", "", false)
	if resp.StatusCode != http.StatusTooManyRequests {
		t.Fatalf("超出全局兜底配额应 429，实际 %d %s", resp.StatusCode, body)
	}
	if parsed := decodeRateLimit(t, body); parsed.Code != "rate_limited" {
		t.Fatalf("code 应为 rate_limited，实际 %s", body)
	}

	// 健康检查有独立豁免，不受兜底配额影响。
	for i := 0; i < 10; i++ {
		if status, _ := env.do(t, http.MethodGet, "/api/health", ""); status != http.StatusOK {
			t.Fatalf("健康检查应豁免限流，第 %d 次返回 %d", i+1, status)
		}
	}
}

func TestRateLimitDisabledByDefault(t *testing.T) {
	// 零值配置下所有档位关闭，重复请求不应触发 429（保护既有部署与测试）。
	env := newTestEnv(t)
	for i := 0; i < 20; i++ {
		if status, _ := env.do(t, http.MethodGet, "/api/templates", ""); status != http.StatusOK {
			t.Fatalf("未配置阈值时不应限流，第 %d 次返回 %d", i+1, status)
		}
	}
}
