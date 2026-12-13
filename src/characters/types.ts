import type { Creator } from './creator';
import type { Live2DPartMeta, ParamValues } from '../types/live2d';

declare const CHARACTER_ID_BRAND: unique symbol;

/** Branded character identifier created exclusively by the pack registry boundary. */
export type CharacterId = string & { readonly [CHARACTER_ID_BRAND]: true };

export type PackLocale = 'zh-CN' | 'zh-TW' | 'en' | 'ja' | 'ko';

export interface CharacterPackCopy {
  name: string;
  studioTitle: string;
  tagline: string;
  featureHint: string;
  keywords: string;
}

export interface EyeGazeConfig {
  irisX: number;
  irisUpY: number;
  irisDownY: number;
  pupilX: number;
  pupilUpY: number;
  pupilDownY: number;
  highlightMainX: number;
  highlightMainY: number;
  highlightSubX: number;
  highlightSubY: number;
}

export interface CharacterRenderConfig {
  bangsShadow: {
    alpha: number;
    offsetY: number;
  };
  eyeGaze?: EyeGazeConfig;
}

export interface CharacterAvatarConfig {
  candidates: readonly string[];
  badgeStyle: 'icon' | 'portrait';
}

export type PropAttachAnchor = 'head' | 'head_float' | 'hand_R' | 'hand_L' | 'shoulder_R' | 'shoulder_L';

export interface CharacterPropSpec {
  readonly id: string;
  readonly icon: string;
  readonly attach: PropAttachAnchor;
  readonly label: Partial<Record<PackLocale, string>> & {
    readonly 'zh-CN': string;
    readonly en: string;
  };
  readonly keywords: string;
}

export interface CharacterExpressionSpec {
  readonly id: string;
  readonly accent: string;
  readonly label: Partial<Record<PackLocale, string>> & {
    readonly 'zh-CN': string;
    readonly en: string;
  };
  readonly description?: string;
  readonly params: Partial<ParamValues>;
  /** Overlay part IDs (e.g. `fx_blush`, `fx_shock`) activated while this expression is selected. */
  readonly fxParts?: readonly string[];
  /** Optional overlay part ID that can be toggled independently while this expression is active. */
  readonly toggleFxPart?: string;
}

export interface CharacterPoseSpec {
  readonly id: string;
  /** Active pose part ID (`null` for the default rig arms). */
  readonly partId: string | null;
  /** Default arm part IDs hidden whenever this pose is active (e.g. `['arm_R', 'arm_L']`). */
  readonly hideParts?: readonly string[];
  readonly label: Partial<Record<PackLocale, string>> & {
    readonly 'zh-CN': string;
    readonly en: string;
  };
}

export interface CharacterRemoteSource {
  readonly repoSpec: string;
  readonly repoUrl: string;
  readonly author: string;
  readonly assetBaseUrl: string;
  readonly fallbackAssetBaseUrl?: string;
}

export interface CharacterPack {
  readonly schema: 1;
  readonly creator?: Creator;
  readonly id: CharacterId;
  readonly order: number;
  readonly disabled?: boolean;
  /** Optional picker collection (e.g. `ai-girls`); packs without one are top-bar capsules. */
  readonly collection?: string;
  readonly accent: string;
  readonly assetBase: string;
  readonly rigUrl: string;
  readonly avatar: CharacterAvatarConfig;
  readonly render: CharacterRenderConfig;
  readonly props: readonly CharacterPropSpec[];
  readonly expressions?: readonly CharacterExpressionSpec[];
  readonly poses?: readonly CharacterPoseSpec[];
  readonly license: string;
  readonly i18n: Partial<Record<PackLocale, CharacterPackCopy>> & {
    readonly 'zh-CN': CharacterPackCopy;
    readonly en: CharacterPackCopy;
  };
  readonly remoteSource?: CharacterRemoteSource;
}

/** Capabilities derived purely from a loaded rig's parts — never hardcoded per character. */
export interface RigCapabilities {
  readonly ledGlow: boolean;
  readonly whaleTail: boolean;
  readonly headFins: boolean;
  readonly catEars: boolean;
  readonly starryEyes: boolean;
  /** Torso layers carry a chest region that the local bust mesh-deform field can drive. */
  readonly bust: boolean;
}

/**
 * Resolved bust (chest) region in canvas pixels for the local mesh-deformation field.
 * `left` / `right` follow the character's own sides (same convention as eyeLCenter / eyeRCenter).
 */
export interface RigBustConfig {
  readonly left: readonly [number, number];
  readonly right: readonly [number, number];
  /** Elliptical influence radius [rx, ry] in pixels; the field falls to exactly zero at the rim. */
  readonly radius: readonly [number, number];
  /** Per-rig motion multiplier (flat chest ≈ 0.4, full ≈ 1.0). */
  readonly amount: number;
  /** True when the rig author placed the anchors; false when estimated from face landmarks. */
  readonly explicit: boolean;
}

/** Normalized schema-2 RigManifest with guaranteed pixel-space anchors and part pivots. */
export interface ParsedRigManifest {
  readonly schema: 2;
  readonly packId: CharacterId;
  readonly contentHash: string;
  readonly modelName: string;
  readonly version: string;
  readonly canvasWidth: number;
  readonly canvasHeight: number;
  readonly headPivot: readonly [number, number];
  readonly neckPivot: readonly [number, number];
  readonly hipPivot?: readonly [number, number];
  readonly floorY?: number;
  readonly eyeLCenter: readonly [number, number];
  readonly eyeRCenter: readonly [number, number];
  readonly mouthCenter: readonly [number, number];
  readonly parts: Live2DPartMeta[];
  readonly bust: RigBustConfig | null;
  readonly capabilities: RigCapabilities;
}
