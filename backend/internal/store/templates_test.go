package store

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sync"
	"testing"

	"beanlabel/backend/internal/logging"
)

func newTestStore(t *testing.T) *Templates {
	t.Helper()
	log, err := logging.New(t.TempDir(), "error")
	if err != nil {
		t.Fatalf("初始化日志失败: %v", err)
	}
	t.Cleanup(log.Close)

	store, err := NewTemplates(filepath.Join(t.TempDir(), "data", "templates.json"), log)
	if err != nil {
		t.Fatalf("初始化存储失败: %v", err)
	}
	return store
}

func TestListReturnsEmptyWhenFileMissing(t *testing.T) {
	items, err := newTestStore(t).List()
	if err != nil {
		t.Fatalf("读取失败: %v", err)
	}
	if len(items) != 0 {
		t.Fatalf("期望空列表，实际 %d 条", len(items))
	}
}

func TestUpsertCreatesThenUpdates(t *testing.T) {
	store := newTestStore(t)

	created, err := store.Upsert("a1", json.RawMessage(`{"id":"a1","nameCnPrefix":"埃塞"}`))
	if err != nil {
		t.Fatalf("新增失败: %v", err)
	}
	if created {
		t.Fatal("首次写入应视为新增")
	}

	updated, err := store.Upsert("a1", json.RawMessage(`{"id":"a1","nameCnPrefix":"肯尼亚","extra":true}`))
	if err != nil {
		t.Fatalf("更新失败: %v", err)
	}
	if !updated {
		t.Fatal("同 id 再次写入应视为更新")
	}

	items, err := store.List()
	if err != nil {
		t.Fatalf("读取失败: %v", err)
	}
	if len(items) != 1 {
		t.Fatalf("更新不应新增记录，实际 %d 条", len(items))
	}

	raw, found, err := store.Get("a1")
	if err != nil || !found {
		t.Fatalf("未取到模板: err=%v found=%v", err, found)
	}
	var probe struct {
		NameCnPrefix string `json:"nameCnPrefix"`
		Extra        bool   `json:"extra"`
	}
	if err := json.Unmarshal(raw, &probe); err != nil {
		t.Fatalf("解析失败: %v", err)
	}
	if probe.NameCnPrefix != "肯尼亚" || !probe.Extra {
		t.Fatalf("模板内容未更新: %+v", probe)
	}
}

func TestDeleteReportsMissing(t *testing.T) {
	store := newTestStore(t)
	if _, err := store.Upsert("a1", json.RawMessage(`{"id":"a1"}`)); err != nil {
		t.Fatalf("新增失败: %v", err)
	}

	removed, err := store.Delete("a1")
	if err != nil || !removed {
		t.Fatalf("删除已存在记录失败: err=%v removed=%v", err, removed)
	}
	removed, err = store.Delete("a1")
	if err != nil {
		t.Fatalf("重复删除报错: %v", err)
	}
	if removed {
		t.Fatal("重复删除应报告不存在")
	}
}

func TestLegacyRecordWithoutIDIsRepairedAndPersisted(t *testing.T) {
	log, err := logging.New(t.TempDir(), "error")
	if err != nil {
		t.Fatalf("初始化日志失败: %v", err)
	}
	t.Cleanup(log.Close)

	path := filepath.Join(t.TempDir(), "data", "templates.json")
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatalf("创建目录失败: %v", err)
	}
	if err := os.WriteFile(path, []byte(`[{"nameCnPrefix":"旧数据"}]`), 0o644); err != nil {
		t.Fatalf("写入旧数据失败: %v", err)
	}

	store, err := NewTemplates(path, log)
	if err != nil {
		t.Fatalf("初始化存储失败: %v", err)
	}

	items, err := store.List()
	if err != nil {
		t.Fatalf("读取失败: %v", err)
	}
	if len(items) != 1 {
		t.Fatalf("期望 1 条记录，实际 %d", len(items))
	}
	id, err := TemplateID(items[0])
	if err != nil || id == "" {
		t.Fatalf("未补齐 id: id=%q err=%v", id, err)
	}

	onDisk, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("读取文件失败: %v", err)
	}
	var persisted []map[string]any
	if err := json.Unmarshal(onDisk, &persisted); err != nil {
		t.Fatalf("文件内容非法: %v", err)
	}
	if persisted[0]["id"] != id {
		t.Fatalf("修复结果未落盘: %v", persisted[0]["id"])
	}
}

func TestConcurrentUpsertDoesNotLoseWrites(t *testing.T) {
	store := newTestStore(t)

	const workers = 24
	var wg sync.WaitGroup
	wg.Add(workers)
	for i := 0; i < workers; i++ {
		go func(n int) {
			defer wg.Done()
			id := "id" + string(rune('a'+n%26)) + string(rune('0'+n/26))
			body := json.RawMessage(`{"id":"` + id + `"}`)
			if _, err := store.Upsert(id, body); err != nil {
				t.Errorf("并发写入失败: %v", err)
			}
		}(i)
	}
	wg.Wait()

	items, err := store.List()
	if err != nil {
		t.Fatalf("读取失败: %v", err)
	}
	// 26 个 a-z 与 0/1 两位前缀组合下 id 唯一，期望全部保留。
	if len(items) != workers {
		t.Fatalf("并发写入丢失记录，期望 %d 条，实际 %d 条", workers, len(items))
	}
}
