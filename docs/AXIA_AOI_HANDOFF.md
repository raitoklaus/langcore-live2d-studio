# Axia Aoi + Music Beat-Sync — Session History & Cross-Device Handoff

Use this document when switching to another device or continuing work with an AI coding agent.

---

## 1. Repository & Branch State

- **Your Fork**: `https://github.com/raitoklaus/langcore-live2d-studio`
- **Active Branch**: `feat/character-axia-aoi`
- **Upstream Repo**: `https://github.com/Misakago/langcore-live2d-studio` (`main` untouched; no upstream Issue or PR opened yet)

### Quick Setup on a New Device

```bash
git clone -b feat/character-axia-aoi https://github.com/raitoklaus/langcore-live2d-studio.git
cd langcore-live2d-studio
npm install
npm run dev
```

#### Local Verification Commands
```bash
npm run check:packs              # Verify character pack decoupling & all PNG assets (31 standalone packs)
node --test tests/vowelCoarticulation.test.mjs tests/neuroLiveEngine.test.mjs tests/rendererKinematics.test.mjs tests/fukkiretaDance.test.mjs tests/motionClips.test.mjs tests/beatSync.test.mjs
npm run build                    # TypeScript check (tsc --noEmit) + Vite production build
npm run preview                  # Serve built dist/ at http://localhost:4173/
```

#### Windows Electron Runtime Note (if Mini Stage / Desktop Pet says "local electron runtime not found")
If `npm install` skips `electron@35.7.5`'s `postinstall` script under `allowScripts` (or `extract-zip` exits early on Node v26):
1. Run `node node_modules/electron/install.js` to populate the cache.
2. If `node_modules/electron/dist/electron.exe` is still missing, extract the cached zip (`%LOCALAPPDATA%\electron\Cache\*\electron-v35.7.5-win32-x64.zip`) into `node_modules\electron\dist` and write `electron.exe` to `node_modules\electron\path.txt`.
3. Verify with `node -e "console.log(require('electron'))"`.

---

## 2. What Was Built (Chronological Session History)

### A. Axia Aoi 42-Part `2×` Retina Live2D Character Pack (`axia-aoi`)
Followed `.agents/skills/nb3-live2d-studio/SKILL.md` end-to-end:

1. **`58b4e6f` — Initial 42-Part Character Pack**:
   - Created canonical `864×1152` RGBA master from `Axia Aoi.png` (`1662×2496`).
   - Added `src/characters/axia-aoi/pack.json` with `schema: 1`, `id: "axia-aoi"`, `accent: "#2894F4"`, tuned `render.eyeGaze` and `render.bangsShadow`, `license: "CC-BY-NC-ND-4.0"`, and full 5-locale copy (`zh-CN`, `zh-TW`, `en`, `ja`, `ko`).
   - Built deterministic extraction recipe in `scripts/recipes/axia-aoi.recipe.mjs`.

2. **`bd913ca` — Upgrade to Full `2×` Retina Native NB3 Sheets**:
   - Built `1728×2304` (`2×`) master and ingested all 6 native-RGBA Nano Banana 3 sheets (`sheet_face_clean.png`, `sheet_back_hair.png`, `sheet_front_hair.png`, `sheet_body_nohair.png`, `sheet_expr_happy_open.png`, `sheet_expr_pout_starry.png`).
   - Kept `rig.json` logical coordinates at `864×1152` (`schema: 2`) so all WebGL2 physics, head parallax, cheek puff, skirt sway, and gaze amplitudes remain at 100% native tuning, while uploading `2×` Retina cropped part PNGs (`2.56 MB` total across 42 parts) with mipmaps.

