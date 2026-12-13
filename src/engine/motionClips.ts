import type { PackLocale } from '../characters/types';
import type { ParamId } from '../types/live2d';

export type MotionEase = 'linear' | 'easeIn' | 'easeOut' | 'easeInOut';

export interface MotionKeyframe {
  /** Time in seconds from clip start. */
  readonly t: number;
  /** Cubic easing applied on the segment LEADING INTO this keyframe. */
  readonly ease?: MotionEase;
  /** Additive parameter offsets applied on top of live cursor / face tracking. */
  readonly offsets: Partial<Record<ParamId, number>>;
}

export interface MotionTimedEvent {
  /** Time in seconds when this one-shot cue fires. */
  readonly t: number;
  /** Preferred expression preset ID (falls back cleanly if character lacks it). */
  readonly expressionId?: string;
  readonly fallbackExpressionId?: string;
  /** Preferred arm pose ID (ignored gracefully if character lacks poses). */
  readonly poseId?: string;
  /** One-shot Physics3 impulse (hair/skirt bounce). */
  readonly impulseX?: number;
  readonly impulseY?: number;
}

export interface MotionClipSpec {
  readonly id: 'cheer_bounce' | 'curious_tilt' | 'startled_jolt' | 'stage_welcome';
  readonly duration: number;
  readonly accent: string;
  readonly label: Record<PackLocale, string>;
  readonly keyframes: readonly MotionKeyframe[];
  readonly events: readonly MotionTimedEvent[];
}

export interface MotionStepOutput {
  readonly active: boolean;
  readonly clipId: MotionClipSpec['id'] | null;
  readonly progress: number;
  readonly offsets: Partial<Record<ParamId, number>>;
  readonly impulseX: number;
  readonly impulseY: number;
  readonly triggeredEvents: readonly MotionTimedEvent[];
}

