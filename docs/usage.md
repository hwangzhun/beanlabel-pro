# 使用说明

## 标签与打印

1. `#/edit` 为标签管理入口。输入管理密码后，可以新建、搜索、编辑和删除标签。密码通过后端环境变量 `ADMIN_PASSWORD` 设置（无默认值，未配置则无法登录）。
2. `#/print` 为默认打印台。选择标签，设置烘焙日期、重量和数量后加入队列。打印参数只影响队列副本。
3. 点击预览检查 A4 排版，再下载 PDF。105×74 mm 横版每页 8 张，60×85 mm 每页 9 张；不同尺寸自动换页。
4. PDF 为 300 DPI 图片型文件。打印请选择“实际大小 / 100%”，避免缩放。

打印队列保存在当前标签页的 sessionStorage，刷新或往返管理页可以恢复，关闭标签页后结束。Safari 如未自动下载，可点击生成后的下载链接保存或分享文件。

## 字体与图片

界面与标签使用 MiSans VF，字体遵循[小米字体许可](https://hyperos.mi.com/font/zh/)。图片统一放在 `public/`，通过 `/flags/...` 等路径访问。

导出 PDF 前会等待字体和图片加载；加载失败会停止导出，保留队列。可执行 `node scripts/check-font.js` 检查字体 CDN。

当前前端在浏览器内生成 PDF。旧 `/api/export-pdf` 接口已下线，后端固定返回 `410`；打印历史与统计改由 `/api/print-history`、`/api/print-stats` 提供。

## 单元测试

```bash
npm test
```

覆盖分页布局（`paginateQueue`、`fitLabel`、`getPrintGrid`）与打印队列的序列化/恢复，不依赖后端和浏览器。
