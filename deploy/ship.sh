#!/usr/bin/env bash
set -euo pipefail

HOST="${DEPLOY_HOST:-139.162.170.246}"
SSH_USER="${DEPLOY_SSH_USER:-pakadle}"
SSH_KEY="${DEPLOY_SSH_KEY:-$HOME/.ssh/pakadle_ci}"
REGISTRY_PORT=5000
IMAGE_NAME="pakadle-management"
DEPLOY=1

[ "${1:-}" = "--no-deploy" ] && DEPLOY=0

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO"

ENGINE="$(command -v podman || command -v docker)" || { echo "need podman or docker"; exit 1; }
export GIT_SSH_COMMAND="ssh -i $SSH_KEY -o BatchMode=yes -o ConnectTimeout=10"

say() { printf '\033[1;32m==>\033[0m %s\n' "$*"; }
die() { printf '\033[1;31m!!!\033[0m %s\n' "$*" >&2; exit 1; }

SHA="$(git rev-parse --short HEAD)"
BRANCH="$(git rev-parse --abbrev-ref HEAD)"
[ "$BRANCH" = "main" ] || die "on branch '$BRANCH', not main. Deploy from main."
git remote get-url production >/dev/null 2>&1 \
    || die "no 'production' remote. Add it: git remote add production ssh://$SSH_USER@$HOST/srv/pakadle-management/repo.git"

if ! git diff-index --quiet HEAD --; then
    say "the working tree has uncommitted changes; shipping HEAD ($SHA) without them:"
    git diff-index --name-only HEAD -- | sed 's/^/      /'
fi

CTX="$(mktemp -d)"
trap 'rm -rf "$CTX"; [ -n "${TUNNEL:-}" ] && ssh -S "$TUNNEL" -O exit "$SSH_USER@$HOST" 2>/dev/null || true' EXIT
mkdir -p "$CTX/src"
git archive --format=tar HEAD | tar -x -C "$CTX/src"

say "checks   typecheck, lint, format, tests on $SHA"
( cd "$CTX/src" && npm ci --silent && npm run typecheck && npm run lint && npm run format:check && npm test ) >"$CTX/checks.log" 2>&1 \
    || { tail -40 "$CTX/checks.log"; die "checks failed, nothing shipped"; }
rm -rf "$CTX/src/node_modules" "$CTX/src/shared/node_modules" "$CTX/src/backend/node_modules" "$CTX/src/frontend/node_modules"

say "build    $IMAGE_NAME:$SHA"
"$ENGINE" build -f "$CTX/src/Dockerfile" -t "$IMAGE_NAME:$SHA" "$CTX/src"

say "tunnel   127.0.0.1:$REGISTRY_PORT -> $HOST"
TUNNEL="$CTX/ssh-ctl"
ssh -i "$SSH_KEY" -o BatchMode=yes -M -S "$TUNNEL" -fN \
    -L "$REGISTRY_PORT:127.0.0.1:$REGISTRY_PORT" "$SSH_USER@$HOST"
curl -sf "http://127.0.0.1:$REGISTRY_PORT/v2/" >/dev/null \
    || die "no registry answering through the tunnel"

say "push     $IMAGE_NAME:$SHA"
"$ENGINE" push --tls-verify=false "$IMAGE_NAME:$SHA" "127.0.0.1:$REGISTRY_PORT/$IMAGE_NAME:$SHA"

if [ "$DEPLOY" = 0 ]; then
    say "pushed $SHA, stopping before deploy as asked"
    exit 0
fi

say "deploy   git push production $BRANCH"
git push production "$BRANCH"
