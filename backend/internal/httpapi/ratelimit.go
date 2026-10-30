package httpapi

import (
	"net"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"beanlabel/backend/internal/logging"
)

const (
	// rateLimitMaxKeys 限流状态表的 key 上限，避免海量来源把内存打满。
	rateLimitMaxKeys = 4096
	// rateLimitSweepEvery 每处理多少次请求做一次全表清扫，摊薄 O(n) 成本。
	rateLimitSweepEvery = 256
	// rateLimitLogInterval 同一 scope 的限流日志最小间隔，避免被刷时写爆日志。
	rateLimitLogInterval = 5 * time.Second
)

// bucket 单个限流 key 的令牌桶状态。
type bucket struct {
	tokens float64   // 当前令牌数，可为小数，按速率平滑补充
	last   time.Time // 上次补充时间
}

// limiter 令牌桶限流器：每个 key 独立计数，令牌在访问时按时间差惰性补充。
// 没有后台 goroutine；状态表有容量上界，满时先清扫已补满的桶，再淘汰最久未用的桶。
type limiter struct {
	mu      sync.Mutex
	buckets map[string]*bucket
	rate    float64          // 每秒补充的令牌数
	burst   float64          // 桶容量，等于每分钟配额，允许一次性突发用完
	now     func() time.Time // 可注入时钟，便于测试
	calls   int
}

// newLimiter 按「每分钟 N 次」构造限流器；perMinute <= 0 返回 nil，表示关闭该档限流。
func newLimiter(perMinute int) *limiter {
	if perMinute <= 0 {
		return nil
	}
	return &limiter{
		buckets: make(map[string]*bucket),
		rate:    float64(perMinute) / 60,
		burst:   float64(perMinute),
		now:     time.Now,
	}
}

// allow 尝试取一个令牌。ok=false 时 retryAfter 为建议等待时长；
// remaining 为取用后的整令牌数，未启用限流时返回 -1。
func (l *limiter) allow(key string) (ok bool, retryAfter time.Duration, remaining int) {
	if l == nil {
		return true, 0, -1
	}
	now := l.now()

	l.mu.Lock()
	defer l.mu.Unlock()

	l.calls++
	if l.calls%rateLimitSweepEvery == 0 {
		l.sweepLocked(now)
	}

	b := l.buckets[key]
	if b == nil {
		// 表满时先清扫，仍满则淘汰最久未用的桶：宁可牺牲一个冷 key，
		// 也不 fail-open——否则攻击者用海量 IP 就能把限流关掉。
		if len(l.buckets) >= rateLimitMaxKeys {
			l.sweepLocked(now)
			if len(l.buckets) >= rateLimitMaxKeys {
				l.evictOldestLocked()
			}
		}
		b = &bucket{tokens: l.burst, last: now}
		l.buckets[key] = b
	}

	// 惰性补充：距上次访问过了多少秒就补多少令牌，封顶桶容量。
	if elapsed := now.Sub(b.last).Seconds(); elapsed > 0 {
		b.tokens = min(l.burst, b.tokens+elapsed*l.rate)
	}
	b.last = now

	if b.tokens >= 1 {
		b.tokens--
		return true, 0, int(b.tokens)
	}
	// 等待攒够 1 个令牌；至少 1 秒，避免客户端疯狂重试。
	wait := time.Duration((1 - b.tokens) / l.rate * float64(time.Second))
	if wait < time.Second {
		wait = time.Second
	}
	return false, wait, 0
}

// sweepLocked 删除已补满的桶：满桶与新建桶等价，删除不会放宽任何人的限额。
// 调用方必须持锁。
func (l *limiter) sweepLocked(now time.Time) {
	for key, b := range l.buckets {
		if b.tokens+now.Sub(b.last).Seconds()*l.rate >= l.burst {
			delete(l.buckets, key)
		}
	}
}

// evictOldestLocked 淘汰最久未被访问的桶，保证 map 容量上界。
// 只在表满且无桶可清扫时触发，O(n) 但被摊薄到极低频。调用方必须持锁。
func (l *limiter) evictOldestLocked() {
	var oldestKey string
	var oldest time.Time
	for key, b := range l.buckets {
		if oldestKey == "" || b.last.Before(oldest) {
			oldestKey, oldest = key, b.last
		}
	}
	delete(l.buckets, oldestKey)
}

// ipResolver 客户端 IP 解析：只有直连对端落在可信代理网段时才读转发头，
// 防止客户端自带 X-Forwarded-For 伪造来源绕过限流。
type ipResolver struct {
	trusted  []*net.IPNet
	log      *logging.Logger
	warnOnce sync.Once
}

