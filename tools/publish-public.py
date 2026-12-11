#!/usr/bin/env python3
"""把当前源码按白名单导出成一份干净快照，提交到公开仓库。

公开仓库只承载「当前完整项目」的发布快照，不包含本地开发历史：
每次运行取一个临时目录、克隆公开仓库、用白名单覆盖内容、提交并推送，
因此公开仓库里只有历次发布点，没有开发过程中的中间提交。

用法：
    python3 tools/publish-public.py                 # 提交信息取当前版本号
    python3 tools/publish-public.py -m "自定义说明"
"""
import argparse
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PUBLIC_REPO = "https://github.com/shayuyue114514-ship-it/laser-logic-gates.git"

# 白名单：只有这些文件与目录会进入公开仓库；docs、dist、缓存与字体原始文件都不在其中
INCLUDE_FILES = [
    "index.html", "editor.html", "mobile.html",
    "worker.js", "wrangler.jsonc",
    "README.md", "LICENSE", "基本逻辑.md",
    "favicon.svg", "robots.txt", "sitemap.xml", ".gitignore",
]
INCLUDE_DIRS = ["css", "js", "tools"]

# 复制时跳过的东西：字节码缓存与 macOS 的目录说明文件
SKIP_NAMES = {"__pycache__", ".DS_Store"}


def read_version():
    """从 config.js 读当前版本号，用作默认提交信息。"""
    text = (ROOT / "js" / "config.js").read_text(encoding="utf-8")
    m = re.search(r'appVersion:\s*"([^"]+)"', text)
    return m.group(1) if m else "unknown"


def copy_filtered(src, dst):
    """复制目录，跳过 SKIP_NAMES 里的名字。"""
    dst.mkdir(parents=True, exist_ok=True)
    for item in src.iterdir():
        if item.name in SKIP_NAMES:
            continue
        target = dst / item.name
        if item.is_dir():
            copy_filtered(item, target)
        else:
            shutil.copy2(item, target)


def drop_worktree(repo_dir):
    """清空仓库工作区，只留 .git；随后按白名单整体重建。"""
    for item in repo_dir.iterdir():
        if item.name == ".git":
            continue
        if item.is_dir():
            shutil.rmtree(item)
        else:
            item.unlink()


def run(cmd, cwd=None):
    """跑一条命令，失败时打印输出并以非零码退出。"""
    result = subprocess.run(cmd, cwd=cwd, text=True, capture_output=True)
    if result.returncode != 0:
        print(result.stdout)
        print(result.stderr, file=sys.stderr)
        sys.exit(result.returncode)
    return result.stdout


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("-m", "--message", default=None, help="提交信息")
    args = parser.parse_args()
    version = read_version()
    message = args.message or f"同步公开版本 {version}"

    with tempfile.TemporaryDirectory(prefix="llg-public-") as tmp:
        repo_dir = Path(tmp) / "repo"
        # 克隆公开仓库：它只保留发布提交，克隆下来后在它之上追加一条
        print(f"克隆 {PUBLIC_REPO}")
        run(["git", "clone", "--depth", "1", PUBLIC_REPO, str(repo_dir)])
        drop_worktree(repo_dir)

        # 按白名单铺入当前源码
        for name in INCLUDE_FILES:
            shutil.copy2(ROOT / name, repo_dir / name)
        for name in INCLUDE_DIRS:
            copy_filtered(ROOT / name, repo_dir / name)

        # 有变化才提交：内容与上次快照相同时只提示，不产生空提交
        run(["git", "add", "-A"], cwd=repo_dir)
        diff = subprocess.run(["git", "diff", "--cached", "--quiet"], cwd=repo_dir)
        if diff.returncode == 0:
            print("公开仓库内容没有变化，跳过提交")
            return
        run(["git", "commit", "-m", message], cwd=repo_dir)
        run(["git", "push", "origin", "HEAD:main"], cwd=repo_dir)
        print(f"已推送公开版本 {version}")


if __name__ == "__main__":
    main()
