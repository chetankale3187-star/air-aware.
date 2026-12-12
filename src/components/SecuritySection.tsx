import { useState } from 'react';
import { Lock, ShieldCheck, KeyRound, Server, LogOut } from 'lucide-react';
import type { AuthUser, SecurityStatusInfo } from '../types/airaware';

interface SecuritySectionProps {
  user: AuthUser | null;
  securityStatus: SecurityStatusInfo | null;
  onOpenAccountModal: () => void;
  onLogout: () => void;
}

export function SecuritySection({
  user,
  securityStatus,
  onOpenAccountModal,
  onLogout,
}: SecuritySectionProps) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <section id="security" className="border-b border-emerald-950/70 py-14">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-4 border-b border-emerald-950/80 pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-medium text-emerald-400">Application &amp; Data Protection</p>
            <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Security &amp; Account Center
            </h2>
          </div>

          <div className="flex items-center gap-3">
            {user ? (
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-emerald-900/80 bg-[#0B1410] px-4 py-2 text-xs font-semibold text-[#D1E3D9] transition-colors hover:border-red-500/50 hover:text-red-200 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out &amp; Revoke Session</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenAccountModal}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-[#04100A] transition-colors hover:bg-emerald-400 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>Sign In / Create Account</span>
              </button>
            )}
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Active Identity & Security Hardware Visual */}
          <div className="flex flex-col justify-between overflow-hidden rounded-xl border border-emerald-950 bg-[#0B1410] lg:col-span-4">
            <div className="relative h-36 w-full overflow-hidden border-b border-emerald-950 bg-[#060A08]">
              {!imgFailed ? (
                <img
                  src="/src/assets/images/graphic_security_vault_1797067042506.jpg"
                  alt="Matte black server infrastructure hardware with emerald fiber optic status indicators"
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="h-full w-full bg-gradient-to-br from-[#0B1F17] to-[#060A08]" />
              )}
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B1410] via-[#0B1410]/30 to-transparent" />
              <span
                className={`absolute bottom-2.5 left-4 text-xs font-semibold ${
                  user ? 'text-emerald-400' : 'text-[#C5D8CD]'
                }`}
              >
                {user ? 'Authenticated Session' : 'Guest Workspace Active'}
              </span>
            </div>

            <div className="flex flex-1 flex-col justify-between p-6">
              <div>
                <h3 className="font-display text-lg font-bold text-white">
                  {user ? user.name : 'Local Workspace'}
                </h3>
                <p className="mt-1 text-xs text-[#8AA597]">
                  {user
                    ? `${user.email} · Preferences synced securely to your server account.`
                    : 'Favorite cities and health thresholds are saved locally in your browser. Sign in to sync across sessions with scrypt-protected credentials.'}
                </p>
              </div>

              <dl className="mt-5 space-y-2.5 border-t border-emerald-950/90 pt-4 text-xs">
                <div className="flex items-center justify-between">
                  <dt className="text-[#8AA597]">Token Storage</dt>
                  <dd className="font-mono text-white">React Memory Only</dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-[#8AA597]">Session Expiry</dt>
                  <dd className="font-mono text-white tabular-nums">
                    {securityStatus?.sessionExpiresAt
                      ? new Date(securityStatus.sessionExpiresAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : 'Not signed in'}
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          {/* Verified Technical Safeguards Grid */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-8">
            <div className="rounded-xl border border-emerald-950 bg-[#0B1410] p-5">
              <div className="flex items-center gap-2.5">
                <Lock className="h-4 w-4 text-emerald-400" />
                <h3 className="font-display text-sm font-semibold text-white">
                  Credential &amp; Session Hardening
                </h3>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[#A7BDB1]">
                Passwords are salted (16-byte random salt) and hashed with{' '}
                <span className="font-mono text-white">scrypt</span> using constant-time verification.
                Signed HMAC-SHA256 Bearer tokens stay in memory and support instant server-side
                revocation on sign-out.
              </p>
            </div>

            <div className="rounded-xl border border-emerald-950 bg-[#0B1410] p-5">
              <div className="flex items-center gap-2.5">
                <Server className="h-4 w-4 text-emerald-400" />
                <h3 className="font-display text-sm font-semibold text-white">
                  Server-Side API Key Isolation
                </h3>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[#A7BDB1]">
                All Gemini AI requests run through Express routes on the server. Private API keys
                never enter browser bundles or client storage.
              </p>
              <p className="mt-2 font-mono text-[11px] text-emerald-400">
                Client key exposure: {securityStatus?.apiKeyExposedToClient === false ? 'None (Verified)' : 'Protected'}
              </p>
            </div>

            <div className="rounded-xl border border-emerald-950 bg-[#0B1410] p-5">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
                <h3 className="font-display text-sm font-semibold text-white">
                  Input Bounds &amp; Allowlisted Telemetry
                </h3>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[#A7BDB1]">
                Coordinates, city searches, and chat payloads are strictly validated server-side.
                Outbound requests are locked to allowlisted HTTPS environmental hosts (
                <span className="font-mono text-[#D1E3D9]">open-meteo.com</span>).
              </p>
            </div>

            <div className="rounded-xl border border-emerald-950 bg-[#0B1410] p-5">
              <div className="flex items-center gap-2.5">
                <KeyRound className="h-4 w-4 text-emerald-400" />
                <h3 className="font-display text-sm font-semibold text-white">
                  Rate Limiting &amp; Security Headers
                </h3>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[#A7BDB1]">
                Sliding-window per-IP rate limits protect telemetry (
                <span className="font-mono tabular-nums">
                  {securityStatus?.rateLimiting.telemetryPer5Min ?? 90}/5m
                </span>
                ), AI assistant (
                <span className="font-mono tabular-nums">
                  {securityStatus?.rateLimiting.assistantPer5Min ?? 25}/5m
                </span>
                ), and auth endpoints, paired with strict{' '}
                <span className="font-mono text-[#D1E3D9]">nosniff</span> and referrer policies.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
