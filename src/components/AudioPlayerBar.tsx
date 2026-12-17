import React, { useEffect, useRef, useState } from 'react';
import {
  AnimatePresence,
  motion,
  PanInfo,
  useDragControls,
  useReducedMotion,
} from 'motion/react';
import {
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  FileText,
  AlertCircle,
  X,
  ChevronDown,
  ChevronUp,
  Bookmark,
  ShieldCheck,
  MessageCircle,
} from 'lucide-react';
import { AudioPlaybackState, audioService } from '../services/audioService';
import { Briefing, VOICE_CATALOG } from '../types/briefing';
import { EditionArtwork, getArtworkVariantForBriefing } from './EditionArtwork';
import { TiltArtwork } from './TiltArtwork';
import { triggerHaptic } from '../utils/haptics';
import { isVerifiableCategory } from '../utils/verification';
import { lockBodyScroll } from '../utils/scrollLock';

interface AudioPlayerBarProps {
  playbackState: AudioPlaybackState;
  activeBriefing: Briefing | null;
  onOpenTranscript: () => void;
  onPlaybackRateChange?: (rate: number) => void;
  savedStoryIds?: string[];
  onToggleSaveStory?: (chapterId: string, title: string) => void;
  onVerifyChapter?: (chapterId: string) => void;
  onOpenWhatsApp?: () => void;
}

const PLAYBACK_SPEEDS = [0.8, 1.0, 1.25, 1.5, 2.0];
const MINI_RING_RADIUS = 18;
const MINI_RING_CIRCUMFERENCE = 2 * Math.PI * MINI_RING_RADIUS;

const WAVE_BARS = [
  { id: 'b1', anim: 'animate-eq-1', rest: 'h-1' },
  { id: 'b2', anim: 'animate-eq-4', rest: 'h-1.5' },
  { id: 'b3', anim: 'animate-eq-2', rest: 'h-2.5' },
  { id: 'b4', anim: 'animate-eq-3', rest: 'h-3' },
  { id: 'b5', anim: 'animate-eq-5', rest: 'h-2.5' },
  { id: 'b6', anim: 'animate-eq-2', rest: 'h-1.5' },
  { id: 'b7', anim: 'animate-eq-4', rest: 'h-1' },
] as const;

