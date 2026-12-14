<div align="center">

<p>
  <a href="../README.md">简体中文</a> ·
  <a href="../README.en.md">English</a> ·
  <strong>日本語</strong> ·
  <a href="./README.ko.md">한국어</a>
</p>

# LangCore Live2D Studio（語核ちゃん）

顔を動かしたり、まばたきしたりすると、47 レイヤーの語核ちゃんがブラウザで動きを再現します。

**[▶ Studio を開く](https://langcore-live2d-studio.togetherconsider.workers.dev/)**　·　**[中国向けミラー · EdgeOne](https://live2d.misakamikoto.tech/)**　·　[キャラを選ぶ](#キャラクター一覧)　·　[クイックスタート](#クイックスタート)　·　[Discord](https://discord.gg/8xuhXXWG8)

**[最新ソース ZIP（語核ちゃんのみ）](https://langcore-live2d-studio.togetherconsider.workers.dev/?download=source)**　·　**[中国向けダウンロード](https://live2d.misakamikoto.tech/?download=source)**　·　[テキスト版 · キャラクター素材は要クレジット・商用利用禁止](https://live2d.misakamikoto.tech/downloads/README.txt)

**コミュニティ版は今後もずっとオープンソースです。** 継続して保守と改良に取り組みます。[不具合の報告、ご提案、コードの貢献](../.github/CONTRIBUTING.md)を歓迎します。

プロの制作現場向けに、別途クローズドソースの商用エンジンを提供する予定です。コミュニティ版は独立して開発を続け、有料のクローズドソース製品に移行することはありません。商用エンジンで実績を積んだ技術のうち、コミュニティに役立つものを段階的に取り入れ、そのソースコードもここで公開します。

> [!IMPORTANT]
> 本プロジェクトの有償制作、業務提携、スポンサー契約などの商業活動は、プロジェクトのメンテナーが独自に行っており、語核科技とは関係ありません。
>
> **「語核ちゃん」のキャラクターデザインの著作権は語核科技に帰属します。** 本プロジェクトとの提携に「語核ちゃん」の商用利用許諾は含まれません。

**[QQ グループに参加 · 1137322972](https://qm.qq.com/q/y1q9qcWsQa)**　·　**[WeChat · Live2D・ホロカードの有償制作 & 業務提携](./wechat-contact.jpg)**

<p align="center">
  <a href="https://mp.weixin.qq.com/s/B-A4C9KAOdot0ZRJD1IBAA"><img src="./wechat-feature.jpg" alt="語核科技公式 WeChat インタビュー" width="48%" /></a>
  <a href="https://qm.qq.com/q/y1q9qcWsQa"><img src="./qq-group.png" alt="QQグループ langcore-live2d-studio交流群 のQRコード、1137322972" width="24.85%" /></a>
  <a href="./wechat-contact.jpg"><img src="./wechat-contact.jpg" alt="Live2D・ホロカードの有償制作や業務提携の相談用 WeChat QR コード" width="25.1%" /></a>
</p>

WeChat でスキャンして「绿蚁」を友達に追加できます。スマホでは原寸画像を保存し、WeChat のスキャンでアルバムから選択してください。

</div>

## スポンサー

<p align="center">
  <a href="https://www.routek.ai/?via=32oxn3vrzrj4gfe5"><img src="./routek-banner-ja.jpg" alt="Routek.ai · 商用グレードのマルチモーダル AI API" width="100%" /></a>
  <a href="https://www.dreamto.ai/?utm_source=langcore-live2d"><img src="./dreamto-ja-1600x200.png" alt="DreamTo · AI による画像・動画生成と新規登録特典" width="100%" /></a>
</p>

## Studio プレビュー（PC・モバイル）

<p align="center">
  <a href="https://langcore-live2d-studio.togetherconsider.workers.dev/?char=langcore&amp;mode=demo"><img src="./studio-desktop.gif" alt="PC 版 Studio · 語核ちゃん · キャラクター選択、表情切り替え、メッシュ表示" width="76%" /></a>
  <a href="https://langcore-live2d-studio.togetherconsider.workers.dev/?char=sori&amp;mode=demo"><img src="./studio-mobile.gif" alt="モバイル版 Studio · ソリ · 表情パネル" width="22%" /></a>
</p>

左上の顔アイコンでキャラを選び、ウィンクを試したら **W** でメッシュを表示。スマホでは下部の「表情」をタップします。

原寸画像 · [PC 版 Studio](./studio-desktop.png)　/　[モバイル版 Studio](./studio-mobile.png)

### 語核ちゃんの頭部リグを刷新 · 2026-12-13

**語核ちゃんの新しい頭部リグを公開しました。** [#253](https://github.com/Misakago/langcore-live2d-studio/pull/253) を投稿してくださった [@BEIzzI-awa](https://github.com/BEIzzI-awa) さんに感謝します。GPT-6.3 Astra の持続モードで、頭部の変形調整から目と口の描き直し、描画結果の確認までを一貫して行いました。

<p align="center">
  <a href="https://raw.githubusercontent.com/Misakago/langcore-live2d-studio/main/docs/yuhe-head-comparison.mp4"><img src="./yuhe-head-comparison.webp" alt="左右に顔を向ける語核ちゃん。左が改善前、右が改善後" width="800" /></a><br />
  <a href="https://raw.githubusercontent.com/Misakago/langcore-live2d-studio/main/docs/yuhe-head-comparison.mp4">▶ 比較動画を見る（20 秒 · 1080p · 音声あり）</a>
</p>

左が改善前、右が改善後です。同じカメラと入力値で、左右に最大 **15°** まで顔を向けています。奥の目が細くなり、鼻先とあごが一緒に動く様子にご注目ください。動画では顔を上下に動かしたときの首の影、まばたきに合わせてしなるまつげ、閉じた口と A・I・U・E・O の計 6 種類の口の形も比較できます。

<details>
<summary>デスクトップペット · カーソル追従</summary>

<p align="center">
  <a href="./desktop-pet-preview.png"><img src="./desktop-pet-preview.png" alt="デスクトップペット · Windows の透明な枠なしウィンドウ。クリック透過と縦横比を維持したサイズ変更に対応" width="71.3%" /></a>
  <a href="./desktop-pet.gif"><img src="./desktop-pet.gif" alt="カーソル追従 · ポインター入力のシミュレーション" width="26.7%" /></a>
</p>

デスクトップペット · Windows の透明な枠なしウィンドウ。クリック透過と縦横比を維持したサイズ変更に対応 · カーソル追従 · ポインター入力のシミュレーション

</details>

## キャラクター一覧

画像をクリックすると Studio でキャラクターを試せます。 [作者と出典](../public/characters/CREDITS.md) · [CC BY-NC-ND 4.0](./ASSETS_LICENSE.md)

<p align="center">
  <a href="https://langcore-live2d-studio.togetherconsider.workers.dev/?char=langcore"><img src="./capsules/langcore.gif" alt="語核ちゃん" width="18.8%" /></a>
  <a href="https://langcore-live2d-studio.togetherconsider.workers.dev/?char=dafeiyu"><img src="./capsules/dafeiyu.gif" alt="ディーシーちゃん" width="18.8%" /></a>
  <a href="https://langcore-live2d-studio.togetherconsider.workers.dev/?char=idunn"><img src="./capsules/idunn.gif" alt="イドゥン" width="18.8%" /></a>
  <a href="https://langcore-live2d-studio.togetherconsider.workers.dev/?char=xiongmaoren"><img src="./capsules/xiongmaoren.gif" alt="パンダマン" width="18.8%" /></a>
  <a href="https://langcore-live2d-studio.togetherconsider.workers.dev/?char=nukoruku"><img src="./capsules/nukoruku.gif" alt="ぬこるく" width="18.8%" /></a>
</p>
<p align="center">
  <a href="https://langcore-live2d-studio.togetherconsider.workers.dev/?char=lunahsin"><img src="./capsules/lunahsin.gif" alt="ルナ2・狐仙" width="18.8%" /></a>
  <a href="https://langcore-live2d-studio.togetherconsider.workers.dev/?char=sori"><img src="./capsules/sori.gif" alt="ソリ" width="18.8%" /></a>
  <a href="https://langcore-live2d-studio.togetherconsider.workers.dev/?char=lana"><img src="./capsules/lana.gif" alt="LanA" width="18.8%" /></a>
  <a href="https://langcore-live2d-studio.togetherconsider.workers.dev/?char=kuroha"><img src="./capsules/kuroha.gif" alt="黒羽" width="18.8%" /></a>
  <a href="https://langcore-live2d-studio.togetherconsider.workers.dev/?char=yukishi"><img src="./capsules/yukishi.gif" alt="雪汐" width="18.8%" /></a>
</p>

<details>
<summary>キャラの応募と利用条件</summary>

**上部カプセルへの投稿：** [カプセル申請フォーム](https://github.com/Misakago/langcore-live2d-studio/issues/new?template=05-capsule-slot.yml)に詳しいプロフィール、設定画、原作者の権利・許諾声明を添えてください。メンテナの承認後に PR を出してください。 原作者を明記すれば、カプセルのキャラクターを非営利の宣伝に使用できます。商業広告を含む商用利用には、事前に原作者の書面による許諾が必要です。 [CC BY-NC-ND 4.0](./ASSETS_LICENSE.md)

</details>

### LangCore キャラクター設定画

<a href="./langcore-design.jpg"><img src="./langcore-design.jpg" alt="表情、三面図、アクセサリーと配色" width="100%" /></a>

## クイックスタート

キャラの切り替えと作者のリンクは左上のアイコンから開けます。**コマンド** または `⌘K` / `Ctrl+K` でツールを分類別に表示します。「すべて」または「編集」でパラメータ名や ID を入力して Enter を押すと、該当のスライダーに移動します。

**範囲フィードバック** でモデルの一部を囲み、コメントを添えてコピーまたはダウンロードできます。**QQ 群** から招待を開いたり、番号 `1137322972` をコピーしたりできます。コメントや画像は自動送信されません。

```bash
npm install
npm run dev
```

外部 CDN 依存ゼロの静的バンドルをビルド：

```bash
npm run build
```

Cloudflare Workers Static Assets へデプロイ：

```bash
npm run deploy
```

GitHub **Release** 公開時も `.github/workflows/deploy.yml` が自動デプロイする。Secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`。

ローカルでディーシーちゃんを表示するには `.env.local` に `VITE_SHOW_DAFEIYU=true` を追加してから Vite を起動します。

## キャラクター制作

Nano Banana 3 で 1 枚の設定画を 47 層に分解。WebGL2 で変形し、MediaPipe が 52 種類の表情信号をローカルで追跡します。

[Agent Skill](../.agents/skills/nb3-live2d-studio/SKILL.md) · [FAQ](./FAQ_REMAKE.md) · [Head turns](./FACE_TURN.en.md) · [WebGL2](../src/engine/webglRenderer.ts) · [Physics3](../src/engine/physics.ts)

### [4 パスのパーツ分割](../scripts/nb3-batch-split/README.md)

1. 正面の全身絵を用意します。位置合わせ済みの透明レイヤーがあれば生成を省略できます。
2. 体 → 顔と髪を並列処理 → 目。最大 21 パーツと背景 1 枚を出力し、空のパーツは省略します。
3. `compare.jpg` で髪の根元、肩、首、まつ毛を確認します。両目の中心を基準に分割し、キャラクターの右目（`_R`）は画面左です。必要に応じて口形、閉じ目、服を追加します。

**[ホロカード](https://langcore-live2d-studio.togetherconsider.workers.dev/?card=1)** · 平面または立体を選び、スタイルを調整して HTML で保存します。

**[SAR カード](../docs/SAR_CARD_PUBLISHING.md)** · 絵柄と効果を選び、使用中のカードを保存します。再生用は MP4、編集・共有用は `.sarcard.json` です。


<details>
<summary>主な特徴</summary>

- **Nano Banana 3 による 47 レイヤー精密パーツ分け**：片目 7 層のぷるぷる瞳構造（白目ステンシルマスク・虹彩・二重ハイライト・星目・上下まつ毛・二重線・笑顔閉じ目）、6 層 AIUEO＋VBridger 口構造、耳なし顔ベース＋逆視差の耳＋高視差の鼻、多層ヘア、発光サイバー猫耳、独立した両腕、プリーツスカート、揺れるリボン。
- **ゼロ SDK の WebGL2 2.5D エンジン**（`src/engine/`）：クローズドな Cubism SDK を使わず、4×4 三次ベジェ曲面変形（FFD）、1D ベジェパス変形、統一された `Body → Neck → Head` 順運動学（首ズレ防止）、そしてアニメ特有の**透け眉・透けまつ毛・前髪ダイナミック影**を実装。
- **Physics3 連結多段振り子物理**（`src/engine/physics.ts`）：前髪、3 段横髪・後髪、アホ毛、猫耳、瞳ハイライトの 2D 揺れ、目尻まつ毛、スカート、リボンを 10 系統の連成振り子で自然に制御。
- **完全ローカル＆プライバシー配慮の顔認識**（`src/engine/faceTracker.ts`）：MediaPipe Face Landmarker（ARKit 52）をローカル同梱＋One-Euro 適応フィルタ＋音声リップシンク＋カメラ映像を隠して点群のみ表示する**プライバシーモード**（デフォルトで有効）搭載。
- **PC / モバイル完全対応＆ 5 言語 UI**：Material Design 3 ＋ Apple HIG のすりガラス UI、**简体中文 / 繁體中文 / English / 日本語 / 한국어** 切替、ライト/ダークテーマ、マルチタッチ操作に対応。
- **再利用可能な Agent Skill 同梱**：制作パイプライン全体を [`.agents/skills/nb3-live2d-studio/SKILL.md`](../.agents/skills/nb3-live2d-studio/SKILL.md) にパッケージ化しています。

</details>

<details>
<summary>再利用可能な Agent Skill（`nb3-live2d-studio`）</summary>

本リポジトリには、実戦検証済みの **Agent Skill**（[`.agents/skills/nb3-live2d-studio/SKILL.md`](../.agents/skills/nb3-live2d-studio/SKILL.md)）を同梱しています。Antigravity・Claude Code・Cursor などの AI エージェントに読み込ませることで、**任意のキャラクター設定画 1 枚**から同じ品質の Web Live2D Studio を再現できます。

- **メイン手順**：[`.agents/skills/nb3-live2d-studio/SKILL.md`](../.agents/skills/nb3-live2d-studio/SKILL.md) — 6 段階の制作パイプラインと品質ゲート。
- **リファレンス資料**：
  - [`nb3-part-decomposition.md`](../.agents/skills/nb3-live2d-studio/references/nb3-part-decomposition.md) — 47 パーツ階層設計・Nano Banana 3 拆層プロンプト・`pngjs` 抽出。
  - [`webgl2-rig-physics-anime.md`](../.agents/skills/nb3-live2d-studio/references/webgl2-rig-physics-anime.md) — ゼロ SDK WebGL2 ベジェ変形・ステンシルマスク・首ズレ／目の歪み防止・透け眉／透けまつ毛。
  - [`studio-ui-tracking-mobile.md`](../.agents/skills/nb3-live2d-studio/references/studio-ui-tracking-mobile.md) — MD3 + Apple HIG UI・ローカル ARKit 52 顔認識・プライバシーモード・モバイル最適化。
  - [`packaging-qa-cloudflare.md`](../.agents/skills/nb3-live2d-studio/references/packaging-qa-cloudflare.md) — 完全オフラインビルド・Playwright WebGL 視覚 QA・Cloudflare Workers デプロイ。

**使い方**：`.agents/skills/nb3-live2d-studio/` を自分のプロジェクトの `.agents/skills/`（または `~/.gemini/config/skills/`）にコピーし、キャラクター設定画を渡して `nb3-live2d-studio` に沿って制作するよう指示してください。

</details>

## GitHub 拡張パッケージ & プラグイン（`?pkg=owner/repo`）

任意の公開 GitHub リポジトリから **フル Live2D キャラクター・カスタムアクセサリー・宣言的プラグイン・サンドボックスウィジェット** を 100% クライアント側で読み込めます：

- **公式 3-in-1 テンプレート**: **[Misakago/langcore-live2d-package-template](https://github.com/Misakago/langcore-live2d-package-template)**
- **オンラインデモ**: https://langcore-live2d-studio.togetherconsider.workers.dev/?pkg=Misakago/langcore-live2d-package-template

> サードパーティ GitHub リポジトリのコンテンツは各作者が管理しており、本プロジェクトは責任を負いません。サンドボックススクリプトはユーザーの明示的な承認後にのみ実行されます。

## Community Workshop

このリポジトリで作られたキャラクター。出典と謝辞は **[创意工坊](https://github.com/Misakago/langcore-live2d-studio/discussions/49)**。

<!-- WORKSHOP_GRID_START -->
<p align="center">
  <a href="https://x.com/YoloEster114/status/2130903344223048012"><img src="./workshop/yoloester114.jpg" alt="唐奶蛙 · @YoloEster114" width="26.66%" /></a>
  <a href="https://x.com/zhu12588768/status/2130926710745079858"><img src="./workshop/zhu12588768.jpg" alt="一枚絵リグ · @zhu12588768" width="15.75%" /></a>
  <a href="https://x.com/bei351009016/status/2130868098966380893"><img src="./workshop/bei351009016.jpg" alt="ローカル Qwen · @bei351009016" width="25.80%" /></a>
  <a href="https://www.bilibili.com/video/BV1GNCzzsEnb/"><img src="./workshop/bv1gnczzsenb.jpg" alt="制作過程 · 叫她小仙女以冬" width="25.80%" /></a>
</p>
<p align="center">
  <a href="https://www.bilibili.com/video/BV19UCEzeEcp/"><img src="./workshop/bv19ucezeecp.jpg" alt="大肥魚 · 银河系第三旋臂交通委" width="23.00%" /></a>
  <a href="https://www.bilibili.com/video/BV1JECHzQEjp/"><img src="./workshop/bv1jechzqejp.jpg" alt="ふたご座 · Viderkiher1124" width="23.00%" /></a>
  <a href="https://github.com/Molinzzj/langcore-live2d-studio"><img src="./workshop/molinzzj-sunconure.jpg" alt="サンコニュア 2K · @Molinzzj" width="24.99%" /></a>
  <a href="https://www.bilibili.com/video/BV193CpzLEaZ/"><img src="./workshop/bv193cpzleaz.jpg" alt="詩音 Sion · 刀鸽" width="23.00%" /></a>
</p>
<p align="center">
  <a href="https://www.bilibili.com/video/BV1z7CHzpEe9/"><img src="./workshop/bv1z7chzpee9.jpg" alt="星月魔女 · 梦凛Estrella" width="28.85%" /></a>
  <a href="https://www.bilibili.com/video/BV1HMCJzDEyG/"><img src="./workshop/bv1hmcjzdeyg.jpg" alt="大肥魚 WebGL2 · 奶茶味的香草" width="28.85%" /></a>
  <a href="https://x.com/rascal8023/status/2131203467033403740"><img src="./workshop/rascal8023.jpg" alt="清原星羅 360° · @rascal8023" width="28.85%" /></a>
  <a href="https://x.com/yukidaruma05329/status/2131211812389757137"><img src="./workshop/yukidaruma05329.jpg" alt="龍角シスター · @yukidaruma05329" width="7.46%" /></a>
</p>
<p align="center">
  <a href="https://www.bilibili.com/video/BV1JJCWzfEQj/"><img src="./workshop/bv1jjcwzfeqj.jpg" alt="手描き仕上げ OC · 一只星立" width="25.21%" /></a>
  <a href="https://github.com/cyxc1124/xiaocaomiao-live2d"><img src="./workshop/xiaocaomiao.png" alt="小草喵 · @cyxc1124" width="22.69%" /></a>
  <a href="https://x.com/ChifungHui/status/2131584288466587936"><img src="./workshop/chifunghui.png" alt="Zankou · @ChifungHui" width="20.90%" /></a>
  <a href="https://www.bilibili.com/video/BV1FDyczPEhb/"><img src="./workshop/bv1fdyczpehb.jpg" alt="吸血鬼セリア・87レイヤー · YOUTH_TH" width="25.21%" /></a>
</p>
<p align="center">
  <a href="https://www.bilibili.com/video/BV1ZdyczfET5/"><img src="./workshop/bv1zdyczfet5.jpg" alt="斬魔大聖デモンベイン・アル・アジフ · Kamishiroアリス" width="20.56%" /></a>
  <a href="https://www.bilibili.com/video/BV1n8ywziEYN/"><img src="./workshop/bv1n8ywzieyn.jpg" alt="Live2D・3形態切り替え · 冥花Lotus" width="20.56%" /></a>
  <a href="https://www.bilibili.com/video/BV1NZCxzrEx7/"><img src="./workshop/bv1nzcxzrex7.jpg" alt="ミキハキミ・Gemini ウェブ版 · 狸猫戴礼帽" width="20.56%" /></a>
  <a href="https://github.com/liuzi226308-ai/langcore-live2d-workshop-pack"><img src="./workshop/liuzi226308-ai.jpg" alt="4キャラクターパック · @liuzi226308-ai" width="32.32%" /></a>
</p>
<p align="center">
  <a href="https://github.com/zhuiyingzi/saki-Live2d"><img src="./workshop/layer-study-48.svg" alt="綾瀬沙季・48レイヤーの制作記録 · @zhuiyingzi" width="27.15%" /></a>
  <a href="https://t.bilibili.com/1280860815074787381"><img src="./workshop/marisa1130-elysia.jpg" alt="エリシア · 42レイヤー · marisa1130" width="24.43%" /></a>
  <a href="https://x.com/SUTIESSSS/status/2131750677089300694"><img src="./workshop/sutiessss-whale.jpg" alt="子クジラ · 50パーツ · @SUTIESSSS" width="15.27%" /></a>
  <a href="https://www.bilibili.com/video/BV1RWyAz8ERs/"><img src="./workshop/saki-beach.jpg" alt="綾瀬沙季・真夏のビーチ実演 · 小坠的小龙娘" width="27.15%" /></a>
</p>
<p align="center">
  <a href="https://github.com/Kana2581/kisaki-uniform-live2d"><img src="./workshop/kana2581-kisaki.jpg" alt="キサキ・制服（33レイヤー） · @Kana2581" width="22.56%" /></a>
  <a href="https://github.com/zhangsan-feng/shuangxian-live2d"><img src="./workshop/shuangxian.jpg" alt="霜弦・銀髪の女剣士（59レイヤー） · 流年 (@zhangsan-feng)" width="21.31%" /></a>
  <a href="https://www.bilibili.com/video/BV1mPCyz8EZ3/"><img src="./workshop/solar1ss.svg" alt="四時小路・Live2D テスト · Solar1SS" width="25.07%" /></a>
  <a href="https://www.bilibili.com/video/BV1eaCyz3ECe/"><img src="./workshop/idunn-video.svg" alt="伊登・初登場 · 奶块余途" width="25.07%" /></a>
</p>
<p align="center">
  <a href="https://x.com/qingshiyan/status/2132141546275561938"><img src="./workshop/qingshiyan.svg" alt="仙知の Live2D モデル実演 · 仙知 (@qingshiyan)" width="23.50%" /></a>
  <a href="https://x.com/Ruben_Victorey/status/2132115459122319647"><img src="./workshop/ruben-geek.svg" alt="ギーク・71 パーツと手描き修正 · ゆずඊ (@Ruben_Victorey)" width="23.50%" /></a>
  <a href="https://x.com/sis_feliscatus/status/2132070920554729762"><img src="./workshop/neneko-studio.svg" alt="家猫ねねこ・モデル更新 · 家猫ねねこ (@sis_feliscatus)" width="23.50%" /></a>
  <a href="https://x.com/parumezan6/status/2131893469820150244"><img src="./workshop/parumezan-iphone.svg" alt="43 パーツ・iPhone 顔トラッキング · パルメザン (@parumezan6)" width="23.50%" /></a>
</p>

<details>
<summary>作品と作者 (32)</summary>

<ol>
  <li><a href="https://x.com/YoloEster114/status/2130903344223048012">唐奶蛙</a> · @YoloEster114</li>
  <li><a href="https://x.com/zhu12588768/status/2130926710745079858">一枚絵リグ</a> · @zhu12588768</li>
  <li><a href="https://x.com/bei351009016/status/2130868098966380893">ローカル Qwen</a> · @bei351009016</li>
  <li><a href="https://www.bilibili.com/video/BV1GNCzzsEnb/">制作過程</a> · 叫她小仙女以冬</li>
  <li><a href="https://www.bilibili.com/video/BV19UCEzeEcp/">大肥魚</a> · 银河系第三旋臂交通委</li>
  <li><a href="https://www.bilibili.com/video/BV1JECHzQEjp/">ふたご座</a> · Viderkiher1124</li>
  <li><a href="https://github.com/Molinzzj/langcore-live2d-studio">サンコニュア 2K</a> · @Molinzzj</li>
  <li><a href="https://www.bilibili.com/video/BV193CpzLEaZ/">詩音 Sion</a> · 刀鸽</li>
  <li><a href="https://www.bilibili.com/video/BV1z7CHzpEe9/">星月魔女</a> · 梦凛Estrella</li>
  <li><a href="https://www.bilibili.com/video/BV1HMCJzDEyG/">大肥魚 WebGL2</a> · 奶茶味的香草</li>
  <li><a href="https://x.com/rascal8023/status/2131203467033403740">清原星羅 360°</a> · @rascal8023</li>
  <li><a href="https://x.com/yukidaruma05329/status/2131211812389757137">龍角シスター</a> · @yukidaruma05329</li>
  <li><a href="https://www.bilibili.com/video/BV1JJCWzfEQj/">手描き仕上げ OC</a> · 一只星立</li>
  <li><a href="https://github.com/cyxc1124/xiaocaomiao-live2d">小草喵</a> · @cyxc1124</li>
  <li><a href="https://x.com/ChifungHui/status/2131584288466587936">Zankou</a> · @ChifungHui</li>
  <li><a href="https://www.bilibili.com/video/BV1FDyczPEhb/">吸血鬼セリア・87レイヤー</a> · YOUTH_TH</li>
  <li><a href="https://www.bilibili.com/video/BV1ZdyczfET5/">斬魔大聖デモンベイン・アル・アジフ</a> · Kamishiroアリス</li>
  <li><a href="https://www.bilibili.com/video/BV1n8ywziEYN/">Live2D・3形態切り替え</a> · 冥花Lotus</li>
  <li><a href="https://www.bilibili.com/video/BV1NZCxzrEx7/">ミキハキミ・Gemini ウェブ版</a> · 狸猫戴礼帽</li>
  <li><a href="https://github.com/liuzi226308-ai/langcore-live2d-workshop-pack">4キャラクターパック</a> · @liuzi226308-ai</li>
  <li><a href="https://github.com/zhuiyingzi/saki-Live2d">綾瀬沙季・48レイヤーの制作記録</a> · @zhuiyingzi</li>
  <li><a href="https://t.bilibili.com/1280860815074787381">エリシア · 42レイヤー</a> · marisa1130</li>
  <li><a href="https://x.com/SUTIESSSS/status/2131750677089300694">子クジラ · 50パーツ</a> · @SUTIESSSS</li>
  <li><a href="https://www.bilibili.com/video/BV1RWyAz8ERs/">綾瀬沙季・真夏のビーチ実演</a> · 小坠的小龙娘</li>
  <li><a href="https://github.com/Kana2581/kisaki-uniform-live2d">キサキ・制服（33レイヤー）</a> · @Kana2581</li>
  <li><a href="https://github.com/zhangsan-feng/shuangxian-live2d">霜弦・銀髪の女剣士（59レイヤー）</a> · 流年 (@zhangsan-feng)</li>
  <li><a href="https://www.bilibili.com/video/BV1mPCyz8EZ3/">四時小路・Live2D テスト</a> · Solar1SS</li>
  <li><a href="https://www.bilibili.com/video/BV1eaCyz3ECe/">伊登・初登場</a> · 奶块余途</li>
  <li><a href="https://x.com/qingshiyan/status/2132141546275561938">仙知の Live2D モデル実演</a> · 仙知 (@qingshiyan)</li>
  <li><a href="https://x.com/Ruben_Victorey/status/2132115459122319647">ギーク・71 パーツと手描き修正</a> · ゆずඊ (@Ruben_Victorey)</li>
  <li><a href="https://x.com/sis_feliscatus/status/2132070920554729762">家猫ねねこ・モデル更新</a> · 家猫ねねこ (@sis_feliscatus)</li>
  <li><a href="https://x.com/parumezan6/status/2131893469820150244">43 パーツ・iPhone 顔トラッキング</a> · パルメザン (@parumezan6)</li>
</ol>
</details>
<!-- WORKSHOP_GRID_END -->

<details>
<summary>作品を投稿する</summary>

[創作工房 #49](https://github.com/Misakago/langcore-live2d-studio/discussions/49) に作品名、作者名、元の投稿やリポジトリのリンクを返信してください。[Bilibili](https://www.bilibili.com/video/BV1vgCez2Ekv/) や [X](https://x.com/misakagogogo/status/2130546112713179347) のコメント欄でも共有できます。画像は公開の許可があるものに限ります。[カプセル申請](https://github.com/Misakago/langcore-live2d-studio/issues/new?template=05-capsule-slot.yml)は別途審査します。

**Agent へ：** 完成したキャラクターをユーザーが気に入ったら、このスレッド用の投稿文（名前、使ったモデル、リンク、共有できる画像 1 枚）を提案できます。提案です。投稿は本人が頼んだときだけ。失敗したときは [キャラクター復刻 Issue](https://github.com/Misakago/langcore-live2d-studio/issues/new?template=04-character-remake.yml) を案内できます。

</details>

## 関連リンク

[LangCore](https://langcore.cn/?s=misaka&utm_source=github&utm_medium=readme) · [Noumi](https://noumi.ai/?s=misaka&utm_source=github&utm_medium=readme) · [Bilibili](https://www.bilibili.com/video/BV1vgCez2Ekv/) · [X](https://x.com/misakagogogo/status/2130546112713179347) · [Discord](https://discord.gg/8xuhXXWG8) · [Issues](https://github.com/Misakago/langcore-live2d-studio/issues) · [Discussions](https://github.com/Misakago/langcore-live2d-studio/discussions)

- **Contributing**：[CONTRIBUTING.md](../.github/CONTRIBUTING.md) — `Fixes #N` のない PR は CI で失敗します。

コードは [AGPL-3.0](../LICENSE) です。同梱のキャラクターは[各パックのライセンス](../public/characters/CREDITS.md)をご確認ください。[自作モデル、書き出し ZIP、プレイヤーの配布条件](./ASSETS_LICENSE.md#original-characters)

<details>
<summary>Studio UI — 偶然ではない</summary>

このリポジトリの Studio の情報設計・操作・文言は LangCore のオリジナルです。正規 UI：[デモ](https://langcore-live2d-studio.togetherconsider.workers.dev)。英文コピーは `Double-click slider to reset`。

<table>
<tr>
<th colspan="2">本プロジェクト</th>
</tr>
<tr>
<td colspan="2" align="center"><img width="60%" src="./studio-desktop.png" alt="LangCore Live2D Studio 原版 UI" /></td>
</tr>
<tr>
<th>PixTV（商用）</th>
<th>Mixel（商用）</th>
</tr>
<tr>
<td><img src="./compare-studio-pixtv.jpg" alt="PixTV 商用ページ" /></td>
<td><img src="./compare-studio-mixel.jpg" alt="Mixel 商用ページ" /></td>
</tr>
</table>

[PixTV — AI Live 2D](https://www.pixtv.ai/ai-live-2d) は **Pricing** 付き商用。三欄レイアウト、表情チップ、Parameters / Layers / Physics、**「Double-click a slider to reset it」**、smoothing **0.35** / gain **1.15**。

[Mixel Live2D Studio](https://mixel.games/tools/live2d) も商用（**Mixel Credits / AI Credits**）。Follow / Demo / Track / Manual を **Auto Show · Cursor · Face Track · Manual** にし、**60 FPS / レイヤー数** を載せている。MIT バッジを貼っても別 Studio ではない。

これは UI / UX / コピーの話である。このコードをネットワーク提供するなら [AGPL-3.0](../LICENSE)。キャラクター絵は [CC BY-NC-ND 4.0](./ASSETS_LICENSE.md) で商用 SaaS 不可。この Studio をラベルだけ変えて出すな。

</details>
