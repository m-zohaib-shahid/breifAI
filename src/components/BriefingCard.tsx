import React from 'react';
import { Play, Pause, Check } from 'lucide-react';
import { Briefing } from '../types/briefing';
import { AudioPlaybackState, audioService } from '../services/audioService';
import { EditionArtwork, getArtworkVariantForBriefing } from './EditionArtwork';
import { triggerHaptic } from '../utils/haptics';

interface BriefingCardProps {
  briefing: Briefing;
  playbackState: AudioPlaybackState;
  isActive: boolean;
  onSelect: () => void;
}

function formatShortDuration(seconds: number): string {
  const mins = Math.max(1, Math.round(seconds / 60));
  return `${mins} min`;
}

export const BriefingCard: React.FC<BriefingCardProps> = ({
  briefing,
  playbackState,
  isActive,
  onSelect,
}) => {
  const isPlayingThis = isActive && playbackState.isPlaying;
  const isRtl = briefing.language === 'ur';
  const artworkVariant = getArtworkVariantForBriefing(
    briefing.id,
    briefing.weatherSnapshot.condition
  );

  const handleTogglePlay = (event: React.MouseEvent) => {
    event.stopPropagation();
    triggerHaptic(6);
    if (isActive) {
      if (playbackState.isPlaying) {
        audioService.pause();
      } else {
        void audioService.play();
      }
    } else {
      onSelect();
      void audioService.play();
    }
  };

  return (
    <div
      className={`group flex items-center gap-3.5 py-3.5 md:p-4 md:rounded-2xl md:border transition-all duration-200 md:hover:-translate-y-0.5 md:active:scale-[0.99] ${
        isActive
          ? 'md:bg-blue-50/55 md:border-blue-200 md:shadow-sm md:shadow-blue-900/5'
          : 'md:bg-white md:border-slate-200/80 md:hover:border-slate-300/90 md:hover:shadow-[0_10px_28px_-12px_rgba(15,23,42,0.12)]'
      }`}
    >
      <button
        type="button"
        onClick={() => {
          triggerHaptic(6);
          onSelect();
        }}
        className="flex items-center gap-3.5 min-w-0 flex-1 text-left rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
      >
        <div className="relative w-14 h-14 rounded-xl overflow-hidden bg-slate-100 shrink-0 ring-1 ring-inset ring-slate-900/8">
          <EditionArtwork
            variant={artworkVariant}
            alt={briefing.title}
            className="w-full h-full transition-transform duration-500 ease-out group-hover:scale-[1.06]"
          />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <span>{briefing.date}</span>
            <span aria-hidden="true">·</span>
            <span>{formatShortDuration(briefing.durationSeconds)}</span>
            {isPlayingThis && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-blue-700 font-medium">Playing</span>
              </>
            )}
            {briefing.isListened && !isPlayingThis && (
              <Check
                className="w-3.5 h-3.5 text-green-600 shrink-0 ml-0.5"
                aria-label="Played"
              />
            )}
          </div>
          <h3
            dir={isRtl ? 'rtl' : 'ltr'}
            className={`text-[15px] font-semibold leading-snug mt-0.5 line-clamp-2 transition-colors ${
              isActive ? 'text-blue-700' : 'text-slate-900 group-hover:text-blue-700'
            }`}
          >
            {briefing.title}
          </h3>
        </div>
      </button>

      <button
        type="button"
        onClick={handleTogglePlay}
        className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 transition duration-200 active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 ${
          isPlayingThis
            ? 'bg-gradient-to-b from-blue-600 to-blue-700 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_4px_12px_rgba(29,78,216,0.3)]'
            : 'bg-slate-100 text-slate-900 group-hover:bg-slate-900 group-hover:text-white'
        }`}
        aria-label={isPlayingThis ? `Pause ${briefing.title}` : `Play ${briefing.title}`}
      >
        {isPlayingThis ? (
          <Pause className="w-4 h-4 fill-current" />
        ) : (
          <Play className="w-4 h-4 fill-current ml-0.5" />
        )}
      </button>
    </div>
  );
};
