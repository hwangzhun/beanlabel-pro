package httpapi_test

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"beanlabel/backend/internal/config"
	"beanlabel/backend/internal/httpapi"
	"beanlabel/backend/internal/logging"
	"beanlabel/backend/internal/store"
)

type testEnv struct {
	server   *httptest.Server
	root     string
	token    string
	password string
}

const testAdminPassword = "test-pass"

func newTestEnv(t *testing.T) *testEnv {
	return newTestEnvWithPassword(t, testAdminPassword)
}

func newTestEnvWithPassword(t *testing.T, adminPassword string) *testEnv {
	return newTestEnvConfig(t, adminPassword, nil)
}

// newTestEnvConfig 与 newTestEnvWithPassword 相同，但允许在启动服务前调整配置，
// 用于构造需要非零限流阈值的场景（零值配置时所有限流档位默认关闭）。
func newTestEnvConfig(t *testing.T, adminPassword string, tweak func(*config.Config)) *testEnv {
	t.Helper()

	root := t.TempDir()
	mustMkdir(t, filepath.Join(root, "dist", "assets"))
	mustWrite(t, filepath.Join(root, "dist", "index.html"), "<html>spa-index</html>")
	mustWrite(t, filepath.Join(root, "dist", "assets", "app.js"), "console.log(1)")
	mustMkdir(t, filepath.Join(root, "public"))
	mustWrite(t, filepath.Join(root, "public", "logo.txt"), "logo-bytes")

	log, err := logging.New(filepath.Join(root, "logs"), "error")
	if err != nil {
		t.Fatalf("初始化日志失败: %v", err)
	}
	t.Cleanup(log.Close)

	templates, err := store.NewTemplates(filepath.Join(root, "data", "templates.json"), log)
	if err != nil {
		t.Fatalf("初始化模板存储失败: %v", err)
	}
	history := store.NewHistory(filepath.Join(root, "logs", "print-history.json"), log)

	cfg := &config.Config{
		Root:          root,
		Port:          "0",
		LogLevel:      "error",
		DataDir:       filepath.Join(root, "data"),
		TemplatesFile: filepath.Join(root, "data", "templates.json"),
		HistoryFile:   filepath.Join(root, "logs", "print-history.json"),
		LogDir:        filepath.Join(root, "logs"),
		DistDir:       filepath.Join(root, "dist"),
		PublicDir:     filepath.Join(root, "public"),
		AdminPassword: adminPassword,
		CORSOrigins:   []string{"http://allowed.example"},
	}
	if tweak != nil {
		tweak(cfg)
	}

	server := httptest.NewServer(httpapi.New(cfg, log, templates, history))
	t.Cleanup(server.Close)

	env := &testEnv{server: server, root: root, password: adminPassword}
	if adminPassword != "" {
		env.token = env.login(t)
	}
	return env
}

// login 通过 /api/auth/login 获取一个有效会话 token。
func (e *testEnv) login(t *testing.T) string {
	t.Helper()
	status, body := e.do(t, http.MethodPost, "/api/auth/login", `{"password":"`+e.password+`"}`)
	if status != http.StatusOK {
		t.Fatalf("登录失败: %d %s", status, body)
	}
	var resp struct {
		Token string `json:"token"`
	}
	if err := json.Unmarshal([]byte(body), &resp); err != nil || resp.Token == "" {
		t.Fatalf("登录响应无 token: %s", body)
	}
	return resp.Token
}

func mustMkdir(t *testing.T, dir string) {
	t.Helper()
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatalf("创建目录失败: %v", err)
	}
}

func mustWrite(t *testing.T, path, content string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatalf("创建目录失败: %v", err)
	}
	if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
		t.Fatalf("写入文件失败: %v", err)
	}
}

func (e *testEnv) do(t *testing.T, method, path, body string) (int, string) {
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
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("请求失败: %v", err)
	}
	defer resp.Body.Close()

	payload, err := io.ReadAll(resp.Body)
	if err != nil {
		t.Fatalf("读取响应失败: %v", err)
	}
	return resp.StatusCode, string(payload)
}

// doAuthed 与 do 相同，但附带鉴权 Authorization 头，用于写操作。
func (e *testEnv) doAuthed(t *testing.T, method, path, body string) (int, string) {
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
	req.Header.Set("Authorization", "Bearer "+e.token)
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("请求失败: %v", err)
	}
	defer resp.Body.Close()

	payload, err := io.ReadAll(resp.Body)
	if err != nil {
		t.Fatalf("读取响应失败: %v", err)
	}
	return resp.StatusCode, string(payload)
}

func TestHealth(t *testing.T) {
	env := newTestEnv(t)
	status, body := env.do(t, http.MethodGet, "/api/health", "")
	if status != http.StatusOK || !strings.Contains(body, `"ok"`) {
		t.Fatalf("健康检查异常: %d %s", status, body)
	}
}

