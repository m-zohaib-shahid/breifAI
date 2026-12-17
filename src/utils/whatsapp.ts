import { Briefing, SupportedLanguage, SupportedRegion, WhatsAppPreferences } from '../types/briefing';

export interface DialCodeOption {
  code: string;
  label: string;
  placeholder: string;
}

export const DIAL_CODE_OPTIONS: ReadonlyArray<DialCodeOption> = [
  { code: '+92', label: 'PK +92', placeholder: '300 1234567' },
  { code: '+1', label: 'US/CA +1', placeholder: '415 555 0192' },
  { code: '+44', label: 'UK +44', placeholder: '7700 900123' },
  { code: '+971', label: 'UAE +971', placeholder: '50 123 4567' },
  { code: '+966', label: 'SA +966', placeholder: '50 123 4567' },
  { code: '+91', label: 'IN +91', placeholder: '98765 43210' },
  { code: '+61', label: 'AU +61', placeholder: '412 345 678' },
  { code: '+49', label: 'DE +49', placeholder: '151 23456789' },
  { code: '+90', label: 'TR +90', placeholder: '532 123 4567' },
  { code: '+60', label: 'MY +60', placeholder: '12 345 6789' },
];

export function getDefaultDialCode(region: SupportedRegion, language: SupportedLanguage): string {
  if (region === 'pk' || language === 'ur') return '+92';
  if (region === 'us') return '+1';
  return '+1';
}

export function createDefaultWhatsAppPreferences(
  region: SupportedRegion,
  language: SupportedLanguage,
  wakeTime: string
): WhatsAppPreferences {
  return {
    enabled: false,
    countryDialCode: getDefaultDialCode(region, language),
    phoneNumber: '',
    deliveryTime: wakeTime || '06:45',
    format: 'digest',
  };
}

/**
 * Normalizes a local or pasted international phone input against the chosen dial code.
 * Handles common local leading-zero formatting (e.g. 03001234567 with +92 -> 3001234567).
 */
export function normalizeWhatsAppInput(
  rawInput: string,
  selectedDialCode: string
): { dialCode: string; localDigits: string; e164Digits: string } {
  const trimmed = rawInput.trim();
  let dialCode = selectedDialCode;
  let digits = trimmed.replace(/\D/g, '');

  if (trimmed.startsWith('+') || trimmed.startsWith('00')) {
    const intl = trimmed.startsWith('00') ? digits.slice(2) : digits;
    const sorted = [...DIAL_CODE_OPTIONS].sort(
      (a, b) => b.code.length - a.code.length
    );
    const matched = sorted.find((opt) => intl.startsWith(opt.code.slice(1)));
    if (matched) {
      dialCode = matched.code;
      digits = intl.slice(matched.code.length - 1);
    }
  } else {
    const codeDigits = dialCode.replace(/\D/g, '');
    if (digits.startsWith(codeDigits) && digits.length >= codeDigits.length + 7) {
      digits = digits.slice(codeDigits.length);
    }
  }

  // Strip a single local trunk zero when paired with an international country code
  const localDigits = digits.startsWith('0') && dialCode !== '+1' ? digits.slice(1) : digits;
  const e164Digits = `${dialCode.replace(/\D/g, '')}${localDigits}`;

  return { dialCode, localDigits, e164Digits };
}

export function validateWhatsAppNumber(
  dialCode: string,
  phoneNumber: string
): { isValid: boolean; e164Digits: string; display: string; error?: string } {
  const normalized = normalizeWhatsAppInput(phoneNumber, dialCode);
  if (!normalized.localDigits) {
    return {
      isValid: false,
      e164Digits: '',
      display: '',
      error: 'Enter your WhatsApp number first.',
    };
  }
  if (normalized.e164Digits.length < 8 || normalized.e164Digits.length > 15) {
    return {
      isValid: false,
      e164Digits: '',
      display: '',
      error: 'Enter a valid WhatsApp number (8–15 digits including country code).',
    };
  }
  const formattedLocal = formatLocalDigits(normalized.localDigits);
  return {
    isValid: true,
    e164Digits: normalized.e164Digits,
    display: `${normalized.dialCode} ${formattedLocal}`,
  };
}

function formatLocalDigits(digits: string): string {
  if (digits.length === 10) {
    return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
  }
  if (digits.length === 9) {
    return `${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5)}`;
  }
  return digits.replace(/(\d{3,4})(?=\d)/g, '$1 ');
}

export function formatReadableClock(time24: string): string {
  const [rawH, rawM] = (time24 || '06:45').split(':');
  const h = Number.parseInt(rawH ?? '6', 10);
  const m = Number.parseInt(rawM ?? '45', 10);
  if (Number.isNaN(h) || Number.isNaN(m)) return time24;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${m < 10 ? '0' : ''}${m} ${suffix}`;
}

function formatTimestamp(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export function buildWhatsAppBriefingMessage(
  briefing: Briefing,
  format: 'digest' | 'full',
  appUrl?: string
): string {
  const mins = Math.max(1, Math.round(briefing.durationSeconds / 60));
  const cityShort = briefing.weatherSnapshot.location.split(',')[0];
  const lines: string[] = [
    `*BriefAI · ${briefing.date}*`,
    briefing.title,
    `${mins} min · ${briefing.weatherSnapshot.temp}° ${cityShort}`,
    '',
  ];

  const keyChapters = briefing.chapters.filter(
    (ch) => ch.category !== 'intro' && ch.category !== 'outro'
  );

  if (format === 'digest') {
    for (const ch of keyChapters.slice(0, 5)) {
      lines.push(`• *${ch.title}* (${formatTimestamp(ch.startTime)}): ${ch.summary}`);
    }
  } else {
    for (const ch of keyChapters) {
      lines.push(`*${ch.title}* (${formatTimestamp(ch.startTime)})`);
      const spoken = briefing.transcript
        .filter((seg) => seg.chapterId === ch.id)
        .map((seg) => seg.text)
        .join(' ');
      lines.push(spoken || ch.summary);
      lines.push('');
    }
  }

  const trimmedUrl = (appUrl ?? '').trim();
  if (trimmedUrl.startsWith('https://')) {
    if (lines[lines.length - 1] !== '') lines.push('');
    lines.push(`Listen: ${trimmedUrl}`);
  }

  return lines.join('\n').trim();
}

export function buildWhatsAppSendUrl(e164Digits: string, message: string): string {
  const cleanDigits = e164Digits.replace(/\D/g, '');
  const encodedText = encodeURIComponent(message);
  return `https://wa.me/${cleanDigits}?text=${encodedText}`;
}
