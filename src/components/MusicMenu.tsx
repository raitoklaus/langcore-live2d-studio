import React, { useEffect, useRef, useState } from 'react';
import { Check, FileAudio, Mic, MonitorSpeaker, Music2, Square } from 'lucide-react';
import { useI18n, type Locale } from '../i18n/translations';
import type { MusicChoice } from './OptionMenu';
import { StudioSlider } from './StudioSlider';
import type { BeatSyncConfig, BeatSyncSource, BeatSyncStatusSnapshot } from '../engine/beatSync';

interface BeatSyncCopy {
  sectionTitle: string;
  bgmTitle: string;
  listenTab: string;
  stopSync: string;
  localAudio: string;
  microphone: string;
  sensitivity: string;
  intensity: string;
  statusIdle: string;
  statusTab: string;
  statusFile: string;
  statusMic: string;
  errNoAudio: string;
  errCancelled: string;
  errUnsupported: string;
  errFailed: string;
  tabHint: string;
}

const BEAT_SYNC_COPY: Record<Locale, BeatSyncCopy> = {
  'zh-CN': {
    sectionTitle: '音乐节拍律动',
    bgmTitle: '背景音乐',
    listenTab: '监听标签页 / 系统音频',
    stopSync: '停止节拍监听',
    localAudio: '本地音频',
    microphone: '麦克风',
    sensitivity: '节拍灵敏度',
    intensity: '动作幅度',
    statusIdle: '未开启',
    statusTab: '监听中 · 标签页音频',
    statusFile: '监听中 · 本地音频',
    statusMic: '监听中 · 麦克风',
    errNoAudio: '未检测到音频轨，请在共享弹窗勾选“分享标签页音频”。',
    errCancelled: '已取消音频共享。',
    errUnsupported: '当前浏览器不支持此音频捕获方式。',
    errFailed: '无法启动音频监听，请检查权限后重试。',
    tabHint: '支持直接选择 YouTube Music 等浏览器标签页',
  },
  'zh-TW': {
    sectionTitle: '音樂節拍律動',
    bgmTitle: '背景音樂',
    listenTab: '監聽分頁 / 系統音訊',
    stopSync: '停止節拍監聽',
    localAudio: '本機音訊',
    microphone: '麥克風',
    sensitivity: '節拍靈敏度',
    intensity: '動作幅度',
    statusIdle: '未開啟',
    statusTab: '監聽中 · 分頁音訊',
    statusFile: '監聽中 · 本機音訊',
    statusMic: '監聽中 · 麥克風',
    errNoAudio: '未偵測到音訊軌，請在分享視窗勾選「分享分頁音訊」。',
    errCancelled: '已取消音訊分享。',
    errUnsupported: '目前瀏覽器不支援此音訊擷取方式。',
    errFailed: '無法啟動音訊監聽，請檢查權限後重試。',
    tabHint: '支援直接選擇 YouTube Music 等瀏覽器分頁',
  },
  en: {
    sectionTitle: 'Beat-Sync (Nod & Sway)',
    bgmTitle: 'Background Music',
    listenTab: 'Listen to Tab / System Audio',
    stopSync: 'Stop Beat-Sync',
    localAudio: 'Local Audio',
    microphone: 'Microphone',
    sensitivity: 'Beat Sensitivity',
    intensity: 'Motion Intensity',
    statusIdle: 'Idle',
    statusTab: 'Listening · Tab Audio',
    statusFile: 'Listening · Local Audio',
    statusMic: 'Listening · Mic',
    errNoAudio: 'No audio track found — check "Share tab audio" in the picker.',
    errCancelled: 'Audio capture cancelled.',
    errUnsupported: 'Audio capture is not supported in this browser.',
    errFailed: 'Could not start audio capture. Check permissions and retry.',
    tabHint: 'Pick your YouTube Music browser tab directly',
  },
  ja: {
    sectionTitle: 'ビート同期（うなずき＆揺れ）',
    bgmTitle: 'BGM',
    listenTab: 'タブ / システム音声を聴く',
    stopSync: 'ビート同期を停止',
    localAudio: 'ローカル音声',
    microphone: 'マイク',
    sensitivity: 'ビート感度',
    intensity: 'モーション強度',
    statusIdle: '待機中',
    statusTab: '同期中 · タブ音声',
    statusFile: '同期中 · ローカル音声',
    statusMic: '同期中 · マイク',
    errNoAudio: '音声トラックがありません。「タブの音声を共有」を有効にしてください。',
    errCancelled: '音声共有がキャンセルされました。',
    errUnsupported: 'このブラウザでは音声キャプチャがサポートされていません。',
    errFailed: '音声キャプチャを開始できませんでした。',
    tabHint: 'YouTube Music などのブラウザタブを直接選択できます',
  },
  ko: {
    sectionTitle: '비트 싱크 (고개 끄덕임 & 스웨이)',
    bgmTitle: '배경 음악',
    listenTab: '탭 / 시스템 오디오 듣기',
    stopSync: '비트 싱크 중지',
    localAudio: '로컬 오디오',
    microphone: '마이크',
    sensitivity: '비트 민감도',
    intensity: '모션 강도',
    statusIdle: '대기 중',
    statusTab: '동기화 중 · 탭 오디오',
    statusFile: '동기화 중 · 로컬 오디오',
    statusMic: '동기화 중 · 마이크',
    errNoAudio: '오디오 트랙이 없습니다. 공유 창에서 "탭 오디오 공유"를 체크하세요.',
    errCancelled: '오디오 공유가 취소되었습니다.',
    errUnsupported: '이 브라우저에서는 오디오 캡처를 지원하지 않습니다.',
    errFailed: '오디오 캡처를 시작할 수 없습니다.',
    tabHint: 'YouTube Music 브라우저 탭을 바로 선택할 수 있습니다',
  },
};

