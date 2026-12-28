---
name: story-cover
version: 1.0.0
description: "Book cover generation and prompt design for English-language books. Builds cover prompts from title, author name, and genre; delivers prompts only when the author asks for prompts, and generates images with GPT-Image-2.6 when a cover image is requested (Codex CLI prefers built-in ImageGen). Triggers: /story-cover, \"make me a cover\", \"generate a cover image\", \"cover prompt\", \"design a cover\"."
metadata: {"openclaw":{"requires":{"env":["GPT_IMAGE_API_KEY"],"bins":["curl","jq","base64"]},"primaryEnv":"GPT_IMAGE_API_KEY","source":"https://github.com/zenstory-ai/oh-story"}}
---
# story-cover: Book Cover Generation

Create a complete cover with title and author name from the book title and genre, so readers can tell the genre and mood at a glance.

**Prompt-only mode**: when the author only wants prompts, or `story-publish` chose prompt-only, do Steps 1-3 only and deliver the complete prompt. No image tool, API key, or output directory is needed. Continue to Steps 4-6 only when a cover image is requested. When called by `story-publish`, reuse the confirmed title, blurb, author name, platform, and genre it passes in and do not ask again. At the end, return the full prompt text; after successful generation also attach the image path and quality-check result, or explain the failure reason.

---

## Generation Paths

- **Built-in image generation (preferred)**: when this session exposes Codex `$imagegen` / `image_gen` or Antigravity `generate_image` / `image-generator`, call it directly and save the result. No `OPENAI_API_KEY` or `GPT_IMAGE_API_KEY` is needed and no `curl` is run.
- **API fallback**: use only when no built-in tool exists or the author explicitly asks for the API. Requires `GPT_IMAGE_API_KEY`; variables and commands are in [references/api-fallback.md](references/api-fallback.md) — read it before using this path. A missing tool does not mean the plan cannot generate images; if built-in generation fails, report the error first and do not silently switch to the paid API.

## Workflow

### Step 1: Collect information

Find the current book first. If the project root `.active-book` file points to an existing directory in the project, that is the current book. Otherwise search up to 4 levels below the project root, skipping dot-directories, `node_modules`, `deconstructions/`, and `benchmarks/`. A directory is a long-fiction book when it has `manuscript/` and `settings/` subdirectories or a `genre-positioning` file under `settings/`; it is a short-fiction book when it has `draft` or `setting` Markdown files. If several books match, ask the author to choose. Then read:

- Long fiction: the title, genre, target platform, and core hook from the Basic Information section of the book's `genre-positioning` file under `settings/`.
- Short fiction: the title, target platform, and target emotion from the Basic Information section of the book's `setting` file, plus its one-line synopsis and the tropes it uses.

Do not re-ask for confirmed fields that already exist or were passed in by the caller. Ask for the author name only when it was not explicitly provided. If there is no book directory or fields are missing, ask once for the missing title, author name, and target platform using the host's question mechanism.

> **Title and author name are required**: if either is missing, ask the author first; do not invent one or leave it blank. A `story-publish` prompt-only draft may use `{Author Name}` as a placeholder and list it as pending confirmation, but fill it in before Step 4 image generation.

Optional: reference image `REF_IMAGE` (local path or URL) and style preference; see Step 4 for how to use a reference image.

**Save location**: with a book directory, save to `{book directory}/covers/` without asking. Without a book directory, use `./covers/{Title}/`. `BOOK_DIR` below means that cover folder.

**Pick ratio and upload size from the target platform**: Amazon KDP ebook **1600×2560** (**5:8**); Amazon KDP print 6×9 front cover **1800×2700** at 300 DPI (**2:3**; full wrap needs a template with spine and back); Wattpad **512×800** (**16:25**); Royal Road thumbnail **300×450** (**2:3**). For platforms without fixed guidance, deliver portrait **2:3** or **5:8**, or use the pixels the author gives you. Export to the exact upload size in Step 5 so a later crop does not cut off the title or author name. See [references/cover-styles.md](references/cover-styles.md) for platform styles.

### Step 2: Choose the genre direction

