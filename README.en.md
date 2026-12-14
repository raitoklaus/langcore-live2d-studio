<div align="center">

<p>
  <a href="./README.md">简体中文</a> ·
  <strong>English</strong> ·
  <a href="./docs/README.ja.md">日本語</a> ·
  <a href="./docs/README.ko.md">한국어</a>
</p>

# LangCore Live2D Studio

Move your head, blink or smile. A 47-layer character follows along in your browser.

**[▶ Open Studio](https://langcore-live2d-studio.togetherconsider.workers.dev/)**　·　**[China mirror · EdgeOne](https://live2d.misakamikoto.tech/)**　·　[Try a character](#character-gallery)　·　[Quick Start](#quick-start)　·　[Discord](https://discord.gg/8xuhXXWG8)

**[Latest source ZIP (LangCore only)](https://langcore-live2d-studio.togetherconsider.workers.dev/?download=source)**　·　**[China download](https://live2d.misakamikoto.tech/?download=source)**　·　[Plain text · Credit required, non-commercial character assets](https://live2d.misakamikoto.tech/downloads/README.txt)

**The Community Edition will always be open source.** We’ll keep maintaining and improving it. [Bug reports, suggestions and code contributions](./.github/CONTRIBUTING.md) are welcome.

We plan to release a separate, closed-source commercial engine for professional production. The Community Edition will continue to evolve independently and won’t become a paid, closed-source product. We’ll gradually bring proven technologies from the commercial engine to the Community Edition where they meet community needs, and publish the corresponding source code here.

> [!IMPORTANT]
> The project maintainers independently handle paid commissions, business partnerships, sponsorships and other commercial activities. LangCore Tech (语核科技) has no involvement in these activities.
>
> **LangCore Tech owns the copyright to the LangCore (语核酱) character design.** Project partnerships do not grant permission to use the character commercially.

**[Join our QQ group · 1137322972](https://qm.qq.com/q/y1q9qcWsQa)**　·　**[WeChat · Paid Live2D and foil card commissions & business partnerships](./docs/wechat-contact.jpg)**

<p align="center">
  <a href="https://mp.weixin.qq.com/s/B-A4C9KAOdot0ZRJD1IBAA"><img src="./docs/wechat-feature.jpg" alt="LangCore Tech interview on WeChat" width="48%" /></a>
  <a href="https://qm.qq.com/q/y1q9qcWsQa"><img src="./docs/qq-group.png" alt="QR code for QQ group langcore-live2d-studio交流群, 1137322972" width="24.85%" /></a>
  <a href="./docs/wechat-contact.jpg"><img src="./docs/wechat-contact.jpg" alt="WeChat contact QR code for paid Live2D and foil card commissions and business inquiries" width="25.1%" /></a>
</p>

Scan in WeChat to add 绿蚁. On a phone, save the full-size code and open it from your album in WeChat Scan.

</div>

## Sponsors

<p align="center">
  <a href="https://www.routek.ai/?via=32oxn3vrzrj4gfe5"><img src="./docs/routek-banner-en.jpg" alt="Routek.ai · Enterprise-grade multimodal AI API" width="100%" /></a>
  <a href="https://www.dreamto.ai/?utm_source=langcore-live2d"><img src="./docs/dreamto-en-1600x200.png" alt="DreamTo · AI image and video generation and sign-up offers" width="100%" /></a>
</p>

## Studio Preview (Desktop & Mobile)

<p align="center">
  <a href="https://langcore-live2d-studio.togetherconsider.workers.dev/?char=langcore&amp;mode=demo"><img src="./docs/studio-desktop.gif" alt="Desktop Studio · LangCore · Character picker, expressions and mesh view" width="76%" /></a>
  <a href="https://langcore-live2d-studio.togetherconsider.workers.dev/?char=sori&amp;mode=demo"><img src="./docs/studio-mobile.gif" alt="Mobile Studio · Sori · Expression sheet" width="22%" /></a>
</p>

Open the character picker, try a wink, then press **W** to see the mesh. On a phone, tap **Expressions** to try the same controls.

Full-size screenshots · [Desktop Studio](./docs/studio-desktop.png)　/　[Mobile Studio](./docs/studio-mobile.png)

### LangCore head rig update · 2026-12-13

**LangCore’s new head rig is live.** Thanks to [@BEIzzI-awa](https://github.com/BEIzzI-awa) for [#253](https://github.com/Misakago/langcore-live2d-studio/pull/253). We used GPT-6.3 Astra in Persistent Mode for the full workflow, from tuning head deformation and redrawing the eyes and mouth to checking the rendered result.

<p align="center">
  <a href="https://raw.githubusercontent.com/Misakago/langcore-live2d-studio/main/docs/yuhe-head-comparison.mp4"><img src="./docs/yuhe-head-comparison.webp" alt="LangCore turning her head, before on the left and after on the right" width="800" /></a><br />
  <a href="https://raw.githubusercontent.com/Misakago/langcore-live2d-studio/main/docs/yuhe-head-comparison.mp4">▶ Watch the full comparison (20 s · 1080p · sound on)</a>
</p>

Both versions use the same camera and motion inputs, with turns up to **15°** in either direction. Compare the original on the left with the update on the right. Watch the far eye narrow as the nose and chin turn together. The full video also shows neck shadows during nods, lashes bending as the eyes close, and six mouth shapes (closed, A, I, U, E, O).

<details>
<summary>Desktop Pet Mode · Cursor tracking</summary>

<p align="center">
  <a href="./docs/desktop-pet-preview.png"><img src="./docs/desktop-pet-preview.png" alt="Desktop Pet Mode · Frameless Windows overlay with click-through and proportional resizing" width="71.3%" /></a>
  <a href="./docs/desktop-pet.gif"><img src="./docs/desktop-pet.gif" alt="Cursor tracking · Simulated pointer input" width="26.7%" /></a>
</p>

Desktop Pet Mode · Frameless Windows overlay with click-through and proportional resizing · Cursor tracking · Simulated pointer input

</details>

## Character gallery

Select a character to try it in Studio. [Art credits and sources](./public/characters/CREDITS.md) · [CC BY-NC-ND 4.0](./docs/ASSETS_LICENSE.md)

<p align="center">
  <a href="https://langcore-live2d-studio.togetherconsider.workers.dev/?char=langcore"><img src="./docs/capsules/langcore.gif" alt="LangCore" width="18.8%" /></a>
  <a href="https://langcore-live2d-studio.togetherconsider.workers.dev/?char=dafeiyu"><img src="./docs/capsules/dafeiyu.gif" alt="Dafeiyu" width="18.8%" /></a>
  <a href="https://langcore-live2d-studio.togetherconsider.workers.dev/?char=idunn"><img src="./docs/capsules/idunn.gif" alt="Idunn" width="18.8%" /></a>
  <a href="https://langcore-live2d-studio.togetherconsider.workers.dev/?char=xiongmaoren"><img src="./docs/capsules/xiongmaoren.gif" alt="Pandaman" width="18.8%" /></a>
  <a href="https://langcore-live2d-studio.togetherconsider.workers.dev/?char=nukoruku"><img src="./docs/capsules/nukoruku.gif" alt="Nukoruku" width="18.8%" /></a>
</p>
<p align="center">
  <a href="https://langcore-live2d-studio.togetherconsider.workers.dev/?char=lunahsin"><img src="./docs/capsules/lunahsin.gif" alt="Luna 2 · Hsin" width="18.8%" /></a>
  <a href="https://langcore-live2d-studio.togetherconsider.workers.dev/?char=sori"><img src="./docs/capsules/sori.gif" alt="Sori" width="18.8%" /></a>
  <a href="https://langcore-live2d-studio.togetherconsider.workers.dev/?char=lana"><img src="./docs/capsules/lana.gif" alt="LanA" width="18.8%" /></a>
  <a href="https://langcore-live2d-studio.togetherconsider.workers.dev/?char=kuroha"><img src="./docs/capsules/kuroha.gif" alt="Kuroha" width="18.8%" /></a>
  <a href="https://langcore-live2d-studio.togetherconsider.workers.dev/?char=yukishi"><img src="./docs/capsules/yukishi.gif" alt="Yukishi" width="18.8%" /></a>
</p>

<details>
<summary>Submit a character and review usage terms</summary>

**Submit a character for the top-bar capsule**

Use the [capsule application](https://github.com/Misakago/langcore-live2d-studio/issues/new?template=05-capsule-slot.yml) to submit a complete bio, design sheet and rights declaration from the original creator. Wait for maintainer approval before opening a PR. Capsule characters may be used for non-commercial promotion with credit. Commercial promotion and other commercial uses require the original creator’s prior written permission. [CC BY-NC-ND 4.0](./docs/ASSETS_LICENSE.md#character-capsule-promotion--角色胶囊宣传授权)

</details>

### LangCore character sheet

<a href="./docs/langcore-design.jpg"><img src="./docs/langcore-design.jpg" alt="Expressions, front, side and back views, accessories and color palette" width="100%" /></a>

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

[Agent Skill](./.agents/skills/nb3-live2d-studio/SKILL.md) · [FAQ](./docs/FAQ_REMAKE.en.md) · [Rigging guide](./docs/LIVE2D_BEST_PRACTICES.en.md) · [Head turns](./docs/FACE_TURN.en.md) · [AI Girls sources and editable layers](./artwork/ai-girls/README.en.md) · [WebGL2](./src/engine/webglRenderer.ts) · [Physics3](./src/engine/physics.ts)

### [Four-pass layer split](./scripts/nb3-batch-split/README.en.md)

1. Start with a front-facing full-body image. Skip generation for aligned transparent layers.
2. Body → face and hair in parallel → eyes. Expect up to 21 character parts and one background. Empty parts are skipped.
3. Check hair roots, shoulders, neck and lashes in `compare.jpg`. The split uses the eye-pair center. Character right (`_R`) is viewer left. Add mouth shapes, closed eyes and clothing layers as needed.

**[Holo Card](https://langcore-live2d-studio.togetherconsider.workers.dev/?card=1)** · Choose flat or slab, style the card and export offline HTML.

**[SAR Card](./docs/SAR_CARD_PUBLISHING.en.md)** · Pick art and effects, then save under In use. Export MP4 for playback or `.sarcard.json` for editing and sharing.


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

This repository ships a complete, production-tested **Agent Skill** at [`.agents/skills/nb3-live2d-studio/SKILL.md`](./.agents/skills/nb3-live2d-studio/SKILL.md) so AI coding agents (Antigravity, Claude Code, Cursor, etc.) can replicate this exact end-to-end Live2D workflow for **any new character**:

- **Entrypoint**: [`.agents/skills/nb3-live2d-studio/SKILL.md`](./.agents/skills/nb3-live2d-studio/SKILL.md) — 6-phase orchestrator. After the user likes the result, you may suggest a reply for [创意工坊](https://github.com/Misakago/langcore-live2d-studio/discussions/49).
- **Reference Guides**:
  - [`nb3-part-decomposition.md`](./.agents/skills/nb3-live2d-studio/references/nb3-part-decomposition.md) — 47-part PSD layering hierarchy, Nano Banana 3 prompt playbook & pixel-aligned `pngjs` extraction.
  - [`webgl2-rig-physics-anime.md`](./.agents/skills/nb3-live2d-studio/references/webgl2-rig-physics-anime.md) — Zero-SDK WebGL2 Bézier FFD, Hardware Stencil masking, `Body → Neck → Head` FK (zero neck detachment), eye anti-shear, and anime translucent brows/lashes.
  - [`studio-ui-tracking-mobile.md`](./.agents/skills/nb3-live2d-studio/references/studio-ui-tracking-mobile.md) — MD3 + Apple HIG desktop & mobile Studio UI, local MediaPipe ARKit 52 + One-Euro filter, Privacy Mode, and multi-touch gestures.
  - [`packaging-qa-cloudflare.md`](./.agents/skills/nb3-live2d-studio/references/packaging-qa-cloudflare.md) — Zero-CDN static bundling, Playwright WebGL visual QA, demo recording, and Cloudflare Workers Static Assets deployment.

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

SAR 3D cards (card art, holo effects and whole cards) publish the same way: list `.sarcard.json` files under `sarCards` in `langcore.json`, then share `?pkg=owner/repo&sar=<card>`. See [SAR_CARD_PUBLISHING.en.md](./docs/SAR_CARD_PUBLISHING.en.md).

> **Third-Party Content Notice**: Third-party GitHub repositories are hosted and maintained by their respective authors. LangCore Live2D Studio is not responsible for third-party characters, accessories, or plugins. Sandboxed script plugins never auto-run from URLs and require explicit user approval.

## Community Workshop

Characters people made with this repo. Names, sources, and thanks: **[创意工坊](https://github.com/Misakago/langcore-live2d-studio/discussions/49)**.

<!-- WORKSHOP_GRID_START -->
<p align="center">
  <a href="https://x.com/YoloEster114/status/2130903344223048012"><img src="./docs/workshop/yoloester114.jpg" alt="Tang Naiwa · @YoloEster114" width="26.66%" /></a>
  <a href="https://x.com/zhu12588768/status/2130926710745079858"><img src="./docs/workshop/zhu12588768.jpg" alt="One-sheet rig · @zhu12588768" width="15.75%" /></a>
  <a href="https://x.com/bei351009016/status/2130868098966380893"><img src="./docs/workshop/bei351009016.jpg" alt="Local Qwen · @bei351009016" width="25.80%" /></a>
  <a href="https://www.bilibili.com/video/BV1GNCzzsEnb/"><img src="./docs/workshop/bv1gnczzsenb.jpg" alt="Walkthrough · 叫她小仙女以冬" width="25.80%" /></a>
</p>
<p align="center">
  <a href="https://www.bilibili.com/video/BV19UCEzeEcp/"><img src="./docs/workshop/bv19ucezeecp.jpg" alt="Dafeiyu rig · 银河系第三旋臂交通委" width="23.00%" /></a>
  <a href="https://www.bilibili.com/video/BV1JECHzQEjp/"><img src="./docs/workshop/bv1jechzqejp.jpg" alt="Gemini · Viderkiher1124" width="23.00%" /></a>
  <a href="https://github.com/Molinzzj/langcore-live2d-studio"><img src="./docs/workshop/molinzzj-sunconure.jpg" alt="Sun Conure 2K · @Molinzzj" width="24.99%" /></a>
  <a href="https://www.bilibili.com/video/BV193CpzLEaZ/"><img src="./docs/workshop/bv193cpzleaz.jpg" alt="Sion (42-part) · 刀鸽" width="23.00%" /></a>
</p>
<p align="center">
  <a href="https://www.bilibili.com/video/BV1z7CHzpEe9/"><img src="./docs/workshop/bv1z7chzpee9.jpg" alt="Starlight Witch · 梦凛Estrella" width="28.85%" /></a>
  <a href="https://www.bilibili.com/video/BV1HMCJzDEyG/"><img src="./docs/workshop/bv1hmcjzdeyg.jpg" alt="Dafeiyu WebGL2 · 奶茶味的香草" width="28.85%" /></a>
  <a href="https://x.com/rascal8023/status/2131203467033403740"><img src="./docs/workshop/rascal8023.jpg" alt="Seira 360° Rig · @rascal8023" width="28.85%" /></a>
  <a href="https://x.com/yukidaruma05329/status/2131211812389757137"><img src="./docs/workshop/yukidaruma05329.jpg" alt="Dragon Horn Mobile · @yukidaruma05329" width="7.46%" /></a>
</p>
<p align="center">
  <a href="https://www.bilibili.com/video/BV1JJCWzfEQj/"><img src="./docs/workshop/bv1jjcwzfeqj.jpg" alt="Hand-Retouched OC · 一只星立" width="25.21%" /></a>
  <a href="https://github.com/cyxc1124/xiaocaomiao-live2d"><img src="./docs/workshop/xiaocaomiao.png" alt="Xiaocaomiao · @cyxc1124" width="22.69%" /></a>
  <a href="https://x.com/ChifungHui/status/2131584288466587936"><img src="./docs/workshop/chifunghui.png" alt="Zankou · @ChifungHui" width="20.90%" /></a>
  <a href="https://www.bilibili.com/video/BV1FDyczPEhb/"><img src="./docs/workshop/bv1fdyczpehb.jpg" alt="Seria the Vampire · 87 Layers · YOUTH_TH" width="25.21%" /></a>
</p>
<p align="center">
  <a href="https://www.bilibili.com/video/BV1ZdyczfET5/"><img src="./docs/workshop/bv1zdyczfet5.jpg" alt="Demonbane · Al Azif · Kamishiroアリス" width="20.56%" /></a>
  <a href="https://www.bilibili.com/video/BV1n8ywziEYN/"><img src="./docs/workshop/bv1n8ywzieyn.jpg" alt="Three-Form Live2D Showcase · 冥花Lotus" width="20.56%" /></a>
  <a href="https://www.bilibili.com/video/BV1NZCxzrEx7/"><img src="./docs/workshop/bv1nzcxzrex7.jpg" alt="Miki Hakimi · Gemini Web · 狸猫戴礼帽" width="20.56%" /></a>
  <a href="https://github.com/liuzi226308-ai/langcore-live2d-workshop-pack"><img src="./docs/workshop/liuzi226308-ai.jpg" alt="4-Character Pack · @liuzi226308-ai" width="32.32%" /></a>
</p>
<p align="center">
  <a href="https://github.com/zhuiyingzi/saki-Live2d"><img src="./docs/workshop/layer-study-48.svg" alt="Saki Ayase · 48-layer study · @zhuiyingzi" width="27.15%" /></a>
  <a href="https://t.bilibili.com/1280860815074787381"><img src="./docs/workshop/marisa1130-elysia.jpg" alt="Elysia · 42 Layers · marisa1130" width="24.43%" /></a>
  <a href="https://x.com/SUTIESSSS/status/2131750677089300694"><img src="./docs/workshop/sutiessss-whale.jpg" alt="Little Whale · 50 Parts · @SUTIESSSS" width="15.27%" /></a>
  <a href="https://www.bilibili.com/video/BV1RWyAz8ERs/"><img src="./docs/workshop/saki-beach.jpg" alt="Saki Ayase · Summer beach demo · 小坠的小龙娘" width="27.15%" /></a>
</p>
<p align="center">
  <a href="https://github.com/Kana2581/kisaki-uniform-live2d"><img src="./docs/workshop/kana2581-kisaki.jpg" alt="Kisaki · School uniform (33 layers) · @Kana2581" width="22.56%" /></a>
  <a href="https://github.com/zhangsan-feng/shuangxian-live2d"><img src="./docs/workshop/shuangxian.jpg" alt="Shuangxian · Silver-haired swordswoman (59 layers) · 流年 (@zhangsan-feng)" width="21.31%" /></a>
  <a href="https://www.bilibili.com/video/BV1mPCyz8EZ3/"><img src="./docs/workshop/solar1ss.svg" alt="Shisi Xiaolu · Live2D test · Solar1SS" width="25.07%" /></a>
  <a href="https://www.bilibili.com/video/BV1eaCyz3ECe/"><img src="./docs/workshop/idunn-video.svg" alt="Idunn · Debut · 奶块余途" width="25.07%" /></a>
</p>
<p align="center">
  <a href="https://x.com/qingshiyan/status/2132141546275561938"><img src="./docs/workshop/qingshiyan.svg" alt="Qingshiyan · Model demo · 仙知 (@qingshiyan)" width="23.50%" /></a>
  <a href="https://x.com/Ruben_Victorey/status/2132115459122319647"><img src="./docs/workshop/ruben-geek.svg" alt="Geek · 71 parts and hand retouching · ゆずඊ (@Ruben_Victorey)" width="23.50%" /></a>
  <a href="https://x.com/sis_feliscatus/status/2132070920554729762"><img src="./docs/workshop/neneko-studio.svg" alt="Neneko · Model update · 家猫ねねこ (@sis_feliscatus)" width="23.50%" /></a>
  <a href="https://x.com/parumezan6/status/2131893469820150244"><img src="./docs/workshop/parumezan-iphone.svg" alt="43 parts · iPhone face tracking · パルメザン (@parumezan6)" width="23.50%" /></a>
</p>

<details>
<summary>Works and creators (32)</summary>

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
  <li><a href="https://t.bilibili.com/1280860815074787381">Elysia · 42 Layers</a> · marisa1130</li>
  <li><a href="https://x.com/SUTIESSSS/status/2131750677089300694">Little Whale · 50 Parts</a> · @SUTIESSSS</li>
  <li><a href="https://www.bilibili.com/video/BV1RWyAz8ERs/">Saki Ayase · Summer beach demo</a> · 小坠的小龙娘</li>
  <li><a href="https://github.com/Kana2581/kisaki-uniform-live2d">Kisaki · School uniform (33 layers)</a> · @Kana2581</li>
  <li><a href="https://github.com/zhangsan-feng/shuangxian-live2d">Shuangxian · Silver-haired swordswoman (59 layers)</a> · 流年 (@zhangsan-feng)</li>
  <li><a href="https://www.bilibili.com/video/BV1mPCyz8EZ3/">Shisi Xiaolu · Live2D test</a> · Solar1SS</li>
  <li><a href="https://www.bilibili.com/video/BV1eaCyz3ECe/">Idunn · Debut</a> · 奶块余途</li>
  <li><a href="https://x.com/qingshiyan/status/2132141546275561938">Qingshiyan · Model demo</a> · 仙知 (@qingshiyan)</li>
  <li><a href="https://x.com/Ruben_Victorey/status/2132115459122319647">Geek · 71 parts and hand retouching</a> · ゆずඊ (@Ruben_Victorey)</li>
  <li><a href="https://x.com/sis_feliscatus/status/2132070920554729762">Neneko · Model update</a> · 家猫ねねこ (@sis_feliscatus)</li>
  <li><a href="https://x.com/parumezan6/status/2131893469820150244">43 parts · iPhone face tracking</a> · パルメザン (@parumezan6)</li>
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

**Issue first, then PR.** Link the issue in the PR body with `Fixes #N`. See the [module map, checks and media guidelines](./.github/CONTRIBUTING.md#where-should-a-change-go).

## License

Can I accept commissions for my own work? Check the [delivery guide for original characters, export ZIPs, the player and hosted builds](./docs/ASSETS_LICENSE.md#original-characters).

- **Studio source and engine** use [GNU AGPL-3.0](./LICENSE). Provide corresponding source when distributing builds. A modified network service must prominently offer its complete corresponding source to remote users at no charge.
- **Bundled character art** uses [CC BY-NC-ND 4.0](./docs/ASSETS_LICENSE.md) by default. Check [individual pack terms](./public/characters/CREDITS.md), including the AI Girls collection.
- **Third-Party MediaPipe Assets (`public/mediapipe/`)**: Apache-2.0.

<details>
<summary>Studio UI — this is not coincidence</summary>

The Studio information architecture, interaction, and copy in this repo are LangCore originals, not a generic Live2D template. Canonical UI: [live demo](https://langcore-live2d-studio.togetherconsider.workers.dev). English source string: `Double-click slider to reset` (`src/i18n/translations.tsx`).

<table>
<tr>
<th colspan="2">This project</th>
</tr>
<tr>
<td colspan="2" align="center"><img width="60%" src="./docs/studio-desktop.png" alt="LangCore Live2D Studio original UI" /></td>
</tr>
<tr>
<th>PixTV (commercial)</th>
<th>Mixel (commercial)</th>
</tr>
<tr>
<td><img src="./docs/compare-studio-pixtv.jpg" alt="PixTV AI Live 2D commercial clone of the Studio chrome" /></td>
<td><img src="./docs/compare-studio-mixel.jpg" alt="Mixel Live2D Studio commercial clone of the Studio chrome" /></td>
</tr>
</table>

[PixTV — AI Live 2D](https://www.pixtv.ai/ai-live-2d) sells this as a hosted product (**Pricing**). Same three-pane Studio: expression chips, viewport chrome, Parameters / Layers / Physics, Head / Eyes / Brows sliders, and **「Double-click a slider to reset it」**. Defaults copied too: smoothing **0.35**, head gain **1.15**, expression gain **1.15**.

[Mixel Live2D Studio](https://mixel.games/tools/live2d) is also commercial (**Mixel Credits / Sign in for AI Credits**). Same director bar this repo shipped as Follow / Demo / Track / Manual: **Auto Show · Cursor · Face Track · Manual**, plus **60 FPS / layer-count** HUD and expression chips. Stamping **Open Core MIT** on a paywalled Studio does not make it original.

This notice is about **UI / UX / copy**, not a court finding that they pasted `src/`. If they **did** run this codebase as a network service, [AGPL-3.0](./LICENSE) still requires corresponding source. Character art is [CC BY-NC-ND 4.0](./docs/ASSETS_LICENSE.md) and is **not** licensed for commercial SaaS.

Write your own studio. Do not ship this one with the labels sanded off.

</details>
