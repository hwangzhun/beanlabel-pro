#!/usr/bin/env python3
"""部署 BeanLabel Pro 到 Lighthouse test 服务器。

通过 SFTP 上传本地 deploy/ 下的 bin、dist、public，保留服务器 /opt/beanlabel/data 标签数据。

凭据一律从环境变量读取，绝不写进仓库：
    BEANLABEL_HOST      服务器地址（必填），例如 1.2.3.4
    BEANLABEL_USER      SSH 用户（默认 ubuntu）
    BEANLABEL_PASSWORD  SSH 密码（可选；不填则使用密钥认证）
    BEANLABEL_KEY_PATH  SSH 私钥路径（可选，密码为空时使用）
    BEANLABEL_SSH_PORT  SSH 端口（默认 22）

用法：
    BEANLABEL_HOST=1.2.3.4 BEANLABEL_KEY_PATH=~/.ssh/id_ed25519 python deploy_to_server.py
"""
import os
import sys
import paramiko

HOST = os.environ.get("BEANLABEL_HOST", "").strip()
USER = os.environ.get("BEANLABEL_USER", "ubuntu").strip()
PASSWORD = os.environ.get("BEANLABEL_PASSWORD", "")
KEY_PATH = os.path.expanduser(os.environ.get("BEANLABEL_KEY_PATH", ""))
SSH_PORT = int(os.environ.get("BEANLABEL_SSH_PORT", "22"))
REMOTE_ROOT = "/opt/beanlabel"
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
LOCAL_BIN = os.path.join(ROOT, "deploy", "bin", "beanlabel-server")
LOCAL_DIST = os.path.join(ROOT, "dist")
LOCAL_PUBLIC = os.path.join(ROOT, "public")


def _die(msg):
    print(f"错误：{msg}")
    sys.exit(1)