Prefer the cover style the author already confirmed. If undecided, look at the core hook, the protagonist's key relationship, the era, and the main conflict. If that is not enough, read the outline or manuscript to find the scene or image readers most want to see, then pick a visual approach from [references/cover-styles.md](references/cover-styles.md). Treat the title, publishing category, and channel only as background.

For cross-genre books, choose palette, composition, and title typography around the image that best shows the main conflict. If the library has no fitting entry, design one from the text. If story or visual evidence is still missing, fold the question into the list of items to confirm in this round. When delivering prompts or a Step 4 plan, state in one sentence the story reason for the chosen image.

### Step 3: Build the prompt

Prompt = **text layer** + **style layer** + **scene layer**. Write all design instructions in English; keep the title and author name exactly as the author provided them. Look up genre typography, tags, palette, characters, background, and lighting in the same section of the style library.

**Text layer**: GPT-Image-2.6 renders English text reliably. Put the title at top center; put the author name (`by {Author}` or the name as given) at bottom center. Use a smaller author size at bottom center with bottom margin, echoing the title without competing with it, in a color that contrasts with the background; a restrained thin rule or glow is optional (skip it for minimalist styles). Keep both strings inside the central 85% safe area, spelled exactly as given, and include no other text.

**English typography**: default to the author's capitalization and title case; all caps is a genre convention best kept for thrillers, horror, epic fantasy, and short titles. Display serif suits fantasy, historical, and gothic romance; condensed sans-serif suits thrillers and science fiction; script or hand-lettering suits contemporary romance; rounded display faces suit young adult and romantasy. The author name is usually small caps or a clean serif, not larger than the title. Avoid pseudo-foreign lettering and random filler text.

**Style layer**: if the target platform has a row in the Platform Styles table, use its keyword string; if not (e.g., a niche platform or an author-requested custom style), omit this layer.

**Scene layer**: the genre's style tags, characters, background, palette, lighting, plus one composition from Composition Variants.

Complete prompt template (the only one; examples and revisions build from it):

```
English-language book cover design, [platform style].
Title text '{Title}' at top center in [title font].
Author name '{Author}' at bottom center in [author font].
[genre style tags]. [composition keywords]. [character description]. [background description].
[color direction]. [lighting direction].
Professional book cover, high detail digital painting, portrait [platform ratio: e.g. 5:8 / 2:3 / 16:25] ratio, keep title and author name inside the central safe area away from edges (inner ~85%), spell all text exactly as given, no watermark, no plastic AI sheen, no cheap neon flare
```

In prompt-only mode, deliver 1-3 complete prompt options here and stop; write unconfirmed visual details as optional directions, not as facts in the novel.

Craft notes: describe clothing, pose, hairstyle, expression, and props for characters (do not write only `a man`); build the background in foreground, midground, and background layers; state the direction and color of the light; use `digital painting style`, not `photo`.

### Step 4: Choose an option and generate

First pick 2-3 suitable compositions from Composition Variants. Describe each in one sentence (composition, main palette, title font) together with the Step 2 genre direction for the author to choose. After the author chooses, generate only that one; if the author says "all of them", generate each option once separately.

#### Built-in image generation (Codex / Antigravity, preferred)

1. Call `image_gen` (Codex) or `generate_image` / `image-generator` (Antigravity) with the complete Step 3 prompt. Put the ratio and safe area in the prompt; do not pass API parameters such as `GPT_IMAGE_MODEL`, `GPT_IMAGE_SIZE`, or `response_format`.
2. When `REF_IMAGE` is present, load a local file into the session first (or pass it to `image-generator`); download a URL before loading it. State whether it is an edit target or a style reference, and list what must be preserved.
3. Create `BOOK_DIR`, then copy the generated image to `cover_vN.png` (`N` increments so old versions are not overwritten). Keep the original in `$CODEX_HOME/generated_images/` or wherever the tool stored it, and save a same-name `.prompt.txt` (and `.ref.txt` if a reference image was used). After confirming the file is readable, pass the absolute path of the original image to Step 5.

#### API fallback

