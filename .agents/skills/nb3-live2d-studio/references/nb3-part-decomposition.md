# Nano Banana 3 Character & 47-Part Live2D Decomposition

> Default order: lock the master sheet (§1), run the 4-pass batch split template ([nb3-batch-split-template.md](./nb3-batch-split-template.md)) for the first ~21 registered parts, then use the per-part prompts below (§3) only for the parts it does not produce. Without an API key for the script, use §3 for every part.

## 1. Master Reference Sheet Rules
Before splitting any layer, generate or lock a single canonical **front neutral master image** (`864×1152` / `3:4` aspect ratio):
- Symmetrical front-facing A-pose or relaxed standing pose (arms slightly away from torso so sleeves never fuse into the jacket/skirt).
- Neutral calm expression: wide open eyes looking straight ahead, gentle closed smile, even flat-lit anime cel shading with clean dark-indigo/charcoal lineart.
- **Vertical headroom for mobile framing**: The Studio's mobile stage defaults to `zoom: 1.92, panY: 0.04` plus a `+0.10` sheet lift, calibrated for `eyeY / canvasHeight ≈ 0.24–0.28`. Full-body head-to-toe sheets tightly framed in `864×1152` often place eyes around `0.18`, which clips ahoge/ears/eyes behind the mobile top bar when a bottom sheet opens. Either leave generous top headroom on the master sheet, or place the unscaled `864×1152` coordinates inside a slightly larger `3:4` logical rig canvas (e.g. `996×1328` with top/side pixel offsets, zero texture resampling) so `eyeY / H` lands near `0.24–0.28`.
- **Background: native transparent RGBA PNG** (see §3.1). Do not ask for a solid `#FFFFFF` or `#00FF00` background first: with Nano Banana 3 (`image-generator` / `generate_image`), a solid background prompt makes the tool save a lossy `.jpg` with no alpha, and JPEG 4:2:0 chroma subsampling smears dark lineart into dark-olive edge pixels that no chroma key fully removes.
- Native-alpha jobs, including the batch workflow and AI Girls collection, must stay native. Reject opaque or fake transparency and retry the affected part with a capable backend. The legacy import path in §3.2 is only for explicitly requested chroma-key sources.

## 2. Commercial 47-Part Hierarchy (`zIndex 0..46`)

Use this exact layering hierarchy when rigging an anime character (adapt character-specific accessories such as cat ears, straps, ribbons, or pouches as needed):

| zIndex | Part ID | Group | Mesh (`cols×rows`) | Purpose & Rigging Role |
|---:|---|---|---|---|
| 0 | `back_hair` | `hair` | `16×14` | Back hair silhouette; 2-stage coupled S-wave pendulum (optional `tail` / `tail_*` behind it for articulated tails: 3-stage spine S-wave along `pivot → bounds center`; legacy `whale_tail*` aliases still supported) |
| 1 | `ribbon_R` | `accessory` | `6×12` | Rear dangling ribbon; 2-stage whip pendulum |
| 2–3 | `arm_R`, `arm_L` | `body` | `10×14` | Independent shoulder-pivoted arms/sleeves tucked behind torso (for V-neck/sailor collars with a visible back lining, place `collar_back` behind `body_inner` so it never occludes the neck) |
| 4 | `body_inner` | `body` | `16×36` | High-density torso, neck & legs (36 rows ensures smooth 3-tier neck bend) |
| 5 | `neck_shadow` | `body` | `6×4` | Dynamic jaw shadow clipped onto `body_inner` via Stencil |
| 6 | `skirt_pleated` | `body` | `16×14` | Independent cloth skirt with heavy pendulum sway & flare |
| 7 | `jacket_torso` | `body` | `14×12` | Outer jacket/vest with chest breathing & depth parallax |
| 8–10 | `strap_R`, `strap_L`, `hip_pouch_ribbon_L` | `accessory` | `4×12`–`10×16` | Dangling straps, bags, tags with secondary inertia |
| 11–12 | `cat_ear_R`, `cat_ear_L` (or `head_fin_R`, `head_fin_L`) | `accessory` | `6×6` | Headgear/ears with spring bounce + smile perk. **Note:** `cat_ear_*` activates cyber LED glow (`u_ledGlow`), which tints white/light fur cyan and shows an LED UI toggle — use `head_fin_R`/`head_fin_L` for organic animal ears |
| 13–14 | `ear_R`, `ear_L` | `head` | `4×4` | Independent ears with **negative X parallax** (tuck behind cheeks on yaw) |
| 15 | `face_base` | `head` | `14×14` | Clean earless, featureless face base (4×4 Bézier cheek puff + jaw) |
| 16 | `nose` | `face` | `2×2` | Independent nose tip with **high positive X parallax (`0.88`)** |
| 17–18 | `eye_R_sclera`, `eye_L_sclera` | `face` | `8×4` | **Stencil Mask** for iris & highlights |
| 19–20 | `eye_R_iris`, `eye_L_iris` | `face` | `6×6` | Iris bound to gaze X/Y + liquid Eye Jelly physics |
| 21–24 | `eye_*_highlight_sub`, `eye_*_highlight_main` | `face` | `4×4` | Dual glossy highlights with low-damping jelly bounce |
| 25–26 | `eye_R_starry`, `eye_L_starry` | `face` | `4×4` | Toggleable starry-eye overlay for excited/wow expressions |
| 27–28 | `eye_R_lashes_lower`, `eye_L_lashes_lower` | `face` | `6×2` | Lower lashes lifting smoothly (`-4.2px`) on smile/squint |
| 29–30 | `eye_R_lashes_upper`, `eye_L_lashes_upper` | `face` | `8×4` | Upper lashes (1D Bézier path deform + outer wing wiggle + translucent-lash pass) |
| 31–32 | `eye_R_crease`, `eye_L_crease` | `face` | `6×2` | Double eyelid crease folding on blink |
| 33–34 | `eye_R_closed`, `eye_L_closed` | `face` | `8×4` | Curved happy/closed eye lineart ramping in at `eyeOpen < 0.32` (open-eye layers fade out below `0.16`) |
| 35 | `mouth_cavity` | `face` | `8×6` | **Stencil Mask** for mouth interior |
| 36–37 | `mouth_tongue`, `mouth_teeth` | `face` | `6×4`, `6×2` | Tongue & upper teeth clipped inside `mouth_cavity` |
| 38–40 | `mouth_lip_open`, `mouth_pout`, `mouth_closed` | `face` | `8×6`–`8×4` | Open A/I/E lips, dedicated O/U `mouth_pout`, and closed smile line |
| 41–42 | `brow_R`, `brow_L` | `face` | `8×2` | 3-control-point Bézier brows (Y, Angle, Form + translucent-brow over-bangs pass) |
| 43–44 | `hair_side_R`, `hair_side_L` | `hair` | `10×14` | Independent framing side locks (2-stage pendulum) |
| 45 | `hair_bangs` | `hair` | `14×12` | Front bangs + crown hair (1-stage pendulum + forehead cast shadow) |
| 46 | `ahoge` | `hair` | `6×6` | Independent high-bounce ahoge spring |

