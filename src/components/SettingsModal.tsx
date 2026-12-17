import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AnimatePresence,
  motion,
  PanInfo,
  useDragControls,
  useReducedMotion,
} from 'motion/react';
import {
  X,
  Check,
  Volume2,
  AlertCircle,
  Search,
  Plus,
} from 'lucide-react';
import {
  DEFAULT_VOICE_BY_LANGUAGE,
  getCoHostPersona,
  PodcastFormat,
  REGION_OPTIONS,
  SupportedLanguage,
  SupportedRegion,
  UserPreferences,
  VOICE_CATALOG,
} from '../types/briefing';
import { audioService } from '../services/audioService';
import {
  searchTopicRecommendations,
  TopicSuggestion,
} from '../services/topicRecommendationService';
import { formatReadableClock, validateWhatsAppNumber } from '../utils/whatsapp';
import { lockBodyScroll } from '../utils/scrollLock';
import { useIsDesktop } from '../utils/useIsDesktop';
import { triggerHaptic } from '../utils/haptics';

export type SettingsTab = 'topics' | 'voice' | 'details';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  preferences: UserPreferences;
  onSave: (prefs: UserPreferences) => void;
  initialTab?: SettingsTab;
  onOpenWhatsApp?: () => void;
}

const TABS: ReadonlyArray<{ id: SettingsTab; label: string }> = [
  { id: 'topics', label: 'Topics' },
  { id: 'voice', label: 'Voice' },
  { id: 'details', label: 'Details' },
];

const TOPIC_OPTIONS: ReadonlyArray<{
  id: keyof UserPreferences['topics'];
  label: string;
  desc: string;
}> = [
  {
    id: 'weather',
    label: 'Weather',
    desc: 'Today’s temperature and rain chance',
  },
  {
    id: 'worldNews',
    label: 'Top News',
    desc: 'Key headlines from around the world',
  },
  {
    id: 'techNews',
    label: 'Tech & Science',
    desc: 'AI, apps, and new discoveries',
  },
  {
    id: 'markets',
    label: 'Markets',
    desc: 'Quick snapshot of stocks and economy',
  },
  {
    id: 'calendar',
    label: 'Day Ahead',
    desc: 'Overview of your meetings and focus time',
  },
  {
    id: 'dailyInspiration',
    label: 'Daily Thought',
    desc: 'A short closing note to start the day',
  },
];

const SHOW_STYLES: ReadonlyArray<{
  id: PodcastFormat;
  title: string;
  desc: string;
}> = [
  {
    id: 'podcast',
    title: 'Two hosts',
    desc: 'Natural back-and-forth conversation',
  },
  {
    id: 'anchor',
    title: 'Single host',
    desc: 'Calm, classic news reader',
  },
];

const SPEED_OPTIONS = [0.8, 1.0, 1.25, 1.5, 2.0];
const DURATION_OPTIONS = [3, 5, 10];
const MAX_CUSTOM_TOPICS = 12;

const FIELD_CLASS =
  'w-full min-h-[44px] bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-600/20';

