<div align="center">

# Axia Aoi · Live2D Studio

**Interactive, zero-SDK WebGL2 Live2D Studio built around my original character (OC), Axia Aoi.**

<img src="./Axia%20Aoi.png" alt="Axia Aoi Character Design Sheet" width="360" />

Built on top of **[Misakago/langcore-live2d-studio](https://github.com/Misakago/langcore-live2d-studio)** — full credit to the original project and its contributors.

</div>

---

## About Axia Aoi

**Axia Aoi** is my original character (OC), rigged into a full-body, 60-part WebGL2 Live2D model with both an **HD 2x Retina** pack (`axia-aoi`, `864×1728` logical / `1728×3456` native RGBA) and a lightweight **Lite 1x** pack (`axia-aoi-lite`) for mobile and lower-end hardware.

### Character & Rig Highlights
- **60-Part Full-Body Rig**: Layered bob hair (`hair_bangs`, `hair_side_L/R`, `back_hair`, `ahoge`, `hairclip_top/bot`), earless 4×4 Bézier face, starry cyan irises with liquid eye-jelly physics, multi-layer vowel mouth, cold-shoulder sailor blouse, dedicated `collar_front` / `collar_back` layers, pleated skirt with cloth physics, and planted-feet full-body kinematics.
- **Calibrated 9-Axis 3D Head & Spherical Bob Dome**: True 3D `faceTurn` projection (`turnScale: 0.76`) paired with a spherical-dome hair projection (`hairMode: 'dome'`) and rigid diagonal roll so Axia turns cleanly across all 9 head angles without smushing her face or denting her bob silhouette.
- **Custom Expressions & FX Overlays**: Neutral, Happy, Focused, Wink, Sleepy, Shy Pout, Starry, Smug, plus **Flustered** (`fx_blush`), **Shocked** (`fx_shock`), **Hype** (`fx_sparkle`), and **Teasing** (`fx_anger`).
- **Swappable Arm Poses & Keyframed Actions**: Switch between `Default`, `Cheer`, `Welcome` (mic), and `Thinking` poses, or trigger smooth keyframed clips (`Cheer Bounce`, `Curious Tilt`, `Startled Jolt`, `Stage Welcome`).
- **Overhauled Vowel Coarticulation**: Smooth C1 transitions across `Rest / A / I / U / E / O` with VBridger fine mouth/nose parameters and tongue-out support.
- **Autonomous AI Live Mode**: Lively procedural motion engine (saccadic gaze, blinks, mood shifts, prosody nods, and Physics3 impulses) when no human tracker is active.
- **Live Music Beat-Sync**: Web Audio API bass-onset detector (`getDisplayMedia` tab/system audio, local audio file, or microphone) driving rhythmic head nods, side sway, and Physics3 impulses.
- **Face Tracking & Desktop Pet**: Local MediaPipe ARKit 52 webcam tracking, iPhone VTube Studio UDP bridge, and Electron transparent desktop pet mode.

---

## Quick Start

### Prerequisites
- Node.js 20+ and npm

### Run Locally
```bash
npm install
npm run dev
```

### Build & Preview
```bash
npm run build
npx vite preview --config config/vite.config.ts --port 4173
```

### Rebuild Axia Aoi Rig Packs
```bash
node scripts/recipes/axia-aoi.recipe.mjs
```

### Verify Packs & Tests
```bash
npm run check:packs
node --test tests/head9Axis.test.mjs tests/rendererKinematics.test.mjs tests/vowelCoarticulation.test.mjs tests/neuroLiveEngine.test.mjs tests/body6Dof.test.mjs tests/vbridgerMouth.test.mjs tests/tongueOut.test.mjs
```

---

## Project Structure

- `public/characters/axia-aoi/` — Axia Aoi HD 2x Retina character pack (`rig.json` + 60 RGBA textures)
- `public/characters/axia-aoi-lite/` — Axia Aoi Lite 1x character pack (71.6% smaller for mobile/low-end devices)
- `src/characters/axia-aoi/` & `src/characters/axia-aoi-lite/` — Pack metadata (`pack.json`) and localized strings (`en`, `zh-CN`, `zh-TW`, `ja`, `ko`)
- `scripts/recipes/axia-aoi.recipe.mjs` — Reproducible rig builder for both HD and Lite packs
- `src/engine/` — Zero-SDK WebGL2 renderer (`webglRenderer.ts`), Physics3 engine (`physics.ts`), vowel coarticulation, beat-sync, and AI Live motion engine
- `Axia Aoi.png` — Original character reference sheet

---

## Credits & Upstream Attribution

This repository is a personal fork and customization of **[LangCore Live2D Studio](https://github.com/Misakago/langcore-live2d-studio)** by **[Misakago](https://github.com/Misakago)** and its community contributors.

- **Original Repository**: https://github.com/Misakago/langcore-live2d-studio
- **Original Documentation**: [README.en.md](./README.en.md) · [日本語](./docs/README.ja.md) · [한국어](./docs/README.ko.md)
- **Bundled Character Credits**: [public/characters/CREDITS.md](./public/characters/CREDITS.md)

All core WebGL2 rendering architecture, Physics3 framework, Studio UI, tracking bridges, and bundled upstream characters belong to the original project and their respective creators.

## License

- **Source Code**: Follows the upstream [LICENSE](./LICENSE).
- **Character Assets**: Bundled upstream character assets are licensed under [CC BY-NC-ND 4.0](./docs/ASSETS_LICENSE.md). **Axia Aoi** is my original character (OC); please do not redistribute or use Axia Aoi's artwork commercially without permission.