3. **`237d2b1` — Surgical Visual Polish**:
   - **Skirt & legs seam**: Replaced parabolic skirt-hem approximation with exact per-column pleated hem detection from `sheet_body_nohair.png` + upward thigh extrusion matching real thigh slope and rosy shadow color.
   - **Eyes**: Kept the full dark-navy bottom iris rim intact inside `eye_R_iris` / `eye_L_iris`, left only the outer corner accent dot on `eye_*_lashes_lower`, tightened `eye_*_sclera` to a soft oval eye opening, cleaned `eye_*_lashes_upper` via hair-edge masking + largest connected-component filtering, and softened `eye_*_crease`.
   - **Expressions / mouth**: Tightened open-mouth extraction above the chin (`y = 286..324`) with connected-component filtering (removing floating chin dots), built a solid filled `mouthSolid` interior mask (restoring white `mouth_teeth` and eliminating the top hole in `mouth_cavity`), and kept `mouth_lip_open` strictly to the outer dark charcoal lip perimeter.

> **Note on local-only source art**: `Axia Aoi.png` and `assets-src/axia-aoi-2x/` are gitignored and not stored in GitHub. The compiled 64 `2×` Retina parts in `public/characters/axia-aoi/` and 64 `1×` Mobile Lite parts in `public/characters/axia-aoi-lite/` **are** committed and ready to run on any device. If you ever want to re-run `node scripts/recipes/axia-aoi.recipe.mjs` on another device, copy `Axia Aoi.png` and `assets-src/axia-aoi-2x/` (containing `master_front.png` + the `sheet_*.png` files) from your original PC.

4. **v3 Full-Body `864×1728` 64-Part Dual Pack (`axia-aoi` 2× HD + `axia-aoi-lite` 1× Mobile)**:
   - **Full-Body Extension (`864×1728` logical / `1728×3456` 2×)**: Aligned full-body standing reference (`Axia Aoi.png`) onto `sheet_body_nohair.png` thighs (0.39 logical px RMSE), un-premultiplied exterior white anti-aliasing for zero halo on dark backdrops, and emitted separated `leg_R`, `leg_L`, `shoe_R`, `shoe_L` with `hipPivot: [432, 920]` and `floorY: 1684` in `rig.json`.
   - **Structural Rig Upgrade (42 → 64 parts)**: Separated `ahoge`, 3-strand feathered bangs (`hair_bangs_R`, `hair_bangs`, `hair_bangs_L`), 2-segment side hair (`hair_side_*` + `hair_side_*_tip`), 4-layer back hair (`hair_back_core`, `hair_back_R`, `hair_back_L`, `hair_back_sheen`), independent twin hairclips (`hairclip_top`, `hairclip_bot`), separated `eye_R_pupil` / `eye_L_pupil`, separated `collar_front` sailor V-flap, and high-density `16×12` mouth meshes.
   - **Automatic `axia-aoi-lite` `1×` Mobile Pack**: Emitted alongside `axia-aoi` by `scripts/recipes/axia-aoi.recipe.mjs` via 50% premultiplied box downsampling + scaled mesh density (`1406.3 KB` total vs `4901.0 KB` HD — 71.3% smaller PNG payload, ~75% less VRAM).

---

### C. Overhauled Vowel Coarticulation, 2D Bezier Mouth & Full-Body Kinematics
- **2D Bezier Vowel Morpher & Full-Body Kinematics (`src/engine/mouthAndLimbMath.ts`, `src/engine/webglRenderer.ts`)**:
  - Continuous 2D Bezier upper-arch/lower-jaw/corner-pinch shaping across A/I/U/E/O with gated `mouth_pout` (eliminating A↔O double-outline ghosting) plus chin drop and cheek-apple lift.
  - Hip-pivot decoupling + planted-feet knee-flex for `PartRole.LOWER_BODY` (`0.00px` hip seam, exact floor lock at `floorY`), elbow-articulated `PartRole.ARM_LIMB`, and `PartRole.HAIR_CLIP` head/bangs parallax.
- **C1 2nd-Order Vowel Coarticulation (`src/engine/vowelCoarticulation.ts`, `src/engine/speech.ts`, `src/engine/agentDriver.ts`, `src/App.tsx`)**:
  - Analytical 2nd-order damped harmonic oscillator (`VowelCoarticulator`) with decoupled jaw/lip dynamics and lookahead viseme anticipation (`sampleCoarticulatedViseme`), wired to both TTS/Agent lip-sync and Studio UI AIUEO preset buttons (`VOWEL_PRESETS` synced with `OVERHAULED_VISEME_SHAPES`).