func TestTemplateCRUD(t *testing.T) {
	env := newTestEnv(t)

	status, body := env.do(t, http.MethodGet, "/api/templates", "")
	if status != http.StatusOK || strings.TrimSpace(body) != "[]" {
		t.Fatalf("初始列表应为空数组: %d %s", status, body)
	}

	created := `{"id":"t1","nameCnPrefix":"埃塞","nameEnPrefix":"Ethiopia"}`
	status, body = env.doAuthed(t, http.MethodPost, "/api/templates", created)
	if status != http.StatusOK {
		t.Fatalf("新增失败: %d %s", status, body)
	}

	status, body = env.do(t, http.MethodGet, "/api/templates/t1", "")
	if status != http.StatusOK || !strings.Contains(body, "埃塞") {
		t.Fatalf("读取单个模板失败: %d %s", status, body)
	}

	status, body = env.do(t, http.MethodGet, "/api/templates", "")
	var list []map[string]any
	if status != http.StatusOK {
		t.Fatalf("列表失败: %d %s", status, body)
	}
	if err := json.Unmarshal([]byte(body), &list); err != nil {
		t.Fatalf("列表不是合法 JSON: %v", err)
	}
	if len(list) != 1 || list[0]["nameEnPrefix"] != "Ethiopia" {
		t.Fatalf("列表内容异常: %s", body)
	}

	updated := `{"id":"t1","nameCnPrefix":"肯尼亚"}`
	if status, body = env.doAuthed(t, http.MethodPost, "/api/templates", updated); status != http.StatusOK {
		t.Fatalf("更新失败: %d %s", status, body)
	}
	status, body = env.do(t, http.MethodGet, "/api/templates", "")
	if err := json.Unmarshal([]byte(body), &list); err != nil {
		t.Fatalf("列表不是合法 JSON: %v", err)
	}
	if len(list) != 1 || list[0]["nameCnPrefix"] != "肯尼亚" {
		t.Fatalf("更新后应保持单条记录: %s", body)
	}

	if status, body = env.doAuthed(t, http.MethodDelete, "/api/templates/t1", ""); status != http.StatusOK {
		t.Fatalf("删除失败: %d %s", status, body)
	}
	if status, body = env.doAuthed(t, http.MethodDelete, "/api/templates/t1", ""); status != http.StatusNotFound {
		t.Fatalf("重复删除应 404: %d %s", status, body)
	}

	status, body = env.do(t, http.MethodGet, "/api/templates", "")
	if status != http.StatusOK || strings.TrimSpace(body) != "[]" {
		t.Fatalf("删除后列表应为空: %d %s", status, body)
	}
}

func TestTemplateValidation(t *testing.T) {
	env := newTestEnv(t)

	cases := []struct {
		name string
		body string
		want int
	}{
		{"缺少 id", `{"nameCnPrefix":"x"}`, http.StatusBadRequest},
		{"非对象", `[1,2]`, http.StatusBadRequest},
		{"非法 JSON", `{oops`, http.StatusBadRequest},
	}
	for _, c := range cases {
		status, body := env.doAuthed(t, http.MethodPost, "/api/templates", c.body)
		if status != c.want {
			t.Fatalf("%s: 期望 %d，实际 %d %s", c.name, c.want, status, body)
		}
	}
}

func TestSaveTemplateEchoesJSONObject(t *testing.T) {
	env := newTestEnv(t)

	// 回归：曾经把 []byte 传给 json.Encoder，响应被编成 base64 字符串，
	// 前端拿到字符串后 saved.nameCnPrefix 为 undefined，导致整页崩溃。
	payload := `{"id":"echo1","nameCnPrefix":"埃塞","nameCnSuffix":"2024","acidityValue":3}`
	status, body := env.doAuthed(t, http.MethodPost, "/api/templates", payload)
	if status != http.StatusOK {
		t.Fatalf("保存失败: %d %s", status, body)
	}
	if strings.HasPrefix(strings.TrimSpace(body), `"`) {
		t.Fatalf("响应被编码成了 base64 字符串: %s", body)
	}

	var saved map[string]any
	if err := json.Unmarshal([]byte(body), &saved); err != nil {
		t.Fatalf("响应不是 JSON 对象: %v (%s)", err, body)
	}
	if saved["id"] != "echo1" || saved["nameCnPrefix"] != "埃塞" || saved["acidityValue"] != float64(3) {
		t.Fatalf("回显字段不一致: %s", body)
	}

	status, body = env.do(t, http.MethodGet, "/api/templates/echo1", "")
	if status != http.StatusOK {
		t.Fatalf("读取单个模板失败: %d %s", status, body)
	}
	var fetched map[string]any
	if err := json.Unmarshal([]byte(body), &fetched); err != nil {
		t.Fatalf("单个模板不是 JSON 对象: %v (%s)", err, body)
	}
	if fetched["nameCnSuffix"] != "2024" {
		t.Fatalf("单个模板字段丢失: %s", body)
	}
}

