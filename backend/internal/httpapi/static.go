package httpapi

import (
	"bytes"
	"io"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"

	"beanlabel/backend/internal/store"
)

// spaHandler 先按路径查找 dist、public 中的真实文件，
// 未命中且非静态资源时回落到 dist/index.html，支持前端路由直接访问。
type spaHandler struct {
	dist   string
	public string
}

func (h spaHandler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		w.Header().Set("Allow", "GET, HEAD")
		writeError(w, http.StatusMethodNotAllowed, "方法不允许")
		return
	}

	rel := strings.TrimPrefix(path.Clean("/"+r.URL.Path), "/")
	if rel != "" {
		if file, ok := h.lookup(rel); ok {
			http.ServeFile(w, r, file)
			return
		}
	}

	// 带扩展名的静态资源缺失时直接 404，避免把 HTML 当作 JS/CSS 返回。
	if ext := path.Ext(rel); ext != "" && ext != ".html" {
		http.NotFound(w, r)
		return
	}

	index := filepath.Join(h.dist, "index.html")
	if info, err := os.Stat(index); err != nil || info.IsDir() {
		writeError(w, http.StatusNotFound, "前端构建产物不存在，请先执行 npm run build")
		return
	}
	w.Header().Set("Cache-Control", "no-cache")
	http.ServeFile(w, r, index)
}

func (h spaHandler) lookup(rel string) (string, bool) {
	for _, dir := range []string{h.dist, h.public} {
		full := filepath.Join(dir, filepath.FromSlash(rel))
		info, err := os.Stat(full)
		if err == nil && !info.IsDir() {
			return full, true
		}
	}
	return "", false
}

// staticDir 提供目录静态服务，目录不存在时由 FileServer 返回 404。
func staticDir(dir string) http.Handler {
	return http.FileServer(http.Dir(dir))
}

// readBody 读取并做长度保护。
func readBody(w http.ResponseWriter, r *http.Request) ([]byte, error) {
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxBodyBytes))
	if err != nil {
		return nil, err
	}
	return bytes.TrimSpace(body), nil
}

// templateBodyID 校验请求体为 JSON 对象并取出 id。
func templateBodyID(body []byte) (string, bool) {
	if len(body) == 0 || body[0] != '{' {
		return "", false
	}
	id, err := store.TemplateID(body)
	if err != nil {
		return "", false
	}
	return id, true
}