### D. AI Live (Neuro-sama Autonomous Mode), `[emotion]` TTS Tags & Full-Body / Bust-Up Framing
- **AI Live Autonomous Controller (`src/engine/neuroLiveEngine.ts`)**:
  - New `'ai-live'` tracking mode (`Bot` icon in desktop `DesktopModeCapsule` & mobile mode switcher) with 60–120fps procedural VTuber life: saccadic gaze + >10° blink coupling, irrational multi-octave idle + curious `ParamAngleZ` head-cocks, asymmetric body weight bounce, arm arcs, clamped `PhysicsExternalForce` impulses, mood state machine (`Auto / Chatty / Curious / Smug / Hype / Shy`), and Liveliness slider (`0.2×–1.8×`) in `TrackingDock` & `MobileStudioChrome`.
  - **Cursor-Idle Ambient Life**: `sampleAmbientOverlay(dt, cursorIdleSec)` blends subtle life when the mouse pauses in `cursor` mode.
  - **Inline `[emotion]` TTS Tags (`src/engine/viseme.ts`, `src/engine/speech.ts`)**: Parses `[curious]`, `[smug]`, `[hype]`, `[flustered]`, `[shocked]`, `[happy]`, etc., strips tags before TTS synthesis, and triggers timed expression changes during playback in all modes.
- **1-Click Full Body / Bust-Up Stage Framing Toggle (`src/App.tsx`, `src/components/TopToolbar.tsx`, `src/components/MobileStudioChrome.tsx`)**:
  - Keeps Full-Body (`homeView`) as the default camera view; 1-click toggle dynamically computes Bust-Up zoom & `panY` from `manifest.canvasHeight` and `manifest.headPivot` (100% character-agnostic, zero top-of-head clipping) across all 5 locales.

---

### B. Live Music Beat-Sync (Nod & Sway) Mode (`daf361b`)
Added a character-agnostic, zero-dependency Web Audio Beat-Sync mode for Axia Aoi and all characters:

- **`src/engine/beatSync.ts`**:
  - `startTabAudio()`: Calls `navigator.mediaDevices.getDisplayMedia(...)` with `systemAudio: 'include'`, `selfBrowserSurface: 'exclude'`, and `suppressLocalAudioPlayback: false`. Immediately stops and discards all video tracks (`videoTrack.stop()` + `removeTrack`) and routes only the live audio track into a `2048`-pt Web Audio `AnalyserNode` (no speaker echo).
  - `startAudioElement(audioEl)`: Fallback for local `.mp3`/`.wav` BGM (caches `MediaElementAudioSourceNode` per `<audio>` element via `WeakMap`).
  - `startMicrophone()`: Fallback for live microphone input.
  - **DSP & Kinematics (`BeatSyncProcessor`)**: 40–150 Hz RMS bass energy with 48-frame adaptive mean/std onset threshold and tempo-aware refractory cooldown (`220–420ms`), driving additive Head Pitch Y nod spring, alternating Head Roll Z + Body sway, Physics3 lateral/vertical bass impulses (`impulseX` / `impulseY`), live beat pulse envelope, and smooth decay back to `0` on stop.
- **`src/components/MusicMenu.tsx`** (wired in `src/components/TopToolbar.tsx` & `src/App.tsx`):
  - Frosted-glass MD3 + Apple HIG Music panel with **"Listen to Tab / System Audio"** start/stop toggle, **Local Audio** & **Microphone** fallback buttons, status + BPM readout, live beat-pulse dot (panel + top-bar Music button), **Beat Sensitivity** & **Motion Intensity** sliders, and all existing BGM options across all 5 locales (`zh-CN / zh-TW / en / ja / ko`).
- **`tests/beatSync.test.mjs`**: Unit tests verifying 40–150 Hz band isolation, 120 BPM lock, alternating sway, Physics3 impulse, and clean decay to `0`.

