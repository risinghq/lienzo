#!/bin/sh
# Runs part I of N of the checks, given as I/N. The first part also does the
# checks that do not split. Every part builds, since the tests open the built
# canvas.
set -eu

part=$1

bun run --workspaces --if-present build

if [ "${part%%/*}" = 1 ]; then
  bun run --workspaces --if-present typecheck
  bun run lint
  bun run format:check
fi

for package in packages/lienzo apps/edge; do
  (cd "$package" && bun test --shard="$part")
done