## 3. Nano Banana 3 Generation Strategy
1. **Pixel-Locked Inpainting / Isolation**: Always pass the canonical front master image as the visual reference when generating each component group (clean earless face, back hair, bangs, side locks, jacket, pleated skirt, inner body + extended neck, arms/sleeves, dangling accessories, AIUEO mouth kit).
2. **Inpaint Under-Layers Generously**:
   - `body_inner` neck must extend upward well into the jawline (`+24px` past chin line) so tilting the head never exposes a gap.
   - `face_base` must have clean skin behind bangs, eyes, brows, and mouth.
   - `back_hair` must include the hidden interior from crown through both cheeks and behind the jaw down to the nape. Preserve visible silhouette, original length and natural openings outside the hair. The interior belongs to the shadowed underside. Use the following instruction for the first split, manual prompts and every later re-split of that layer.

> Imagine the face lifted off. Paint a solid continuous opaque interior behind the entire face and a movement margin around both cheeks. Carry the neighboring nape hair's shadow value, hue and strand direction through the hidden region. On white or silver hair use its local lavender or gray shadow. Keep exposed highlights on the outside. No face-shaped opening, bright crown inside the hair, face outline, skin, duplicated fringe or black disk. Preserve all visible hair and its original length.

   - Confirm the character's identity from the actual illustration and its source before naming a pack. Check visible labels and logos if catalog names disagree. Keep source identifiers and author attribution traceable.
3. **Quota Fallback**: Prefer built-in `image-generator` subagent first. If quota-limited and the user provides a temporary Google AI Studio key, call `gemini-3-pro-image-preview` via a scratch script outside the repo, verify outputs, never commit the key, and remind the user to revoke it once finished.

### 3.1 Primary: native transparent RGBA PNG + full-canvas coordinate lock
Select transparent output when supported and describe the alpha requirement in the prompt. Keep each part registered to the same master. Use the master's actual dimensions in these example blocks.

Append both blocks, word for word, to every layer prompt (master sheet included). For isolated layer sheets, putting the **Canvas lock** block at the **start** of the prompt significantly reduces auto-zooming and recentering:

```text
Output: a PNG with a completely transparent background and a true alpha channel.
Everything outside the requested part must be fully transparent (alpha 0).
No checkerboard grid pattern, no solid white, black, grey or green background,
no drop shadow, no ground shadow, no frame or border.

Canvas lock: preserve 100% of the exact full-canvas 3:4 framing of the reference image
(864x1152), with the same pixel coordinates, scale and empty margins.
Do not crop, zoom, resize, rotate or recenter the part; it must sit exactly where it sits
in the reference so it can be stacked back onto the master sheet without moving.
```

