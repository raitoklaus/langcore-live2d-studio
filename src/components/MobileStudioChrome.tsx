import React, { useLayoutEffect, useRef, useState } from 'react';
import {
  Bot,
  Compass,
  Crosshair,
  Ellipsis,
  Eye,
  FlipHorizontal2,
  Gem,
  WandSparkles,
  Hand,
  Layers,
  Maximize2,
  Mic,
  MicOff,
  RotateCcw,
  Undo2,
  Redo2,
  Shield,
  Shirt,
  Sliders,
  SlidersHorizontal,
  Smile,
  Sparkles,
  UserRound,
  Video,
  VideoOff,
  Volume2,
  Wind,
  X,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { SAR_CARD_COPY } from '../sarCard/sarCardI18n';
import {
  VOWEL_PRESETS,
  type CharacterId,
  type FaceTrackingConfig,
  type ParamGroupId,
  type ParamId,
  type ParamValues,
  type PhysicsConfig,
  type RigCapabilities,
  type RigManifest,
  type TrackingMode,
  type TrackingTelemetry,
  type VowelPreset,
} from '../types/live2d';
import type {
  CharacterExpressionSpec,
  CharacterPoseSpec,
  CharacterPropSpec,
  CharacterTransformSpec,
} from '../characters/types';
import {
  resolveExpressionLabel,
  resolvePoseLabel,
  resolvePropLabel,
  resolveTransformLabel,
} from '../characters/registry';
import { formatExpressionLabel, listExpressionPresets } from '../characters/expressions';
import { MOTION_CLIPS, resolveMotionClipLabel, type MotionClipSpec } from '../engine/motionClips';
import type { ActiveNeuroMood, NeuroLiveConfig, NeuroMood } from '../engine/neuroLiveEngine';
import type { ScreenVisionController } from '../hooks/useScreenVision';
import { countWornOutfitAccessories } from '../characters/outfitAccessories';
import { CharacterSwitcher } from './CharacterSwitcher';
import { useStudioExtras } from './studioI18nExtras';
import { filterParamDefinitionsForCapabilities } from './studioPanelModel';
import { StudioSlider } from './StudioSlider';
import { HeadDirectionPad } from './HeadDirectionPad';
import type { HeadAngles } from './headDirections';
import { SpeechPanel, useSpeechDict } from './SpeechPanel';
import { useI18n } from '../i18n/translations';
import { Head9AxisToggle, LayerEditor, PhysicsEditor } from './StudioEditors';
import { LanguageSwitcher } from './LanguageSwitcher';
import { BrandLink } from './BrandLinkWithGuide';
import { WorkshopShelf } from './WorkshopShelf';

export type MobileSheetId =
  | 'expr'
  | 'tracking'
  | 'speech'
  | 'params'
  | 'parts'
  | 'physics'
  | null;

interface MobileStudioChromeProps {
  activeCharacterId: CharacterId;
  onSelectCharacter: (id: CharacterId) => void;
  characterLoading?: boolean;
  capabilities: RigCapabilities;
  head9AxisEnabled: boolean;
  onToggleHead9Axis: () => void;
  revealGroup?: ParamGroupId;
  characterProps: readonly CharacterPropSpec[];
  onToggleProp: (propId: string) => void;
  onToggleAllProps: (visible: boolean) => void;
  outfitAccessoryIds: readonly string[];
  onToggleOutfitAccessories: () => void;
  auxiliaryOpen: boolean;
  activeSheet: MobileSheetId;
  onChangeSheet: (sheet: MobileSheetId) => void;
  trackingMode: TrackingMode;
  onChangeMode: (mode: TrackingMode) => void;
  cursorEyesOnly?: boolean;
  onToggleCursorEyesOnly?: () => void;
  gyroActive?: boolean;
  onResetView: () => void;
  isBustUpView?: boolean;
  onToggleBustUpView?: () => void;
  neuroConfig?: NeuroLiveConfig;
  activeNeuroMood?: ActiveNeuroMood;
  onChangeNeuroConfig?: (patch: Partial<NeuroLiveConfig>) => void;
  screenVision?: ScreenVisionController;
  quickActions: React.ReactNode;
  onOpenTools: () => void;
  holoCardOpen?: boolean;
  onToggleHoloCard?: () => void;
  sarCardOpen?: boolean;
  onToggleSarCard?: () => void;
  // Expressions & vowels
  activeExpressionId: string;
  onSelectExpression: (id: string) => void;
  characterExpressions?: readonly CharacterExpressionSpec[];
  extraExpressions?: readonly CharacterExpressionSpec[];
  transformSpec?: CharacterTransformSpec;
  onTransform?: () => void;
  onToggleExpressionFx?: (partId: string) => void;
  characterPoses?: readonly CharacterPoseSpec[];
  activePoseId?: string;
  onSelectPose?: (poseId: string) => void;
  activeMotionId?: MotionClipSpec['id'] | null;
  onPlayMotion?: (clipId: MotionClipSpec['id']) => void;
  activeVowelId: VowelPreset['id'] | null;
  onSelectVowel: (vowel: VowelPreset) => void;
  // Face tracking
  trackingConfig: FaceTrackingConfig;
  onChangeTrackingConfig: (patch: Partial<FaceTrackingConfig>) => void;
  telemetry: TrackingTelemetry;
  webcamActive?: boolean;
  cameraStarting: boolean;
  onToggleCamera: () => void;
  onCalibrate: () => void;
  onToggleAudioLipSync: () => void;
  audioActive: boolean;
  audioStarting: boolean;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  overlayCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  // Inspector (params / parts / physics)
  params: ParamValues;
  onChangeHead?: (angles: HeadAngles) => void;
  onChangeParam: (id: ParamId, value: number) => void;
  onResetParams: () => void;
  onResetParts: () => void;
  onTogglePartGroup: (label: string, partIds: string[], visible: boolean) => void;
  onResetPhysics: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  manifest: RigManifest | null;
  partStates: Record<string, { visible: boolean; opacity: number }>;
  onChangePartState: (id: string, patch: { visible?: boolean; opacity?: number }) => void;
  physicsConfig: PhysicsConfig;
  onChangePhysics: (patch: Partial<PhysicsConfig>) => void;
  onExportRigJson: () => void;
  onExportCubism: () => void;
  cubismExportBusy: boolean;
}

const MODE_ITEMS: Array<{ id: TrackingMode; label: string; icon: React.ReactNode }> = [
  { id: 'cursor', label: '跟随', icon: <Hand className="w-3.5 h-3.5" /> },
  { id: 'gyro', label: '重力', icon: <Compass className="w-3.5 h-3.5" /> },
  { id: 'demo', label: '演示', icon: <Sparkles className="w-3.5 h-3.5" /> },
  { id: 'ai-live', label: 'AI', icon: <Bot className="w-3.5 h-3.5" /> },
  { id: 'webcam', label: '面捕', icon: <Video className="w-3.5 h-3.5" /> },
  { id: 'manual', label: '手动', icon: <SlidersHorizontal className="w-3.5 h-3.5" /> },
];

const NEURO_MOODS: readonly NeuroMood[] = ['auto', 'chatty', 'curious', 'smug', 'hype', 'shy'];


const PARAM_GROUPS: Array<{ id: ParamGroupId; title: string }> = [
  { id: 'head', title: '头部' },
  { id: 'eyes', title: '眼部' },
  { id: 'mouth', title: '口部' },
  { id: 'brows', title: '眉毛' },
  { id: 'body', title: '身体' },
  { id: 'physics', title: '物理' },
];

const DOCK_TABS: Array<{ id: Exclude<MobileSheetId, null>; icon: React.ReactNode }> = [
  { id: 'expr', icon: <Smile className="w-[18px] h-[18px]" /> },
  { id: 'tracking', icon: <Video className="w-[18px] h-[18px]" /> },
  { id: 'speech', icon: <Volume2 className="w-[18px] h-[18px]" /> },
  { id: 'params', icon: <Sliders className="w-[18px] h-[18px]" /> },
  { id: 'parts', icon: <Layers className="w-[18px] h-[18px]" /> },
  { id: 'physics', icon: <Wind className="w-[18px] h-[18px]" /> },
];

export const MobileStudioChrome: React.FC<MobileStudioChromeProps> = React.memo(({
  activeCharacterId,
  onSelectCharacter,
  characterLoading = false,
  capabilities,
  head9AxisEnabled,
  onToggleHead9Axis,
  revealGroup,
  characterProps,
  onToggleProp,
  onToggleAllProps,
  outfitAccessoryIds,
  onToggleOutfitAccessories,
  auxiliaryOpen,
  activeSheet,
  onChangeSheet,
  trackingMode,
  onChangeMode,
  cursorEyesOnly = false,
  onToggleCursorEyesOnly,
  gyroActive = false,
  onResetView,
  isBustUpView = false,
  onToggleBustUpView,
  neuroConfig,
  activeNeuroMood,
  onChangeNeuroConfig,
  screenVision,
  quickActions,
  onOpenTools,
  holoCardOpen = false,
  onToggleHoloCard,
  sarCardOpen = false,
  onToggleSarCard,
  activeExpressionId,
  onSelectExpression,
  characterExpressions = [],
  extraExpressions,
  transformSpec,
  onTransform,
  onToggleExpressionFx,
  characterPoses = [],
  activePoseId = 'default',
  onSelectPose,
  activeMotionId = null,
  onPlayMotion,
  activeVowelId,
  onSelectVowel,
  trackingConfig,
  onChangeTrackingConfig,
  telemetry,
  webcamActive,
  cameraStarting,
  onToggleCamera,
  onCalibrate,
  onToggleAudioLipSync,
  audioActive,
  audioStarting,
  videoRef,
  overlayCanvasRef,
  params,
  onChangeHead,
  onChangeParam,
  onResetParams,
  onResetParts,
  onTogglePartGroup,
  onResetPhysics,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  manifest,
  partStates,
  onChangePartState,
  physicsConfig,
  onChangePhysics,
  onExportRigJson,
  onExportCubism,
  cubismExportBusy,
}) => {
  const { locale, t, getModeLabel } = useI18n();
  const speechDict = useSpeechDict();
  const extras = useStudioExtras(locale);
  const [paramGroup, setParamGroup] = useState<ParamGroupId>('head');
  useLayoutEffect(() => {
    if (revealGroup) setParamGroup(revealGroup);
  }, [revealGroup]);
  const sheetDragStartY = useRef<number | null>(null);

  const activeParams = filterParamDefinitionsForCapabilities(paramGroup, capabilities);

  const cameraActive = webcamActive ?? telemetry.active;
  const showPiP = cameraActive && trackingMode !== 'ai-live';
  const pipExpanded = activeSheet === 'tracking';

  const handleHeaderTouchStart = (e: React.TouchEvent) => {
    sheetDragStartY.current = e.touches[0].clientY;
  };

  const handleHeaderTouchEnd = (e: React.TouchEvent) => {
    if (sheetDragStartY.current === null) return;
    const dy = e.changedTouches[0].clientY - sheetDragStartY.current;
    sheetDragStartY.current = null;
    if (dy > 42) {
      onChangeSheet(null);
    }
  };

  return (
    <>
      {/* 1. Compact Apple HIG Mobile Top Bar */}
      <header
        data-tour="header"
        data-editing={!!activeSheet || auxiliaryOpen || undefined}
        data-camera={showPiP || undefined}
        className="studio-mobile-header pointer-events-auto fixed left-2.5 right-2.5 z-30 h-12 px-2.5 rounded-[16px] hig-material flex items-center justify-between gap-1.5 overflow-visible"
        style={{ top: 'max(8px, env(safe-area-inset-top))' }}
      >
        <div className="flex items-center gap-1.5 min-w-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <BrandLink compact />
          <CharacterSwitcher
            activeCharacterId={activeCharacterId}
            onSelectCharacter={onSelectCharacter}
            compact
            loading={characterLoading}
          />
        </div>

        {quickActions}
        <div className="flex items-center gap-1 shrink-0">
        {onToggleHoloCard && (
          <button
            type="button"
            onClick={onToggleHoloCard}
            aria-pressed={holoCardOpen}
            aria-label={t.holoCardModeTooltip}
            data-tooltip={t.holoCardModeTooltip}
            className="md3-interactive w-11 h-11 rounded-full flex items-center justify-center cursor-pointer"
            style={{
              background: holoCardOpen
                ? 'var(--md-sys-color-primary)'
                : 'var(--md-sys-color-surface-container)',
              color: holoCardOpen
                ? 'var(--md-sys-color-on-primary)'
                : 'var(--md-sys-color-on-surface)',
            }}
          >
            <Gem className="w-5 h-5" />
          </button>
        )}
        {onToggleSarCard && (
          <button
            type="button"
            onClick={onToggleSarCard}
            aria-pressed={sarCardOpen}
            aria-label={SAR_CARD_COPY[locale].tooltip}
            data-tooltip={SAR_CARD_COPY[locale].tooltip}
            className="md3-interactive w-11 h-11 rounded-full flex items-center justify-center cursor-pointer"
            style={{
              background: sarCardOpen ? 'var(--md-sys-color-primary)' : 'var(--md-sys-color-surface-container)',
              color: sarCardOpen ? 'var(--md-sys-color-on-primary)' : 'var(--md-sys-color-on-surface)',
            }}
          >
            <WandSparkles className="w-5 h-5" />
          </button>
        )}
          <LanguageSwitcher />
          <button type="button" aria-label={t.moreTools} aria-haspopup="dialog" onClick={onOpenTools}
            className="studio-more md3-interactive"><Ellipsis size={20} /></button>
        </div>
      </header>

      {/* 2. Persistent Webcam / Privacy Landmarks Floating PiP (NEVER unmounts <video>!) */}
      <div
        onClick={() => {
          if (activeSheet !== 'tracking') onChangeSheet('tracking');
        }}
        role={showPiP && !pipExpanded ? 'button' : undefined}
        aria-label={showPiP ? t.liveTracking : undefined}
        aria-hidden={!showPiP}
        tabIndex={showPiP && !pipExpanded ? 0 : undefined}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onChangeSheet('tracking');
          }
        }}
        data-editing={!!activeSheet || auxiliaryOpen || undefined}
        className="mobile-camera pointer-events-auto fixed right-2.5 z-25 rounded-[14px] overflow-hidden transition-all duration-200"
        style={{
          top: 'calc(max(8px, env(safe-area-inset-top)) + 56px)',
          width: showPiP ? (pipExpanded ? '116px' : '96px') : '1px',
          height: showPiP ? (pipExpanded ? '72px' : '60px') : '1px',
          opacity: showPiP ? 1 : 0,
          pointerEvents: showPiP ? 'auto' : 'none',
          background:
            cameraActive && trackingConfig.privacyMode
              ? 'radial-gradient(circle at 50% 45%, #162238 0%, #0a101c 100%)'
              : 'var(--md-sys-color-surface-container-highest)',
          border: showPiP ? '1px solid var(--hig-glass-border)' : 'none',
          boxShadow: showPiP ? 'var(--hig-shadow-md)' : 'none',
        }}
      >
        <video
          ref={videoRef}
          playsInline
          autoPlay
          muted
          className="w-full h-full object-cover"
          style={{
            transform: trackingConfig.mirror ? 'scaleX(-1)' : 'none',
            opacity: cameraActive && !trackingConfig.privacyMode ? 1 : 0,
          }}
        />
        <canvas
          ref={overlayCanvasRef}
          width={240}
          height={150}
          className="absolute inset-0 w-full h-full pointer-events-none"
          style={{
            transform: trackingConfig.mirror ? 'scaleX(-1)' : 'none',
            opacity:
              cameraActive && (trackingConfig.showLandmarks || trackingConfig.privacyMode)
                ? 1
                : 0,
          }}
        />
        {cameraActive && (
          <div
            className="absolute top-1 left-1 px-1.5 py-0.5 rounded-full text-[9px] font-mono-num font-semibold flex items-center gap-1"
            style={{
              background: 'rgba(10, 16, 28, 0.72)',
              color: telemetry.faceDetected ? '#6EF24C' : '#FFB4AB',
            }}
          >
            <span
              className="w-1.5 h-1.5 rounded-full"
              style={{ background: telemetry.faceDetected ? '#6EF24C' : '#FFB4AB' }}
            />
            {trackingConfig.privacyMode ? t.privacy : telemetry.faceDetected ? `${telemetry.fps || 30}` : t.waitingFace}
          </div>
        )}
        {!cameraActive && showPiP && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1">
            <VideoOff className="w-3.5 h-3.5 text-[var(--md-sys-color-on-surface-variant)] opacity-70" />
            <span className="text-[9.5px] text-[var(--md-sys-color-on-surface-variant)]">
              {t.cameraOffShort}
            </span>
          </div>
        )}
      </div>

      {!activeSheet && !auxiliaryOpen && !holoCardOpen && (
        <WorkshopShelf placement="mobile" />
      )}

      {/* 3. Quick Floating Mode Switcher Pill (visible when no bottom sheet is open) */}
      {!activeSheet && !auxiliaryOpen && (
        <div
          data-tour="hud"
          className="mobile-modes pointer-events-auto fixed left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5"
          style={{ bottom: 'calc(max(10px, env(safe-area-inset-bottom)) + 68px)' }}
        >
          <div
            className="flex items-center p-1 rounded-full hig-material gap-0.5"
            role="group"
            aria-label={t.trackingMode}
          >
            {MODE_ITEMS.map((item) => {
              const active = trackingMode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  aria-label={getModeLabel(item.id, true)}
                  onClick={() => onChangeMode(item.id)}
                  className="md3-interactive relative flex items-center gap-1 px-2.5 h-8 rounded-full text-[11px] font-medium cursor-pointer whitespace-nowrap"
                  style={{
                    background: active ? 'var(--md-sys-color-primary)' : 'transparent',
                    color: active
                      ? 'var(--md-sys-color-on-primary)'
                      : 'var(--md-sys-color-on-surface-variant)',
                  }}
                >
                  {item.icon}
                  <span className="truncate">{getModeLabel(item.id, true)}</span>
                  {item.id === 'gyro' && gyroActive && (
                    <span
                      className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full"
                      style={{ background: active ? '#6EF24C' : '#238626' }}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {onToggleBustUpView && (
            <button
              type="button"
              data-testid="mobile-framing-toggle"
              onClick={onToggleBustUpView}
              aria-pressed={isBustUpView}
              aria-label={extras.framingToggleTooltip}
              className="md3-interactive w-10 h-10 rounded-full hig-material flex items-center justify-center cursor-pointer shrink-0"
              style={{
                background: isBustUpView ? 'var(--md-sys-color-primary)' : undefined,
                color: isBustUpView
                  ? 'var(--md-sys-color-on-primary)'
                  : 'var(--md-sys-color-on-surface)',
              }}
            >
              <UserRound className="w-3.5 h-3.5" />
            </button>
          )}

          {trackingMode === 'cursor' && onToggleCursorEyesOnly && (
            <button
              type="button"
              aria-pressed={cursorEyesOnly}
              onClick={onToggleCursorEyesOnly}
              title={extras.cursorEyesOnlyTitle}
              aria-label={extras.cursorEyesOnly}
              className="md3-interactive h-10 px-2.5 rounded-full hig-material flex items-center justify-center gap-1 text-[11px] font-medium cursor-pointer shrink-0 whitespace-nowrap"
              style={{
                background: cursorEyesOnly ? 'var(--md-sys-color-tertiary-container)' : undefined,
                color: cursorEyesOnly
                  ? 'var(--md-sys-color-on-tertiary-container)'
                  : 'var(--md-sys-color-on-surface)',
              }}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>{extras.cursorEyesOnly}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onResetView}
            aria-label={t.recenter}
            className="md3-interactive w-10 h-10 rounded-full hig-material flex items-center justify-center cursor-pointer shrink-0"
            style={{ color: 'var(--md-sys-color-on-surface)' }}
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 4. Non-Blocking Translucent Bottom Sheet (Character stays visible above!) */}
      {activeSheet && (
        <section
          aria-label={t.controlPanel}
          className="studio-sheet pointer-events-auto fixed left-2.5 right-2.5 z-25 rounded-[22px] hig-material-elevated mobile-sheet-enter flex flex-col overflow-hidden"
          style={{
            bottom: 'calc(max(10px, env(safe-area-inset-bottom)) + 66px)',
            maxHeight: '42dvh',
          }}
        >
          {/* Apple HIG Grab Handle + Sheet Header (swipe down to dismiss) */}
          <div
            className="pt-2 pb-1.5 px-3.5 border-b flex flex-col gap-1.5 shrink-0 touch-none"
            style={{ borderColor: 'var(--hig-separator)' }}
            onTouchStart={handleHeaderTouchStart}
            onTouchEnd={handleHeaderTouchEnd}
          >
            <div className="w-9 h-1 rounded-full mx-auto bg-[var(--md-sys-color-outline)] opacity-35" />
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <h2 className="text-[13px] font-semibold leading-tight">
                  {activeSheet === 'expr' && t.expressionsTitle}
                  {activeSheet === 'tracking' && t.liveTracking}
                  {activeSheet === 'speech' && speechDict.title}
                  {activeSheet === 'params' && t.tabParams}
                  {activeSheet === 'parts' && t.tabParts}
                  {activeSheet === 'physics' && t.physicsEngine}
                </h2>
                {activeSheet === 'tracking' && cameraActive && (
                  <span
                    className="font-mono-num text-[10px] font-semibold px-2 py-0.5 rounded-full flex items-center gap-1"
                    style={{
                      background: telemetry.faceDetected
                        ? 'var(--md-sys-color-tertiary-container)'
                        : 'var(--md-sys-color-error-container)',
                      color: telemetry.faceDetected
                        ? 'var(--md-sys-color-on-tertiary-container)'
                        : 'var(--md-sys-color-on-error-container)',
                    }}
                  >
                    {telemetry.faceDetected ? (
                      <>
                        <CheckCircle2 className="w-3 h-3" />
                        {telemetry.fps > 0 ? `${telemetry.fps} FPS` : t.captured}
                      </>
                    ) : (
                      t.waitingFace
                    )}
                  </span>
                )}
              </div>

              <div className="flex items-center shrink-0 gap-0.5 studio-sheet-actions">
                {activeSheet !== 'tracking' && activeSheet !== 'speech' && (
                  <>
                    <button type="button" aria-label={t.undo} disabled={!canUndo} onClick={onUndo}>
                      <Undo2 size={16} />
                    </button>
                    <button type="button" aria-label={t.redo} disabled={!canRedo} onClick={onRedo}>
                      <Redo2 size={16} />
                    </button>
                  </>
                )}
                {activeSheet === 'params' && (
                  <button
                    type="button"
                    onClick={onResetParams}
                    aria-label={t.reset}
                    className="md3-interactive flex items-center gap-1 px-2.5 h-7 rounded-full text-[11px] font-medium cursor-pointer"
                    style={{
                      background: 'var(--md-sys-color-surface-container-high)',
                      color: 'var(--md-sys-color-on-surface)',
                    }}
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span className="max-[380px]:hidden">{t.reset}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onChangeSheet(null)}
                  aria-label={t.closePanel}
                  className="md3-interactive w-7 h-7 rounded-full flex items-center justify-center cursor-pointer"
                  style={{
                    background: 'var(--md-sys-color-surface-container-high)',
                    color: 'var(--md-sys-color-on-surface-variant)',
                  }}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Sheet Scrollable Content */}
          <div key={activeSheet} className="flex-1 overflow-y-auto studio-scroll p-3 overscroll-contain">
            {/* TAB: Expressions & AIUEO */}
            {activeSheet === 'expr' && (() => {
              const activeCharExpr = characterExpressions.find((e) => e.id === activeExpressionId);
              return (
              <div className="flex flex-col gap-3">
                {transformSpec && onTransform && (
                  <button
                    type="button"
                    data-testid="mobile-character-transform-btn"
                    onClick={onTransform}
                    className="md3-interactive h-10 px-3 rounded-[12px] text-[12.5px] font-semibold cursor-pointer flex items-center justify-center gap-1.5 truncate"
                    style={{
                      background: 'var(--md-sys-color-primary-container)',
                      color: 'var(--md-sys-color-on-primary-container)',
                      border: '1px solid var(--md-sys-color-primary)',
                    }}
                  >
                    <span>{transformSpec.icon}</span>
                    <span className="truncate">{resolveTransformLabel(transformSpec, locale)}</span>
                  </button>
                )}
                <div className="grid grid-cols-4 gap-1.5">
                  {listExpressionPresets(
                    extraExpressions ? { expressions: extraExpressions } : null
                  ).map((preset) => {
                    const active = activeExpressionId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        aria-pressed={active}
                        data-expr-id={preset.id}
                        onClick={() => onSelectExpression(preset.id)}
                        className="md3-interactive h-10 px-1.5 rounded-[12px] text-[12px] font-medium cursor-pointer flex items-center justify-center truncate"
                        style={{
                          background: active
                            ? 'var(--md-sys-color-primary-container)'
                            : 'var(--md-sys-color-surface-container)',
                          color: active
                            ? 'var(--md-sys-color-on-primary-container)'
                            : 'var(--md-sys-color-on-surface)',
                          border: active
                            ? '1px solid var(--md-sys-color-primary)'
                            : '1px solid var(--md-sys-color-outline-variant)',
                        }}
                      >
                        {formatExpressionLabel(preset, locale, t.exprNames)}
                      </button>
                    );
                  })}
                  {characterExpressions.map((spec) => {
                    const active = activeExpressionId === spec.id;
                    const label = resolveExpressionLabel(spec, locale);
                    return (
                      <button
                        key={spec.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onSelectExpression(spec.id)}
                        className="md3-interactive h-10 px-1.5 rounded-[12px] text-[12px] font-medium cursor-pointer flex items-center justify-center gap-1 truncate"
                        style={{
                          background: active
                            ? 'var(--md-sys-color-primary-container)'
                            : 'var(--md-sys-color-surface-container)',
                          color: active
                            ? 'var(--md-sys-color-on-primary-container)'
                            : 'var(--md-sys-color-on-surface)',
                          border: active
                            ? `1px solid ${spec.accent}`
                            : '1px solid var(--md-sys-color-outline-variant)',
                        }}
                      >
                        <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: spec.accent }} />
                        <span className="truncate">{label}</span>
                      </button>
                    );
                  })}
                </div>

                {activeCharExpr?.toggleFxPart && onToggleExpressionFx && (() => {
                  const fxPartId = activeCharExpr.toggleFxPart;
                  const fxOn = !!partStates[fxPartId]?.visible;
                  return (
                    <div className="flex items-center justify-between gap-2 px-1">
                      <span className="text-[11px] font-medium text-[var(--md-sys-color-on-surface-variant)]">
                        {extras.angerFxToggle}
                      </span>
                      <button
                        type="button"
                        aria-pressed={fxOn}
                        onClick={() => onToggleExpressionFx(fxPartId)}
                        className="md3-interactive h-7 px-3 rounded-full text-[11px] font-semibold cursor-pointer"
                        style={{
                          background: fxOn
                            ? 'var(--md-sys-color-error-container, rgba(239,68,68,0.18))'
                            : 'var(--md-sys-color-surface-container)',
                          color: fxOn
                            ? 'var(--md-sys-color-on-error-container, #DC2626)'
                            : 'var(--md-sys-color-on-surface-variant)',
                          border: fxOn ? '1px solid #EF4444' : '1px solid var(--md-sys-color-outline-variant)',
                        }}
                      >
                        {fxOn ? 'ON' : 'OFF'}
                      </button>
                    </div>
                  );
                })()}

                {characterPoses.length > 0 && onSelectPose && (
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[11px] font-medium text-[var(--md-sys-color-on-surface-variant)]">
                      {extras.posesTitle}
                    </span>
                    <div className="grid grid-cols-4 gap-1.5">
                      {characterPoses.map((pose) => {
                        const active = activePoseId === pose.id;
                        return (
                          <button
                            key={pose.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => onSelectPose(pose.id)}
                            className="md3-interactive h-9 px-1.5 rounded-[11px] text-[11.5px] font-medium cursor-pointer flex items-center justify-center truncate"
                            style={{
                              background: active
                                ? 'var(--md-sys-color-secondary-container)'
                                : 'var(--md-sys-color-surface-container)',
                              color: active
                                ? 'var(--md-sys-color-on-secondary-container)'
                                : 'var(--md-sys-color-on-surface)',
                              border: active
                                ? '1px solid var(--md-sys-color-secondary)'
                                : '1px solid var(--md-sys-color-outline-variant)',
                            }}
                          >
                            {resolvePoseLabel(pose, locale)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {onPlayMotion && (
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[11px] font-medium text-[var(--md-sys-color-on-surface-variant)]">
                      {extras.actionsTitle}
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                      {MOTION_CLIPS.map((clip) => {
                        const playing = activeMotionId === clip.id;
                        return (
                          <button
                            key={clip.id}
                            type="button"
                            aria-pressed={playing}
                            onClick={() => onPlayMotion(clip.id)}
                            className="md3-interactive h-9 px-2 rounded-[11px] text-[11.5px] font-medium cursor-pointer flex items-center justify-center gap-1.5 truncate"
                            style={{
                              background: playing
                                ? 'var(--md-sys-color-primary-container)'
                                : 'var(--md-sys-color-surface-container)',
                              color: playing
                                ? 'var(--md-sys-color-on-primary-container)'
                                : 'var(--md-sys-color-on-surface)',
                              border: playing
                                ? `1px solid ${clip.accent}`
                                : '1px solid var(--md-sys-color-outline-variant)',
                            }}
                          >
                            {playing && (
                              <span
                                className="w-1.5 h-1.5 rounded-full animate-ping shrink-0"
                                style={{ background: clip.accent }}
                              />
                            )}
                            <span className="truncate">{resolveMotionClipLabel(clip, locale)}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-medium text-[var(--md-sys-color-on-surface-variant)]">
                    {t.vowelsAiueo}
                  </span>
                  <div className="grid grid-cols-6 gap-1.5">
                    {VOWEL_PRESETS.map((v) => {
                      const active = activeVowelId === v.id;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => onSelectVowel(v)}
                          className="md3-interactive h-10 rounded-[11px] text-[11.5px] font-semibold flex items-center justify-center cursor-pointer truncate px-0.5"
                          style={{
                            background: active
                              ? 'var(--md-sys-color-secondary-container)'
                              : 'var(--md-sys-color-surface-container)',
                            color: active
                              ? 'var(--md-sys-color-on-secondary-container)'
                              : 'var(--md-sys-color-on-surface)',
                            border: active
                              ? '1px solid var(--md-sys-color-secondary)'
                              : '1px solid var(--md-sys-color-outline-variant)',
                          }}
                        >
                          {v.id === 'REST' ? t.vowelRest : v.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {outfitAccessoryIds.length > 0 && (() => {
                  const wornCount = countWornOutfitAccessories(outfitAccessoryIds, partStates);
                  const anyWorn = wornCount > 0;
                  return (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-[var(--md-sys-color-on-surface-variant)] truncate">
                        {extras.outfitAccessoriesTitle} ({wornCount}/{outfitAccessoryIds.length})
                      </span>
                      <button
                        type="button"
                        data-testid="outfit-accessories-toggle"
                        aria-pressed={!anyWorn}
                        onClick={onToggleOutfitAccessories}
                        className="md3-interactive h-9 px-3.5 rounded-full text-[11.5px] font-semibold cursor-pointer flex items-center gap-1.5 shrink-0"
                        style={{
                          background: anyWorn
                            ? 'var(--md-sys-color-primary-container)'
                            : 'var(--md-sys-color-secondary-container)',
                          color: anyWorn
                            ? 'var(--md-sys-color-on-primary-container)'
                            : 'var(--md-sys-color-on-secondary-container)',
                        }}
                      >
                        <Shirt className="w-3.5 h-3.5" />
                        <span>{anyWorn ? extras.outfitAccessoriesOff : extras.outfitAccessoriesOn}</span>
                      </button>
                    </div>
                  );
                })()}

                {characterProps.length > 0 && (() => {
                  const activeCount = characterProps.filter((p) => partStates[p.id]?.visible).length;
                  const allOn = activeCount === characterProps.length;
                  return (
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-[var(--md-sys-color-on-surface-variant)]">
                          {extras.propsTitle}
                          {activeCount > 0 ? ` (${activeCount}/${characterProps.length})` : ''}
                        </span>
                        <button
                          type="button"
                          onClick={() => onToggleAllProps(!allOn)}
                          className="md3-interactive px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold cursor-pointer"
                          style={{
                            background: allOn
                              ? 'var(--md-sys-color-secondary-container)'
                              : 'var(--md-sys-color-primary-container)',
                            color: allOn
                              ? 'var(--md-sys-color-on-secondary-container)'
                              : 'var(--md-sys-color-on-primary-container)',
                          }}
                        >
                          {allOn ? extras.propsAllOff : extras.propsAllOn}
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {characterProps.map((prop) => {
                          const active = !!partStates[prop.id]?.visible;
                          const label = resolvePropLabel(prop, locale);
                          return (
                            <button
                              key={prop.id}
                              type="button"
                              aria-pressed={active}
                              onClick={() => onToggleProp(prop.id)}
                              className="md3-interactive h-9 px-2.5 rounded-[11px] text-[11.5px] font-medium cursor-pointer flex items-center gap-1.5 truncate"
                              style={{
                                background: active
                                  ? 'var(--md-sys-color-tertiary-container)'
                                  : 'var(--md-sys-color-surface-container)',
                                color: active
                                  ? 'var(--md-sys-color-on-tertiary-container)'
                                  : 'var(--md-sys-color-on-surface)',
                                border: active
                                  ? '1px solid var(--md-sys-color-tertiary)'
                                  : '1px solid var(--md-sys-color-outline-variant)',
                              }}
                            >
                              <span className="text-[13px] leading-none shrink-0" aria-hidden="true">
                                {prop.icon}
                              </span>
                              <span className="truncate">{label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}
              </div>
              );
            })()}

            {/* TAB: Real-Time Face Tracking */}
            {activeSheet === 'tracking' && (
              <div className="flex flex-col gap-2.5">
                {trackingMode === 'ai-live' && neuroConfig && onChangeNeuroConfig && (
                  <div
                    data-testid="mobile-ai-live-controls"
                    className="rounded-[13px] p-2.5 flex flex-col gap-2"
                    style={{
                      background: 'var(--md-sys-color-surface-container-low)',
                      border: '1px solid var(--md-sys-color-primary)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5">
                        <Bot className="w-3.5 h-3.5 text-[var(--md-sys-color-primary)]" />
                        <span className="text-[12px] font-semibold">{extras.aiLiveTitle}</span>
                      </div>
                      {neuroConfig.mood === 'auto' && activeNeuroMood && (
                        <span
                          className="text-[10.5px] font-medium px-2 py-0.5 rounded-full"
                          style={{
                            background: 'var(--md-sys-color-primary-container)',
                            color: 'var(--md-sys-color-on-primary-container)',
                          }}
                        >
                          {extras.aiLiveMoods[activeNeuroMood]}
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {NEURO_MOODS.map((m) => {
                        const active = neuroConfig.mood === m;
                        return (
                          <button
                            key={m}
                            type="button"
                            aria-pressed={active}
                            onClick={() => onChangeNeuroConfig({ mood: m })}
                            className="md3-interactive h-8 px-2 rounded-[10px] text-[11.5px] font-medium cursor-pointer truncate"
                            style={{
                              background: active
                                ? 'var(--md-sys-color-primary)'
                                : 'var(--md-sys-color-surface-container)',
                              color: active
                                ? 'var(--md-sys-color-on-primary)'
                                : 'var(--md-sys-color-on-surface)',
                              border: active
                                ? '1px solid var(--md-sys-color-primary)'
                                : '1px solid var(--md-sys-color-outline-variant)',
                            }}
                          >
                            {extras.aiLiveMoods[m]}
                          </button>
                        );
                      })}
                    </div>
                    <StudioSlider
                      label={extras.aiLiveLiveliness}
                      value={neuroConfig.liveliness}
                      min={0.2}
                      max={1.8}
                      step={0.05}
                      defaultValue={1.0}
                      unit="×"
                      onChange={(v) => onChangeNeuroConfig({ liveliness: v })}
                    />
                    {screenVision && (
                      <div
                        data-testid="mobile-screen-vision"
                        className="flex flex-col gap-1.5 pt-1.5"
                        style={{ borderTop: '1px solid var(--md-sys-color-outline-variant)' }}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[11.5px] font-medium truncate">
                            {extras.screenVisionTitle}
                          </span>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={screenVision.enabled}
                            disabled={!screenVision.supportsScreenShare}
                            onClick={() =>
                              screenVision.enabled ? screenVision.disable() : screenVision.enable()
                            }
                            className="md3-interactive h-7 px-2.5 rounded-full text-[11px] font-semibold cursor-pointer shrink-0 disabled:opacity-50"
                            style={{
                              background: screenVision.enabled
                                ? 'var(--md-sys-color-primary)'
                                : 'var(--md-sys-color-surface-container)',
                              color: screenVision.enabled
                                ? 'var(--md-sys-color-on-primary)'
                                : 'var(--md-sys-color-on-surface-variant)',
                              border: '1px solid var(--md-sys-color-outline-variant)',
                            }}
                          >
                            {screenVision.enabled
                              ? extras.screenVisionOn
                              : extras.screenVisionOff}
                          </button>
                        </div>
                        {screenVision.enabled && (
                          <>
                            <div
                              className="text-[10.5px] leading-snug"
                              style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
                            >
                              {extras.screenVisionStatuses[screenVision.status]}
                            </div>
                            {screenVision.lastRead && (
                              <div className="text-[10.5px] italic leading-snug line-clamp-2 opacity-80">
                                {screenVision.lastRead.line
                                  .replace(/\[[a-zA-Z-]{2,24}\]/g, '')
                                  .trim()}
                              </div>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                screenVision.status === 'paused' ||
                                screenVision.status === 'ended'
                                  ? screenVision.resume()
                                  : screenVision.lookNow()
                              }
                              className="md3-interactive h-8 rounded-[10px] text-[11px] font-medium cursor-pointer truncate"
                              style={{
                                background: 'var(--md-sys-color-surface-container)',
                                color: 'var(--md-sys-color-on-surface)',
                                border: '1px solid var(--md-sys-color-outline-variant)',
                              }}
                            >
                              {extras.screenVisionLookNow}
                            </button>
                            <div
                              className="text-[9.5px] leading-snug opacity-70"
                              style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
                            >
                              {extras.screenVisionPrivacy}
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {telemetry.error && (
                  <div
                    className="flex items-start gap-1.5 p-2 rounded-[11px] text-[11px]"
                    style={{
                      background: 'var(--md-sys-color-error-container)',
                      color: 'var(--md-sys-color-on-error-container)',
                    }}
                  >
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span role="alert">{telemetry.error}</span>
                  </div>
                )}

                {/* Webcam tracking controls are irrelevant while AI Live drives the character. */}
                <div className={trackingMode === 'ai-live' ? 'hidden' : 'contents'}>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onToggleCamera}
                    aria-busy={cameraStarting}
                    className="md3-interactive flex-1 h-10 rounded-full text-[13px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                    style={{
                      background: cameraActive
                        ? 'var(--md-sys-color-error-container)'
                        : 'var(--md-sys-color-primary)',
                      color: cameraActive
                        ? 'var(--md-sys-color-on-error-container)'
                        : 'var(--md-sys-color-on-primary)',
                      opacity: cameraStarting ? 0.7 : 1,
                    }}
                  >
                    {cameraActive ? <VideoOff className="w-4 h-4" /> : <Video className="w-4 h-4" />}
                    <span>
                      {cameraStarting ? t.cancelTracking : cameraActive ? t.stopTracking : t.startFrontTracking}
                    </span>
                  </button>
                </div>

                <div className="grid grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    aria-pressed={trackingConfig.privacyMode}
                    data-tooltip={t.privacyLandmarksOnly}
                    onClick={() =>
                      onChangeTrackingConfig({ privacyMode: !trackingConfig.privacyMode })
                    }
                    className="md3-interactive h-11 rounded-[12px] flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium cursor-pointer"
                    style={{
                      background: trackingConfig.privacyMode
                        ? 'var(--md-sys-color-primary-container)'
                        : 'var(--md-sys-color-surface-container)',
                      color: trackingConfig.privacyMode
                        ? 'var(--md-sys-color-on-primary-container)'
                        : 'var(--md-sys-color-on-surface)',
                      border: '1px solid var(--md-sys-color-outline-variant)',
                    }}
                  >
                    <Shield className="w-3.5 h-3.5" />
                    <span className="truncate max-w-full px-0.5">{t.privacy}</span>
                  </button>

                  <button
                    type="button"
                    onClick={onCalibrate}
                    disabled={!cameraActive}
                    className="md3-interactive h-11 rounded-[12px] flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium cursor-pointer disabled:opacity-40"
                    style={{
                      background: 'var(--md-sys-color-surface-container)',
                      color: 'var(--md-sys-color-on-surface)',
                      border: '1px solid var(--md-sys-color-outline-variant)',
                    }}
                  >
                    <Crosshair className="w-3.5 h-3.5" />
                    <span className="truncate max-w-full px-0.5">{t.calibrate}</span>
                  </button>

                  <button
                    type="button"
                    aria-pressed={trackingConfig.mirror}
                    onClick={() => onChangeTrackingConfig({ mirror: !trackingConfig.mirror })}
                    className="md3-interactive h-11 rounded-[12px] flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium cursor-pointer"
                    style={{
                      background: trackingConfig.mirror
                        ? 'var(--md-sys-color-secondary-container)'
                        : 'var(--md-sys-color-surface-container)',
                      color: trackingConfig.mirror
                        ? 'var(--md-sys-color-on-secondary-container)'
                        : 'var(--md-sys-color-on-surface)',
                      border: '1px solid var(--md-sys-color-outline-variant)',
                    }}
                  >
                    <FlipHorizontal2 className="w-3.5 h-3.5" />
                    <span className="truncate max-w-full px-0.5">{t.mirror}</span>
                  </button>

                  <button
                    type="button"
                    aria-pressed={audioActive}
                    aria-busy={audioStarting}
                    onClick={onToggleAudioLipSync}
                    className="md3-interactive h-11 rounded-[12px] flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium cursor-pointer"
                    style={{
                      background: audioActive
                        ? 'var(--md-sys-color-tertiary-container)'
                        : 'var(--md-sys-color-surface-container)',
                      color: audioActive
                        ? 'var(--md-sys-color-on-tertiary-container)'
                        : 'var(--md-sys-color-on-surface)',
                      border: '1px solid var(--md-sys-color-outline-variant)',
                    }}
                  >
                    {audioActive ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                    <span className="truncate max-w-full px-0.5">{audioStarting ? t.cancelMic : t.audioLipSync}</span>
                  </button>
                </div>

                {cameraActive && (
                  <div
                    className="grid grid-cols-3 gap-1 p-1.5 rounded-[12px] text-center"
                    style={{ background: 'var(--md-sys-color-surface-container)' }}
                  >
                    <div>
                      <div className="text-[9px] text-[var(--md-sys-color-on-surface-variant)]">YAW</div>
                      <div className="font-mono-num text-[11px] font-semibold">
                        {telemetry.headYaw.toFixed(1)}°
                      </div>
                    </div>
                    <div>
                      <div className="text-[9px] text-[var(--md-sys-color-on-surface-variant)]">PITCH</div>
                      <div className="font-mono-num text-[11px] font-semibold">
                        {telemetry.headPitch.toFixed(1)}°
                      </div>
                    </div>
                    <div>
                      <div className="text-[9px] text-[var(--md-sys-color-on-surface-variant)]">ROLL</div>
                      <div className="font-mono-num text-[11px] font-semibold">
                        {telemetry.headRoll.toFixed(1)}°
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex flex-col gap-0.5">
                  <StudioSlider
                    label={t.smoothing}
                    value={trackingConfig.smoothing}
                    min={0.05}
                    max={0.85}
                    step={0.02}
                    defaultValue={0.35}
                    onChange={(v) => onChangeTrackingConfig({ smoothing: v })}
                  />
                  <StudioSlider
                    label={t.headGain}
                    value={trackingConfig.headSensitivity}
                    min={0.5}
                    max={2.0}
                    step={0.05}
                    defaultValue={1.15}
                    onChange={(v) => onChangeTrackingConfig({ headSensitivity: v })}
                  />
                  <StudioSlider
                    label={t.exprGain}
                    value={trackingConfig.mouthSensitivity}
                    min={0.5}
                    max={2.0}
                    step={0.05}
                    defaultValue={1.15}
                    onChange={(v) => onChangeTrackingConfig({ mouthSensitivity: v, eyeSensitivity: v })}
                  />
                </div>
                </div>
              </div>
            )}

            {/* TAB: Speech (TTS 朗读 + 口型同步) */}
            {activeSheet === 'speech' && <SpeechPanel />}

            {/* TAB: Parameters (Categorized horizontal pills for fast thumb navigation) */}
            {activeSheet === 'params' && (
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-1 overflow-x-auto pb-1 no-scrollbar">
                  {PARAM_GROUPS.map((g) => {
                    const active = paramGroup === g.id;
                    return (
                      <button
                        key={g.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setParamGroup(g.id)}
                        className="md3-interactive px-3 h-7.5 rounded-full text-[11.5px] font-medium shrink-0 cursor-pointer"
                        style={{
                          background: active
                            ? 'var(--md-sys-color-primary-container)'
                            : 'var(--md-sys-color-surface-container)',
                          color: active
                            ? 'var(--md-sys-color-on-primary-container)'
                            : 'var(--md-sys-color-on-surface-variant)',
                          border: active
                            ? '1px solid var(--md-sys-color-primary)'
                            : '1px solid var(--md-sys-color-outline-variant)',
                        }}
                      >
                        {t.paramGroups[g.id]}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-col gap-0.5">
                  {paramGroup === 'head' && onChangeHead && (
                    <HeadDirectionPad x={params.ParamAngleX} y={params.ParamAngleY} onChange={onChangeHead} />
                  )}
                  {paramGroup === 'head' && (
                    <Head9AxisToggle
                      enabled={head9AxisEnabled}
                      supported={capabilities.head9Axis}
                      onToggle={onToggleHead9Axis}
                    />
                  )}
                  {activeParams.map((def) => (
                    <StudioSlider
                      key={def.id}
                      parameterId={def.id}
                      label={t.paramLabels[def.id] ?? def.labelZh}
                      value={params[def.id]}
                      min={def.min}
                      max={def.max}
                      step={def.step}
                      defaultValue={def.defaultValue}
                      unit={def.unit}
                      readOnly={def.readOnlyPhysics}
                      onChange={(v) => onChangeParam(def.id, v)}
                    />
                  ))}
                </div>
              </div>
            )}

            {activeSheet === 'parts' && (
              <LayerEditor
                manifest={manifest}
                partStates={partStates}
                onChangePartState={onChangePartState}
                onTogglePartGroup={onTogglePartGroup}
                onResetParts={onResetParts}
                onExportRigJson={onExportRigJson}
                onExportCubism={onExportCubism}
                cubismExportBusy={cubismExportBusy}
              />
            )}

            {activeSheet === 'physics' && (
              <PhysicsEditor
                capabilities={capabilities}
                physicsConfig={physicsConfig}
                onChangePhysics={onChangePhysics}
                onResetPhysics={onResetPhysics}
              />
            )}
          </div>
        </section>
      )}

      {/* 5. MD3 Floating Bottom Navigation Dock */}
      <nav
        data-tour="tabs"
        aria-label={t.mobileToolbar}
        className="pointer-events-auto fixed left-2.5 right-2.5 z-30 h-[56px] px-1.5 rounded-[20px] hig-material grid grid-cols-6 items-center"
        style={{ bottom: 'max(10px, env(safe-area-inset-bottom))' }}
      >
        {DOCK_TABS.map((tabItem) => {
          const active = activeSheet === tabItem.id;
          const dockLabel =
            tabItem.id === 'expr'
              ? t.expressions
              : tabItem.id === 'tracking'
                ? t.tracking
                : tabItem.id === 'speech'
                  ? speechDict.tab
                  : tabItem.id === 'params'
                    ? t.tabParams
                    : tabItem.id === 'parts'
                      ? t.tabParts
                      : t.tabPhysics;
          const shortLabel =
            tabItem.id === 'expr' ? t.dockExpressions
              : tabItem.id === 'tracking' ? t.dockTracking
              : tabItem.id === 'params' && locale === 'ja' ? '調整'
              : dockLabel;
          return (
            <button
              key={tabItem.id}
              type="button"
              aria-expanded={active}
              aria-label={shortLabel === dockLabel ? dockLabel : `${shortLabel} · ${dockLabel}`}
              onClick={() => onChangeSheet(active ? null : tabItem.id)}
              className="md3-interactive h-full min-w-0 flex flex-col items-center justify-center gap-0.5 cursor-pointer relative"
              style={{
                color: active
                  ? 'var(--md-sys-color-primary)'
                  : 'var(--md-sys-color-on-surface-variant)',
              }}
            >
              <span
                className="w-12 max-w-full h-7 rounded-full flex items-center justify-center transition-colors relative"
                style={{
                  background: active
                    ? 'var(--md-sys-color-primary-container)'
                    : 'transparent',
                  color: active
                    ? 'var(--md-sys-color-on-primary-container)'
                    : 'inherit',
                }}
              >
                {tabItem.icon}
                {tabItem.id === 'tracking' && cameraActive && (
                  <span
                    className="absolute top-1 right-2.5 w-2 h-2 rounded-full"
                    style={{ background: telemetry.faceDetected ? '#49C936' : '#BA1A1A' }}
                  />
                )}
              </span>
              <span className="text-[10.5px] font-medium leading-none truncate max-w-full px-0.5">
                {shortLabel}
              </span>
            </button>
          );
        })}
      </nav>

    </>
  );
});