def main():
    if not HOST:
        _die("未设置 BEANLABEL_HOST 环境变量")
    if not PASSWORD and not KEY_PATH:
        _die("请设置 BEANLABEL_PASSWORD 或 BEANLABEL_KEY_PATH 其中之一")

    connect_kwargs = {
        "hostname": HOST,
        "username": USER,
        "port": SSH_PORT,
        "timeout": 20,
    }
    if PASSWORD:
        connect_kwargs["password"] = PASSWORD
    if KEY_PATH:
        connect_kwargs["key_filename"] = KEY_PATH

    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    client.connect(**connect_kwargs)
    sftp = client.open_sftp()

    def run(cmd, use_sudo=False):
        if use_sudo:
            if PASSWORD:
                cmd = f"echo '{PASSWORD}' | sudo -S -p '' {cmd}"
            else:
                cmd = f"sudo -n {cmd}"
        stdin, stdout, stderr = client.exec_command(cmd)
        out = stdout.read().decode()
        err = stderr.read().decode()
        rc = stdout.channel.recv_exit_status()
        return rc, out, err

    def run_sudo(cmd):
        return run(cmd, use_sudo=True)

    print("=== 1. 验证服务器状态 ===")
    rc, out, _ = run("whoami")
    print(f"登录用户: {out.strip()}")

    # 确认远程部署目录存在
    rc, out, _ = run("ls -d /opt/beanlabel 2>/dev/null")
    if rc != 0:
        print("错误：/opt/beanlabel 不存在")
        sys.exit(1)

    # 确认数据文件
    rc, out, _ = run("ls -la /opt/beanlabel/data/")
    print("当前服务器 data 目录：")
    print(out)

    print("=== 2. 备份服务器标签数据 ===")
    timestamp = client.exec_command("date +%Y%m%d_%H%M%S")[1].read().decode().strip()
    backup_path = f"/opt/beanlabel/backup_data_{timestamp}"
    rc, out, err = run_sudo(f"cp -r /opt/beanlabel/data {backup_path}")
    if rc != 0:
        print(f"备份失败: {err}")
        sys.exit(1)
    print(f"数据已备份到: {backup_path}")

    print("=== 3. 上传新版本文件 ===")
    # 上传二进制
    local_bin = LOCAL_BIN
    remote_bin_tmp = "/tmp/beanlabel-server.new"
    print(f"上传二进制 ({os.path.getsize(local_bin)} 字节)...")
    sftp.put(local_bin, remote_bin_tmp)
    print("二进制上传完成")

    # 上传 dist（前端）
    local_dist = LOCAL_DIST
    print("上传 dist/ 前端产物...")
    run_sudo("rm -rf /tmp/beanlabel_dist_new")
    run("mkdir -p /tmp/beanlabel_dist_new")
    _upload_dir(sftp, local_dist, "/tmp/beanlabel_dist_new")
    print("dist 上传完成")

    # 上传 public（静态资源）
    local_public = LOCAL_PUBLIC
    print("上传 public/ 静态资源...")
    run_sudo("rm -rf /tmp/beanlabel_public_new")
    run("mkdir -p /tmp/beanlabel_public_new")
    _upload_dir(sftp, local_public, "/tmp/beanlabel_public_new")
    print("public 上传完成")

    print("=== 4. 停止服务（替换二进制前需先停）===")
    rc, out, err = run_sudo("systemctl stop beanlabel")
    if rc != 0:
        print(f"停止服务失败: {err}")
        sys.exit(1)
    print("服务已停止")

    print("=== 5. 替换文件（保留 data）===")
    # 替换二进制（root 属主，755 权限，beanlabel 可读可执行）
    rc, out, err = run_sudo(
        f"cp /tmp/beanlabel-server.new {REMOTE_ROOT}/bin/beanlabel-server "
        f"&& chmod 755 {REMOTE_ROOT}/bin/beanlabel-server"
    )
    if rc != 0:
        print(f"替换二进制失败: {err}")
        sys.exit(1)

    # 替换 dist（root 属主，644 权限即可读）
    rc, out, err = run_sudo(
        f"rm -rf {REMOTE_ROOT}/dist/* && cp -r /tmp/beanlabel_dist_new/* {REMOTE_ROOT}/dist/ "
        f"&& chmod -R a+rX {REMOTE_ROOT}/dist"
    )
    if rc != 0:
        print(f"替换 dist 失败: {err}")
        sys.exit(1)

    # 替换 public
    rc, out, err = run_sudo(
        f"rm -rf {REMOTE_ROOT}/public/* && cp -r /tmp/beanlabel_public_new/* {REMOTE_ROOT}/public/ "
        f"&& chmod -R a+rX {REMOTE_ROOT}/public"
    )
    if rc != 0:
        print(f"替换 public 失败: {err}")
        sys.exit(1)

    print("文件替换完成")

    print("=== 6. 验证 data 数据完整性 ===")
    rc, out, _ = run("ls -la /opt/beanlabel/data/")
    print(out)

    print("=== 7. 重启服务 ===")
    rc, out, err = run_sudo("systemctl start beanlabel")
    if rc != 0:
        print(f"启动失败: {err}")
        sys.exit(1)
    print("服务已启动")

    # 等待服务启动
    import time
    time.sleep(3)

    print("=== 8. 验证服务状态 ===")
    rc, out, _ = run("systemctl is-active beanlabel")
    print(f"服务状态: {out.strip()}")

    rc, out, _ = run("curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:80/ 2>/dev/null")
    print(f"HTTP 状态码: {out.strip()}")

    sftp.close()
    client.close()
    print("=== 部署完成 ===")


def _upload_dir(sftp, local_dir, remote_dir):
    """递归上传目录内容到远程目录。"""
    for name in os.listdir(local_dir):
        local_path = os.path.join(local_dir, name)
        remote_path = remote_dir + "/" + name
        if os.path.isdir(local_path):
            sftp.mkdir(remote_path)
            _upload_dir(sftp, local_path, remote_path)
        else:
            sftp.put(local_path, remote_path)


if __name__ == "__main__":
    main()
