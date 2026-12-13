/**
 * C1-continuous 2nd-order anatomical vowel coarticulation engine.
 *
 * Replaces 1st-order exponential snapping with decoupled jaw/lip spring-damper
 * dynamics, subtle rounded-transition arc coupling, and lookahead viseme
 * anticipation so AIUEO lip-sync and vowel presets glide naturally.
 */

import type { Viseme, VisemeTimeline } from './viseme.ts';

export interface VowelMouthShape {
  open: number;
  form: number;
  funnel: number;
  pucker: number;
  mouthX?: number;
}

export interface VowelStepOptions {
  /** Multiplier for spring natural frequencies (0.3..1.8, default 1.0). */
  speedScale?: number;
  /** Faster jaw release when returning to silence / REST. */
  isSilenceRelease?: boolean;
}

export interface CoarticulatedVisemeSample extends VowelMouthShape {
  viseme: Viseme;
  energy: number;
  isSilence: boolean;
}

export const OVERHAULED_VISEME_SHAPES: Record<Viseme, VowelMouthShape> = {
  REST: { open: 0, form: 0.25, funnel: 0, pucker: 0 },
  A: { open: 0.94, form: 0.28, funnel: 0.14, pucker: 0.0 },
  I: { open: 0.28, form: 1.0, funnel: 0.0, pucker: 0.0 },
  U: { open: 0.34, form: -0.68, funnel: 0.42, pucker: 0.96 },
  E: { open: 0.58, form: 0.72, funnel: 0.06, pucker: 0.0 },
  O: { open: 0.78, form: -0.48, funnel: 0.96, pucker: 0.42 },
};

interface InternalMouthState {
  open: number;
  form: number;
  funnel: number;
  pucker: number;
  mouthX: number;
}

const JAW_OPEN_OMEGA = 26;
const JAW_OPEN_ZETA = 0.92;
const JAW_CLOSE_OMEGA = 18;
const JAW_CLOSE_ZETA = 1.0;
const JAW_SILENCE_OMEGA = 24;
const JAW_SILENCE_ZETA = 1.0;

const LIP_OMEGA = 20;
const LIP_ZETA = 0.98;

