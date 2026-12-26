import { useState, type FormEvent } from 'react';
import { BellPlus, MonitorPlay, Shield, ArrowRight } from 'lucide-react';
import type { Lgu, StaffAccount } from '../types/ews';
import { ALBAY_SEAL_SRC, SimulationNotice } from './AppHeader';
import { AlertLevelTag } from './AlertBadge';

interface LoginViewProps {
  accounts: StaffAccount[];
  lgus: Lgu[];
  onSignIn: (username: string, password: string) => Promise<void>;
  onOpenPublicSms: () => void;
  onOpenLedwall: () => void;
}

export function LoginView({
  accounts,
  lgus,
  onSignIn,
  onOpenPublicSms,
  onOpenLedwall,
}: LoginViewProps) {
  const [username, setUsername] = useState('pdrrmo.admin');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [filterQuery, setFilterQuery] = useState('');

  const lguById = new Map(lgus.map((l) => [l.id, l]));

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = username.trim().toLowerCase();
    if (!cleaned) {
      setError('Enter or select a staff username to sign in.');
      return;
    }
    if (!password) {
      setError('Enter your password.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      await onSignIn(cleaned, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed. Try again.');
      setPassword('');
    } finally {
      setSubmitting(false);
    }
  };

  const groups: Array<StaffAccount['group']> = [
    'Provincial',
    'Component cities',
    'Municipalities',
  ];

  const q = filterQuery.trim().toLowerCase();

  return (
    <div className="min-h-screen bg-[#060E18] text-slate-100 flex flex-col">
      {/* Top accent strip inspired by Albay flag palette */}
      <div className="h-1.5 w-full flex" aria-hidden="true">
        <div className="flex-1 bg-[#244E78]" />
        <div className="w-24 bg-[#0C8A41]" />
        <div className="w-20 bg-[#E6AE46]" />
        <div className="w-16 bg-[#FFD701]" />
      </div>

      <main className="flex-1 max-w-[1320px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:py-12">
        {/* Hero Brand Row */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 pb-8 border-b border-[#5B98C3]/20">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-white p-1 shrink-0 shadow-lg flex items-center justify-center">
              <img
                src={ALBAY_SEAL_SRC}
                alt="Official Seal of the Province of Albay"
                className="w-full h-full object-contain"
                referrerPolicy="no-referrer"
              />
            </div>
            <div>
              <p className="text-xs font-semibold tracking-wider text-[#E6AE46] mb-1">
                Province of Albay · Philippines
              </p>
              <h1 className="font-display text-2xl sm:text-4xl font-bold text-white tracking-tight text-balance">
                Albay Early Warning System
              </h1>
              <p className="text-sm sm:text-base text-slate-300 mt-1">
                Unified disaster monitoring for 3 component cities and 15 municipalities.
              </p>
            </div>
          </div>

          {/* Public Access Routes */}
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onOpenPublicSms}
              className="inline-flex items-center gap-2 px-4 min-h-[44px] rounded-lg bg-[#0C8A41] hover:bg-[#0e9f4b] text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <BellPlus className="w-4 h-4" aria-hidden="true" />
              <span>Public SMS Registration</span>
            </button>
            <button
              type="button"
              onClick={onOpenLedwall}
              className="inline-flex items-center gap-2 px-4 min-h-[44px] rounded-lg bg-[#244E78] hover:bg-[#2c5f91] border border-[#5B98C3]/45 text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <MonitorPlay className="w-4 h-4 text-[#FFD701]" aria-hidden="true" />
              <span>LEDWALL Public Display</span>
            </button>
          </div>
        </div>

        <div className="mt-6">
          <SimulationNotice />
        </div>

        {/* Main 2-column layout: Login Form + Grouped Demo Directory */}
        <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Staff Sign-In Form */}
          <section
            aria-labelledby="staff-signin-heading"
            className="lg:col-span-5 rounded-xl bg-[#102033] border border-[#5B98C3]/28 p-6 sm:p-7"
          >
            <div className="flex items-center gap-2.5 mb-2">
              <Shield className="w-5 h-5 text-[#FFD701]" aria-hidden="true" />
              <h2 id="staff-signin-heading" className="font-display text-xl font-bold text-white">
                Internal Staff Sign In
              </h2>
            </div>
            <p className="text-sm text-slate-300 mb-6">
              Sign in with the username and password issued to your office. Pick your office from the directory to fill in the username.
            </p>

            <form onSubmit={handleSubmit} className="space-y-5" noValidate>
              <div>
                <label
                  htmlFor="staff-username"
                  className="block text-sm font-medium text-slate-200 mb-1.5"
                >
                  Staff username *
                </label>
                <input
                  id="staff-username"
                  type="text"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="e.g. pdrrmo.admin or legazpi.cdrrmo"
                  className="w-full min-h-[44px] px-3.5 rounded-lg bg-[#081523] border border-[#5B98C3]/40 text-white placeholder-slate-500 text-sm focus:border-[#FFD701]"
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? 'login-error' : undefined}
                />
                {error && (
                  <p id="login-error" role="alert" className="mt-2 text-xs text-[#FCA5A5]">
                    {error}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="staff-password"
                  className="block text-sm font-medium text-slate-200 mb-1.5"
                >
                  Password *
                </label>
                <input
                  id="staff-password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="Your password"
                  className="w-full min-h-[44px] px-3.5 rounded-lg bg-[#081523] border border-[#5B98C3]/35 text-white placeholder-slate-500 text-sm focus:border-[#FFD701]"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="disabled:opacity-60 w-full min-h-[44px] px-5 rounded-lg bg-[#FFD701] hover:bg-[#f7ec42] text-black font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <span>{submitting ? 'Signing in…' : 'Sign in to dashboard'}</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </form>

            <div className="mt-7 pt-5 border-t border-[#5B98C3]/20 space-y-2.5 text-xs text-slate-300">
              <p className="font-semibold text-slate-200">Need public access instead?</p>
              <p>
                Residents can subscribe to SMS warnings (pilot log) without an account using{' '}
                <button
                  type="button"
                  onClick={onOpenPublicSms}
                  className="text-[#7DD3FC] underline hover:text-white cursor-pointer"
                >
                  Public SMS Registration
                </button>
                .
              </p>
              <p>
                For lobby screens and public displays, open{' '}
                <button
                  type="button"
                  onClick={onOpenLedwall}
                  className="text-[#FDE047] underline hover:text-white cursor-pointer"
                >
                  LEDWALL mode
                </button>{' '}
                directly.
              </p>
            </div>
          </section>

          {/* Grouped Staff Account Directory */}
          <section
            aria-labelledby="account-directory-heading"
            className="lg:col-span-7 rounded-xl bg-[#102033] border border-[#5B98C3]/28 p-6 sm:p-7"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
              <div>
                <h2
                  id="account-directory-heading"
                  className="font-display text-xl font-bold text-white"
                >
                  Demo Account Directory
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Click any account to sign in directly. LGU operators see only their assigned city or municipality.
                </p>
              </div>
              <div className="w-full sm:w-56">
                <label htmlFor="account-filter" className="sr-only">
                  Search staff accounts
                </label>
                <input
                  id="account-filter"
                  type="search"
                  value={filterQuery}
                  onChange={(e) => setFilterQuery(e.target.value)}
                  placeholder="Filter LGU or username..."
                  className="w-full h-10 px-3 rounded-lg bg-[#081523] border border-[#5B98C3]/35 text-sm text-white placeholder-slate-500"
                />
              </div>
            </div>

            <div className="space-y-6">
              {groups.map((group) => {
                const items = accounts.filter(
                  (a) =>
                    a.group === group &&
                    (!q ||
                      a.displayName.toLowerCase().includes(q) ||
                      a.username.toLowerCase().includes(q) ||
                      a.office.toLowerCase().includes(q))
                );
                if (items.length === 0) return null;

                return (
                  <div key={group}>
                    <h3 className="text-xs font-semibold text-[#E6AE46] mb-2.5">
                      {group} ({items.length})
                    </h3>
                    <div
                      className={`grid gap-2.5 ${
                        group === 'Provincial'
                          ? 'grid-cols-1'
                          : 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-3'
                      }`}
                    >
                      {items.map((acc) => {
                        const lgu = acc.lguId ? lguById.get(acc.lguId) : undefined;
                        return (
                          <button
                            key={acc.id}
                            type="button"
                            onClick={() => {
                              setUsername(acc.username);
                              setError('');
                              document.getElementById('staff-password')?.focus();
                            }}
                            className="text-left p-3 rounded-lg bg-[#0B1929] hover:bg-[#16304D] border border-[#5B98C3]/25 hover:border-[#FFD701]/65 transition-colors cursor-pointer flex flex-col justify-between gap-1.5 min-h-[60px]"
                          >
                            <div className="flex items-center justify-between gap-2 w-full">
                              <span className="text-sm font-semibold text-white truncate">
                                {acc.role === 'admin' ? acc.displayName : lgu?.name ?? acc.displayName}
                              </span>
                              {lgu ? (
                                <AlertLevelTag level={lgu.currentLevel} size="sm" />
                              ) : (
                                <span className="text-xs font-semibold text-[#FFD701] whitespace-nowrap shrink-0">
                                  All 18 LGUs
                                </span>
                              )}
                            </div>
                            <div className="font-mono-num text-[11px] text-slate-400 truncate w-full">
                              {acc.username}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
        {/* The one required credit for the free data licences (CC BY 4.0 for weather and river data). Keep it. */}
        <p className="mt-10 text-center text-[11px] leading-relaxed text-slate-500">
          Data credits: weather and river data by Open-Meteo.com (CC BY 4.0), river discharge from Copernicus GloFAS,
          earthquakes from USGS, regional alerts from GDACS. Backup feeds: weather from MET Norway (CC BY 4.0),
          earthquakes from EMSC.
        </p>
      </main>
    </div>
  );
}