function renderHighlightedMatch(text: string, query: string): React.ReactNode {
  const trimmed = query.trim();
  if (!trimmed) return text;
  const idx = text.toLowerCase().indexOf(trimmed.toLowerCase());
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="bg-blue-100 text-blue-900 rounded px-0.5 font-semibold">
        {text.slice(idx, idx + trimmed.length)}
      </mark>
      {text.slice(idx + trimmed.length)}
    </>
  );
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  preferences,
  onSave,
  initialTab = 'topics',
  onOpenWhatsApp,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const isDesktop = useIsDesktop(640);
  const dragControls = useDragControls();
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [formData, setFormData] = useState<UserPreferences>(preferences);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [topicFeedback, setTopicFeedback] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [previewingVoiceId, setPreviewingVoiceId] = useState<string | null>(null);

  const [topicQuery, setTopicQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const searchContainerRef = useRef<HTMLDivElement | null>(null);
  const saveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab(initialTab);
    setFormData({
      ...preferences,
      podcastFormat: preferences.podcastFormat ?? 'podcast',
      studioChimes: preferences.studioChimes ?? true,
      customTopics: Array.isArray(preferences.customTopics) ? preferences.customTopics : [],
    });
    setValidationError(null);
    setTopicFeedback(null);
    setSavedNotice(false);
    setTopicQuery('');
    setIsSearchOpen(false);
    setHighlightedIndex(0);
  }, [preferences, isOpen, initialTab]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    return audioService.subscribe((state) => {
      setPreviewingVoiceId(state.previewingVoiceId);
    });
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const releaseScroll = lockBodyScroll();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (isSearchOpen) {
          setIsSearchOpen(false);
          return;
        }
        audioService.stopVoicePreview();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      releaseScroll();
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, isSearchOpen, onClose]);

  useEffect(() => {
    if (!isSearchOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(event.target as Node)
      ) {
        setIsSearchOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [isSearchOpen]);

  const searchSuggestions = useMemo(
    () =>
      searchTopicRecommendations(
        topicQuery,
        formData.customTopics,
        formData.countryCode,
        7
      ),
    [topicQuery, formData.customTopics, formData.countryCode]
  );

  const contextualRecommendations = useMemo(
    () =>
      searchTopicRecommendations('', formData.customTopics, formData.countryCode, 6),
    [formData.customTopics, formData.countryCode]
  );

  useEffect(() => {
    setHighlightedIndex(0);
  }, [topicQuery, searchSuggestions.length]);

  const availableVoices = VOICE_CATALOG.filter(
    (persona) => persona.language === formData.language
  );

  const handleClose = () => {
    audioService.stopVoicePreview();
    onClose();
  };

  const handleLanguageChange = (newLang: SupportedLanguage) => {
    setFormData((prev) => ({
      ...prev,
      language: newLang,
      voice: DEFAULT_VOICE_BY_LANGUAGE[newLang],
    }));
  };

  const handleToggleTopic = (topic: keyof UserPreferences['topics']) => {
    triggerHaptic(5);
    setValidationError(null);
    setFormData((prev) => ({
      ...prev,
      topics: {
        ...prev.topics,
        [topic]: !prev.topics[topic],
      },
    }));
  };

  const addCustomTopic = (rawLabel: string) => {
    const cleaned = rawLabel.trim().replace(/\s+/g, ' ');
    if (cleaned.length < 2) {
      setTopicFeedback('Type at least 2 letters to add a topic.');
      return;
    }

    const exists = formData.customTopics.some(
      (t) => t.toLowerCase() === cleaned.toLowerCase()
    );
    if (exists) {
      setTopicFeedback(`“${cleaned}” is already added.`);
      setTopicQuery('');
      setIsSearchOpen(false);
      return;
    }

    if (formData.customTopics.length >= MAX_CUSTOM_TOPICS) {
      setTopicFeedback(`You can pick up to ${MAX_CUSTOM_TOPICS} topics.`);
      return;
    }

    setValidationError(null);
    setTopicFeedback(null);
    setFormData((prev) => ({
      ...prev,
      customTopics: [...prev.customTopics, cleaned],
    }));
    setTopicQuery('');
    setIsSearchOpen(false);
  };

  const removeCustomTopic = (topicToRemove: string) => {
    setValidationError(null);
    setTopicFeedback(null);
    setFormData((prev) => ({
      ...prev,
      customTopics: prev.customTopics.filter((t) => t !== topicToRemove),
    }));
  };

  const handleTopicInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setIsSearchOpen(true);
      setHighlightedIndex((prev) =>
        searchSuggestions.length > 0 ? (prev + 1) % searchSuggestions.length : 0
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setIsSearchOpen(true);
      setHighlightedIndex((prev) =>
        searchSuggestions.length > 0
          ? (prev - 1 + searchSuggestions.length) % searchSuggestions.length
          : 0
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const chosen: TopicSuggestion | undefined =
        isSearchOpen && searchSuggestions.length > 0
          ? searchSuggestions[highlightedIndex]
          : undefined;

      if (chosen) {
        addCustomTopic(chosen.label);
      } else if (topicQuery.trim().length >= 2) {
        addCustomTopic(topicQuery);
      }
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();

    const enabledTopicsCount = Object.values(formData.topics).filter(Boolean).length;
    if (enabledTopicsCount === 0 && formData.customTopics.length === 0) {
      setValidationError('Pick at least one topic or daily section.');
      setActiveTab('topics');
      return;
    }

    const cleanedCity = formData.city.trim();
    if (!cleanedCity) {
      setValidationError('Please enter your city for local weather.');
      setActiveTab('details');
      return;
    }

    audioService.stopVoicePreview();
    onSave({
      ...formData,
      name: formData.name.trim() || 'Alex',
      city: cleanedCity,
    });
    setValidationError(null);
    setSavedNotice(true);

    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      setSavedNotice(false);
      onClose();
    }, 300);
  };

  const handleSheetDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.y > 95 || info.velocity.y > 460) {
      triggerHaptic(6);
      handleClose();
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="settings-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-50 overflow-hidden bg-slate-900/40 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="settings-modal-title"
          onClick={handleClose}
        >
          <motion.form
            key="settings-sheet"
            drag={isDesktop || prefersReducedMotion ? false : 'y'}
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.03, bottom: 0.48 }}
            onDragEnd={handleSheetDragEnd}
            initial={
              prefersReducedMotion
                ? { opacity: 0 }
                : isDesktop
                  ? { opacity: 0, y: 18, scale: 0.97 }
                  : { y: '100%' }
            }
            animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
            exit={
              prefersReducedMotion
                ? { opacity: 0 }
                : isDesktop
                  ? { opacity: 0, y: 14, scale: 0.97 }
                  : { y: '100%' }
            }
            transition={{ type: 'spring', stiffness: 360, damping: 36 }}
            onSubmit={handleSave}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full sm:max-w-lg bg-white border-t sm:border border-slate-200 rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col h-[88dvh] sm:h-auto sm:max-h-[86vh] text-slate-900"
          >
            {/* Mobile grab handle & Header */}
            <div
              onPointerDown={(e) => {
                if (!isDesktop && !prefersReducedMotion) dragControls.start(e);
              }}
              className="touch-none sm:touch-auto shrink-0"
            >
              <div className="pt-3 pb-1 flex justify-center sm:hidden" aria-hidden="true">
                <div className="w-10 h-1 rounded-full bg-slate-200" />
              </div>

              <div className="px-5 sm:px-6 pt-3 sm:pt-5 pb-3 flex items-center justify-between gap-3">
                <h2
                  id="settings-modal-title"
                  className="font-display text-xl font-semibold tracking-tight text-slate-950"
                >
                  Preferences
                </h2>
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={handleClose}
                  aria-label="Close preferences"
                  className="w-11 h-11 sm:w-10 sm:h-10 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-900 transition-colors flex items-center justify-center shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Simple 3-Tab Segmented Switch with Sliding Indicator */}
            <div className="px-5 sm:px-6 pb-4 shrink-0">
              <div
                role="tablist"
                aria-label="Preference sections"
                className="grid grid-cols-3 p-1 rounded-xl bg-slate-100"
              >
                {TABS.map((tab) => {
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        triggerHaptic(5);
                        setActiveTab(tab.id);
                      }}
                      className={`relative min-h-[38px] rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                        active ? 'text-slate-950' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="settingsTabIndicator"
                          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                          aria-hidden="true"
                          className="absolute inset-0 rounded-lg bg-white shadow-xs"
                        />
                      )}
                      <span className="relative z-10">{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

        {/* Validation Alert */}
        {validationError && (
          <div className="px-5 sm:px-6 pb-3 shrink-0">
            <div
              role="alert"
              className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" aria-hidden="true" />
              <span>{validationError}</span>
            </div>
          </div>
        )}

        {/* Active Tab Body */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-6 pb-6 border-t border-slate-100">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={activeTab}
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            >
          {activeTab === 'topics' && (
            <div className="pt-5 space-y-6">
              {/* Search & Custom Topics */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="settings-topic-search"
                    className="text-sm font-semibold text-slate-900"
                  >
                    Your topics
                  </label>
                  <span className="text-xs font-mono tabular-nums text-slate-400">
                    {formData.customTopics.length}/{MAX_CUSTOM_TOPICS}
                  </span>
                </div>

                <div className="relative" ref={searchContainerRef}>
                  <div className="flex items-stretch gap-2">
                    <div className="relative flex-1 min-w-0">
                      <Search
                        className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="settings-topic-search"
                        type="text"
                        role="combobox"
                        aria-expanded={isSearchOpen && searchSuggestions.length > 0}
                        aria-controls="topic-suggestions-listbox"
                        aria-activedescendant={
                          isSearchOpen && searchSuggestions[highlightedIndex]
                            ? `topic-suggestion-${highlightedIndex}`
                            : undefined
                        }
                        aria-autocomplete="list"
                        value={topicQuery}
                        onFocus={() => setIsSearchOpen(true)}
                        onChange={(e) => {
                          setTopicQuery(e.target.value);
                          setTopicFeedback(null);
                          setIsSearchOpen(true);
                        }}
                        onKeyDown={handleTopicInputKeyDown}
                        placeholder="Search e.g. Cricket, AI, Bitcoin..."
                        className="w-full min-h-[44px] bg-white border border-slate-300 rounded-xl pl-10 pr-9 py-2 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-600/20"
                      />
                      {topicQuery && (
                        <button
                          type="button"
                          onClick={() => {
                            setTopicQuery('');
                            setTopicFeedback(null);
                          }}
                          aria-label="Clear search"
                          className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-md text-slate-400 hover:text-slate-700 flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => addCustomTopic(topicQuery)}
                      disabled={topicQuery.trim().length < 2}
                      className="min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-blue-700 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed text-white font-semibold text-xs inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add</span>
                    </button>
                  </div>

                  {isSearchOpen && searchSuggestions.length > 0 && (
                    <ul
                      id="topic-suggestions-listbox"
                      role="listbox"
                      aria-label="Topic suggestions"
                      className="absolute z-30 left-0 right-0 mt-1.5 max-h-52 overflow-y-auto rounded-xl bg-white border border-slate-200 shadow-xl divide-y divide-slate-100"
                    >
                      {searchSuggestions.map((suggestion, index) => {
                        const isHighlighted = index === highlightedIndex;
                        return (
                          <li
                            key={`${suggestion.label}-${suggestion.isCustomOption ? 'custom' : 'cat'}`}
                            id={`topic-suggestion-${index}`}
                            role="option"
                            aria-selected={isHighlighted}
                          >
                            <button
                              type="button"
                              onMouseEnter={() => setHighlightedIndex(index)}
                              onClick={() => addCustomTopic(suggestion.label)}
                              className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 transition-colors ${
                                isHighlighted
                                  ? 'bg-blue-50 text-slate-950'
                                  : 'text-slate-800 hover:bg-slate-50'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="text-xs sm:text-sm font-medium truncate flex items-center gap-1.5">
                                  {suggestion.isCustomOption && (
                                    <Plus className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                                  )}
                                  <span>
                                    {renderHighlightedMatch(suggestion.label, topicQuery)}
                                  </span>
                                </div>
                                <div className="text-xs text-slate-500 truncate">
                                  {suggestion.hint}
                                </div>
                              </div>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>

                {topicFeedback && (
                  <p role="status" className="text-xs text-amber-700 font-medium">
                    {topicFeedback}
                  </p>
                )}

                {formData.customTopics.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    <AnimatePresence initial={false}>
                      {formData.customTopics.map((topic) => (
                        <motion.div
                          key={topic}
                          layout
                          initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.85 }}
                          animate={{ opacity: 1, scale: 1 }}
                          exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.85 }}
                          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                          className="inline-flex items-center gap-1 pl-3 pr-1.5 py-1 rounded-full bg-blue-50 border border-blue-200 text-xs font-medium text-blue-900"
                        >
                          <span>{topic}</span>
                          <button
                            type="button"
                            onClick={() => removeCustomTopic(topic)}
                            aria-label={`Remove ${topic}`}
                            className="w-6 h-6 rounded-full text-blue-700 hover:bg-blue-100 flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </motion.div>
                      ))}
                    </AnimatePresence>
                  </div>
                )}

                {contextualRecommendations.length > 0 && (
                  <div className="pt-1 space-y-2">
                    <div className="text-xs font-medium text-slate-500">Suggested</div>
                    <div className="flex flex-wrap gap-1.5">
                      {contextualRecommendations.map((rec) => (
                        <button
                          key={rec.label}
                          type="button"
                          onClick={() => addCustomTopic(rec.label)}
                          className="min-h-[34px] px-3 py-1 rounded-full bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-medium text-slate-700 inline-flex items-center gap-1 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                        >
                          <Plus className="w-3 h-3 text-slate-500 shrink-0" />
                          <span>{rec.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Daily Sections */}
              <div className="space-y-2.5">
                <div className="text-sm font-semibold text-slate-900">Daily sections</div>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden bg-white">
                  {TOPIC_OPTIONS.map((item) => {
                    const isChecked = formData.topics[item.id];
                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={isChecked}
                        onClick={() => handleToggleTopic(item.id)}
                        className="w-full px-4 py-3 text-left flex items-center justify-between gap-4 hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-900">{item.label}</div>
                          <div className="text-xs text-slate-500 mt-0.5">{item.desc}</div>
                        </div>
                        <span
                          aria-hidden="true"
                          className={`relative inline-flex h-6 w-10 shrink-0 items-center rounded-full transition-colors ${
                            isChecked ? 'bg-blue-700' : 'bg-slate-200'
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                              isChecked ? 'translate-x-5' : 'translate-x-1'
                            }`}
                          />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'voice' && (
            <div className="pt-5 space-y-6">
              {/* Language */}
              <div className="space-y-2">
                <span className="block text-sm font-semibold text-slate-900">Language</span>
                <div className="grid grid-cols-2 gap-2.5">
                  {(
                    [
                      { code: 'en', label: 'English' },
                      { code: 'ur', label: 'Urdu (اردو)' },
                    ] as const
                  ).map((lang) => {
                    const active = formData.language === lang.code;
                    return (
                      <button
                        key={lang.code}
                        type="button"
                        aria-pressed={active}
                        onClick={() => handleLanguageChange(lang.code)}
                        className={`min-h-[46px] px-4 rounded-xl border text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                          active
                            ? 'bg-blue-50 border-blue-600 text-blue-800'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {lang.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Show Style */}
              <div className="space-y-2">
                <span className="block text-sm font-semibold text-slate-900">Style</span>
                <div className="grid grid-cols-2 gap-2.5">
                  {SHOW_STYLES.map((mode) => {
                    const active = formData.podcastFormat === mode.id;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          setFormData((prev) => ({ ...prev, podcastFormat: mode.id }))
                        }
                        className={`p-3.5 rounded-xl border text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                          active
                            ? 'bg-blue-50 border-blue-600'
                            : 'bg-white border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="text-sm font-semibold text-slate-900 flex items-center justify-between gap-1">
                          <span>{mode.title}</span>
                          {active && <Check className="w-4 h-4 text-blue-700 shrink-0" />}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 leading-snug">
                          {mode.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Host Voice */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900">Voice</span>
                  {formData.podcastFormat === 'podcast' && (
                    <span className="text-xs text-teal-700 font-medium">
                      With {getCoHostPersona(formData.voice).displayName}
                    </span>
                  )}
                </div>
                <div className="space-y-2">
                  {availableVoices.map((persona) => {
                    const selected = formData.voice === persona.voiceId;
                    const isPreviewing = previewingVoiceId === persona.voiceId;
                    return (
                      <div
                        key={persona.voiceId}
                        className={`px-3.5 py-2.5 rounded-xl border flex items-center justify-between gap-3 transition-colors ${
                          selected
                            ? 'bg-blue-50 border-blue-600'
                            : 'bg-white border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setFormData({ ...formData, voice: persona.voiceId })}
                          aria-pressed={selected}
                          className="text-left min-w-0 flex-1 py-0.5 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                        >
                          <div className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                            <span>{persona.displayName}</span>
                            {selected && <Check className="w-4 h-4 text-blue-700 shrink-0" />}
                          </div>
                          <div className="text-xs text-slate-500 truncate">{persona.style}</div>
                        </button>

                        <button
                          type="button"
                          onClick={() => audioService.playVoicePreview(persona)}
                          aria-label={
                            isPreviewing
                              ? `Stop ${persona.displayName}`
                              : `Hear ${persona.displayName}`
                          }
                          className={`min-h-[36px] px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                            isPreviewing
                              ? 'bg-blue-700 text-white'
                              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {isPreviewing ? (
                            <span
                              aria-hidden="true"
                              className="inline-flex items-end gap-[2px] h-3"
                            >
                              <span className="w-[2px] h-full bg-white rounded-full animate-eq-1" />
                              <span className="w-[2px] h-full bg-white rounded-full animate-eq-2" />
                              <span className="w-[2px] h-full bg-white rounded-full animate-eq-3" />
                            </span>
                          ) : (
                            <Volume2 className="w-3.5 h-3.5" />
                          )}
                          <span>{isPreviewing ? 'Stop' : 'Listen'}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Speed */}
              <div className="space-y-2">
                <span className="block text-sm font-semibold text-slate-900">Speed</span>
                <div className="grid grid-cols-5 gap-1.5">
                  {SPEED_OPTIONS.map((rate) => {
                    const active = formData.playbackSpeed === rate;
                    return (
                      <button
                        key={rate}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setFormData({ ...formData, playbackSpeed: rate })}
                        className={`min-h-[40px] rounded-xl border text-xs font-mono tabular-nums font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                          active
                            ? 'bg-slate-900 border-slate-900 text-white'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {rate}x
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Intro Chime */}
              <button
                type="button"
                role="switch"
                aria-checked={formData.studioChimes}
                onClick={() => {
                  triggerHaptic(5);
                  setFormData((prev) => ({ ...prev, studioChimes: !prev.studioChimes }));
                }}
                className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-left flex items-center justify-between gap-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <div>
                  <div className="text-sm font-medium text-slate-900">Intro chime</div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Soft tone between stories
                  </div>
                </div>
                <span
                  aria-hidden="true"
                  className={`relative inline-flex h-6 w-10 shrink-0 items-center rounded-full transition-colors ${
                    formData.studioChimes ? 'bg-blue-700' : 'bg-slate-200'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                      formData.studioChimes ? 'translate-x-5' : 'translate-x-1'
                    }`}
                  />
                </span>
              </button>
            </div>
          )}

          {activeTab === 'details' && (
            <div className="pt-5 space-y-5">
              <div>
                <label
                  htmlFor="settings-name"
                  className="block text-sm font-semibold text-slate-900 mb-1.5"
                >
                  Your name
                </label>
                <input
                  id="settings-name"
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className={FIELD_CLASS}
                  placeholder="Alex"
                />
              </div>

              <div>
                <label
                  htmlFor="settings-city"
                  className="block text-sm font-semibold text-slate-900 mb-1.5"
                >
                  City
                </label>
                <input
                  id="settings-city"
                  type="text"
                  value={formData.city}
                  onChange={(e) => {
                    setValidationError(null);
                    setFormData({ ...formData, city: e.target.value });
                  }}
                  className={FIELD_CLASS}
                  placeholder="San Francisco, CA"
                />
              </div>

              <div>
                <label
                  htmlFor="settings-region"
                  className="block text-sm font-semibold text-slate-900 mb-1.5"
                >
                  News region
                </label>
                <select
                  id="settings-region"
                  value={formData.countryCode}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      countryCode: e.target.value as SupportedRegion,
                    })
                  }
                  className={FIELD_CLASS}
                >
                  {REGION_OPTIONS.map((reg) => (
                    <option key={reg.code} value={reg.code}>
                      {reg.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <span className="block text-sm font-semibold text-slate-900">Length</span>
                <div className="grid grid-cols-3 gap-2">
                  {DURATION_OPTIONS.map((mins) => {
                    const active = formData.targetDurationMinutes === mins;
                    return (
                      <button
                        key={mins}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          setFormData({ ...formData, targetDurationMinutes: mins })
                        }
                        className={`min-h-[42px] rounded-xl border text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                          active
                            ? 'bg-blue-50 border-blue-600 text-blue-800'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {mins} min
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label
                  htmlFor="settings-wake-time"
                  className="block text-sm font-semibold text-slate-900 mb-1.5"
                >
                  Morning time
                </label>
                <input
                  id="settings-wake-time"
                  type="time"
                  value={formData.wakeTime}
                  onChange={(e) => setFormData({ ...formData, wakeTime: e.target.value })}
                  className={FIELD_CLASS}
                />
              </div>

              {onOpenWhatsApp && (() => {
                const wa = preferences.whatsapp;
                const check = wa
                  ? validateWhatsAppNumber(wa.countryDialCode, wa.phoneNumber)
                  : { isValid: false, display: '' };
                const summary = check.isValid
                  ? wa?.enabled
                    ? `${check.display} · Daily at ${formatReadableClock(wa.deliveryTime)}`
                    : `${check.display} · Manual send`
                  : 'Not set up';
                return (
                  <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900">
                        WhatsApp delivery
                      </div>
                      <div className="text-xs text-slate-500 truncate mt-0.5 tabular-nums">
                        {summary}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        audioService.stopVoicePreview();
                        onOpenWhatsApp();
                      }}
                      className="min-h-[38px] px-3.5 rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                    >
                      {check.isValid ? 'Manage' : 'Set up'}
                    </button>
                  </div>
                );
              })()}
            </div>
          )}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Sticky Footer */}
        <div className="px-5 sm:px-6 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] border-t border-slate-200/80 bg-white sm:rounded-b-3xl flex items-center justify-between gap-3 shrink-0">
          <span className="text-xs text-slate-500">
            {savedNotice ? (
              <span className="text-green-700 font-semibold">Saved</span>
            ) : (
              'Updates today’s briefing'
            )}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClose}
              className="min-h-[42px] px-4 rounded-full text-sm font-medium text-slate-600 hover:bg-slate-100 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[42px] px-5 rounded-full bg-gradient-to-b from-blue-600 to-blue-700 hover:from-blue-600 hover:to-blue-800 active:scale-[0.98] text-white font-semibold text-sm shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_6px_16px_-4px_rgba(29,78,216,0.4)] transition whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1"
            >
              Save
            </button>
          </div>
        </div>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
