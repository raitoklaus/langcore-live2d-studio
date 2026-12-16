/**
 * Local "screen understanding" client for AI Live.
 *
 * Talks to Ollama (default `qwen3.5:0.8b`, natively multimodal) through the local
 * Vite plugin proxy (`/api/ollama/*`) so the browser stays same-origin and no
 * model runs inside the WebGL render loop.
 *
 * The request is deliberately tiny: one 512px JPEG, thinking disabled, a JSON
 * schema with five keys, and a single in-flight call. On any failure the caller
 * falls back to pure screen metrics — nothing throws into the render loop.
 */

import type { ActiveNeuroMood } from './neuroLiveEngine.ts';

export type ScreenActivityKind =
  | 'coding'
  | 'browsing'
  | 'reading'
  | 'watching'
  | 'gaming'
  | 'chat'
  | 'idle'
  | 'other';

export type ScreenAttentionDir = 'left' | 'center' | 'right' | 'up' | 'down';

export const SCREEN_ACTIVITY_KINDS: readonly ScreenActivityKind[] = [
  'coding',
  'browsing',
  'reading',
  'watching',
  'gaming',
  'chat',
  'idle',
  'other',
];

export const SCREEN_ATTENTION_DIRS: readonly ScreenAttentionDir[] = [
  'left',
  'center',
  'right',
  'up',
  'down',
];

export const SCREEN_VISION_MODELS = ['qwen3.5:0.8b', 'qwen3.5:2b', 'qwen3.5:4b'] as const;

export type ScreenVisionModel = (typeof SCREEN_VISION_MODELS)[number] | (string & {});

export type ScreenVisionStatus =
  | 'off'
  | 'paused'
  | 'starting'
  | 'sharing'
  | 'looking'
  | 'model-missing'
  | 'server-offline'
  | 'unsupported'
  | 'ended'
  | 'error';

export interface ScreenVisionSettings {
  /** Ollama model tag. */
  model: string;
  /** Minimum spacing between looks, milliseconds. */
  minIntervalMs: number;
  /** JPEG longest edge; 512 is cheaper, 768 reads UI text better. */
  resolution: 512 | 768;
}

export const DEFAULT_SCREEN_VISION_SETTINGS: Readonly<ScreenVisionSettings> = Object.freeze({
  model: 'qwen3.5:0.8b',
  minIntervalMs: 20000,
  resolution: 512,
});

export interface ScreenRead {
  activity: ScreenActivityKind;
  attention: ScreenAttentionDir;
  /** 0..1 visual busyness reported by the model. */
  arousal: number;
  mood: ActiveNeuroMood | null;
  /** Spoken line, including a leading `[emotion]` tag when present. */
  line: string;
  /** Normalized `[emotion]` tag (already stripped from display text by SpeechEngine). */
  emotionTag: string | null;
  latencyMs: number;
  at: number;
}

export interface ScreenPromptContext {
  recentLines?: readonly string[];
  /** Current AI Live mood, used only as a hint. */
  mood?: string;
}

const MOODS: readonly ActiveNeuroMood[] = ['chatty', 'curious', 'smug', 'hype', 'shy'];

const MOOD_TO_TAG: Record<ActiveNeuroMood, string> = {
  chatty: 'happy',
  curious: 'curious',
  smug: 'teasing',
  hype: 'hype',
  shy: 'flustered',
};

/** Generic persona — no character IDs, no pack assumptions. */
export function buildScreenPrompt(context: ScreenPromptContext = {}): string {
  const recent =
    context.recentLines && context.recentLines.length > 0
      ? `Recent comments (do not repeat): ${context.recentLines.slice(-3).join(' | ')}`
      : 'Recent comments: none';
  return [
    'You are a lively anime VTuber companion watching the user screen through a tiny low-resolution capture.',
    'Look at the image and react in ONE short spoken sentence (max 14 words). Be specific but never invent readable private data.',
    'Reply with strict JSON only, no markdown, using exactly these keys:',
    '{"activity":"coding|browsing|reading|watching|gaming|chat|idle|other",',
    '"attention":"left|center|right|up|down","arousal":0.0,"mood":"chatty|curious|smug|hype|shy",',
    '"line":"[emotion] short line"}',
    'The line must start with one emotion tag: [happy] [curious] [hype] [teasing] [flustered] [shocked] [smug].',
    `Current mood hint: ${context.mood ?? 'auto'}.`,
    recent,
  ].join('\n');
}

