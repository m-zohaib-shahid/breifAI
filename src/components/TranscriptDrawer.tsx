import React, { useEffect, useRef, useState } from 'react';
import {
  AnimatePresence,
  motion,
  PanInfo,
  useDragControls,
  useReducedMotion,
} from 'motion/react';
import { X, Play, Pause, Check, Copy, AlertCircle, ArrowDown, ShieldCheck } from 'lucide-react';
import { Briefing } from '../types/briefing';
import { AudioPlaybackState, audioService } from '../services/audioService';
import { triggerHaptic } from '../utils/haptics';
import { isVerifiableCategory } from '../utils/verification';
import { lockBodyScroll } from '../utils/scrollLock';
import { useIsDesktop } from '../utils/useIsDesktop';

interface TranscriptDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  briefing: Briefing | null;
  playbackState: AudioPlaybackState;
  onVerifyChapter?: (chapterId: string) => void;
}

function formatTime(secs: number): string {
  const safeSecs = Math.max(0, Math.floor(secs));
  const m = Math.floor(safeSecs / 60);
  const s = safeSecs % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export const TranscriptDrawer: React.FC<TranscriptDrawerProps> = ({
  isOpen,
  onClose,
  briefing,
  playbackState,
  onVerifyChapter,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const isDesktop = useIsDesktop(640);
  const dragControls = useDragControls();
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'error'>('idle');
  const [isAutoFollow, setIsAutoFollow] = useState(true);

  const copyTimerRef = useRef<number | null>(null);
  const segmentRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const chapterTabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const { currentTime, isPlaying } = playbackState;

  const activeSegmentId = briefing
    ? briefing.transcript.find((seg) => currentTime >= seg.startTime && currentTime < seg.endTime)
        ?.id ?? null
    : null;

  const activeChapterId = briefing
    ? briefing.chapters.find((ch) => currentTime >= ch.startTime && currentTime < ch.endTime)?.id ??
      null
    : null;

  useEffect(() => {
    if (isOpen) {
      setIsAutoFollow(true);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !activeChapterId) return;
    chapterTabRefs.current[activeChapterId]?.scrollIntoView({
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
      inline: 'center',
      block: 'nearest',
    });
  }, [isOpen, activeChapterId, prefersReducedMotion]);

  useEffect(() => {
    if (!isOpen) return;
    const releaseScroll = lockBodyScroll();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      releaseScroll();
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || !isAutoFollow || !activeSegmentId) return;
    const target = segmentRefs.current[activeSegmentId];
    if (target) {
      target.scrollIntoView({
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
        block: 'center',
      });
    }
  }, [isOpen, isAutoFollow, activeSegmentId, prefersReducedMotion]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  if (!briefing) return null;

  const isRtl = briefing.language === 'ur';

  const handleCopyTranscript = async () => {
    triggerHaptic(6);
    const fullText = briefing.transcript
      .map((t) => `[${formatTime(t.startTime)}] ${t.speaker ? `${t.speaker}: ` : ''}${t.text}`)
      .join('\n\n');

    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }

    try {
      await navigator.clipboard.writeText(fullText);
      setCopyStatus('copied');
      copyTimerRef.current = window.setTimeout(() => setCopyStatus('idle'), 2000);
    } catch {
      setCopyStatus('error');
      copyTimerRef.current = window.setTimeout(() => setCopyStatus('idle'), 3000);
    }
  };

  const handleBackToLive = () => {
    triggerHaptic(6);
    setIsAutoFollow(true);
    if (activeSegmentId) {
      segmentRefs.current[activeSegmentId]?.scrollIntoView({
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
        block: 'center',
      });
    }
  };

  const handleSheetDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.y > 95 || info.velocity.y > 460) {
      triggerHaptic(6);
      onClose();
    }
  };

  const panelInitial = prefersReducedMotion
    ? { opacity: 0 }
    : isDesktop
      ? { x: '100%' }
      : { y: '100%' };
  const panelAnimate = prefersReducedMotion ? { opacity: 1 } : { x: 0, y: 0 };
  const panelExit = prefersReducedMotion
    ? { opacity: 0 }
    : isDesktop
      ? { x: '100%' }
      : { y: '100%' };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="transcript-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-50 overflow-hidden bg-slate-900/35 backdrop-blur-sm flex items-end sm:items-stretch sm:justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Read along transcript"
          onClick={onClose}
        >
          <motion.div
            key="transcript-panel"
            drag={isDesktop || prefersReducedMotion ? false : 'y'}
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.03, bottom: 0.48 }}
            onDragEnd={handleSheetDragEnd}
            initial={panelInitial}
            animate={panelAnimate}
            exit={panelExit}
            transition={{ type: 'spring', stiffness: 360, damping: 36 }}
            className="relative w-full sm:max-w-xl bg-white rounded-t-3xl sm:rounded-none sm:border-l border-slate-200 shadow-2xl flex flex-col h-[92dvh] sm:h-full text-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Mobile grab handle & Header */}
            <div
              onPointerDown={(e) => {
                if (!isDesktop && !prefersReducedMotion) dragControls.start(e);
              }}
              className="touch-none sm:touch-auto bg-white shrink-0"
            >
              <div className="pt-3 pb-1 flex justify-center sm:hidden" aria-hidden="true">
                <div className="w-10 h-1 rounded-full bg-slate-200" />
              </div>

              <div className="px-5 sm:px-6 py-3.5 sm:py-5 border-b border-slate-200/80 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-display text-lg sm:text-xl font-semibold tracking-tight text-slate-950">
                    Read along
                  </h2>
                  <p
                    dir={isRtl ? 'rtl' : 'ltr'}
                    className="text-xs text-slate-500 truncate mt-0.5"
                  >
                    {briefing.title}
                  </p>
                </div>
                <div
                  onPointerDown={(e) => e.stopPropagation()}
                  className="flex items-center gap-1.5 shrink-0"
                >
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(8);
                    if (isPlaying) {
                      audioService.pause();
                    } else {
                      void audioService.play();
                    }
                  }}
                  aria-label={isPlaying ? 'Pause briefing' : 'Play briefing'}
                  className="w-10 h-10 rounded-full bg-gradient-to-b from-blue-600 to-blue-700 hover:from-blue-600 hover:to-blue-800 active:scale-90 text-white flex items-center justify-center shadow-xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  {isPlaying ? (
                    <Pause className="w-4 h-4 fill-current" />
                  ) : (
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleCopyTranscript}
                  aria-label="Copy transcript"
                  title="Copy transcript"
                  className={`h-10 rounded-full flex items-center justify-center gap-1.5 text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                    copyStatus === 'copied'
                      ? 'px-3 bg-green-50 text-green-700 border border-green-200'
                      : 'w-10 bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  {copyStatus === 'copied' ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Copied</span>
                    </>
                  ) : copyStatus === 'error' ? (
                    <AlertCircle className="w-4 h-4 text-red-600" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close transcript"
                  className="w-10 h-10 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  <X className="w-5 h-5" />
                </button>
                </div>
              </div>
            </div>

            {/* Clean horizontal story jump bar */}
            <div className="px-5 sm:px-6 py-2.5 bg-slate-50/80 border-b border-slate-200/70 overflow-x-auto no-scrollbar flex items-center gap-1.5 shrink-0">
              {briefing.chapters.map((ch) => {
                const isCurrent = ch.id === activeChapterId;
                return (
                  <button
                    key={ch.id}
                    ref={(el) => {
                      chapterTabRefs.current[ch.id] = el;
                    }}
                    type="button"
                    onClick={() => {
                      triggerHaptic(6);
                      setIsAutoFollow(true);
                      audioService.seek(ch.startTime);
                    }}
                    className={`min-h-[34px] px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                      isCurrent
                        ? 'bg-slate-900 text-white'
                        : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {ch.title}
                  </button>
                );
              })}
            </div>

            {/* Readable chapter transcript with auto-scroll sync */}
            <div
              onWheel={() => {
                if (isPlaying || currentTime > 0) setIsAutoFollow(false);
              }}
              onTouchMove={() => {
                if (isPlaying || currentTime > 0) setIsAutoFollow(false);
              }}
              className="flex-1 overflow-y-auto px-5 sm:px-6 pb-[max(2.5rem,env(safe-area-inset-bottom))] divide-y divide-slate-100"
            >
              {briefing.chapters.map((chapter) => {
                const segments = briefing.transcript.filter((t) => t.chapterId === chapter.id);

                return (
                  <section key={chapter.id} className="py-5">
                    <div className="flex items-center justify-between gap-3 mb-2">
                      <h3 className="text-sm font-semibold text-slate-900">{chapter.title}</h3>
                      <div className="flex items-center gap-2 shrink-0">
                        {onVerifyChapter && isVerifiableCategory(chapter.category) && (
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic(6);
                              onVerifyChapter(chapter.id);
                            }}
                            className="min-h-[38px] sm:min-h-[32px] px-2 rounded-md text-xs font-medium text-slate-500 hover:text-blue-700 hover:bg-blue-50 inline-flex items-center gap-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Verify</span>
                          </button>
                        )}
                        <span className="text-xs font-mono tabular-nums text-slate-400">
                          {formatTime(chapter.startTime)}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1">
                      {segments.map((seg) => {
                        const isSegmentActive = seg.id === activeSegmentId;
                        const isCoHost = seg.role === 'cohost';

                        return (
                          <button
                            key={seg.id}
                            ref={(el) => {
                              segmentRefs.current[seg.id] = el;
                            }}
                            type="button"
                            onClick={() => {
                              triggerHaptic(6);
                              setIsAutoFollow(true);
                              audioService.seek(seg.startTime);
                              if (!isPlaying) void audioService.play();
                            }}
                            className={`w-full text-left px-3 py-2.5 rounded-xl text-[15px] transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                              isSegmentActive
                                ? isCoHost
                                  ? 'bg-teal-50/90 text-slate-950 font-medium'
                                  : 'bg-blue-50 text-slate-950 font-medium'
                                : 'text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            {seg.speaker && (
                              <div
                                className={`text-xs font-semibold mb-0.5 ${
                                  isCoHost ? 'text-teal-700' : 'text-blue-700'
                                }`}
                              >
                                {seg.speaker}
                              </div>
                            )}
                            <p dir={isRtl ? 'rtl' : 'ltr'} className="leading-relaxed">
                              {seg.text}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>

            {/* Floating "Back to live" pill when user scrolls away */}
            <AnimatePresence>
              {!isAutoFollow && activeSegmentId && (isPlaying || currentTime > 0) && (
                <motion.div
                  key="back-to-live"
                  initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.94 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.94 }}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  className="pointer-events-none absolute bottom-[max(1.25rem,env(safe-area-inset-bottom))] inset-x-0 flex justify-center"
                >
                  <button
                    type="button"
                    onClick={handleBackToLive}
                    className="pointer-events-auto min-h-[38px] px-4 rounded-full bg-slate-900 hover:bg-blue-700 active:scale-95 text-white text-xs font-semibold shadow-lg shadow-slate-900/20 inline-flex items-center gap-1.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
                  >
                    <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Back to live</span>
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
