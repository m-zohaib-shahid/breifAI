import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  SlidersHorizontal,
  Play,
  Pause,
  CheckCircle2,
  RefreshCw,
  Loader2,
  AlertCircle,
  X,
  FileText,
  LogOut,
  Headphones,
  Sun,
  CloudSun,
  CloudRain,
  Cloud,
  Check,
  Bookmark,
  ShieldCheck,
  MessageCircle,
} from 'lucide-react';
import { INITIAL_BRIEFINGS } from '../data/mockBriefings';
import {
  Briefing,
  DEFAULT_USER_PREFERENCES,
  UserPreferences,
  VOICE_CATALOG,
  WhatsAppPreferences,
} from '../types/briefing';
import { AuthUser } from '../services/authService';
import { audioService, AudioPlaybackState } from '../services/audioService';
import { generateMorningBriefing } from '../services/briefingService';
import { AudioPlayerBar } from './AudioPlayerBar';
import { BriefingCard } from './BriefingCard';
import { TranscriptDrawer } from './TranscriptDrawer';
import { SettingsModal, SettingsTab } from './SettingsModal';
import { VerifyNewsDrawer } from './VerifyNewsDrawer';
import { WhatsAppSheet } from './WhatsAppSheet';
import { BrandMark } from './BrandMark';
import { getArtworkVariantForBriefing } from './EditionArtwork';
import { TiltArtwork } from './TiltArtwork';
import { triggerHaptic } from '../utils/haptics';
import { isVerifiableCategory } from '../utils/verification';
import {
  createDefaultWhatsAppPreferences,
  formatReadableClock,
  validateWhatsAppNumber,
} from '../utils/whatsapp';

interface DashboardProps {
  currentUser: AuthUser;
  onSignOut: () => void;
}

type ArchiveFilter = 'all' | 'unlistened' | 'listened';

const STORAGE_KEYS = {
  preferences: 'briefai_preferences_v1',
  briefings: 'briefai_briefings_v1',
  onboarded: 'briefai_onboarded_v1',
  savedStories: 'briefai_saved_stories_v1',
} as const;

function loadStoredPreferences(defaultName: string): UserPreferences {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.preferences);
    if (!raw) {
      return {
        ...DEFAULT_USER_PREFERENCES,
        name: defaultName || DEFAULT_USER_PREFERENCES.name,
      };
    }
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    const customTopics = Array.isArray(parsed.customTopics)
      ? parsed.customTopics
          .filter((item): item is string => typeof item === 'string')
          .map((item) => item.trim())
          .filter(Boolean)
      : DEFAULT_USER_PREFERENCES.customTopics;

    const mergedRegion = parsed.countryCode ?? DEFAULT_USER_PREFERENCES.countryCode;
    const mergedLanguage = parsed.language ?? DEFAULT_USER_PREFERENCES.language;
    const mergedWakeTime = parsed.wakeTime ?? DEFAULT_USER_PREFERENCES.wakeTime;
    const defaultWa = createDefaultWhatsAppPreferences(
      mergedRegion,
      mergedLanguage,
      mergedWakeTime
    );

    return {
      ...DEFAULT_USER_PREFERENCES,
      ...parsed,
      customTopics,
      topics: {
        ...DEFAULT_USER_PREFERENCES.topics,
        ...(parsed.topics ?? {}),
      },
      whatsapp: {
        ...defaultWa,
        ...(parsed.whatsapp ?? {}),
      },
    };
  } catch {
    return {
      ...DEFAULT_USER_PREFERENCES,
      name: defaultName || DEFAULT_USER_PREFERENCES.name,
    };
  }
}

function hasGenerationPreferencesChanged(prev: UserPreferences, next: UserPreferences): boolean {
  if (
    prev.name !== next.name ||
    prev.city !== next.city ||
    prev.language !== next.language ||
    prev.voice !== next.voice ||
    prev.podcastFormat !== next.podcastFormat ||
    prev.countryCode !== next.countryCode ||
    prev.wakeTime !== next.wakeTime ||
    prev.targetDurationMinutes !== next.targetDurationMinutes
  ) {
    return true;
  }

  const topicKeys = Object.keys(prev.topics) as Array<keyof UserPreferences['topics']>;
  if (topicKeys.some((k) => prev.topics[k] !== next.topics[k])) {
    return true;
  }

  if (prev.customTopics.length !== next.customTopics.length) {
    return true;
  }
  return prev.customTopics.some((t, i) => t !== next.customTopics[i]);
}

function loadStoredBriefings(): Briefing[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.briefings);
    if (!raw) return INITIAL_BRIEFINGS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return INITIAL_BRIEFINGS;
    const list = parsed as Briefing[];
    if (list[0]?.id === 'briefing-today' && !list[0].podcastFormat) {
      return [INITIAL_BRIEFINGS[0], ...list.slice(1)];
    }
    return list;
  } catch {
    return INITIAL_BRIEFINGS;
  }
}

function loadOnboardedFlag(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEYS.onboarded) === 'true';
  } catch {
    return false;
  }
}

function loadSavedStoryIds(): string[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.savedStories);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === 'string')
      : [];
  } catch {
    return [];
  }
}

function formatShortDuration(seconds: number): string {
  const mins = Math.max(1, Math.round(seconds / 60));
  return `${mins} min`;
}