#### How to Use Beat-Sync with YouTube Music (Windows Chrome)
1. Click **Music → Listen to Tab / System Audio**.
2. In Chrome's picker, choose either:
   - **Chrome Tab** → select your **YouTube Music** tab → verify **Also share tab audio** is **ON** → **Share**.
   - **Entire Screen** → select your monitor → toggle **Also share system audio** **ON** → **Share**.
3. Do **not** pick the **Window** tab — Windows Chrome does not attach an audio track to Window captures.

---

## 3. Key Files Modified / Added

| File | Purpose |
|---|---|
| `src/characters/axia-aoi/pack.json` | Character pack manifest (5 locales, `eyeGaze`, `bangsShadow`, `CC-BY-NC-ND-4.0`) |
| `src/characters/axia-aoi-lite/pack.json` | Mobile Lite `1×` character pack manifest (5 locales, 71.3% smaller PNG payload) |
| `public/characters/axia-aoi/rig.json` | Schema-2 full-body rig manifest (`864×1728` logical, `2×` Retina textures, 64 parts, `hipPivot`, `floorY`) |
| `public/characters/axia-aoi/parts/*.png` | 64 cropped `2×` Retina native-RGBA part textures |
| `public/characters/axia-aoi-lite/**` | 64 cropped `1×` Mobile Lite part textures + `rig.json` + `avatar.png` |
| `scripts/recipes/axia-aoi.recipe.mjs` | Deterministic dual HD `2×` + Mobile Lite `1×` full-body NB3 extraction script |
| `src/engine/vowelCoarticulation.ts` | C1 2nd-order vowel coarticulator + lookahead viseme blending |
| `src/engine/neuroLiveEngine.ts` | Neuro-sama style autonomous AI Live engine + cursor-idle ambient overlay |
| `src/engine/mouthAndLimbMath.ts` | 2D Bezier vowel morpher + full-body hip/floor kinematics + elbow/hairclip math |
| `src/engine/beatSync.ts` | Zero-dependency Web Audio Beat-Sync engine & onset/spring processor |
| `src/components/MusicMenu.tsx` | Music + Beat-Sync frosted-glass popover UI (5 locales) |
| `src/components/TopToolbar.tsx` | `MusicMenu`, `ai-live` mode button, and 1-click Full Body / Bust-Up framing toggle |
| `src/components/TrackingDock.tsx` | Desktop AI Live Mood + Liveliness controls |
| `src/components/MobileStudioChrome.tsx` | Mobile `ai-live` mode, AI Live controls, and Full Body / Bust-Up toggle |
| `src/App.tsx` | Wires `VowelCoarticulator`, `NeuroLiveEngine`, `[emotion]` TTS tags, Bust-Up framing, and `BeatSyncEngine` |
| `tests/*.test.mjs` | Unit tests for vowel coarticulation, AI Live, renderer kinematics, Fukkireta dance, motion clips, and Beat-Sync |

---

## 4. Resuming on Another Device / Submitting Upstream Later

### Prompt to Resume with an AI Agent on Another PC
> Read `docs/AXIA_AOI_HANDOFF.md` in this repo (`feat/character-axia-aoi` branch) first so you have the full context of the Axia Aoi character pack and Music Beat-Sync mode before making changes.

### Checklist Before Opening an Upstream PR to `Misakago/langcore-live2d-studio`
1. **Open an Issue first** on `Misakago/langcore-live2d-studio` (e.g. `[Capsule]: Axia Aoi` using `.github/ISSUE_TEMPLATE/05-capsule-slot.yml` with original author credit & `CC-BY-NC-ND-4.0` declaration, or a Feature Request for Music Beat-Sync).
2. **Wait for maintainer go-ahead** (`status: confirmed` or explicit comment).
3. **One concern per PR**: Branch cleanly from `main` to separate the Axia Aoi character pack PR from the Music Beat-Sync PR, and omit `docs/AXIA_AOI_HANDOFF.md` from upstream PRs.
4. **Link the Issue**: Include `Fixes #<issue>` in the PR body, and never push directly to `main`.
