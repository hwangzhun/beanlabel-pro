package httpapi

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestLimiterBurstAndRefill(t *testing.T) {
	l := newLimiter(3) // 每分钟 3 次：桶容量 3，补速 3/60 每秒
	if l == nil {
		t.Fatal("perMinute=3 不应返回 nil")
	}
	now := time.Now()
	l.now = func() time.Time { return now }

	for i := 0; i < 3; i++ {
		ok, _, remaining := l.allow("a")
		if !ok {
			t.Fatalf("第 %d 次突发应放行", i+1)
		}
		if want := 2 - i; remaining != want {
			t.Fatalf("第 %d 次后剩余应为 %d，实际 %d", i+1, want, remaining)
		}
	}

	ok, retry, remaining := l.allow("a")
	if ok {
		t.Fatal("配额用尽后应拒绝")
	}
	if remaining != 0 {
		t.Fatalf("被拒时 remaining 应为 0，实际 %d", remaining)
	}
	if retry < 19*time.Second || retry > 21*time.Second {
		t.Fatalf("等待时长应约 20s，实际 %v", retry)
	}

	// 不同 key 之间互不影响。
	if ok, _, _ := l.allow("b"); !ok {
		t.Fatal("不同 key 应各自独立计数")
	}

	now = now.Add(21 * time.Second)
	if ok, _, _ := l.allow("a"); !ok {
		t.Fatal("补充令牌后应恢复放行")
	}
}

func TestLimiterSweepAndEvictKeepsBound(t *testing.T) {
	l := newLimiter(1) // 桶容量 1，用一次即不满，不会被清扫掉
	if l == nil {
		t.Fatal("perMinute=1 不应返回 nil")
	}
	// 每个 key 调两次：第一次放行、第二次被拒，bucket 停留在「未补满」状态。
	for i := 0; i < 5000; i++ {
		key := fmt.Sprintf("k%d", i)
		l.allow(key)
		l.allow(key)
	}
	if got := len(l.buckets); got > rateLimitMaxKeys {
		t.Fatalf("状态表超出上限：%d > %d", got, rateLimitMaxKeys)
	}
}

func TestLimiterSweepDoesNotTightenQuota(t *testing.T) {
	l := newLimiter(2)
	// 触发一次清扫：满桶被删除后应等价于新建桶，仍可放行满额配额。
	for i := 0; i < rateLimitSweepEvery; i++ {
		l.allow(fmt.Sprintf("warm%d", i))
	}
	for i := 0; i < 2; i++ {
		if ok, _, _ := l.allow("fresh"); !ok {
			t.Fatalf("新 key 第 %d 次应放行", i+1)
		}
	}
}

func TestLimiterDisabledWhenZero(t *testing.T) {
	if l := newLimiter(0); l != nil {
		t.Fatal("perMinute=0 应返回 nil 表示关闭")
	}
	if l := newLimiter(-5); l != nil {
		t.Fatal("负数应返回 nil 表示关闭")
	}
	var l *limiter
	ok, retry, remaining := l.allow("any")
	if !ok || retry != 0 || remaining != -1 {
		t.Fatalf("未启用时应恒放行，实际 ok=%v retry=%v remaining=%d", ok, retry, remaining)
	}
}

func TestClientIPResolution(t *testing.T) {
	trustLoopback := newIPResolver([]string{"127.0.0.1/32"}, nil)
	trustNothing := newIPResolver([]string{"none"}, nil)

	cases := []struct {
		name      string
		resolver  *ipResolver
		remote    string
		xff       string
		realIP    string
		wantKey   string
		wantProxy bool
	}{
		{name: "直连无转发头", resolver: trustLoopback, remote: "1.2.3.4:5678",
			wantKey: "1.2.3.4"},
		{name: "可信代理带 XFF", resolver: trustLoopback, remote: "127.0.0.1:1234", xff: "9.9.9.9",
			wantKey: "9.9.9.9", wantProxy: true},
		{name: "XFF 多跳取最右不可信地址", resolver: trustLoopback, remote: "127.0.0.1:1234",
			xff: "8.8.8.8, 9.9.9.9", wantKey: "9.9.9.9", wantProxy: true},
		// 核心反伪造断言：对端不可信时，客户端自带的 XFF 必须被忽略。
		{name: "不可信对端伪造 XFF 被忽略", resolver: trustLoopback, remote: "1.2.3.4:5678",
			xff: "1.1.1.1", wantKey: "1.2.3.4"},
		{name: "XFF 含垃圾值回退对端", resolver: trustLoopback, remote: "127.0.0.1:1234",
			xff: "not-an-ip", wantKey: "127.0.0.1"},
		{name: "仅 X-Real-IP", resolver: trustLoopback, remote: "127.0.0.1:1234", realIP: "7.7.7.7",
			wantKey: "7.7.7.7", wantProxy: true},
		{name: "关闭可信代理后忽略转发头", resolver: trustNothing, remote: "127.0.0.1:1234",
			xff: "9.9.9.9", wantKey: "127.0.0.1"},
	}

	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodGet, "/api/templates", nil)
			req.RemoteAddr = c.remote
			if c.xff != "" {
				req.Header.Set("X-Forwarded-For", c.xff)
			}
			if c.realIP != "" {
				req.Header.Set("X-Real-IP", c.realIP)
			}
			key, viaProxy := c.resolver.clientIP(req)
			if key != c.wantKey || viaProxy != c.wantProxy {
				t.Fatalf("得到 (%q, %v)，期望 (%q, %v)", key, viaProxy, c.wantKey, c.wantProxy)
			}
		})
	}
}