// newIPResolver 解析可信代理列表，支持单个 IP 与 CIDR 网段；无法解析的项忽略
// （config 层已对非法项给出告警）。列表为空表示不采信任何转发头。
func newIPResolver(raw []string, log *logging.Logger) *ipResolver {
	var nets []*net.IPNet
	for _, item := range raw {
		v := strings.TrimSpace(item)
		if v == "" || v == "none" || v == "off" {
			continue
		}
		if ip := net.ParseIP(v); ip != nil {
			bits := 128
			if ip.To4() != nil {
				bits = 32
			}
			nets = append(nets, &net.IPNet{IP: ip, Mask: net.CIDRMask(bits, bits)})
			continue
		}
		if _, n, err := net.ParseCIDR(v); err == nil {
			nets = append(nets, n)
		}
	}
	return &ipResolver{trusted: nets, log: log}
}

// clientIP 返回限流 key 与「是否来自转发头」。
func (r *ipResolver) clientIP(req *http.Request) (key string, viaProxy bool) {
	host := remoteHost(req.RemoteAddr)
	remote := net.ParseIP(host)
	if remote == nil || !r.trusts(remote) {
		// 直连来源不可信：完全忽略转发头，直接用 TCP 对端地址。
		return ipKey(host), false
	}

	// X-Forwarded-For 形如 "client, proxy1, proxy2"：从右往左跳过可信代理，
	// 遇到的第一个不可信地址才是真实客户端；更左侧的内容全部由客户端伪造，直接忽略。
	raw := strings.Join(req.Header.Values("X-Forwarded-For"), ",")
	if strings.TrimSpace(raw) != "" {
		parts := strings.Split(raw, ",")
		for i := len(parts) - 1; i >= 0; i-- {
			ip := net.ParseIP(strings.TrimSpace(parts[i]))
			if ip == nil {
				break // 链中混入垃圾值，停止解析，回退到已确认的地址
			}
			if r.trusts(ip) {
				continue
			}
			return ipKey(ip.String()), true
		}
	}
	if v := strings.TrimSpace(req.Header.Get("X-Real-IP")); v != "" {
		if ip := net.ParseIP(v); ip != nil && !r.trusts(ip) {
			return ipKey(ip.String()), true
		}
	}

	// 转发头缺失：来自可信代理却没有带客户端地址，说明代理没配 proxy_set_header。
	r.warnOnce.Do(func() {
		if r.log == nil {
			return
		}
		r.log.Warn("未从转发头解析到客户端 IP，将按直连地址统计配额", map[string]any{
			"hint": "若前面有反向代理，请设置 X-Forwarded-For/X-Real-IP，否则所有客户端会共享同一份按 IP 配额",
		})
	})
	return ipKey(host), false
}

func (r *ipResolver) trusts(ip net.IP) bool {
	for _, n := range r.trusted {
		if n.Contains(ip) {
			return true
		}
	}
	return false
}

// remoteHost 取 RemoteAddr 的主机部分，兼容 "1.2.3.4"、"1.2.3.4:5678"、"[::1]:5678"。
func remoteHost(addr string) string {
	if host, _, err := net.SplitHostPort(addr); err == nil {
		return host
	}
	return strings.Trim(addr, "[]")
}

// ipKey 归一化限流 key：IPv4 去掉映射前缀；IPv6 收敛到 /64，
// 因为同一用户通常独占一个 /64，按单地址限流可被轮换地址轻易绕过。
func ipKey(raw string) string {
	ip := net.ParseIP(raw)
	if ip == nil {
		return raw
	}
	if v4 := ip.To4(); v4 != nil {
		return v4.String()
	}
	mask := net.CIDRMask(64, 128)
	return (&net.IPNet{IP: ip.Mask(mask), Mask: mask}).String()
}

// loginGuard 登录防爆破：按 IP 统计连续失败次数，超阈值锁定；成功登录清零。
// 锁定期间即使密码正确也返回 429，避免用 401/429 的差异探测密码。
type loginGuard struct {
	mu      sync.Mutex
	entries map[string]*loginState
	maxFail int
	lock    time.Duration
	window  time.Duration // 失败计数统计窗口 = 3 * lock，防慢速爆破
	now     func() time.Time

	// 全站失败软熔断（防分布式撞库）：窗口内失败过多时，所有登录请求统一加延迟。
	globalMax    int
	globalWindow time.Duration
	globalCount  int
	globalStart  time.Time
}

type loginState struct {
	fails     int
	firstFail time.Time
	last      time.Time
	lockedAt  time.Time // 零值表示未锁定
}