func TestExportPDFRetired(t *testing.T) {
	env := newTestEnv(t)
	status, body := env.do(t, http.MethodPost, "/api/export-pdf", `{"queue":[{"quantity":1}]}`)
	if status != http.StatusGone {
		t.Fatalf("期望 410，实际 %d %s", status, body)
	}
	if !strings.Contains(body, "已下线") {
		t.Fatalf("缺少下线说明: %s", body)
	}
}

func TestUnknownAPIReturnsJSON404(t *testing.T) {
	env := newTestEnv(t)
	status, body := env.do(t, http.MethodGet, "/api/unknown", "")
	if status != http.StatusNotFound || !strings.Contains(body, "接口不存在") {
		t.Fatalf("未知接口应返回 JSON 404: %d %s", status, body)
	}
}

func TestPrintHistoryAndStats(t *testing.T) {
	env := newTestEnv(t)
	records := `[
		{"id":"1","timestamp":"2026-10-27T10:00:00.000Z","templates":[{"id":"a","name":"A","quantity":2}],"totalLabels":2,"totalTemplates":1,"pdfSizeKB":10.5,"success":true,"error":null,"duration":1200},
		{"id":"2","timestamp":"2026-10-20T10:00:00.000Z","templates":[],"totalLabels":4,"totalTemplates":0,"pdfSizeKB":0,"success":false,"error":"boom","duration":null}
	]`
	mustWrite(t, filepath.Join(env.root, "logs", "print-history.json"), records)

	status, body := env.doAuthed(t, http.MethodGet, "/api/print-history?page=1&limit=1", "")
	if status != http.StatusOK {
		t.Fatalf("打印历史失败: %d %s", status, body)
	}
	var page struct {
		Total int               `json:"total"`
		Page  int               `json:"page"`
		Limit int               `json:"limit"`
		Data  []json.RawMessage `json:"data"`
	}
	if err := json.Unmarshal([]byte(body), &page); err != nil {
		t.Fatalf("分页响应非法: %v", err)
	}
	if page.Total != 2 || page.Page != 1 || page.Limit != 1 || len(page.Data) != 1 {
		t.Fatalf("分页结果异常: %s", body)
	}

	status, body = env.doAuthed(t, http.MethodGet, "/api/print-stats", "")
	if status != http.StatusOK {
		t.Fatalf("打印统计失败: %d %s", status, body)
	}
	var stats struct {
		TotalPrints   int            `json:"totalPrints"`
		SuccessPrints int            `json:"successPrints"`
		FailedPrints  int            `json:"failedPrints"`
		TotalLabels   int            `json:"totalLabels"`
		DailyStats    map[string]any `json:"dailyStats"`
	}
	if err := json.Unmarshal([]byte(body), &stats); err != nil {
		t.Fatalf("统计响应非法: %v", err)
	}
	if stats.TotalPrints != 2 || stats.SuccessPrints != 1 || stats.FailedPrints != 1 || stats.TotalLabels != 6 {
		t.Fatalf("统计结果异常: %s", body)
	}
	if stats.DailyStats == nil {
		t.Fatal("dailyStats 不应为 null")
	}
}

func TestStaticAndSPAFallback(t *testing.T) {
	env := newTestEnv(t)

	status, body := env.do(t, http.MethodGet, "/", "")
	if status != http.StatusOK || !strings.Contains(body, "spa-index") {
		t.Fatalf("根路径应返回 index.html: %d %s", status, body)
	}

	status, body = env.do(t, http.MethodGet, "/manage/anything", "")
	if status != http.StatusOK || !strings.Contains(body, "spa-index") {
		t.Fatalf("前端路由应回落到 index.html: %d %s", status, body)
	}

	status, body = env.do(t, http.MethodGet, "/assets/app.js", "")
	if status != http.StatusOK || body != "console.log(1)" {
		t.Fatalf("静态资源未命中: %d %s", status, body)
	}

	status, _ = env.do(t, http.MethodGet, "/assets/missing.js", "")
	if status != http.StatusNotFound {
		t.Fatalf("缺失的静态资源应 404，实际 %d", status)
	}

	status, body = env.do(t, http.MethodGet, "/logo.txt", "")
	if status != http.StatusOK || body != "logo-bytes" {
		t.Fatalf("public 目录资源未命中: %d %s", status, body)
	}

	status, body = env.do(t, http.MethodGet, "/public/logo.txt", "")
	if status != http.StatusOK || body != "logo-bytes" {
		t.Fatalf("/public 前缀资源未命中: %d %s", status, body)
	}
}

