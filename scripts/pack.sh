#!/bin/sh
# 只生成归档；安装、复制到 profile 和发布均不属于打包步骤。
set -eu
cd "$(dirname "$0")/.."
out=${1:-../构建}
mkdir -p "$out"

# 由 npm 处理作用域名称，不自行拼包名。已有归档不得被静默覆盖。
pack() {
  result=$(npm pack --ignore-scripts --offline --silent "$@") || return 1
  # Windows 版 npm 的标准输出可能使用 CRLF。
  printf '%s' "${result%"$(printf '\r')"}"
}
filename=$(pack --dry-run)
case "$filename" in
  ''|*/*|*\\*) echo 'npm 没有返回有效的归档文件名' >&2; exit 1 ;;
  *.tgz) ;;
  *) echo '预期 npm 返回 .tgz 文件名' >&2; exit 1 ;;
esac
if [ -e "$out/$filename" ] || [ -L "$out/$filename" ]; then
  echo "归档已存在，请核对版本或指定空的输出目录：$out/$filename" >&2
  exit 1
fi
actual=$(pack --pack-destination "$out")
[ "$actual" = "$filename" ] && [ -f "$out/$actual" ] || { echo '实际归档与预览不一致' >&2; exit 1; }
printf '%s/%s\n' "$out" "$actual"
