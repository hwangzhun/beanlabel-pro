package httpapi

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"time"
)

const (
	siliconflowModel = "Qwen/Qwen3-8B"
	aiTimeout        = 30 * time.Second

	// flavorPrompt 与前端原 labelConfig.ai.flavorPrompt 保持一致。
	flavorPrompt = "你是一个专业的咖啡风味描述翻译专家。用户会输入中文风味描述，你需要：1. 整理和规范化中文描述，每个词语之间用中文顿号(、)分隔；2. 将中文描述翻译成英文描述，保持原意不变，单词或词组的首字母要大写，每个词语之间用英文逗号(,+1个空格)分隔。你需要给我整理好的，格式为：中文描述：..... 和 英文描述：..... 两个部分，不要有其他内容。"

	// namePrompt 与前端原 labelConfig.ai.namePrompt 保持一致。
	namePrompt = "你是咖啡豆标签英文名生成器。用户会提供中文前缀和中文后缀。请只输出两行，不要其他内容：英文前缀：<英文前缀>英文后缀：<英文后缀>。加入只有前缀或者只有后缀，则输出空。确保只有这两行，无额外文字或标点。"
)

// extractSection 从文本中提取"标签：内容"，内容截止到下一个已知标签或文本结尾。
func extractSection(text, label string, nextLabels []string) (string, bool) {
	for _, sep := range []string{label + "：", label + ":"} {
		idx := strings.Index(text, sep)
		if idx < 0 {
			continue
		}
		content := text[idx+len(sep):]
		cut := len(content)
		for _, nl := range nextLabels {
			for _, nsep := range []string{nl + "：", nl + ":"} {
				if j := strings.Index(content, nsep); j >= 0 && j < cut {
					cut = j
				}
			}
		}
		content = strings.TrimSpace(content[:cut])
		return content, true
	}
	return "", false
}

// parseAIResponse 解析 AI 返回的"中文描述 / 英文描述"，兼容"中文：/英文："缩写。
func parseAIResponse(text string) (flavorCn, flavorEn string, ok bool) {
	cn, cnOK := extractSection(text, "中文描述", []string{"英文描述", "英文"})
	en, enOK := extractSection(text, "英文描述", []string{"中文描述", "中文"})
	if !cnOK || !enOK {
		cn2, c2 := extractSection(text, "中文", []string{"英文"})
		en2, e2 := extractSection(text, "英文", []string{"中文"})
		if c2 && e2 {
			cn, en, cnOK, enOK = cn2, en2, true, true
		}
	}
	return cn, en, cnOK && enOK
}

// parseAINameResponse 解析 AI 返回的"英文前缀 / 英文后缀"。
func parseAINameResponse(text string) (nameEnPrefix, nameEnSuffix string, ok bool) {
	p, pok := extractSection(text, "英文前缀", []string{"英文后缀"})
	s, sok := extractSection(text, "英文后缀", []string{"英文前缀"})
	if pok || sok {
		return p, s, true
	}
	// 兜底：单行"英文名：前缀 · 后缀"
	for _, sep := range []string{"英文名：", "英文名:"} {
		idx := strings.Index(text, sep)
		if idx < 0 {
			continue
		}
		rest := strings.TrimSpace(text[idx+len(sep):])
		for _, delim := range []string{"·", ".", "、", ",", "-"} {
			if i := strings.Index(rest, delim); i > 0 {
				return strings.TrimSpace(rest[:i]), strings.TrimSpace(rest[i+len(delim):]), true
			}
		}
	}
	return "", "", false
}

// chatRequest / chatResponse 硅基流动 chat/completions 的最小契约。
type chatMessage struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

type chatRequest struct {
	Model       string        `json:"model"`
	Messages    []chatMessage `json:"messages"`
	Temperature float64       `json:"temperature"`
	MaxTokens   int           `json:"max_tokens"`
}

