import type { ParamId } from '../types/live2d.ts';
import type { AgentEase, AgentKeyframe, AgentSemanticState } from '../types/agentDriver.ts';

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

export function applyEase(t: number, ease: AgentEase = 'easeInOut'): number {
  const x = clamp01(t);
  switch (ease) {
    case 'linear':
      return x;
    case 'easeIn':
      return x * x * (3 - 2 * x) * x;
    case 'easeOut':
      return 1 - (1 - x) * (1 - x) * (1 - x);
    case 'easeInOut':
    default:
      return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }
}

interface ChannelPoint {
  t: number;
  value: number;
  ease: AgentEase;
}

/**
 * Evaluates a multi-channel Live2D keyframe timeline at time `tSec`.
 * Each parameter channel interpolates independently across its own defined
 * keyframes so sparse keyframes never clobber unrelated channels.
 */
export function evaluateAgentKeyframes(
  keyframes: readonly AgentKeyframe[],
  tSec: number
): Partial<Record<ParamId, number>> {
  if (!Array.isArray(keyframes) || !keyframes.length) return {};

  const sorted = [...keyframes]
    .filter(
      (kf) =>
        Boolean(kf && typeof kf === 'object') &&
        Number.isFinite(kf.t) &&
        Boolean(kf.params && typeof kf.params === 'object')
    )
    .sort((a, b) => a.t - b.t);

  if (!sorted.length) return {};

  const channels = new Map<ParamId, ChannelPoint[]>();
  for (const kf of sorted) {
    const ease: AgentEase = kf.ease ?? 'easeInOut';
    for (const [rawKey, rawVal] of Object.entries(kf.params)) {
      if (typeof rawVal !== 'number' || !Number.isFinite(rawVal)) continue;
      const key = rawKey as ParamId;
      let list = channels.get(key);
      if (!list) {
        list = [];
        channels.set(key, list);
      }
      const prev = list[list.length - 1];
      if (prev && Math.abs(prev.t - kf.t) < 1e-6) {
        prev.value = rawVal;
        prev.ease = ease;
      } else {
        list.push({ t: kf.t, value: rawVal, ease });
      }
    }
  }

  const out: Partial<Record<ParamId, number>> = {};
  const t = Number.isFinite(tSec) ? Math.max(0, tSec) : 0;

  for (const [paramId, pts] of channels.entries()) {
    if (pts.length === 1 || t <= pts[0].t) {
      out[paramId] = pts[0].value;
      continue;
    }
    const last = pts[pts.length - 1];
    if (t >= last.t) {
      out[paramId] = last.value;
      continue;
    }

    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      if (t >= a.t && t <= b.t) {
        const span = Math.max(1e-6, b.t - a.t);
        const alpha = applyEase((t - a.t) / span, b.ease);
        out[paramId] = a.value + (b.value - a.value) * alpha;
        break;
      }
    }
  }

  return out;
}

/**
 * Computes the maximum keyframe timestamp in seconds (0 when empty).
 */
export function getKeyframesDurationSec(keyframes?: readonly AgentKeyframe[]): number {
  if (!Array.isArray(keyframes) || keyframes.length === 0) return 0;
  let maxT = 0;
  for (const kf of keyframes) {
    if (kf && typeof kf === 'object' && Number.isFinite(kf.t) && kf.t > maxT) {
      maxT = kf.t;
    }
  }
  return maxT;
}

const PHI = 1.618033988749895;
const SQRT2 = Math.SQRT2;
const SQRT3 = 1.7320508075688772;
const EULER = Math.E;

