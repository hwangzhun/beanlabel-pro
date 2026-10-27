package store

import (
	"encoding/json"
	"errors"
	"io/fs"
	"os"
	"sync"
	"time"

	"beanlabel/backend/internal/logging"
)

// PrintTemplate 打印记录中的模板摘要。
type PrintTemplate struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Quantity int    `json:"quantity"`
}

// PrintRecord 一条打印记录，字段与原 Node 版保持一致。
type PrintRecord struct {
	ID             string          `json:"id"`
	Timestamp      string          `json:"timestamp"`
	Templates      []PrintTemplate `json:"templates"`
	TotalLabels    float64         `json:"totalLabels"`
	TotalTemplates int             `json:"totalTemplates"`
	PdfSizeKB      float64         `json:"pdfSizeKB"`
	Success        bool            `json:"success"`
	Error          *string         `json:"error"`
	Duration       *float64        `json:"duration"`
}

// DayStats 单日打印统计。
type DayStats struct {
	Prints int `json:"prints"`
	Labels int `json:"labels"`
}

// PrintStats 汇总统计。
type PrintStats struct {
	TotalPrints   int                 `json:"totalPrints"`
	SuccessPrints int                 `json:"successPrints"`
	FailedPrints  int                 `json:"failedPrints"`
	TotalLabels   int                 `json:"totalLabels"`
	DailyStats    map[string]DayStats `json:"dailyStats"`
}

// History 只读访问 logs/print-history.json。
// 新记录由浏览器端导出流程产生，后端不再写入，仅保留查询能力。
type History struct {
	mu   sync.Mutex
	path string
	log  *logging.Logger
}

// NewHistory 创建历史记录读取器。
func NewHistory(path string, log *logging.Logger) *History {
	return &History{path: path, log: log}
}

// Records 读取全部历史记录，按原有顺序（新记录在前）。
func (h *History) Records() []PrintRecord {
	h.mu.Lock()
	defer h.mu.Unlock()

	data, err := os.ReadFile(h.path)
	if err != nil {
		if !errors.Is(err, fs.ErrNotExist) {
			h.log.Error("读取打印历史失败", map[string]any{"error": err.Error()})
		}
		return []PrintRecord{}
	}

	var records []PrintRecord
	if err := json.Unmarshal(data, &records); err != nil {
		h.log.Error("解析打印历史失败", map[string]any{"error": err.Error()})
		return []PrintRecord{}
	}
	if records == nil {
		return []PrintRecord{}
	}
	return records
}

// Stats 汇总统计信息，dailyStats 覆盖最近 7 天。
func (h *History) Stats() PrintStats {
	records := h.Records()

	stats := PrintStats{
		TotalPrints: len(records),
		DailyStats:  make(map[string]DayStats),
	}

	sevenDaysAgo := time.Now().AddDate(0, 0, -7)

	for _, record := range records {
		if record.Success {
			stats.SuccessPrints++
		} else {
			stats.FailedPrints++
		}
		stats.TotalLabels += int(record.TotalLabels)

		recordedAt, err := time.Parse(time.RFC3339Nano, record.Timestamp)
		if err != nil || recordedAt.Before(sevenDaysAgo) {
			continue
		}
		dateKey := record.Timestamp
		if len(dateKey) > 10 {
			dateKey = dateKey[:10]
		}
		if dateKey == "" {
			continue
		}
		day := stats.DailyStats[dateKey]
		day.Prints++
		day.Labels += int(record.TotalLabels)
		stats.DailyStats[dateKey] = day
	}

	return stats
}
