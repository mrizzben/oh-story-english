# API Fallback Image Generation

Use this only when no built-in image tool is available or the author asks for the API path. GPT-Image-2.6 returns base64; do not pass `response_format`. With no reference image, use text-to-image; with a reference image, use image-to-image.

## Environment Variables

| Variable | Required | Default | Notes |
|:---------|:---------|:--------|:------|
| `GPT_IMAGE_API_KEY` | Yes | — | API key for OpenAI or a compatible proxy |
| `GPT_IMAGE_BASE_URL` | | `https://api.openai.com/v1` | Change this when using a compatible proxy |
| `GPT_IMAGE_MODEL` | | `gpt-image-2.6-sunburst` | Default gives high quality and accurate text; override to `gpt-image-2.6-flare` for fast iteration |
| `GPT_IMAGE_SIZE` | | `1024x1536` | Official portrait size is `1024x1536` (also accepts `1024x1024` / `1024x1536` / `1536x1024` / `auto`); Step 5 crops and exports the platform upload size |
| `BOOK_DIR` | Yes | — | Cover folder chosen in the entry skill's "Collect information" step |
| `PROMPT` | Yes | — | Complete prompt assembled by the entry skill from the template |
| `REF_IMAGE` | | — | Local path or URL of the reference image; setting it selects image-to-image |

## Text-to-Image (no reference image)

```bash
set -euo pipefail
: "${GPT_IMAGE_API_KEY:?missing GPT_IMAGE_API_KEY}" "${PROMPT:?missing PROMPT}" "${BOOK_DIR:?missing BOOK_DIR}"
BASE_URL="${GPT_IMAGE_BASE_URL:-https://api.openai.com/v1}"
MODEL="${GPT_IMAGE_MODEL:-gpt-image-2.6-sunburst}"
SIZE="${GPT_IMAGE_SIZE:-1024x1536}"

mkdir -p "$BOOK_DIR"
i=1; while [ -f "$BOOK_DIR/cover_v${i}.png" ]; do i=$((i+1)); done
OUT="$BOOK_DIR/cover_v${i}.png"
RESP=$(mktemp)
trap 'rm -f "$RESP"' EXIT

# Build JSON with jq to avoid quoting, newline, or escaping issues
BODY=$(jq -n --arg m "$MODEL" --arg p "$PROMPT" --arg s "$SIZE" '{model:$m, prompt:$p, size:$s}')

curl -fsS --max-time 180 --retry 2 --retry-delay 5 \
  "$BASE_URL/images/generations" \
  -H "Authorization: Bearer $GPT_IMAGE_API_KEY" \
  -H "Content-Type: application/json" \
  -d "$BODY" > "$RESP"

if jq -e '.error' "$RESP" >/dev/null 2>&1; then jq '.error' "$RESP" >&2; exit 1; fi
# // empty together with -s prevents an empty field from writing a fake PNG
jq -er '.data[0].b64_json // empty' "$RESP" | base64 --decode > "$OUT"
[ -s "$OUT" ] || { echo "empty or malformed output: $OUT" >&2; head -c 300 "$RESP" >&2; exit 1; }

printf '%s\n' "$PROMPT" > "${OUT%.png}.prompt.txt"
file "$OUT"; ls -lt "$BOOK_DIR/"
```

## Image-to-Image (with reference image)

`/v1/images/edits` uses `multipart/form-data`: send text with `--form-string` and the image with `-F image=@path;type=MIME` (no JSON header). Use the same environment variables plus `REF_IMAGE`.

```bash
set -euo pipefail
: "${GPT_IMAGE_API_KEY:?missing GPT_IMAGE_API_KEY}" "${PROMPT:?missing PROMPT}" "${BOOK_DIR:?missing BOOK_DIR}" "${REF_IMAGE:?missing REF_IMAGE}"
BASE_URL="${GPT_IMAGE_BASE_URL:-https://api.openai.com/v1}"
MODEL="${GPT_IMAGE_MODEL:-gpt-image-2.6-sunburst}"
SIZE="${GPT_IMAGE_SIZE:-1024x1536}"

mkdir -p "$BOOK_DIR"
i=1; while [ -f "$BOOK_DIR/cover_v${i}.png" ]; do i=$((i+1)); done
OUT="$BOOK_DIR/cover_v${i}.png"
RESP=$(mktemp); REF_TMP=""
trap '[ -n "$REF_TMP" ] && rm -f "$REF_TMP"; rm -f "$RESP"' EXIT

case "$REF_IMAGE" in
  http://*|https://*)
    REF_TMP=$(mktemp); curl -fsSL --max-time 60 -o "$REF_TMP" "$REF_IMAGE"; REF_LOCAL="$REF_TMP" ;;
  *)
    [ -f "$REF_IMAGE" ] || { echo "Reference image not found: $REF_IMAGE" >&2; exit 1; }; REF_LOCAL="$REF_IMAGE" ;;
esac

# Detect MIME so an extensionless temp file is not rejected as octet-stream
REF_MIME=$(file --mime-type -b "$REF_LOCAL" 2>/dev/null || true)
case "$REF_MIME" in
  image/png|image/jpeg|image/webp) ;;
  *) case "${REF_IMAGE%%\?*}" in *.jpg|*.jpeg|*.JPG|*.JPEG) REF_MIME=image/jpeg;; *.webp|*.WEBP) REF_MIME=image/webp;; *) REF_MIME=image/png;; esac ;;
esac

curl -fsS --max-time 240 --retry 2 --retry-delay 5 \
  "$BASE_URL/images/edits" \
  -H "Authorization: Bearer $GPT_IMAGE_API_KEY" \
  --form-string "model=$MODEL" \
  --form-string "size=$SIZE" \
  --form-string "prompt=$PROMPT" \
  -F "image=@$REF_LOCAL;type=$REF_MIME" > "$RESP"

if jq -e '.error' "$RESP" >/dev/null 2>&1; then jq '.error' "$RESP" >&2; exit 1; fi
jq -er '.data[0].b64_json // empty' "$RESP" | base64 --decode > "$OUT"
[ -s "$OUT" ] || { echo "empty or malformed output: $OUT" >&2; head -c 300 "$RESP" >&2; exit 1; }

printf '%s\n' "$PROMPT" > "${OUT%.png}.prompt.txt"
printf '%s\n' "$REF_IMAGE" > "${OUT%.png}.ref.txt"
file "$OUT"; ls -lt "$BOOK_DIR/"
```
