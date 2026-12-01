#!/usr/bin/env bash
# 每天跑一次：抓数据 → 构建 → 有变化就提交并推送。
# 本机 cron 用这个脚本，比在 crontab 里堆一长串命令可靠。
#
# 用法:
#   ./scripts/daily.sh              # 抓取 + 构建 + 有变化则 commit & push
#   ./scripts/daily.sh --no-push    # 只抓取 + 构建 + commit，不 push
#
# crontab 示例（每天北京时间 10:10 和 22:10）：
#   10 10,22 * * * /path/to/epic-free-games/scripts/daily.sh >> /tmp/epic-free-games.log 2>&1

set -uo pipefail

cd "$(dirname "$0")/.." || exit 1

NODE="${NODE:-node}"
if ! command -v "$NODE" >/dev/null 2>&1; then
  # cron 的 PATH 很短，常见安装位置兜底
  for c in /usr/local/bin/node /opt/homebrew/bin/node "$HOME/.nvm/versions/node"/*/bin/node; do
    [ -x "$c" ] && NODE="$c" && break
  done
fi

log() { printf '[%s] %s\n' "$(TZ=Asia/Shanghai date '+%F %T')" "$*"; }

log "开始更新"
if ! "$NODE" scripts/fetch-games.mjs; then
  log "抓取失败，保留现有数据，退出"
  exit 1
fi

if ! "$NODE" scripts/build.mjs; then
  log "构建失败，退出"
  exit 1
fi

# 不在 git 仓库里就到此为止（纯手动部署的场景）
if ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  log "当前目录不是 git 仓库，跳过提交"
  exit 0
fi

if git diff --quiet -- data/games.json data/widget.json assets/games.js; then
  log "数据无变化，跳过提交"
  exit 0
fi

git add data/games.json data/widget.json assets/games.js
git commit -q -m "chore: 更新免费游戏数据 $(TZ=Asia/Shanghai date '+%F %H:%M')" || {
  log "提交失败"
  exit 1
}
log "已提交"

if [ "${1:-}" = "--no-push" ]; then
  log "按参数要求不推送"
  exit 0
fi

if git remote | grep -q .; then
  git push -q && log "已推送" || log "推送失败（检查远端/凭证）"
else
  log "没有配置远端，跳过推送"
fi