function clampRange(v: number, lo: number, hi: number): number {
  if (!Number.isFinite(v)) return lo;
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Generates subtle, organic procedural micro-motion for high-level semantic
 * agent states using non-repeating multi-octave irrational harmonics and
 * natural gaze/brow life so the character feels alive between explicit clips.
 */
export function sampleSemanticStateMotion(
  state: AgentSemanticState,
  tSec: number
): Partial<Record<ParamId, number>> {
  const t = Number.isFinite(tSec) ? tSec : 0;
  switch (state) {
    case 'idle':
      return {};
    case 'listening': {
      const headX = Math.sin(t * 0.78) * 2.8 + Math.sin(t * 0.78 * SQRT2 + 0.9) * 1.25;
      const headY = 2.4 + Math.sin(t * 1.02) * 1.7 + Math.cos(t * 1.02 * PHI + 1.3) * 0.8;
      const headZ = 3.0 + Math.sin(t * 0.61) * 1.85 + Math.cos(t * 0.61 * SQRT3 + 2.1) * 0.95;
      const browMicro = Math.sin(t * 0.68 * SQRT2 + 0.4) * 0.08 + Math.cos(t * 0.68 * EULER) * 0.04;
      return {
        ParamAngleX: clampRange(headX, -30, 30),
        ParamAngleY: clampRange(headY, -30, 30),
        ParamAngleZ: clampRange(headZ, -30, 30),
        ParamBodyAngleX: clampRange(headX * 0.42, -15, 15),
        ParamBodyAngleY: clampRange(Math.sin(t * 0.95 * SQRT2) * 0.9, -10, 10),
        ParamBodyAngleZ: clampRange(-headZ * 0.25 + Math.cos(t * 0.55) * 0.8, -12, 12),
        ParamEyeBallX: clampRange(
          Math.sin(t * 0.67) * 0.1 + Math.sin(t * 0.67 * PHI + 1.2) * 0.05,
          -1,
          1
        ),
        ParamEyeBallY: clampRange(
          0.08 + Math.sin(t * 0.88) * 0.05 + Math.cos(t * 0.88 * SQRT3) * 0.03,
          -1,
          1
        ),
        ParamBrowLY: clampRange(0.14 + browMicro, -1, 1),
        ParamBrowRY: clampRange(0.08 - browMicro * 0.6, -1, 1),
        ParamBrowLAngle: 0.08,
        ParamBrowRAngle: 0.06,
        ParamArmL: clampRange(Math.sin(t * 0.82) * 0.08, -1, 1),
        ParamArmR: clampRange(Math.sin(t * 0.82 + 1.1) * 0.08, -1, 1),
      };
    }
    case 'thinking': {
      const headX = -6.2 + Math.sin(t * 0.51) * 3.4 + Math.cos(t * 0.51 * PHI + 0.7) * 1.5;
      const headY = 4.8 + Math.sin(t * 0.69) * 1.9 + Math.cos(t * 0.69 * SQRT2 + 1.5) * 0.9;
      const headZ = -7.2 + Math.cos(t * 0.56) * 2.4 + Math.sin(t * 0.56 * SQRT3 + 1.1) * 1.15;
      const gazeDriftX = -0.34 + Math.sin(t * 0.43) * 0.18 + Math.cos(t * 0.43 * EULER + 0.5) * 0.08;
      const gazeDriftY = 0.32 + Math.cos(t * 0.59) * 0.1 + Math.sin(t * 0.59 * PHI) * 0.05;
      return {
        ParamAngleX: clampRange(headX, -30, 30),
        ParamAngleY: clampRange(headY, -30, 30),
        ParamAngleZ: clampRange(headZ, -30, 30),
        ParamBodyAngleX: clampRange(-2.2 + Math.sin(t * 0.51) * 1.6 + Math.cos(t * 0.51 * SQRT2) * 0.6, -15, 15),
        ParamBodyAngleY: clampRange(Math.sin(t * 0.72 * PHI) * 0.75, -10, 10),
        ParamBodyAngleZ: clampRange(-2.0 + Math.cos(t * 0.56) * 1.1, -12, 12),
        ParamEyeBallX: clampRange(gazeDriftX, -1, 1),
        ParamEyeBallY: clampRange(gazeDriftY, -1, 1),
        ParamBrowLY: clampRange(0.16 + Math.sin(t * 0.62) * 0.08, -1, 1),
        ParamBrowRY: clampRange(-0.1 + Math.cos(t * 0.62 * SQRT2) * 0.06, -1, 1),
        ParamBrowLAngle: 0.12,
        ParamBrowRAngle: -0.14,
        ParamBrowLForm: 0.1,
        ParamBrowRForm: -0.08,
      };
    }
    case 'speaking': {
      const headX = Math.sin(t * 1.48) * 4.2 + Math.sin(t * 1.48 * PHI + 0.8) * 1.8;
      const headY = Math.sin(t * 2.15) * 2.6 + Math.cos(t * 2.15 * SQRT2 + 1.2) * 1.1;
      const headZ = Math.cos(t * 1.12) * 2.8 + Math.sin(t * 1.12 * SQRT3 + 0.6) * 1.25;
      const browBeat = 0.16 + Math.sin(t * 2.15) * 0.1 + Math.cos(t * 1.35 * PHI) * 0.06;
      return {
        ParamAngleX: clampRange(headX, -30, 30),
        ParamAngleY: clampRange(headY, -30, 30),
        ParamAngleZ: clampRange(headZ, -30, 30),
        ParamBodyAngleX: clampRange(Math.sin(t * 1.48 - 0.3) * 2.4 + Math.cos(t * 0.85 * SQRT2) * 0.9, -15, 15),
        ParamBodyAngleY: clampRange(1.2 + Math.sin(t * 2.15 - 0.2) * 1.1, -10, 10),
        ParamBodyAngleZ: clampRange(Math.cos(t * 1.12 - 0.25) * 1.7, -12, 12),
        ParamEyeBallX: clampRange(Math.sin(t * 0.95 * SQRT2) * 0.12, -1, 1),
        ParamEyeBallY: clampRange(0.04 + Math.cos(t * 1.15 * PHI) * 0.06, -1, 1),
        ParamBrowLY: clampRange(browBeat, -1, 1),
        ParamBrowRY: clampRange(browBeat * 0.92, -1, 1),
        ParamBrowLForm: clampRange(0.12 + Math.sin(t * 2.15) * 0.08, -1, 1),
        ParamBrowRForm: clampRange(0.12 + Math.sin(t * 2.15) * 0.08, -1, 1),
        ParamArmL: clampRange(Math.sin(t * 1.72) * 0.14 + Math.cos(t * 1.72 * SQRT2) * 0.05, -1, 1),
        ParamArmR: clampRange(Math.sin(t * 1.72 + 0.85) * 0.14 + Math.sin(t * 1.72 * PHI) * 0.05, -1, 1),
      };
    }
    case 'working': {
      const headX = 5.2 + Math.sin(t * 0.91) * 2.4 + Math.cos(t * 0.91 * PHI + 1.1) * 1.05;
      const headY = -6.2 + Math.sin(t * 2.25) * 1.5 + Math.cos(t * 2.25 * SQRT2) * 0.6;
      const headZ = 2.4 + Math.cos(t * 0.77) * 1.4 + Math.sin(t * 0.77 * SQRT3) * 0.65;
      return {
        ParamAngleX: clampRange(headX, -30, 30),
        ParamAngleY: clampRange(headY, -30, 30),
        ParamAngleZ: clampRange(headZ, -30, 30),
        ParamBodyAngleX: clampRange(2.1 + Math.sin(t * 0.91) * 1.1, -15, 15),
        ParamBodyAngleY: clampRange(-1.2 + Math.sin(t * 1.6 * SQRT2) * 0.55, -10, 10),
        ParamEyeBallX: clampRange(0.2 + Math.sin(t * 1.55) * 0.16 + Math.cos(t * 1.55 * PHI) * 0.07, -1, 1),
        ParamEyeBallY: clampRange(-0.28 + Math.sin(t * 1.08) * 0.07 + Math.cos(t * 1.08 * SQRT3) * 0.03, -1, 1),
        ParamBrowLY: clampRange(-0.08 + Math.sin(t * 1.15) * 0.05, -1, 1),
        ParamBrowRY: clampRange(-0.1 + Math.cos(t * 1.15 * SQRT2) * 0.05, -1, 1),
        ParamBrowLAngle: -0.1,
        ParamBrowRAngle: -0.1,
      };
    }
    case 'error':
      return {
        ParamAngleX: clampRange(Math.sin(t * 3.9) * 2.8 + Math.cos(t * 3.9 * SQRT2) * 0.9, -30, 30),
        ParamAngleY: clampRange(-3.4 + Math.sin(t * 1.9 * PHI) * 0.8, -30, 30),
        ParamAngleZ: clampRange(-6.2 + Math.sin(t * 2.05) * 1.35 + Math.cos(t * 2.05 * SQRT3) * 0.55, -30, 30),
        ParamBrowLY: clampRange(-0.24 + Math.sin(t * 2.4) * 0.05, -1, 1),
        ParamBrowRY: clampRange(-0.24 - Math.cos(t * 2.4 * SQRT2) * 0.05, -1, 1),
        ParamBrowLAngle: -0.35,
        ParamBrowRAngle: -0.35,
        ParamEyeBallX: clampRange(Math.sin(t * 1.7 * PHI) * 0.14, -1, 1),
        ParamEyeBallY: clampRange(-0.12 + Math.cos(t * 2.1) * 0.05, -1, 1),
      };
  }
}
