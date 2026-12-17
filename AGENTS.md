# AGENTS.md — Axia Aoi · Live2D Studio

This file is the shared handoff and collaboration guide for AI coding agents working on this repository across different devices. Read this first before making changes.

---

## 1. Repository & Git Rules

- **Personal Fork (`fork`)**: `https://github.com/raitoklaus/langcore-live2d-studio.git`
  - Active branches: `main` and `feat/character-axia-aoi` (keep both synced on `fork`).
- **Upstream (`origin`)**: `https://github.com/Misakago/langcore-live2d-studio.git`
  - **READ-ONLY**: NEVER push directly to `origin`. Only fetch/merge from `origin/main` when pulling upstream updates.
- **License & Attribution**:
  - Core engine and UI come from `Misakago/langcore-live2d-studio`.
  - **Axia Aoi** is the repository owner's original character (OC). Keep upstream attribution intact in `README.md`.

---

## 2. Project Summary & What Has Been Built

This is a zero-SDK WebGL2 Live2D Studio customized around **Axia Aoi** (`axia-aoi` HD 2x Retina + `axia-aoi-lite` 1x Mobile/Lite):

### Character Packs & Source Assets
- **Source sheets**: `assets-src/axia-aoi-2x/` (7 native-RGBA 2x NB3 sheets + `extras/` dedicated layers: `collar_front.png`, `blouse_clean.png`, `skirt_clean.png`, `neck_chest_clean.png`, `arms_clean.png`, `hair_bangs_only.png`, `hair_sides_only.png`, `body_full_nohair.png`, FX overlays `fx_blush.png` / `fx_shock.png` / `fx_sparkle.png` / `fx_anger.png`, and swappable arm poses `pose_cheer.png` / `pose_mic.png` / `pose_think.png`).
- **Reference sheet**: `Axia Aoi.png` at repo root.
- **Rig builder**: `scripts/recipes/axia-aoi.recipe.mjs` — generates both:
  - `public/characters/axia-aoi/` (60 parts, `864×1728` logical / `1728×3456` native 2x RGBA)
  - `public/characters/axia-aoi-lite/` (60 parts, 1x Lite, ~71.6% smaller)
- **Pack metadata & i18n**: `src/characters/axia-aoi/` and `src/characters/axia-aoi-lite/` (`pack.json` + `en`, `zh-CN`, `zh-TW`, `ja`, `ko`).

### Engine & Feature Additions
1. **Calibrated 9-Axis 3D Head & Spherical Bob Dome** (`src/engine/webglRenderer.ts`, `src/characters/types.ts`, `src/characters/parseRig.ts`):
   - Added optional `faceTurn.turnScale` (`0.5–1.2`, default `1.0`) and `faceTurn.hairMode` (`'reference' | 'dome'`, default `'reference'`).
   - Axia Aoi uses `faceTurn: { chinHeight: 1.132, turnScale: 0.76, hairMode: 'dome' }`.
   - `'dome'` mode uses a true 3D spherical-dome depth envelope (`z ~ sqrt(1 - (r/R)^2)` around `(0, -0.53)`, `R = 1.60`, vanishing to `0` along the entire outer silhouette and crown rim) + a rigid 2D diagonal roll (zero shear) + short-bob Physics3 sway scaling (`0.42x` side / `0.48x` back).
   - Reference rigs omitting `turnScale` / `hairMode` remain 100% bit-identical.
2. **Seamless Neck & Collar**:
   - Split back-of-collar tabs onto `collar_back` (`z=10`) behind `body_inner` (`z=11`) and set `"collarTop": 0.222` in both `pack.json` files so the neck stays connected at extreme yaw (`±30°`).
