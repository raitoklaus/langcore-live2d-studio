# Screen-Aware AI Live (Local Vision)

Axia's **AI Live** mode can watch what you are doing on screen and react in character — a glance toward an active window, a startled blink when the screen changes, or a short spoken comment. Everything stays on your machine: frames are sampled in the browser and only ever leave it through a **loopback-only** proxy to your own Ollama instance.

This feature is opt-in, off by default, and layered so that turning off the model never turns off the character.

## Three layers, so it stays cheap

| Layer | Cost | What runs |
| --- | --- | --- |
| 0 — Heuristics | ~0 (4 Hz, 48×27 luma) | Motion, brightness, 4×3 attention grid, 64-bit dHash, idle clock. Always on while sharing. |
| 1 — Local look | One 512 px JPEG → `qwen3.5:0.8b` every 20–90 s | Only when something interesting happened: scene change, motion spike, long idle, or a heartbeat. Hard caps: 3 looks/min, 1200/day, one in flight. |
| 2 — Persona | Reuses the speech engine | The model returns `{activity, attention, arousal, mood, line}`; `line` carries an `[emotion]` tag and is spoken with the character's normal TTS, expressions, and mouth sync. |

Layer 0 alone already animates gaze/attention and blink cadence. Layer 1 adds understanding and speech. If Ollama is missing or offline, Layer 0 keeps working and the UI says so.

## Requirements

- **Ollama** running locally (`http://127.0.0.1:11434`).
- The vision model pulled once:

  ```bash
  ollama pull qwen3.5:0.8b
  ```

  `qwen3.5:0.8b` is ~1.2 GB, natively multimodal, and fast enough for a CPU-only laptop. Larger `qwen3.5:2b` / `qwen3.5:4b` variants also work if you have the headroom; the client only needs an Ollama tag that accepts `images`.
- A Chromium-based browser that supports screen sharing (`getDisplayMedia`).

## Enabling it

1. Switch tracking mode to **AI Live**.
2. In the tracking dock (desktop) or the tracking sheet (mobile), open **Screen awareness** and toggle it on.
3. Pick the window/screen in the browser's share picker.
4. Use **Look now** for an immediate observation; the regular cadence then takes over.

Enablement and settings persist in `localStorage`:

- `live2d-studio-screen-vision-enabled`
- `live2d-studio-screen-vision-settings` (`{ model, minIntervalMs, resolution }`)

The browser never lets a page resume a share silently after a reload, so on the next session the status shows **Paused** until you approve sharing again.

## Privacy

- Frames are downscaled to a 48×27 metrics buffer every tick; a JPEG is produced **only** for an actual look (at most a few per minute).
- The JPEG goes to `POST /api/ollama/generate` on your own Studio origin. `server/ollamaProxyPlugin.ts` forwards it to `127.0.0.1:11434` and refuses anything that is not a loopback request with a local Host/Origin header.
- No cloud endpoint, no API key, no telemetry. The prompt explicitly tells the model not to invent readable private data, but treat screenshots as sensitive anyway: disable the feature before sharing sensitive windows.
- Sharing stops automatically when AI Live is left, the tab is hidden (sampling pauses), or you end the share from the browser UI.
- On static hosting (Cloudflare pages, etc.) the proxy route does not exist; looks fail closed and the character falls back to motion-only reactions.

## Tuning

| Knob | Where | Default | Notes |
| --- | --- | --- | --- |
| Look interval | UI slider | 20 s | 20–90 s; adaptive backoff adds 5 s per slow look (>8 s) and 10 s per failure, capped at 90 s. |
| Model | `ScreenVisionSettings.model` | `qwen3.5:0.8b` | Any Ollama vision tag. |
| Resolution | settings | 512 px | 768 px reads UI text better at ~2× vision tokens. |
| Threads | `ScreenVisionClient` | 6 | Leaves headroom for WebGL + tracking on 14-core CPUs. |
| Context / predict | client | 2048 / 72 tokens | One short JSON object per look. |
| Request timeout | client | 20 s | The first look after a cold model load can take 10–15 s on CPU; the request aborts and retries later if it exceeds this. |

Three consecutive failed looks disable the layer and set the status to **Error**; press **Look now** (or toggle the feature) to retry.

## Architecture

```
getDisplayMedia ──> ScreenActivitySampler (48×27 luma, 4 Hz)
                        │  metrics
                        ▼
                 screenDirector (pure gating: EMA, dHash, idle, rate/quota)
                        │  look decision
                        ▼
              ScreenActivitySampler.captureJpegBase64(512, 0.62)
                        ▼
              ScreenVisionClient ──> /api/ollama/generate ──> Ollama (qwen3.5:0.8b)
                        │  ScreenRead {activity, attention, arousal, mood, line}
                        ▼
      NeuroLiveEngine.update({ screen: { attentionX, attentionY, arousal, moodHint, spike } })
                        │  params + blink + impulse + suggestedExpressionTag
                        ▼
         renderer + speechEngine.speak(line) + expression resolver
```

Pure modules (`screenActivity.ts`, `screenDirector.ts`, `screenVision.ts`) contain no DOM/network in their tested paths, so the math and gating are unit-tested:

```bash
node --test tests/screenActivity.test.mjs tests/screenDirector.test.mjs tests/screenVision.test.mjs tests/neuroLiveEngine.test.mjs
```

## Desktop Pet

The pet runs the same `NeuroLiveEngine` when its synced tracking mode is `ai-live`, with lighting-fast local params, blink and Physics3 impulses. Mood/liveliness are forwarded from the Studio via `PetSyncState.neuroConfig`; speech lines and expression changes originate in the Studio, which the pet already mirrors. Screen capture itself lives in the Studio window — the pet window never asks for its own share.

## Rollback

The whole feature is isolated on the `feat/screen-vision` branch:

```bash
git checkout feat/character-axia-aoi
# optional cleanup:
git branch -D feat/screen-vision
```

No upstream (`origin`) branch is touched. To disable without switching branches, turn the toggle off (persisted) or clear the two `localStorage` keys above.

## Troubleshooting

- **"Model missing"** — run `ollama pull qwen3.5:0.8b` and press **Look now**.
- **"Ollama offline"** — make sure the Ollama service is running and listening on `127.0.0.1:11434`; the Studio proxies to it, no CORS setup needed.
- **Looks feel slow** — the adaptive interval backs off automatically. Lower the resolution to 512, keep the model at 0.8b, or raise the interval.
- **No spoken lines** — AI Live still reacts with motion; check that TTS is configured and that the model returned parseable JSON (status returns to "Watching the screen" after each successful look).
- **Feature invisible** — it only appears in AI Live mode and hides the webcam source switcher, since screen sharing replaces the camera.