type chatResponse struct {
	Choices []struct {
		Message struct {
			Content string `json:"content"`
		} `json:"message"`
	} `json:"choices"`
	Error *struct {
		Message string `json:"message"`
	} `json:"error"`
}

// complete 调用硅基流动 chat/completions，返回模型原始文本。
func (a *API) complete(systemPrompt, userContent string, temperature float64, maxTokens int) (string, error) {
	if a.cfg.SiliconflowAPIKey == "" {
		return "", errors.New("未配置硅基流动 API Key，请在服务端环境变量设置 SILICONFLOW_API_KEY")
	}

	body, err := json.Marshal(chatRequest{
		Model: siliconflowModel,
		Messages: []chatMessage{
			{Role: "system", Content: systemPrompt},
			{Role: "user", Content: userContent},
		},
		Temperature: temperature,
		MaxTokens:   maxTokens,
	})
	if err != nil {
		return "", err
	}

	client := &http.Client{Timeout: aiTimeout}
	req, err := http.NewRequest(http.MethodPost,
		strings.TrimRight(a.cfg.SiliconflowBaseURL, "/")+"/chat/completions", bytes.NewReader(body))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+a.cfg.SiliconflowAPIKey)

	resp, err := client.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()

	payload, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return "", err
	}

	var parsed chatResponse
	if err := json.Unmarshal(payload, &parsed); err != nil {
		return "", err
	}
	if resp.StatusCode != http.StatusOK {
		msg := resp.Status
		if parsed.Error != nil && parsed.Error.Message != "" {
			msg = parsed.Error.Message
		}
		return "", errors.New(msg)
	}
	if len(parsed.Choices) == 0 || strings.TrimSpace(parsed.Choices[0].Message.Content) == "" {
		return "", errors.New("AI 返回结果为空")
	}
	return strings.TrimSpace(parsed.Choices[0].Message.Content), nil
}

// flavorAI POST /api/ai/flavor：{text} -> {flavorCn, flavorEn}
func (a *API) flavorAI(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Text string `json:"text"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "请求体格式错误")
		return
	}
	if strings.TrimSpace(req.Text) == "" {
		writeError(w, http.StatusBadRequest, "请输入要处理的风味描述文本")
		return
	}

	raw, err := a.complete(flavorPrompt, req.Text, 0.7, 1000)
	if err != nil {
		a.log.Error("AI 风味处理失败", map[string]any{"error": err.Error()})
		writeError(w, http.StatusBadGateway, err.Error())
		return
	}
	flavorCn, flavorEn, ok := parseAIResponse(raw)
	if !ok {
		writeError(w, http.StatusBadGateway, "AI 返回格式不正确，无法解析中文描述和英文描述")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"flavorCn": flavorCn, "flavorEn": flavorEn})
}

// nameAI POST /api/ai/name：{nameCnPrefix, nameCnSuffix} -> {nameEnPrefix, nameEnSuffix}
func (a *API) nameAI(w http.ResponseWriter, r *http.Request) {
	var req struct {
		NameCnPrefix string `json:"nameCnPrefix"`
		NameCnSuffix string `json:"nameCnSuffix"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "请求体格式错误")
		return
	}
	if strings.TrimSpace(req.NameCnPrefix) == "" && strings.TrimSpace(req.NameCnSuffix) == "" {
		writeError(w, http.StatusBadRequest, "请先输入中文名称")
		return
	}

	userContent := "中文前缀：" + req.NameCnPrefix + "\n中文后缀：" + req.NameCnSuffix
	raw, err := a.complete(namePrompt, userContent, 0.4, 400)
	if err != nil {
		a.log.Error("AI 英文名生成失败", map[string]any{"error": err.Error()})
		writeError(w, http.StatusBadGateway, err.Error())
		return
	}
	prefix, suffix, ok := parseAINameResponse(raw)
	if !ok {
		writeError(w, http.StatusBadGateway, "AI 返回格式不正确，无法解析英文前缀和英文后缀")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"nameEnPrefix": prefix, "nameEnSuffix": suffix})
}