const MAX_DT_SEC = 0.1;
const MAX_SUBSTEP_SEC = 1 / 120;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function safeFinite(v: number | undefined, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

function sanitizeShape(
  shape: Partial<VowelMouthShape> | null | undefined,
  fallback: InternalMouthState
): InternalMouthState {
  return {
    open: clamp(safeFinite(shape?.open, fallback.open), 0, 1),
    form: clamp(safeFinite(shape?.form, fallback.form), -1, 1),
    funnel: clamp(safeFinite(shape?.funnel, fallback.funnel), 0, 1),
    pucker: clamp(safeFinite(shape?.pucker, fallback.pucker), 0, 1),
    mouthX: clamp(safeFinite(shape?.mouthX, fallback.mouthX), -1, 1),
  };
}

function restState(): InternalMouthState {
  return {
    open: OVERHAULED_VISEME_SHAPES.REST.open,
    form: OVERHAULED_VISEME_SHAPES.REST.form,
    funnel: OVERHAULED_VISEME_SHAPES.REST.funnel,
    pucker: OVERHAULED_VISEME_SHAPES.REST.pucker,
    mouthX: 0,
  };
}

/**
 * Exact analytical 2nd-order damped harmonic oscillator step.
 * Unconditionally stable and C1-continuous across arbitrary timesteps.
 */
function stepSpringChannel(
  pos: number,
  vel: number,
  target: number,
  omega: number,
  zeta: number,
  dt: number,
  lo: number,
  hi: number
): [number, number] {
  const dx = pos - target;
  let nextDx: number;
  let nextVel: number;

  if (Math.abs(zeta - 1) < 1e-4) {
    const expTerm = Math.exp(-omega * dt);
    const c = vel + omega * dx;
    nextDx = (dx + c * dt) * expTerm;
    nextVel = (vel - c * omega * dt) * expTerm;
  } else if (zeta < 1) {
    const wd = omega * Math.sqrt(Math.max(1e-8, 1 - zeta * zeta));
    const expTerm = Math.exp(-zeta * omega * dt);
    const cosTerm = Math.cos(wd * dt);
    const sinTerm = Math.sin(wd * dt);
    const a = dx;
    const b = (vel + zeta * omega * dx) / wd;
    nextDx = expTerm * (a * cosTerm + b * sinTerm);
    nextVel = expTerm * ((b * wd - zeta * omega * a) * cosTerm - (a * wd + zeta * omega * b) * sinTerm);
  } else {
    const sqrtTerm = Math.sqrt(zeta * zeta - 1);
    const r1 = -omega * (zeta - sqrtTerm);
    const r2 = -omega * (zeta + sqrtTerm);
    const denom = r2 - r1;
    const c2 = Math.abs(denom) > 1e-8 ? (vel - r1 * dx) / denom : 0;
    const c1 = dx - c2;
    const e1 = Math.exp(r1 * dt);
    const e2 = Math.exp(r2 * dt);
    nextDx = c1 * e1 + c2 * e2;
    nextVel = c1 * r1 * e1 + c2 * r2 * e2;
  }

  let nextPos = target + nextDx;
  if (!Number.isFinite(nextPos) || !Number.isFinite(nextVel)) {
    return [clamp(target, lo, hi), 0];
  }

  if (nextPos < lo) {
    nextPos = lo;
    if (nextVel < 0) nextVel = 0;
  } else if (nextPos > hi) {
    nextPos = hi;
    if (nextVel > 0) nextVel = 0;
  }

  return [nextPos, nextVel];
}

export class VowelCoarticulator {
  private pos: InternalMouthState;
  private vel: InternalMouthState;
  private target: InternalMouthState;

  constructor(initial?: Partial<VowelMouthShape>) {
    const base = restState();
    this.pos = sanitizeShape(initial, base);
    this.target = { ...this.pos };
    this.vel = { open: 0, form: 0, funnel: 0, pucker: 0, mouthX: 0 };
  }

  public setTarget(shape: VowelMouthShape): void {
    this.target = sanitizeShape(shape, this.target);
  }

  public getTarget(): VowelMouthShape {
    return { ...this.target };
  }

  public getCurrent(): VowelMouthShape {
    return { ...this.pos };
  }

  public getVelocity(): VowelMouthShape {
    return { ...this.vel };
  }

  public reset(shape?: Partial<VowelMouthShape>): void {
    const base = restState();
    this.pos = sanitizeShape(shape, base);
    this.target = { ...this.pos };
    this.vel = { open: 0, form: 0, funnel: 0, pucker: 0, mouthX: 0 };
  }

  public isSettled(posEps = 0.002, velEps = 0.01): boolean {
    const p = this.pos;
    const v = this.vel;
    const t = this.target;
    return (
      Math.abs(p.open - t.open) <= posEps &&
      Math.abs(p.form - t.form) <= posEps &&
      Math.abs(p.funnel - t.funnel) <= posEps &&
      Math.abs(p.pucker - t.pucker) <= posEps &&
      Math.abs(p.mouthX - t.mouthX) <= posEps &&
      Math.abs(v.open) <= velEps &&
      Math.abs(v.form) <= velEps &&
      Math.abs(v.funnel) <= velEps &&
      Math.abs(v.pucker) <= velEps &&
      Math.abs(v.mouthX) <= velEps
    );
  }

  public step(
    target: VowelMouthShape | null | undefined,
    dtSec: number,
    opts?: VowelStepOptions
  ): VowelMouthShape {
    if (target) {
      this.target = sanitizeShape(target, this.target);
    }

    if (!Number.isFinite(dtSec) || dtSec <= 0) {
      return { ...this.pos };
    }

    const clampedDt = clamp(dtSec, 0, MAX_DT_SEC);
    const speedScale = clamp(safeFinite(opts?.speedScale, 1), 0.3, 1.8);
    const isSilenceRelease = Boolean(opts?.isSilenceRelease);

    const substeps = Math.max(1, Math.ceil(clampedDt / MAX_SUBSTEP_SEC));
    const subDt = clampedDt / substeps;

    const lipOmega = LIP_OMEGA * speedScale;

    for (let i = 0; i < substeps; i++) {
      // Subtle arc coupling: during wide spread <-> rounded transitions (A<->U, I<->O),
      // temporarily support funnel rounding so the mouth glides through a curved intermediate
      // instead of collapsing flat. Vanishes to 0 as form converges to target.form.
      const formDelta = Math.abs(this.target.form - this.pos.form);
      const roundActivity = Math.max(
        this.target.funnel,
        this.target.pucker,
        this.pos.funnel,
        this.pos.pucker
      );
      const arc = clamp(formDelta / 1.4, 0, 1) * clamp((roundActivity - 0.15) / 0.85, 0, 1);

      const effOpenTarget =
        this.target.open > 0.05
          ? clamp(this.target.open + 0.04 * arc * (1 - Math.abs(this.target.open - 0.5)), 0, 1)
          : this.target.open;
      const effFunnelTarget = clamp(this.target.funnel + 0.18 * arc, 0, 1);

      const isOpening = effOpenTarget > this.pos.open + 1e-4;
      const jawOmega = isOpening
        ? JAW_OPEN_OMEGA * speedScale
        : (isSilenceRelease ? JAW_SILENCE_OMEGA : JAW_CLOSE_OMEGA) * speedScale;
      const jawZeta = isOpening
        ? JAW_OPEN_ZETA
        : isSilenceRelease
          ? JAW_SILENCE_ZETA
          : JAW_CLOSE_ZETA;

      [this.pos.open, this.vel.open] = stepSpringChannel(
        this.pos.open,
        this.vel.open,
        effOpenTarget,
        jawOmega,
        jawZeta,
        subDt,
        0,
        1
      );

      [this.pos.form, this.vel.form] = stepSpringChannel(
        this.pos.form,
        this.vel.form,
        this.target.form,
        lipOmega,
        LIP_ZETA,
        subDt,
        -1,
        1
      );

      [this.pos.funnel, this.vel.funnel] = stepSpringChannel(
        this.pos.funnel,
        this.vel.funnel,
        effFunnelTarget,
        lipOmega,
        LIP_ZETA,
        subDt,
        0,
        1
      );

      [this.pos.pucker, this.vel.pucker] = stepSpringChannel(
        this.pos.pucker,
        this.vel.pucker,
        this.target.pucker,
        lipOmega,
        LIP_ZETA,
        subDt,
        0,
        1
      );

      [this.pos.mouthX, this.vel.mouthX] = stepSpringChannel(
        this.pos.mouthX,
        this.vel.mouthX,
        this.target.mouthX,
        lipOmega,
        LIP_ZETA,
        subDt,
        -1,
        1
      );
    }

    return { ...this.pos };
  }
}

function isRoundedViseme(v: Viseme): boolean {
  return v === 'O' || v === 'U';
}

function isSpreadViseme(v: Viseme): boolean {
  return v === 'I' || v === 'E';
}

function lipAnticipationMax(v: Viseme): number {
  if (isRoundedViseme(v)) return 0.55;
  if (isSpreadViseme(v)) return 0.45;
  return 0.38;
}

const JAW_ANTICIPATION_MAX = 0.28;

function findSegmentIndexAt(timeline: VisemeTimeline, ms: number): number {
  const segs = timeline.segments;
  if (segs.length === 0) return -1;
  let lo = 0;
  let hi = segs.length - 1;
  let ans = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (segs[mid].startMs <= ms) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

/**
 * Samples a viseme timeline with anticipatory lip coarticulation and rapid-vowel
 * softening while preserving bilabial (b/p/m) closure dips.
 */
export function sampleCoarticulatedViseme(
  timeline: VisemeTimeline,
  elapsedMs: number,
  lookaheadMs = 45
): CoarticulatedVisemeSample {
  const rest = OVERHAULED_VISEME_SHAPES.REST;
  if (!timeline || timeline.segments.length === 0 || !Number.isFinite(elapsedMs)) {
    return { ...rest, mouthX: 0, viseme: 'REST', energy: 0, isSilence: true };
  }

  const safeLookahead = clamp(safeFinite(lookaheadMs, 45), 0, 150);
  const segs = timeline.segments;

  if (elapsedMs < 0) {
    const first = segs[0];
    const timeToFirst = first.startMs - elapsedMs;
    if (first.viseme !== 'REST' && safeLookahead > 0 && timeToFirst <= safeLookahead) {
      const u = smoothstep(1 - timeToFirst / safeLookahead);
      const nextShape = OVERHAULED_VISEME_SHAPES[first.viseme];
      const w = lipAnticipationMax(first.viseme) * u;
      return {
        open: 0,
        form: lerp(rest.form, nextShape.form, w),
        funnel: lerp(rest.funnel, nextShape.funnel, w),
        pucker: lerp(rest.pucker, nextShape.pucker, w),
        mouthX: 0,
        viseme: 'REST',
        energy: 0,
        isSilence: true,
      };
    }
    return { ...rest, mouthX: 0, viseme: 'REST', energy: 0, isSilence: true };
  }

  if (timeline.totalMs > 0 && elapsedMs >= timeline.totalMs) {
    return { ...rest, mouthX: 0, viseme: 'REST', energy: 0, isSilence: true };
  }

  const idx = findSegmentIndexAt(timeline, elapsedMs);
  if (idx < 0) {
    return { ...rest, mouthX: 0, viseme: 'REST', energy: 0, isSilence: true };
  }

  const cur = segs[idx];
  const prev = idx > 0 ? segs[idx - 1] : null;
  const next = idx + 1 < segs.length ? segs[idx + 1] : null;

  const base = OVERHAULED_VISEME_SHAPES[cur.viseme];
  let open = base.open;
  let form = base.form;
  let funnel = base.funnel;
  let pucker = base.pucker;

  const timeSinceStart = Math.max(0, elapsedMs - cur.startMs);
  const timeToNext = Math.max(0, cur.startMs + cur.durMs - elapsedMs);

  // Bilabial dip / REST segment: preserve jaw closure (open = 0) while allowing
  // anticipatory lip rounding/spread right before the upcoming vowel.
  if (cur.viseme === 'REST') {
    if (next && next.viseme !== 'REST' && safeLookahead > 0) {
      const effLookahead = Math.min(safeLookahead, Math.max(10, cur.durMs));
      if (timeToNext <= effLookahead) {
        const u = smoothstep(1 - timeToNext / effLookahead);
        const nextShape = OVERHAULED_VISEME_SHAPES[next.viseme];
        const lipWeight = (isRoundedViseme(next.viseme) ? 0.65 : 0.45) * u;
        form = lerp(form, nextShape.form, lipWeight);
        funnel = lerp(funnel, nextShape.funnel, lipWeight);
        pucker = lerp(pucker, nextShape.pucker, lipWeight);
      }
    }
    return {
      open: 0,
      form: clamp(form, -1, 1),
      funnel: clamp(funnel, 0, 1),
      pucker: clamp(pucker, 0, 1),
      mouthX: 0,
      viseme: 'REST',
      energy: 0,
      isSilence: true,
    };
  }

  // Soften rapid consecutive vowel transitions (short unstressed vowels between two vowels)
  if (cur.durMs < 90 && prev && prev.viseme !== 'REST' && next && next.viseme !== 'REST') {
    const prevShape = OVERHAULED_VISEME_SHAPES[prev.viseme];
    const nextShape = OVERHAULED_VISEME_SHAPES[next.viseme];
    const midOpen = (prevShape.open + nextShape.open) * 0.5;
    const midForm = (prevShape.form + nextShape.form) * 0.5;
    const midFunnel = (prevShape.funnel + nextShape.funnel) * 0.5;
    const midPucker = (prevShape.pucker + nextShape.pucker) * 0.5;
    const soften = 0.16 * clamp((90 - cur.durMs) / 50, 0, 1);
    open = lerp(open, midOpen, soften);
    form = lerp(form, midForm, soften);
    funnel = lerp(funnel, midFunnel, soften);
    pucker = lerp(pucker, midPucker, soften);
  }

  // Smooth carry-in from previous vowel to match preceding lookahead across the boundary
  if (prev && prev.viseme !== 'REST' && prev.viseme !== cur.viseme) {
    const carryMs = Math.min(32, Math.max(8, cur.durMs * 0.38));
    if (timeSinceStart < carryMs) {
      const prevShape = OVERHAULED_VISEME_SHAPES[prev.viseme];
      const u = 1 - smoothstep(timeSinceStart / carryMs);
      const lipCarry = (1 - lipAnticipationMax(cur.viseme)) * u;
      const jawCarry = (1 - JAW_ANTICIPATION_MAX) * u;
      open = lerp(open, prevShape.open, jawCarry);
      form = lerp(form, prevShape.form, lipCarry);
      funnel = lerp(funnel, prevShape.funnel, lipCarry);
      pucker = lerp(pucker, prevShape.pucker, lipCarry);
    }
  }

  // Lookahead anticipation toward next segment
  if (next && next.viseme !== cur.viseme && safeLookahead > 0) {
    if (next.viseme !== 'REST') {
      const effLookahead = Math.min(safeLookahead, Math.max(12, cur.durMs * 0.75));
      if (timeToNext <= effLookahead) {
        const nextShape = OVERHAULED_VISEME_SHAPES[next.viseme];
        const u = smoothstep(1 - timeToNext / effLookahead);
        const lipWeight = lipAnticipationMax(next.viseme) * u;
        const jawWeight = JAW_ANTICIPATION_MAX * u;
        open = lerp(open, nextShape.open, jawWeight);
        form = lerp(form, nextShape.form, lipWeight);
        funnel = lerp(funnel, nextShape.funnel, lipWeight);
        pucker = lerp(pucker, nextShape.pucker, lipWeight);
      }
    } else {
      // Approaching a REST or bilabial dip: begin gentle jaw close without smearing the dip
      const effClose = Math.min(safeLookahead * 0.55, cur.durMs * 0.3);
      if (effClose > 0 && timeToNext <= effClose) {
        const u = smoothstep(1 - timeToNext / effClose);
        open = lerp(open, 0, 0.32 * u);
      }
    }
  }

  return {
    open: clamp(open, 0, 1),
    form: clamp(form, -1, 1),
    funnel: clamp(funnel, 0, 1),
    pucker: clamp(pucker, 0, 1),
    mouthX: 0,
    viseme: cur.viseme,
    energy: clamp(open * 0.88, 0, 1),
    isSilence: false,
  };
}
