import {
  Briefing,
  Chapter,
  TranscriptSegment,
  VOICE_CATALOG,
  VoicePersona,
} from '../types/briefing';

export interface AudioNotice {
  type: 'info' | 'warning' | 'error';
  message: string;
}

export interface AudioPlaybackState {
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  playbackRate: number;
  volume: number;
  studioChimes: boolean;
  currentChapter: Chapter | null;
  currentSegment: TranscriptSegment | null;
  previewingVoiceId: string | null;
  notice: AudioNotice | null;
}

type StateListener = (state: AudioPlaybackState) => void;
type CompletedListener = (briefingId: string) => void;

class AudioService {
  private activeBriefing: Briefing | null = null;
  private isPlaying = false;
  private currentTime = 0;
  private duration = 0;
  private playbackRate = 1.0;
  private volume = 1.0;
  private studioChimes = true;

  private listeners: Set<StateListener> = new Set();
  private completedListeners: Set<CompletedListener> = new Set();
  private intervalTimer: number | null = null;
  private segmentTransitionTimer: number | null = null;
  private segmentWatchdogTimer: number | null = null;

  private previewingVoiceId: string | null = null;
  private previewTimer: number | null = null;
  private notice: AudioNotice | null = null;
  private activeUtterance: SpeechSynthesisUtterance | null = null;

  private speechSessionId = 0;
  private currentSegmentIndex = -1;
  private audioCtx: AudioContext | null = null;
  private lastIntroChimeBriefingId: string | null = null;

