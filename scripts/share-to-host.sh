#!/usr/bin/env bash
# Update the existing imported folders without git subtree pull's automatic commits.
# Only the selected remote branch supplies file content. Host changes stay staged.
set -euo pipefail

share_fail() { printf 'Polyptych sharing: %s\n' "$*" >&2; exit 1; }

share_kind="${1:-}"
case "$share_kind" in
  frontend|backend) shift ;;
  *) share_fail 'Expected frontend or backend.' ;;
esac

if [[ "${1:-}" == '--help' || "${1:-}" == '-h' ]]; then
  cat <<EOF
Usage: bash share-$share_kind.sh [host-repository-directory]

Defaults to ../KambazAtlasPolyptych/$share_kind beside the source repository.
Fetches pushed origin/main, then stages polyptych/ and contracts/ in the host.
Does not commit, push, install dependencies, or change host/.
Uncommitted source edits are excluded; unpushed source commits must be pushed first.
Uncommitted destination edits inside polyptych/ or contracts/ must be handled first.

Optional environment variables:
  POLYPTYCH_SHARE_REMOTE  Source remote (default: origin)
  POLYPTYCH_SHARE_BRANCH  Source branch (default: main)
EOF
  exit 0
fi
[[ $# -le 1 ]] || share_fail 'Expected at most one host repository path; use --help.'

share_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)"
share_source_dir="polyptych_$share_kind"
share_remote="${POLYPTYCH_SHARE_REMOTE:-origin}"
share_branch="${POLYPTYCH_SHARE_BRANCH:-main}"
share_destination="${1:-$share_root/../KambazAtlasPolyptych/$share_kind}"
[[ -d "$share_destination" ]] || share_fail "Host directory does not exist: $share_destination"
share_destination="$(cd -- "$share_destination" && pwd -P)"
share_top="$(git -C "$share_destination" rev-parse --show-toplevel)"
[[ "$share_destination" == "$(cd -- "$share_top" && pwd -P)" ]] \
  || share_fail 'The destination must be the host Git repository root.'
[[ "$share_destination" != "$share_root" ]] || share_fail 'Source and destination must differ.'

# Limit the clean-tree requirement to imported folders. Other staged host edits
# belong to the user and can remain staged alongside the imported changes.
[[ -z "$(git -C "$share_destination" status --porcelain --untracked-files=all -- polyptych contracts)" ]] \
  || share_fail 'Destination polyptych/ or contracts/ has uncommitted edits. Commit or move those edits first.'
for share_prefix in polyptych contracts; do
  git -C "$share_destination" cat-file -e "HEAD:$share_prefix" \
    || share_fail "Destination has no committed $share_prefix/ import. Run the one-time subtree setup first."
done

printf 'Fetching %s/%s from the source repository...\n' "$share_remote" "$share_branch"
git -C "$share_root" fetch --no-tags "$share_remote" "$share_branch"
share_revision="$(git -C "$share_root" rev-parse 'FETCH_HEAD^{commit}')"
for share_prefix in "$share_source_dir" polyptych_contracts; do
  git -C "$share_root" cat-file -e "$share_revision:$share_prefix" \
    || share_fail "Pushed revision has no $share_prefix/ directory."
done

# Avoid accidentally replacing a newer local import with an older pushed copy.
# Staged/uncommitted source edits are intentionally ignored.
if git -C "$share_root" show-ref --verify --quiet "refs/heads/$share_branch"; then
  share_unpushed="$(git -C "$share_root" log --format='%h %s' \
    "$share_revision..refs/heads/$share_branch" -- "$share_source_dir" polyptych_contracts)"
  if [[ -n "$share_unpushed" ]]; then
    printf '%s\n' "$share_unpushed" >&2
    share_fail "Push the source branch $share_branch first; it has unpushed changes to these packages."
  fi
fi

# Import pushed Git objects, not the source working directory. This fetch never
# advances the host's branch or creates an import commit.
git -C "$share_destination" fetch --no-tags "$share_root" "$share_revision"
share_tempdir="$(mktemp -d "${TMPDIR:-/tmp}/polyptych-share.XXXXXX")"
share_patch="$share_tempdir/import.patch"
trap 'rm -f -- "$share_patch"; rmdir -- "$share_tempdir"' EXIT

share_append_patch() {
  local share_from="$1" share_to="$2"
  git -C "$share_destination" diff --no-ext-diff --no-textconv --binary --no-renames \
    --src-prefix="a/$share_to/" --dst-prefix="b/$share_to/" \
    "HEAD:$share_to" "$share_revision:$share_from" -- >> "$share_patch"
}
share_append_patch "$share_source_dir" polyptych
share_append_patch polyptych_contracts contracts

if [[ ! -s "$share_patch" ]]; then
  printf 'Already matches pushed %s/%s (%s). Nothing to stage.\n' \
    "$share_remote" "$share_branch" "${share_revision:0:12}"
  exit 0
fi

# Check both directories before changing either. --index updates the working
# files and stages the same patch; unrelated host files/index entries are kept.
git -C "$share_destination" apply --check --index "$share_patch"
git -C "$share_destination" apply --index "$share_patch"
printf '\nStaged pushed source %s in %s:\n' "${share_revision:0:12}" "$share_destination"
git -C "$share_destination" diff --cached --stat -- polyptych contracts
printf '\nReview these changes in the host repository, then commit and push when ready.\n'
