import type { ParamValues } from '../types/live2d';

export interface FukkiretaConfig {
  enabled: boolean;
  /** Tempo in beats per minute (default 150 BPM, range 90–180). */
  bpm: number;
  /** Motion amplitude multiplier (default 1.0, range 0.25–1.5). */
  intensity: number;
}

export interface FukkiretaFrame {
  readonly active: boolean;
  readonly blend: number;
  readonly phase: number;
  readonly angleX: number;
  readonly angleY: number;
  readonly angleZ: number;
  readonly bodyAngleX: number;
  readonly bodyAngleY: number;
  readonly bodyAngleZ: number;
  readonly armL: number;
  readonly armR: number;
  readonly eyeSmile: number;
  readonly eyeOpen: number;
  readonly mouthForm: number;
  readonly mouthOpen: number;
  readonly cheek: number;
  readonly impulseX: number;
  readonly impulseY: number;
}

export const DEFAULT_FUKKIRETA_CONFIG: Readonly<FukkiretaConfig> = Object.freeze({
  enabled: false,
  bpm: 150,
  intensity: 1.0,
});

const BLEND_IN_SEC = 0.3;
const BLEND_OUT_SEC = 0.4;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep01(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

/**
 * Pure-math rhythmic Fukkireta (おちゃめ機能) dance generator:
 * - 1x frequency snappy cubic-eased left/right sway (Head Roll Z ±20.5°, Yaw X ±12°, Body X/Z lean)
 * - 2x frequency double-time U-bounce (dips down across center, bounces upward at left & right peaks)
 * - Physics3 lateral & vertical follow-through impulses for bob hair, bangs, ahoge, and pleated skirt
 * - Smooth 0.3s ease-in / 0.4s ease-out envelope so toggling never snaps or breaks tracking
 */
export class FukkiretaDanceEngine {
  private config: FukkiretaConfig = { ...DEFAULT_FUKKIRETA_CONFIG };
  private rawBlend = 0;
  private phase = 0;

  public setConfig(patch: Partial<FukkiretaConfig>): void {
    if (typeof patch.enabled === 'boolean') {
      this.config.enabled = patch.enabled;
    }
    if (typeof patch.bpm === 'number' && Number.isFinite(patch.bpm)) {
      this.config.bpm = clamp(Math.round(patch.bpm), 90, 180);
    }
    if (typeof patch.intensity === 'number' && Number.isFinite(patch.intensity)) {
      this.config.intensity = clamp(patch.intensity, 0.25, 1.5);
    }
  }

  public getConfig(): FukkiretaConfig {
    return { ...this.config };
  }

  public reset(): void {
    this.config.enabled = false;
    this.rawBlend = 0;
    this.phase = 0;
  }

  public isActive(): boolean {
    return this.config.enabled || this.rawBlend > 1e-4;
  }

  public step(dtSec: number): FukkiretaFrame {
    const dt = clamp(Number.isFinite(dtSec) ? dtSec : 0, 0, 0.05);

    if (this.config.enabled) {
      this.rawBlend = Math.min(1, this.rawBlend + dt / BLEND_IN_SEC);
    } else {
      this.rawBlend = Math.max(0, this.rawBlend - dt / BLEND_OUT_SEC);
    }

    const blend = smoothstep01(this.rawBlend);
    if (blend <= 1e-4) {
      this.phase = 0;
      return {
        active: false,
        blend: 0,
        phase: 0,
        angleX: 0,
        angleY: 0,
        angleZ: 0,
        bodyAngleX: 0,
        bodyAngleY: 0,
        bodyAngleZ: 0,
        armL: 0,
        armR: 0,
        eyeSmile: 0,
        eyeOpen: 1,
        mouthForm: 0,
        mouthOpen: 0,
        cheek: 0,
        impulseX: 0,
        impulseY: 0,
      };
    }

    // 1 beat = π radians (left peak at +π/2, center dip at π, right peak at 3π/2, center dip at 2π)
    const omega = (this.config.bpm / 60) * Math.PI;
    this.phase = (this.phase + dt * omega) % (Math.PI * 2);

    const s = Math.sin(this.phase);
    const c = Math.cos(this.phase);
    // Snappy cubic-eased odd-symmetric sway: faster whip across center, smooth hang at ±1 peaks
    const sway = s * (1.26 - 0.26 * s * s);
    // Double-time U-bounce: -1 at center crossing (0, π), +1 at left & right peaks (π/2, 3π/2)
    const uBounce = -Math.cos(2 * this.phase);

    const amp = blend * this.config.intensity;

    const angleZ = sway * 20.5 * amp;
    const angleX = sway * 12.0 * amp;
    const angleY = (uBounce * 7.5 + 1.8) * amp;

    const bodyAngleZ = sway * 8.0 * amp;
    const bodyAngleX = sway * 6.5 * amp;
    const bodyAngleY = uBounce * 6.5 * amp;

    const armL = sway * 0.32 * amp;
    const armR = -sway * 0.32 * amp;

    // Physics3 follow-through: lateral swing acceleration + center-crossing whip + double-time bounce
    const impulseX = clamp((-sway * 0.78 - c * 0.36) * amp, -1.35, 1.35);
    const impulseY = clamp((Math.cos(2 * this.phase) * 0.58) * amp, -1.2, 1.2);

    // Cheerful Happy eye-smile & open singing smile
    const eyeSmile = 0.82;
    const eyeOpen = clamp(0.92 - Math.max(0, uBounce) * 0.16, 0.72, 1.0);
    const mouthForm = 0.96;
    const mouthOpen = 0.44 + (uBounce * 0.5 + 0.5) * 0.28;
    const cheek = 0.82;

    return {
      active: true,
      blend,
      phase: this.phase,
      angleX,
      angleY,
      angleZ,
      bodyAngleX,
      bodyAngleY,
      bodyAngleZ,
      armL,
      armR,
      eyeSmile,
      eyeOpen,
      mouthForm,
      mouthOpen,
      cheek,
      impulseX,
      impulseY,
    };
  }
}

/**
 * Blends a FukkiretaFrame onto live working parameters cleanly:
 * - Additive head & body sway/bounce (respecting tracking bounds)
 * - Smoothly blends cheerful Happy eye-smile & open smile while letting active audio/mic lip-sync override mouth openness
 */
export function applyFukkiretaToParams(
  working: ParamValues,
  frame: FukkiretaFrame,
  audioLipSyncOverride: boolean
): void {
  if (!frame.active || frame.blend <= 1e-4) return;
  const b = frame.blend;

  working.ParamAngleX = clamp(working.ParamAngleX + frame.angleX, -30, 30);
  working.ParamAngleY = clamp(working.ParamAngleY + frame.angleY, -30, 30);
  working.ParamAngleZ = clamp(working.ParamAngleZ + frame.angleZ, -30, 30);
  working.ParamBodyAngleX = clamp(working.ParamBodyAngleX + frame.bodyAngleX, -15, 15);
  working.ParamBodyAngleY = clamp(working.ParamBodyAngleY + frame.bodyAngleY, -10, 10);
  working.ParamBodyAngleZ = clamp(working.ParamBodyAngleZ + frame.bodyAngleZ, -15, 15);
  working.ParamArmL = clamp(working.ParamArmL + frame.armL, -1, 1);
  working.ParamArmR = clamp(working.ParamArmR + frame.armR, -1, 1);

  working.ParamEyeLSmile = working.ParamEyeLSmile + (frame.eyeSmile - working.ParamEyeLSmile) * b;
  working.ParamEyeRSmile = working.ParamEyeRSmile + (frame.eyeSmile - working.ParamEyeRSmile) * b;
  working.ParamEyeLOpen = working.ParamEyeLOpen + (frame.eyeOpen - working.ParamEyeLOpen) * b;
  working.ParamEyeROpen = working.ParamEyeROpen + (frame.eyeOpen - working.ParamEyeROpen) * b;
  working.ParamCheek = working.ParamCheek + (frame.cheek - working.ParamCheek) * b;
  working.ParamMouthForm = working.ParamMouthForm + (frame.mouthForm - working.ParamMouthForm) * b;

  if (!audioLipSyncOverride) {
    working.ParamMouthOpenY = working.ParamMouthOpenY + (frame.mouthOpen - working.ParamMouthOpenY) * b;
  }
}
