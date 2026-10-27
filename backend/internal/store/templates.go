// Package store 负责模板与打印历史的文件持久化。
package store

import (
	"bytes"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"sync"

	"beanlabel/backend/internal/logging"
)

const idAlphabet = "0123456789abcdefghijklmnopqrstuvwxyz"

// Templates 是 data/templates.json 的并发安全存储。
// 模板结构由前端定义，后端不感知字段，整体以原始 JSON 保存，避免字段丢失。
type Templates struct {
	mu   sync.Mutex
	path string
	log  *logging.Logger
}

// NewTemplates 创建存储并确保数据目录存在。
func NewTemplates(path string, log *logging.Logger) (*Templates, error) {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return nil, fmt.Errorf("创建数据目录失败: %w", err)
	}
	return &Templates{path: path, log: log}, nil
}

// List 返回全部模板；旧数据缺少 id 时自动补齐并落盘。
func (t *Templates) List() ([]json.RawMessage, error) {
	t.mu.Lock()
	defer t.mu.Unlock()
	return t.loadLocked()
}

// Get 按 id 查找单个模板。
func (t *Templates) Get(id string) (json.RawMessage, bool, error) {
	t.mu.Lock()
	defer t.mu.Unlock()

	items, err := t.loadLocked()
	if err != nil {
		return nil, false, err
	}
	for _, raw := range items {
		if current, _ := TemplateID(raw); current == id {
			return raw, true, nil
		}
	}
	return nil, false, nil
}

// Upsert 新增或更新模板，返回是否为更新。
func (t *Templates) Upsert(id string, raw json.RawMessage) (bool, error) {
	t.mu.Lock()
	defer t.mu.Unlock()

	items, err := t.loadLocked()
	if err != nil {
		return false, err
	}

	updated := false
	for i, item := range items {
		if current, _ := TemplateID(item); current == id {
			items[i] = raw
			updated = true
			break
		}
	}
	if !updated {
		items = append(items, raw)
	}

	if err := t.saveLocked(items); err != nil {
		return false, err
	}
	return updated, nil
}

// Delete 删除模板，返回是否存在被删除的记录。
func (t *Templates) Delete(id string) (bool, error) {
	t.mu.Lock()
	defer t.mu.Unlock()

	items, err := t.loadLocked()
	if err != nil {
		return false, err
	}

	kept := make([]json.RawMessage, 0, len(items))
	for _, item := range items {
		if current, _ := TemplateID(item); current == id {
			continue
		}
		kept = append(kept, item)
	}
	if len(kept) == len(items) {
		return false, nil
	}

	if err := t.saveLocked(kept); err != nil {
		return false, err
	}
	return true, nil
}

// loadLocked 读取并解析文件，调用方需持有锁。
func (t *Templates) loadLocked() ([]json.RawMessage, error) {
	data, err := os.ReadFile(t.path)
	if err != nil {
		if errors.Is(err, fs.ErrNotExist) {
			return []json.RawMessage{}, nil
		}
		return nil, err
	}
	if len(bytes.TrimSpace(data)) == 0 {
		return []json.RawMessage{}, nil
	}

	var items []json.RawMessage
	if err := json.Unmarshal(data, &items); err != nil {
		return nil, fmt.Errorf("解析模板文件失败: %w", err)
	}

	repaired := false
	for i, raw := range items {
		id, err := TemplateID(raw)
		if err != nil {
			return nil, fmt.Errorf("解析模板记录失败: %w", err)
		}
		if id != "" {
			continue
		}
		fixed, err := injectID(raw, newID())
		if err != nil {
			return nil, fmt.Errorf("补全模板 id 失败: %w", err)
		}
		items[i] = fixed
		repaired = true
	}

	if repaired {
		if err := t.saveLocked(items); err != nil {
			return nil, err
		}
		t.log.Warn("检测到缺少 id 的模板记录，已自动补齐", map[string]any{"file": t.path})
	}

	return items, nil
}

// saveLocked 原子写入：临时文件 + rename，避免写入过程中断导致文件损坏。
func (t *Templates) saveLocked(items []json.RawMessage) error {
	encoded, err := json.MarshalIndent(items, "", "  ")
	if err != nil {
		return err
	}
	return writeFileAtomic(t.path, encoded)
}

func writeFileAtomic(path string, data []byte) error {
	dir := filepath.Dir(path)
	tmp, err := os.CreateTemp(dir, ".tmp-templates-*")
	if err != nil {
		return err
	}
	tmpName := tmp.Name()

	cleanup := func() {
		tmp.Close()
		os.Remove(tmpName)
	}

	if _, err := tmp.Write(data); err != nil {
		cleanup()
		return err
	}
	if err := tmp.Sync(); err != nil {
		cleanup()
		return err
	}
	if err := tmp.Close(); err != nil {
		os.Remove(tmpName)
		return err
	}
	if err := os.Chmod(tmpName, 0o644); err != nil {
		os.Remove(tmpName)
		return err
	}
	if err := os.Rename(tmpName, path); err != nil {
		os.Remove(tmpName)
		return err
	}
	return nil
}

// TemplateID 提取顶层 id 字段；非字符串或缺失时返回空串。
func TemplateID(raw []byte) (string, error) {
	var probe struct {
		ID any `json:"id"`
	}
	if err := json.Unmarshal(raw, &probe); err != nil {
		return "", err
	}
	if id, ok := probe.ID.(string); ok {
		return id, nil
	}
	return "", nil
}

func injectID(raw []byte, id string) (json.RawMessage, error) {
	var obj map[string]json.RawMessage
	if err := json.Unmarshal(raw, &obj); err != nil {
		return nil, err
	}
	encoded, err := json.Marshal(id)
	if err != nil {
		return nil, err
	}
	obj["id"] = encoded
	return json.Marshal(obj)
}

// newID 生成 8 位 base36 短 id，与原前端 generateId 长度一致。
func newID() string {
	buf := make([]byte, 8)
	if _, err := rand.Read(buf); err != nil {
		return "tmpl0000"
	}
	for i := range buf {
		buf[i] = idAlphabet[int(buf[i])%len(idAlphabet)]
	}
	return string(buf)
}
