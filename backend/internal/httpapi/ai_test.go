package httpapi

import "testing"

func TestParseAIResponse(t *testing.T) {
	okCases := []struct {
		name string
		text string
		cn   string
		en   string
	}{
		{"单行全角冒号", "中文描述：油桃、蜜饯 英文描述：Oil Peach, Preserves", "油桃、蜜饯", "Oil Peach, Preserves"},
		{"单行半角冒号", "中文描述:茉莉花 英文描述:Jasmine", "茉莉花", "Jasmine"},
		{"多行换行", "中文描述：\n油桃、蜜饯\n英文描述：\nOil Peach, Preserves", "油桃、蜜饯", "Oil Peach, Preserves"},
		{"缩写标签", "中文：甜橙 英文：Sweet Orange", "甜橙", "Sweet Orange"},
	}
	for _, c := range okCases {
		t.Run(c.name, func(t *testing.T) {
			cn, en, ok := parseAIResponse(c.text)
			if !ok || cn != c.cn || en != c.en {
				t.Fatalf("parseAIResponse(%q) = (%q,%q,%v)，期望 (%q,%q,true)", c.text, cn, en, ok, c.cn, c.en)
			}
		})
	}

	failCases := []struct {
		name string
		text string
	}{
		{"仅中文一方", "中文描述：油桃"},
		{"仅英文一方", "英文描述：Oil Peach"},
		{"空串", ""},
		{"乱格式", "没有标签的纯文本"},
	}
	for _, c := range failCases {
		t.Run(c.name, func(t *testing.T) {
			if _, _, ok := parseAIResponse(c.text); ok {
				t.Fatalf("parseAIResponse(%q) 应返回 ok=false，实际 ok=true", c.text)
			}
		})
	}
}

func TestParseAINameResponse(t *testing.T) {
	okCases := []struct {
		name   string
		text   string
		prefix string
		suffix string
	}{
		{"两行输出", "英文前缀：Ethiopia\n英文后缀：Yirgacheffe", "Ethiopia", "Yirgacheffe"},
		{"仅前缀", "英文前缀：Ethiopia", "Ethiopia", ""},
		{"仅后缀且前缀留空", "英文前缀：\n英文后缀：Bold", "", "Bold"},
		{"仅后缀且缺前缀行", "英文后缀：Bold", "", "Bold"},
		{"占位词括号空", "英文前缀：（空）\n英文后缀：Bold", "", "Bold"},
		{"占位词N/A", "英文前缀：N/A\n英文后缀：Bold", "", "Bold"},
		{"占位词无", "英文前缀：无\n英文后缀：Bold", "", "Bold"},
		{"Markdown加粗", "**英文前缀：** Ethiopia\n**英文后缀：** Yirgacheffe", "Ethiopia", "Yirgacheffe"},
		{"单行兜底点分隔", "英文名：Ethiopia · Yirgacheffe", "Ethiopia", "Yirgacheffe"},
	}
	for _, c := range okCases {
		t.Run(c.name, func(t *testing.T) {
			prefix, suffix, ok := parseAINameResponse(c.text)
			if !ok || prefix != c.prefix || suffix != c.suffix {
				t.Fatalf("parseAINameResponse(%q) = (%q,%q,%v)，期望 (%q,%q,true)", c.text, prefix, suffix, ok, c.prefix, c.suffix)
			}
		})
	}

	for _, c := range []string{"", "无关文本", "英文前缀：\n英文后缀：", "英文前缀：（未填写）\n英文后缀：无"} {
		if _, _, ok := parseAINameResponse(c); ok {
			t.Fatalf("parseAINameResponse(%q) 应返回 ok=false，实际 ok=true", c)
		}
	}
}
