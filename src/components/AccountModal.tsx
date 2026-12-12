import { useState, type FormEvent } from 'react';
import { X, Loader2, LogOut } from 'lucide-react';
import type { AuthUser, UserPreferences } from '../types/airaware';

interface AccountModalProps {
  open: boolean;
  user: AuthUser | null;
  currentPreferences: UserPreferences;
  onClose: () => void;
  onAuthSuccess: (token: string, user: AuthUser, prefs: UserPreferences) => void;
  onLogout: () => void;
}

export function AccountModal({
  open,
  user,
  currentPreferences,
  onClose,
  onAuthSuccess,
  onLogout,
}: AccountModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const payload =
        mode === 'login'
          ? { email: email.trim(), password }
          : { name: name.trim(), email: email.trim(), password };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = (await res.json()) as {
        token?: string;
        user?: AuthUser;
        preferences?: UserPreferences;
        error?: string;
      };

      if (!res.ok || !data.token || !data.user) {
        throw new Error(data.error || 'Authentication failed.');
      }

      // If newly registered, preserve current guest preferences by syncing them immediately
      let finalPrefs = data.preferences ?? currentPreferences;
      if (mode === 'register') {
        const syncRes = await fetch('/api/preferences', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${data.token}`,
          },
          body: JSON.stringify(currentPreferences),
        });
        if (syncRes.ok) {
          const synced = (await syncRes.json()) as { preferences: UserPreferences };
          finalPrefs = synced.preferences;
        }
      }

      onAuthSuccess(data.token, data.user, finalPrefs);
      setPassword('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to authenticate.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-xl border border-emerald-900/80 bg-[#0A130F] p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-emerald-950 pb-4">
          <h2 id="account-modal-title" className="font-display text-lg font-bold text-white">
            {user ? 'Account Session' : mode === 'login' ? 'Sign In to AirAware' : 'Create AirAware Account'}
          </h2>
          <button
            type="button"
            aria-label="Close modal"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#8AA597] hover:bg-emerald-950/60 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {user ? (
          <div className="mt-5 space-y-4">
            <div className="rounded-lg border border-emerald-950 bg-[#060A08] p-4">
              <p className="text-xs text-[#8AA597]">Signed in as</p>
              <p className="mt-1 font-display text-base font-semibold text-white">{user.name}</p>
              <p className="text-xs text-emerald-400">{user.email}</p>
            </div>
            <p className="text-xs leading-relaxed text-[#A7BDB1]">
              Your saved cities, sensitivity profile, and AQI alert threshold are synced with your
              account. Signing out immediately revokes the active session token.
            </p>
            <button
              type="button"
              onClick={() => {
                onLogout();
                onClose();
              }}
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg border border-red-500/40 bg-red-500/15 px-4 py-2 text-xs font-semibold text-red-200 hover:bg-red-500/25 cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              <span>Sign Out &amp; Revoke Token</span>
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div className="grid grid-cols-2 gap-1 rounded-lg border border-emerald-950 bg-[#060A08] p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`min-h-[36px] rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  mode === 'login' ? 'bg-emerald-500 text-[#04100A] font-semibold' : 'text-[#A7BDB1]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                }}
                className={`min-h-[36px] rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  mode === 'register' ? 'bg-emerald-500 text-[#04100A] font-semibold' : 'text-[#A7BDB1]'
                }`}
              >
                Create Account
              </button>
            </div>

            {mode === 'register' && (
              <div>
                <label htmlFor="auth-name" className="block text-xs font-medium text-[#C5D8CD]">
                  Display Name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={60}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="mt-1.5 min-h-[42px] w-full rounded-lg border border-emerald-900/80 bg-[#060A08] px-3 text-sm text-white placeholder-[#627D6F] focus:border-emerald-400 focus:outline-none"
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-medium text-[#C5D8CD]">
                Email Address
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="mt-1.5 min-h-[42px] w-full rounded-lg border border-emerald-900/80 bg-[#060A08] px-3 text-sm text-white placeholder-[#627D6F] focus:border-emerald-400 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="auth-password" className="block text-xs font-medium text-[#C5D8CD]">
                Password (min 8 characters)
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={8}
                maxLength={128}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="mt-1.5 min-h-[42px] w-full rounded-lg border border-emerald-900/80 bg-[#060A08] px-3 text-sm text-white placeholder-[#627D6F] focus:border-emerald-400 focus:outline-none"
              />
            </div>

            {error && (
              <p role="alert" className="rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-[#04100A] transition-colors hover:bg-emerald-400 disabled:opacity-60 cursor-pointer"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{mode === 'login' ? 'Sign In Securely' : 'Create Protected Account'}</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
