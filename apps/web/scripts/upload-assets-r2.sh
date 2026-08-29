#!/bin/bash
# Mirrors public/models/** into the Cloudflare R2 assets bucket.
# R2 is S3-compatible, so the standard aws CLI works against a custom endpoint.
#
# Requires these exported in your shell — never commit them:
#   R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY
set -euo pipefail

BUCKET="${R2_BUCKET:-atomic-rig-assets}"
: "${R2_ACCOUNT_ID:?set R2_ACCOUNT_ID}"
: "${R2_ACCESS_KEY_ID:?set R2_ACCESS_KEY_ID}"
: "${R2_SECRET_ACCESS_KEY:?set R2_SECRET_ACCESS_KEY}"

ENDPOINT="https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com"
SRC="$(cd "$(dirname "$0")/.." && pwd)/public/models"

export AWS_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID"
export AWS_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY"
export AWS_DEFAULT_REGION=auto

echo "Uploading $SRC -> s3://$BUCKET/models/"
aws s3 sync "$SRC" "s3://$BUCKET/models/" \
  --endpoint-url "$ENDPOINT" \
  --checksum-algorithm CRC32 \
  --exclude "*.full.ply" \
  --exclude "*.decimated.ply" \
  --exclude ".DS_Store" \
  --cache-control "public, max-age=31536000, immutable" \
  "$@"

echo
echo "Done. Set NEXT_PUBLIC_ASSET_CDN_URL to the bucket's public base URL."
