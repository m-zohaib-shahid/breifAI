import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Eye,
  EyeOff,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Check,
  X,
  Mail,
  Lock,
  User,
} from 'lucide-react';
import { AuthError, AuthUser, authService } from '../services/authService';
import { BrandMark } from './BrandMark';
import authEditorialImg from '../assets/images/auth_editorial_studio_1797425893500.jpg';
import { lockBodyScroll } from '../utils/scrollLock';
import { triggerHaptic } from '../utils/haptics';

interface AuthScreenProps {
  onAuthSuccess: (user: AuthUser) => void;
}

type AuthMode = 'signin' | 'signup';

interface FieldErrors {
  fullName?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
  terms?: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_NUMBER_PATTERN = /\d/;

export const AuthScreen: React.FC<AuthScreenProps> = ({ onAuthSuccess }) => {
  const prefersReducedMotion = useReducedMotion();
  const [mode, setMode] = useState<AuthMode>('signin');
  const [photoFailed, setPhotoFailed] = useState(false);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [agreedToTerms, setAgreedToTerms] = useState(false);

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleSubmitting, setIsGoogleSubmitting] = useState(false);

  const [isForgotOpen, setIsForgotOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetSent, setResetSent] = useState(false);
  const [isResetSubmitting, setIsResetSubmitting] = useState(false);

  const [isTermsOpen, setIsTermsOpen] = useState(false);

  useEffect(() => {
    if (!isForgotOpen && !isTermsOpen) return;
    const releaseScroll = lockBodyScroll();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsForgotOpen(false);
        setIsTermsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      releaseScroll();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isForgotOpen, isTermsOpen]);

  const switchMode = (nextMode: AuthMode) => {
    if (nextMode === mode) return;
    triggerHaptic(5);
    setMode(nextMode);
    setFieldErrors({});
    setFormError(null);
    setShowPassword(false);
    setShowConfirmPassword(false);
  };

