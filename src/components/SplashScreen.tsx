import React, { useEffect } from 'react';
import { motion, useReducedMotion } from 'motion/react';

interface SplashScreenProps {
  onComplete: () => void;
}

const WORDMARK_LETTERS = ['B', 'r', 'i', 'e', 'f', 'A', 'I'];
const WAVE_BARS = [
  { id: 'w1', heightClass: 'h-3.5', delay: 0.25, duration: 0.9 },
  { id: 'w2', heightClass: 'h-6', delay: 0.35, duration: 0.75 },
  { id: 'w3', heightClass: 'h-8', delay: 0.45, duration: 0.85 },
  { id: 'w4', heightClass: 'h-5', delay: 0.52, duration: 0.8 },
  { id: 'w5', heightClass: 'h-3', delay: 0.6, duration: 0.95 },
];

export const SplashScreen: React.FC<SplashScreenProps> = ({ onComplete }) => {
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    const durationMs = prefersReducedMotion ? 1100 : 2650;
    const timer = window.setTimeout(() => {
      onComplete();
    }, durationMs);

    return () => {
      window.clearTimeout(timer);
    };
  }, [onComplete, prefersReducedMotion]);

  if (prefersReducedMotion) {
    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.25 }}
        className="min-h-screen bg-white md:bg-[#F8FAFC] text-slate-900 flex flex-col items-center justify-center relative overflow-hidden px-6"
      >
        <div
          className="absolute w-96 h-96 bg-blue-100/80 rounded-full blur-3xl pointer-events-none"
          aria-hidden="true"
        />
        <div className="relative z-10 flex flex-col items-center text-center">
          <div className="w-20 h-20 rounded-2xl bg-white border border-slate-200 flex items-center justify-center shadow-sm mb-6">
            <svg viewBox="0 0 64 64" className="w-12 h-12" fill="none" aria-hidden="true">
              <path
                d="M12 43h40"
                stroke="#0F172A"
                strokeOpacity="0.25"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
              <path
                d="M20 43a12 12 0 0 1 24 0"
                stroke="#1D4ED8"
                strokeOpacity="0.4"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
              <rect x="22" y="25" width="3.5" height="12" rx="1.75" fill="#1D4ED8" />
              <rect x="30.25" y="17" width="3.5" height="20" rx="1.75" fill="#0F172A" />
              <rect x="38.5" y="23" width="3.5" height="14" rx="1.75" fill="#1D4ED8" />
            </svg>
          </div>
          <h1 className="font-display text-4xl sm:text-5xl font-semibold tracking-tight text-slate-900">
            Brief<span className="text-blue-700">AI</span>
          </h1>
          <p className="mt-3 text-sm sm:text-base text-slate-600">
            Your morning, in 60 seconds.
          </p>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
      className="min-h-screen bg-white md:bg-[#F8FAFC] text-slate-900 flex flex-col items-center justify-center relative overflow-hidden px-6"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.88 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
        className="absolute w-[30rem] h-[30rem] bg-gradient-to-tr from-blue-100/90 via-slate-200/50 to-transparent rounded-full blur-3xl pointer-events-none"
        aria-hidden="true"
      />

      <div className="relative z-10 flex flex-col items-center text-center">
        {/* Step A: Sunrise + Audio Waveform Logo Mark */}
        <motion.div
          initial={{ opacity: 0, scale: 0.86 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
          className="w-24 h-24 rounded-3xl bg-white border border-slate-200/90 flex flex-col items-center justify-center shadow-[0_8px_30px_rgba(15,23,42,0.06)] mb-7 relative"
        >
          <svg viewBox="0 0 80 80" className="w-16 h-16" fill="none" aria-hidden="true">
            <motion.path
              d="M14 58 H66"
              stroke="#0F172A"
              strokeOpacity="0.22"
              strokeWidth="2.5"
              strokeLinecap="round"
              initial={{ pathLength: 0, opacity: 0 }}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={{ duration: 0.55, ease: 'easeOut' }}
            />
            <motion.path
              d="M22 58 A18 18 0 0 1 58 58"
              stroke="#1D4ED8"
              strokeWidth="2.2"
              strokeLinecap="round"
              initial={{ pathLength: 0, opacity: 0 }}
              animate={{ pathLength: 1, opacity: 0.35 }}
              transition={{ duration: 0.65, delay: 0.14, ease: 'easeOut' }}
            />
          </svg>

          <div
            className="absolute inset-x-0 top-5 flex items-end justify-center gap-1.5 h-9"
            aria-hidden="true"
          >
            {WAVE_BARS.map((bar, index) => (
              <motion.span
                key={bar.id}
                className={`w-1.5 rounded-full origin-bottom ${bar.heightClass} ${
                  index === 2 ? 'bg-slate-900' : 'bg-blue-700'
                }`}
                initial={{ scaleY: 0.2, opacity: 0 }}
                animate={{
                  scaleY: [0.45, 1, 0.55, 0.9, 0.45],
                  opacity: 1,
                }}
                transition={{
                  opacity: { duration: 0.32, delay: bar.delay },
                  scaleY: {
                    duration: bar.duration,
                    delay: bar.delay,
                    repeat: Infinity,
                    ease: 'easeInOut',
                  },
                }}
              />
            ))}
          </div>
        </motion.div>

        {/* Step B: Staggered Editorial Wordmark */}
        <h1
          aria-label="BriefAI"
          className="font-display text-4xl sm:text-5xl font-semibold tracking-tight flex items-center justify-center"
        >
          {WORDMARK_LETTERS.map((char, idx) => {
            const isAiSuffix = idx >= 5;
            return (
              <motion.span
                key={`${char}-${idx}`}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.4,
                  delay: 0.5 + idx * 0.055,
                  ease: [0.16, 1, 0.3, 1],
                }}
                className={isAiSuffix ? 'text-blue-700' : 'text-slate-900'}
              >
                {char}
              </motion.span>
            );
          })}
        </h1>

        {/* Step C: Tagline */}
        <motion.p
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: 0.48,
            delay: 1.2,
            ease: [0.16, 1, 0.3, 1],
          }}
          className="mt-3 text-sm sm:text-base text-slate-600 font-medium"
        >
          Your morning, in 60 seconds.
        </motion.p>
      </div>
    </motion.div>
  );
};