function formatTimestamp(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

function getTimeOfDayGreeting(): string {
  const hour = new Date().getHours();
  if (hour >= 17) return 'Good evening';
  if (hour >= 12) return 'Good afternoon';
  return 'Good morning';
}

function renderWeatherIcon(condition: string): React.ReactNode {
  if (/rain|drizzle|shower|storm/i.test(condition)) {
    return <CloudRain className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />;
  }
  if (/partly/i.test(condition)) {
    return <CloudSun className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />;
  }
  if (/cloud|overcast|mist|fog/i.test(condition)) {
    return <Cloud className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />;
  }
  return <Sun className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />;
}

export const Dashboard: React.FC<DashboardProps> = ({ currentUser, onSignOut }) => {
  const prefersReducedMotion = useReducedMotion();
  const [preferences, setPreferences] = useState<UserPreferences>(() =>
    loadStoredPreferences(currentUser.firstName)
  );
  const [briefings, setBriefings] = useState<Briefing[]>(() => loadStoredBriefings());
  const [activeBriefingId, setActiveBriefingId] = useState<string | null>(
    () => briefings[0]?.id ?? null
  );
  const [hasCompletedOnboarding, setHasCompletedOnboarding] = useState<boolean>(loadOnboardedFlag);
  const [savedStoryIds, setSavedStoryIds] = useState<string[]>(loadSavedStoryIds);
  const [archiveFilter, setArchiveFilter] = useState<ArchiveFilter>('all');

  const [playbackState, setPlaybackState] = useState<AudioPlaybackState>(() =>
    audioService.getState()
  );
  const [isTranscriptOpen, setIsTranscriptOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isVerifyOpen, setIsVerifyOpen] = useState(false);
  const [verifyChapterId, setVerifyChapterId] = useState<string | null>(null);
  const [isWhatsAppOpen, setIsWhatsAppOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('topics');
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);

  const [isGenerating, setIsGenerating] = useState(false);
  const [generationStep, setGenerationStep] = useState('');
  const [generationProgress, setGenerationProgress] = useState(0);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [showCompletedBanner, setShowCompletedBanner] = useState(false);
  const [quickToast, setQuickToast] = useState<{ id: number; text: string } | null>(null);

  const isGeneratingRef = useRef(false);
  const isMountedRef = useRef(true);
  const profileMenuRef = useRef<HTMLDivElement | null>(null);
  const quickToastTimerRef = useRef<number | null>(null);
  const initialBriefingRef = useRef<Briefing | null>(briefings[0] ?? null);
  const initialPrefsRef = useRef<UserPreferences>(preferences);

  const activeBriefing =
    briefings.find((b) => b.id === activeBriefingId) ?? briefings[0] ?? null;

  useEffect(() => {
    isMountedRef.current = true;
    audioService.setPlaybackRate(initialPrefsRef.current.playbackSpeed);
    audioService.setStudioChimes(initialPrefsRef.current.studioChimes);

    const unsubscribeState = audioService.subscribe((state) => {
      setPlaybackState(state);
    });
    const unsubscribeCompleted = audioService.onBriefingCompleted((completedId) => {
      setBriefings((prev) =>
        prev.map((b) => (b.id === completedId ? { ...b, isListened: true } : b))
      );
      setShowCompletedBanner(true);
      triggerHaptic([10, 40, 14]);
    });

    if (initialBriefingRef.current) {
      audioService.loadBriefing(initialBriefingRef.current);
    }

    return () => {
      isMountedRef.current = false;
      unsubscribeState();
      unsubscribeCompleted();
      if (quickToastTimerRef.current !== null) {
        window.clearTimeout(quickToastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.preferences, JSON.stringify(preferences));
    } catch {
      // Ignore storage quota errors safely
    }
  }, [preferences]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.briefings, JSON.stringify(briefings));
    } catch {
      // Ignore storage quota errors safely
    }
  }, [briefings]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.savedStories, JSON.stringify(savedStoryIds));
    } catch {
      // Ignore storage quota errors safely
    }
  }, [savedStoryIds]);

  useEffect(() => {
    if (!syncNotice) return;
    const timer = window.setTimeout(() => setSyncNotice(null), 4500);
    return () => window.clearTimeout(timer);
  }, [syncNotice]);

  useEffect(() => {
    if (!isProfileMenuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target as Node)) {
        setIsProfileMenuOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsProfileMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      window.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [isProfileMenuOpen]);

  const markOnboarded = useCallback(() => {
    setHasCompletedOnboarding(true);
    try {
      window.localStorage.setItem(STORAGE_KEYS.onboarded, 'true');
    } catch {
      // Ignore storage errors safely
    }
  }, []);

  const openSettings = useCallback((tab: SettingsTab = 'topics') => {
    setSettingsTab(tab);
    setIsSettingsOpen(true);
  }, []);

  const flashQuickToast = useCallback((text: string) => {
    setQuickToast({ id: Date.now(), text });
    if (quickToastTimerRef.current !== null) {
      window.clearTimeout(quickToastTimerRef.current);
    }
    quickToastTimerRef.current = window.setTimeout(() => setQuickToast(null), 1300);
  }, []);

  const openVerifyForChapter = useCallback((chapterId: string | null = null) => {
    setIsTranscriptOpen(false);
    setIsWhatsAppOpen(false);
    setVerifyChapterId(chapterId);
    setIsVerifyOpen(true);
  }, []);

  const handleCloseVerify = useCallback(() => {
    setIsVerifyOpen(false);
  }, []);

  const handleOpenWhatsApp = useCallback(() => {
    setIsSettingsOpen(false);
    setIsVerifyOpen(false);
    setIsTranscriptOpen(false);
    setIsWhatsAppOpen(true);
  }, []);

  const handleCloseWhatsApp = useCallback(() => {
    setIsWhatsAppOpen(false);
  }, []);

  const handleJumpFromVerify = useCallback(
    (startTime: number) => {
      setShowCompletedBanner(false);
      audioService.seek(startTime);
      if (!audioService.getState().isPlaying) {
        void audioService.play();
      }
      flashQuickToast(`Playing · ${formatTimestamp(startTime)}`);
    },
    [flashQuickToast]
  );

  const handleSaveWhatsApp = useCallback(
    (nextWhatsapp: WhatsAppPreferences, options?: { silent?: boolean }) => {
      setPreferences((prev) => ({ ...prev, whatsapp: nextWhatsapp }));
      if (options?.silent) return;
      const check = validateWhatsAppNumber(
        nextWhatsapp.countryDialCode,
        nextWhatsapp.phoneNumber
      );
      if (nextWhatsapp.enabled && check.isValid) {
        flashQuickToast(`WhatsApp saved · ${formatReadableClock(nextWhatsapp.deliveryTime)}`);
      } else if (check.isValid) {
        flashQuickToast('WhatsApp number saved');
      } else {
        flashQuickToast('WhatsApp settings updated');
      }
    },
    [flashQuickToast]
  );

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (!target) return;

      const isTextInput =
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable ||
        (target.tagName === 'INPUT' && (target as HTMLInputElement).type !== 'range');
      if (isTextInput) return;

      const key = event.key.toLowerCase();
      if (key === 'v' && activeBriefing && !isSettingsOpen && !isWhatsAppOpen) {
        event.preventDefault();
        if (isVerifyOpen) {
          setIsVerifyOpen(false);
        } else {
          const cur = audioService.getState().currentChapter;
          openVerifyForChapter(cur && isVerifiableCategory(cur.category) ? cur.id : null);
        }
        return;
      }

      if (!activeBriefing || isSettingsOpen || isVerifyOpen || isWhatsAppOpen) {
        return;
      }

      if (key === ' ' || key === 'k') {
        if (
          key === ' ' &&
          target.closest('button, a, input, [role="slider"], [role="button"]')
        ) {
          return;
        }
        event.preventDefault();
        const current = audioService.getState();
        triggerHaptic(8);
        if (current.isPlaying) {
          audioService.pause();
          flashQuickToast('Paused');
        } else {
          setShowCompletedBanner(false);
          void audioService.play();
          flashQuickToast('Playing');
        }
      } else if (key === 'j' || (event.key === 'ArrowLeft' && target.tagName !== 'INPUT')) {
        event.preventDefault();
        audioService.seekRelative(-15);
        flashQuickToast('-15s');
      } else if (key === 'l' || (event.key === 'ArrowRight' && target.tagName !== 'INPUT')) {
        event.preventDefault();
        audioService.seekRelative(15);
        flashQuickToast('+15s');
      } else if (key === 't') {
        event.preventDefault();
        setIsTranscriptOpen((prev) => !prev);
      } else if (key === 'm') {
        event.preventDefault();
        const current = audioService.getState();
        const nextVol = current.volume > 0 ? 0 : 1;
        audioService.setVolume(nextVol);
        flashQuickToast(nextVol === 0 ? 'Muted' : 'Unmuted');
      }
    };

    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, [activeBriefing, isSettingsOpen, isVerifyOpen, isWhatsAppOpen, flashQuickToast, openVerifyForChapter]);

  const handleCloseTranscript = useCallback(() => {
    setIsTranscriptOpen(false);
  }, []);

  const handleCloseSettings = useCallback(() => {
    setIsSettingsOpen(false);
  }, []);

  const handleToggleSaveStory = useCallback(
    (chapterId: string) => {
      const exists = savedStoryIds.includes(chapterId);
      setSavedStoryIds((prev) =>
        exists ? prev.filter((id) => id !== chapterId) : [...prev, chapterId]
      );
      flashQuickToast(exists ? 'Removed from saved' : 'Story saved');
    },
    [savedStoryIds, flashQuickToast]
  );

  const handleTogglePlayback = useCallback(() => {
    triggerHaptic(8);
    if (playbackState.isPlaying) {
      audioService.pause();
    } else {
      setShowCompletedBanner(false);
      void audioService.play();
    }
  }, [playbackState.isPlaying]);

  const handleSelectBriefing = useCallback((briefing: Briefing) => {
    setShowCompletedBanner(false);
    setActiveBriefingId(briefing.id);
    audioService.loadBriefing(briefing);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const runBriefingUpdate = useCallback(
    async (
      targetPrefs: UserPreferences,
      options: { autoPlay: boolean; replaceCurrentToday: boolean; savedFeedback?: string }
    ) => {
      if (isGeneratingRef.current) return;
      isGeneratingRef.current = true;
      setIsGenerating(true);
      setGenerationError(null);
      setSyncNotice(null);
      setGenerationStep(
        options.replaceCurrentToday ? 'Updating your briefing...' : 'Preparing a fresh briefing...'
      );
      setGenerationProgress(12);

      try {
        const updatedBriefing = await generateMorningBriefing(targetPrefs, (update) => {
          if (!isMountedRef.current) return;
          setGenerationStep(update.label);
          setGenerationProgress(update.progress);
        });

        if (!isMountedRef.current) return;

        setBriefings((prev) => {
          if (
            options.replaceCurrentToday &&
            prev.length > 0 &&
            prev[0].id !== 'briefing-yesterday'
          ) {
            return [updatedBriefing, ...prev.slice(1)];
          }
          return [updatedBriefing, ...prev];
        });
        setActiveBriefingId(updatedBriefing.id);
        markOnboarded();
        audioService.loadBriefing(updatedBriefing);
        if (options.autoPlay) {
          await audioService.play();
        }
        if (options.savedFeedback) {
          setSyncNotice(options.savedFeedback);
        }
      } catch (error) {
        if (!isMountedRef.current) return;
        const message =
          error instanceof Error
            ? error.message
            : 'Could not update your briefing right now. Please try again.';
        setGenerationError(message);
      } finally {
        isGeneratingRef.current = false;
        if (isMountedRef.current) {
          setIsGenerating(false);
        }
      }
    },
    [markOnboarded]
  );

  const handleSavePreferences = (newPrefs: UserPreferences) => {
    const needsBriefingRefresh = hasGenerationPreferencesChanged(preferences, newPrefs);
    const wasPlaying = playbackState.isPlaying;

    setPreferences(newPrefs);
    audioService.setPlaybackRate(newPrefs.playbackSpeed);
    audioService.setStudioChimes(newPrefs.studioChimes);
    markOnboarded();

    if (needsBriefingRefresh) {
      void runBriefingUpdate(newPrefs, {
        autoPlay: wasPlaying,
        replaceCurrentToday: true,
        savedFeedback: 'Your briefing has been updated.',
      });
    } else {
      setSyncNotice('Preferences saved.');
    }
  };

  const handleGenerateBriefing = async () => {
    await runBriefingUpdate(preferences, {
      autoPlay: true,
      replaceCurrentToday: false,
    });
  };

  const handleSignOutClick = () => {
    setIsProfileMenuOpen(false);
    audioService.stop();
    onSignOut();
  };

  const otherBriefings = useMemo(
    () => briefings.filter((b) => b.id !== activeBriefing?.id),
    [briefings, activeBriefing?.id]
  );

  const filteredOtherBriefings = useMemo(() => {
    if (otherBriefings.length < 4 || archiveFilter === 'all') return otherBriefings;
    if (archiveFilter === 'unlistened') return otherBriefings.filter((b) => !b.isListened);
    return otherBriefings.filter((b) => b.isListened);
  }, [otherBriefings, archiveFilter]);

  const isActiveRtl = activeBriefing?.language === 'ur';
  const greetingName = preferences.name.trim() || currentUser.firstName;
  const userInitial = (greetingName[0] || 'B').toUpperCase();
  const greeting = getTimeOfDayGreeting();
  const cityShort = (activeBriefing?.weatherSnapshot.location || preferences.city).split(',')[0];

  const activeArtworkVariant = activeBriefing
    ? getArtworkVariantForBriefing(activeBriefing.id, activeBriefing.weatherSnapshot.condition)
    : 'morning';

  const isPlayerActive = playbackState.isPlaying || playbackState.currentTime > 0;
  const isPlayerVisible = isPlayerActive || Boolean(playbackState.notice);
  const liveSegment = activeBriefing
    ? playbackState.currentSegment ?? activeBriefing.transcript[0] ?? null
    : null;
  const liveSpeaker =
    liveSegment?.speaker ||
    (activeBriefing
      ? VOICE_CATALOG.find((v) => v.voiceId === activeBriefing.voice)?.displayName
      : undefined) ||
    'Host';
  const isViewingLatest = Boolean(activeBriefing && briefings[0]?.id === activeBriefing.id);
  const isCoHostActive = Boolean(isPlayerActive && liveSegment?.role === 'cohost');
  const remainingMinutes =
    isPlayerActive && playbackState.duration > 0
      ? Math.max(1, Math.ceil((playbackState.duration - playbackState.currentTime) / 60))
      : null;

  const completedStoriesCount = activeBriefing
    ? activeBriefing.isListened && !isPlayerActive
      ? activeBriefing.chapters.length
      : activeBriefing.chapters.filter((ch) => playbackState.currentTime >= ch.endTime).length
    : 0;

  const waValidation = preferences.whatsapp
    ? validateWhatsAppNumber(preferences.whatsapp.countryDialCode, preferences.whatsapp.phoneNumber)
    : { isValid: false, display: '' };
  const isWhatsAppScheduled = Boolean(preferences.whatsapp?.enabled && waValidation.isValid);
  const whatsAppTooltip =
    isWhatsAppScheduled && preferences.whatsapp
      ? `Daily at ${formatReadableClock(preferences.whatsapp.deliveryTime)}`
      : waValidation.isValid
        ? `Saved: ${waValidation.display}`
        : 'Send briefing on WhatsApp';

  return (
    <div
      className={`relative overflow-x-clip min-h-screen bg-white md:bg-[#F8FAFC] text-slate-900 flex flex-col ${
        isPlayerVisible ? 'pb-28 md:pb-24' : 'pb-12'
      }`}
    >
      {/* Subtle morning atmospheric wash (gently shifts tint when co-host speaks) */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 top-0 h-[440px] transition-opacity duration-1000 bg-gradient-to-b from-blue-50/75 via-sky-50/25 to-transparent ${
          isCoHostActive ? 'opacity-0' : 'opacity-100'
        }`}
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 top-0 h-[440px] transition-opacity duration-1000 bg-gradient-to-b from-teal-50/75 via-cyan-50/20 to-transparent ${
          isCoHostActive ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Quiet Top Bar (scrolls naturally on mobile so full screen stays open) */}
      <header className="relative md:sticky md:top-0 z-30 h-14 md:h-16 bg-transparent md:bg-[#F8FAFC]/80 md:backdrop-blur-xl md:border-b md:border-slate-200/70">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-full flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <BrandMark className="w-7 h-7" />
            <span className="font-display text-lg font-semibold tracking-tight text-slate-950">
              BriefAI
            </span>
          </button>

          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                triggerHaptic(6);
                void handleGenerateBriefing();
              }}
              disabled={isGenerating}
              aria-label={isGenerating ? 'Preparing briefing' : 'Refresh briefing'}
              title="New briefing"
              className="w-11 h-11 sm:w-auto sm:px-3.5 rounded-full text-slate-600 hover:text-slate-950 hover:bg-slate-100 md:hover:bg-white md:border md:border-transparent md:hover:border-slate-200 disabled:opacity-50 active:scale-95 inline-flex items-center justify-center gap-2 text-xs font-semibold transition whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              {isGenerating ? (
                <Loader2 className="w-[18px] h-[18px] animate-spin text-blue-700" />
              ) : (
                <RefreshCw className="w-[18px] h-[18px]" />
              )}
              <span className="hidden sm:inline">
                {isGenerating ? 'Updating...' : 'Refresh'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => openSettings('topics')}
              aria-label="Open preferences"
              title="Preferences"
              className="w-11 h-11 sm:w-auto sm:px-3.5 rounded-full text-slate-600 hover:text-slate-950 hover:bg-slate-100 md:hover:bg-white md:border md:border-transparent md:hover:border-slate-200 inline-flex items-center justify-center gap-2 text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <SlidersHorizontal className="w-[18px] h-[18px]" />
              <span className="hidden sm:inline">Preferences</span>
            </button>

            <div className="relative" ref={profileMenuRef}>
              <button
                type="button"
                onClick={() => setIsProfileMenuOpen((prev) => !prev)}
                aria-haspopup="menu"
                aria-expanded={isProfileMenuOpen}
                aria-label="Account menu"
                className="w-9 h-9 rounded-full bg-slate-900 text-white text-xs font-semibold flex items-center justify-center hover:bg-slate-700 transition-colors shrink-0 ml-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
              >
                {userInitial}
              </button>

              <AnimatePresence>
                {isProfileMenuOpen && (
                  <motion.div
                    role="menu"
                    aria-label="Account options"
                    initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.95, y: -4 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.95, y: -4 }}
                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                    className="origin-top-right absolute right-0 mt-2 w-56 rounded-2xl bg-white/95 backdrop-blur-xl border border-slate-200/90 shadow-[0_14px_36px_-8px_rgba(15,23,42,0.14)] p-1.5 z-50"
                  >
                    <div className="px-3 py-2.5 border-b border-slate-100 mb-1">
                      <div className="text-sm font-semibold text-slate-900 truncate">
                        {currentUser.fullName}
                      </div>
                      <div className="text-xs text-slate-500 truncate">{currentUser.email}</div>
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleSignOutClick}
                      className="w-full min-h-[40px] px-3 py-2 rounded-xl text-left text-xs font-semibold text-red-700 hover:bg-red-50 flex items-center gap-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                    >
                      <LogOut className="w-4 h-4" aria-hidden="true" />
                      <span>Sign out</span>
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>
      </header>

      <main className="relative z-10 flex-1 max-w-5xl w-full mx-auto px-5 sm:px-6">
        {/* Quiet Greeting & Local Temperature */}
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="pt-2 md:pt-7 flex items-center justify-between gap-3 text-sm"
        >
          <p className="font-medium text-slate-600 truncate">
            {greeting}, <span className="text-slate-950 font-semibold">{greetingName}</span>
          </p>
          {activeBriefing && (
            <button
              type="button"
              onClick={() => openSettings('details')}
              className="inline-flex items-center gap-1.5 text-xs sm:text-sm text-slate-500 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 tabular-nums rounded-full px-2 py-1 -mr-2 hover:bg-slate-900/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              {renderWeatherIcon(activeBriefing.weatherSnapshot.condition)}
              <span>
                {activeBriefing.weatherSnapshot.temp}° · {cityShort}
              </span>
            </button>
          )}
        </motion.div>

        {/* Transient Status Banners */}
        <AnimatePresence initial={false}>
          {isGenerating && (
            <motion.div
              key="generating-banner"
              role="status"
              aria-live="polite"
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="mt-4 rounded-2xl bg-white/90 backdrop-blur-md border border-slate-200/90 shadow-xs px-4 py-3 space-y-2"
            >
              <div className="flex items-center justify-between gap-3 text-xs font-medium text-slate-700">
                <span className="truncate">{generationStep}</span>
                <span className="font-mono tabular-nums text-blue-700 shrink-0">
                  {generationProgress}%
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-slate-200/80 overflow-hidden">
                <div
                  className="relative h-full rounded-full bg-gradient-to-r from-blue-600 to-blue-700 transition-[width] duration-300 overflow-hidden"
                  style={{ width: `${generationProgress}%` }}
                >
                  <span
                    aria-hidden="true"
                    className="absolute inset-0 w-1/2 bg-gradient-to-r from-transparent via-white/40 to-transparent animate-progress-shimmer"
                  />
                </div>
              </div>
            </motion.div>
          )}

          {syncNotice && !isGenerating && (
            <motion.div
              key="sync-banner"
              role="status"
              aria-live="polite"
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="mt-4 rounded-2xl bg-green-50/95 border border-green-200 px-4 py-2.5 flex items-center justify-between gap-3 text-xs font-medium text-green-800 shadow-xs"
            >
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-green-600 shrink-0" aria-hidden="true" />
                <span className="truncate">{syncNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => setSyncNotice(null)}
                aria-label="Dismiss notice"
                className="w-7 h-7 rounded-full text-green-700 hover:bg-green-100 flex items-center justify-center shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          )}

          {generationError && (
            <motion.div
              key="error-banner"
              role="alert"
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="mt-4 rounded-2xl bg-red-50/95 border border-red-200 px-4 py-3 flex items-center justify-between gap-3 text-xs text-red-800 shadow-xs"
            >
              <div className="flex items-center gap-2 min-w-0">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0" aria-hidden="true" />
                <span>{generationError}</span>
              </div>
              <button
                type="button"
                onClick={handleGenerateBriefing}
                className="min-h-[34px] px-3 rounded-full bg-red-700 hover:bg-red-800 text-white font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600"
              >
                Try again
              </button>
            </motion.div>
          )}
          {showCompletedBanner && !isGenerating && (
            <motion.div
              key="completed-banner"
              role="status"
              aria-live="polite"
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              className="mt-4 rounded-2xl bg-white border border-slate-200/90 shadow-sm px-4 py-3 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <motion.span
                  initial={prefersReducedMotion ? false : { scale: 0.5, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 420, damping: 20, delay: 0.06 }}
                  className="w-8 h-8 rounded-full bg-green-50 text-green-600 flex items-center justify-center shrink-0"
                >
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                </motion.span>
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-semibold text-slate-900">
                    You’re all caught up
                  </p>
                  <p className="text-xs text-slate-500 truncate">
                    Great start to your day.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleOpenWhatsApp}
                  aria-label="Send briefing on WhatsApp"
                  title="Send on WhatsApp"
                  className="w-8 h-8 rounded-full text-emerald-700 hover:bg-emerald-50 flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
                >
                  <MessageCircle className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowCompletedBanner(false);
                    void handleGenerateBriefing();
                  }}
                  className="min-h-[34px] px-3 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  New one
                </button>
                <button
                  type="button"
                  onClick={() => setShowCompletedBanner(false)}
                  aria-label="Dismiss completion message"
                  className="w-8 h-8 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Featured Briefing Hero */}
        {activeBriefing ? (
          <section
            aria-label="Today's briefing"
            className="pt-6 pb-8 md:pt-8 md:pb-12 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-12 items-center"
          >
            {/* Interactive Tilt Cover Art (tap to play/pause) */}
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.44, delay: 0.04, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-5 flex justify-center lg:justify-start"
            >
              <AnimatePresence mode="wait">
                <motion.button
                  key={activeBriefing.id}
                  type="button"
                  onClick={handleTogglePlayback}
                  aria-label={playbackState.isPlaying ? 'Pause briefing' : 'Play briefing'}
                  initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
                  className="group/art block lg:w-full lg:max-w-[340px] rounded-2xl lg:rounded-3xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-4 active:scale-[0.98] transition-transform"
                >
                  <TiltArtwork
                    variant={activeArtworkVariant}
                    alt={activeBriefing.title}
                    isPlaying={playbackState.isPlaying}
                    sizeClassName="w-44 h-44 sm:w-52 sm:h-52 lg:w-full lg:h-auto lg:aspect-square lg:max-w-[340px]"
                    radiusClassName="rounded-2xl lg:rounded-3xl"
                  >
                    <span
                      aria-hidden="true"
                      className="hidden md:flex absolute inset-0 items-center justify-center bg-slate-950/0 group-hover/art:bg-slate-950/15 transition-colors duration-200"
                    >
                      <span className="w-14 h-14 rounded-full bg-white/90 backdrop-blur-md text-slate-950 shadow-xl flex items-center justify-center opacity-0 scale-90 group-hover/art:opacity-100 group-hover/art:scale-100 transition-all duration-200">
                        {playbackState.isPlaying ? (
                          <Pause className="w-5 h-5 fill-current" />
                        ) : (
                          <Play className="w-5 h-5 fill-current ml-0.5" />
                        )}
                      </span>
                    </span>
                  </TiltArtwork>
                </motion.button>
              </AnimatePresence>
            </motion.div>

            {/* Title & Single Primary Action */}
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.44, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-7 flex flex-col items-center text-center lg:items-start lg:text-left min-w-0"
            >
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeBriefing.id}
                  initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
                  transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                  className="flex flex-col items-center lg:items-start min-w-0"
                >
                  <p className="text-xs sm:text-sm font-semibold text-blue-700 tracking-tight tabular-nums">
                    {activeBriefing.date} ·{' '}
                    {remainingMinutes !== null
                      ? `${remainingMinutes} min left`
                      : formatShortDuration(activeBriefing.durationSeconds)}
                    {activeBriefing.language === 'ur' ? ' · اردو' : ''}
                  </p>

                  <h1
                    dir={isActiveRtl ? 'rtl' : 'ltr'}
                    className="mt-2 font-display text-[26px] sm:text-3xl lg:text-4xl font-semibold tracking-tight leading-[1.15] text-slate-950 text-balance max-w-xl"
                  >
                    {activeBriefing.title}
                  </h1>

                  <p className="mt-2.5 text-sm sm:text-base text-slate-500 leading-relaxed line-clamp-2 max-w-lg">
                    {activeBriefing.subtitle}
                  </p>
                </motion.div>
              </AnimatePresence>

              {/* Primary Play Action */}
              <div className="mt-6 w-full max-w-xs sm:max-w-sm lg:max-w-none flex flex-col sm:flex-row items-center gap-3">
                <button
                  type="button"
                  onClick={handleTogglePlayback}
                  className="w-full sm:w-auto sm:min-w-[174px] h-12 px-7 rounded-full bg-gradient-to-b from-blue-600 to-blue-700 hover:from-blue-600 hover:to-blue-800 hover:-translate-y-px active:translate-y-0 active:scale-[0.97] text-white text-sm font-semibold inline-flex items-center justify-center gap-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.24),0_12px_26px_-8px_rgba(29,78,216,0.48)] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_16px_30px_-8px_rgba(29,78,216,0.56)] transition-all duration-200 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
                >
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.span
                      key={playbackState.isPlaying ? 'pause' : playbackState.currentTime > 0 ? 'resume' : 'play'}
                      initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.9 }}
                      transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                      className="inline-flex items-center gap-2.5"
                    >
                      {playbackState.isPlaying ? (
                        <>
                          <Pause className="w-4 h-4 fill-current" aria-hidden="true" />
                          <span>Pause</span>
                          <span
                            aria-hidden="true"
                            className="inline-flex items-end gap-[2px] h-3 ml-0.5 opacity-90"
                          >
                            <span className="w-[2px] h-full bg-white rounded-full animate-eq-1" />
                            <span className="w-[2px] h-full bg-white rounded-full animate-eq-2" />
                            <span className="w-[2px] h-full bg-white rounded-full animate-eq-3" />
                          </span>
                        </>
                      ) : (
                        <>
                          <Play className="w-4 h-4 fill-current ml-0.5" aria-hidden="true" />
                          <span>{playbackState.currentTime > 0 ? 'Resume' : 'Play'}</span>
                        </>
                      )}
                    </motion.span>
                  </AnimatePresence>
                </button>

                <button
                  type="button"
                  onClick={() => setIsTranscriptOpen(true)}
                  className="hidden sm:inline-flex h-12 px-5 rounded-full bg-white hover:bg-slate-50 border border-slate-200/90 hover:border-slate-300 shadow-xs hover:shadow-sm hover:-translate-y-px active:translate-y-0 text-slate-800 text-sm font-semibold items-center justify-center gap-2 transition-all duration-200 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
                >
                  <FileText className="w-4 h-4 text-slate-500" aria-hidden="true" />
                  <span>Read along</span>
                </button>
              </div>

              {/* Quiet Secondary Links (mobile-friendly without extra buttons) */}
              <div className="mt-3.5 flex flex-wrap items-center justify-center lg:justify-start gap-x-3 gap-y-1 text-xs font-medium text-slate-500">
                <button
                  type="button"
                  onClick={() => setIsTranscriptOpen(true)}
                  className="sm:hidden py-1.5 hover:text-slate-900 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
                >
                  Read along
                </button>
                <span aria-hidden="true" className="sm:hidden text-slate-300">
                  ·
                </span>
                <button
                  type="button"
                  onClick={() => openSettings('topics')}
                  className="py-1.5 hover:text-blue-700 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
                >
                  {!hasCompletedOnboarding ? 'Customize voice & topics' : 'Edit topics'}
                </button>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <button
                  type="button"
                  onClick={handleOpenWhatsApp}
                  title={whatsAppTooltip}
                  className="py-1.5 hover:text-emerald-700 transition-colors inline-flex items-center gap-1 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 rounded"
                >
                  <MessageCircle
                    className={`w-3.5 h-3.5 ${isWhatsAppScheduled ? 'text-emerald-700' : ''}`}
                    aria-hidden="true"
                  />
                  <span className={isWhatsAppScheduled ? 'text-emerald-800' : ''}>WhatsApp</span>
                </button>
              </div>
            </motion.div>
          </section>
        ) : (
          <section className="py-20 text-center space-y-4">
            <Headphones className="w-8 h-8 text-slate-400 mx-auto" aria-hidden="true" />
            <h1 className="font-display text-2xl font-semibold text-slate-950">
              Your briefing is ready to create
            </h1>
            <button
              type="button"
              onClick={handleGenerateBriefing}
              disabled={isGenerating}
              className="h-12 px-7 rounded-full bg-gradient-to-b from-blue-600 to-blue-700 hover:from-blue-600 hover:to-blue-800 text-white text-sm font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_10px_24px_-6px_rgba(29,78,216,0.42)] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
            >
              Create briefing
            </button>
          </section>
        )}

        {/* Calm Live Caption Strip (only visible while listening) */}
        <AnimatePresence>
          {activeBriefing && isPlayerActive && liveSegment && (
            <motion.div
              key="live-caption"
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              className="mb-8"
            >
              <button
                type="button"
                onClick={() => setIsTranscriptOpen(true)}
                className="w-full rounded-2xl bg-slate-50/90 md:bg-white border border-slate-200/80 hover:border-blue-200 md:shadow-[0_6px_22px_-12px_rgba(15,23,42,0.1)] px-4 py-3.5 text-left transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-2">
                    {playbackState.isPlaying ? (
                      <span
                        aria-hidden="true"
                        className={`inline-flex items-end gap-[1.5px] h-3 shrink-0 ${
                          liveSegment.role === 'cohost' ? 'text-teal-600' : 'text-blue-700'
                        }`}
                      >
                        <span className="w-[2px] h-full bg-current rounded-full animate-eq-1" />
                        <span className="w-[2px] h-full bg-current rounded-full animate-eq-2" />
                        <span className="w-[2px] h-full bg-current rounded-full animate-eq-3" />
                      </span>
                    ) : (
                      <span
                        aria-hidden="true"
                        className={`inline-flex rounded-full h-1.5 w-1.5 shrink-0 ${
                          liveSegment.role === 'cohost' ? 'bg-teal-600' : 'bg-blue-700'
                        }`}
                      />
                    )}
                    <span
                      className={`font-semibold ${
                        liveSegment.role === 'cohost' ? 'text-teal-700' : 'text-blue-700'
                      }`}
                    >
                      {liveSpeaker}
                    </span>
                  </span>
                  <span className="text-slate-400">Tap to read along</span>
                </div>
                <AnimatePresence mode="wait">
                  <motion.p
                    key={liveSegment.id}
                    initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 5 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    dir={isActiveRtl ? 'rtl' : 'ltr'}
                    className="mt-1.5 text-sm text-slate-700 leading-relaxed line-clamp-2"
                  >
                    {liveSegment.text}
                  </motion.p>
                </AnimatePresence>
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Stories & Earlier Briefings */}
        {activeBriefing && (
          <div
            className={
              otherBriefings.length > 0
                ? 'grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-10 items-start'
                : 'max-w-2xl'
            }
          >
            {/* Stories List */}
            <motion.section
              initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.44, delay: 0.16, ease: [0.16, 1, 0.3, 1] }}
              aria-label="Stories in this briefing"
              className={otherBriefings.length > 0 ? 'lg:col-span-7 min-w-0' : 'min-w-0'}
            >
              <div className="flex items-center justify-between gap-3 mb-3">
                <h2 className="text-base sm:text-lg font-semibold text-slate-950 tracking-tight">
                  Stories
                </h2>
                <div className="flex items-center gap-2.5">
                  {isPlayerActive || activeBriefing.isListened ? (
                    <>
                      <div
                        aria-hidden="true"
                        className="w-14 h-1 rounded-full bg-slate-200 overflow-hidden"
                      >
                        <div
                          className="h-full rounded-full bg-blue-700 transition-[width] duration-300"
                          style={{
                            width: `${
                              activeBriefing.chapters.length > 0
                                ? Math.min(
                                    100,
                                    (completedStoriesCount / activeBriefing.chapters.length) * 100
                                  )
                                : 0
                            }%`,
                          }}
                        />
                      </div>
                      <span className="text-xs text-slate-500 tabular-nums">
                        {completedStoriesCount === activeBriefing.chapters.length
                          ? 'Done'
                          : `${completedStoriesCount} of ${activeBriefing.chapters.length}`}
                      </span>
                    </>
                  ) : (
                    <span className="text-xs text-slate-400 tabular-nums">
                      {activeBriefing.chapters.length}
                    </span>
                  )}
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(6);
                      openVerifyForChapter(null);
                    }}
                    className="min-h-[40px] sm:min-h-[32px] px-2 -mr-2 rounded-lg text-xs font-semibold text-slate-600 hover:text-blue-700 inline-flex items-center gap-1 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Verify</span>
                  </button>
                </div>
              </div>

              <div className="divide-y divide-slate-100 border-t border-slate-100 md:border md:border-slate-200/80 md:bg-white md:rounded-2xl md:p-1.5 md:shadow-[0_6px_24px_-14px_rgba(15,23,42,0.08)]">
                {activeBriefing.chapters.map((ch, idx) => {
                  const isCurrent =
                    isPlayerActive &&
                    playbackState.currentTime >= ch.startTime &&
                    playbackState.currentTime < ch.endTime;
                  const isDone =
                    (isPlayerActive && playbackState.currentTime >= ch.endTime) ||
                    (activeBriefing.isListened && !isPlayerActive);
                  const isSaved = savedStoryIds.includes(ch.id);
                  const chapterSpan = Math.max(1, ch.endTime - ch.startTime);
                  const chapterProgress = isCurrent
                    ? Math.min(100, Math.max(0, ((playbackState.currentTime - ch.startTime) / chapterSpan) * 100))
                    : 0;

                  const canVerify = isVerifiableCategory(ch.category);

                  return (
                    <div
                      key={ch.id}
                      className="group relative w-full min-h-[64px] flex items-center transition-colors rounded-xl overflow-hidden hover:bg-slate-50/90"
                    >
                      {isCurrent && (
                        <>
                          <motion.span
                            layoutId="activeStoryHighlight"
                            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                            aria-hidden="true"
                            className="absolute inset-0 rounded-xl bg-blue-50/90 pointer-events-none"
                          />
                          <span
                            aria-hidden="true"
                            className="absolute bottom-0 left-3 right-3 h-[2px] rounded-full bg-blue-200/70 overflow-hidden pointer-events-none"
                          >
                            <span
                              className="block h-full bg-blue-700 transition-[width] duration-150"
                              style={{ width: `${chapterProgress}%` }}
                            />
                          </span>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(6);
                          setShowCompletedBanner(false);
                          audioService.seek(ch.startTime);
                          if (!playbackState.isPlaying) {
                            void audioService.play();
                          }
                        }}
                        className="relative z-10 flex-1 min-w-0 py-3 pl-2 md:pl-3.5 pr-1 text-left flex items-center gap-3.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600"
                      >
                        <div className="relative w-5 shrink-0 flex items-center justify-center">
                          {isCurrent && playbackState.isPlaying ? (
                            <span
                              className="inline-flex items-end gap-[2px] h-3.5 text-blue-700"
                              aria-hidden="true"
                            >
                              <span className="w-0.5 h-2.5 bg-current rounded-full animate-eq-1" />
                              <span className="w-0.5 h-3.5 bg-current rounded-full animate-eq-2" />
                              <span className="w-0.5 h-2 bg-current rounded-full animate-eq-3" />
                            </span>
                          ) : isDone ? (
                            <Check
                              className="w-4 h-4 text-green-600 shrink-0"
                              aria-label="Completed"
                            />
                          ) : (
                            <>
                              <span
                                className={`text-xs font-mono tabular-nums transition-opacity duration-150 md:group-hover:opacity-0 ${
                                  isCurrent ? 'text-blue-700 font-semibold' : 'text-slate-400'
                                }`}
                              >
                                {idx + 1}
                              </span>
                              <Play
                                aria-hidden="true"
                                className="hidden md:block absolute w-3.5 h-3.5 fill-current text-blue-700 opacity-0 group-hover:opacity-100 transition-opacity duration-150 ml-0.5"
                              />
                            </>
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div
                            dir={isActiveRtl ? 'rtl' : 'ltr'}
                            className={`text-[15px] font-semibold truncate transition-colors ${
                              isCurrent
                                ? 'text-blue-700'
                                : isDone
                                  ? 'text-slate-600 group-hover:text-slate-900'
                                  : 'text-slate-900 group-hover:text-slate-950'
                            }`}
                          >
                            {ch.title}
                          </div>
                          <div
                            dir={isActiveRtl ? 'rtl' : 'ltr'}
                            className="text-xs sm:text-sm text-slate-500 line-clamp-1 mt-0.5"
                          >
                            {ch.summary}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {isSaved && (
                            <Bookmark
                              className="w-3.5 h-3.5 text-blue-600 fill-current shrink-0"
                              aria-label="Saved"
                            />
                          )}
                          <span className="font-mono text-xs tabular-nums text-slate-400">
                            {formatTimestamp(ch.startTime)}
                          </span>
                        </div>
                      </button>

                      {canVerify ? (
                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic(6);
                            openVerifyForChapter(ch.id);
                          }}
                          aria-label={`Verify ${ch.title}`}
                          title="Verify story"
                          className={`relative z-10 w-11 h-11 sm:w-10 sm:h-10 mr-0 sm:mr-1 rounded-full hover:text-blue-700 hover:bg-blue-50/90 active:scale-90 flex items-center justify-center shrink-0 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                            isCurrent
                              ? 'text-blue-600/80'
                              : 'text-slate-300 group-hover:text-slate-500'
                          }`}
                        >
                          <ShieldCheck className="w-[17px] h-[17px]" aria-hidden="true" />
                        </button>
                      ) : (
                        <span aria-hidden="true" className="w-11 sm:w-10 mr-0 sm:mr-1 shrink-0" />
                      )}
                    </div>
                  );
                })}
              </div>
            </motion.section>

            {/* Earlier Briefings */}
            {otherBriefings.length > 0 && (
              <motion.section
                initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.44, delay: 0.22, ease: [0.16, 1, 0.3, 1] }}
                aria-label="Earlier briefings"
                className="lg:col-span-5 min-w-0"
              >
                <div className="flex items-center justify-between gap-3 mb-3">
                  <h2 className="text-base sm:text-lg font-semibold text-slate-950 tracking-tight">
                    {isViewingLatest ? 'Earlier' : 'Other briefings'}
                  </h2>

                  {otherBriefings.length >= 4 && (
                    <div
                      role="group"
                      aria-label="Filter briefings"
                      className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100"
                    >
                      {(
                        [
                          { id: 'all', label: 'All' },
                          { id: 'unlistened', label: 'New' },
                          { id: 'listened', label: 'Played' },
                        ] as const
                      ).map((tab) => {
                        const active = archiveFilter === tab.id;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => {
                              triggerHaptic(5);
                              setArchiveFilter(tab.id);
                            }}
                            className={`relative min-h-[34px] sm:min-h-[30px] px-2.5 rounded-md text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                              active ? 'text-slate-900' : 'text-slate-500 hover:text-slate-800'
                            }`}
                          >
                            {active && (
                              <motion.span
                                layoutId="archiveFilterIndicator"
                                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                                aria-hidden="true"
                                className="absolute inset-0 rounded-md bg-white shadow-xs"
                              />
                            )}
                            <span className="relative z-10">{tab.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {filteredOtherBriefings.length === 0 ? (
                  <p className="text-sm text-slate-500 py-4">No matching briefings.</p>
                ) : (
                  <div className="divide-y divide-slate-100 border-t border-slate-100 md:border-t-0 md:divide-y-0 md:space-y-3">
                    {filteredOtherBriefings.map((b) => (
                      <BriefingCard
                        key={b.id}
                        briefing={b}
                        playbackState={playbackState}
                        isActive={activeBriefing.id === b.id}
                        onSelect={() => handleSelectBriefing(b)}
                      />
                    ))}
                  </div>
                )}
              </motion.section>
            )}
          </div>
        )}
      </main>

      {/* Transient Shortcut & Action Feedback Toast */}
      <div
        className={`pointer-events-none fixed inset-x-0 z-[60] flex justify-center transition-[bottom] duration-200 ${
          isPlayerVisible ? 'bottom-24' : 'bottom-8'
        }`}
      >
        <AnimatePresence>
          {quickToast && (
            <motion.div
              key={quickToast.id}
              role="status"
              aria-live="polite"
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.96 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="px-4 py-2 rounded-full bg-slate-900/92 backdrop-blur-md text-white text-xs font-semibold shadow-xl shadow-slate-900/20"
            >
              {quickToast.text}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Floating Mini-Player + Expandable Now Playing Sheet */}
      <AudioPlayerBar
        playbackState={playbackState}
        activeBriefing={activeBriefing}
        onOpenTranscript={() => setIsTranscriptOpen(true)}
        onPlaybackRateChange={(rate) =>
          setPreferences((prev) => ({ ...prev, playbackSpeed: rate }))
        }
        savedStoryIds={savedStoryIds}
        onToggleSaveStory={(chapterId) => handleToggleSaveStory(chapterId)}
        onVerifyChapter={openVerifyForChapter}
        onOpenWhatsApp={handleOpenWhatsApp}
      />

      {/* Read-Along Transcript Sheet */}
      <TranscriptDrawer
        isOpen={isTranscriptOpen}
        onClose={handleCloseTranscript}
        briefing={activeBriefing}
        playbackState={playbackState}
        onVerifyChapter={openVerifyForChapter}
      />

      {/* 3-Tab Preferences Sheet */}
      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={handleCloseSettings}
        preferences={preferences}
        onSave={handleSavePreferences}
        initialTab={settingsTab}
        onOpenWhatsApp={handleOpenWhatsApp}
      />

      {/* Live Source Verification Drawer */}
      <VerifyNewsDrawer
        isOpen={isVerifyOpen}
        onClose={handleCloseVerify}
        briefing={activeBriefing}
        initialChapterId={verifyChapterId}
        onJumpToChapter={handleJumpFromVerify}
      />

      {/* Daily WhatsApp Delivery Sheet */}
      <WhatsAppSheet
        isOpen={isWhatsAppOpen}
        onClose={handleCloseWhatsApp}
        briefing={activeBriefing}
        value={preferences.whatsapp}
        region={preferences.countryCode}
        language={preferences.language}
        defaultWakeTime={preferences.wakeTime}
        onSave={handleSaveWhatsApp}
      />
    </div>
  );
};
