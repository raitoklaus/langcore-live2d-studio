/**
 * 语音朗读引擎（可插拔 Provider）
 *
 * - `browser`：浏览器内置 Web Speech API，零配置、免密钥，但拿不到音频流，
 *   口型由 `viseme.ts` 的文本时间轴驱动，并用 `boundary` 事件重新对齐。
 * - `cloud`：OpenAI 兼容的 `/audio/speech` 接口，拿到真实音频后按实际时长
 *   缩放时间轴，并叠加 AnalyserNode 音量包络，口型最准。
 *
 * 渲染循环每帧调用 `sampleMouth()` 取当前口型，与面捕/音频口型互不干扰。
 */

import {
  analyzeAudioBuffer,
  alignTimelineToAudio,
  extractLiveFormantCues,
  sampleAudioFrame,
  type AudioLipAnalysis,
} from './audioLipSync.ts';
import {
  buildVisemeTimeline,
  findSegmentByChar,
  parseSpeechEmotionTags,
  scaleTimeline,
  type ParsedSpeechEmotionTags,
  type SpeechEmotionTag,
  type VisemeTimeline,
} from './viseme.ts';
import {
  OVERHAULED_VISEME_SHAPES,
  VowelCoarticulator,
  sampleCoarticulatedViseme,
  type VowelMouthShape,
} from './vowelCoarticulation.ts';

export { parseSpeechEmotionTags, type ParsedSpeechEmotionTags, type SpeechEmotionTag };

import { speechEndpoint, speechEndpointChanged } from './speechEndpoint.ts';

export type SpeechEngineId = 'browser' | 'cloud';
export type SpeechStatus = 'idle' | 'preparing' | 'speaking' | 'error';
export type SpeechErrorCode = 'unsupported' | 'config' | 'network' | 'auth' | 'timeout' | 'unknown';

export interface SpeechSettings {
  engine: SpeechEngineId;
  /** 语速，1 为正常 */
  rate: number;
  /** 音高，仅浏览器引擎有效 */
  pitch: number;
  /** 口型变化速度倍率（0.3–1.5，越小越柔和舒缓，默认 0.65） */
  lipSpeed: number;
  /** 浏览器音色 voiceURI，空串表示自动匹配 */
  voiceURI: string;
  cloudBaseUrl: string;
  cloudApiKey: string;
  cloudModel: string;
  cloudVoice: string;
}

export interface MouthShape {
  open: number;
  form: number;
  funnel: number;
  pucker: number;
  mouthX?: number;
  /** 当前语音能量 [0..1]，可用于驱动轻微说话点头与眉部律动 */
  energy?: number;
  /** 当前音高/重音重拍提示 [0..1]，可用于驱动眉部抬升与节奏点头 */
  pitchAccent?: number;
}

export interface SpeechVoiceOption {
  voiceURI: string;
  label: string;
  lang: string;
  /** 系统本地音色为 true；Chrome 的 Google 网络音色为 false（不触发 boundary 事件） */
  local: boolean;
}

export interface SpeechErrorInfo {
  code: SpeechErrorCode;
  message: string;
}

export interface SpeechUiState {
  status: SpeechStatus;
  error: SpeechErrorInfo | null;
  settings: SpeechSettings;
  voices: SpeechVoiceOption[];
  browserAvailable: boolean;
}

export interface SpeechEngineOptions {
  /** 云端 TTS 请求（含读取响应体）超时毫秒数，默认 30000 */
  cloudTimeoutMs?: number;
  /** AudioContext.resume() 最长等待毫秒数，默认 1500 */
  audioResumeTimeoutMs?: number;
  /** 可选自定义 fetch（便于单测注入） */
  fetchImpl?: typeof fetch;
  /** 可选自定义 AudioContext 构造器（便于单测注入） */
  audioContextCtor?: typeof AudioContext;
}

const STORAGE_KEY = 'live2d-studio-speech';

const DEFAULT_SETTINGS: SpeechSettings = {
  engine: 'browser',
  rate: 1,
  pitch: 1,
  lipSpeed: 0.75,
  voiceURI: '',
  cloudBaseUrl: 'https://api.openai.com/v1',
  cloudApiKey: '',
  cloudModel: 'tts-1',
  cloudVoice: 'alloy',
};

const START_TIMEOUT_MS = 6000;
const RELEASE_MS = 180;
/** 合成器状态轮询间隔：用于兜底不触发 onstart / onend 的网络音色 */
const POLL_MS = 60;
/** 已开始朗读后，合成器静默多久视为该分块结束 */
const QUIET_END_MS = 700;
const MAX_START_RETRIES = 3;
/** 云端 TTS 网络请求与响应体读取超时上限 */
export const CLOUD_REQUEST_TIMEOUT_MS = 30_000;
/** Safari/iOS 脱离手势时 AudioContext.resume() 保护性等待上限 */
export const AUDIO_RESUME_TIMEOUT_MS = 1_500;