export const MOTION_CLIPS: readonly MotionClipSpec[] = [
  {
    id: 'cheer_bounce',
    duration: 1.65,
    accent: '#38BDF8',
    label: {
      'zh-CN': '元气弹跳',
      'zh-TW': '元氣彈跳',
      en: 'Cheer Bounce',
      ja: 'チアジャンプ',
      ko: '응원 점프',
    },
    events: [
      { t: 0.04, expressionId: 'hype', fallbackExpressionId: 'happy', impulseY: 10 },
      { t: 0.24, poseId: 'cheer', impulseY: -26, impulseX: 15 },
      { t: 0.56, impulseY: 14, impulseX: -10 },
      { t: 0.86, impulseY: -10, impulseX: 6 },
    ],
    keyframes: [
      { t: 0.0, offsets: {} },
      {
        t: 0.19,
        ease: 'easeIn',
        offsets: {
          ParamBodyAngleY: -7.5,
          ParamAngleY: -11.0,
          ParamBodyAngleZ: -3.2,
          ParamAngleZ: -4.5,
        },
      },
      {
        t: 0.40,
        ease: 'easeOut',
        offsets: {
          ParamBodyAngleY: 9.8,
          ParamAngleY: 13.5,
          ParamBodyAngleZ: 4.5,
          ParamAngleZ: 7.5,
          ParamAngleX: 5.0,
          ParamEyeBallY: 0.25,
        },
      },
      {
        t: 0.66,
        ease: 'easeInOut',
        offsets: {
          ParamBodyAngleY: -2.8,
          ParamAngleY: -3.5,
          ParamBodyAngleZ: -2.2,
          ParamAngleZ: -5.2,
          ParamAngleX: -3.5,
        },
      },
      {
        t: 0.94,
        ease: 'easeInOut',
        offsets: {
          ParamBodyAngleY: 4.2,
          ParamAngleY: 5.5,
          ParamBodyAngleZ: 2.0,
          ParamAngleZ: 3.5,
        },
      },
      { t: 1.65, ease: 'easeInOut', offsets: {} },
    ],
  },
  {
    id: 'curious_tilt',
    duration: 1.75,
    accent: '#A78BFA',
    label: {
      'zh-CN': '好奇歪头',
      'zh-TW': '好奇歪頭',
      en: 'Curious Tilt',
      ja: '首かしげ',
      ko: '갸웃하기',
    },
    events: [
      { t: 0.16, poseId: 'thinking', impulseX: 11, impulseY: -4 },
      { t: 1.15, impulseX: -6 },
    ],
    keyframes: [
      { t: 0.0, offsets: {} },
      {
        t: 0.36,
        ease: 'easeInOut',
        offsets: {
          ParamAngleZ: 17.5,
          ParamAngleX: -9.0,
          ParamAngleY: 6.5,
          ParamBodyAngleZ: 4.8,
          ParamBodyAngleX: -3.0,
          ParamEyeBallY: 0.68,
          ParamEyeBallX: 0.32,
        },
      },
      {
        t: 1.12,
        ease: 'easeInOut',
        offsets: {
          ParamAngleZ: 15.0,
          ParamAngleX: -7.5,
          ParamAngleY: 7.5,
          ParamBodyAngleZ: 4.2,
          ParamBodyAngleX: -2.5,
          ParamEyeBallY: 0.72,
          ParamEyeBallX: 0.38,
        },
      },
      { t: 1.75, ease: 'easeInOut', offsets: {} },
    ],
  },
  {
    id: 'startled_jolt',
    duration: 1.35,
    accent: '#6366F1',
    label: {
      'zh-CN': '惊吓一跳',
      'zh-TW': '驚嚇一跳',
      en: 'Startled Jolt',
      ja: 'びくっ！',
      ko: '화들짝',
    },
    events: [
      { t: 0.02, expressionId: 'shocked', fallbackExpressionId: 'surprised', impulseY: -28, impulseX: -14 },
      { t: 0.18, impulseX: 16, impulseY: 8 },
      { t: 0.32, impulseX: -11 },
    ],
    keyframes: [
      { t: 0.0, offsets: {} },
      {
        t: 0.11,
        ease: 'easeOut',
        offsets: {
          ParamBodyAngleY: 9.2,
          ParamAngleY: 12.0,
          ParamBodyAngleZ: -3.5,
          ParamAngleZ: -4.0,
          ParamAngleX: 7.5,
        },
      },
      {
        t: 0.21,
        ease: 'easeInOut',
        offsets: {
          ParamBodyAngleY: 5.5,
          ParamAngleY: 6.5,
          ParamAngleX: -7.0,
          ParamAngleZ: 4.2,
          ParamBodyAngleZ: 2.5,
        },
      },
      {
        t: 0.32,
        ease: 'easeInOut',
        offsets: {
          ParamBodyAngleY: 2.8,
          ParamAngleY: 3.5,
          ParamAngleX: 5.0,
          ParamAngleZ: -3.2,
          ParamBodyAngleZ: -1.6,
        },
      },
      {
        t: 0.44,
        ease: 'easeInOut',
        offsets: {
          ParamBodyAngleY: 1.2,
          ParamAngleY: 1.5,
          ParamAngleX: -3.2,
          ParamAngleZ: 2.0,
        },
      },
      {
        t: 0.60,
        ease: 'easeInOut',
        offsets: {
          ParamBodyAngleY: -1.8,
          ParamAngleY: -2.0,
          ParamAngleX: 1.2,
          ParamAngleZ: -1.0,
        },
      },
      { t: 1.35, ease: 'easeInOut', offsets: {} },
    ],
  },
  {
    id: 'stage_welcome',
    duration: 1.85,
    accent: '#2894F4',
    label: {
      'zh-CN': '舞台问候',
      'zh-TW': '舞台問候',
      en: 'Stage Welcome',
      ja: 'ステージ挨拶',
      ko: '무대 인사',
    },
    events: [
      { t: 0.04, expressionId: 'happy', impulseY: -8 },
      { t: 0.18, poseId: 'welcome', impulseX: 7, impulseY: -6 },
      { t: 0.50, impulseY: 14, impulseX: 6 },
      { t: 0.96, impulseY: -9, impulseX: -5 },
    ],
    keyframes: [
      { t: 0.0, offsets: {} },
      {
        t: 0.28,
        ease: 'easeOut',
        offsets: {
          ParamBodyAngleY: 4.2,
          ParamAngleY: 5.5,
          ParamBodyAngleX: 5.0,
          ParamAngleX: 6.0,
          ParamAngleZ: -4.0,
        },
      },
      {
        t: 0.68,
        ease: 'easeInOut',
        offsets: {
          ParamBodyAngleY: -5.5,
          ParamAngleY: -14.5,
          ParamBodyAngleZ: 3.2,
          ParamAngleZ: 6.0,
          ParamAngleX: 2.0,
        },
      },
      {
        t: 1.16,
        ease: 'easeInOut',
        offsets: {
          ParamBodyAngleY: 3.4,
          ParamAngleY: 6.0,
          ParamBodyAngleZ: -2.2,
          ParamAngleZ: -3.8,
          ParamAngleX: -3.5,
        },
      },
      { t: 1.85, ease: 'easeInOut', offsets: {} },
    ],
  },
];

export function resolveMotionClipLabel(clip: MotionClipSpec, locale: PackLocale): string {
  return clip.label[locale] ?? clip.label.en ?? clip.label['zh-CN'];
}

export function applyCubicEase(t: number, ease: MotionEase = 'easeInOut'): number {
  const x = Math.max(0, Math.min(1, t));
  switch (ease) {
    case 'linear':
      return x;
    case 'easeIn':
      return x * x * x;
    case 'easeOut': {
      const inv = 1 - x;
      return 1 - inv * inv * inv;
    }
    case 'easeInOut':
    default:
      return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }
}