  constructor() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.onvoiceschanged = () => {
        // Browser voice catalog loaded
      };
    }
  }

  public subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public onBriefingCompleted(listener: CompletedListener): () => void {
    this.completedListeners.add(listener);
    return () => {
      this.completedListeners.delete(listener);
    };
  }

  private notify(): void {
    const state = this.getState();
    this.listeners.forEach((listener) => listener(state));
  }

  public clearNotice(): void {
    this.notice = null;
    this.notify();
  }

  public setStudioChimes(enabled: boolean): void {
    this.studioChimes = enabled;
    this.notify();
  }

  public getState(): AudioPlaybackState {
    const currentChapter = this.activeBriefing
      ? this.activeBriefing.chapters.find(
          (c) => this.currentTime >= c.startTime && this.currentTime < c.endTime
        ) ||
        this.activeBriefing.chapters[this.activeBriefing.chapters.length - 1] ||
        null
      : null;

    const currentSegment = this.activeBriefing
      ? this.findSegmentAtTime(this.currentTime)
      : null;

    return {
      isPlaying: this.isPlaying,
      currentTime: Math.min(this.currentTime, this.duration),
      duration: this.duration,
      playbackRate: this.playbackRate,
      volume: this.volume,
      studioChimes: this.studioChimes,
      currentChapter,
      currentSegment,
      previewingVoiceId: this.previewingVoiceId,
      notice: this.notice,
    };
  }

  private findSegmentIndexAtTime(seconds: number): number {
    if (!this.activeBriefing || this.activeBriefing.transcript.length === 0) return -1;
    const idx = this.activeBriefing.transcript.findIndex(
      (t) => seconds >= t.startTime && seconds < t.endTime
    );
    if (idx >= 0) return idx;
    if (seconds >= this.duration) return this.activeBriefing.transcript.length - 1;
    return 0;
  }

  private findSegmentAtTime(seconds: number): TranscriptSegment | null {
    if (!this.activeBriefing || this.activeBriefing.transcript.length === 0) return null;
    const idx = this.findSegmentIndexAtTime(seconds);
    return idx >= 0 ? this.activeBriefing.transcript[idx] : null;
  }

  private ensureAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      if (!this.audioCtx) {
        this.audioCtx = new AudioCtx();
      }
      if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume();
      }
      return this.audioCtx;
    } catch {
      return null;
    }
  }

  /**
   * Synthesizes warm, gentle studio chimes via Web Audio API so chapter changes
   * and show intros feel like a polished radio podcast without external files.
   */
  private playStudioCue(kind: 'intro' | 'transition'): void {
    if (!this.studioChimes || this.volume <= 0.02) return;
    const ctx = this.ensureAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(Math.min(0.14, this.volume * 0.14), now);
    masterGain.connect(ctx.destination);

    const notes = kind === 'intro' ? [523.25, 659.25, 783.99] : [392.0, 523.25];
    const spacing = kind === 'intro' ? 0.11 : 0.1;

    notes.forEach((freq, i) => {
      const start = now + i * spacing;
      const osc = ctx.createOscillator();
      const noteGain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      noteGain.gain.setValueAtTime(0.0001, start);
      noteGain.gain.exponentialRampToValueAtTime(0.85, start + 0.025);
      noteGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.42);

      osc.connect(noteGain);
      noteGain.connect(masterGain);

      osc.start(start);
      osc.stop(start + 0.45);
    });
  }

  public stopVoicePreview(): void {
    if (this.previewTimer !== null) {
      window.clearTimeout(this.previewTimer);
      this.previewTimer = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    this.previewingVoiceId = null;
    this.notify();
  }

  public playVoicePreview(persona: VoicePersona): void {
    if (this.previewingVoiceId === persona.voiceId) {
      this.stopVoicePreview();
      return;
    }

    this.pause();
    this.stopVoicePreview();

    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      this.notice = {
        type: 'warning',
        message: 'Voice previews are not supported in this browser.',
      };
      this.notify();
      return;
    }

    this.previewingVoiceId = persona.voiceId;
    this.notice = null;
    this.notify();

    const sampleText =
      persona.language === 'ur'
        ? `Assalam-o-Alaikum! I am ${persona.displayName}, bringing you today's interactive BriefAI podcast.`
        : `Good morning! I'm ${persona.displayName}, ready to bring you today's stories in a warm podcast style.`;

    try {
      const utterance = new SpeechSynthesisUtterance(sampleText);
      utterance.lang = persona.locale;
      utterance.pitch = persona.gender === 'Female' ? 1.07 : 0.94;
      utterance.rate = 1.02;

      const selectedVoice = this.pickBestBrowserVoice(
        persona.language,
        persona.gender,
        persona.displayName
      );
      if (selectedVoice) {
        utterance.voice = selectedVoice;
      }

      utterance.onend = () => {
        if (this.previewingVoiceId === persona.voiceId) {
          this.previewingVoiceId = null;
          this.notify();
        }
      };

      utterance.onerror = (event) => {
        if (this.previewingVoiceId === persona.voiceId) {
          this.previewingVoiceId = null;
          if (event.error === 'not-allowed') {
            this.notice = {
              type: 'warning',
              message: 'Browser blocked audio preview. Tap Listen again to hear the voice.',
            };
          } else if (event.error !== 'canceled' && event.error !== 'interrupted') {
            this.notice = {
              type: 'warning',
              message: 'Voice preview could not play on this device.',
            };
          }
          this.notify();
        }
      };

      this.activeUtterance = utterance;
      window.speechSynthesis.speak(utterance);

      this.previewTimer = window.setTimeout(() => {
        if (this.previewingVoiceId === persona.voiceId) {
          this.previewingVoiceId = null;
          this.notify();
        }
      }, 5000);
    } catch {
      this.previewingVoiceId = null;
      this.notice = {
        type: 'warning',
        message: 'Voice preview is unavailable on this browser.',
      };
      this.notify();
    }
  }

  public loadBriefing(briefing: Briefing): void {
    if (this.activeBriefing?.id === briefing.id) {
      return;
    }
    this.stop();
    this.activeBriefing = briefing;
    this.duration = briefing.durationSeconds;
    this.currentTime = 0;
    this.currentSegmentIndex = 0;
    this.lastIntroChimeBriefingId = null;
    this.notice = null;
    this.notify();
  }

  public async play(): Promise<void> {
    if (!this.activeBriefing) {
      return;
    }

    this.stopVoicePreview();
    if (this.currentTime >= this.duration) {
      this.currentTime = 0;
      this.lastIntroChimeBriefingId = null;
    }

    this.notice = null;
    this.isPlaying = true;
    const isFreshStart =
      this.currentTime < 1 && this.lastIntroChimeBriefingId !== this.activeBriefing.id;

    if (isFreshStart) {
      this.lastIntroChimeBriefingId = this.activeBriefing.id;
      this.playStudioCue('intro');
    }

    this.startProgressTicker();
    const startIdx = this.findSegmentIndexAtTime(this.currentTime);
    this.speakSegmentAtIndex(Math.max(0, startIdx), isFreshStart ? 380 : 0);
    this.notify();
  }

  public pause(): void {
    this.isPlaying = false;
    this.speechSessionId += 1;
    this.clearTimers();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    this.notify();
  }

  public stop(): void {
    this.isPlaying = false;
    this.currentTime = 0;
    this.currentSegmentIndex = 0;
    this.speechSessionId += 1;
    this.clearTimers();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    this.notify();
  }

  public seek(seconds: number): void {
    const target = Math.max(0, Math.min(seconds, this.duration));
    this.currentTime = target;
    const nextIdx = this.findSegmentIndexAtTime(target);
    this.currentSegmentIndex = nextIdx;

    if (this.isPlaying) {
      this.speechSessionId += 1;
      this.clearSegmentTimersOnly();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      this.speakSegmentAtIndex(Math.max(0, nextIdx), 60);
    }
    this.notify();
  }

  public seekRelative(deltaSeconds: number): void {
    this.seek(this.currentTime + deltaSeconds);
  }

  public replayCurrentSegment(): void {
    if (!this.activeBriefing) return;
    const seg = this.findSegmentAtTime(this.currentTime);
    if (!seg) return;
    this.seek(seg.startTime);
    if (!this.isPlaying) {
      void this.play();
    }
  }

  public nextSegment(): void {
    if (!this.activeBriefing || this.activeBriefing.transcript.length === 0) return;
    const currentIdx = this.findSegmentIndexAtTime(this.currentTime);
    const nextIdx = Math.min(currentIdx + 1, this.activeBriefing.transcript.length - 1);
    const nextSeg = this.activeBriefing.transcript[nextIdx];
    if (nextSeg) {
      this.seek(nextSeg.startTime);
      if (!this.isPlaying) {
        void this.play();
      }
    }
  }

  public nextChapter(): void {
    if (!this.activeBriefing) return;
    const current = this.getState().currentChapter;
    if (!current) return;
    const idx = this.activeBriefing.chapters.findIndex((c) => c.id === current.id);
    if (idx >= 0 && idx < this.activeBriefing.chapters.length - 1) {
      this.playStudioCue('transition');
      this.seek(this.activeBriefing.chapters[idx + 1].startTime);
    }
  }

  public prevChapter(): void {
    if (!this.activeBriefing) return;
    const current = this.getState().currentChapter;
    if (!current) return;
    const idx = this.activeBriefing.chapters.findIndex((c) => c.id === current.id);
    if (this.currentTime - current.startTime > 3 || idx === 0) {
      this.seek(current.startTime);
    } else if (idx > 0) {
      this.playStudioCue('transition');
      this.seek(this.activeBriefing.chapters[idx - 1].startTime);
    }
  }

  public setPlaybackRate(rate: number): void {
    this.playbackRate = Math.max(0.5, Math.min(2.5, rate));
    if (this.isPlaying) {
      const idx = this.findSegmentIndexAtTime(this.currentTime);
      this.speechSessionId += 1;
      this.clearSegmentTimersOnly();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      this.speakSegmentAtIndex(Math.max(0, idx), 60);
    }
    this.notify();
  }

  public setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.isPlaying) {
      if (this.volume <= 0.01 && typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      } else if (this.volume > 0.01) {
        const idx = this.findSegmentIndexAtTime(this.currentTime);
        this.speechSessionId += 1;
        this.clearSegmentTimersOnly();
        this.speakSegmentAtIndex(Math.max(0, idx), 60);
      }
    }
    this.notify();
  }

  private clearSegmentTimersOnly(): void {
    if (this.segmentTransitionTimer !== null) {
      window.clearTimeout(this.segmentTransitionTimer);
      this.segmentTransitionTimer = null;
    }
    if (this.segmentWatchdogTimer !== null) {
      window.clearTimeout(this.segmentWatchdogTimer);
      this.segmentWatchdogTimer = null;
    }
  }

  private clearTimers(): void {
    if (this.intervalTimer !== null) {
      window.clearInterval(this.intervalTimer);
      this.intervalTimer = null;
    }
    this.clearSegmentTimersOnly();
  }

  /**
   * Smoothly animates playback clock inside the currently spoken segment so UI progress
   * glides fluidly without drifting ahead of real speech turns.
   */
  private startProgressTicker(): void {
    if (this.intervalTimer !== null) {
      window.clearInterval(this.intervalTimer);
    }

    const intervalMs = 200;
    this.intervalTimer = window.setInterval(() => {
      if (!this.isPlaying || !this.activeBriefing) return;

      const seg = this.activeBriefing.transcript[this.currentSegmentIndex];
      const hasSpeechApi =
        typeof window !== 'undefined' &&
        'speechSynthesis' in window &&
        this.volume > 0.01;

      const increment = (intervalMs / 1000) * this.playbackRate;

      if (seg && hasSpeechApi) {
        // Hold just before segment end until real utterance finishes
        const softCap = Math.max(seg.startTime, seg.endTime - 0.15);
        if (this.currentTime < softCap) {
          this.currentTime = Math.min(softCap, this.currentTime + increment);
        }
      } else {
        this.currentTime += increment;
        if (this.currentTime >= this.duration) {
          this.completePlayback();
          return;
        }
      }

      this.notify();
    }, intervalMs);
  }

  private completePlayback(): void {
    this.currentTime = this.duration;
    const completedId = this.activeBriefing?.id;
    this.pause();
    if (completedId) {
      this.completedListeners.forEach((cb) => cb(completedId));
    }
  }

  private pickBestBrowserVoice(
    targetLang: 'en' | 'ur',
    gender?: 'Male' | 'Female',
    preferredName?: string,
    avoidVoiceURI?: string
  ): SpeechSynthesisVoice | undefined {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return undefined;
    }
    const voices = window.speechSynthesis.getVoices();
    if (voices.length === 0) return undefined;

    const langVoices = voices.filter((v) =>
      v.lang.toLowerCase().startsWith(targetLang)
    );
    const pool = langVoices.length > 0 ? langVoices : voices;

    const scoreVoice = (v: SpeechSynthesisVoice): number => {
      let score = 0;
      const name = v.name.toLowerCase();

      if (v.lang.toLowerCase().startsWith(targetLang)) score += 60;
      if (name.includes('natural') || name.includes('online') || name.includes('multilingual')) {
        score += 40;
      }
      if (name.includes('google') || name.includes('enhanced') || name.includes('premium')) {
        score += 25;
      }
      if (preferredName && name.includes(preferredName.toLowerCase())) {
        score += 35;
      }
      if (gender === 'Female' && /ava|emma|samantha|zira|aria|uzma|gul|karen|serena|moira|jenny|sonia|natasha/i.test(v.name)) {
        score += 30;
      }
      if (gender === 'Male' && /andrew|brian|daniel|david|guy|asad|salman|ryan|christopher|arthur|rishi/i.test(v.name)) {
        score += 30;
      }
      if (avoidVoiceURI && v.voiceURI === avoidVoiceURI && pool.length > 1) {
        score -= 45;
      }
      return score;
    };

    return [...pool].sort((a, b) => scoreVoice(b) - scoreVoice(a))[0];
  }

  /**
   * Formats raw script text with gentle prosodic phrasing pauses so browser neural/system
   * voices speak with radio-host rhythm instead of rushing past punctuation.
   */
  private formatTextForPodcastSpeech(raw: string): string {
    return raw
      .replace(/\s+—\s+/g, ', ... ')
      .replace(/:\s+/g, ': ... ')
      .trim();
  }

  private speakSegmentAtIndex(index: number, initialDelayMs = 0): void {
    if (!this.activeBriefing || !this.isPlaying) return;
    const segments = this.activeBriefing.transcript;

    if (index < 0 || index >= segments.length) {
      this.completePlayback();
      return;
    }

    const session = ++this.speechSessionId;
    this.clearSegmentTimersOnly();
    this.currentSegmentIndex = index;

    const seg = segments[index];
    if (this.currentTime < seg.startTime || this.currentTime >= seg.endTime) {
      this.currentTime = seg.startTime;
    }
    this.notify();

    if (initialDelayMs > 0) {
      this.segmentTransitionTimer = window.setTimeout(() => {
        if (this.isPlaying && this.speechSessionId === session) {
          this.executeSegmentUtterance(index, session);
        }
      }, initialDelayMs);
    } else {
      this.executeSegmentUtterance(index, session);
    }
  }

  private executeSegmentUtterance(index: number, session: number): void {
    if (!this.activeBriefing || !this.isPlaying || this.speechSessionId !== session) return;

    const segments = this.activeBriefing.transcript;
    const seg = segments[index];
    if (!seg) {
      this.completePlayback();
      return;
    }

    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      this.notice = {
        type: 'info',
        message:
          'Voice narration is unavailable in this browser. Follow along with the live transcript.',
      };
      this.notify();
      return;
    }

    if (this.volume <= 0.01) {
      return;
    }

    const advanceToNextTurn = () => {
      if (!this.isPlaying || this.speechSessionId !== session) return;
      this.clearSegmentTimersOnly();
      this.currentTime = seg.endTime;

      const nextIdx = index + 1;
      if (nextIdx >= segments.length) {
        this.completePlayback();
        return;
      }

      const nextSeg = segments[nextIdx];
      const crossesChapter = nextSeg.chapterId !== seg.chapterId;
      if (crossesChapter) {
        this.playStudioCue('transition');
      }

      const breathPauseMs = crossesChapter ? 480 : 240;
      this.speakSegmentAtIndex(nextIdx, breathPauseMs);
    };

    try {
      window.speechSynthesis.cancel();

      const spokenText = this.formatTextForPodcastSpeech(seg.text);
      const utterance = new SpeechSynthesisUtterance(spokenText);

      const targetLang = this.activeBriefing.language || 'en';
      const segmentVoiceId = seg.voiceId || this.activeBriefing.voice;
      const persona =
        VOICE_CATALOG.find((v) => v.voiceId === segmentVoiceId) ??
        VOICE_CATALOG.find((v) => v.displayName === seg.speaker);

      const isCoHost = seg.role === 'cohost';
      utterance.lang = persona?.locale || (targetLang === 'ur' ? 'ur-PK' : 'en-US');
      utterance.volume = this.volume;

      // Natural vocal differentiation between Lead Anchor and Co-Host
      const baseGenderPitch = persona?.gender === 'Female' ? 1.06 : 0.94;
      utterance.pitch = isCoHost ? Math.min(1.16, baseGenderPitch + 0.05) : baseGenderPitch;

      const chapter = this.activeBriefing.chapters.find((c) => c.id === seg.chapterId);
      const expressRateBoost =
        chapter?.category === 'intro'
          ? 1.04
          : chapter?.category === 'outro'
            ? 0.96
            : isCoHost
              ? 1.03
              : 1.0;
      utterance.rate = Math.max(0.55, Math.min(2.4, this.playbackRate * expressRateBoost));

      // Keep Host and Co-Host mapped to distinct browser voices whenever available
      const hostPersona = VOICE_CATALOG.find(
        (v) => v.voiceId === this.activeBriefing?.voice
      );
      const primaryBrowserVoice = this.pickBestBrowserVoice(
        targetLang,
        hostPersona?.gender,
        hostPersona?.displayName
      );
      const chosenVoice = isCoHost
        ? this.pickBestBrowserVoice(
            targetLang,
            persona?.gender,
            persona?.displayName,
            primaryBrowserVoice?.voiceURI
          )
        : this.pickBestBrowserVoice(
            targetLang,
            persona?.gender,
            persona?.displayName
          );

      if (chosenVoice) {
        utterance.voice = chosenVoice;
      }

      const voices = window.speechSynthesis.getVoices();
      if (
        voices.length > 0 &&
        targetLang === 'ur' &&
        !voices.some((v) => v.lang.toLowerCase().startsWith('ur'))
      ) {
        this.notice = {
          type: 'info',
          message:
            'Urdu system voice is not installed on this device; playing with fallback voice. Read along in Urdu below.',
        };
      }

      utterance.onend = () => {
        if (this.speechSessionId !== session) return;
        advanceToNextTurn();
      };

      utterance.onerror = (event) => {
        if (this.speechSessionId !== session) return;
        if (event.error === 'not-allowed') {
          this.isPlaying = false;
          this.clearTimers();
          this.notice = {
            type: 'warning',
            message: 'Autoplay was blocked by your browser. Tap Play to start.',
          };
          this.notify();
        } else if (event.error !== 'canceled' && event.error !== 'interrupted') {
          this.notice = {
            type: 'warning',
            message:
              'Browser speech encountered an issue. You can continue following the live transcript.',
          };
          advanceToNextTurn();
        }
      };

      this.activeUtterance = utterance;
      window.speechSynthesis.speak(utterance);

      // Watchdog prevents Chrome/Safari silent-stall from freezing playback
      const estimatedMs =
        Math.max(6000, ((seg.endTime - seg.startTime) / Math.max(0.5, this.playbackRate)) * 1000) +
        9000;
      this.segmentWatchdogTimer = window.setTimeout(() => {
        if (this.isPlaying && this.speechSessionId === session) {
          advanceToNextTurn();
        }
      }, estimatedMs);
    } catch {
      this.notice = {
        type: 'warning',
        message: 'Could not start speech playback. Follow along using Read along.',
      };
      this.notify();
    }
  }
}

export const audioService = new AudioService();
