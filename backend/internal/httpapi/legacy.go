package httpapi

import (
	"net/http"
	"strconv"

	"beanlabel/backend/internal/store"
)

const (
	defaultHistoryLimit = 50
	maxHistoryLimit     = 200
	maxPage             = 100000
)

type historyPage struct {
	Total int                 `json:"total"`
	Page  int                 `json:"page"`
	Limit int                 `json:"limit"`
	Data  []store.PrintRecord `json:"data"`
}

// exportPDFRetired 旧版服务端 PDF 接口。
// 前端已改为浏览器内生成 PDF，该接口仅保留一个明确的 410 提示。
func (a *API) exportPDFRetired(w http.ResponseWriter, r *http.Request) {
	writeError(w, http.StatusGone,
		"该接口已下线：PDF 现在由浏览器端生成，请使用前端的导出功能")
}

// printHistory GET /api/print-history?page=1&limit=50
func (a *API) printHistory(w http.ResponseWriter, r *http.Request) {
	records := a.history.Records()

	page := positiveInt(r.URL.Query().Get("page"), 1, maxPage)
	limit := positiveInt(r.URL.Query().Get("limit"), defaultHistoryLimit, maxHistoryLimit)

	start := (page - 1) * limit
	if start > len(records) {
		start = len(records)
	}
	end := start + limit
	if end > len(records) {
		end = len(records)
	}

	writeJSON(w, http.StatusOK, historyPage{
		Total: len(records),
		Page:  page,
		Limit: limit,
		Data:  records[start:end],
	})
}

// printStats GET /api/print-stats
func (a *API) printStats(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, a.history.Stats())
}

// positiveInt 解析正整数查询参数；非法或 <1 时回退 fallback，超上限时收敛到 max，
// 避免调用方做乘法/切片时因超大整数导致整型溢出。
func positiveInt(raw string, fallback, max int) int {
	value, err := strconv.Atoi(raw)
	if err != nil || value < 1 {
		return fallback
	}
	if value > max {
		return max
	}
	return value
}