Read [references/api-fallback.md](references/api-fallback.md) and generate with the environment variables and commands there: text-to-image when there is no reference image, image-to-image when there is one. After generation, pass the absolute path of the original image to Step 5.

### Step 5: Export the platform upload size (when the platform has fixed pixels)

When the platform requires fixed upload pixels (e.g., Amazon KDP 1600×2560, Wattpad 512×800, Royal Road 300×450, KDP print 1800×2700), **center-crop and scale** the original to the exact size while keeping its aspect ratio. Keep the original and save a separate `_upload` version. Set `SRC` to the absolute path of the Step 4 original and `TARGET` to the Step 1 upload size. Do not rely on temporary shell variables from the previous section:

```bash
SRC='<absolute path of the original cover generated in Step 4>'
TARGET='<platform upload size chosen in Step 1; leave empty if none>'
[ -f "$SRC" ] || { echo "Original cover not found: $SRC" >&2; exit 1; }
if [ -n "$TARGET" ] && [ -f "$SRC" ]; then
  TARGET_NORM=$(printf '%s' "$TARGET" | sed 's/[×X]/x/g')
  case "$TARGET_NORM" in [0-9]*x[0-9]*) ;; *) echo "Invalid upload size: $TARGET (expected e.g. 1600x2560)" >&2; exit 1 ;; esac
  UP="${SRC%.png}_upload.png"; W="${TARGET_NORM%x*}"; H="${TARGET_NORM#*x}"
  case "$W$H" in *[!0-9]*) echo "Invalid upload size: $TARGET (expected e.g. 1600x2560)" >&2; exit 1 ;; esac
  if command -v magick >/dev/null 2>&1; then M=magick
  elif command -v convert >/dev/null 2>&1; then M=convert; else M=""; fi
  if [ -n "$M" ]; then
    "$M" "$SRC" -resize "${W}x${H}^" -gravity center -extent "${W}x${H}" "$UP"  # scale to fill, then center-crop
  elif command -v sips >/dev/null 2>&1; then
    cp "$SRC" "$UP"
    sw=$(sips -g pixelWidth "$UP" | awk '/pixelWidth/{print $NF}')
    sh=$(sips -g pixelHeight "$UP" | awk '/pixelHeight/{print $NF}')
    if [ $((sw*H)) -ge $((sh*W)) ]; then sips --resampleHeight "$H" "$UP" >/dev/null
    else sips --resampleWidth "$W" "$UP" >/dev/null; fi
    sips -c "$H" "$W" "$UP" >/dev/null   # sips -c takes height then width; center-crops
  else
    echo "No magick/convert/sips found; skipping. Center-crop and scale $SRC to $TARGET manually before uploading." >&2
  fi
  [ -f "$UP" ] && file "$UP"
fi
```

> The central safe area in the prompt reduces crop risk; after exporting, still check in Step 6 that the title and author name are complete.

### Step 6: Quality check and iterate

| Check | Standard |
|:------|:---------|
| Text rendering | Title and author name are clear and legible; spelling is exact; font style matches the genre |
| Genre match | Visual style matches the book's genre |
| Composition | Subject is clear; text does not cover the core image |
| Platform fit | Matches the target platform's cover conventions |
| Platform size | Ratio matches the platform; after scaling to upload size, title and author name are fully visible and not clipped |
| Typography | Title and author use natural English casing (title case or intentional all caps), `by` is used correctly if present, and no stray or garbled text appears |

If a check fails or the author wants changes, regenerate with a different composition, palette, font, or platform style. If a difficult title still misspells after several attempts, ask the author whether to generate a text-free base image and add the title themselves.

Tell the author like this; do not paste commands, environment variables, or API error messages to the author. On failure, explain the cause and fix in one sentence (e.g., "Image generation isn't configured yet; an API key is needed first."):

<!-- author-report -->
```md
Cover ready: `{cover image path}`{; {platform} upload version ({upload size}): `{upload version path}`}
Approach: {composition + palette + title typography, one sentence}
If you want changes, try: {2-3 specific directions, e.g. "switch to a close-up portrait", "make the title all caps", "use a warmer palette"}
```
