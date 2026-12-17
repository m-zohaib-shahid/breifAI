import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AnimatePresence,
  motion,
  PanInfo,
  useDragControls,
  useReducedMotion,
} from 'motion/react';
import { X, MessageCircle, Send, Copy, Check, AlertCircle } from 'lucide-react';
import {
  Briefing,
  SupportedLanguage,
  SupportedRegion,
  WhatsAppPreferences,
} from '../types/briefing';
import {
  buildWhatsAppBriefingMessage,
  buildWhatsAppSendUrl,
  createDefaultWhatsAppPreferences,
  DIAL_CODE_OPTIONS,
  normalizeWhatsAppInput,
  validateWhatsAppNumber,
} from '../utils/whatsapp';
import { triggerHaptic } from '../utils/haptics';
import { lockBodyScroll } from '../utils/scrollLock';
import { useIsDesktop } from '../utils/useIsDesktop';

interface WhatsAppSheetProps {
  isOpen: boolean;
  onClose: () => void;
  briefing: Briefing | null;
  value: WhatsAppPreferences | undefined;
  region: SupportedRegion;
  language: SupportedLanguage;
  defaultWakeTime: string;
  onSave: (next: WhatsAppPreferences, options?: { silent?: boolean }) => void;
}

const INPUT_CLASS =
  'min-h-[44px] bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-600/20';

