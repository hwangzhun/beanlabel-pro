package httpapi

import (
	"encoding/json"
	"net/http"
)

// listTemplates GET /api/templates
func (a *API) listTemplates(w http.ResponseWriter, _ *http.Request) {
	items, err := a.templates.List()
	if err != nil {
		a.log.Error("获取模板失败", map[string]any{"error": err.Error()})
		writeError(w, http.StatusInternalServerError, "获取模板失败")
		return
	}
	writeJSON(w, http.StatusOK, items)
}

// getTemplate GET /api/templates/{id}
func (a *API) getTemplate(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	template, found, err := a.templates.Get(id)
	if err != nil {
		a.log.Error("获取模板失败", map[string]any{"id": id, "error": err.Error()})
		writeError(w, http.StatusInternalServerError, "获取模板失败")
		return
	}
	if !found {
		writeError(w, http.StatusNotFound, "模板不存在")
		return
	}
	writeJSON(w, http.StatusOK, template)
}

// saveTemplate POST /api/templates
func (a *API) saveTemplate(w http.ResponseWriter, r *http.Request) {
	body, err := readBody(w, r)
	if err != nil {
		writeError(w, http.StatusRequestEntityTooLarge, "请求体过大或读取失败")
		return
	}

	id, ok := templateBodyID(body)
	if !ok {
		writeError(w, http.StatusBadRequest, "模板数据格式错误")
		return
	}
	if id == "" {
		writeError(w, http.StatusBadRequest, "模板 ID 不能为空")
		return
	}

	updated, err := a.templates.Upsert(id, body)
	if err != nil {
		a.log.Error("保存模板失败", map[string]any{"error": err.Error()})
		writeError(w, http.StatusInternalServerError, "保存模板失败")
		return
	}

	action := "创建"
	if updated {
		action = "更新"
	}
	a.log.Info("模板"+action+"成功", map[string]any{"id": id, "name": templateName(body)})

	writeRawJSON(w, http.StatusOK, body)
}

// deleteTemplate DELETE /api/templates/{id}
func (a *API) deleteTemplate(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	removed, err := a.templates.Delete(id)
	if err != nil {
		a.log.Error("删除模板失败", map[string]any{"id": id, "error": err.Error()})
		writeError(w, http.StatusInternalServerError, "删除模板失败")
		return
	}
	if !removed {
		writeError(w, http.StatusNotFound, "模板不存在")
		return
	}
	a.log.Info("模板删除成功", map[string]any{"id": id})
	writeJSON(w, http.StatusOK, map[string]bool{"success": true})
}

// templateName 取模板中文/英文名称，仅用于日志。
func templateName(body []byte) string {
	var probe struct {
		NameCnPrefix string `json:"nameCnPrefix"`
		NameEnPrefix string `json:"nameEnPrefix"`
	}
	if err := json.Unmarshal(body, &probe); err != nil {
		return ""
	}
	if probe.NameCnPrefix != "" {
		return probe.NameCnPrefix
	}
	return probe.NameEnPrefix
}
