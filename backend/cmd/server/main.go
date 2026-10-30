// Command server 是 BeanLabel Pro 的 Go 后端。
// 从项目根目录启动：beanlabel-server -root .
package main

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"beanlabel/backend/internal/config"
	"beanlabel/backend/internal/httpapi"
	"beanlabel/backend/internal/logging"
	"beanlabel/backend/internal/store"
)

func main() {
	cfg := config.Load()

	log, err := logging.New(cfg.LogDir, cfg.LogLevel)
	if err != nil {
		fmt.Fprintln(os.Stderr, "初始化日志失败:", err)
		os.Exit(1)
	}
	defer log.Close()

	// 配置解析期发现的问题（如限流参数非法）在日志就绪后统一输出。
	for _, warning := range cfg.Warnings {
		log.Warn("配置告警", map[string]any{"detail": warning})
	}

	templates, err := store.NewTemplates(cfg.TemplatesFile, log)
	if err != nil {
		log.Error("初始化模板存储失败", map[string]any{"error": err.Error()})
		os.Exit(1)
	}
	history := store.NewHistory(cfg.HistoryFile, log)

	server := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           httpapi.New(cfg, log, templates, history),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      60 * time.Second,
		IdleTimeout:       120 * time.Second,
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	errCh := make(chan error, 1)
	go func() { errCh <- server.ListenAndServe() }()

	log.Info("服务器已启动", map[string]any{
		"url":      "http://localhost:" + cfg.Port,
		"dataFile": cfg.TemplatesFile,
		"logDir":   cfg.LogDir,
	})

	select {
	case err := <-errCh:
		if err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Error("服务器启动失败", map[string]any{"error": err.Error()})
			os.Exit(1)
		}
	case <-ctx.Done():
		log.Info("收到停止信号，正在关闭服务...")
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if err := server.Shutdown(shutdownCtx); err != nil {
			log.Error("关闭服务失败", map[string]any{"error": err.Error()})
		}
		log.Info("服务器已停止")
	}
}
