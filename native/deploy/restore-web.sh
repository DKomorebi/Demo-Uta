#!/usr/bin/env bash
# 仅使用匹配的成功发布任务。找不到存档时从标签重建，API 或校验失败则停止。
set -euo pipefail
archive="web-release-$TARGET_SHA"
runs=$(gh api "repos/$GITHUB_REPOSITORY/actions/workflows/release.yml/runs?event=push&status=success&head_sha=$TARGET_SHA&per_page=100" \
  --jq '.workflow_runs[].id')
for run in $runs; do
  available=$(gh api "repos/$GITHUB_REPOSITORY/actions/runs/$run/artifacts" \
    --jq ".artifacts[] | select(.name == \"$archive\" and .expired == false) | .id")
  if [[ -n "$available" ]]; then
    gh run download "$run" --repo "$GITHUB_REPOSITORY" --name "$archive"
    echo "restored=true" >> "$GITHUB_OUTPUT"
    echo "使用 Web Release 运行 $run 的归档" >> "$GITHUB_STEP_SUMMARY"
    exit 0
  fi
done
echo "没有可用归档，从目标标签重新构建" >> "$GITHUB_STEP_SUMMARY"