function safeResumeAudioContext(ctx: AudioContext): Promise<void> {
  if (typeof ctx.resume !== 'function') return Promise.resolve();
  try {
    return Promise.resolve(ctx.resume()).catch(() => undefined);
  } catch {
    return Promise.resolve();
  }
}

function waitWithTimeoutOrAbort(
  promise: Promise<unknown>,
  timeoutMs: number,
  signal: AbortSignal
): Promise<void> {
  if (signal.aborted) return Promise.resolve();
  return new Promise<void>((resolve) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const done = () => {
      if (settled) return;
      settled = true;
      if (timer !== null) {
        globalThis.clearTimeout(timer);
        timer = null;
      }
      signal.removeEventListener('abort', done);
      resolve();
    };
    signal.addEventListener('abort', done, { once: true });
    timer = globalThis.setTimeout(done, Math.max(0, timeoutMs));
    promise.then(done, done);
  });
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

class SpeechError extends Error {
  public readonly code: SpeechErrorCode;

  constructor(code: SpeechErrorCode, message: string) {
    super(message);
    this.name = 'SpeechError';
    this.code = code;
  }
}

function toSpeechError(err: unknown): SpeechErrorInfo {
  if (err instanceof SpeechError) return { code: err.code, message: err.message };
  if (err instanceof Error) return { code: 'unknown', message: err.message };
  return { code: 'unknown', message: String(err) };
}

function loadSettings(): SpeechSettings {
  const base = { ...DEFAULT_SETTINGS };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<SpeechSettings>;
    return { ...base, ...parsed };
  } catch {
    return base;
  }
}

function detectLang(text: string): string {
  if (/[\u3040-\u30ff]/.test(text)) return 'ja-JP';
  if (/[\uac00-\ud7af]/.test(text)) return 'ko-KR';
  if (/[\u3400-\u9fff\uf900-\ufaff]/.test(text)) return 'zh-CN';
  return 'en-US';
}

interface TextChunkPiece {
  text: string;
  startChar: number;
  endChar: number;
}

/** 按句切分，规避 Chrome 长句朗读被截断的问题，同时保留字符偏移以对齐情感标签 */
function splitChunks(text: string, maxLen = 110): TextChunkPiece[] {
  const out: TextChunkPiece[] = [];
  let buf = '';
  let bufStart = 0;
  let utf16 = 0;
  for (const ch of Array.from(text)) {
    if (!buf) bufStart = utf16;
    buf += ch;
    utf16 += ch.length;
    if ('。！？!?;；\n'.includes(ch) || buf.length >= maxLen) {
      out.push({ text: buf, startChar: bufStart, endChar: utf16 });
      buf = '';
    }
  }
  if (buf) out.push({ text: buf, startChar: bufStart, endChar: utf16 });
  return out.filter((s) => s.text.trim().length > 0);
}

interface ScheduledEmotionTag {
  emotion: string;
  triggerMs: number;
  fired: boolean;
}

interface SpeechChunk {
  text: string;
  timeline: VisemeTimeline;
  emotionTags: Array<{ emotion: string; triggerMs: number }>;
}

function mapTagsToTimeline(
  timeline: VisemeTimeline,
  tags: readonly SpeechEmotionTag[],
  charOffset = 0
): Array<{ emotion: string; triggerMs: number }> {
  return tags.map((tag) => {
    const localChar = Math.max(0, tag.charIndex - charOffset);
    if (localChar <= 0) {
      return { emotion: tag.emotion, triggerMs: 0 };
    }
    const seg = findSegmentByChar(timeline, localChar);
    const triggerMs = seg ? seg.startMs : timeline.totalMs;
    return { emotion: tag.emotion, triggerMs: Math.max(0, triggerMs) };
  });
}

export class SpeechEngine {
  // Keep unsent text across panel switches and viewport changes, in memory only.
  draft = '';
  private settings: SpeechSettings;
  private status: SpeechStatus = 'idle';
  private error: SpeechErrorInfo | null = null;
  private voices: SpeechVoiceOption[] = [];
  private readonly browserAvailable: boolean;
  private readonly listeners = new Set<() => void>();
  private snapshot: SpeechUiState;

  /** 每次 speak/stop 递增，用于丢弃过期的异步回调 */
  private token = 0;

  private timeline: VisemeTimeline | null = null;
  private chunks: SpeechChunk[] = [];
  private chunkIndex = 0;
  private startedAt = 0;
  private shiftMs = 0;
  private endAt = 0;
  private speaking = false;
  private startTimer = 0;
  private startRetries = 0;
  private pollTimer = 0;
  private chunkDone = false;
  /** 分块已提交给合成器、但还没出声（网络音色启动有延迟） */
  private awaitingStart = false;
  /** 当前分块是否收到过 boundary 事件（网络音色通常没有） */
  private chunkHadBoundary = false;
  /** 该音色是否支持 boundary；不支持时用实测语速修正估算时间轴 */
  private voiceHasBoundary = false;
  private paceScale = 1;
  private readonly coarticulator = new VowelCoarticulator();
  private speechEnergy = 0;
  private pitchAccent = 0;
  private prevTargetEnergy = 0;
  private pendingEmotions: string[] = [];
  private scheduledEmotions: ScheduledEmotionTag[] = [];

