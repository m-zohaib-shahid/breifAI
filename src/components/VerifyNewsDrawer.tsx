import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AnimatePresence,
  motion,
  PanInfo,
  useDragControls,
  useReducedMotion,
} from 'motion/react';
import {
  X,
  ShieldCheck,
  CheckCircle2,
  Clock,
  HelpCircle,
  Info,
  ExternalLink,
  Play,
  RefreshCw,
  Search,
  ChevronDown,
  Pencil,
  FileText,
} from 'lucide-react';
import { Briefing } from '../types/briefing';
import {
  buildChapterSearchQuery,
  buildIndependentOutletLinks,
  buildSearchQueryFromClaim,
  fetchLiveNewsCoverage,
  getChapterSpokenText,
  getDefaultVerifiableChapter,
  getVerifiableChapters,
  LiveCoverageArticle,
  VerificationResult,
  VerificationVerdict,
  verifyStoryOnline,
} from '../utils/verification';
import { triggerHaptic } from '../utils/haptics';
import { lockBodyScroll } from '../utils/scrollLock';
import { useIsDesktop } from '../utils/useIsDesktop';

interface VerifyNewsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  briefing: Briefing | null;
  initialChapterId: string | null;
  onJumpToChapter: (startTime: number) => void;
}

const CUSTOM_MODE_ID = '__custom__';
const MAX_CUSTOM_CLAIM_LENGTH = 400;
const VISIBLE_COVERAGE_LIMIT = 4;

const VERDICT_META: Record<
  VerificationVerdict,
  {
    label: string;
    surfaceClass: string;
    iconClass: string;
    icon: React.FC<{ className?: string; 'aria-hidden'?: boolean }>;
  }
> = {
  supported: {
    label: 'Supported by recent reporting',
    surfaceClass: 'bg-emerald-50 text-emerald-950 border-b border-emerald-200/80',
    iconClass: 'text-emerald-700',
    icon: CheckCircle2,
  },
  mixed: {
    label: 'Mixed or needs context',
    surfaceClass: 'bg-amber-50 text-amber-950 border-b border-amber-200/80',
    iconClass: 'text-amber-700',
    icon: Info,
  },
  outdated: {
    label: 'Figures may have changed',
    surfaceClass: 'bg-amber-50 text-amber-950 border-b border-amber-200/80',
    iconClass: 'text-amber-700',
    icon: Clock,
  },
  unconfirmed: {
    label: 'Not confirmed in recent reports',
    surfaceClass: 'bg-slate-100 text-slate-900 border-b border-slate-200',
    iconClass: 'text-slate-600',
    icon: HelpCircle,
  },
};