export function evaluateMotionKeyframes(
  keyframes: readonly MotionKeyframe[],
  timeSec: number
): Partial<Record<ParamId, number>> {
  if (keyframes.length === 0) return {};
  if (timeSec <= keyframes[0].t) return { ...keyframes[0].offsets };
  const last = keyframes[keyframes.length - 1];
  if (timeSec >= last.t) return { ...last.offsets };

  let segIdx = 0;
  for (let i = 0; i < keyframes.length - 1; i++) {
    if (timeSec >= keyframes[i].t && timeSec <= keyframes[i + 1].t) {
      segIdx = i;
      break;
    }
  }
  const a = keyframes[segIdx];
  const b = keyframes[segIdx + 1];
  const span = Math.max(1e-6, b.t - a.t);
  const alpha = applyCubicEase((timeSec - a.t) / span, b.ease ?? 'easeInOut');

  const out: Partial<Record<ParamId, number>> = {};
  const keys = new Set<ParamId>([
    ...(Object.keys(a.offsets) as ParamId[]),
    ...(Object.keys(b.offsets) as ParamId[]),
  ]);
  for (const key of keys) {
    const va = a.offsets[key] ?? 0;
    const vb = b.offsets[key] ?? 0;
    const val = va + (vb - va) * alpha;
    if (Math.abs(val) > 1e-4) out[key] = val;
  }
  return out;
}

export class MotionClipRunner {
  private activeClip: MotionClipSpec | null = null;
  private elapsedSec = 0;
  private firedEventMask = 0;
  private prevOffsets: Partial<Record<ParamId, number>> = {};
  private blendFromOffsets: Partial<Record<ParamId, number>> = {};
  private blendInSec = 0;
  private readonly blendInDuration = 0.12;

  public play(clipId: MotionClipSpec['id']): boolean {
    const clip = MOTION_CLIPS.find((c) => c.id === clipId);
    if (!clip) return false;
    this.blendFromOffsets = { ...this.prevOffsets };
    this.blendInSec = Object.keys(this.blendFromOffsets).length > 0 ? this.blendInDuration : 0;
    this.activeClip = clip;
    this.elapsedSec = 0;
    this.firedEventMask = 0;
    return true;
  }

  public stop(): void {
    this.activeClip = null;
    this.elapsedSec = 0;
    this.firedEventMask = 0;
    this.prevOffsets = {};
    this.blendFromOffsets = {};
    this.blendInSec = 0;
  }

  public isPlaying(): boolean {
    return this.activeClip !== null;
  }

  public getActiveClipId(): MotionClipSpec['id'] | null {
    return this.activeClip?.id ?? null;
  }

  public step(dtSec: number): MotionStepOutput {
    const dt = Math.max(0, Math.min(0.1, Number.isFinite(dtSec) ? dtSec : 0));
    const clip = this.activeClip;
    if (!clip) {
      this.prevOffsets = {};
      return {
        active: false,
        clipId: null,
        progress: 0,
        offsets: {},
        impulseX: 0,
        impulseY: 0,
        triggeredEvents: [],
      };
    }

    this.elapsedSec += dt;
    const triggeredEvents: MotionTimedEvent[] = [];
    let impulseX = 0;
    let impulseY = 0;

    for (let i = 0; i < clip.events.length; i++) {
      const bit = 1 << i;
      if ((this.firedEventMask & bit) === 0 && this.elapsedSec >= clip.events[i].t) {
        this.firedEventMask |= bit;
        const ev = clip.events[i];
        triggeredEvents.push(ev);
        if (ev.impulseX) impulseX += ev.impulseX;
        if (ev.impulseY) impulseY += ev.impulseY;
      }
    }

    let offsets = evaluateMotionKeyframes(clip.keyframes, this.elapsedSec);

    if (this.blendInSec > 0) {
      this.blendInSec = Math.max(0, this.blendInSec - dt);
      const wPrev = applyCubicEase(this.blendInSec / this.blendInDuration, 'easeOut');
      if (wPrev > 1e-4) {
        const merged: Partial<Record<ParamId, number>> = { ...offsets };
        for (const [k, v] of Object.entries(this.blendFromOffsets)) {
          if (typeof v !== 'number') continue;
          const key = k as ParamId;
          merged[key] = (merged[key] ?? 0) * (1 - wPrev) + v * wPrev;
        }
        offsets = merged;
      }
    }

    const finished = this.elapsedSec >= clip.duration;
    const progress = Math.max(0, Math.min(1, this.elapsedSec / clip.duration));
    const clipId = clip.id;

    if (finished) {
      this.activeClip = null;
      this.elapsedSec = 0;
      this.firedEventMask = 0;
      this.prevOffsets = {};
      this.blendFromOffsets = {};
      this.blendInSec = 0;
      return {
        active: false,
        clipId: null,
        progress: 1,
        offsets: {},
        impulseX,
        impulseY,
        triggeredEvents,
      };
    }

    this.prevOffsets = offsets;
    return {
      active: true,
      clipId,
      progress,
      offsets,
      impulseX,
      impulseY,
      triggeredEvents,
    };
  }
}
