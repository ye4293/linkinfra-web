#!/usr/bin/env python3
"""团队（主账号与成员账号）界面走查用的环境：后端、模拟上游、前端和无头 Chrome。

后端用一个新建的临时目录里的全新 SQLite 库，不连接任何已有的数据库。

用法（在前端仓库根目录）：

    # 1. 后端的二进制（在后端仓库里）：go build -o /tmp/one-api .
    # 2. 前端按下面的后端地址构建一次：
    NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:39301 npx next build
    # 3. 启动环境（一直运行，Ctrl+C 或 SIGTERM 时把几个进程都停掉）：
    ONE_API_BIN=/tmp/one-api python3 scripts/team-walkthrough/launch.py
    # 4. 另开一个终端运行走查。每次走查要用新启动的环境（库里只有 root）：
    node scripts/team-walkthrough/walk.mjs

    # 新前端配旧后端：ONE_API_BIN 指向旧版本的二进制，运行 walk-old-backend.mjs。

需要：python3、node 22.5 以上（走查脚本用到自带的 WebSocket 和 node:sqlite）、Chrome
（不在默认位置时用环境变量 CHROME 指定）。
运行目录（库文件、各进程的日志、截图）和端口记在一个状态文件里，走查脚本从那里读；
状态文件默认在系统临时目录下，可以用环境变量 TEAM_WALK_STATE 改。
"""
import http.server
import json
import os
import signal
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
BACKEND = os.environ.get("ONE_API_BIN", "")
FRONTEND = os.path.abspath(os.environ.get("WEB_DIR", os.path.join(HERE, "..", "..")))
CHROME = os.environ.get("CHROME", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
STATE = os.environ.get("TEAM_WALK_STATE", os.path.join(tempfile.gettempdir(), "team-walkthrough-current.json"))
PORTS = {"backend": 39301, "frontend": 39302, "chrome": 39303, "upstream": 39304}
# 只用于这个本地环境里的会话签名
SECRET = "local-e2e-secret-not-used-anywhere-else"

if not BACKEND or not os.path.isfile(BACKEND):
    sys.exit("请用环境变量 ONE_API_BIN 指定后端的二进制（见本文件开头的用法）")
if not os.path.isdir(os.path.join(FRONTEND, ".next")):
    sys.exit("前端还没有构建（见本文件开头的用法）：" + FRONTEND)
if not os.path.isfile(CHROME):
    sys.exit("找不到 Chrome，请用环境变量 CHROME 指定：" + CHROME)

run_dir = tempfile.mkdtemp(prefix="team-walkthrough-")
processes = []


class Upstream(http.server.BaseHTTPRequestHandler):
    """只会回答 chat completions 的模拟上游，用量是固定的。"""

    def log_message(self, *args):
        pass

    def do_POST(self):
        length = int(self.headers.get("Content-Length") or 0)
        try:
            request = json.loads(self.rfile.read(length) or b"{}")
        except ValueError:
            request = {}
        body = json.dumps({
            "id": "chatcmpl-mock", "object": "chat.completion", "created": int(time.time()),
            "model": request.get("model", "gpt-3.5-turbo"),
            "choices": [{"index": 0, "message": {"role": "assistant", "content": "ok"}, "finish_reason": "stop"}],
            "usage": {"prompt_tokens": 20000, "completion_tokens": 10000, "total_tokens": 30000},
        }).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def start(name, command, cwd, env):
    log = open(os.path.join(run_dir, name + ".log"), "w")
    process = subprocess.Popen(command, cwd=cwd, env=env, stdout=log, stderr=subprocess.STDOUT)
    processes.append((name, process))
    return process


def wait_http(name, url, seconds=90):
    deadline = time.time() + seconds
    while time.time() < deadline:
        for process_name, process in processes:
            if process.poll() is not None:
                raise RuntimeError("%s exited early, see %s" % (process_name, run_dir))
        try:
            with urllib.request.urlopen(url, timeout=2) as response:
                if response.status < 500:
                    return
        except Exception:
            time.sleep(0.3)
    raise RuntimeError("%s did not become ready, see %s" % (name, run_dir))


def stop(*_):
    if os.path.exists(STATE):
        os.remove(STATE)
    for name, process in reversed(processes):
        if process.poll() is None:
            process.send_signal(signal.SIGTERM)
    for name, process in processes:
        try:
            process.wait(timeout=15)
        except subprocess.TimeoutExpired:
            process.kill()
    sys.exit(0)


signal.signal(signal.SIGTERM, stop)
signal.signal(signal.SIGINT, stop)

base_env = {"PATH": os.environ.get("PATH", ""), "HOME": os.environ.get("HOME", "")}
try:
    upstream = http.server.ThreadingHTTPServer(("127.0.0.1", PORTS["upstream"]), Upstream)
    threading.Thread(target=upstream.serve_forever, daemon=True).start()

    start("backend", [os.path.abspath(BACKEND), "--log-dir", os.path.join(run_dir, "backend-logs")], run_dir, dict(
        base_env, NODE_TYPE="master", SQLITE_PATH=os.path.join(run_dir, "one-api.db"),
        PORT=str(PORTS["backend"]), GIN_MODE="release", SESSION_SECRET="ui-walk-session-secret"))
    wait_http("backend", "http://127.0.0.1:%d/api/status" % PORTS["backend"])

    start("frontend", [os.path.join(FRONTEND, "node_modules", ".bin", "next"), "start", "-p", str(PORTS["frontend"]), "-H", "127.0.0.1"], FRONTEND, dict(
        base_env, NEXT_PUBLIC_API_BASE_URL="http://127.0.0.1:%d" % PORTS["backend"],
        NEXTAUTH_URL="http://127.0.0.1:%d" % PORTS["frontend"], NEXTAUTH_SECRET=SECRET,
        AUTH_TRUST_HOST="true", NEXT_TELEMETRY_DISABLED="1"))
    wait_http("frontend", "http://127.0.0.1:%d/sign-in" % PORTS["frontend"])

    start("chrome", [CHROME, "--headless=new", "--remote-debugging-port=%d" % PORTS["chrome"],
                     "--user-data-dir=" + os.path.join(run_dir, "chrome-profile"), "--no-first-run",
                     "--no-default-browser-check", "--disable-gpu", "--window-size=1440,900", "about:blank"], run_dir, base_env)
    wait_http("chrome", "http://127.0.0.1:%d/json/version" % PORTS["chrome"])

    with open(STATE, "w") as handle:
        json.dump({"run_dir": run_dir, "ports": PORTS, "secret": SECRET, "frontend": FRONTEND}, handle)
    print("ready: " + run_dir, flush=True)
    while True:
        time.sleep(1)
        for name, process in processes:
            if process.poll() is not None:
                print("%s exited with %s" % (name, process.returncode), flush=True)
                stop()
except Exception as error:
    print("failed: %s" % error, flush=True)
    stop()
