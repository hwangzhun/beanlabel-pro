// Package logging 提供带大小轮转的文件日志与控制台输出。
// 对齐原 winston 配置：error.log(5MB×5)、combined.log(10MB×10)、控制台彩色输出。
package logging

import (
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

// Level 日志级别。
type Level int

const (
	LevelDebug Level = iota
	LevelInfo
	LevelWarn
	LevelError
)

var (
	levelLabels = map[Level]string{
		LevelDebug: "DEBUG",
		LevelInfo:  "INFO",
		LevelWarn:  "WARN",
		LevelError: "ERROR",
	}
	levelColors = map[Level]string{
		LevelDebug: "\x1b[34m", // blue
		LevelInfo:  "\x1b[32m", // green
		LevelWarn:  "\x1b[33m", // yellow
		LevelError: "\x1b[31m", // red
	}
)

func parseLevel(s string) Level {
	switch strings.ToLower(strings.TrimSpace(s)) {
	case "debug":
		return LevelDebug
	case "warn", "warning":
		return LevelWarn
	case "error":
		return LevelError
	default:
		return LevelInfo
	}
}

// Logger 同时写入控制台、错误日志与全量日志。
type Logger struct {
	mu       sync.Mutex
	level    Level
	console  io.Writer
	errors   *rotatingFile
	combined *rotatingFile
	useColor bool
}

// New 创建日志器，日志目录不存在时自动创建。
func New(dir, level string) (*Logger, error) {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, fmt.Errorf("创建日志目录失败: %w", err)
	}

	errFile, err := newRotatingFile(filepath.Join(dir, "error.log"), 5*1024*1024, 5)
	if err != nil {
		return nil, err
	}
	allFile, err := newRotatingFile(filepath.Join(dir, "combined.log"), 10*1024*1024, 10)
	if err != nil {
		errFile.Close()
		return nil, err
	}

	return &Logger{
		level:    parseLevel(level),
		console:  os.Stdout,
		errors:   errFile,
		combined: allFile,
		useColor: isTerminal(os.Stdout),
	}, nil
}

func isTerminal(f *os.File) bool {
	info, err := f.Stat()
	if err != nil {
		return false
	}
	return info.Mode()&os.ModeCharDevice != 0
}

// Close 关闭底层文件句柄。
func (l *Logger) Close() {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.errors.Close()
	l.combined.Close()
}

func (l *Logger) Debug(msg string, attrs ...map[string]any) { l.log(LevelDebug, msg, first(attrs)) }
func (l *Logger) Info(msg string, attrs ...map[string]any)  { l.log(LevelInfo, msg, first(attrs)) }
func (l *Logger) Warn(msg string, attrs ...map[string]any)  { l.log(LevelWarn, msg, first(attrs)) }
func (l *Logger) Error(msg string, attrs ...map[string]any) { l.log(LevelError, msg, first(attrs)) }

func first(attrs []map[string]any) map[string]any {
	if len(attrs) == 0 {
		return nil
	}
	return attrs[0]
}

func (l *Logger) log(level Level, msg string, attrs map[string]any) {
	if level < l.level {
		return
	}

	now := time.Now()
	suffix := ""
	if len(attrs) > 0 {
		if encoded, err := json.Marshal(attrs); err == nil {
			suffix = " " + string(encoded)
		}
	}

	fileLine := fmt.Sprintf("%s [%s] %s%s\n", now.Format("2006-01-02 15:04:05"), levelLabels[level], msg, suffix)

	l.mu.Lock()
	defer l.mu.Unlock()

	if level == LevelError {
		l.errors.WriteString(fileLine)
	}
	l.combined.WriteString(fileLine)

	label := levelLabels[level]
	if l.useColor {
		label = levelColors[level] + label + "\x1b[0m"
	}
	fmt.Fprintf(l.console, "%s %s: %s%s\n", now.Format("15:04:05"), label, msg, suffix)
}

// rotatingFile 按大小轮转的日志文件。
type rotatingFile struct {
	mu       sync.Mutex
	path     string
	maxSize  int64
	maxFiles int
	file     *os.File
	size     int64
}

func newRotatingFile(path string, maxSize int64, maxFiles int) (*rotatingFile, error) {
	rf := &rotatingFile{path: path, maxSize: maxSize, maxFiles: maxFiles}
	if err := rf.open(); err != nil {
		return nil, err
	}
	return rf, nil
}

func (f *rotatingFile) open() error {
	file, err := os.OpenFile(f.path, os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o644)
	if err != nil {
		return fmt.Errorf("打开日志文件失败 %s: %w", f.path, err)
	}
	info, err := file.Stat()
	if err != nil {
		file.Close()
		return err
	}
	f.file = file
	f.size = info.Size()
	return nil
}

// WriteString 写入一段日志，超出上限时先轮转。
func (f *rotatingFile) WriteString(s string) {
	f.mu.Lock()
	defer f.mu.Unlock()

	if f.file == nil {
		return
	}
	if f.size+int64(len(s)) > f.maxSize && f.size > 0 {
		f.rotate()
	}
	if f.file == nil {
		return
	}
	n, err := f.file.WriteString(s)
	if err != nil {
		return
	}
	f.size += int64(n)
}

func (f *rotatingFile) rotate() {
	f.file.Close()
	f.file = nil

	for i := f.maxFiles - 1; i >= 1; i-- {
		old := fmt.Sprintf("%s.%d", f.path, i)
		next := fmt.Sprintf("%s.%d", f.path, i+1)
		_ = os.Rename(old, next)
	}
	_ = os.Rename(f.path, f.path+".1")
	_ = f.open()
}

func (f *rotatingFile) Close() {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.file != nil {
		f.file.Close()
		f.file = nil
	}
}
