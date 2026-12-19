import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  Check,
  Copy,
  KeyRound,
  RotateCcw,
} from 'lucide-react';
import { DEFAULT_WEIGHTS } from '@/src/constants/ui';
import { ApiError, useAppSettings, useLogin, useRegister, useUpdateAppSettings } from '@/src/api/client';
import { EASE_IO } from '@/src/theme/tokens';
import type { AppPage, AuthUser, SubscoreKey } from '@/src/types/ats';
import { NeuButton, NeuCard } from '@/src/components/ui/NeuPrimitives';
import { ShortlistMark } from '@/src/components/layout/Navigation';

/* ---------------- Sign in / Sign up Page (centered glass card over orbs) ---------------- */
export const AuthPage: React.FC<{
  onAuthenticated: () => void;
  onBack: () => void;
}> = ({ onAuthenticated, onBack }) => {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('hannah.morales@northwind.io');
  const [password, setPassword] = useState('shortlist-demo');
  const [name, setName] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loginMutation = useLogin();
  const registerMutation = useRegister();
  const pending = loginMutation.isPending || registerMutation.isPending;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      if (mode === 'signin') {
        await loginMutation.mutateAsync({ email: email.trim(), password });
      } else {
        await registerMutation.mutateAsync({
          name: name.trim(),
          email: email.trim(),
          password,
        });
      }
      onAuthenticated();
    } catch (err) {
      if (err instanceof ApiError) setErrorMsg(err.message);
      else setErrorMsg('Could not reach the server. Please try again.');
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 sm:p-6">
      <motion.div
        initial={{ opacity: 0, y: 14, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.35, ease: EASE_IO }}
        className="w-full max-w-md glass-strong rounded-[30px] p-7 sm:p-8 space-y-6"
      >
        <div className="flex items-center justify-between">
          <button
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back
          </button>
          <ShortlistMark size={30} />
        </div>

        <div>
          <h1 className="font-display font-extrabold text-2xl tracking-tight text-[var(--text-primary)]">
            {mode === 'signin' ? 'Welcome back' : 'Create your workspace'}
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            {mode === 'signin'
              ? 'Sign in with your reviewer account (demo: hannah.morales@northwind.io / shortlist-demo).'
              : 'Create a reviewer account to run pipelines and sign decisions.'}
          </p>
        </div>

        <div className="neu-inset-sm rounded-[14px] p-1 grid grid-cols-2 gap-1">
          {(['signin', 'signup'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setMode(m);
                setErrorMsg(null);
              }}
              className={`py-2 rounded-[11px] text-xs font-bold cursor-pointer transition-colors ${
                mode === m ? 'neu-raised-sm text-[var(--text-primary)]' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {m === 'signin' ? 'Sign in' : 'Sign up'}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'signup' && (
            <div>
              <label className="block font-mono-metric text-[11px] text-[var(--text-secondary)] mb-1">
                Full name
              </label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Alex Rivera"
                required
                className="w-full neu-inset-sm rounded-[14px] px-4 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] bg-transparent outline-none focus-visible:ring-2 focus-visible:ring-[#F5C518]"
              />
            </div>
          )}
          <div>
            <label className="block font-mono-metric text-[11px] text-[var(--text-secondary)] mb-1">
              Work email
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="w-full neu-inset-sm rounded-[14px] px-4 py-2.5 text-sm text-[var(--text-primary)] bg-transparent outline-none focus-visible:ring-2 focus-visible:ring-[#F5C518]"
            />
          </div>
          <div>
            <label className="block font-mono-metric text-[11px] text-[var(--text-secondary)] mb-1">
              Password
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="w-full neu-inset-sm rounded-[14px] px-4 py-2.5 text-sm text-[var(--text-primary)] bg-transparent outline-none focus-visible:ring-2 focus-visible:ring-[#F5C518]"
            />
          </div>
          {errorMsg && (
            <p className="text-xs font-medium text-[#B42318] dark:text-[#F87171]">
              {errorMsg}
            </p>
          )}
          <NeuButton type="submit" variant="primary" size="lg" className="w-full" disabled={pending}>
            {pending
              ? 'Authenticating...'
              : mode === 'signin'
              ? 'Sign in to Shortlist'
              : 'Create account'}
          </NeuButton>
        </form>
      </motion.div>
    </div>
  );
};

/* ---------------- Settings Page ---------------- */
export const SettingsPage: React.FC<{
  weights: Record<SubscoreKey, number>;
  currentUser: AuthUser | null;
  geminiEnabled?: boolean;
  onChangeWeights: (next: Record<SubscoreKey, number>) => void;
  onNotify: (msg: string) => void;
}> = ({ weights, currentUser, geminiEnabled = false, onChangeWeights, onNotify }) => {
  const [name, setName] = useState(currentUser?.name || '');
  const [role, setRole] = useState(currentUser?.title || '');
  const [emailAlerts, setEmailAlerts] = useState(true);
  const [gapAlerts, setGapAlerts] = useState(true);
  const [copiedKey, setCopiedKey] = useState(false);
  const [savedProfile, setSavedProfile] = useState(false);
  const settingsQuery = useAppSettings(true);
  const updateSettings = useUpdateAppSettings();
  const settings = settingsQuery.data;
  const effectiveFreeMode = settings?.effectiveFreeMode ?? false;

  const openApiUrl = typeof window !== 'undefined' ? `${window.location.origin}/api/v1/openapi.json` : '/api/v1/openapi.json';

  return (
    <div className="space-y-6">
      <div>
        <p className="font-mono-metric text-xs text-[var(--text-secondary)] mb-1">Preferences</p>
        <h1 className="font-display font-extrabold text-2xl sm:text-3xl tracking-tight text-[var(--text-primary)]">
          Workspace{' '}
          <span className="font-serif-editorial text-[1.15em] font-normal">settings</span>
        </h1>
      </div>

      <div className="responsive-grid staging-group">
        {/* Profile */}
        <NeuCard variant="raised" radius="lg" className="staging-item p-6 space-y-4">
          <h2 className="font-display font-bold text-base text-[var(--text-primary)]">Reviewer profile</h2>
          <div>
            <label className="block font-mono-metric text-[11px] text-[var(--text-secondary)] mb-1">Full name</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full neu-inset-sm rounded-[14px] px-4 py-2.5 text-sm text-[var(--text-primary)] bg-transparent outline-none focus-visible:ring-2 focus-visible:ring-[#F5C518]"
            />
          </div>
          <div>
            <label className="block font-mono-metric text-[11px] text-[var(--text-secondary)] mb-1">Title</label>
            <input
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="w-full neu-inset-sm rounded-[14px] px-4 py-2.5 text-sm text-[var(--text-primary)] bg-transparent outline-none focus-visible:ring-2 focus-visible:ring-[#F5C518]"
            />
          </div>
          <NeuButton
            variant="primary"
            size="sm"
            onClick={() => {
              onNotify('Profile preferences saved');
              setSavedProfile(true);
              window.setTimeout(() => setSavedProfile(false), 1600);
            }}
          >
            <motion.span
              key={savedProfile ? 'saved' : 'save'}
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.22 }}
              className="inline-flex items-center gap-1.5"
            >
              <Check className="w-3.5 h-3.5" />
              {savedProfile ? 'Saved!' : 'Save profile'}
            </motion.span>
          </NeuButton>
        </NeuCard>

        {/* Default Weights */}
        <NeuCard variant="raised" radius="lg" className="staging-item p-6 space-y-4">
          <div className="flex justify-between items-center">
            <h2 className="font-display font-bold text-base text-[var(--text-primary)]">Default scoring weights</h2>
            <button
              onClick={() => onChangeWeights(DEFAULT_WEIGHTS)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" /> Reset
            </button>
          </div>
          {(['skills', 'experience', 'domain', 'education'] as SubscoreKey[]).map((key) => (
            <label key={key} className="block space-y-1">
              <div className="flex justify-between font-mono-metric text-xs">
                <span className="capitalize text-[var(--text-secondary)]">{key}</span>
                <span className="font-bold text-[var(--text-primary)]">{weights[key]}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={60}
                value={weights[key]}
                onChange={(e) => onChangeWeights({ ...weights, [key]: Number(e.target.value) })}
                className="neu-range"
              />
            </label>
          ))}
        </NeuCard>

        {/* Notifications */}
        <NeuCard variant="raised" radius="lg" className="staging-item p-6 space-y-4">
          <h2 className="font-display font-bold text-base text-[var(--text-primary)]">Notifications</h2>
          <label className="flex items-center justify-between gap-4 cursor-pointer text-[var(--text-primary)]">
            <span className="text-sm">Daily approval queue digest</span>
            <input
              type="checkbox"
              checked={emailAlerts}
              onChange={(e) => setEmailAlerts(e.target.checked)}
              className="accent-[#F5C518] w-4 h-4"
            />
          </label>
          <label className="flex items-center justify-between gap-4 cursor-pointer text-[var(--text-primary)]">
            <span className="text-sm">Alert when Critic flags a must-have gap</span>
            <input
              type="checkbox"
              checked={gapAlerts}
              onChange={(e) => setGapAlerts(e.target.checked)}
              className="accent-[#F5C518] w-4 h-4"
            />
          </label>
        </NeuCard>

        {/* Server API & Free-Mode Routing (never shows or asks for API keys) */}
        <NeuCard variant="glass" radius="lg" className="staging-item p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#F5C518]" />
              <h2 className="font-display font-bold text-base text-[var(--text-primary)]">Model routing & OpenAPI</h2>
            </div>
            <span className="font-mono-metric text-[10px] font-bold text-[#0F6A4A] dark:text-[#34D399]">
              $0.00 / run
            </span>
          </div>

          <label className="flex items-center justify-between gap-4 cursor-pointer text-[var(--text-primary)]">
            <div className="space-y-0.5">
              <span className="text-sm font-semibold block">Free mode (Tiers 2–3 only)</span>
              <span className="text-[11px] text-[var(--text-secondary)] block">
                {settings?.envFreeMode
                  ? 'Locked on by FREE_MODE=true in server environment.'
                  : 'Skip external Gemini free-tier calls and run local open models only.'}
              </span>
            </div>
            <input
              type="checkbox"
              checked={effectiveFreeMode}
              disabled={Boolean(settings?.envFreeMode) || updateSettings.isPending}
              onChange={(e) => {
                const next = e.target.checked;
                updateSettings.mutate(
                  { freeMode: next },
                  {
                    onSuccess: () => {
                      onNotify(
                        next
                          ? 'Free mode enabled — using local open models (Tiers 2–3)'
                          : 'Tier 1 Gemini free tier re-enabled (auto-fallback active)'
                      );
                    },
                    onError: () => onNotify('Could not update Free mode setting'),
                  }
                );
              }}
              className="accent-[#F5C518] w-4 h-4 shrink-0"
            />
          </label>

          <p className="text-xs text-[var(--text-secondary)]">
            {effectiveFreeMode
              ? `Running local only: ${settings?.localEmbedModel ?? 'Xenova/bge-small-en-v1.5'} (Tier 2 ONNX) + Tier 3 fallbacks.`
              : geminiEnabled
              ? `Tier 1 Gemini free tier enabled (capped at ${settings?.geminiRpm ?? 15} RPM) with automatic Tier 2–3 fallback.`
              : `No server-side GEMINI_API_KEY set. Auto-routing to ${settings?.localEmbedModel ?? 'Xenova/bge-small-en-v1.5'} (Tier 2 ONNX) + Tier 3 fallbacks.`}
          </p>
          <div className="neu-inset-sm rounded-[14px] px-3.5 py-2.5 flex items-center justify-between gap-2">
            <span className="font-mono-metric text-xs truncate text-[var(--text-primary)]">
              /api/v1/openapi.json
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(openApiUrl).catch(() => {});
                  setCopiedKey(true);
                  onNotify('OpenAPI spec URL copied');
                  window.setTimeout(() => setCopiedKey(false), 1600);
                }}
                aria-label="Copy OpenAPI URL"
                className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
              >
                <motion.span
                  key={copiedKey ? 'copied' : 'copy'}
                  initial={{ scale: 0.6, rotate: -20, opacity: 0 }}
                  animate={{ scale: 1, rotate: 0, opacity: 1 }}
                  transition={{ duration: 0.2 }}
                  className="flex"
                >
                  {copiedKey ? (
                    <Check className="w-4 h-4 text-[#0F6A4A] dark:text-[#34D399]" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </motion.span>
              </button>
            </div>
          </div>
        </NeuCard>
      </div>
    </div>
  );
};

/* ---------------- 404 Page ---------------- */
export const NotFoundPage: React.FC<{ onNavigate: (page: AppPage) => void }> = ({
  onNavigate,
}) => (
  <div className="min-h-[70vh] flex items-center justify-center p-6">
    <NeuCard variant="glass" radius="lg" className="p-10 text-center max-w-md space-y-4">
      <p className="font-mono-metric text-6xl font-bold text-[#F5C518]">404</p>
      <h1 className="font-display font-extrabold text-2xl text-[var(--text-primary)]">
        Page not{' '}
        <span className="font-serif-editorial text-[1.15em] font-normal">shortlisted</span>
      </h1>
      <p className="text-sm text-[var(--text-secondary)]">
        We looked across BM25 and dense vectors, but this route doesn’t exist yet.
      </p>
      <div className="flex justify-center gap-3 pt-2">
        <NeuButton variant="primary" onClick={() => onNavigate('dashboard')}>
          Go to dashboard
        </NeuButton>
        <NeuButton onClick={() => onNavigate('landing')}>Landing page</NeuButton>
      </div>
    </NeuCard>
  </div>
);