  private ctx: AudioContext | null = null;
  private source: AudioBufferSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private freqDb: Float32Array<ArrayBuffer> | null = null;
  private audioAnalysis: AudioLipAnalysis | null = null;
  private audioStartCtxTime = 0;
  private cloudAbortController: AbortController | null = null;
  private cloudTimeoutTimer: ReturnType<typeof setTimeout> | null = null;

  private readonly cloudTimeoutMs: number;
  private readonly audioResumeTimeoutMs: number;
  private readonly fetchImpl?: typeof fetch;
  private readonly audioContextCtor?: typeof AudioContext;

  constructor(options: SpeechEngineOptions = {}) {
    this.cloudTimeoutMs = options.cloudTimeoutMs ?? CLOUD_REQUEST_TIMEOUT_MS;
    this.audioResumeTimeoutMs = options.audioResumeTimeoutMs ?? AUDIO_RESUME_TIMEOUT_MS;
    this.fetchImpl = options.fetchImpl;
    this.audioContextCtor = options.audioContextCtor;
    this.settings = loadSettings();
    this.browserAvailable =
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      typeof window.SpeechSynthesisUtterance !== 'undefined';

    if (this.browserAvailable) {
      this.refreshVoices();
      const synth = window.speechSynthesis as SpeechSynthesis & {
        addEventListener?: (type: string, listener: () => void) => void;
      };
      synth.addEventListener?.('voiceschanged', this.refreshVoices);
    }

    this.snapshot = this.buildSnapshot();
  }

  public readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  public readonly getSnapshot = (): SpeechUiState => this.snapshot;

  public isSpeaking(): boolean {
    return this.speaking;
  }

  /**
   * Returns and clears any `[emotion]` cues triggered since the last poll.
   */
  public consumeTriggeredEmotions(): string[] {
    if (this.pendingEmotions.length === 0) return [];
    const drained = this.pendingEmotions.slice();
    this.pendingEmotions.length = 0;
    return drained;
  }

  public getSpeechEnergy(): number {
    return this.speechEnergy;
  }

  public getPitchAccent(): number {
    return this.pitchAccent;
  }

  private fireScheduledEmotions(playbackMs: number): void {
    if (this.scheduledEmotions.length === 0) return;
    for (const entry of this.scheduledEmotions) {
      if (!entry.fired && playbackMs >= entry.triggerMs) {
        entry.fired = true;
        this.pendingEmotions.push(entry.emotion);
      }
    }
  }

