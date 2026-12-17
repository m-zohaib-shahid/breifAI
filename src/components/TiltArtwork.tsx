import React, { useRef } from 'react';
import {
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'motion/react';
import { EditionArtwork, EditionArtworkVariant } from './EditionArtwork';

interface TiltArtworkProps {
  variant: EditionArtworkVariant;
  alt: string;
  isPlaying: boolean;
  sizeClassName: string;
  radiusClassName?: string;
  restingScale?: number;
  playingScale?: number;
  children?: React.ReactNode;
}

const TILT_SPRING = { stiffness: 280, damping: 24, mass: 0.6 };

/**
 * Physical matte-laminated cover card with ambient color-matched aura,
 * spring-damped micro 3D pointer tilt, and soft specular morning glint.
 * Uses MotionValues directly so pointer motion triggers zero React re-renders.
 */
export const TiltArtwork: React.FC<TiltArtworkProps> = ({
  variant,
  alt,
  isPlaying,
  sizeClassName,
  radiusClassName = 'rounded-2xl lg:rounded-3xl',
  restingScale = 1,
  playingScale = 1.02,
  children,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const containerRef = useRef<HTMLDivElement | null>(null);

  const normX = useMotionValue(0);
  const normY = useMotionValue(0);
  const glintOpacity = useMotionValue(0);

  const rotateX = useSpring(useTransform(normY, [-0.5, 0.5], [4.5, -4.5]), TILT_SPRING);
  const rotateY = useSpring(useTransform(normX, [-0.5, 0.5], [-4.5, 4.5]), TILT_SPRING);
  const sheenX = useSpring(useTransform(normX, [-0.5, 0.5], [18, 82]), TILT_SPRING);
  const sheenY = useSpring(useTransform(normY, [-0.5, 0.5], [18, 82]), TILT_SPRING);
  const smoothGlint = useSpring(glintOpacity, { stiffness: 220, damping: 28 });

  const sheenBackground = useMotionTemplate`radial-gradient(circle at ${sheenX}% ${sheenY}%, rgba(255,255,255,0.28) 0%, rgba(255,255,255,0.06) 38%, rgba(255,255,255,0) 68%)`;

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (prefersReducedMotion || event.pointerType !== 'mouse') return;
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;
    normX.set((event.clientX - rect.left) / rect.width - 0.5);
    normY.set((event.clientY - rect.top) / rect.height - 0.5);
    glintOpacity.set(1);
  };

  const handlePointerLeave = () => {
    normX.set(0);
    normY.set(0);
    glintOpacity.set(0);
  };

  return (
    <div
      ref={containerRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`relative [perspective:900px] ${sizeClassName}`}
    >
      {/* Ambient color-matched breathing aura */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 ${radiusClassName} overflow-hidden blur-2xl md:blur-3xl saturate-150 transition-opacity duration-700 ${
          isPlaying ? 'animate-aura-breathe' : 'translate-y-3 scale-90 opacity-25'
        }`}
      >
        <EditionArtwork variant={variant} alt="" decorative className="w-full h-full" />
      </div>

      {/* Physical tilting artwork surface */}
      <motion.div
        animate={{
          scale: prefersReducedMotion ? 1 : isPlaying ? playingScale : restingScale,
        }}
        transition={{ type: 'spring', stiffness: 260, damping: 24 }}
        style={prefersReducedMotion ? undefined : { rotateX, rotateY }}
        className={`relative w-full h-full ${radiusClassName} overflow-hidden bg-slate-100 ring-1 ring-inset ring-slate-900/10 transition-shadow duration-500 will-change-transform ${
          isPlaying
            ? 'shadow-[0_26px_54px_-16px_rgba(15,23,42,0.28)]'
            : 'shadow-[0_14px_34px_-12px_rgba(15,23,42,0.14)]'
        }`}
      >
        <EditionArtwork variant={variant} alt={alt} className="w-full h-full" />

        {/* Cursor-tracking specular morning glint */}
        {!prefersReducedMotion && (
          <motion.div
            aria-hidden="true"
            style={{ background: sheenBackground, opacity: smoothGlint }}
            className="pointer-events-none absolute inset-0"
          />
        )}

        {/* Crisp inner rim highlight */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 ${radiusClassName} ring-1 ring-inset ring-white/30`}
        />

        {children}
      </motion.div>
    </div>
  );
};
