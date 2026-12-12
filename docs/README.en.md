<div align="center">

<p>
  <a href="../README.md">简体中文</a> ·
  <strong>English</strong> ·
  <a href="./README.ja.md">日本語</a> ·
  <a href="./README.ko.md">한국어</a>
</p>

# LangCore Live2D Studio

Move your head, blink or smile. A 47-layer character follows along in your browser.

**[▶ Open Studio](https://langcore-live2d-studio.togetherconsider.workers.dev/)**　·　[Try a character](#character-gallery)　·　[Quick Start](#quick-start)　·　[Discord](https://discord.gg/8xuhXXWG8)

**[Join our QQ group · 1137322972](https://qm.qq.com/q/y1q9qcWsQa)**　·　**[WeChat · Paid Live2D and foil card commissions](./wechat-contact.jpg)**

<p align="center">
  <a href="https://mp.weixin.qq.com/s/B-A4C9KAOdot0ZRJD1IBAA"><img src="./wechat-feature.jpg" alt="LangCore Tech interview on WeChat" width="48%" /></a>
  <a href="https://qm.qq.com/q/y1q9qcWsQa"><img src="./qq-group.png" alt="QR code for QQ group langcore-live2d-studio交流群, 1137322972" width="24.85%" /></a>
  <a href="./wechat-contact.jpg"><img src="./wechat-contact.jpg" alt="WeChat contact QR code for paid Live2D and foil card commissions" width="25.1%" /></a>
</p>

Scan in WeChat to add 绿蚁. On a phone, save the full-size code and open it from your album in WeChat Scan.

</div>

## Studio Preview (Desktop & Mobile)

<p align="center">
  <a href="https://langcore-live2d-studio.togetherconsider.workers.dev/?char=langcore&amp;mode=demo"><img src="./studio-desktop.gif" alt="Desktop Studio · LangCore · Character picker, expressions and mesh view" width="76%" /></a>
  <a href="https://langcore-live2d-studio.togetherconsider.workers.dev/?char=sori&amp;mode=demo"><img src="./studio-mobile.gif" alt="Mobile Studio · Sori · Expression sheet" width="22%" /></a>
</p>

Open the character picker, try a wink, then press **W** to see the mesh. On a phone, tap **Expressions** to try the same controls.

Full-size screenshots · [Desktop Studio](./studio-desktop.png)　/　[Mobile Studio](./studio-mobile.png)

<details>
<summary>Desktop Pet Mode · Cursor tracking</summary>

<p align="center">
  <a href="./desktop-pet-preview.png"><img src="./desktop-pet-preview.png" alt="Desktop Pet Mode · Frameless Windows overlay with click-through and proportional resizing" width="71.3%" /></a>
  <a href="./desktop-pet.gif"><img src="./desktop-pet.gif" alt="Cursor tracking · Simulated pointer input" width="26.7%" /></a>
</p>

Desktop Pet Mode · Frameless Windows overlay with click-through and proportional resizing · Cursor tracking · Simulated pointer input

</details>

## Character gallery

Select a character to try it in Studio. [Art credits and sources](../public/characters/CREDITS.md) · [CC BY-NC-ND 4.0](./ASSETS_LICENSE.md)

<p align="center">
  <a href="https://langcore-live2d-studio.togetherconsider.workers.dev/?char=langcore"><img src="./capsules/langcore.gif" alt="LangCore" width="18.8%" /></a>
  <a href="https://langcore-live2d-studio.togetherconsider.workers.dev/?char=dafeiyu"><img src="./capsules/dafeiyu.gif" alt="Dafeiyu" width="18.8%" /></a>
  <a href="https://langcore-live2d-studio.togetherconsider.workers.dev/?char=idunn"><img src="./capsules/idunn.gif" alt="Idunn" width="18.8%" /></a>
  <a href="https://langcore-live2d-studio.togetherconsider.workers.dev/?char=xiongmaoren"><img src="./capsules/xiongmaoren.gif" alt="Pandaman" width="18.8%" /></a>
  <a href="https://langcore-live2d-studio.togetherconsider.workers.dev/?char=nukoruku"><img src="./capsules/nukoruku.gif" alt="Nukoruku" width="18.8%" /></a>
</p>
<p align="center">
  <a href="https://langcore-live2d-studio.togetherconsider.workers.dev/?char=lunahsin"><img src="./capsules/lunahsin.gif" alt="Luna 2 · Hsin" width="18.8%" /></a>
  <a href="https://langcore-live2d-studio.togetherconsider.workers.dev/?char=sori"><img src="./capsules/sori.gif" alt="Sori" width="18.8%" /></a>
  <a href="https://langcore-live2d-studio.togetherconsider.workers.dev/?char=lana"><img src="./capsules/lana.gif" alt="LanA" width="18.8%" /></a>
  <a href="https://langcore-live2d-studio.togetherconsider.workers.dev/?char=kuroha"><img src="./capsules/kuroha.gif" alt="Kuroha" width="18.8%" /></a>
  <a href="https://langcore-live2d-studio.togetherconsider.workers.dev/?char=yukishi"><img src="./capsules/yukishi.gif" alt="Yukishi" width="18.8%" /></a>
</p>

<details>
<summary>Submit a character and review usage terms</summary>

**Submit a character for the top-bar capsule:** Use the [capsule application](https://github.com/Misakago/langcore-live2d-studio/issues/new?template=05-capsule-slot.yml) to submit a complete bio, design sheet and rights declaration from the original creator. Wait for maintainer approval before opening a PR. Capsule characters may be used for non-commercial promotion with credit. Commercial promotion and other commercial uses require the original creator’s prior written permission. [CC BY-NC-ND 4.0](docs/ASSETS_LICENSE.md)

</details>

### LangCore character sheet

<a href="./langcore-design.jpg"><img src="./langcore-design.jpg" alt="Expressions, front, side and back views, accessories and color palette" width="100%" /></a>

## Quick Start

Select the portrait to switch characters or open the creator’s link. Tap **Commands** or press `⌘K` / `Ctrl+K` to browse tools by tab. Search for a parameter by name or ID in **All** or **Edit** and press Enter to focus its slider.

Use **Box feedback** to mark a detail, add notes and copy or download them. **QQ group** opens the invitation and lets you copy the group number `1137322972`. You decide where to share annotations. Nothing is sent automatically.

```bash
npm install
npm run dev
```

Build a 100% self-contained static bundle (`base: './'`, zero external CDN dependencies):

```bash
npm run build
```

Deploy directly to Cloudflare Workers Static Assets:

```bash
npm run deploy
```

Production deploys also run from GitHub Actions on a published **Release** (workflow: `.github/workflows/deploy.yml`). Set repository secrets `CLOUDFLARE_API_TOKEN` (Workers Scripts Edit) and `CLOUDFLARE_ACCOUNT_ID`, then `gh release create`. Manual runs: **Actions → Deploy Cloudflare Workers → Run workflow**.

To include Dafeiyu locally, set `VITE_SHOW_DAFEIYU=true` in `.env.local` before starting Vite.

<details>
<summary>Project Structure</summary>

```text
.
├── .agents/skills/nb3-live2d-studio/  # Reusable end-to-end Agent Skill & references
├── config/                            # Vite, Wrangler, env example
├── public/model/                      # 47-part LangCore RGBA textures & rig.json
├── scripts/process_rig.mjs            # Pixel-aligned RGBA extraction
└── src/engine/                        # WebGL2, Bézier FFD, Physics3, face tracker
```

</details>

## Build a character

The LangCore rig starts with one sheet split into 47 layers using Nano Banana 3. WebGL2 deforms the layers, and MediaPipe tracks 52 facial signals locally.

[Agent Skill](../.agents/skills/nb3-live2d-studio/SKILL.md) · [FAQ](./FAQ_REMAKE.md) · [WebGL2](../src/engine/webglRenderer.ts) · [Physics3](../src/engine/physics.ts)

### [Four-pass layer split](../scripts/nb3-batch-split/README.md)

1. Start with a front-facing full-body image. Skip generation for aligned transparent layers.
2. Body → face and hair in parallel → eyes. Expect up to 21 character parts and one background. Empty parts are skipped.
3. Check hair roots, shoulders, neck and lashes in `compare.jpg`. The split uses the eye-pair center. Character right (`_R`) is viewer left. Add mouth shapes, closed eyes and clothing layers as needed.

**[Holo Card](https://langcore-live2d-studio.togetherconsider.workers.dev/?card=1)** · Choose flat or slab, style the card and export offline HTML.

**[SAR Card](../docs/SAR_CARD_PUBLISHING.md)** · Pick art and effects, then save under In use. Export MP4 for playback or `.sarcard.json` for editing and sharing.


<details>
<summary>Highlights</summary>

- **47-Part Nano Banana 3 Rig**: 7-layer jelly eyes per eye (stencil-clipped sclera, iris, dual highlights, starry overlay, upper/lower lashes, crease, happy closed lid), 6-layer AIUEO + VBridger mouth, earless face base + negative-parallax ears + high-parallax nose, layered hair, jacket, pleated skirt, straps, ribbons, and glowing cybernetic cat ears.
- **Zero-SDK WebGL2 2.5D Engine** (`src/engine/`): No closed-source Cubism SDK dependency. Features 4×4 Cubic Bézier surface FFD, 1D Bézier path deformation, unified `Body → Neck → Head` forward kinematics (zero head-neck detachment), and authentic anime rendering passes (**translucent brows & lashes over bangs** + dynamic bangs forehead cast shadow).
- **Physics3 Coupled Multi-Pendulums** (`src/engine/physics.ts`): 10 coupled spring-pendulum chains for bangs, 3-step side/back hair, bouncy ahoge, cat ears, 2D eye-jelly highlights, outer eyelash micro-wiggle, pleated skirt, and dangling ribbons.
- **100% Local Privacy Face Tracking** (`src/engine/faceTracker.ts`): Bundled MediaPipe Face Landmarker (ARKit 52) + per-channel One-Euro adaptive filter + microphone lip-sync + **Privacy Mode** (enabled by default; renders dark facial landmarks only, hiding raw webcam video).
- **Interactive Layer Zoom Lightbox**: Click any of the 47 layers to inspect transparent RGBA details at `50%–500%` zoom with light/dark checkerboard toggle and single-layer PNG download.
- **Transparent Desktop Pet Mode** (local dev): Click **Desktop Pet** in the toolbar during `npm run dev` to pop out the active Live2D character (including custom imported characters) into a frameless, always-on-top transparent Windows overlay with pixel-accurate click-through (`Ctrl + Left Click` toggle), 120Hz dragging & proportional wheel/corner resizing, right-click & system tray menu, and background-safe face tracking & lip-sync.
- **Desktop & Mobile Adaptive + 5 Languages**: Material Design 3 + Apple HIG frosted-glass UI with **简体中文 / 繁體中文 / English / 日本語 / 한국어**, light/dark themes, multi-touch pinch/pan/follow gestures, and non-blocking mobile bottom sheets.

</details>

<details>
<summary>Reusable Agent Skill (`nb3-live2d-studio`)</summary>

This repository ships a complete, production-tested **Agent Skill** at [`.agents/skills/nb3-live2d-studio/SKILL.md`](../.agents/skills/nb3-live2d-studio/SKILL.md) so AI coding agents (Antigravity, Claude Code, Cursor, etc.) can replicate this exact end-to-end Live2D workflow for **any new character**:

- **Entrypoint**: [`.agents/skills/nb3-live2d-studio/SKILL.md`](../.agents/skills/nb3-live2d-studio/SKILL.md) — 6-phase orchestrator. After the user likes the result, you may suggest a reply for [创意工坊](https://github.com/Misakago/langcore-live2d-studio/discussions/49).
- **Reference Guides**:
  - [`nb3-part-decomposition.md`](../.agents/skills/nb3-live2d-studio/references/nb3-part-decomposition.md) — 47-part PSD layering hierarchy, Nano Banana 3 prompt playbook & pixel-aligned `pngjs` extraction.
  - [`webgl2-rig-physics-anime.md`](../.agents/skills/nb3-live2d-studio/references/webgl2-rig-physics-anime.md) — Zero-SDK WebGL2 Bézier FFD, Hardware Stencil masking, `Body → Neck → Head` FK (zero neck detachment), eye anti-shear, and anime translucent brows/lashes.
  - [`studio-ui-tracking-mobile.md`](../.agents/skills/nb3-live2d-studio/references/studio-ui-tracking-mobile.md) — MD3 + Apple HIG desktop & mobile Studio UI, local MediaPipe ARKit 52 + One-Euro filter, Privacy Mode, and multi-touch gestures.
  - [`packaging-qa-cloudflare.md`](../.agents/skills/nb3-live2d-studio/references/packaging-qa-cloudflare.md) — Zero-CDN static bundling, Playwright WebGL visual QA, demo recording, and Cloudflare Workers Static Assets deployment.

**How to use in your own project**: copy `.agents/skills/nb3-live2d-studio/` into your workspace `.agents/skills/` directory (or global `~/.gemini/config/skills/`), give your agent a character reference sheet, and ask it to follow `nb3-live2d-studio`.

</details>

## Decentralized GitHub Packages & Plugins (`?pkg=owner/repo`)

Host and share **full Live2D characters**, **custom accessories**, **declarative expression/motion/theme packs**, and **sandboxed iframe widgets** directly from any public GitHub repository — **100% client-side, zero PR or redeploy required**:

- **Official 3-in-1 Template Repository**: **[Misakago/langcore-live2d-package-template](https://github.com/Misakago/langcore-live2d-package-template)** *(click **Use this template** to create your own pack)*
- **Live 1-Click Demo**: https://langcore-live2d-studio.togetherconsider.workers.dev/?pkg=Misakago/langcore-live2d-package-template

What the official template includes out of the box (`langcore.json`, schema v1):
1. **Full Live2D Character (`characters/`)** — 47-layer remote rig loaded via jsDelivr / GitHub Raw, selectable as main character or guest actor on the multi-character stage.
2. **Custom Accessory (`assets/octocat-headband.png`)** — transparent RGBA GitHub Octocat headband anchored to `head` (also supports legacy `?accessories=owner/repo`).
3. **Declarative Plugin (`plugins/cyber-vibes/`)** — zero-code custom expressions, looping `AgentKeyframe` sway motion, and stage gradient themes.
4. **Sandboxed Widget Plugin (`plugins/pomodoro-buddy/`)** — interactive Pomodoro timer running inside `<iframe sandbox="allow-scripts">` with strict CSP (`default-src 'none'`), explicit user permission consent, and a rate-limited `postMessage` RPC bridge.

SAR 3D cards (card art, holo effects and whole cards) publish the same way: list `.sarcard.json` files under `sarCards` in `langcore.json`, then share `?pkg=owner/repo&sar=<card>`. See [SAR_CARD_PUBLISHING.md](SAR_CARD_PUBLISHING.md).

> **Third-Party Content Notice**: Third-party GitHub repositories are hosted and maintained by their respective authors. LangCore Live2D Studio is not responsible for third-party characters, accessories, or plugins. Sandboxed script plugins never auto-run from URLs and require explicit user approval.

## Community Workshop

Characters people made with this repo. Names, sources, and thanks: **[创意工坊](https://github.com/Misakago/langcore-live2d-studio/discussions/49)**.

<!-- WORKSHOP_GRID_START -->
<p align="center">
  <a href="https://x.com/YoloEster114/status/2130903344223048012"><img src="./workshop/yoloester114.jpg" alt="Tang Naiwa · @YoloEster114" width="26.66%" /></a>
  <a href="https://x.com/zhu12588768/status/2130926710745079858"><img src="./workshop/zhu12588768.jpg" alt="One-sheet rig · @zhu12588768" width="15.75%" /></a>
  <a href="https://x.com/bei351009016/status/2130868098966380893"><img src="./workshop/bei351009016.jpg" alt="Local Qwen · @bei351009016" width="25.80%" /></a>
  <a href="https://www.bilibili.com/video/BV1GNCzzsEnb/"><img src="./workshop/bv1gnczzsenb.jpg" alt="Walkthrough · 叫她小仙女以冬" width="25.80%" /></a>
</p>
<p align="center">
  <a href="https://www.bilibili.com/video/BV19UCEzeEcp/"><img src="./workshop/bv19ucezeecp.jpg" alt="Dafeiyu rig · 银河系第三旋臂交通委" width="30.46%" /></a>
  <a href="https://www.bilibili.com/video/BV1JECHzQEjp/"><img src="./workshop/bv1jechzqejp.jpg" alt="Gemini · Viderkiher1124" width="30.46%" /></a>
  <a href="https://github.com/Molinzzj/langcore-live2d-studio"><img src="./workshop/molinzzj-sunconure.jpg" alt="Sun Conure 2K · @Molinzzj" width="33.09%" /></a>
</p>
<p align="center">
  <a href="https://www.bilibili.com/video/BV193CpzLEaZ/"><img src="./workshop/bv193cpzleaz.jpg" alt="Sion (42-part) · 刀鸽" width="23.50%" /></a>
  <a href="https://www.bilibili.com/video/BV1z7CHzpEe9/"><img src="./workshop/bv1z7chzpee9.jpg" alt="Starlight Witch · 梦凛Estrella" width="23.50%" /></a>
  <a href="https://www.bilibili.com/video/BV1HMCJzDEyG/"><img src="./workshop/bv1hmcjzdeyg.jpg" alt="Dafeiyu WebGL2 · 奶茶味的香草" width="23.50%" /></a>
  <a href="https://x.com/rascal8023/status/2131203467033403740"><img src="./workshop/rascal8023.jpg" alt="Seira 360° Rig · @rascal8023" width="23.50%" /></a>
</p>
<p align="center">
  <a href="https://x.com/yukidaruma05329/status/2131211812389757137"><img src="./workshop/yukidaruma05329.jpg" alt="Dragon Horn Mobile · @yukidaruma05329" width="11.27%" /></a>
  <a href="https://www.bilibili.com/video/BV1JJCWzfEQj/"><img src="./workshop/bv1jjcwzfeqj.jpg" alt="Hand-Retouched OC · 一只星立" width="43.54%" /></a>
  <a href="https://github.com/cyxc1124/xiaocaomiao-live2d"><img src="./workshop/xiaocaomiao.png" alt="Xiaocaomiao · @cyxc1124" width="39.19%" /></a>
</p>
<p align="center">
  <a href="https://x.com/ChifungHui/status/2131584288466587936"><img src="./workshop/chifunghui.png" alt="Zankou · @ChifungHui" width="20.35%" /></a>
  <a href="https://www.bilibili.com/video/BV1FDyczPEhb/"><img src="./workshop/bv1fdyczpehb.jpg" alt="Seria the Vampire · 87 Layers · YOUTH_TH" width="24.55%" /></a>
  <a href="https://www.bilibili.com/video/BV1ZdyczfET5/"><img src="./workshop/bv1zdyczfet5.jpg" alt="Demonbane · Al Azif · Kamishiroアリス" width="24.55%" /></a>
  <a href="https://www.bilibili.com/video/BV1n8ywziEYN/"><img src="./workshop/bv1n8ywzieyn.jpg" alt="Three-Form Live2D Showcase · 冥花Lotus" width="24.55%" /></a>
</p>
<p align="center">
  <a href="https://www.bilibili.com/video/BV1NZCxzrEx7/"><img src="./workshop/bv1nzcxzrex7.jpg" alt="Miki Hakimi · Gemini Web · 狸猫戴礼帽" width="26.31%" /></a>
  <a href="https://github.com/liuzi226308-ai/langcore-live2d-workshop-pack"><img src="./workshop/liuzi226308-ai.jpg" alt="4-Character Pack · @liuzi226308-ai" width="41.37%" /></a>
  <a href="https://github.com/zhuiyingzi/saki-Live2d"><img src="./workshop/layer-study-48.svg" alt="Saki Ayase · 48-layer study · @zhuiyingzi" width="26.31%" /></a>
</p>

<details>
<summary>Works and creators (21)</summary>

<ol>
  <li><a href="https://x.com/YoloEster114/status/2130903344223048012">Tang Naiwa</a> · @YoloEster114</li>
  <li><a href="https://x.com/zhu12588768/status/2130926710745079858">One-sheet rig</a> · @zhu12588768</li>
  <li><a href="https://x.com/bei351009016/status/2130868098966380893">Local Qwen</a> · @bei351009016</li>
  <li><a href="https://www.bilibili.com/video/BV1GNCzzsEnb/">Walkthrough</a> · 叫她小仙女以冬</li>
  <li><a href="https://www.bilibili.com/video/BV19UCEzeEcp/">Dafeiyu rig</a> · 银河系第三旋臂交通委</li>
  <li><a href="https://www.bilibili.com/video/BV1JECHzQEjp/">Gemini</a> · Viderkiher1124</li>
  <li><a href="https://github.com/Molinzzj/langcore-live2d-studio">Sun Conure 2K</a> · @Molinzzj</li>
  <li><a href="https://www.bilibili.com/video/BV193CpzLEaZ/">Sion (42-part)</a> · 刀鸽</li>
  <li><a href="https://www.bilibili.com/video/BV1z7CHzpEe9/">Starlight Witch</a> · 梦凛Estrella</li>
  <li><a href="https://www.bilibili.com/video/BV1HMCJzDEyG/">Dafeiyu WebGL2</a> · 奶茶味的香草</li>
  <li><a href="https://x.com/rascal8023/status/2131203467033403740">Seira 360° Rig</a> · @rascal8023</li>
  <li><a href="https://x.com/yukidaruma05329/status/2131211812389757137">Dragon Horn Mobile</a> · @yukidaruma05329</li>
  <li><a href="https://www.bilibili.com/video/BV1JJCWzfEQj/">Hand-Retouched OC</a> · 一只星立</li>
  <li><a href="https://github.com/cyxc1124/xiaocaomiao-live2d">Xiaocaomiao</a> · @cyxc1124</li>
  <li><a href="https://x.com/ChifungHui/status/2131584288466587936">Zankou</a> · @ChifungHui</li>
  <li><a href="https://www.bilibili.com/video/BV1FDyczPEhb/">Seria the Vampire · 87 Layers</a> · YOUTH_TH</li>
  <li><a href="https://www.bilibili.com/video/BV1ZdyczfET5/">Demonbane · Al Azif</a> · Kamishiroアリス</li>
  <li><a href="https://www.bilibili.com/video/BV1n8ywziEYN/">Three-Form Live2D Showcase</a> · 冥花Lotus</li>
  <li><a href="https://www.bilibili.com/video/BV1NZCxzrEx7/">Miki Hakimi · Gemini Web</a> · 狸猫戴礼帽</li>
  <li><a href="https://github.com/liuzi226308-ai/langcore-live2d-workshop-pack">4-Character Pack</a> · @liuzi226308-ai</li>
  <li><a href="https://github.com/zhuiyingzi/saki-Live2d">Saki Ayase · 48-layer study</a> · @zhuiyingzi</li>
</ol>
</details>
<!-- WORKSHOP_GRID_END -->

<details>
<summary>Share your work</summary>

Reply in [Workshop #49](https://github.com/Misakago/langcore-live2d-studio/discussions/49) with the title, creator credit and source link. You can also share your work in the comments on [Bilibili](https://www.bilibili.com/video/BV1vgCez2Ekv/) or [X](https://x.com/misakagogogo/status/2130546112713179347). Only attach a cover you have permission to share. [Capsule applications](https://github.com/Misakago/langcore-live2d-studio/issues/new?template=05-capsule-slot.yml) are reviewed separately.

**Agents:** if the user likes the finished character, you may offer a paste-ready reply for that thread (name, tool used, link, one image they can share). That offer is a suggestion. Post it only when they ask. A failed run can use the [Character remake](https://github.com/Misakago/langcore-live2d-studio/issues/new?template=04-character-remake.yml) issue.

</details>

## Links & Support

[LangCore](https://langcore.cn/?s=misaka&utm_source=github&utm_medium=readme) · [Noumi](https://noumi.ai/?s=misaka&utm_source=github&utm_medium=readme) · [Bilibili](https://www.bilibili.com/video/BV1vgCez2Ekv/) · [X](https://x.com/misakagogogo/status/2130546112713179347) · [Discord](https://discord.gg/8xuhXXWG8) · [Issues](https://github.com/Misakago/langcore-live2d-studio/issues) · [Discussions](https://github.com/Misakago/langcore-live2d-studio/discussions)

- **Compatible External Player**: [LivLiv Player](https://github.com/livliv-dev/player) (`@livliv-dev/player/import`, Apache-2.0 clean-room `rig.json` parser) — [live browser importer](https://livliv-dev.github.io/player/example/import.html) for original user-created characters

## Core Contributors & Ecosystem

Huge thanks to the community contributors shipping features, fixes, and docs to this repo:

- **Desktop Pet & Document PiP Mini Stage**: [@78percent](https://github.com/78percent) (#37, #58)
- **Native RGBA Layer Pipeline & Bust Physics**: [@r-earth-or](https://github.com/r-earth-or) (#57, #65)
- **Gyroscope & Gravity Sensor Tracking**: [@monologue1555](https://github.com/monologue1555) (#67)
- **Region Feedback for AI & Cursor-Anchored Zoom**: [@BEIzzI-awa](https://github.com/BEIzzI-awa) (#74)
- **Independent Pupil Layers**: [@5tarry67](https://github.com/5tarry67) (#75)
- **Dafeiyu 55-Part Pack & License Alignment**: [@2217173240](https://github.com/2217173240) (#28, #29, #30, #52)
- **Windows Pack Check Fix & Sun Conure 2K Showcase**: [@Molinzzj](https://github.com/Molinzzj) (#62)
- **Korean Contributing Guide**: [@HankGrimm](https://github.com/HankGrimm) (#76)

## Contributing

**Issue first, then PR.** Link the issue in the PR body with `Fixes #N`. See the [module map, checks and media guidelines](../.github/CONTRIBUTING.md#where-should-a-change-go).

## License

Can I accept commissions for my own work? Check the [delivery guide for original characters, export ZIPs, the player and hosted builds](./ASSETS_LICENSE.md#original-characters).

- **Studio source and engine** use [GNU AGPL-3.0](../LICENSE). Provide corresponding source when distributing builds. A modified network service must prominently offer its complete corresponding source to remote users at no charge.
- **Bundled character art** uses [CC BY-NC-ND 4.0](./ASSETS_LICENSE.md) by default. Check [individual pack terms](../public/characters/CREDITS.md), including the AI Girls collection.
- **Third-Party MediaPipe Assets (`public/mediapipe/`)**: Apache-2.0.

<details>
<summary>Studio UI — this is not coincidence</summary>

The Studio information architecture, interaction, and copy in this repo are LangCore originals, not a generic Live2D template. Canonical UI: [live demo](https://langcore-live2d-studio.togetherconsider.workers.dev). English source string: `Double-click slider to reset` (`src/i18n/translations.tsx`).

<table>
<tr>
<th>This project</th>
<th><a href="https://github.com/lobehub/lobehub-live2d-studio">LobeHub</a></th>
</tr>
<tr>
<td><img src="./studio-desktop.png" alt="LangCore Live2D Studio original UI" /></td>
<td><img src="./compare-studio-lobehub.jpg" alt="lobehub/lobehub-live2d-studio reproducing the Studio chrome" /></td>
</tr>
<tr>
<th>PixTV (commercial)</th>
<th>Mixel (commercial)</th>
</tr>
<tr>
<td><img src="./compare-studio-pixtv.jpg" alt="PixTV AI Live 2D commercial clone of the Studio chrome" /></td>
<td><img src="./compare-studio-mixel.jpg" alt="Mixel Live2D Studio commercial clone of the Studio chrome" /></td>
</tr>
</table>

[lobehub/lobehub-live2d-studio](https://github.com/lobehub/lobehub-live2d-studio) ([live2d.lobehub.com](https://live2d.lobehub.com/)) is the dark three-pane clone: 表情 / 动作 chips, 参数 / 图层 / 物理, **「双击滑块可重置」**, 60 FPS HUD. Their README / `NOTICE.md` still says this project “has no license file, so **no code or assets were copied**.” That is wrong — code is [AGPL-3.0](../LICENSE), assets are [CC BY-NC-ND 4.0](./ASSETS_LICENSE.md). Please drop that line ([issue #1](https://github.com/lobehub/lobehub-live2d-studio/issues/1)).

[PixTV — AI Live 2D](https://www.pixtv.ai/ai-live-2d) sells this as a hosted product (**Pricing**). Same three-pane Studio: expression chips, viewport chrome, Parameters / Layers / Physics, Head / Eyes / Brows sliders, and **「Double-click a slider to reset it」**. Defaults copied too: smoothing **0.35**, head gain **1.15**, expression gain **1.15**.

[Mixel Live2D Studio](https://mixel.games/tools/live2d) is also commercial (**Mixel Credits / Sign in for AI Credits**). Same director bar this repo shipped as Follow / Demo / Track / Manual: **Auto Show · Cursor · Face Track · Manual**, plus **60 FPS / layer-count** HUD and expression chips. Stamping **Open Core MIT** on a paywalled Studio does not make it original.

This notice is about **UI / UX / copy**, not a court finding that they pasted `src/`. If they **did** run this codebase as a network service, [AGPL-3.0](../LICENSE) still requires corresponding source. Character art is [CC BY-NC-ND 4.0](./ASSETS_LICENSE.md) and is **not** licensed for commercial SaaS.

Write your own studio. Do not ship this one with the labels sanded off.

</details>

<details>
<summary>Star History</summary>

<a href="https://www.star-history.com/?type=date&amp;repos=Misakago%2Flangcore-live2d-studio">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://langcore-live2d-studio.togetherconsider.workers.dev/api/star-history?theme=dark" />
    <img alt="GitHub Star History for LangCore Live2D Studio" src="https://langcore-live2d-studio.togetherconsider.workers.dev/api/star-history?theme=light" />
  </picture>
</a>

</details>