function renderPreviewLine(line: string, lineIndex: number): React.ReactNode {
  if (!line) {
    return <div key={lineIndex} className="h-2" aria-hidden="true" />;
  }
  const parts = line.split(/(\*[^*]+\*)/g);
  return (
    <div key={lineIndex}>
      {parts.map((part, idx) => {
        if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
          return (
            <strong key={idx} className="font-semibold text-slate-950">
              {part.slice(1, -1)}
            </strong>
          );
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </div>
  );
}

export const WhatsAppSheet: React.FC<WhatsAppSheetProps> = ({
  isOpen,
  onClose,
  briefing,
  value,
  region,
  language,
  defaultWakeTime,
  onSave,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const isDesktop = useIsDesktop(640);
  const dragControls = useDragControls();
  const [form, setForm] = useState<WhatsAppPreferences>(() =>
    value ?? createDefaultWhatsAppPreferences(region, language, defaultWakeTime)
  );
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const phoneInputRef = useRef<HTMLInputElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const onCloseRef = useRef(onClose);
  const initialValueRef = useRef({ value, region, language, defaultWakeTime });

  onCloseRef.current = onClose;
  initialValueRef.current = { value, region, language, defaultWakeTime };

  useEffect(() => {
    if (!isOpen) return;
    const { value: v, region: r, language: l, defaultWakeTime: w } = initialValueRef.current;
    const fallback = createDefaultWhatsAppPreferences(r, l, w);
    setForm({
      enabled: v?.enabled ?? fallback.enabled,
      countryDialCode: v?.countryDialCode || fallback.countryDialCode,
      phoneNumber: v?.phoneNumber ?? '',
      deliveryTime: v?.deliveryTime || fallback.deliveryTime,
      format: v?.format === 'full' ? 'full' : 'digest',
    });
    setError(null);
    setCopied(false);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const releaseScroll = lockBodyScroll();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      releaseScroll();
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const validation = useMemo(
    () => validateWhatsAppNumber(form.countryDialCode, form.phoneNumber),
    [form.countryDialCode, form.phoneNumber]
  );

  const selectedDialOption =
    DIAL_CODE_OPTIONS.find((opt) => opt.code === form.countryDialCode) ?? DIAL_CODE_OPTIONS[0];

  const appOrigin =
    typeof window !== 'undefined' && window.location.protocol === 'https:'
      ? window.location.origin
      : undefined;

  const messageText = useMemo(() => {
    if (!briefing) return '';
    return buildWhatsAppBriefingMessage(briefing, form.format, appOrigin);
  }, [briefing, form.format, appOrigin]);

  const previewLines = useMemo(() => messageText.split('\n').slice(0, 10), [messageText]);
  const hasMorePreviewLines = messageText.split('\n').length > 10;

  const waMeUrl =
    validation.isValid && messageText
      ? buildWhatsAppSendUrl(validation.e164Digits, messageText)
      : null;

  const buildNormalizedPreferences = (): WhatsAppPreferences => {
    const normalized = normalizeWhatsAppInput(form.phoneNumber, form.countryDialCode);
    return {
      ...form,
      countryDialCode: normalized.dialCode,
      phoneNumber: normalized.localDigits,
      deliveryTime: form.deliveryTime || defaultWakeTime || '06:45',
    };
  };

  const handlePhoneBlur = () => {
    if (!form.phoneNumber.trim()) return;
    const normalized = normalizeWhatsAppInput(form.phoneNumber, form.countryDialCode);
    if (
      normalized.dialCode !== form.countryDialCode ||
      normalized.localDigits !== form.phoneNumber
    ) {
      setForm((prev) => ({
        ...prev,
        countryDialCode: normalized.dialCode,
        phoneNumber: normalized.localDigits,
      }));
    }
  };

  const handleSave = (event?: React.FormEvent) => {
    event?.preventDefault();
    const hasTypedNumber = form.phoneNumber.trim().length > 0;

    if ((form.enabled || hasTypedNumber) && !validation.isValid) {
      setError(validation.error ?? 'Enter a valid WhatsApp number.');
      phoneInputRef.current?.focus();
      return;
    }

    triggerHaptic(8);
    const cleaned = buildNormalizedPreferences();
    onSave(cleaned);
    onClose();
  };

  const handleSendClick = () => {
    triggerHaptic(10);
    const cleaned = buildNormalizedPreferences();
    onSave(cleaned, { silent: true });
  };

  const handleInvalidSend = () => {
    triggerHaptic(6);
    if (!validation.isValid) {
      setError(validation.error ?? 'Enter your WhatsApp number first.');
      phoneInputRef.current?.focus();
      return;
    }
    if (!briefing) {
      setError('Create a briefing first to send it on WhatsApp.');
    }
  };

  const handleCopyMessage = async () => {
    if (!messageText) return;
    triggerHaptic(6);
    try {
      await navigator.clipboard.writeText(messageText);
      setCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Could not copy automatically. Select the preview text above to copy.');
    }
  };

  const isRtl = briefing?.language === 'ur';

  const handleSheetDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.y > 95 || info.velocity.y > 460) {
      triggerHaptic(6);
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="whatsapp-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-50 overflow-hidden bg-slate-900/40 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="whatsapp-sheet-title"
          onClick={onClose}
        >
          <motion.form
            key="whatsapp-panel"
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
            className="relative w-full sm:max-w-md bg-white border-t sm:border border-slate-200 rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col max-h-[90dvh] text-slate-900"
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

              <div className="px-5 sm:px-6 pt-3 sm:pt-5 pb-4 border-b border-slate-100 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2
                    id="whatsapp-sheet-title"
                    className="font-display text-xl font-semibold tracking-tight text-slate-950 flex items-center gap-2"
                  >
                    <MessageCircle className="w-5 h-5 text-emerald-700 shrink-0" aria-hidden="true" />
                    <span>WhatsApp delivery</span>
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Send your daily briefing straight to your chat
                  </p>
                </div>
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={onClose}
                  aria-label="Close WhatsApp delivery"
                  className="w-11 h-11 sm:w-10 sm:h-10 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-900 transition-colors flex items-center justify-center shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-6">
              {/* 1. Phone Number */}
              <div className="space-y-2">
                <label
                  htmlFor="whatsapp-phone"
                  className="block text-sm font-semibold text-slate-900"
                >
                  Your WhatsApp number
                </label>
                <div className="flex items-stretch gap-2">
                  <select
                    aria-label="Country code"
                    value={form.countryDialCode}
                    onChange={(e) => {
                      setError(null);
                      setForm((prev) => ({ ...prev, countryDialCode: e.target.value }));
                    }}
                    className={`${INPUT_CLASS} w-[108px] shrink-0 px-2.5 text-xs sm:text-sm font-medium tabular-nums`}
                  >
                    {DIAL_CODE_OPTIONS.map((opt) => (
                      <option key={opt.code} value={opt.code}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <input
                    ref={phoneInputRef}
                    id="whatsapp-phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel-national"
                    value={form.phoneNumber}
                    onChange={(e) => {
                      setError(null);
                      setForm((prev) => ({ ...prev, phoneNumber: e.target.value }));
                    }}
                    onBlur={handlePhoneBlur}
                    placeholder={selectedDialOption.placeholder}
                    aria-invalid={Boolean(error)}
                    className={`${INPUT_CLASS} flex-1 min-w-0 font-mono tabular-nums`}
                  />
                </div>
                {error ? (
                  <p role="alert" className="text-xs text-red-700 flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{error}</span>
                  </p>
                ) : validation.isValid ? (
                  <p className="text-xs text-emerald-700 font-medium tabular-nums">
                    Ready for {validation.display}
                  </p>
                ) : (
                  <p className="text-xs text-slate-500">
                    Include your mobile number without the leading zero.
                  </p>
                )}
              </div>

              {/* 2. Daily Schedule */}
              <div className="space-y-3 pt-1">
                <button
                  type="button"
                  role="switch"
                  aria-checked={form.enabled}
                  onClick={() => {
                    triggerHaptic(6);
                    setError(null);
                    setForm((prev) => ({ ...prev, enabled: !prev.enabled }));
                  }}
                  className="w-full py-1 text-left flex items-center justify-between gap-4 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2"
                >
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      Daily morning clip
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      Save your preferred morning time
                    </div>
                  </div>
                  <span
                    aria-hidden="true"
                    className={`relative inline-flex h-6 w-10 shrink-0 items-center rounded-full transition-colors ${
                      form.enabled ? 'bg-emerald-700' : 'bg-slate-200'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                        form.enabled ? 'translate-x-5' : 'translate-x-1'
                      }`}
                    />
                  </span>
                </button>

                <AnimatePresence initial={false}>
                  {form.enabled && (
                    <motion.div
                      key="whatsapp-time-row"
                      initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                      className="overflow-hidden -mx-1 px-1 pb-1"
                    >
                      <div className="pt-1">
                        <label
                          htmlFor="whatsapp-time"
                          className="block text-xs font-semibold text-slate-700 mb-1.5"
                        >
                          Daily time
                        </label>
                        <input
                          id="whatsapp-time"
                          type="time"
                          value={form.deliveryTime}
                          onChange={(e) =>
                            setForm((prev) => ({ ...prev, deliveryTime: e.target.value }))
                          }
                          className={`${INPUT_CLASS} w-full tabular-nums`}
                        />
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                <div className="pt-1">
                  <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Message length
                  </span>
                  <div
                    role="group"
                    aria-label="Message length"
                    className="grid grid-cols-2 p-1 rounded-xl bg-slate-100 min-h-[44px]"
                  >
                    {(
                      [
                        { id: 'digest', label: 'Short summary' },
                        { id: 'full', label: 'Full script' },
                      ] as const
                    ).map((opt) => {
                      const active = form.format === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => {
                            triggerHaptic(5);
                            setForm((prev) => ({ ...prev, format: opt.id }));
                          }}
                          className={`relative rounded-lg text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
                            active ? 'text-slate-950' : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="whatsappFormatIndicator"
                              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                              aria-hidden="true"
                              className="absolute inset-0 rounded-lg bg-white shadow-xs"
                            />
                          )}
                          <span className="relative z-10">{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <p className="text-xs text-slate-500 leading-relaxed">
                  Saved on this device. Tap “Send on WhatsApp” anytime; automatic scheduled
                  sending requires connecting a WhatsApp Business backend.
                </p>
              </div>

              {/* 3. Live Message Preview */}
              {briefing && (
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-500">
                      Message preview
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyMessage}
                      className="min-h-[30px] px-2.5 -mr-1 rounded-full text-xs font-semibold text-slate-600 hover:text-slate-950 hover:bg-slate-100 inline-flex items-center gap-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                    >
                      {copied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                          <span className="text-emerald-700">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div
                    dir={isRtl ? 'rtl' : 'ltr'}
                    className="rounded-2xl bg-[#F3F7F4] border border-emerald-900/8 px-4 py-3 text-xs text-slate-700 leading-relaxed select-text max-h-44 overflow-y-auto"
                  >
                    {previewLines.map(renderPreviewLine)}
                    {hasMorePreviewLines && (
                      <div className="text-slate-400 mt-1">...</div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Sticky Footer */}
            <div className="px-5 sm:px-6 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] border-t border-slate-200/80 bg-white sm:rounded-b-3xl flex items-center justify-between gap-2.5 shrink-0">
              <button
                type="submit"
                className="min-h-[44px] px-5 rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-800 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                Save
              </button>

              {waMeUrl ? (
                <a
                  href={waMeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={handleSendClick}
                  className="flex-1 sm:flex-initial min-h-[44px] px-5 rounded-full bg-emerald-700 hover:bg-emerald-800 active:scale-[0.98] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-[0_8px_20px_-6px_rgba(4,120,87,0.45)] transition whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2"
                >
                  <Send className="w-4 h-4" aria-hidden="true" />
                  <span>Send on WhatsApp</span>
                </a>
              ) : (
                <button
                  type="button"
                  onClick={handleInvalidSend}
                  className="flex-1 sm:flex-initial min-h-[44px] px-5 rounded-full bg-emerald-700 hover:bg-emerald-800 active:scale-[0.98] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-[0_8px_20px_-6px_rgba(4,120,87,0.45)] transition whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2"
                >
                  <Send className="w-4 h-4" aria-hidden="true" />
                  <span>Send on WhatsApp</span>
                </button>
              )}
            </div>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