func TestCORSPreflight(t *testing.T) {
	env := newTestEnv(t)
	req, err := http.NewRequest(http.MethodOptions, env.server.URL+"/api/templates", nil)
	if err != nil {
		t.Fatalf("构造请求失败: %v", err)
	}
	req.Header.Set("Origin", "http://allowed.example")
	req.Header.Set("Access-Control-Request-Headers", "content-type")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("请求失败: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusNoContent {
		t.Fatalf("预检应 204，实际 %d", resp.StatusCode)
	}
	if got := resp.Header.Get("Access-Control-Allow-Origin"); got != "http://allowed.example" {
		t.Fatalf("白名单 Origin 应回显，实际 %q", got)
	}
	if !strings.Contains(resp.Header.Get("Access-Control-Allow-Headers"), "content-type") {
		t.Fatalf("未回显允许的请求头: %v", resp.Header)
	}
}

func TestCORSRejectsUnknownOrigin(t *testing.T) {
	env := newTestEnv(t)
	req, err := http.NewRequest(http.MethodOptions, env.server.URL+"/api/templates", nil)
	if err != nil {
		t.Fatalf("构造请求失败: %v", err)
	}
	req.Header.Set("Origin", "http://evil.example")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("请求失败: %v", err)
	}
	defer resp.Body.Close()

	if got := resp.Header.Get("Access-Control-Allow-Origin"); got != "" {
		t.Fatalf("非白名单 Origin 不应回显 CORS 头，实际 %q", got)
	}
}

func TestAuthRequiredForWrites(t *testing.T) {
	env := newTestEnv(t)

	// 未授权写操作应 401。
	for _, tc := range []struct {
		method string
		path   string
		body   string
	}{
		{http.MethodPost, "/api/templates", `{"id":"x"}`},
		{http.MethodDelete, "/api/templates/x", ""},
	} {
		status, _ := env.do(t, tc.method, tc.path, tc.body)
		if status != http.StatusUnauthorized {
			t.Fatalf("%s %s 未授权应 401，实际 %d", tc.method, tc.path, status)
		}
	}

	// 错误密码登录应 401。
	if status, _ := env.do(t, http.MethodPost, "/api/auth/login", `{"password":"wrong"}`); status != http.StatusUnauthorized {
		t.Fatalf("错误密码应 401，实际 %d", status)
	}
}

func TestLoginRequiresConfiguredPassword(t *testing.T) {
	env := newTestEnvWithPassword(t, "")

	// 未配置 ADMIN_PASSWORD 时，登录应被明确拒绝（503），而非可空密码登录或永不匹配。
	status, body := env.do(t, http.MethodPost, "/api/auth/login", `{"password":"anything"}`)
	if status != http.StatusServiceUnavailable {
		t.Fatalf("未配置密码时登录应 503，实际 %d %s", status, body)
	}
	if !strings.Contains(body, "ADMIN_PASSWORD") {
		t.Fatalf("错误信息应提示配置 ADMIN_PASSWORD: %s", body)
	}

	// 未配置密码时写操作也应被拒绝（无有效 session）。
	if status, _ := env.do(t, http.MethodPost, "/api/templates", `{"id":"x"}`); status != http.StatusUnauthorized {
		t.Fatalf("未配置密码时写操作应 401，实际 %d", status)
	}
}

func TestLoginAndAIHealth(t *testing.T) {
	env := newTestEnv(t)

	// 已登录 token 应能完成写操作。
	status, _ := env.doAuthed(t, http.MethodPost, "/api/templates", `{"id":"auth-ok","nameCnPrefix":"测试"}`)
	if status != http.StatusOK {
		t.Fatalf("带 token 写操作应成功，实际 %d", status)
	}

	// 未配置 API Key 时 AI 接口应返回明确错误而非 panic。
	status, body := env.doAuthed(t, http.MethodPost, "/api/ai/flavor", `{"text":"水洗 柑橘 明亮果酸"}`)
	if status != http.StatusBadGateway {
		t.Fatalf("未配置 Key 的 AI 接口应 502，实际 %d %s", status, body)
	}
}

func TestPrintHistoryExtremeParams(t *testing.T) {
	env := newTestEnv(t)

	// 极端 page/limit 不应触发整型溢出 panic，应被 clamp 后正常返回 200。
	for _, query := range []string{
		"page=9223372036854775807&limit=9223372036854775807",
		"page=0&limit=0",
		"page=-1&limit=-1",
		"page=abc&limit=xyz",
		"page=999999999999999999999&limit=999999999999999999999",
	} {
		status, body := env.doAuthed(t, http.MethodGet, "/api/print-history?"+query, "")
		if status != http.StatusOK {
			t.Fatalf("极端参数 %q 应返回 200，实际 %d %s", query, status, body)
		}
	}
}