Example layer prompt (front bangs):

```text
Using the attached front master sheet as the exact reference, draw ONLY the front bangs and
crown hair of this character, in the same anime cel shading and dark lineart.
Remove the face, eyes, ears, side locks, back hair and body completely.
<transparent block>
<canvas lock block>
```

Verify every returned file before rigging (stop and regenerate on any failure):
1. **It is really a PNG with alpha.** The saved file ends in `.png`, starts with the PNG signature (not `FF D8 FF`, which is JPEG under any name), and `hasNativeAlpha(png)` from `scripts/rigkit/index.mjs` is `true` (exterior pixels have `alpha == 0`). `loadRequiredPng` throws on JPEG data.
2. **No painted checkerboard.** A grey/white grid on an opaque image means the model drew the editor background instead of transparency; `detectFakeCheckerboard(png)` catches it and `extractLayerAlpha` refuses it.
3. **Still on the master canvas.** Same aspect ratio as the master. Nano Banana 3 may return a larger size at the same ratio (a 512² reference came back at 1024²); if so, downscale it to exactly `864×1152` first. Check both `alphaBounds(png)` (matching the master within 1–2px on outer edges) and **opaque pixel overlap against `master_front.png`** (normal layers overlap ~98%–100% of master opaque pixels; low overlap immediately flags scale/position drift). If the part was recentered or rescaled, regenerate rather than realigning by hand.

### 3.2 Legacy chroma-key imports (explicit requests only)
Only use this workflow when an artist requests a legacy chroma-key import. For a native PNG request, reject an opaque response and regenerate with alpha. A legacy key source uses the following background:

```text
Background: one flat, perfectly uniform pure chroma green #00FF00 filling the whole canvas.
No gradient, no shadow, no green reflected onto the character, and no green anywhere on the character.
Output as a lossless PNG.
```

Keep the canvas lock block. If the tool still saves a `.jpg`, convert it to PNG first (`loadRequiredPng` rejects JPEG data so this cannot happen by accident); `chromaKeyGreen` unmixes the JPEG fringe (dark olive next to black lineart, dark teal next to blue lineart), but edges stay softer than a native RGBA sheet. Never use the green key on characters with green hair or clothing: pick another chroma color or go back to §3.1.

## 4. Automated Rig Extraction (`scripts/recipes/<id>.recipe.mjs` & `rigkit`)
Write a deterministic Node + `pngjs` recipe script using `scripts/rigkit/index.mjs` that:
1. Validate inputs using `assertSourcesExist` and `loadRequiredPng`. Use `extractLayerAlpha(png, { mode: 'native', label })` for native sheets and reject painted checkerboards.
2. Aligns generated sub-sheets onto the canonical `864×1152` coordinate space (or a headroom-padded `3:4` logical canvas like `996×1328` without resampling part textures).
3. Extracts facial micro-layers cleanly (separating sclera, iris, dual highlights, upper/lower lashes, crease, closed lids, mouth cavity/teeth/tongue/lips). **Avoid hardcoding blue-eye heuristics** (`b - r > 32` in legacy `scripts/process_rig.mjs` misses purple, red, green, or amber irises): match the character's dominant iris channel, clamp the sclera top edge strictly below the upper lash arch with 3-tap median smoothing (eliminates upward spikes and white pinholes inside thick lashes), and fill iris color behind separated highlights so Eye Jelly bounce leaves no holes.
4. Crops every part with padding and commits via `createAtomicPackWriter(targetDir, packId, width, height)` to `public/characters/<id>/parts/<id>.png`, `avatar.png`, and `public/characters/<id>/rig.json` (`schema: 2` pixel-coordinate pivots, relative `./characters/<id>/parts/<id>.png` paths; set `"bust": false` for petite/flat-chested/loose-uniform designs so `resolveRigBust()` does not auto-estimate a chest warp).
5. Writes `public/characters/<id>/LICENSE.md` **after** `writer.commit()` (since `commit()` atomically swaps the target directory), adds `src/characters/<id>/pack.json` with 5-language `i18n`, and verifies with `npm run check:packs`.
6. Inspect the actual final rear hair with the face hidden, then check the full restack, zoomed eyes and mouth, and live head motion. When re-splitting a group such as hair and clothing, verify the selected replacement again before overwriting a working pack.

## 5. Compatibility Checklist

Before shipping a new pack, complete the [New Character Compatibility Checklist](../../../../docs/CHARACTER_COMPATIBILITY_CHECKLIST.en.md) ([简体中文](../../../../docs/CHARACTER_COMPATIBILITY_CHECKLIST.md)). Keep character behavior in `rig.json` and canonical `partRole.ts` roles—never add character branches to `src/engine/`.