export interface MusicMenuProps {
  musicChoice: MusicChoice;
  hasCustomMusic?: boolean;
  onChangeMusic: (choice: MusicChoice) => void;
  onUploadMusic: () => void;
  beatSyncStatus: BeatSyncStatusSnapshot;
  beatSyncConfig: BeatSyncConfig;
  onStartBeatSync: (source: BeatSyncSource) => void;
  onStopBeatSync: () => void;
  onChangeBeatSyncConfig: (patch: Partial<BeatSyncConfig>) => void;
  compact?: boolean;
}

export const MusicMenu: React.FC<MusicMenuProps> = React.memo(
  ({
    musicChoice,
    hasCustomMusic = false,
    onChangeMusic,
    onUploadMusic,
    beatSyncStatus,
    beatSyncConfig,
    onStartBeatSync,
    onStopBeatSync,
    onChangeBeatSyncConfig,
    compact = false,
  }) => {
    const { t, locale } = useI18n();
    const copy = BEAT_SYNC_COPY[locale] ?? BEAT_SYNC_COPY.en;
    const [open, setOpen] = useState(false);
    const rootRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
      if (!open) return;
      const onPointerDown = (e: PointerEvent) => {
        if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
      };
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') setOpen(false);
      };
      window.addEventListener('pointerdown', onPointerDown);
      window.addEventListener('keydown', onKeyDown);
      return () => {
        window.removeEventListener('pointerdown', onPointerDown);
        window.removeEventListener('keydown', onKeyDown);
      };
    }, [open]);

    const highlighted = musicChoice !== 'off' || beatSyncStatus.active;
    const pulse = beatSyncStatus.pulse;
    const dotScale = beatSyncStatus.active ? 1 + pulse * 0.65 : 1;

    const statusLabel = !beatSyncStatus.active
      ? copy.statusIdle
      : beatSyncStatus.source === 'tab'
        ? copy.statusTab
        : beatSyncStatus.source === 'file'
          ? copy.statusFile
          : copy.statusMic;

    const errorMessage =
      beatSyncStatus.error === 'no_audio_track'
        ? copy.errNoAudio
        : beatSyncStatus.error === 'cancelled'
          ? copy.errCancelled
          : beatSyncStatus.error === 'tab_unsupported' || beatSyncStatus.error === 'mic_unsupported'
            ? copy.errUnsupported
            : beatSyncStatus.error
              ? copy.errFailed
              : null;

    const bgmItems: Array<{ id: string; label: string; active?: boolean; onSelect: () => void }> = [
      {
        id: 'default',
        label: t.musicDefault,
        active: musicChoice === 'default',
        onSelect: () => onChangeMusic('default'),
      },
      ...(hasCustomMusic
        ? [
            {
              id: 'custom',
              label: t.musicCustom,
              active: musicChoice === 'custom',
              onSelect: () => onChangeMusic('custom'),
            },
          ]
        : []),
      {
        id: 'upload',
        label: t.musicUpload,
        onSelect: onUploadMusic,
      },
      {
        id: 'off',
        label: t.musicOff,
        active: musicChoice === 'off',
        onSelect: () => onChangeMusic('off'),
      },
    ];

    return (
      <div ref={rootRef} className="relative">
        <button
          type="button"
          data-music-menu-toggle=""
          onClick={() => setOpen((v) => !v)}
          aria-label={t.music}
          aria-expanded={open}
          aria-haspopup="dialog"
          title={t.music}
          className={
            compact
              ? 'md3-interactive relative w-8.5 h-8.5 rounded-full flex items-center justify-center cursor-pointer'
              : 'md3-interactive relative flex items-center gap-1.5 h-8.5 px-2.5 rounded-full text-[12px] font-medium cursor-pointer'
          }
          style={{
            background:
              highlighted || open
                ? 'var(--md-sys-color-primary-container)'
                : 'var(--md-sys-color-surface-container)',
            color:
              highlighted || open
                ? 'var(--md-sys-color-on-primary-container)'
                : 'var(--md-sys-color-on-surface-variant)',
            border: compact ? 'none' : '1px solid var(--md-sys-color-outline-variant)',
          }}
        >
          <Music2 className="w-3.5 h-3.5" />
          {!compact && <span className="hidden min-[1440px]:inline">{t.music}</span>}
          {beatSyncStatus.active && (
            <span
              data-beat-pulse-toolbar=""
              className="w-2 h-2 rounded-full shrink-0 transition-transform duration-75"
              style={{
                background: 'var(--md-sys-color-primary)',
                transform: `scale(${dotScale.toFixed(2)})`,
                boxShadow:
                  pulse > 0.15
                    ? `0 0 ${Math.round(4 + pulse * 8)}px var(--md-sys-color-primary)`
                    : 'none',
              }}
            />
          )}
        </button>

        {open && (
          <div
            role="dialog"
            aria-label={t.music}
            data-music-panel=""
            className="absolute right-0 mt-2 w-[276px] p-2.5 rounded-[18px] hig-material z-50 flex flex-col gap-2"
            style={{ boxShadow: 'var(--hig-shadow-lg)' }}
          >
            {/* Beat-Sync (Nod & Sway) Section */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2 px-1">
                <span className="text-[11px] font-semibold tracking-wide uppercase text-[var(--md-sys-color-on-surface-variant)]">
                  {copy.sectionTitle}
                </span>
                <div className="flex items-center gap-1.5">
                  {beatSyncStatus.active && beatSyncStatus.bpm > 0 && (
                    <span
                      className="font-mono-num text-[10.5px] font-semibold px-1.5 py-0.5 rounded-md"
                      style={{
                        background: 'var(--md-sys-color-surface-container-high)',
                        color: 'var(--md-sys-color-primary)',
                      }}
                    >
                      {beatSyncStatus.bpm} BPM
                    </span>
                  )}
                  <span
                    data-beat-pulse-dot=""
                    title={statusLabel}
                    className="w-2.5 h-2.5 rounded-full transition-transform duration-75"
                    style={{
                      background: beatSyncStatus.active
                        ? 'var(--md-sys-color-primary)'
                        : 'var(--md-sys-color-outline-variant)',
                      opacity: beatSyncStatus.active ? 0.45 + pulse * 0.55 : 0.65,
                      transform: `scale(${dotScale.toFixed(2)})`,
                      boxShadow:
                        beatSyncStatus.active && pulse > 0.12
                          ? `0 0 ${Math.round(5 + pulse * 10)}px var(--md-sys-color-primary)`
                          : 'none',
                    }}
                  />
                </div>
              </div>

              {/* Primary Start/Stop Tab / System Audio Button */}
              <button
                type="button"
                data-beat-sync-tab-btn=""
                onClick={() => {
                  if (beatSyncStatus.active) onStopBeatSync();
                  else onStartBeatSync('tab');
                }}
                className="md3-interactive w-full h-9 px-3 rounded-[12px] text-[12.5px] font-semibold flex items-center justify-center gap-2 cursor-pointer"
                style={{
                  background: beatSyncStatus.active
                    ? 'var(--md-sys-color-error-container, rgba(239, 68, 68, 0.16))'
                    : 'var(--md-sys-color-primary)',
                  color: beatSyncStatus.active
                    ? 'var(--md-sys-color-on-error-container, #dc2626)'
                    : 'var(--md-sys-color-on-primary)',
                }}
              >
                {beatSyncStatus.active ? (
                  <>
                    <Square className="w-3.5 h-3.5 fill-current" />
                    <span>{copy.stopSync}</span>
                  </>
                ) : (
                  <>
                    <MonitorSpeaker className="w-3.5 h-3.5" />
                    <span>{copy.listenTab}</span>
                  </>
                )}
              </button>

              {/* Status line + Fallback Sources (Local Audio File / Microphone) */}
              <div className="flex items-center justify-between gap-1.5 px-1">
                <span
                  data-beat-sync-status=""
                  className="text-[11px] truncate text-[var(--md-sys-color-on-surface-variant)]"
                >
                  {statusLabel}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    data-beat-sync-file-btn=""
                    onClick={() => onStartBeatSync('file')}
                    title={copy.localAudio}
                    className="md3-interactive h-6.5 px-2 rounded-full text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                    style={{
                      background:
                        beatSyncStatus.active && beatSyncStatus.source === 'file'
                          ? 'var(--md-sys-color-primary-container)'
                          : 'var(--md-sys-color-surface-container-high)',
                      color:
                        beatSyncStatus.active && beatSyncStatus.source === 'file'
                          ? 'var(--md-sys-color-on-primary-container)'
                          : 'var(--md-sys-color-on-surface-variant)',
                    }}
                  >
                    <FileAudio className="w-3 h-3" />
                    <span>{copy.localAudio}</span>
                  </button>
                  <button
                    type="button"
                    data-beat-sync-mic-btn=""
                    onClick={() => onStartBeatSync('mic')}
                    title={copy.microphone}
                    className="md3-interactive h-6.5 px-2 rounded-full text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                    style={{
                      background:
                        beatSyncStatus.active && beatSyncStatus.source === 'mic'
                          ? 'var(--md-sys-color-primary-container)'
                          : 'var(--md-sys-color-surface-container-high)',
                      color:
                        beatSyncStatus.active && beatSyncStatus.source === 'mic'
                          ? 'var(--md-sys-color-on-primary-container)'
                          : 'var(--md-sys-color-on-surface-variant)',
                    }}
                  >
                    <Mic className="w-3 h-3" />
                    <span>{copy.microphone}</span>
                  </button>
                </div>
              </div>

              {!beatSyncStatus.active && !errorMessage && (
                <p className="px-1 text-[10.5px] leading-snug text-[var(--md-sys-color-on-surface-variant)] opacity-80">
                  {copy.tabHint}
                </p>
              )}

              {errorMessage && (
                <p
                  role="alert"
                  className="px-2 py-1.5 rounded-[10px] text-[11px] leading-snug"
                  style={{
                    background: 'var(--md-sys-color-error-container, rgba(239, 68, 68, 0.14))',
                    color: 'var(--md-sys-color-on-error-container, #dc2626)',
                  }}
                >
                  {errorMessage}
                </p>
              )}

              {/* Beat Sensitivity & Motion Intensity Sliders */}
              <div className="px-1 pt-0.5 flex flex-col gap-0.5">
                <StudioSlider
                  label={copy.sensitivity}
                  value={beatSyncConfig.sensitivity}
                  min={0.2}
                  max={2.0}
                  step={0.05}
                  onChange={(v) => onChangeBeatSyncConfig({ sensitivity: v })}
                />
                <StudioSlider
                  label={copy.intensity}
                  value={beatSyncConfig.intensity}
                  min={0.2}
                  max={1.8}
                  step={0.05}
                  onChange={(v) => onChangeBeatSyncConfig({ intensity: v })}
                />
              </div>
            </div>

            {/* Divider */}
            <div
              className="h-px mx-1"
              style={{ background: 'var(--md-sys-color-outline-variant)', opacity: 0.6 }}
            />

            {/* Existing Background Music Section */}
            <div className="flex flex-col gap-0.5">
              <span className="px-2 pb-0.5 text-[10.5px] font-semibold tracking-wide uppercase text-[var(--md-sys-color-on-surface-variant)] opacity-80">
                {copy.bgmTitle}
              </span>
              {bgmItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    item.onSelect();
                    if (item.id !== 'upload') setOpen(false);
                  }}
                  className="md3-interactive w-full h-8 px-2.5 rounded-[10px] text-[12.5px] font-medium flex items-center justify-between gap-3 cursor-pointer whitespace-nowrap"
                  style={{
                    background: item.active ? 'var(--md-sys-color-primary-container)' : 'transparent',
                    color: item.active
                      ? 'var(--md-sys-color-on-primary-container)'
                      : 'var(--md-sys-color-on-surface)',
                  }}
                >
                  <span>{item.label}</span>
                  {item.active && <Check className="w-3.5 h-3.5 shrink-0" />}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }
);
