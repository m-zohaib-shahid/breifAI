/**
 * Placeholder client-side authentication service.
 *
 * Designed behind a single async interface (signUp, signIn, signInWithGoogle,
 * requestPasswordReset, signOut, getCurrentUser) so a real backend such as
 * Firebase Auth or FastAPI JWT endpoints can be swapped in without modifying
 * any UI component.
 *
 * NOTE: Credentials are stored locally using a salted SHA-256 verifier for
 * demonstration/offline handoff only—never as plain-text passwords. Replace
 * with server-side / Firebase authentication before production launch.
 */

export interface AuthUser {
  id: string;
  fullName: string;
  firstName: string;
  email: string;
  createdAt: string;
}

export type AuthErrorCode =
  | 'invalid-credentials'
  | 'email-already-exists'
  | 'network-error'
  | 'provider-unavailable'
  | 'validation-error';

export class AuthError extends Error {
  public readonly code: AuthErrorCode;

  constructor(code: AuthErrorCode, message: string) {
    super(message);
    this.name = 'AuthError';
    this.code = code;
  }
}

interface StoredAccountRecord {
  id: string;
  fullName: string;
  email: string;
  salt: string;
  verifier: string;
  createdAt: string;
}

const ACCOUNTS_STORAGE_KEY = 'briefai_auth_accounts_v1';
const SESSION_PERSIST_KEY = 'briefai_auth_session_v1';
const SESSION_TAB_KEY = 'briefai_auth_session_tab_v1';

const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => window.setTimeout(resolve, ms));

function extractFirstName(fullName: string): string {
  const trimmed = fullName.trim();
  if (!trimmed) return 'there';
  return trimmed.split(/\s+/)[0] || 'there';
}

function toAuthUser(record: Pick<StoredAccountRecord, 'id' | 'fullName' | 'email' | 'createdAt'>): AuthUser {
  return {
    id: record.id,
    fullName: record.fullName,
    firstName: extractFirstName(record.fullName),
    email: record.email,
    createdAt: record.createdAt,
  };
}

function createSalt(): string {
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    const bytes = new Uint8Array(12);
    window.crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

async function computeSaltedVerifier(salt: string, secret: string): Promise<string> {
  const input = `${salt}:${secret}`;
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const encoded = new TextEncoder().encode(input);
    const digest = await window.crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Fallback non-plain encoding only when crypto.subtle is unavailable
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `fnv_${(hash >>> 0).toString(16)}`;
}

function readAccounts(): StoredAccountRecord[] {
  try {
    const raw = window.localStorage.getItem(ACCOUNTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredAccountRecord[]) : [];
  } catch {
    return [];
  }
}

function writeAccounts(accounts: StoredAccountRecord[]): void {
  try {
    window.localStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(accounts));
  } catch {
    throw new AuthError('network-error', 'Unable to save account locally. Check browser storage settings.');
  }
}

function saveSession(user: AuthUser, rememberMe: boolean): void {
  const serialized = JSON.stringify(user);
  try {
    if (rememberMe) {
      window.localStorage.setItem(SESSION_PERSIST_KEY, serialized);
      window.sessionStorage.removeItem(SESSION_TAB_KEY);
    } else {
      window.sessionStorage.setItem(SESSION_TAB_KEY, serialized);
      window.localStorage.removeItem(SESSION_PERSIST_KEY);
    }
  } catch {
    throw new AuthError('network-error', 'Unable to save your session. Please check browser storage.');
  }
}

export interface SignUpInput {
  fullName: string;
  email: string;
  password: string;
  rememberMe?: boolean;
}

export interface SignInInput {
  email: string;
  password: string;
  rememberMe: boolean;
}

export const authService = {
  getCurrentUser(): AuthUser | null {
    try {
      const persistent = window.localStorage.getItem(SESSION_PERSIST_KEY);
      if (persistent) {
        return JSON.parse(persistent) as AuthUser;
      }
      const tabSession = window.sessionStorage.getItem(SESSION_TAB_KEY);
      if (tabSession) {
        return JSON.parse(tabSession) as AuthUser;
      }
      return null;
    } catch {
      return null;
    }
  },

  async signUp({ fullName, email, password, rememberMe = true }: SignUpInput): Promise<AuthUser> {
    await delay(420);

    const normalizedEmail = email.trim().toLowerCase();
    const cleanedName = fullName.trim();

    if (!cleanedName || !normalizedEmail || !password) {
      throw new AuthError('validation-error', 'Please complete all required fields.');
    }

    const accounts = readAccounts();
    const existing = accounts.find((acc) => acc.email === normalizedEmail);
    if (existing) {
      throw new AuthError(
        'email-already-exists',
        'An account with this email is already registered. Try signing in instead.'
      );
    }

    const salt = createSalt();
    const verifier = await computeSaltedVerifier(salt, password);
    const newRecord: StoredAccountRecord = {
      id: `usr_${Date.now().toString(36)}`,
      fullName: cleanedName,
      email: normalizedEmail,
      salt,
      verifier,
      createdAt: new Date().toISOString(),
    };

    writeAccounts([...accounts, newRecord]);
    const user = toAuthUser(newRecord);
    saveSession(user, rememberMe);
    return user;
  },

  async signIn({ email, password, rememberMe }: SignInInput): Promise<AuthUser> {
    await delay(420);

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !password) {
      throw new AuthError('validation-error', 'Please enter both your email and password.');
    }

    const accounts = readAccounts();
    const match = accounts.find((acc) => acc.email === normalizedEmail);
    if (!match) {
      throw new AuthError(
        'invalid-credentials',
        'Invalid email or password. Please check your details and try again.'
      );
    }

    const candidateVerifier = await computeSaltedVerifier(match.salt, password);
    if (candidateVerifier !== match.verifier) {
      throw new AuthError(
        'invalid-credentials',
        'Invalid email or password. Please check your details and try again.'
      );
    }

    const user = toAuthUser(match);
    saveSession(user, rememberMe);
    return user;
  },

  async signInWithGoogle(): Promise<AuthUser> {
    await delay(250);
    throw new AuthError(
      'provider-unavailable',
      'Google sign-in isn’t available yet. Please sign in or create an account with email.'
    );
  },

  async requestPasswordReset(email: string): Promise<void> {
    await delay(380);
    const normalized = email.trim().toLowerCase();
    if (!normalized || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      throw new AuthError('validation-error', 'Please enter a valid email address.');
    }
  },

  async signOut(): Promise<void> {
    try {
      window.localStorage.removeItem(SESSION_PERSIST_KEY);
      window.sessionStorage.removeItem(SESSION_TAB_KEY);
    } catch {
      // Ignore storage clear errors safely
    }
  },
};
