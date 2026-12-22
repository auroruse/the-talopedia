#!/bin/zsh
# Publishes from the built editor to the local server: an edit, a conflict, an edit for review and its acceptance.
# Then reads, declines and accepts what waits on the built Reviews page, as the admin and as a writer.
#
#   PUBLIC_TALOPEDIA_SERVER=http://localhost:8790 npm run build && zsh scripts/editor-publish-test.sh
#
# The server keeps its own copy of the repository for the run, gone again when it finishes. Nothing is sent anywhere.
set -eu
cd "$(dirname "$0")/.."
DIR=$(mktemp -d)
cp scripts/editor-publish-test.js dist/publish-test.js
mkdir -p dist/publish-test
sed 's#</body>#<script src="/publish-test.js"></script></body>#' dist/edit/index.html > dist/publish-test/index.html
cp scripts/review-test.js dist/review-test.js
mkdir -p dist/review-test
sed 's#</body>#<script src="/review-test.js"></script></body>#' dist/review/index.html > dist/review-test/index.html
node server/local.mjs "$DIR/repo" >/dev/null 2>&1 &
SERVER=$!
python3 -m http.server 4332 -d dist >/dev/null 2>&1 &
SITE=$!
trap 'kill $SERVER $SITE 2>/dev/null; rm -rf dist/publish-test dist/publish-test.js dist/review-test dist/review-test.js "$DIR"' EXIT
sleep 4
SESSION=$(node -p "Buffer.from(JSON.stringify({ login: 'SwiftorArrow', exp: 4e9 })).toString('base64url') + '.local'")
OUT=$(node scripts/editor-run.mjs "http://localhost:4332/publish-test/?a=skjarnish-armed-forces#avium_session=$SESSION")
print -r -- "$OUT"
ADMIN=$(node -p "Buffer.from(JSON.stringify({ login: 'auroruse', exp: 4e9 })).toString('base64url') + '.local'")
READ=$(node scripts/editor-run.mjs "http://localhost:4332/review-test/#avium_session=$ADMIN")
print -r -- "$READ"
[[ -n "$OUT" && "$OUT" != *FAIL* && -n "$READ" && "$READ" != *FAIL* ]]