// newLoginGuard 构造防爆破计数器；maxFail <= 0 返回 nil，表示关闭该档防护。
func newLoginGuard(maxFail int, lock time.Duration, globalMax int) *loginGuard {
	if maxFail <= 0 {
		return nil
	}
	if lock <= 0 {
		lock = 10 * time.Minute
	}
	return &loginGuard{
		entries:      make(map[string]*loginState),
		maxFail:      maxFail,
		lock:         lock,
		window:       3 * lock,
		now:          time.Now,
		globalMax:    globalMax,
		globalWindow: 10 * time.Minute,
	}
}

// locked 判断是否处于锁定中，返回剩余锁定时间。
func (g *loginGuard) locked(key string) (bool, time.Duration) {
	if g == nil {
		return false, 0
	}
	now := g.now()
	g.mu.Lock()
	defer g.mu.Unlock()

	st := g.entries[key]
	if st == nil || st.lockedAt.IsZero() {
		return false, 0
	}
	if rest := g.lock - now.Sub(st.lockedAt); rest > 0 {
		return true, rest
	}
	delete(g.entries, key) // 锁定到期，计数从零开始
	return false, 0
}

// fail 记录一次失败，返回是否刚触发锁定及锁定总时长。
func (g *loginGuard) fail(key string) (locked bool, retryAfter time.Duration) {
	if g == nil {
		return false, 0
	}
	now := g.now()
	g.mu.Lock()
	defer g.mu.Unlock()

	st := g.entries[key]
	if st == nil || now.Sub(st.firstFail) > g.window {
		st = &loginState{firstFail: now}
		g.entries[key] = st
	}
	st.fails++
	st.last = now
	if st.fails >= g.maxFail {
		st.lockedAt = now
		st.fails = 0
		st.firstFail = now
		locked, retryAfter = true, g.lock
	}
	if len(g.entries) > rateLimitMaxKeys {
		for k, v := range g.entries {
			if v.lockedAt.IsZero() && now.Sub(v.last) > g.window {
				delete(g.entries, k)
			}
		}
	}

	// 全站失败速率统计（固定窗口）
	if g.globalStart.IsZero() || now.Sub(g.globalStart) > g.globalWindow {
		g.globalStart, g.globalCount = now, 0
	}
	g.globalCount++
	return locked, retryAfter
}

// succeed 登录成功后清零该 IP 的失败计数。
func (g *loginGuard) succeed(key string) {
	if g == nil {
		return
	}
	g.mu.Lock()
	delete(g.entries, key)
	g.mu.Unlock()
}

// overloaded 全站失败是否已超过软熔断阈值。
func (g *loginGuard) overloaded() bool {
	if g == nil || g.globalMax <= 0 {
		return false
	}
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.globalStart.IsZero() || g.now().Sub(g.globalStart) > g.globalWindow {
		return false
	}
	return g.globalCount >= g.globalMax
}

// dailyBudget 全站自然日 AI 调用预算。
// 计数只在进程内存中，重启即清零：预算目的是控制成本量级而非精确计费。
type dailyBudget struct {
	mu     sync.Mutex
	limit  int
	loc    *time.Location
	day    string // 当前计数所属自然日 YYYY-MM-DD
	used   int
	warned bool // 80% 告警只打一次
	now    func() time.Time
	log    *logging.Logger
}

// newDailyBudget 构造每日预算；limit <= 0 返回 nil，表示关闭该档限制。
// tz 为 IANA 时区名，留空或无法解析时回退服务器本地时区。
func newDailyBudget(limit int, tz string, log *logging.Logger) *dailyBudget {
	if limit <= 0 {
		return nil
	}
	loc := time.Local
	if strings.TrimSpace(tz) != "" {
		if parsed, err := time.LoadLocation(strings.TrimSpace(tz)); err == nil {
			loc = parsed
		} else if log != nil {
			log.Warn("AI_BUDGET_TZ 无法解析，已回退服务器本地时区", map[string]any{"value": tz, "error": err.Error()})
		}
	}
	return &dailyBudget{limit: limit, loc: loc, now: time.Now, log: log}
}

// take 申请一次额度；额度用尽时 retryAfter 为距次日 0 点的时长。
func (b *dailyBudget) take() (ok bool, retryAfter time.Duration, remaining int) {
	now := b.now().In(b.loc)
	b.mu.Lock()
	defer b.mu.Unlock()

	// 跨天边界：每次访问比对日期串，不同就重置，不需要定时任务。
	if day := now.Format("2006-01-02"); day != b.day {
		b.day, b.used, b.warned = day, 0, false
	}
	if b.used >= b.limit {
		return false, untilNextDay(now, b.loc), 0
	}
	b.used++
	remaining = b.limit - b.used
	if b.log != nil {
		if !b.warned && b.used*10 >= b.limit*8 {
			b.warned = true
			b.log.Warn("AI 每日预算已使用 80%", map[string]any{"used": b.used, "limit": b.limit, "day": b.day})
		}
		if remaining == 0 {
			b.log.Warn("AI 每日预算已用完", map[string]any{"used": b.used, "limit": b.limit, "day": b.day})
		}
	}
	return true, 0, remaining
}

