#!/bin/zsh
# Zero-token job: keep the link-preview (og:*) card on the next outing.
# Runs `tools/set_og_card.py --auto` in a dedicated clone of main (never the owner's
# working checkout). If anything changed: branch, commit, push, PR, merge.
# Log: ~/Sidekick-AI/lead/HIKING-OG-AUTO/log.txt
set -u
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"

BASE="$HOME/Sidekick-AI/lead/HIKING-OG-AUTO"
CLONE="$BASE/repo"
LOG="$BASE/log.txt"
REPO="mtt001/8366-hiking"
mkdir -p "$BASE"

log() { print -r -- "$(date '+%Y-%m-%d %H:%M:%S') $*" >> "$LOG"; }
die() { log "ERROR: $*"; exit 1; }

# one run at a time
LOCK="$BASE/run.lock"
if ! mkdir "$LOCK" 2>/dev/null; then
  # stale lock (> 30 min) is removed, otherwise skip this run
  if [[ -n "$(find "$LOCK" -maxdepth 0 -mmin +30 2>/dev/null)" ]]; then
    rmdir "$LOCK" 2>/dev/null; mkdir "$LOCK" 2>/dev/null || exit 0
  else
    log "another run in progress; skip"; exit 0
  fi
fi
trap 'rmdir "$LOCK" 2>/dev/null' EXIT

log "start"

if [[ ! -d "$CLONE/.git" ]]; then
  gh repo clone "$REPO" "$CLONE" >> "$LOG" 2>&1 || die "clone failed"
fi
cd "$CLONE" || die "cannot cd to $CLONE"

# always start from a pristine, up-to-date main
git fetch origin main >> "$LOG" 2>&1 || die "fetch failed"
git checkout -q -f main >> "$LOG" 2>&1 || die "checkout main failed"
git reset -q --hard origin/main >> "$LOG" 2>&1 || die "reset failed"
git clean -fdq >> "$LOG" 2>&1

if ! grep -q -- '--auto' tools/set_og_card.py 2>/dev/null; then
  die "main does not have set_og_card.py --auto yet"
fi

out="$(python3 tools/set_og_card.py --auto 2>&1)"
rc=$?
log "set_og_card rc=$rc: $out"
(( rc == 0 )) || die "set_og_card.py failed"

if [[ -z "$(git status --porcelain)" ]]; then
  log "no change"
  exit 0
fi

stamp="$(date '+%Y%m%d-%H%M')"
branch="og-auto-$stamp"
git checkout -q -b "$branch" >> "$LOG" 2>&1 || die "branch failed"
git add docs >> "$LOG" 2>&1
git commit -q -m "Auto-update link-preview card for the next outing

$out

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>" >> "$LOG" 2>&1 || die "commit failed"
git push -q origin "$branch" >> "$LOG" 2>&1 || die "push failed"

pr_url="$(gh pr create --repo "$REPO" --base main --head "$branch" \
  --title "Auto: link-preview card $stamp" \
  --body "Automatic update by tools/og_autoupdate.sh.

$out" 2>> "$LOG")" || die "pr create failed"
log "PR: $pr_url"

gh pr merge "$pr_url" --repo "$REPO" --merge --delete-branch >> "$LOG" 2>&1 || die "merge failed ($pr_url)"
log "merged $pr_url"

git checkout -q -f main >> "$LOG" 2>&1
git reset -q --hard origin/main >> "$LOG" 2>&1
exit 0