  const validateForm = (): boolean => {
    const errors: FieldErrors = {};
    const trimmedEmail = email.trim();

    if (mode === 'signup' && fullName.trim().length < 2) {
      errors.fullName = 'Please enter your full name.';
    }

    if (!trimmedEmail || !EMAIL_PATTERN.test(trimmedEmail)) {
      errors.email = 'Please enter a valid email address.';
    }

    if (password.length < 8 || !PASSWORD_NUMBER_PATTERN.test(password)) {
      errors.password = 'Password must be at least 8 characters and include at least 1 number.';
    }

    if (mode === 'signup') {
      if (confirmPassword !== password) {
        errors.confirmPassword = 'Passwords do not match.';
      }
      if (!agreedToTerms) {
        errors.terms = 'Please agree to the Terms & Privacy Policy to continue.';
      }
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!validateForm()) {
      return;
    }

    setIsSubmitting(true);
    try {
      const user =
        mode === 'signup'
          ? await authService.signUp({
              fullName,
              email,
              password,
              rememberMe: true,
            })
          : await authService.signIn({
              email,
              password,
              rememberMe,
            });
      onAuthSuccess(user);
    } catch (error) {
      if (error instanceof AuthError) {
        setFormError(error.message);
      } else {
        setFormError('Something went wrong while signing in. Please try again.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleContinue = async () => {
    setFormError(null);
    setIsGoogleSubmitting(true);
    try {
      const user = await authService.signInWithGoogle();
      onAuthSuccess(user);
    } catch (error) {
      if (error instanceof AuthError) {
        setFormError(error.message);
      } else {
        setFormError('Google sign-in is unavailable right now. Please use email and password.');
      }
    } finally {
      setIsGoogleSubmitting(false);
    }
  };

  const handleOpenForgotPassword = () => {
    setResetEmail(email.trim());
    setResetError(null);
    setResetSent(false);
    setIsForgotOpen(true);
  };

  const handleSubmitReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetError(null);
    const trimmed = resetEmail.trim();
    if (!trimmed || !EMAIL_PATTERN.test(trimmed)) {
      setResetError('Please enter a valid email address.');
      return;
    }

    setIsResetSubmitting(true);
    try {
      await authService.requestPasswordReset(trimmed);
      setResetSent(true);
    } catch (error) {
      if (error instanceof AuthError) {
        setResetError(error.message);
      } else {
        setResetError('Could not send reset link right now. Please try again.');
      }
    } finally {
      setIsResetSubmitting(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: prefersReducedMotion ? 0 : -8 }}
      transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
      className="min-h-screen bg-gradient-to-b from-blue-50/75 via-white to-white lg:bg-none lg:bg-[#F8FAFC] text-slate-900 flex items-center justify-center px-5 py-8 sm:p-8 lg:p-10"
    >
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
        {/* Desktop Editorial Visual Panel */}
        <section
          aria-label="About BriefAI"
          className="hidden lg:flex lg:col-span-6 relative rounded-3xl overflow-hidden border border-slate-200/80 shadow-[0_24px_60px_-24px_rgba(15,23,42,0.28)] bg-slate-900 min-h-[600px]"
        >
          {!photoFailed ? (
            <img
              src={authEditorialImg}
              alt="Minimalist sunlit reading table with matte headphones and a folded morning newspaper"
              referrerPolicy="no-referrer"
              onError={() => setPhotoFailed(true)}
              className="absolute inset-0 w-full h-full object-cover animate-ken-burns"
            />
          ) : (
            <div
              className="absolute inset-0 bg-gradient-to-br from-slate-800 via-blue-950 to-slate-900"
              aria-hidden="true"
            />
          )}

          {/* Measured contrast scrims */}
          <div
            className="absolute inset-0 bg-gradient-to-b from-slate-950/45 via-transparent to-slate-950/90"
            aria-hidden="true"
          />

          <div className="relative z-10 flex flex-col justify-between p-9 w-full">
            <div className="flex items-center gap-2.5">
              <BrandMark inverted className="w-9 h-9" />
              <span className="font-display text-xl font-semibold tracking-tight text-white">
                BriefAI
              </span>
            </div>

            <div className="space-y-4 max-w-md">
              <h2 className="font-display text-3xl font-semibold text-white tracking-tight leading-[1.15] text-balance">
                Start your morning informed, without the endless scroll.
              </h2>
              <p className="text-sm text-slate-200 leading-relaxed">
                Weather, custom topics, regional headlines, and markets distilled into a crisp, interactive daily podcast.
              </p>
              <div className="pt-4 border-t border-white/20 flex items-center gap-2.5 text-xs text-slate-200">
                <span>Two-host podcast</span>
                <span aria-hidden="true" className="text-white/40">
                  ·
                </span>
                <span>English &amp; Urdu</span>
                <span aria-hidden="true" className="text-white/40">
                  ·
                </span>
                <span>Synced transcripts</span>
              </div>
            </div>
          </div>
        </section>

        {/* Auth Form Card */}
        <section
          aria-label={mode === 'signin' ? 'Sign In' : 'Create Account'}
          className="lg:col-span-6 w-full max-w-md lg:max-w-none mx-auto bg-transparent lg:bg-white lg:border lg:border-slate-200/90 lg:shadow-[0_20px_50px_-24px_rgba(15,23,42,0.12)] lg:rounded-3xl lg:p-10 flex flex-col justify-center"
        >
          <div className="w-full max-w-sm mx-auto">
            <div className="mb-7">
              <div className="flex items-center gap-2.5 mb-5 lg:hidden">
                <BrandMark className="w-8 h-8" />
                <span className="font-display text-lg font-semibold tracking-tight text-slate-900">
                  BriefAI
                </span>
              </div>
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={mode}
                  initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                >
                  <h1 className="font-display text-2xl sm:text-3xl font-semibold text-slate-900 tracking-tight">
                    {mode === 'signin' ? 'Welcome back' : 'Create your account'}
                  </h1>
                  <p className="text-sm text-slate-600 mt-1.5">
                    {mode === 'signin'
                      ? 'Sign in to listen to your daily edition.'
                      : 'Personalize your topics, voice, and morning schedule.'}
                  </p>
                </motion.div>
              </AnimatePresence>
            </div>

            {/* Mode Segmented Toggle */}
            <div
              role="tablist"
              aria-label="Authentication mode"
              className="grid grid-cols-2 p-1 rounded-xl bg-slate-100 mb-5"
            >
              {(['signin', 'signup'] as const).map((tab) => {
                const active = mode === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => switchMode(tab)}
                    className={`relative min-h-[42px] rounded-lg text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                      active ? 'text-slate-900' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="authTabIndicator"
                        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                        className="absolute inset-0 rounded-lg bg-white shadow-sm border border-slate-200/80"
                      />
                    )}
                    <span className="relative z-10">
                      {tab === 'signin' ? 'Sign In' : 'Sign Up'}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Continue with Google */}
            <button
              type="button"
              onClick={handleGoogleContinue}
              disabled={isSubmitting || isGoogleSubmitting}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 disabled:opacity-60 border border-slate-300 text-sm font-medium text-slate-800 flex items-center justify-center gap-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              {isGoogleSubmitting ? (
                <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
              ) : (
                <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.8-5.4 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.9 9.1-9.3 0-.6-.1-1.1-.2-1.6H12z"
                  />
                  <path
                    fill="#34A853"
                    d="M3.7 7.3l3.2 2.3C7.8 7.4 9.7 6 12 6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.4 14.6 2.5 12 2.5 8.3 2.5 5.1 4.5 3.7 7.3z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M12 21.5c2.6 0 4.8-.9 6.4-2.4l-3-2.5c-.8.6-1.9 1-3.4 1-3.8 0-5.1-2.4-5.4-3.7l-3.2 2.5c1.5 3 4.6 5.1 8.6 5.1z"
                  />
                  <path
                    fill="#4285F4"
                    d="M21.1 12.2c0-.6-.1-1.1-.2-1.6H12v3.9h5.4c-.3 1.4-1.1 2.4-2 3l3 2.5c1.8-1.7 2.7-4.2 2.7-7.8z"
                  />
                </svg>
              )}
              <span>Continue with Google</span>
            </button>

            <div className="relative my-5 flex items-center">
              <div className="flex-1 border-t border-slate-200" />
              <span className="px-3 text-xs text-slate-500">or with email</span>
              <div className="flex-1 border-t border-slate-200" />
            </div>

            <div aria-live="polite">
              {formError && (
                <div
                  role="alert"
                  className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}
            </div>

            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <AnimatePresence initial={false}>
                {mode === 'signup' && (
                  <motion.div
                    key="auth-fullname-field"
                    initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    className="overflow-hidden -mx-1 px-1 pb-1"
                  >
                    <label
                      htmlFor="auth-full-name"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Full name
                    </label>
                    <div className="relative">
                      <User
                        className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="auth-full-name"
                        type="text"
                        autoComplete="name"
                        value={fullName}
                        onChange={(e) => {
                          setFullName(e.target.value);
                          if (fieldErrors.fullName) {
                            setFieldErrors((prev) => ({ ...prev, fullName: undefined }));
                          }
                        }}
                        aria-invalid={Boolean(fieldErrors.fullName)}
                        aria-describedby={fieldErrors.fullName ? 'error-full-name' : undefined}
                        placeholder="Alex Morgan"
                        className="w-full min-h-[44px] bg-white border border-slate-300 focus:border-blue-700 rounded-xl pl-10 pr-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                      />
                    </div>
                    {fieldErrors.fullName && (
                      <p id="error-full-name" role="alert" className="mt-1.5 text-xs text-red-600">
                        {fieldErrors.fullName}
                      </p>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>

              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Email
                </label>
                <div className="relative">
                  <Mail
                    className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (fieldErrors.email) {
                        setFieldErrors((prev) => ({ ...prev, email: undefined }));
                      }
                    }}
                    aria-invalid={Boolean(fieldErrors.email)}
                    aria-describedby={fieldErrors.email ? 'error-email' : undefined}
                    placeholder="name@email.com"
                    className="w-full min-h-[44px] bg-white border border-slate-300 focus:border-blue-700 rounded-xl pl-10 pr-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>
                {fieldErrors.email && (
                  <p id="error-email" role="alert" className="mt-1.5 text-xs text-red-600">
                    {fieldErrors.email}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock
                    className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (fieldErrors.password) {
                        setFieldErrors((prev) => ({ ...prev, password: undefined }));
                      }
                    }}
                    aria-invalid={Boolean(fieldErrors.password)}
                    aria-describedby={fieldErrors.password ? 'error-password' : undefined}
                    placeholder="Min. 8 chars with 1 number"
                    className="w-full min-h-[44px] bg-white border border-slate-300 focus:border-blue-700 rounded-xl pl-10 pr-12 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-0 top-0 bottom-0 w-11 flex items-center justify-center text-slate-500 hover:text-slate-900 rounded-r-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {mode === 'signup' && password.length > 0 && !fieldErrors.password && (
                  <p className="mt-1.5 text-xs flex items-center gap-2 text-slate-500">
                    <span
                      className={`inline-flex items-center gap-1 transition-colors ${
                        password.length >= 8 ? 'text-emerald-700 font-medium' : ''
                      }`}
                    >
                      <Check
                        className={`w-3 h-3 ${password.length >= 8 ? 'opacity-100' : 'opacity-30'}`}
                        aria-hidden="true"
                      />
                      8+ characters
                    </span>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 transition-colors ${
                        PASSWORD_NUMBER_PATTERN.test(password) ? 'text-emerald-700 font-medium' : ''
                      }`}
                    >
                      <Check
                        className={`w-3 h-3 ${
                          PASSWORD_NUMBER_PATTERN.test(password) ? 'opacity-100' : 'opacity-30'
                        }`}
                        aria-hidden="true"
                      />
                      1 number
                    </span>
                  </p>
                )}
                {fieldErrors.password && (
                  <p id="error-password" role="alert" className="mt-1.5 text-xs text-red-600">
                    {fieldErrors.password}
                  </p>
                )}
              </div>

              <AnimatePresence initial={false}>
                {mode === 'signup' && (
                  <motion.div
                    key="auth-confirm-field"
                    initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    className="overflow-hidden -mx-1 px-1 pb-1"
                  >
                    <label
                      htmlFor="auth-confirm-password"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Confirm password
                    </label>
                    <div className="relative">
                      <Lock
                        className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="auth-confirm-password"
                        type={showConfirmPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => {
                          setConfirmPassword(e.target.value);
                          if (fieldErrors.confirmPassword) {
                            setFieldErrors((prev) => ({ ...prev, confirmPassword: undefined }));
                          }
                        }}
                        aria-invalid={Boolean(fieldErrors.confirmPassword)}
                        aria-describedby={
                          fieldErrors.confirmPassword ? 'error-confirm-password' : undefined
                        }
                        placeholder="Re-enter your password"
                        className="w-full min-h-[44px] bg-white border border-slate-300 focus:border-blue-700 rounded-xl pl-10 pr-12 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword((prev) => !prev)}
                        aria-label={
                          showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'
                        }
                        className="absolute right-0 top-0 bottom-0 w-11 flex items-center justify-center text-slate-500 hover:text-slate-900 rounded-r-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                      >
                        {showConfirmPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                    {fieldErrors.confirmPassword && (
                      <p
                        id="error-confirm-password"
                        role="alert"
                        className="mt-1.5 text-xs text-red-600"
                      >
                        {fieldErrors.confirmPassword}
                      </p>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>

              {mode === 'signin' ? (
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <label className="inline-flex items-center gap-2.5 min-h-[44px] cursor-pointer text-xs text-slate-700 select-none">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 accent-blue-700 focus-visible:ring-2 focus-visible:ring-blue-600"
                    />
                    <span>Remember me</span>
                  </label>

                  <button
                    type="button"
                    onClick={handleOpenForgotPassword}
                    className="min-h-[44px] px-1 text-xs font-semibold text-blue-700 hover:text-blue-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
                  >
                    Forgot password?
                  </button>
                </div>
              ) : (
                <div className="pt-0.5">
                  <label className="flex items-start gap-2.5 min-h-[44px] py-1.5 cursor-pointer text-xs text-slate-700 select-none">
                    <input
                      type="checkbox"
                      checked={agreedToTerms}
                      onChange={(e) => {
                        setAgreedToTerms(e.target.checked);
                        if (fieldErrors.terms) {
                          setFieldErrors((prev) => ({ ...prev, terms: undefined }));
                        }
                      }}
                      aria-invalid={Boolean(fieldErrors.terms)}
                      aria-describedby={fieldErrors.terms ? 'error-terms' : undefined}
                      className="w-4 h-4 mt-0.5 rounded border-slate-300 accent-blue-700 shrink-0 focus-visible:ring-2 focus-visible:ring-blue-600"
                    />
                    <span className="leading-relaxed">
                      I agree to{' '}
                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.preventDefault();
                          setIsTermsOpen(true);
                        }}
                        className="text-blue-700 hover:text-blue-800 underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
                      >
                        Terms &amp; Privacy Policy
                      </button>
                    </span>
                  </label>
                  {fieldErrors.terms && (
                    <p id="error-terms" role="alert" className="mt-1 text-xs text-red-600">
                      {fieldErrors.terms}
                    </p>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting || isGoogleSubmitting}
                className="w-full min-h-[46px] py-2.5 px-5 rounded-xl bg-gradient-to-b from-blue-600 to-blue-700 hover:from-blue-600 hover:to-blue-800 hover:-translate-y-px active:translate-y-0 active:scale-[0.99] disabled:opacity-60 disabled:cursor-not-allowed text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_10px_24px_-6px_rgba(29,78,216,0.44)] transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
              >
                {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {isSubmitting
                    ? mode === 'signin'
                      ? 'Signing In...'
                      : 'Creating Account...'
                    : mode === 'signin'
                      ? 'Sign In'
                      : 'Create Account'}
                </span>
              </button>
            </form>
          </div>
        </section>
      </div>

      {/* Forgot Password Modal */}
      <AnimatePresence>
        {isForgotOpen && (
          <motion.div
            key="forgot-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Reset password"
            onClick={() => setIsForgotOpen(false)}
          >
            <motion.div
              key="forgot-card"
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 10 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 shadow-xl space-y-4"
            >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-semibold text-slate-900">
                  Reset your password
                </h2>
                <p className="text-xs text-slate-600 mt-1">
                  Enter your email address and we will send reset instructions.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsForgotOpen(false)}
                aria-label="Close reset password dialog"
                className="w-10 h-10 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-900 flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {resetSent ? (
              <div className="space-y-4">
                <div
                  role="status"
                  className="p-3.5 rounded-xl bg-green-50 border border-green-200 text-xs text-green-800 flex items-start gap-2.5"
                >
                  <CheckCircle2 className="w-4 h-4 text-green-700 shrink-0 mt-0.5" />
                  <span>
                    If an account exists for <strong className="font-semibold">{resetEmail}</strong>,
                    you will receive a password reset link shortly.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setIsForgotOpen(false)}
                  className="w-full min-h-[44px] rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-semibold text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  Back to Sign In
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmitReset} noValidate className="space-y-4">
                <div>
                  <label
                    htmlFor="reset-email"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Email address
                  </label>
                  <input
                    id="reset-email"
                    type="email"
                    value={resetEmail}
                    onChange={(e) => {
                      setResetEmail(e.target.value);
                      setResetError(null);
                    }}
                    placeholder="name@email.com"
                    className="w-full min-h-[44px] bg-white border border-slate-300 focus:border-blue-700 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                  {resetError && (
                    <p role="alert" className="mt-1.5 text-xs text-red-600">
                      {resetError}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsForgotOpen(false)}
                    className="min-h-[44px] px-4 rounded-xl text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isResetSubmitting}
                    className="min-h-[44px] px-5 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white font-semibold text-xs flex items-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    {isResetSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{isResetSubmitting ? 'Sending...' : 'Send Reset Link'}</span>
                  </button>
                </div>
              </form>
            )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Terms & Privacy Summary Modal */}
      <AnimatePresence>
        {isTermsOpen && (
          <motion.div
            key="terms-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Terms and Privacy Policy"
            onClick={() => setIsTermsOpen(false)}
          >
            <motion.div
              key="terms-card"
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 10 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 shadow-xl space-y-4"
            >
            <div className="flex items-start justify-between gap-3">
              <h2 className="font-display text-xl font-semibold text-slate-900">
                Terms &amp; Privacy Policy
              </h2>
              <button
                type="button"
                onClick={() => setIsTermsOpen(false)}
                aria-label="Close terms dialog"
                className="w-10 h-10 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-900 flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-sm text-slate-600 leading-relaxed">
              <p>
                BriefAI stores your selected briefing language, host voice, city, and topic preferences so your daily digest stays tailored to your morning routine.
              </p>
              <p>
                We never sell your personal information or reading preferences to third parties. You can update your settings or sign out at any time from your profile menu.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setAgreedToTerms(true);
                setFieldErrors((prev) => ({ ...prev, terms: undefined }));
                setIsTermsOpen(false);
              }}
              className="w-full min-h-[44px] rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-semibold text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              Accept &amp; Continue
            </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};