func TestClientIPIPv6CollapsesToPrefix(t *testing.T) {
	resolver := newIPResolver([]string{"127.0.0.1/32"}, nil)
	keys := map[string]bool{}
	for _, addr := range []string{"2001:db8::1", "2001:db8::2", "2001:db8::ffff"} {
		req := httptest.NewRequest(http.MethodGet, "/api/templates", nil)
		req.RemoteAddr = "127.0.0.1:1234"
		req.Header.Set("X-Forwarded-For", addr)
		key, _ := resolver.clientIP(req)
		keys[key] = true
	}
	if len(keys) != 1 {
		t.Fatalf("同一 /64 内的 IPv6 应归并为同一个 key，实际 %v", keys)
	}
	for key := range keys {
		if key != "2001:db8::/64" {
			t.Fatalf("IPv6 key 应归一化为 /64，实际 %q", key)
		}
	}
}

func TestDailyBudgetRollover(t *testing.T) {
	b := newDailyBudget(2, "UTC", nil)
	if b == nil {
		t.Fatal("limit>0 不应返回 nil")
	}
	now := time.Date(2026, 10, 29, 23, 0, 0, 0, time.UTC)
	b.now = func() time.Time { return now }

	for i := 0; i < 2; i++ {
		if ok, _, remaining := b.take(); !ok || remaining != 1-i {
			t.Fatalf("第 %d 次应放行且剩余 %d", i+1, 1-i)
		}
	}
	ok, retry, remaining := b.take()
	if ok || remaining != 0 {
		t.Fatalf("额度用尽应拒绝，实际 ok=%v remaining=%d", ok, remaining)
	}
	if retry != time.Hour {
		t.Fatalf("23:00 时距次日 0 点应为 1h，实际 %v", retry)
	}

	// 跨天自动重置。
	now = now.Add(2 * time.Hour)
	if ok, _, remaining := b.take(); !ok || remaining != 1 {
		t.Fatalf("跨天后应重置并放行，实际 ok=%v remaining=%d", ok, remaining)
	}
}

func TestDailyBudgetDisabledWhenZero(t *testing.T) {
	if b := newDailyBudget(0, "", nil); b != nil {
		t.Fatal("limit=0 应返回 nil 表示关闭")
	}
	if label := (*dailyBudget)(nil).resetAtLabel(); label != "" {
		t.Fatalf("未启用时重置时刻应为空串，实际 %q", label)
	}
}

func TestLoginGuardLockAndReset(t *testing.T) {
	g := newLoginGuard(3, time.Minute, 0)
	if g == nil {
		t.Fatal("maxFail>0 不应返回 nil")
	}
	now := time.Now()
	g.now = func() time.Time { return now }

	for i := 0; i < 2; i++ {
		if locked, _ := g.fail("ip1"); locked {
			t.Fatalf("第 %d 次失败不应锁定", i+1)
		}
	}
	locked, retry := g.fail("ip1")
	if !locked || retry != time.Minute {
		t.Fatalf("第 3 次失败应锁定 1 分钟，实际 locked=%v retry=%v", locked, retry)
	}
	if locked, _ := g.locked("ip1"); !locked {
		t.Fatal("锁定期间应判定为已锁定")
	}

	now = now.Add(61 * time.Second)
	if locked, _ := g.locked("ip1"); locked {
		t.Fatal("锁定到期后应解除")
	}

	// 成功登录清零失败计数。
	g.fail("ip2")
	g.fail("ip2")
	g.succeed("ip2")
	g.fail("ip2")
	if locked, _ := g.locked("ip2"); locked {
		t.Fatal("成功登录后失败计数应清零")
	}
}

func TestLoginGuardOverloadedWindow(t *testing.T) {
	g := newLoginGuard(100, time.Minute, 3)
	now := time.Now()
	g.now = func() time.Time { return now }

	for i := 0; i < 3; i++ {
		g.fail(fmt.Sprintf("ip%d", i))
	}
	if !g.overloaded() {
		t.Fatal("全站失败数达到阈值后应进入软熔断")
	}
	now = now.Add(11 * time.Minute)
	if g.overloaded() {
		t.Fatal("窗口过期后软熔断应自动解除")
	}
}

func TestLoginGuardDisabledWhenZero(t *testing.T) {
	if g := newLoginGuard(0, time.Minute, 10); g != nil {
		t.Fatal("maxFail=0 应返回 nil 表示关闭")
	}
	var g *loginGuard
	if locked, _ := g.locked("x"); locked {
		t.Fatal("未启用时不应锁定")
	}
	if g.overloaded() {
		t.Fatal("未启用时不应熔断")
	}
}

func TestThrottledLogSuppressesWithinInterval(t *testing.T) {
	tl := newThrottledLog()
	now := time.Now()

	if ok, _ := tl.allow("ai_ip", now); !ok {
		t.Fatal("首次应输出")
	}
	if ok, _ := tl.allow("ai_ip", now.Add(time.Second)); ok {
		t.Fatal("间隔内应被抑制")
	}
	ok, suppressed := tl.allow("ai_ip", now.Add(rateLimitLogInterval+time.Second))
	if !ok {
		t.Fatal("间隔外应恢复输出")
	}
	if suppressed != 1 {
		t.Fatalf("应报告压掉 1 条，实际 %d", suppressed)
	}
	// 不同 scope 互不影响。
	if ok, _ := tl.allow("login", now); !ok {
		t.Fatal("不同 scope 应独立计数")
	}
}
