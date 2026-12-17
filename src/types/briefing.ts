export type PodcastFormat = 'podcast' | 'anchor';

export interface Chapter {
  id: string;
  title: string;
  startTime: number;
  endTime: number;
  category: 'intro' | 'weather' | 'news' | 'custom' | 'calendar' | 'markets' | 'outro';
  summary: string;
}

export interface TranscriptSegment {
  id: string;
  chapterId: string;
  startTime: number;
  endTime: number;
  text: string;
  speaker?: string;
  role?: 'host' | 'cohost';
  voiceId?: string;
}

export type SupportedLanguage = 'en' | 'ur';
export type SupportedRegion = 'global' | 'us' | 'pk';

export const REGION_OPTIONS: Array<{
  code: SupportedRegion;
  label: string;
  description: string;
}> = [
  {
    code: 'global',
    label: 'Global',
    description: 'Worldwide technology, science, and economic headlines',
  },
  {
    code: 'us',
    label: 'United States',
    description: 'Prioritize US markets, policy, and technology news',
  },
  {
    code: 'pk',
    label: 'Pakistan',
    description: 'Prioritize Pakistan domestic news and regional economy updates',
  },
];

export interface VoicePersona {
  voiceId: string;
  displayName: string;
  language: SupportedLanguage;
  locale: string;
  gender: 'Male' | 'Female';
  style: string;
}

export const VOICE_CATALOG: VoicePersona[] = [
  {
    voiceId: 'en-US-AndrewMultilingualNeural',
    displayName: 'Andrew',
    language: 'en',
    locale: 'en-US',
    gender: 'Male',
    style: 'Warm & Expressive Radio Host',
  },
  {
    voiceId: 'en-US-AvaMultilingualNeural',
    displayName: 'Ava',
    language: 'en',
    locale: 'en-US',
    gender: 'Female',
    style: 'Bright, Conversational Anchor',
  },
  {
    voiceId: 'en-US-BrianMultilingualNeural',
    displayName: 'Brian',
    language: 'en',
    locale: 'en-US',
    gender: 'Male',
    style: 'Deep, Authoritative Narrator',
  },
  {
    voiceId: 'en-US-EmmaMultilingualNeural',
    displayName: 'Emma',
    language: 'en',
    locale: 'en-US',
    gender: 'Female',
    style: 'Natural Morning Co-Host',
  },
  {
    voiceId: 'ur-PK-AsadNeural',
    displayName: 'Asad',
    language: 'ur',
    locale: 'ur-PK',
    gender: 'Male',
    style: 'Expressive Studio Anchor',
  },
  {
    voiceId: 'ur-PK-UzmaNeural',
    displayName: 'Uzma',
    language: 'ur',
    locale: 'ur-PK',
    gender: 'Female',
    style: 'Warm & Natural Storyteller',
  },
  {
    voiceId: 'ur-IN-SalmanNeural',
    displayName: 'Salman',
    language: 'ur',
    locale: 'ur-IN',
    gender: 'Male',
    style: 'Calm Broadcast Anchor',
  },
  {
    voiceId: 'ur-IN-GulNeural',
    displayName: 'Gul',
    language: 'ur',
    locale: 'ur-IN',
    gender: 'Female',
    style: 'Gentle Morning Host',
  },
];

export const DEFAULT_VOICE_BY_LANGUAGE: Record<SupportedLanguage, string> = {
  en: 'en-US-AndrewMultilingualNeural',
  ur: 'ur-PK-AsadNeural',
};

export function getCoHostPersona(primaryVoiceId: string): VoicePersona {
  const primary =
    VOICE_CATALOG.find((v) => v.voiceId === primaryVoiceId) ?? VOICE_CATALOG[0];
  const sameLangOppositeGender = VOICE_CATALOG.find(
    (v) =>
      v.language === primary.language &&
      v.gender !== primary.gender &&
      v.voiceId !== primary.voiceId
  );
  if (sameLangOppositeGender) return sameLangOppositeGender;
  const fallbackSameLang = VOICE_CATALOG.find(
    (v) => v.language === primary.language && v.voiceId !== primary.voiceId
  );
  return fallbackSameLang ?? VOICE_CATALOG[1];
}

export interface WeatherSnapshot {
  temp: number;
  condition: string;
  precipitationChance: number;
  high: number;
  low: number;
  location: string;
}

export interface Briefing {
  id: string;
  date: string;
  title: string;
  subtitle: string;
  durationSeconds: number;
  language: SupportedLanguage;
  voice: string;
  coHostName?: string;
  coHostVoice?: string;
  podcastFormat?: PodcastFormat;
  countryCode: SupportedRegion;
  customTopics?: string[];
  chapters: Chapter[];
  transcript: TranscriptSegment[];
  keyTakeaways: string[];
  weatherSnapshot: WeatherSnapshot;
  scheduleCount: number;
  unreadNewsCount: number;
  isListened: boolean;
  generatedAt: string;
}

export interface WhatsAppPreferences {
  enabled: boolean;
  countryDialCode: string;
  phoneNumber: string;
  deliveryTime: string;
  format: 'digest' | 'full';
}

export interface UserPreferences {
  name: string;
  city: string;
  language: SupportedLanguage;
  voice: string;
  podcastFormat: PodcastFormat;
  studioChimes: boolean;
  countryCode: SupportedRegion;
  wakeTime: string;
  targetDurationMinutes: number;
  playbackSpeed: number;
  customTopics: string[];
  topics: {
    weather: boolean;
    worldNews: boolean;
    techNews: boolean;
    calendar: boolean;
    markets: boolean;
    dailyInspiration: boolean;
  };
  whatsapp?: WhatsAppPreferences;
}

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  name: 'Alex',
  city: 'San Francisco, CA',
  language: 'en',
  voice: DEFAULT_VOICE_BY_LANGUAGE.en,
  podcastFormat: 'podcast',
  studioChimes: true,
  countryCode: 'global',
  wakeTime: '06:45',
  targetDurationMinutes: 5,
  playbackSpeed: 1.0,
  customTopics: ['AI & Technology', 'Global Markets'],
  topics: {
    weather: true,
    worldNews: true,
    techNews: true,
    calendar: true,
    markets: true,
    dailyInspiration: true,
  },
  whatsapp: {
    enabled: false,
    countryDialCode: '+1',
    phoneNumber: '',
    deliveryTime: '06:45',
    format: 'digest',
  },
};