function formatTime(secs: number): string {
  const safeSecs = Math.max(0, Math.floor(secs));
  const m = Math.floor(safeSecs / 60);
  const s = safeSecs % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export const AudioPlayerBar: React.FC<AudioPlayerBarProps> = ({
  playbackState,
  activeBriefing,
  onOpenTranscript,
  onPlaybackRateChange,
  savedStoryIds = [],
  onToggleSaveStory,
  onVerifyChapter,
  onOpenWhatsApp,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const dragControls = useDragControls();

  const [isExpanded, setIsExpanded] = useState(false);
  const [showVolumeSlider, setShowVolumeSlider] = useState(false);
  const [scrubPreview, setScrubPreview] = useState<{ percent: number; time: number } | null>(null);
  const [skipFlash, setSkipFlash] = useState<{ id: number; label: string } | null>(null);
  const [rewindTick, setRewindTick] = useState(0);
  const [forwardTick, setForwardTick] = useState(0);

  const volumeRef = useRef<HTMLDivElement | null>(null);
  const skipTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!showVolumeSlider) return;

    const handleOutsideClick = (event: MouseEvent) => {
      if (volumeRef.current && !volumeRef.current.contains(event.target as Node)) {
        setShowVolumeSlider(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowVolumeSlider(false);
      }
    };

    window.addEventListener('mousedown', handleOutsideClick);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handleOutsideClick);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [showVolumeSlider]);

  useEffect(() => {
    if (!isExpanded) return;

    const releaseScroll = lockBodyScroll();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsExpanded(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      releaseScroll();
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isExpanded]);

  useEffect(() => {
    return () => {
      if (skipTimerRef.current !== null) {
        window.clearTimeout(skipTimerRef.current);
      }
    };
  }, []);

  if (!activeBriefing) {
    return null;
  }

  const {
    isPlaying,
    currentTime,
    duration,
    playbackRate,
    volume,
    currentChapter,
    currentSegment,
    notice,
  } = playbackState;

  const isVisible = isPlaying || currentTime > 0 || Boolean(notice);
  const isRtl = activeBriefing.language === 'ur';
  const liveSegment = currentSegment ?? activeBriefing.transcript[0] ?? null;
  const isCoHost = liveSegment?.role === 'cohost';
  const speakerName =
    liveSegment?.speaker ||
    VOICE_CATALOG.find((v) => v.voiceId === activeBriefing.voice)?.displayName ||
    'Host';
  const artworkVariant = getArtworkVariantForBriefing(
    activeBriefing.id,
    activeBriefing.weatherSnapshot?.condition
  );
  const progressPercent = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const ringOffset = MINI_RING_CIRCUMFERENCE * (1 - progressPercent / 100);
  const activeChapterObj = currentChapter ?? activeBriefing.chapters[0] ?? null;
  const isCurrentStorySaved = Boolean(
    activeChapterObj && savedStoryIds.includes(activeChapterObj.id)
  );

  const previewChapter = scrubPreview
    ? activeBriefing.chapters.find(
        (ch) => scrubPreview.time >= ch.startTime && scrubPreview.time < ch.endTime
      ) ?? activeBriefing.chapters[activeBriefing.chapters.length - 1]
    : null;

  const handleScrubPointer = (event: React.PointerEvent<HTMLDivElement>) => {
    if (duration <= 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    setScrubPreview({ percent: ratio * 100, time: ratio * duration });
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    if (!Number.isNaN(val)) {
      audioService.seek(val);
    }
  };

  const showSkipBadge = (label: string) => {
    setSkipFlash({ id: Date.now(), label });
    if (skipTimerRef.current !== null) {
      window.clearTimeout(skipTimerRef.current);
    }
    skipTimerRef.current = window.setTimeout(() => setSkipFlash(null), 650);
  };

  const handleSkipRelative = (delta: number) => {
    triggerHaptic(6);
    audioService.seekRelative(delta);
    if (delta < 0) {
      setRewindTick((n) => n + 1);
      showSkipBadge(`${delta}s`);
    } else {
      setForwardTick((n) => n + 1);
      showSkipBadge(`+${delta}s`);
    }
  };

  const handlePrevChapter = () => {
    triggerHaptic(7);
    audioService.prevChapter();
  };

  const handleNextChapter = () => {
    triggerHaptic(7);
    audioService.nextChapter();
  };

  const cycleSpeed = () => {
    triggerHaptic(6);
    const currentIndex = PLAYBACK_SPEEDS.indexOf(playbackRate);
    const nextRate =
      currentIndex === -1 || currentIndex === PLAYBACK_SPEEDS.length - 1
        ? PLAYBACK_SPEEDS[0]
        : PLAYBACK_SPEEDS[currentIndex + 1];
    audioService.setPlaybackRate(nextRate);
    onPlaybackRateChange?.(nextRate);
  };

  const togglePlay = () => {
    triggerHaptic(8);
    if (isPlaying) {
      audioService.pause();
    } else {
      void audioService.play();
    }
  };

  const toggleMute = () => {
    triggerHaptic(6);
    audioService.setVolume(volume > 0 ? 0 : 1);
  };

  const handleOpenTranscriptFromSheet = () => {
    triggerHaptic(6);
    setIsExpanded(false);
    onOpenTranscript();
  };

  const handleMiniDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.y < -30 || info.velocity.y < -280) {
      triggerHaptic(8);
      setIsExpanded(true);
    }
  };

  const handleSheetDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.y > 105 || info.velocity.y > 480) {
      triggerHaptic(6);
      setIsExpanded(false);
    }
  };

  const renderPlayPauseIcon = (sizeClass: string, playOffsetClass = 'ml-0.5') => (
    <AnimatePresence mode="wait" initial={false}>
      <motion.span
        key={isPlaying ? 'pause' : 'play'}
        initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.72 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.72 }}
        transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
        className="flex items-center justify-center"
      >
        {isPlaying ? (
          <Pause className={`${sizeClass} fill-current`} />
        ) : (
          <Play className={`${sizeClass} fill-current ${playOffsetClass}`} />
        )}
      </motion.span>
    </AnimatePresence>
  );

  const renderRollingSpeed = () => (
    <AnimatePresence mode="wait" initial={false}>
      <motion.span
        key={playbackRate}
        initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 5 }}
        animate={{ opacity: 1, y: 0 }}
        exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -5 }}
        transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
        className="inline-block"
      >
        {playbackRate}x
      </motion.span>
    </AnimatePresence>
  );

  const clampedTooltipLeft = scrubPreview
    ? Math.max(10, Math.min(90, scrubPreview.percent))
    : 50;

  return (
    <>
      {/* Persistent Mini-Player Dock */}
      <AnimatePresence>
        {isVisible && !isExpanded && (
          <motion.div
            role="region"
            aria-label="Audio player"
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 20 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="fixed bottom-0 left-0 right-0 z-40 pb-[env(safe-area-inset-bottom)] pointer-events-none md:pointer-events-auto"
          >
            {/* Friendly playback notice (e.g., autoplay blocked or fallback voice) */}
            <AnimatePresence initial={false}>
              {notice && (
                <motion.div
                  key={notice.message}
                  role="status"
                  initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  className="pointer-events-auto mx-3 mb-2 md:mx-0 md:mb-0 rounded-xl md:rounded-none bg-amber-50 border border-amber-200 md:border-x-0 md:border-b px-3.5 py-2 text-xs text-amber-900 shadow-sm md:shadow-none"
                >
                  <div className="max-w-5xl mx-auto flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
                      <span className="line-clamp-2 sm:line-clamp-1">{notice.message}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => audioService.clearNotice()}
                      aria-label="Dismiss audio notice"
                      className="w-8 h-8 rounded-md text-amber-700 hover:bg-amber-100 flex items-center justify-center shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Mobile Floating Single-Row Mini-Player (swipe up or tap to expand) */}
            <motion.div
              drag={prefersReducedMotion ? false : 'y'}
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0.28, bottom: 0.04 }}
              onDragEnd={handleMiniDragEnd}
              className="md:hidden pointer-events-auto mx-3 mb-3 rounded-2xl bg-white/92 backdrop-blur-2xl ring-1 ring-slate-900/6 shadow-[0_14px_38px_-8px_rgba(15,23,42,0.18)] overflow-hidden touch-none"
            >
              <div className="h-[2.5px] w-full bg-slate-100">
                <div
                  className="h-full bg-gradient-to-r from-blue-600 to-blue-700 transition-[width] duration-150 ease-out"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>

              <div className="h-[60px] px-3 flex items-center justify-between gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    setIsExpanded(true);
                  }}
                  aria-label="Open full player"
                  className="flex items-center gap-3 min-w-0 flex-1 text-left rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  <div className="w-10 h-10 rounded-lg overflow-hidden bg-slate-100 ring-1 ring-inset ring-slate-900/8 shrink-0">
                    <EditionArtwork
                      variant={artworkVariant}
                      alt={activeBriefing.title}
                      className="w-full h-full"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div
                      dir={isRtl ? 'rtl' : 'ltr'}
                      className="text-[13px] font-semibold text-slate-900 truncate leading-tight"
                    >
                      {currentChapter ? currentChapter.title : activeBriefing.title}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate mt-0.5 flex items-center gap-1.5">
                      {isPlaying && (
                        <span
                          aria-hidden="true"
                          className="inline-flex items-end gap-[1.5px] h-2.5 shrink-0"
                        >
                          <span className="w-[2px] h-full bg-blue-700 rounded-full animate-eq-1" />
                          <span className="w-[2px] h-full bg-blue-700 rounded-full animate-eq-2" />
                          <span className="w-[2px] h-full bg-blue-700 rounded-full animate-eq-3" />
                        </span>
                      )}
                      <span className="truncate font-mono tabular-nums">
                        <span className="font-sans">{speakerName}</span> · {formatTime(currentTime)}
                      </span>
                    </div>
                  </div>
                </button>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={togglePlay}
                    className="relative w-10 h-10 rounded-full bg-slate-900 hover:bg-blue-700 active:scale-90 text-white flex items-center justify-center transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                    aria-label={isPlaying ? 'Pause briefing' : 'Play briefing'}
                  >
                    <svg
                      viewBox="0 0 40 40"
                      className="pointer-events-none absolute inset-0 w-full h-full -rotate-90"
                      aria-hidden="true"
                    >
                      <circle
                        cx="20"
                        cy="20"
                        r={MINI_RING_RADIUS}
                        fill="none"
                        stroke="rgba(255,255,255,0.18)"
                        strokeWidth="2"
                      />
                      <circle
                        cx="20"
                        cy="20"
                        r={MINI_RING_RADIUS}
                        fill="none"
                        stroke="#60A5FA"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeDasharray={MINI_RING_CIRCUMFERENCE}
                        strokeDashoffset={ringOffset}
                        className="transition-[stroke-dashoffset] duration-150 ease-out"
                      />
                    </svg>
                    {renderPlayPauseIcon('w-3.5 h-3.5')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(6);
                      setIsExpanded(true);
                    }}
                    aria-label="Expand player"
                    className="w-9 h-9 rounded-full text-slate-500 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    <ChevronUp className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </motion.div>

            {/* Desktop Sleek Single-Row Dock */}
            <div className="hidden md:block bg-white/88 backdrop-blur-2xl border-t border-slate-200/80 text-slate-900 shadow-[0_-10px_30px_-10px_rgba(15,23,42,0.08)]">
              <div
                onPointerMove={handleScrubPointer}
                onPointerEnter={handleScrubPointer}
                onPointerLeave={() => setScrubPreview(null)}
                onPointerCancel={() => setScrubPreview(null)}
                className="relative group w-full h-1 bg-slate-200/90 group-focus-within:ring-2 group-focus-within:ring-blue-600/35"
              >
                {/* Live hover/scrub preview bubble */}
                <AnimatePresence>
                  {scrubPreview && (
                    <motion.div
                      initial={{ opacity: 0, y: 4, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 4, scale: 0.96 }}
                      transition={{ duration: 0.12 }}
                      style={{ left: `${clampedTooltipLeft}%` }}
                      className="pointer-events-none absolute bottom-full mb-2.5 -translate-x-1/2 px-2.5 py-1 rounded-full bg-slate-900 text-white text-[11px] font-medium shadow-lg whitespace-nowrap flex items-center gap-1.5 z-50"
                    >
                      <span className="font-mono tabular-nums">{formatTime(scrubPreview.time)}</span>
                      {previewChapter && (
                        <>
                          <span className="text-slate-500" aria-hidden="true">
                            ·
                          </span>
                          <span className="max-w-[180px] truncate">{previewChapter.title}</span>
                        </>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>

                <div
                  className="h-full bg-gradient-to-r from-blue-600 to-blue-700 transition-[width] duration-150 ease-out"
                  style={{ width: `${progressPercent}%` }}
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-blue-700 ring-2 ring-white shadow-sm scale-0 group-hover:scale-100 group-focus-within:scale-100 transition-transform duration-150"
                  style={{ left: `${progressPercent}%` }}
                />
                {activeBriefing.chapters.map((ch) => {
                  const markerPercent = duration > 0 ? (ch.startTime / duration) * 100 : 0;
                  if (markerPercent <= 0 || markerPercent >= 100) return null;
                  return (
                    <div
                      key={ch.id}
                      aria-hidden="true"
                      className="absolute top-0 bottom-0 w-px bg-white/90 pointer-events-none"
                      style={{ left: `${markerPercent}%` }}
                    />
                  );
                })}
                <input
                  type="range"
                  min="0"
                  max={duration || 100}
                  step="0.5"
                  value={currentTime}
                  onChange={handleSeek}
                  className="absolute -top-2.5 left-0 right-0 w-full h-6 opacity-0 cursor-pointer"
                  aria-label="Seek audio position"
                />
              </div>

              <div className="max-w-6xl mx-auto px-6 h-[72px] grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-4">
                <button
                  type="button"
                  onClick={() => setIsExpanded(true)}
                  aria-label="Open full player"
                  className="flex items-center gap-3 min-w-0 text-left rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  <div className="w-11 h-11 rounded-lg overflow-hidden bg-slate-100 ring-1 ring-inset ring-slate-900/8 shrink-0">
                    <EditionArtwork
                      variant={artworkVariant}
                      alt={activeBriefing.title}
                      className="w-full h-full"
                    />
                  </div>
                  <div className="min-w-0">
                    <div
                      dir={isRtl ? 'rtl' : 'ltr'}
                      className="text-sm font-semibold text-slate-900 truncate leading-snug"
                    >
                      {activeBriefing.title}
                    </div>
                    <div className="text-xs text-slate-500 truncate flex items-center gap-1.5">
                      <span>{currentChapter ? currentChapter.title : 'Briefing'}</span>
                      <span aria-hidden="true">·</span>
                      <span className={isCoHost ? 'text-teal-700 font-medium' : 'text-blue-700 font-medium'}>
                        {speakerName}
                      </span>
                    </div>
                  </div>
                </button>

                <div className="flex items-center justify-center gap-1.5">
                  <button
                    type="button"
                    onClick={handlePrevChapter}
                    className="w-10 h-10 rounded-full flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 active:scale-90 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                    aria-label="Previous story"
                    title="Previous story"
                  >
                    <SkipBack className="w-[18px] h-[18px]" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSkipRelative(-15)}
                    className="relative w-10 h-10 rounded-full flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 active:scale-90 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                    aria-label="Back 15 seconds"
                    title="Back 15 seconds"
                  >
                    <motion.span
                      key={rewindTick}
                      initial={rewindTick > 0 && !prefersReducedMotion ? { rotate: -38 } : false}
                      animate={{ rotate: 0 }}
                      transition={{ type: 'spring', stiffness: 420, damping: 18 }}
                      className="flex items-center justify-center"
                    >
                      <RotateCcw className="w-5 h-5 stroke-[1.75]" />
                    </motion.span>
                    <span
                      aria-hidden="true"
                      className="absolute text-[8px] font-bold font-mono tabular-nums mt-0.5"
                    >
                      15
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={togglePlay}
                    className="w-11 h-11 rounded-full bg-slate-900 hover:bg-blue-700 active:scale-90 text-white flex items-center justify-center transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
                    aria-label={isPlaying ? 'Pause briefing' : 'Play briefing'}
                    title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
                  >
                    {renderPlayPauseIcon('w-4 h-4')}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSkipRelative(15)}
                    className="relative w-10 h-10 rounded-full flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 active:scale-90 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                    aria-label="Forward 15 seconds"
                    title="Forward 15 seconds"
                  >
                    <motion.span
                      key={forwardTick}
                      initial={forwardTick > 0 && !prefersReducedMotion ? { rotate: 38 } : false}
                      animate={{ rotate: 0 }}
                      transition={{ type: 'spring', stiffness: 420, damping: 18 }}
                      className="flex items-center justify-center"
                    >
                      <RotateCw className="w-5 h-5 stroke-[1.75]" />
                    </motion.span>
                    <span
                      aria-hidden="true"
                      className="absolute text-[8px] font-bold font-mono tabular-nums mt-0.5"
                    >
                      15
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleNextChapter}
                    className="w-10 h-10 rounded-full flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 active:scale-90 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                    aria-label="Next story"
                    title="Next story"
                  >
                    <SkipForward className="w-[18px] h-[18px]" />
                  </button>
                </div>

                <div className="flex items-center justify-end gap-2">
                  <span className="text-xs font-mono tabular-nums text-slate-500 mr-1 whitespace-nowrap">
                    {formatTime(currentTime)} / {formatTime(duration)}
                  </span>

                  <button
                    type="button"
                    onClick={cycleSpeed}
                    className="min-h-[36px] min-w-[44px] px-2 text-xs font-mono tabular-nums font-semibold rounded-lg text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                    aria-label={`Playback speed ${playbackRate}x`}
                    title="Speed"
                  >
                    {renderRollingSpeed()}
                  </button>

                  <div className="relative" ref={volumeRef}>
                    <button
                      type="button"
                      onClick={() => setShowVolumeSlider((prev) => !prev)}
                      className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                      aria-label="Adjust volume"
                      aria-expanded={showVolumeSlider}
                      title="Volume"
                    >
                      {volume === 0 ? (
                        <VolumeX className="w-4 h-4 text-red-600" />
                      ) : (
                        <Volume2 className="w-4 h-4" />
                      )}
                    </button>

                    <AnimatePresence>
                      {showVolumeSlider && (
                        <motion.div
                          initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.96 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.96 }}
                          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                          className="origin-bottom-right absolute bottom-full mb-2.5 right-0 bg-white/95 backdrop-blur-xl px-3 py-2.5 rounded-xl border border-slate-200 shadow-xl flex items-center gap-2.5 z-50"
                        >
                          <button
                            type="button"
                            onClick={toggleMute}
                            aria-label={volume === 0 ? 'Unmute audio' : 'Mute audio'}
                            className="text-slate-600 hover:text-slate-900 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                          >
                            {volume === 0 ? (
                              <VolumeX className="w-4 h-4 text-red-600" />
                            ) : (
                              <Volume2 className="w-4 h-4" />
                            )}
                          </button>
                          <input
                            type="range"
                            min="0"
                            max="1"
                            step="0.05"
                            value={volume}
                            aria-label="Volume level"
                            onChange={(e) => audioService.setVolume(parseFloat(e.target.value))}
                            className="w-24 accent-blue-700 cursor-pointer"
                          />
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>

                  <button
                    type="button"
                    onClick={onOpenTranscript}
                    aria-label="Read transcript"
                    className="min-h-[36px] inline-flex items-center gap-1.5 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    <FileText className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                    <span>Read along</span>
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Expandable Full-Screen Now Playing Sheet (swipe down on handle/header to dismiss) */}
      <AnimatePresence>
        {isExpanded && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Now playing"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => setIsExpanded(false)}
            className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-end md:items-center justify-center md:p-6"
          >
            <motion.div
              drag={prefersReducedMotion ? false : 'y'}
              dragControls={dragControls}
              dragListener={false}
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0.04, bottom: 0.55 }}
              onDragEnd={handleSheetDragEnd}
              initial={prefersReducedMotion ? { opacity: 0 } : { y: '100%' }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { y: '100%' }}
              transition={{ type: 'spring', stiffness: 320, damping: 32 }}
              onClick={(e) => e.stopPropagation()}
              className="relative w-full md:max-w-md h-[100dvh] md:h-auto md:max-h-[90vh] bg-white md:rounded-3xl md:border md:border-slate-200/90 shadow-2xl flex flex-col justify-between px-6 pt-3 pb-[max(2rem,env(safe-area-inset-bottom))] overflow-y-auto overflow-x-hidden"
            >
              {/* Speaker-reactive soft ambient top wash (crossfades blue for host, teal for co-host) */}
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-x-0 top-0 h-80 transition-opacity duration-1000 bg-gradient-to-b from-blue-50/85 via-blue-50/20 to-transparent ${
                  isCoHost ? 'opacity-0' : 'opacity-100'
                }`}
              />
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-x-0 top-0 h-80 transition-opacity duration-1000 bg-gradient-to-b from-teal-50/85 via-teal-50/20 to-transparent ${
                  isCoHost ? 'opacity-100' : 'opacity-0'
                }`}
              />

              {/* Draggable Top Handle & Header */}
              <div
                onPointerDown={(e) => dragControls.start(e)}
                className="relative z-10 touch-none cursor-grab active:cursor-grabbing"
              >
                <div className="w-10 h-1 rounded-full bg-slate-300/80 mx-auto mb-3 md:hidden" aria-hidden="true" />
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setIsExpanded(false)}
                    aria-label="Close full player"
                    className="w-11 h-11 -ml-2 rounded-full flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-slate-900/5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    <ChevronDown className="w-6 h-6" />
                  </button>
                  <span className="text-xs font-semibold text-slate-500">Now playing</span>
                  <button
                    type="button"
                    onClick={cycleSpeed}
                    aria-label={`Playback speed ${playbackRate}x`}
                    className="min-h-[44px] min-w-[44px] -mr-2 px-2 rounded-full text-xs font-mono tabular-nums font-semibold text-slate-700 hover:bg-slate-900/5 transition-colors overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    {renderRollingSpeed()}
                  </button>
                </div>
              </div>

              {/* Artwork, Title & Live Spoken Line */}
              <div className="relative z-10 my-auto py-4 flex flex-col items-center text-center">
                <TiltArtwork
                  variant={artworkVariant}
                  alt={activeBriefing.title}
                  isPlaying={isPlaying}
                  sizeClassName="w-52 h-52 sm:w-60 sm:h-60"
                  radiusClassName="rounded-3xl"
                  restingScale={0.93}
                  playingScale={1}
                />

                <h2
                  dir={isRtl ? 'rtl' : 'ltr'}
                  className="mt-6 font-display text-xl sm:text-2xl font-semibold tracking-tight text-slate-950 leading-snug max-w-sm"
                >
                  {activeBriefing.title}
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  {currentChapter ? currentChapter.title : activeBriefing.date}
                </p>

                {liveSegment && (
                  <div className="mt-5 w-full rounded-2xl bg-white/85 backdrop-blur-md border border-slate-200/80 shadow-[0_8px_24px_-16px_rgba(15,23,42,0.12)] px-4 py-3.5 text-center">
                    <div className="flex items-center justify-center gap-2.5">
                      <span
                        className={`text-xs font-semibold transition-colors duration-300 ${
                          isCoHost ? 'text-teal-700' : 'text-blue-700'
                        }`}
                      >
                        {speakerName}
                      </span>
                      <span
                        aria-hidden="true"
                        className={`inline-flex items-end gap-[2px] h-3.5 transition-colors duration-300 ${
                          isCoHost ? 'text-teal-600' : 'text-blue-600'
                        }`}
                      >
                        {WAVE_BARS.map((bar) => (
                          <span
                            key={bar.id}
                            className={`w-[2px] rounded-full bg-current transition-all ${
                              isPlaying ? `h-full ${bar.anim}` : `${bar.rest} opacity-35`
                            }`}
                          />
                        ))}
                      </span>
                    </div>
                    <AnimatePresence mode="wait">
                      <motion.p
                        key={liveSegment.id}
                        initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -5 }}
                        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                        dir={isRtl ? 'rtl' : 'ltr'}
                        className="mt-1.5 text-sm text-slate-700 leading-relaxed line-clamp-3 min-h-[2.75rem]"
                      >
                        {liveSegment.text}
                      </motion.p>
                    </AnimatePresence>
                    <div className="mt-2.5 flex items-center justify-center gap-4 text-xs font-medium text-slate-500">
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(6);
                          audioService.replayCurrentSegment();
                        }}
                        className="py-1 px-2.5 rounded-full hover:text-slate-900 hover:bg-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                      >
                        Repeat line
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(6);
                          audioService.nextSegment();
                        }}
                        className="py-1 px-2.5 rounded-full hover:text-slate-900 hover:bg-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                      >
                        Next line
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Thumb-Zone Scrubber & Transport */}
              <div className="relative z-10 space-y-5">
                {/* Floating skip confirmation micro-badge */}
                <div className="relative h-0 flex justify-center pointer-events-none">
                  <AnimatePresence>
                    {skipFlash && (
                      <motion.span
                        key={skipFlash.id}
                        initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.9 }}
                        animate={{ opacity: 1, y: -28, scale: 1 }}
                        exit={{ opacity: 0, y: -36 }}
                        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                        className="px-2.5 py-0.5 rounded-full bg-slate-900 text-white text-[11px] font-mono font-semibold shadow-md"
                      >
                        {skipFlash.label}
                      </motion.span>
                    )}
                  </AnimatePresence>
                </div>

                <div>
                  <div
                    onPointerMove={handleScrubPointer}
                    onPointerDown={handleScrubPointer}
                    onPointerUp={() => setScrubPreview(null)}
                    onPointerLeave={() => setScrubPreview(null)}
                    onPointerCancel={() => setScrubPreview(null)}
                    className="relative group w-full h-1.5 rounded-full bg-slate-200"
                  >
                    <AnimatePresence>
                      {scrubPreview && (
                        <motion.div
                          initial={{ opacity: 0, y: 4, scale: 0.96 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: 4, scale: 0.96 }}
                          transition={{ duration: 0.12 }}
                          style={{ left: `${clampedTooltipLeft}%` }}
                          className="pointer-events-none absolute bottom-full mb-3 -translate-x-1/2 px-2.5 py-1 rounded-full bg-slate-900 text-white text-[11px] font-medium shadow-lg whitespace-nowrap flex items-center gap-1.5"
                        >
                          <span className="font-mono tabular-nums">
                            {formatTime(scrubPreview.time)}
                          </span>
                          {previewChapter && (
                            <>
                              <span className="text-slate-500" aria-hidden="true">
                                ·
                              </span>
                              <span className="max-w-[140px] truncate">{previewChapter.title}</span>
                            </>
                          )}
                        </motion.div>
                      )}
                    </AnimatePresence>

                    <div
                      className="h-full rounded-full bg-gradient-to-r from-blue-600 to-blue-700 transition-[width] duration-150 ease-out"
                      style={{ width: `${progressPercent}%` }}
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-blue-700 ring-2 ring-white shadow-md transition-transform duration-150 group-hover:scale-125 group-focus-within:scale-125"
                      style={{ left: `${progressPercent}%` }}
                    />
                    <input
                      type="range"
                      min="0"
                      max={duration || 100}
                      step="0.5"
                      value={currentTime}
                      onChange={handleSeek}
                      aria-label="Seek audio position"
                      className="absolute -top-3 left-0 right-0 w-full h-7 opacity-0 cursor-pointer"
                    />
                  </div>
                  <div className="mt-2 flex items-center justify-between text-xs font-mono tabular-nums text-slate-500">
                    <span>{formatTime(currentTime)}</span>
                    <span>-{formatTime(Math.max(0, duration - currentTime))}</span>
                  </div>
                </div>

                <div className="flex items-center justify-between max-w-[300px] mx-auto">
                  <button
                    type="button"
                    onClick={handlePrevChapter}
                    aria-label="Previous story"
                    className="w-11 h-11 rounded-full flex items-center justify-center text-slate-700 hover:bg-slate-100 active:scale-90 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    <SkipBack className="w-5 h-5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSkipRelative(-15)}
                    aria-label="Back 15 seconds"
                    className="relative w-12 h-12 rounded-full flex items-center justify-center text-slate-800 hover:bg-slate-100 active:scale-90 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    <motion.span
                      key={rewindTick}
                      initial={rewindTick > 0 && !prefersReducedMotion ? { rotate: -40 } : false}
                      animate={{ rotate: 0 }}
                      transition={{ type: 'spring', stiffness: 420, damping: 18 }}
                      className="flex items-center justify-center"
                    >
                      <RotateCcw className="w-6 h-6 stroke-[1.75]" />
                    </motion.span>
                    <span
                      aria-hidden="true"
                      className="absolute text-[9px] font-bold font-mono tabular-nums mt-0.5"
                    >
                      15
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={togglePlay}
                    aria-label={isPlaying ? 'Pause briefing' : 'Play briefing'}
                    className="w-16 h-16 rounded-full bg-gradient-to-b from-slate-800 to-slate-950 hover:from-blue-600 hover:to-blue-700 active:scale-90 text-white flex items-center justify-center shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_14px_28px_-8px_rgba(15,23,42,0.38)] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
                  >
                    {renderPlayPauseIcon('w-7 h-7', 'ml-1')}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSkipRelative(15)}
                    aria-label="Forward 15 seconds"
                    className="relative w-12 h-12 rounded-full flex items-center justify-center text-slate-800 hover:bg-slate-100 active:scale-90 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    <motion.span
                      key={forwardTick}
                      initial={forwardTick > 0 && !prefersReducedMotion ? { rotate: 40 } : false}
                      animate={{ rotate: 0 }}
                      transition={{ type: 'spring', stiffness: 420, damping: 18 }}
                      className="flex items-center justify-center"
                    >
                      <RotateCw className="w-6 h-6 stroke-[1.75]" />
                    </motion.span>
                    <span
                      aria-hidden="true"
                      className="absolute text-[9px] font-bold font-mono tabular-nums mt-0.5"
                    >
                      15
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleNextChapter}
                    aria-label="Next story"
                    className="w-11 h-11 rounded-full flex items-center justify-center text-slate-700 hover:bg-slate-100 active:scale-90 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    <SkipForward className="w-5 h-5" />
                  </button>
                </div>

                <div className="flex items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleOpenTranscriptFromSheet}
                    className="min-h-[44px] px-3.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Read along</span>
                  </button>

                  {activeChapterObj && isVerifiableCategory(activeChapterObj.category) && onVerifyChapter && (
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(6);
                        setIsExpanded(false);
                        onVerifyChapter(activeChapterObj.id);
                      }}
                      aria-label="Verify current story"
                      title="Verify story"
                      className="w-11 h-11 rounded-full bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 active:scale-90 flex items-center justify-center shrink-0 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                    >
                      <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}

                  {activeChapterObj && onToggleSaveStory && (
                    <motion.button
                      type="button"
                      whileTap={prefersReducedMotion ? undefined : { scale: 0.88 }}
                      onClick={() => {
                        triggerHaptic(10);
                        onToggleSaveStory(activeChapterObj.id, activeChapterObj.title);
                      }}
                      aria-pressed={isCurrentStorySaved}
                      aria-label={isCurrentStorySaved ? 'Remove saved story' : 'Save story'}
                      title={isCurrentStorySaved ? 'Saved' : 'Save story'}
                      className={`w-11 sm:w-auto sm:px-3.5 h-11 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                        isCurrentStorySaved
                          ? 'bg-blue-50 text-blue-700 border border-blue-200'
                          : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                      }`}
                    >
                      <Bookmark
                        className={`w-4 h-4 shrink-0 ${isCurrentStorySaved ? 'fill-current' : ''}`}
                        aria-hidden="true"
                      />
                      <span className="hidden sm:inline">
                        {isCurrentStorySaved ? 'Saved' : 'Save'}
                      </span>
                    </motion.button>
                  )}

                  {onOpenWhatsApp && (
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(6);
                        setIsExpanded(false);
                        onOpenWhatsApp();
                      }}
                      aria-label="Send on WhatsApp"
                      title="Send on WhatsApp"
                      className="w-11 h-11 rounded-full bg-slate-100 hover:bg-emerald-50 text-slate-700 hover:text-emerald-700 active:scale-90 flex items-center justify-center shrink-0 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
                    >
                      <MessageCircle className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={toggleMute}
                    aria-label={volume === 0 ? 'Unmute' : 'Mute'}
                    title={volume === 0 ? 'Unmute' : 'Mute'}
                    className="w-11 h-11 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 active:scale-90 flex items-center justify-center shrink-0 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    {volume === 0 ? (
                      <VolumeX className="w-4 h-4 text-red-600" />
                    ) : (
                      <Volume2 className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