// resetAt 返回下次重置时刻（次日 0 点），用于 X-RateLimit-Reset 与日志回显。
func (b *dailyBudget) resetAt() time.Time {
	now := b.now().In(b.loc)
	return untilResetAt(now, b.loc)
}

// untilNextDay 计算到次日 0 点的时长，至少 60 秒，避免 Retry-After 出现过小值。
func untilNextDay(now time.Time, loc *time.Location) time.Duration {
	if d := untilResetAt(now, loc).Sub(now); d >= time.Minute {
		return d
	}
	return time.Minute
}

// untilResetAt 返回下一个自然日 0 点的时间点。
func untilResetAt(now time.Time, loc *time.Location) time.Time {
	return time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, loc).AddDate(0, 0, 1)
}

// resetAtLabel 返回下次重置时刻的 RFC3339 文本，供启动日志回显。
func (b *dailyBudget) resetAtLabel() string {
	if b == nil {
		return ""
	}
	return b.resetAt().Format(time.RFC3339)
}

// tzName 返回预算使用的时区名，未启用时为空串。
func (b *dailyBudget) tzName() string {
	if b == nil {
		return ""
	}
	return b.loc.String()
}

// throttledLog 按 scope 节流告警日志：同一 scope 在 rateLimitLogInterval 内只输出一条，
// 并累计被抑制的条数，便于判断攻击强度而不写爆日志。
type throttledLog struct {
	mu         sync.Mutex
	last       map[string]time.Time
	suppressed map[string]int
}

func newThrottledLog() *throttledLog {
	return &throttledLog{last: make(map[string]time.Time), suppressed: make(map[string]int)}
}

// allow 判断本次是否应输出日志，并返回自上次输出以来被压掉的条数。
func (t *throttledLog) allow(scope string, now time.Time) (bool, int) {
	t.mu.Lock()
	defer t.mu.Unlock()
	if last, ok := t.last[scope]; ok && now.Sub(last) < rateLimitLogInterval {
		t.suppressed[scope]++
		return false, 0
	}
	n := t.suppressed[scope]
	t.last[scope] = now
	t.suppressed[scope] = 0
	return true, n
}

// rateLimitBody 429 响应体：保留 error 字段兼容现有前端，并附加机器可读字段。
type rateLimitBody struct {
	Error      string `json:"error"`
	Code       string `json:"code"`
	RetryAfter int    `json:"retryAfter"` // 秒
}

// writeRateLimited 输出统一的 429：JSON 体 + 标准限流响应头。
// 不复用 writeError，因为后者无法携带机器可读的 code 与 retryAfter。
func writeRateLimited(w http.ResponseWriter, message, code string, retryAfter time.Duration, limit, remaining int, reset time.Time) {
	secs := int(retryAfter.Seconds() + 0.999) // 向上取整，避免 Retry-After: 0
	if secs < 1 {
		secs = 1
	}
	h := w.Header()
	h.Set("Retry-After", strconv.Itoa(secs))
	if limit > 0 {
		h.Set("X-RateLimit-Limit", strconv.Itoa(limit))
	}
	h.Set("X-RateLimit-Remaining", strconv.Itoa(remaining))
	if !reset.IsZero() {
		h.Set("X-RateLimit-Reset", strconv.FormatInt(reset.Unix(), 10))
	}
	// 防止中间层把「限流结论」缓存下来，导致恢复后仍持续 429。
	h.Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusTooManyRequests, rateLimitBody{Error: message, Code: code, RetryAfter: secs})
}

// warnRateLimited 记录一次限流，按 scope 节流，避免攻击期间日志爆量。
func (a *API) warnRateLimited(scope string, r *http.Request, key string, retryAfter time.Duration) {
	if a.log == nil || a.rlLog == nil {
		return
	}
	ok, suppressed := a.rlLog.allow(scope, time.Now())
	if !ok {
		return
	}
	a.log.Warn("请求被限流", map[string]any{
		"scope":         scope, // ai_ip / ai_daily / ai_busy / login / global
		"ip":            key,
		"path":          r.URL.Path,
		"retry_after_s": int(retryAfter.Seconds()),
		"suppressed":    suppressed, // 上次输出以来被压掉的条数
	})
}