function stripCodeFences(raw: string): string {
  let text = raw.trim();
  if (text.startsWith('```')) {
    text = text.replace(/^```[a-zA-Z]*\s*/, '');
    const end = text.lastIndexOf('```');
    if (end >= 0) text = text.slice(0, end);
  }
  return text.trim();
}

function pickJsonObject(raw: string): string | null {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  return raw.slice(start, end + 1);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function normalizeTag(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const tag = raw.replace(/^\[+|\]+$/g, '').trim().toLowerCase();
  return tag.length > 0 && tag.length <= 24 ? tag : null;
}

/** Parses a model response into a validated `ScreenRead`, or null when unusable. */
export function parseScreenRead(
  raw: unknown,
  options: { latencyMs?: number; now?: number } = {}
): ScreenRead | null {
  let payload: Record<string, unknown> | null = null;
  if (typeof raw === 'string') {
    const text = stripCodeFences(raw);
    const candidate = pickJsonObject(text) ?? text;
    try {
      payload = asRecord(JSON.parse(candidate));
    } catch {
      return null;
    }
  } else {
    payload = asRecord(raw);
  }
  if (!payload) return null;

  const lineRaw = typeof payload.line === 'string' ? payload.line.trim() : '';
  if (!lineRaw) return null;

  const activity = SCREEN_ACTIVITY_KINDS.includes(payload.activity as ScreenActivityKind)
    ? (payload.activity as ScreenActivityKind)
    : 'other';
  const attention = SCREEN_ATTENTION_DIRS.includes(payload.attention as ScreenAttentionDir)
    ? (payload.attention as ScreenAttentionDir)
    : 'center';
  const rawArousal = typeof payload.arousal === 'number' ? payload.arousal : Number(payload.arousal);
  const arousal = Number.isFinite(rawArousal) ? Math.max(0, Math.min(1, rawArousal)) : 0.35;
  const mood = MOODS.find((m) => m === payload.mood) ?? null;

  const tagMatch = lineRaw.match(/\[([a-zA-Z-]{2,24})\]/);
  const emotionTag = normalizeTag(tagMatch?.[1]) ?? (mood ? MOOD_TO_TAG[mood] : null);
  const line = lineRaw.slice(0, 160);

  return {
    activity,
    attention,
    arousal,
    mood,
    line,
    emotionTag,
    latencyMs: Math.max(0, options.latencyMs ?? 0),
    at: options.now ?? Date.now(),
  };
}

export interface ScreenVisionHealth {
  ok: boolean;
  models: string[];
  hasModel: boolean;
  error?: string;
}

export interface ScreenVisionClientOptions {
  /** Proxy base; defaults to the local Vite plugin route. */
  baseUrl?: string;
  model?: string;
  /** Threads left for WebGL + tracking. */
  numThread?: number;
  numCtx?: number;
  numPredict?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

interface OllamaTagsResponse {
  models?: Array<{ name?: string; model?: string }>;
}

interface OllamaGenerateResponse {
  response?: string;
  error?: string;
  done?: boolean;
  eval_count?: number;
  eval_duration?: number;
  total_duration?: number;
}

export class ScreenVisionClient {
  private readonly baseUrl: string;
  private readonly model: string;
  private readonly numThread: number;
  private readonly numCtx: number;
  private readonly numPredict: number;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  private inFlight = false;
  private lastError: string | null = null;

  constructor(options: ScreenVisionClientOptions = {}) {
    this.baseUrl = (options.baseUrl ?? '/api/ollama').replace(/\/+$/, '');
    this.model = options.model ?? DEFAULT_SCREEN_VISION_SETTINGS.model;
    this.numThread = Math.max(1, Math.min(16, options.numThread ?? 6));
    this.numCtx = Math.max(512, Math.min(8192, options.numCtx ?? 2048));
    this.numPredict = Math.max(16, Math.min(160, options.numPredict ?? 72));
    this.timeoutMs = Math.max(1000, options.timeoutMs ?? 12000);
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  }

  public getModel(): string {
    return this.model;
  }

  public isBusy(): boolean {
    return this.inFlight;
  }

  public getLastError(): string | null {
    return this.lastError;
  }

  public async health(): Promise<ScreenVisionHealth> {
    try {
      const res = await this.fetchImpl(`${this.baseUrl}/tags`, { method: 'GET' });
      if (!res.ok) {
        return { ok: false, models: [], hasModel: false, error: `HTTP ${res.status}` };
      }
      const json = (await res.json()) as OllamaTagsResponse;
      const models = (json.models ?? [])
        .map((m) => (typeof m.name === 'string' ? m.name : typeof m.model === 'string' ? m.model : ''))
        .filter((name): name is string => name.length > 0);
      const wanted = this.model;
      const bare = wanted.split(':')[0];
      const hasModel = models.some(
        (name) => name === wanted || name === `${wanted}:latest` || name === bare || name.startsWith(`${wanted}-`)
      );
      return { ok: true, models, hasModel };
    } catch (error) {
      return {
        ok: false,
        models: [],
        hasModel: false,
        error: error instanceof Error ? error.message : 'network',
      };
    }
  }

  /**
   * One look. Returns null when busy, timed out, or the reply was unusable —
   * callers must treat that as "keep the heuristic frame".
   */
  public async look(jpegBase64: string, context: ScreenPromptContext = {}): Promise<ScreenRead | null> {
    if (this.inFlight || !jpegBase64) return null;
    this.inFlight = true;
    const startedAt = Date.now();
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller
      ? setTimeout(() => controller.abort(), this.timeoutMs)
      : null;

    try {
      const res = await this.fetchImpl(`${this.baseUrl}/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: this.model,
          prompt: buildScreenPrompt(context),
          images: [jpegBase64],
          stream: false,
          think: false,
          format: 'json',
          keep_alive: '10m',
          options: {
            num_ctx: this.numCtx,
            num_predict: this.numPredict,
            temperature: 0.4,
            top_k: 20,
            repeat_penalty: 1.05,
            num_thread: this.numThread,
          },
        }),
        signal: controller?.signal,
      });
      if (!res.ok) {
        this.lastError = `HTTP ${res.status}`;
        return null;
      }
      const json = (await res.json()) as OllamaGenerateResponse;
      if (json.error) {
        this.lastError = json.error;
        return null;
      }
      const read = parseScreenRead(json.response ?? '', {
        latencyMs: Date.now() - startedAt,
        now: Date.now(),
      });
      this.lastError = read ? null : 'unparseable';
      return read;
    } catch (error) {
      this.lastError =
        error instanceof Error && error.name === 'AbortError' ? 'timeout' : 'network';
      return null;
    } finally {
      if (timer) clearTimeout(timer);
      this.inFlight = false;
    }
  }
}