3. **Expressions, FX Overlays, Arm Poses & Motion Clips**:
   - Expressions: `Flustered` (`fx_blush`), `Shocked` (`fx_shock`), `Hype` (`fx_sparkle`), `Teasing` (`fx_anger`) alongside standard presets.
   - Swappable poses: `Default`, `Cheer`, `Welcome`, `Thinking` (`PartRole.ARM_POSE`).
   - Keyframed actions: `Cheer Bounce`, `Curious Tilt`, `Startled Jolt`, `Stage Welcome`.
4. **Overhauled Vowel Coarticulation & VBridger Mouth**:
   - Smooth C1 transitions across `Rest / A / I / U / E / O`, VBridger fine mouth/nose params, and `ParamMouthTongueOut`.
5. **AI Live Mode (`NeuroLiveEngine`) & Music Beat-Sync**:
   - Autonomous lively motion when no tracker is active (`src/engine/neuroLiveEngine.ts`).
   - Web Audio API bass-onset Beat-Sync (`getDisplayMedia` tab/system audio, local audio file, or mic).
6. **Tracking & Desktop Pet**:
   - Local MediaPipe ARKit 52 webcam tracking, iPhone VTube Studio UDP bridge, and Electron desktop pet mode.
   - Note: Fukkireta Dance mode was intentionally removed per user request (`905224f`) — do not re-add unless requested.
7. **Screen-Reactive AI Live (branch `feat/screen-vision`)**:
   - Optional screen awareness layer for AI Live: `getDisplayMedia` → 48×27 luma metrics at 4 Hz (`src/engine/screenActivity.ts`) → pure event gate (`src/engine/screenDirector.ts`) → at most one local vision look per 20–90 s → `qwen3.5:0.8b` via loopback-only `/api/ollama/*` proxy (`server/ollamaProxyPlugin.ts`), using a structured-output JSON schema (valid enums) and a 20 s timeout to survive cold model loads → `ScreenRead` line spoken with `[emotion]` tags.
   - `NeuroLiveEngine` accepts optional `screen` signals (attention springs, arousal blink tempo, scene-change impulse, `moodHint`, raw `suggestedExpressionTag`); reference rigs and signals without screen data remain unchanged.
   - Controls live in the AI Live panel (desktop `TrackingDock` + mobile `MobileStudioChrome`); enablement/settings persist in `localStorage`; visibility, mode changes, tab hide, and share end auto-pause sampling and reset signals.
   - Desktop pet runs the same `NeuroLiveEngine` when sync mode is `ai-live` (`PetSyncState.neuroConfig`).
   - Full notes, privacy model, tuning, and rollback steps: `docs/SCREEN_VISION_GUIDE.md`.

---

## 3. Hard Constraints & Pitfalls (Do Not Regress)

- **Zero hardcoded character IDs in `src/`**: Always run `npm run check:packs` after editing `src/`. Character-specific behavior must be driven by `rig.json` / `pack.json` capabilities/options.
- **No `zShiftByAngleX` on `hair_side_L` / `hair_side_R`**: Shifting side bob zIndex on yaw causes it to jump in front of `hair_bangs` and hide bangs strands.
- **Keep `HAIR_CLIP` routed to `'bangs'`**: In `hairKindOf()` (`webglRenderer.ts`), `PartRole.HAIR_CLIP` must return `'bangs'` and use `HAIR_BANGS` physics so Axia's blue hairclips stay locked to her bangs.
- **Never use pure vertical shear (`dv += tilt * u`) on `'dome'` hair**: Diagonal pitch+yaw must use rigid 2D rotation around the skull center, otherwise `Down-Left` / `Down-Right` crushes the top-back skull quadrant flat.
- **Keep `origin/main` compatibility**: All new `faceTurn` / rig fields must remain optional so bundled upstream characters (`langcore`, `dafeiyu`, etc.) are unaffected.

---

## 4. Standard Verification Commands

Run these before committing any code or rig changes:

```bash
# 1. Regenerate Axia Aoi HD & Lite rigs (if recipe or assets-src changed)
node scripts/recipes/axia-aoi.recipe.mjs

# 2. Verify character decoupling (0 hardcoded character IDs in src/)
npm run check:packs

# 3. Run core unit tests
node --test tests/head9Axis.test.mjs tests/rendererKinematics.test.mjs tests/vowelCoarticulation.test.mjs tests/neuroLiveEngine.test.mjs tests/body6Dof.test.mjs tests/vbridgerMouth.test.mjs tests/tongueOut.test.mjs

# 4. Type-check and build production bundle
npm run build
```

For visual QA, preview locally and inspect screenshots directly:
```bash
npx vite preview --config config/vite.config.ts --port 4173 --host 0.0.0.0 --strictPort
```

---

## 5. Cross-Device AI Collaboration Protocol

When starting work on a new device or handing off to another AI agent:

1. **Sync first**:
   ```bash
   git fetch fork
   git checkout feat/character-axia-aoi
   git pull fork feat/character-axia-aoi
   npm install
   ```
2. **Check recent history**: Run `git log -n 10 --oneline` to see the latest changes and context.
3. **Verify before pushing**: Run `npm run check:packs`, the `node --test` suite, and `npm run build` (plus browser visual QA for any rendering/rigging change).
4. **Push to `fork` (both branches)**:
   ```bash
   git push fork feat/character-axia-aoi
   git push fork HEAD:main
   ```
5. **Update this file**: Whenever you add a major feature, change rig parameters, or discover a new pitfall, add a concise entry to the **Handoff Log** below.

---

## 6. Handoff Log

- **2026-12-16 (`feat/screen-vision`)**: Added opt-in screen-reactive AI Live: 4 Hz metrics + dHash gating, loopback Ollama proxy, `qwen3.5:0.8b` local vision looks with 20–90 s adaptive cadence (3/min, 1200/day caps), spoken `[emotion]` lines, raw tag expression routing, desktop-pet engine, `docs/SCREEN_VISION_GUIDE.md`. AI Live now owns blinking (`allowAutoBlink=false`) to prevent double blinks; mobile tracking sheet hides webcam controls while in AI Live. Also fixed `EXPRESSION_PRESETS` to route through `listExpressionPresets()` so `npm run check:packs` passes again.
- **2026-12-15**: Merged upstream `origin/main` (`87b103a..22ed119`: declarative `physicsScale`/`attach`/`overBangs`/`glowOverlay`, `expressionAxes`, seekable music player + beat groove, eyes-only cursor gaze, local mouth Texture Viewer, iPhone VTS/webcam/gyro fixes, XiaoXiao pack, lazy `PetApp` & OBS perf optimizations) while preserving all Axia Aoi features, `README.md`, and `AGENTS.md`.
- **2026-12-15 (`a55b7d6`)**: Replaced `README.md` with Axia Aoi OC documentation (crediting `Misakago/langcore-live2d-studio`), included `Axia Aoi.png` and `assets-src/` in the personal fork, and synced `fork/main` with `fork/feat/character-axia-aoi`.
- **2026-12-14 (`36d3c24`)**: Fixed diagonal `Down-Left`/`Down-Right` skull denting by replacing sheared hair dome with a true 3D spherical-dome depth envelope (`hc=-0.53`, `R=1.60`) + rigid 2D diagonal roll + calibrated short-bob Physics3 sway (`0.42x` side / `0.48x` back).
- **2026-12-14 (`f9dabb3`)**: Added optional `faceTurn.turnScale` (`0.76`) and `faceTurn.hairMode` (`'dome'`) for Axia Aoi's calibrated 9-axis 3D head.
- **2026-12-14 (`325a2c2`)**: Fixed neck disconnect at `ParamAngleX = -30°` via `collar_back` split + `collarTop: 0.222`.
- **2026-12-14 (`8ef3c89`)**: Merged upstream `origin/main` (`faceTurn`, `head9Axis`, 6DoF, VBridger fine mouth, `tongueOut`, iPhone VTS fixes) while preserving all Axia Aoi v3 features.