  public updateSettings(patch: Partial<SpeechSettings>): void {
    const endpointChanged = patch.cloudBaseUrl !== undefined &&
      speechEndpointChanged(this.settings.cloudBaseUrl, patch.cloudBaseUrl);
    this.settings = { ...this.settings, ...patch };
    // A preset or a custom URL must never inherit another endpoint's credential.
    if (endpointChanged && patch.cloudApiKey === undefined) this.settings.cloudApiKey = '';
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      // 隐私模式下 localStorage 不可用，忽略
    }
    if (this.status === 'error' || ((patch.engine || endpointChanged) && this.status !== 'idle')) {
      this.stop();
      return;
    }
    this.emit();
  }

  public async speak(text: string): Promise<void> {
    const trimmed = text.trim();
    if (!trimmed) return;

    this.stop();
    const parsed = parseSpeechEmotionTags(trimmed);
    const cleanText = parsed.cleanText.trim();
    if (!cleanText) {
      for (const tag of parsed.tags) {
        this.pendingEmotions.push(tag.emotion);
      }
      return;
    }

    const token = ++this.token;
    this.paceScale = 1;
    this.voiceHasBoundary = false;
    this.chunkHadBoundary = false;
    this.setStatus('preparing', null);

    try {
      if (this.settings.engine === 'cloud') {
        await this.speakCloud(cleanText, parsed.tags, token);
      } else {
        await this.speakBrowser(cleanText, parsed.tags, token);
      }
    } catch (err) {
      if (token !== this.token) return;
      this.teardownPlayback();
      this.endAt = performance.now();
      this.setStatus('error', toSpeechError(err));
    }
  }

  public stop(): void {
    this.token += 1;
    this.teardownPlayback();
    this.endAt = performance.now();
    this.chunks = [];
    this.chunkIndex = 0;
    this.pendingEmotions.length = 0;
    if (this.status !== 'idle') {
      this.setStatus('idle', null);
    }
  }

  /**
   * 每帧调用。正在朗读（或收尾的 180ms 内）时返回 true，并把平滑后的口型写入 `out`。
   */
  public sampleMouth(out: MouthShape, dtSec: number): boolean {
    const now = performance.now();
    if (!this.speaking) {
      // 排队等出声时不能清时间轴：网络音色启动慢，清掉后口型就再也不动了
      if (!this.awaitingStart && (!this.timeline || now > this.endAt + RELEASE_MS)) {
        this.timeline = null;
        this.coarticulator.reset();
        this.speechEnergy = 0;
        this.pitchAccent = 0;
        this.prevTargetEnergy = 0;
        return false;
      }
    }
    if (!this.timeline) return false;

    const rest = OVERHAULED_VISEME_SHAPES.REST;
    let tOpen = rest.open;
    let tForm = rest.form;
    let tFunnel = rest.funnel;
    let tPucker = rest.pucker;
    let targetEnergy = 0;
    let targetPitchAccent = 0;
    let isSilenceRelease = !this.speaking;

    const dt = clamp(Number.isFinite(dtSec) ? dtSec : 1 / 60, 0.001, 0.1);

    if (this.speaking) {
      if (this.audioAnalysis && this.ctx) {
        // 云端 TTS 真实音频时钟 + 预扫描波形 VAD + 45ms 协同发音提前量 + 实时 FFT 共振峰微调
        const LOOKAHEAD_MS = 45;
        const playMs = Math.max(0, (this.ctx.currentTime - this.audioStartCtxTime) * 1000);
        this.fireScheduledEmotions(playMs);

        const lookFrame = sampleAudioFrame(this.audioAnalysis, playMs + LOOKAHEAD_MS);
        const liveFrame = sampleAudioFrame(this.audioAnalysis, playMs);
        const voiceEnv = Math.max(lookFrame.energy, liveFrame.energy * 0.85);
        const isAudioSilent = !lookFrame.voiced && !liveFrame.voiced && voiceEnv < 0.055;

        if (isAudioSilent) {
          isSilenceRelease = true;
        } else {
          const coart = sampleCoarticulatedViseme(this.timeline, playMs, LOOKAHEAD_MS);
          const formant = this.readFormantCues();

          // 如果文本估到短停顿但音频实际在发声（如语气词/笑声），给自然柔和的开口兜底
          if (coart.viseme === 'REST' && voiceEnv > 0.22) {
            tOpen = clamp(voiceEnv * 0.62, 0, 0.72);
            tForm = 0.25 + formant.formBias * 0.35;
            tFunnel = formant.roundBias * 0.45;
            tPucker = formant.roundBias * 0.22;
          } else {
            tOpen = coart.open;
            tForm = coart.form;
            tFunnel = coart.funnel;
            tPucker = coart.pucker;
          }

          // 真实音量包络调制（零托底，轻声收小、重音放大）+ 齿擦音（s/sh/x/f）自动收小下巴开度
          const loudnessGain = 0.24 + 0.88 * voiceEnv;
          const sib = Math.max(lookFrame.sibilant, formant.sibilance * formant.confidence);
          const sibDamp = 1 - sib * 0.42;
          tOpen = clamp(tOpen * loudnessGain * sibDamp, 0, 1);

          // 叠加约 18% 实时频谱共振峰微调，保留拼音口型准确度的同时增强声学灵动感
          if (formant.confidence > 0.18) {
            const blend = 0.18 * formant.confidence;
            tForm = clamp(tForm + (formant.formBias * 0.55 - tForm) * blend, -1, 1);
            tFunnel = clamp(tFunnel + (formant.roundBias * 0.65 - tFunnel) * blend * 0.7, 0, 1);
            tPucker = clamp(tPucker + (formant.roundBias * 0.35 - tPucker) * blend * 0.5, 0, 1);
          }

          targetEnergy = voiceEnv;
          const onset = Math.max(0, voiceEnv - this.prevTargetEnergy) / Math.max(0.016, dt);
          const stressedOpen = coart.open > 0.55 ? (coart.open - 0.55) * 0.65 : 0;
          targetPitchAccent = clamp(onset * 0.14 + stressedOpen * voiceEnv + voiceEnv * 0.25, 0, 1);
        }
      } else if (this.isAudioAudible()) {
        // 浏览器内置 TTS：始终按真实 1.0x 进度走（保留 boundary 校准）+ 45ms 协同发音提前量
        const elapsedRaw = Math.max(0, now - this.startedAt - this.shiftMs);
        this.fireScheduledEmotions(elapsedRaw);

        const total = this.timeline.totalMs;
        const elapsed = total > 0 && elapsedRaw > total ? elapsedRaw % total : elapsedRaw;
        const coart = sampleCoarticulatedViseme(this.timeline, elapsed, 45);
        tOpen = coart.open;
        tForm = coart.form;
        tFunnel = coart.funnel;
        tPucker = coart.pucker;
        targetEnergy = coart.energy;
        isSilenceRelease = coart.isSilence;

        if (!coart.isSilence) {
          const onset = Math.max(0, targetEnergy - this.prevTargetEnergy) / Math.max(0.016, dt);
          const stressedVowel =
            coart.viseme === 'A' || coart.viseme === 'O' ? 0.35 : coart.viseme === 'E' ? 0.2 : 0.08;
          targetPitchAccent = clamp(onset * 0.14 + stressedVowel * targetEnergy, 0, 1);
        }
      } else {
        isSilenceRelease = true;
      }
    }

    this.prevTargetEnergy = targetEnergy;

    // 2nd-order C1-continuous anatomical spring-damper coarticulation
    const lipSpeed = clamp(this.settings.lipSpeed ?? 0.75, 0.3, 1.5);
    const speedScale = clamp(0.65 + 0.55 * lipSpeed, 0.4, 1.6);
    const targetShape: VowelMouthShape = {
      open: tOpen,
      form: tForm,
      funnel: tFunnel,
      pucker: tPucker,
      mouthX: 0,
    };
    const nextMouth = this.coarticulator.step(targetShape, dt, {
      speedScale,
      isSilenceRelease,
    });

    const aEnergy = 1 - Math.exp(-10 * dt);
    const aPitch = 1 - Math.exp(-(targetPitchAccent >= this.pitchAccent ? 18 : 7) * dt);
    this.speechEnergy += (targetEnergy - this.speechEnergy) * aEnergy;
    this.pitchAccent += (targetPitchAccent - this.pitchAccent) * aPitch;

    out.open = nextMouth.open;
    out.form = nextMouth.form;
    out.funnel = nextMouth.funnel;
    out.pucker = nextMouth.pucker;
    out.mouthX = nextMouth.mouthX ?? 0;
    out.energy = this.speechEnergy;
    out.pitchAccent = this.pitchAccent;
    return true;
  }

  /**
   * 当前是否真的有声音在播。云端引擎用 AnalyserNode 判断；
   * 浏览器引擎直接读 `speechSynthesis.speaking`（本地/网络音色都准）。
   */
  private isAudioAudible(): boolean {
    if (this.analyser) return true;
    if (!this.browserAvailable || this.settings.engine !== 'browser') return true;
    return window.speechSynthesis.speaking;
  }

  private buildSnapshot(): SpeechUiState {
    return {
      status: this.status,
      error: this.error,
      settings: { ...this.settings },
      voices: this.voices,
      browserAvailable: this.browserAvailable,
    };
  }

  private emit(): void {
    this.snapshot = this.buildSnapshot();
    for (const listener of this.listeners) listener();
  }

  private setStatus(status: SpeechStatus, error: SpeechErrorInfo | null): void {
    this.status = status;
    this.error = error;
    this.emit();
  }

  private readonly refreshVoices = (): void => {
    if (!this.browserAvailable) return;
    const list = window.speechSynthesis.getVoices() ?? [];
    this.voices = list.map((v) => ({
      voiceURI: v.voiceURI,
      label: `${v.name} (${v.lang})`,
      lang: v.lang,
      local: v.localService !== false,
    }));
    this.emit();
  };

  private pickVoice(text: string): SpeechSynthesisVoice | null {
    const voices = window.speechSynthesis.getVoices() ?? [];
    if (voices.length === 0) return null;

    const wanted = this.settings.voiceURI;
    if (wanted) {
      const exact = voices.find((v) => v.voiceURI === wanted);
      if (exact) return exact;
    }

    const lang = detectLang(text).slice(0, 2).toLowerCase();
    return (
      voices.find((v) => v.lang.toLowerCase().startsWith(lang) && v.localService) ??
      voices.find((v) => v.lang.toLowerCase().startsWith(lang)) ??
      null
    );
  }

  private armStartTimer(token: number): void {
    this.clearStartTimer();
    this.startTimer = window.setTimeout(() => {
      if (token !== this.token || this.speaking) return;
      const synth = window.speechSynthesis;
      // 网络音色（Chrome 的 Google 语音）启动慢，甚至不触发 onstart：合成器仍在排队就再等一轮
      if (synth.speaking) {
        this.markBrowserStarted(token);
        return;
      }
      if (synth.pending && this.startRetries < MAX_START_RETRIES) {
        this.startRetries += 1;
        this.armStartTimer(token);
        return;
      }
      this.token += 1;
      this.teardownPlayback();
      this.endAt = performance.now();
      this.setStatus('error', { code: 'timeout', message: 'speech start timeout' });
    }, START_TIMEOUT_MS);
  }

  private clearStartTimer(): void {
    if (this.startTimer) {
      window.clearTimeout(this.startTimer);
      this.startTimer = 0;
    }
  }

  /**
   * 标记「已经开始出声」。Chrome 的 Google 网络音色常常不触发 `onstart`，
   * 只靠事件的话口型会完全不动，所以事件、boundary、合成器状态三条路都要认。
   */
  private markBrowserStarted(token: number): void {
    if (token !== this.token) return;
    this.clearStartTimer();
    this.awaitingStart = false;
    if (!this.speaking) {
      this.startedAt = performance.now();
      this.speaking = true;
      this.fireScheduledEmotions(0);
    }
    if (this.status !== 'speaking') this.setStatus('speaking', null);
  }

  private advanceChunk(token: number): void {
    if (token !== this.token || this.chunkDone) return;
    this.chunkDone = true;
    this.stopWatchdog();

    // 没有 boundary 的音色（Chrome 的 Google 语音）无法逐字对齐，
    // 用这一块「实际时长 / 估算时长」修正后续分块的语速，避免口型越走越快
    const chunk = this.chunks[this.chunkIndex];
    if (chunk && this.speaking && !this.chunkHadBoundary) {
      const actualMs = performance.now() - this.startedAt;
      const expectedMs = chunk.timeline.totalMs;
      if (expectedMs > 0 && actualMs > 200) {
        this.paceScale = clamp(actualMs / expectedMs, 0.6, 2);
      }
    }
    this.voiceHasBoundary = this.chunkHadBoundary;

    this.endAt = performance.now();
    this.chunkIndex += 1;
    this.speakChunk(token);
  }

  /** 轮询 speechSynthesis 状态，兜底缺失的 onstart / onend 事件 */
  private startWatchdog(token: number): void {
    this.stopWatchdog();
    let quietMs = 0;
    this.pollTimer = window.setInterval(() => {
      if (token !== this.token) {
        this.stopWatchdog();
        return;
      }
      const synth = window.speechSynthesis;
      if (!this.speaking) {
        if (synth.speaking) this.markBrowserStarted(token);
        return;
      }
      if (synth.speaking || synth.pending) {
        quietMs = 0;
        return;
      }
      quietMs += POLL_MS;
      if (quietMs >= QUIET_END_MS) this.advanceChunk(token);
    }, POLL_MS);
  }

  private stopWatchdog(): void {
    if (this.pollTimer) {
      window.clearInterval(this.pollTimer);
      this.pollTimer = 0;
    }
  }

  private async speakBrowser(
    text: string,
    tags: readonly SpeechEmotionTag[],
    token: number
  ): Promise<void> {
    if (!this.browserAvailable) {
      throw new SpeechError('unsupported', 'speechSynthesis unavailable');
    }

    const pieces = splitChunks(text);
    const chunks: SpeechChunk[] = [];
    for (let i = 0; i < pieces.length; i++) {
      if (token !== this.token) return;
      const piece = pieces[i];
      const timeline = await buildVisemeTimeline(piece.text, this.settings.rate);
      const isLast = i === pieces.length - 1;
      const pieceTags = tags.filter((t) =>
        isLast
          ? t.charIndex >= piece.startChar
          : t.charIndex >= piece.startChar && t.charIndex < piece.endChar
      );
      chunks.push({
        text: piece.text,
        timeline,
        emotionTags: mapTagsToTimeline(timeline, pieceTags, piece.startChar),
      });
    }
    if (token !== this.token) return;

    this.chunks = chunks;
    this.chunkIndex = 0;
    this.timeline = null;
    this.shiftMs = 0;
    this.speaking = false;
    this.speakChunk(token);
  }

  private speakChunk(token: number): void {
    const chunk = this.chunks[this.chunkIndex];
    if (!chunk) {
      this.finish();
      return;
    }

    // 每个分块独立计时：网络音色分块之间会有明显停顿，不能沿用上一块的起点
    const scaleFactor = this.voiceHasBoundary ? 1 : this.paceScale;
    this.timeline = this.voiceHasBoundary
      ? chunk.timeline
      : scaleTimeline(chunk.timeline, this.paceScale);
    this.scheduledEmotions = chunk.emotionTags.map((t) => ({
      emotion: t.emotion,
      triggerMs: t.triggerMs * scaleFactor,
      fired: false,
    }));
    this.shiftMs = 0;
    this.speaking = false;
    this.awaitingStart = true;
    this.chunkDone = false;
    this.chunkHadBoundary = false;
    this.startRetries = 0;

    const synth = window.speechSynthesis;
    const utter = new SpeechSynthesisUtterance(chunk.text);
    const voice = this.pickVoice(chunk.text);
    if (voice) utter.voice = voice;
    utter.lang = voice?.lang ?? detectLang(chunk.text);
    utter.rate = clamp(this.settings.rate, 0.5, 2);
    utter.pitch = clamp(this.settings.pitch, 0.5, 2);
    utter.volume = 1;

    utter.onstart = () => {
      this.markBrowserStarted(token);
    };

    utter.onboundary = (e: SpeechSynthesisEvent) => {
      if (token !== this.token || typeof e.charIndex !== 'number') return;
      this.markBrowserStarted(token);
      if (!this.speaking || !this.timeline) return;
      this.chunkHadBoundary = true;
      const seg = findSegmentByChar(this.timeline, e.charIndex);
      if (!seg) return;
      const actual = performance.now() - this.startedAt;
      this.shiftMs = actual - seg.startMs;
    };

    utter.onend = () => {
      this.advanceChunk(token);
    };

    utter.onerror = (e: SpeechSynthesisErrorEvent) => {
      if (token !== this.token) return;
      if (e.error === 'canceled' || e.error === 'interrupted') {
        this.finish();
        return;
      }
      this.token += 1;
      this.teardownPlayback();
      this.endAt = performance.now();
      this.setStatus('error', { code: 'unknown', message: `speechSynthesis: ${e.error}` });
    };

    this.armStartTimer(token);
    this.startWatchdog(token);
    // cancel() 之后立刻 speak() 在部分 Chromium 版本会被丢弃，延后一拍更稳
    window.setTimeout(() => {
      if (token !== this.token) return;
      try {
        synth.speak(utter);
      } catch (err) {
        this.token += 1;
        this.teardownPlayback();
        this.setStatus('error', toSpeechError(err));
      }
    }, 30);
  }

  private resolveAudioContextCtor(): typeof AudioContext | null {
    if (this.audioContextCtor) return this.audioContextCtor;
    const host = (typeof window !== 'undefined' ? window : globalThis) as unknown as {
      AudioContext?: typeof AudioContext;
      webkitAudioContext?: typeof AudioContext;
    };
    return host.AudioContext ?? host.webkitAudioContext ?? null;
  }

  private abortCloudRequest(): void {
    if (this.cloudTimeoutTimer !== null) {
      globalThis.clearTimeout(this.cloudTimeoutTimer);
      this.cloudTimeoutTimer = null;
    }
    const controller = this.cloudAbortController;
    this.cloudAbortController = null;
    if (controller) {
      controller.abort();
    }
  }

  private async speakCloud(
    text: string,
    tags: readonly SpeechEmotionTag[],
    token: number
  ): Promise<void> {
    const { cloudBaseUrl, cloudApiKey, cloudModel, cloudVoice, rate } = this.settings;
    const endpoint = speechEndpoint(cloudBaseUrl);
    const key = cloudApiKey.trim();
    if (!endpoint) throw new SpeechError('config', 'missing endpoint');
    if (!key) throw new SpeechError('config', 'missing API key');

    // 在首个 await 之前（仍处于用户点击/按键同步手势栈内）创建并预解锁 AudioContext，
    // 并立即挂到 this.ctx，确保 Safari/iOS 不因手势过期而永久挂起，且后续任意异常都不会泄漏上下文。
    const Ctor = this.resolveAudioContextCtor();
    if (!Ctor) throw new SpeechError('unsupported', 'AudioContext unavailable');

    const ctx = new Ctor();
    this.ctx = ctx;

    let initialResumeSettled = false;
    let initialResumePromise: Promise<void> | null = null;
    if (ctx.state !== 'running') {
      initialResumePromise = safeResumeAudioContext(ctx).finally(() => {
        initialResumeSettled = true;
      });
    }

    const controller = new AbortController();
    this.cloudAbortController = controller;
    let timedOut = false;
    let timeoutTimer: ReturnType<typeof setTimeout> | null = globalThis.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, this.cloudTimeoutMs);
    this.cloudTimeoutTimer = timeoutTimer;

    const clearLocalTimeout = (): void => {
      if (timeoutTimer !== null) {
        globalThis.clearTimeout(timeoutTimer);
        if (this.cloudTimeoutTimer === timeoutTimer) {
          this.cloudTimeoutTimer = null;
        }
        timeoutTimer = null;
      }
    };

    const requestInit: RequestInit = {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: cloudModel.trim() || 'tts-1',
        voice: cloudVoice.trim() || 'alloy',
        input: text,
        response_format: 'mp3',
        speed: clamp(rate, 0.25, 4),
      }),
      signal: controller.signal,
    };
    let buffer: ArrayBuffer;
    try {
      const res = await (this.fetchImpl
        ? this.fetchImpl(endpoint, requestInit)
        : globalThis.fetch(endpoint, requestInit));

      if (token !== this.token || controller.signal.aborted) {
        void res.body?.cancel?.().catch(() => undefined);
        if (timedOut && token === this.token) {
          throw new SpeechError('timeout', 'cloud TTS request timed out');
        }
        return;
      }

      if (!res.ok) {
        // An error response can echo the private text or provider credential.
        void res.body?.cancel?.().catch(() => undefined);
        const code = res.status === 401 || res.status === 403 ? 'auth' : 'network';
        throw new SpeechError(code, `HTTP ${res.status}`);
      }

      buffer = await res.arrayBuffer();
    } catch (err) {
      if (err instanceof SpeechError) throw err;
      if (timedOut && token === this.token) throw new SpeechError('timeout', 'cloud TTS request timed out');
      if (token !== this.token || controller.signal.aborted) return;
      throw new SpeechError('network', 'Speech request failed');
    } finally {
      clearLocalTimeout();
    }

    if (timedOut) {
      if (token !== this.token) return;
      throw new SpeechError('timeout', 'cloud TTS request timed out');
    }
    if (token !== this.token || controller.signal.aborted) return;

    let decoded: AudioBuffer;
    try {
      decoded = await ctx.decodeAudioData(buffer);
    } catch (err) {
      if (token !== this.token || controller.signal.aborted) return;
      const msg = err instanceof Error && err.message ? err.message : 'failed to decode cloud audio';
      throw new SpeechError('unknown', msg);
    }
    if (token !== this.token || controller.signal.aborted) return;

    const analysis = analyzeAudioBuffer(decoded, 10);
    const baseTimeline = await buildVisemeTimeline(text, rate);
    if (token !== this.token || controller.signal.aborted) return;

    if (ctx.state !== 'running') {
      const pendingResume =
        initialResumePromise && !initialResumeSettled
          ? initialResumePromise
          : safeResumeAudioContext(ctx);
      await waitWithTimeoutOrAbort(pendingResume, this.audioResumeTimeoutMs, controller.signal);
    }
    if (token !== this.token || controller.signal.aborted) return;

    if (ctx.state !== 'running') {
      throw new SpeechError('timeout', 'AudioContext remained suspended (autoplay blocked)');
    }

    if (this.cloudAbortController === controller) {
      this.cloudAbortController = null;
    }

    this.audioAnalysis = analysis;
    this.timeline =
      analysis.islands.length > 0
        ? alignTimelineToAudio(baseTimeline, analysis)
        : baseTimeline.totalMs > 0
          ? scaleTimeline(baseTimeline, analysis.durationMs / baseTimeline.totalMs)
          : baseTimeline;
    this.scheduledEmotions = mapTagsToTimeline(this.timeline, tags, 0).map((t) => ({
      emotion: t.emotion,
      triggerMs: t.triggerMs,
      fired: false,
    }));
    this.shiftMs = 0;

    const source = ctx.createBufferSource();
    source.buffer = decoded;
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.45;
    source.connect(analyser);
    analyser.connect(ctx.destination);

    this.source = source;
    this.analyser = analyser;
    this.freqDb = new Float32Array(new ArrayBuffer(analyser.frequencyBinCount * 4));

    source.onended = () => {
      if (token !== this.token) return;
      this.finish();
    };

    this.audioStartCtxTime = ctx.currentTime;
    source.start(this.audioStartCtxTime);
    this.startedAt = performance.now();
    this.speaking = true;
    this.fireScheduledEmotions(0);
    this.setStatus('speaking', null);
  }

  private readFormantCues() {
    if (!this.analyser || !this.freqDb || !this.ctx) {
      return { sibilance: 0, formBias: 0, roundBias: 0, confidence: 0 };
    }
    this.analyser.getFloatFrequencyData(this.freqDb);
    return extractLiveFormantCues(this.freqDb, this.ctx.sampleRate);
  }

  private finish(): void {
    this.token += 1;
    this.teardownPlayback();
    this.endAt = performance.now();
    this.chunks = [];
    this.chunkIndex = 0;
    this.setStatus('idle', null);
  }

  private teardownPlayback(): void {
    this.clearStartTimer();
    this.stopWatchdog();
    this.abortCloudRequest();

    if (this.browserAvailable) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // 忽略
      }
    }

    if (this.source) {
      try {
        this.source.onended = null;
        this.source.stop();
      } catch {
        // 尚未 start 时 stop() 会抛错，忽略
      }
      this.source = null;
    }
    this.analyser = null;
    this.freqDb = null;
    this.audioAnalysis = null;
    this.audioStartCtxTime = 0;

    if (this.ctx) {
      const ctx = this.ctx;
      this.ctx = null;
      if (ctx.state !== 'closed') {
        try {
          void Promise.resolve(ctx.close()).catch(() => undefined);
        } catch {
          // 忽略
        }
      }
    }

    this.speaking = false;
    this.awaitingStart = false;
    this.speechEnergy = 0;
    this.pitchAccent = 0;
    this.prevTargetEnergy = 0;
    this.scheduledEmotions = [];
  }
}

let instance: SpeechEngine | null = null;

export function getSpeechEngine(): SpeechEngine {
  if (!instance) instance = new SpeechEngine();
  return instance;
}
