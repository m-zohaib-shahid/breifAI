import React, { useEffect, useState } from 'react';
import { Headphones } from 'lucide-react';
import morningCover from '../assets/images/podcast_cover_morning_1797425891527.jpg';
import archiveCover from '../assets/images/podcast_cover_archive_1797425892429.jpg';

export type EditionArtworkVariant = 'morning' | 'archive';

interface EditionArtworkProps {
  variant?: EditionArtworkVariant;
  alt: string;
  className?: string;
  decorative?: boolean;
}

const ARTWORK_MAP: Record<EditionArtworkVariant, string> = {
  morning: morningCover,
  archive: archiveCover,
};

export function getArtworkVariantForBriefing(briefingId: string, condition?: string): EditionArtworkVariant {
  if (briefingId === 'briefing-yesterday') return 'archive';
  if (condition && /rain|drizzle|mist|overcast|cloud/i.test(condition)) return 'archive';
  return 'morning';
}

export const EditionArtwork: React.FC<EditionArtworkProps> = ({
  variant = 'morning',
  alt,
  className = 'w-full h-full',
  decorative = false,
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [variant]);

  if (failed) {
    return (
      <div
        role={decorative ? undefined : 'img'}
        aria-label={decorative ? undefined : alt}
        aria-hidden={decorative ? 'true' : undefined}
        className={`${className} bg-gradient-to-br from-slate-100 via-blue-50 to-slate-200 flex flex-col items-center justify-center text-slate-500 p-4`}
      >
        {!decorative && <Headphones className="w-8 h-8 text-blue-700/70" aria-hidden="true" />}
      </div>
    );
  }

  return (
    <img
      src={ARTWORK_MAP[variant]}
      alt={decorative ? '' : alt}
      aria-hidden={decorative ? 'true' : undefined}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${className} object-cover block select-none`}
    />
  );
};