function formatTimestamp(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

function formatCheckedTime(iso: string): string {
  try {
    const date = new Date(iso);
    const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
    if (diffSec < 60) return 'Just now';
    return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  } catch {
    return 'Just now';
  }
}

function formatPublishedAge(iso: string | null): string | null {
  if (!iso) return null;
  try {
    const date = new Date(iso);
    const diffMin = Math.floor((Date.now() - date.getTime()) / 60_000);
    if (diffMin < 1) return 'Just now';
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHrs = Math.floor(diffMin / 60);
    if (diffHrs < 24) return `${diffHrs}h ago`;
    const diffDays = Math.floor(diffHrs / 24);
    if (diffDays < 7) return `${diffDays}d ago`;
    return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  } catch {
    return null;
  }
}

export const VerifyNewsDrawer: React.FC<VerifyNewsDrawerProps> = ({
  isOpen,
  onClose,
  briefing,
  initialChapterId,
  onJumpToChapter,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const isDesktop = useIsDesktop(640);
  const dragControls = useDragControls();
  const verifiableChapters = useMemo(() => getVerifiableChapters(briefing), [briefing]);

  const [selectedId, setSelectedId] = useState<string>(CUSTOM_MODE_ID);
  const [customClaim, setCustomClaim] = useState('');
  const [customResult, setCustomResult] = useState<VerificationResult | null>(null);
  const [resultsByKey, setResultsByKey] = useState<Record<string, VerificationResult>>({});
  const [coverageByKey, setCoverageByKey] = useState<Record<string, LiveCoverageArticle[]>>({});
  const [queryOverrides, setQueryOverrides] = useState<Record<string, string>>({});
  const [isEditingQuery, setIsEditingQuery] = useState(false);
  const [queryDraft, setQueryDraft] = useState('');
  const [isQuoteExpanded, setIsQuoteExpanded] = useState(false);

  const [isLoadingCoverage, setIsLoadingCoverage] = useState(false);
  const [coverageError, setCoverageError] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const coverageAbortRef = useRef<AbortController | null>(null);
  const coverageRef = useRef<Record<string, LiveCoverageArticle[]>>({});
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const queryInputRef = useRef<HTMLInputElement | null>(null);
  const onCloseRef = useRef(onClose);

  coverageRef.current = coverageByKey;
  onCloseRef.current = onClose;

  const cancelPending = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    if (coverageAbortRef.current) {
      coverageAbortRef.current.abort();
      coverageAbortRef.current = null;
    }
  }, []);

  const runVerification = useCallback(
    async (cacheKey: string, claim: string, title: string | undefined, isCustom: boolean) => {
      if (!briefing) return;
      const trimmed = claim.trim();
      if (trimmed.length < 5) {
        setCheckError('Enter at least a short headline or claim to check.');
        return;
      }

      if (abortRef.current) {
        abortRef.current.abort();
      }
      const controller = new AbortController();
      abortRef.current = controller;

      setIsChecking(true);
      setCheckError(null);

      try {
        const result = await verifyStoryOnline(
          {
            claim: trimmed,
            title,
            region: briefing.countryCode,
            language: briefing.language,
          },
          controller.signal
        );
        if (controller.signal.aborted) return;

        if (isCustom) {
          setCustomResult(result);
        } else {
          setResultsByKey((prev) => ({ ...prev, [cacheKey]: result }));
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        const message =
          error instanceof Error
            ? error.message
            : 'Summary check is unavailable right now. Compare using the live headlines below.';
        setCheckError(message);
      } finally {
        if (!controller.signal.aborted) {
          setIsChecking(false);
          abortRef.current = null;
        }
      }
    },
    [briefing]
  );

  const loadCoverage = useCallback(
    async (cacheKey: string, query: string) => {
      if (!briefing) return;
      const trimmed = query.trim();
      if (trimmed.length < 2) return;

      if (coverageAbortRef.current) {
        coverageAbortRef.current.abort();
      }
      const controller = new AbortController();
      coverageAbortRef.current = controller;

      setIsLoadingCoverage(true);
      setCoverageError(null);

      try {
        const articles = await fetchLiveNewsCoverage(
          {
            query: trimmed,
            region: briefing.countryCode,
            language: briefing.language,
          },
          controller.signal
        );
        if (controller.signal.aborted) return;
        setCoverageByKey((prev) => ({ ...prev, [cacheKey]: articles }));
      } catch (error) {
        if (controller.signal.aborted) return;
        setCoverageError(
          error instanceof Error ? error.message : 'Could not load recent headlines right now.'
        );
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingCoverage(false);
          coverageAbortRef.current = null;
        }
      }
    },
    [briefing]
  );

  // Pick the best starting story when the drawer opens
  useEffect(() => {
    if (!isOpen || !briefing) {
      cancelPending();
      setIsChecking(false);
      setIsLoadingCoverage(false);
      setIsEditingQuery(false);
      return;
    }

    setCheckError(null);
    setCoverageError(null);
    setIsQuoteExpanded(false);
    setIsEditingQuery(false);

    const requested =
      initialChapterId ? verifiableChapters.find((ch) => ch.id === initialChapterId) ?? null : null;
    const defaultChapter = requested ?? getDefaultVerifiableChapter(briefing);

    setSelectedId(defaultChapter ? defaultChapter.id : CUSTOM_MODE_ID);
  }, [isOpen, briefing, initialChapterId, verifiableChapters, cancelPending]);

  // Smoothly center the active story tab inside the horizontal strip
  useEffect(() => {
    if (!isOpen) return;
    const activeTab = tabRefs.current[selectedId];
    if (activeTab) {
      activeTab.scrollIntoView({
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
        inline: 'center',
        block: 'nearest',
      });
    }
  }, [isOpen, selectedId, prefersReducedMotion]);

  // Auto-load & cache real live headlines for the active briefing story
  useEffect(() => {
    if (!isOpen || !briefing || selectedId === CUSTOM_MODE_ID) return;
    const chapter = verifiableChapters.find((ch) => ch.id === selectedId);
    if (!chapter) return;

    const cacheKey = `${briefing.id}:${chapter.id}`;
    if (coverageRef.current[cacheKey]) {
      setIsLoadingCoverage(false);
      setCoverageError(null);
      return;
    }

    const query = queryOverrides[cacheKey] ?? buildChapterSearchQuery(briefing, chapter);
    void loadCoverage(cacheKey, query);
  }, [isOpen, briefing, selectedId, verifiableChapters, queryOverrides, loadCoverage]);

  useEffect(() => {
    if (isEditingQuery) {
      queryInputRef.current?.focus();
      queryInputRef.current?.select();
    }
  }, [isEditingQuery]);

  useEffect(() => {
    if (!isOpen) return;
    const releaseScroll = lockBodyScroll();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (isEditingQuery) {
          setIsEditingQuery(false);
          return;
        }
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      releaseScroll();
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, isEditingQuery]);

  useEffect(() => cancelPending, [cancelPending]);

  if (!briefing) return null;

  const isCustomMode = selectedId === CUSTOM_MODE_ID;
  const activeChapter = isCustomMode
    ? null
    : verifiableChapters.find((ch) => ch.id === selectedId) ?? verifiableChapters[0] ?? null;

  const isRtl = briefing.language === 'ur';
  const cacheKey = activeChapter ? `${briefing.id}:${activeChapter.id}` : CUSTOM_MODE_ID;
  const activeResult = isCustomMode ? customResult : resultsByKey[cacheKey] ?? null;
  const activeCoverage = coverageByKey[cacheKey] ?? null;
  const visibleCoverage = activeCoverage ? activeCoverage.slice(0, VISIBLE_COVERAGE_LIMIT) : null;

  const chapterSpokenText = activeChapter ? getChapterSpokenText(briefing, activeChapter.id) : '';
  const hasSeparateQuote = Boolean(
    chapterSpokenText && activeChapter && chapterSpokenText !== activeChapter.summary
  );

  const defaultQuery = isCustomMode
    ? buildSearchQueryFromClaim(customClaim)
    : activeChapter
      ? buildChapterSearchQuery(briefing, activeChapter)
      : '';
  const searchQuery = isCustomMode ? defaultQuery : queryOverrides[cacheKey] ?? defaultQuery;

  const outletLinks = buildIndependentOutletLinks(
    searchQuery,
    briefing.countryCode,
    briefing.language
  );

  // Deduplicate cited sources against already-shown live coverage
  const distinctCitedSources = activeResult
    ? activeResult.sources.filter((src) => {
        if (!visibleCoverage) return true;
        const normTitle = src.title.trim().toLowerCase();
        return !visibleCoverage.some(
          (art) => art.url === src.url || art.title.trim().toLowerCase() === normTitle
        );
      })
    : [];

  const handleSelectStory = (id: string) => {
    if (id === selectedId) return;
    triggerHaptic(6);
    cancelPending();
    setIsChecking(false);
    setCheckError(null);
    setIsLoadingCoverage(false);
    setCoverageError(null);
    setIsQuoteExpanded(false);
    setIsEditingQuery(false);
    setSelectedId(id);
  };

  const handleRunSummaryCheck = () => {
    triggerHaptic(8);
    if (isCustomMode) {
      void runVerification(CUSTOM_MODE_ID, customClaim, undefined, true);
    } else if (activeChapter) {
      const claimText = chapterSpokenText || activeChapter.summary;
      void runVerification(cacheKey, claimText, activeChapter.title, false);
    }
  };

  const handleSearchCustomCoverage = () => {
    const query = buildSearchQueryFromClaim(customClaim);
    if (query.length < 2) return;
    triggerHaptic(8);
    setCheckError(null);
    void loadCoverage(CUSTOM_MODE_ID, query);
  };

  const handleStartEditQuery = () => {
    setQueryDraft(searchQuery);
    setIsEditingQuery(true);
  };

  const handleSubmitQueryEdit = (event: React.FormEvent) => {
    event.preventDefault();
    const cleaned = queryDraft.trim().replace(/\s+/g, ' ').slice(0, 100);
    setIsEditingQuery(false);
    if (cleaned.length < 2 || cleaned === searchQuery) return;
    triggerHaptic(6);
    setQueryOverrides((prev) => ({ ...prev, [cacheKey]: cleaned }));
    void loadCoverage(cacheKey, cleaned);
  };

  const handleSheetDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.y > 95 || info.velocity.y > 460) {
      triggerHaptic(6);
      onClose();
    }
  };

  const verdictMeta = activeResult ? VERDICT_META[activeResult.verdict] : null;
  const VerdictIcon = verdictMeta?.icon;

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

  const renderSummarySection = () => (
    <AnimatePresence initial={false}>
      {isChecking && (
        <motion.div
          key="summary-loading"
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.18 }}
          className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-3 space-y-2.5"
        >
          <p className="text-xs font-medium text-slate-600">Checking live reports…</p>
          <div className="space-y-1.5" aria-hidden="true">
            <div className="h-3 w-11/12 rounded skeleton-shimmer" />
            <div className="h-3 w-3/4 rounded skeleton-shimmer" />
          </div>
        </motion.div>
      )}

      {checkError && !isChecking && (
        <motion.div
          key="summary-error"
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.18 }}
          className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-3 flex items-start justify-between gap-3 text-xs text-slate-700"
        >
          <div className="flex items-start gap-2 min-w-0">
            <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
            <span className="leading-relaxed">{checkError}</span>
          </div>
          <button
            type="button"
            onClick={handleRunSummaryCheck}
            className="min-h-[32px] px-2.5 rounded-lg text-xs font-semibold text-blue-700 hover:bg-blue-50 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            Retry
          </button>
        </motion.div>
      )}

      {activeResult && !isChecking && verdictMeta && VerdictIcon && (
        <motion.div
          key={`summary-result-${activeResult.checkedAt}`}
          initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden"
        >
          <div className={`px-3.5 py-2.5 flex items-center justify-between gap-2.5 ${verdictMeta.surfaceClass}`}>
            <div className="flex items-center gap-2 min-w-0">
              <VerdictIcon className={`w-4 h-4 shrink-0 ${verdictMeta.iconClass}`} aria-hidden={true} />
              <div className="min-w-0">
                <span className="text-xs sm:text-[13px] font-semibold leading-tight block truncate">
                  {verdictMeta.label}
                </span>
                <span className="text-[11px] opacity-75 tabular-nums">
                  {formatCheckedTime(activeResult.checkedAt)}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={handleRunSummaryCheck}
              aria-label="Re-check summary"
              title="Re-check"
              className="w-8 h-8 rounded-full hover:bg-black/5 flex items-center justify-center shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="px-3.5 py-3 space-y-2.5 text-sm text-slate-700">
            <p dir={isRtl ? 'rtl' : 'ltr'} className="leading-relaxed">
              {activeResult.summary}
            </p>
            {activeResult.keyFacts.length > 0 && (
              <ul className="space-y-1.5 text-xs sm:text-[13px] text-slate-600">
                {activeResult.keyFacts.map((fact, index) => (
                  <li
                    key={`${index}-${fact.slice(0, 16)}`}
                    dir={isRtl ? 'rtl' : 'ltr'}
                    className="flex items-start gap-2 leading-relaxed"
                  >
                    <span
                      aria-hidden="true"
                      className="w-1 h-1 rounded-full bg-slate-400 shrink-0 mt-2"
                    />
                    <span>{fact}</span>
                  </li>
                ))}
              </ul>
            )}
            {distinctCitedSources.length > 0 && (
              <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-1.5">
                {distinctCitedSources.slice(0, 3).map((src) => (
                  <a
                    key={src.url}
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[32px] px-2.5 rounded-lg bg-slate-50 hover:bg-blue-50 text-xs font-medium text-slate-700 hover:text-blue-700 inline-flex items-center gap-1 max-w-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    <span className="truncate max-w-[180px]">{src.domain}</span>
                    <ExternalLink className="w-3 h-3 shrink-0 opacity-70" aria-hidden="true" />
                  </a>
                ))}
              </div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="verify-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-50 overflow-hidden bg-slate-900/35 backdrop-blur-sm flex items-end sm:items-stretch sm:justify-end"
          role="dialog"
          aria-modal="true"
          aria-labelledby="verify-drawer-title"
          onClick={onClose}
        >
          <motion.div
            key="verify-panel"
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
            className="relative w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-none sm:border-l border-slate-200 shadow-2xl flex flex-col h-[92dvh] sm:h-full text-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Mobile grab handle & Header (swipe down to dismiss on mobile) */}
            <div
              onPointerDown={(e) => {
                if (!isDesktop && !prefersReducedMotion) dragControls.start(e);
              }}
              className="touch-none sm:touch-auto shrink-0"
            >
              <div className="pt-3 pb-1 flex justify-center sm:hidden" aria-hidden="true">
                <div className="w-10 h-1 rounded-full bg-slate-200" />
              </div>

              <div className="px-5 sm:px-6 py-3 sm:py-5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2
                    id="verify-drawer-title"
                    className="font-display text-lg sm:text-xl font-semibold tracking-tight text-slate-950 flex items-center gap-2"
                  >
                    <ShieldCheck className="w-5 h-5 text-blue-700 shrink-0" aria-hidden="true" />
                    <span>Verify story</span>
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Live news reports and independent outlets
                  </p>
                </div>
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={onClose}
                  aria-label="Close verify panel"
                  className="w-11 h-11 sm:w-10 sm:h-10 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Clean Underline Story Selector Strip */}
            <div
              role="tablist"
              aria-label="Choose a story to verify"
              className="px-5 sm:px-6 border-b border-slate-200/80 overflow-x-auto no-scrollbar flex items-center gap-5 shrink-0"
            >
              {verifiableChapters.map((ch) => {
                const active = !isCustomMode && activeChapter?.id === ch.id;
                const hasChecked = Boolean(resultsByKey[`${briefing.id}:${ch.id}`]);
                return (
                  <button
                    key={ch.id}
                    ref={(el) => {
                      tabRefs.current[ch.id] = el;
                    }}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleSelectStory(ch.id)}
                    className={`relative min-h-[44px] py-2 text-xs sm:text-[13px] font-medium whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-t ${
                      active ? 'text-slate-950 font-semibold' : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    <span>{ch.title}</span>
                    {hasChecked && (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
                    )}
                    {active && (
                      <motion.span
                        layoutId="verifyStoryIndicator"
                        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                        aria-hidden="true"
                        className="absolute left-0 right-0 bottom-0 h-[2px] rounded-full bg-blue-700"
                      />
                    )}
                  </button>
                );
              })}

              <button
                ref={(el) => {
                  tabRefs.current[CUSTOM_MODE_ID] = el;
                }}
                type="button"
                role="tab"
                aria-selected={isCustomMode}
                onClick={() => handleSelectStory(CUSTOM_MODE_ID)}
                className={`relative min-h-[44px] py-2 text-xs sm:text-[13px] font-medium whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-t ${
                  isCustomMode
                    ? 'text-slate-950 font-semibold'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Search className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Check a claim</span>
                {isCustomMode && (
                  <motion.span
                    layoutId="verifyStoryIndicator"
                    transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                    aria-hidden="true"
                    className="absolute left-0 right-0 bottom-0 h-[2px] rounded-full bg-blue-700"
                  />
                )}
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 pb-[max(2rem,env(safe-area-inset-bottom))]">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={selectedId}
                  initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className="space-y-6"
                >
                  {/* 1. Claim / Story Header */}
                  {isCustomMode ? (
                    <section aria-label="Check a custom claim" className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor="verify-custom-claim"
                          className="text-sm font-semibold text-slate-900"
                        >
                          Paste a headline or claim
                        </label>
                        <span className="text-xs font-mono tabular-nums text-slate-400">
                          {customClaim.length}/{MAX_CUSTOM_CLAIM_LENGTH}
                        </span>
                      </div>
                      <textarea
                        id="verify-custom-claim"
                        rows={3}
                        maxLength={MAX_CUSTOM_CLAIM_LENGTH}
                        value={customClaim}
                        onChange={(e) => {
                          setCustomClaim(e.target.value);
                          if (checkError) setCheckError(null);
                        }}
                        placeholder="e.g. Paste a news update or forwarded message to verify..."
                        className="w-full rounded-xl bg-white border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 leading-relaxed resize-none focus:outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-600/20"
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={handleSearchCustomCoverage}
                          disabled={isLoadingCoverage || customClaim.trim().length < 2}
                          className="min-h-[44px] px-5 rounded-full bg-gradient-to-b from-blue-600 to-blue-700 hover:from-blue-600 hover:to-blue-800 disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.98] text-white text-sm font-semibold inline-flex items-center gap-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_8px_20px_-6px_rgba(29,78,216,0.4)] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
                        >
                          <Search className="w-4 h-4" aria-hidden="true" />
                          <span>{isLoadingCoverage ? 'Searching…' : 'Search coverage'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleRunSummaryCheck}
                          disabled={isChecking || customClaim.trim().length < 5}
                          className="min-h-[44px] px-4 rounded-full border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed text-slate-700 text-sm font-semibold inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                        >
                          <FileText className="w-4 h-4 text-slate-500" aria-hidden="true" />
                          <span>{isChecking ? 'Checking…' : 'Quick summary'}</span>
                        </button>
                      </div>
                    </section>
                  ) : activeChapter ? (
                    <section aria-label="Story summary" className="space-y-2">
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-xs text-slate-500 flex items-center gap-1.5 tabular-nums">
                          <span className="font-medium text-slate-700">{activeChapter.title}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{formatTimestamp(activeChapter.startTime)}</span>
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic(6);
                            onJumpToChapter(activeChapter.startTime);
                          }}
                          className="min-h-[40px] sm:min-h-[32px] px-2.5 -mr-2.5 rounded-lg text-xs font-semibold text-blue-700 hover:bg-blue-50 inline-flex items-center gap-1 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                        >
                          <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                          <span>Listen</span>
                        </button>
                      </div>

                      <p
                        dir={isRtl ? 'rtl' : 'ltr'}
                        className="text-base sm:text-[17px] font-semibold text-slate-950 leading-snug"
                      >
                        {activeChapter.summary}
                      </p>

                      {hasSeparateQuote && (
                        <div>
                          <button
                            type="button"
                            onClick={() => setIsQuoteExpanded((prev) => !prev)}
                            aria-expanded={isQuoteExpanded}
                            className="min-h-[36px] -ml-1.5 px-1.5 rounded-md text-xs font-medium text-slate-500 hover:text-slate-900 inline-flex items-center gap-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                          >
                            <span>{isQuoteExpanded ? 'Hide spoken quote' : 'Read spoken quote'}</span>
                            <ChevronDown
                              className={`w-3.5 h-3.5 transition-transform duration-200 ${
                                isQuoteExpanded ? 'rotate-180' : ''
                              }`}
                              aria-hidden="true"
                            />
                          </button>

                          <AnimatePresence initial={false}>
                            {isQuoteExpanded && (
                              <motion.div
                                initial={{ opacity: 0, height: 0 }}
                                animate={{ opacity: 1, height: 'auto' }}
                                exit={{ opacity: 0, height: 0 }}
                                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                                className="overflow-hidden"
                              >
                                <p
                                  dir={isRtl ? 'rtl' : 'ltr'}
                                  className="mt-1.5 rounded-xl bg-slate-50 border border-slate-100 px-3.5 py-2.5 text-sm text-slate-600 leading-relaxed"
                                >
                                  “{chapterSpokenText}”
                                </p>
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </div>
                      )}
                    </section>
                  ) : null}

                  {/* 2. Live Coverage (Primary, instant & always working) */}
                  {(!isCustomMode || isLoadingCoverage || visibleCoverage || coverageError || isChecking || checkError || activeResult) && (
                    <section
                      aria-label="Live coverage"
                      className="pt-5 border-t border-slate-100 space-y-3.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <h3 className="text-sm font-semibold text-slate-900">Live coverage</h3>
                          {!isCustomMode && searchQuery && (
                            isEditingQuery ? (
                              <form onSubmit={handleSubmitQueryEdit} className="mt-1.5 flex items-center gap-1.5">
                                <input
                                  ref={queryInputRef}
                                  type="text"
                                  value={queryDraft}
                                  maxLength={100}
                                  onChange={(e) => setQueryDraft(e.target.value)}
                                  onBlur={() => setIsEditingQuery(false)}
                                  aria-label="Edit news search query"
                                  className="min-h-[36px] flex-1 min-w-0 rounded-lg border border-blue-600 bg-white px-2.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                                />
                                <button
                                  type="submit"
                                  onMouseDown={(e) => e.preventDefault()}
                                  className="min-h-[36px] px-3 rounded-lg bg-slate-900 text-white text-xs font-semibold shrink-0"
                                >
                                  Go
                                </button>
                              </form>
                            ) : (
                              <button
                                type="button"
                                onClick={handleStartEditQuery}
                                title="Edit search terms"
                                className="mt-0.5 text-xs text-slate-500 hover:text-blue-700 inline-flex items-center gap-1 max-w-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
                              >
                                <span className="truncate">Matching “{searchQuery}”</span>
                                <Pencil className="w-3 h-3 shrink-0 opacity-65" aria-hidden="true" />
                              </button>
                            )
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {!isCustomMode && !activeResult && !isChecking && (
                            <button
                              type="button"
                              onClick={handleRunSummaryCheck}
                              className="min-h-[38px] sm:min-h-[34px] px-3 rounded-lg border border-slate-200 hover:border-blue-300 bg-white hover:bg-blue-50/70 text-xs font-semibold text-slate-700 hover:text-blue-800 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                            >
                              <FileText className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                              <span>Quick summary</span>
                            </button>
                          )}
                          {!isLoadingCoverage && searchQuery.length >= 2 && (
                            <button
                              type="button"
                              onClick={() => {
                                triggerHaptic(6);
                                void loadCoverage(cacheKey, searchQuery);
                              }}
                              aria-label="Refresh live coverage"
                              title="Refresh headlines"
                              className="w-10 h-10 sm:w-9 sm:h-9 rounded-full text-slate-400 hover:text-slate-800 hover:bg-slate-100 flex items-center justify-center shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                            >
                              <RefreshCw className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Optional On-Demand Summary Result / Notice */}
                      {renderSummarySection()}

                      {/* Live Headlines List */}
                      {isLoadingCoverage ? (
                        <div className="divide-y divide-slate-100 border-t border-b border-slate-100" aria-hidden="true">
                          {[0, 1, 2].map((idx) => (
                            <div key={idx} className="py-3.5 space-y-2">
                              <div className={`h-3.5 rounded skeleton-shimmer ${idx === 1 ? 'w-10/12' : 'w-11/12'}`} />
                              <div className="h-3 w-2/5 rounded skeleton-shimmer" />
                            </div>
                          ))}
                        </div>
                      ) : coverageError ? (
                        <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3.5 py-3 flex items-center justify-between gap-3 text-xs text-slate-600">
                          <span>{coverageError}</span>
                          <button
                            type="button"
                            onClick={() => void loadCoverage(cacheKey, searchQuery)}
                            className="font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0"
                          >
                            Try again
                          </button>
                        </div>
                      ) : visibleCoverage && visibleCoverage.length > 0 ? (
                        <div className="divide-y divide-slate-100 border-t border-b border-slate-100">
                          {visibleCoverage.map((article, index) => {
                            const age = formatPublishedAge(article.publishedAt);
                            return (
                              <motion.a
                                key={article.url}
                                href={article.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{
                                  duration: 0.2,
                                  delay: prefersReducedMotion ? 0 : index * 0.04,
                                  ease: [0.16, 1, 0.3, 1],
                                }}
                                className="group min-h-[58px] py-3 flex items-start justify-between gap-3 hover:bg-slate-50/90 -mx-2 px-2 rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                              >
                                <div className="min-w-0">
                                  <div className="text-sm font-medium text-slate-900 group-hover:text-blue-700 leading-snug line-clamp-2 transition-colors">
                                    {article.title}
                                  </div>
                                  <div className="text-xs text-slate-500 mt-1 flex items-center gap-1.5 tabular-nums">
                                    <span className="font-medium text-slate-600 truncate">
                                      {article.publisher}
                                    </span>
                                    {age && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span className="shrink-0">{age}</span>
                                      </>
                                    )}
                                  </div>
                                </div>
                                <ExternalLink
                                  className="w-4 h-4 text-slate-400 group-hover:text-blue-700 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 shrink-0 mt-0.5 transition-all"
                                  aria-hidden="true"
                                />
                              </motion.a>
                            );
                          })}
                        </div>
                      ) : visibleCoverage ? (
                        <div className="rounded-xl bg-slate-50 border border-slate-100 px-3.5 py-3 flex items-center justify-between gap-3 text-xs text-slate-500">
                          <span>No exact headlines yet. Try broader search terms or an outlet below.</span>
                          {!isCustomMode && (
                            <button
                              type="button"
                              onClick={handleStartEditQuery}
                              className="font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0"
                            >
                              Edit terms
                            </button>
                          )}
                        </div>
                      ) : null}
                    </section>
                  )}

                  {/* 3. Compact Direct Newsroom Links */}
                  <section
                    aria-label="Search independent outlets"
                    className="pt-5 border-t border-slate-100 space-y-2.5"
                  >
                    <h3 className="text-xs font-semibold text-slate-500">Search directly on</h3>
                    <div className="flex flex-wrap gap-2">
                      {outletLinks.map((outlet) => (
                        <a
                          key={outlet.id}
                          href={outlet.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Search ${outlet.name} — ${outlet.role}`}
                          className="group min-h-[44px] sm:min-h-[36px] px-3 rounded-lg border border-slate-200/90 hover:border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 hover:text-blue-700 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                        >
                          <span>{outlet.name}</span>
                          <ExternalLink
                            className="w-3 h-3 text-slate-400 group-hover:text-blue-700 shrink-0 transition-colors"
                            aria-hidden="true"
                          />
                        </a>
                      ))}
                    </div>
                    <p className="text-xs text-slate-400 pt-1">
                      Compare multiple reports before sharing breaking news.
                    </p>
                  </section>
                </motion.div>
              </AnimatePresence>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
