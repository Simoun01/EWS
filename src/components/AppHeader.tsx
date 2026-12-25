import { LogOut, MonitorPlay, ArrowLeft } from 'lucide-react';
import type { StaffAccount } from '../types/ews';

export const ALBAY_SEAL_SRC = '/assets/aistudio/image_d851eef6.png';

interface AppHeaderProps {
  currentUser: StaffAccount;
  activePage: 'actions' | 'admin' | 'lgu' | 'registry';
  subtitle?: string;
  onNavigateAdmin: () => void;
  onNavigateActions?: () => void;
  onNavigateRegistry: () => void;
  onLaunchLedwall: () => void;
  onSignOut: () => void;
  onBack?: () => void;
}

export function AppHeader({
  currentUser,
  activePage,
  subtitle,
  onNavigateAdmin,
  onNavigateActions,
  onNavigateRegistry,
  onLaunchLedwall,
  onSignOut,
  onBack,
}: AppHeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-[#5B98C3]/25 bg-[#0C1B2D]">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        {/* Left: Seal + Title */}
        <div className="flex items-center gap-3 min-w-0">
          {onBack && currentUser.role === 'admin' && (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[#5B98C3]/35 text-slate-200 hover:bg-[#162D48] transition-colors cursor-pointer shrink-0"
              aria-label="Back to provincial overview"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <div className="w-9 h-9 rounded-full bg-white p-0.5 shrink-0 flex items-center justify-center overflow-hidden">
            <img
              src={ALBAY_SEAL_SRC}
              alt="Official Seal of the Province of Albay"
              className="w-full h-full object-contain"
              referrerPolicy="no-referrer"
            />
          </div>
          <div className="min-w-0">
            <div className="font-display font-bold text-white text-sm sm:text-base leading-tight truncate">
              Albay Early Warning System
            </div>
            <div className="text-[11px] text-[#7DD3FC] leading-tight truncate">
              {subtitle ?? currentUser.office}
            </div>
          </div>
        </div>

        {/* Center Nav (Admin only) */}
        {currentUser.role === 'admin' && (
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {onNavigateActions && (
              <button
                type="button"
                onClick={onNavigateActions}
                aria-current={activePage === 'actions' ? 'page' : undefined}
                className={`py-1 border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  activePage === 'actions'
                    ? 'border-[#FFD701] text-white'
                    : 'border-transparent text-slate-300 hover:text-white'
                }`}
              >
                Needs action
              </button>
            )}
            <button
              type="button"
              onClick={onNavigateAdmin}
              className={`py-1 border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                activePage === 'admin' || activePage === 'lgu'
                  ? 'border-[#FFD701] text-white'
                  : 'border-transparent text-slate-300 hover:text-white'
              }`}
            >
              Province Map
            </button>
            <button
              type="button"
              onClick={onNavigateRegistry}
              className={`py-1 border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                activePage === 'registry'
                  ? 'border-[#FFD701] text-white'
                  : 'border-transparent text-slate-300 hover:text-white'
              }`}
            >
              SMS Registry &amp; Log
            </button>
          </nav>
        )}

        {/* Right Actions */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <div className="hidden lg:flex items-center gap-1.5 text-xs text-[#4ADE80] mr-1 whitespace-nowrap">
            <span className="w-2 h-2 rounded-full bg-[#4ADE80] animate-live-blink" aria-hidden="true" />
            <span>live telemetry</span>
          </div>
          <button
            type="button"
            onClick={onLaunchLedwall}
            className="inline-flex items-center gap-1.5 px-3 h-9 rounded-lg bg-[#244E78] hover:bg-[#2c5f91] border border-[#5B98C3]/45 text-white text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <MonitorPlay className="w-4 h-4 text-[#FFD701]" aria-hidden="true" />
            <span className="hidden sm:inline">LEDWALL mode</span>
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 px-3 h-9 rounded-lg border border-slate-600/80 hover:border-slate-400 hover:bg-[#162D48] text-slate-100 text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </div>
      </div>

      {/* Phone navigation: the centre nav is hidden below md */}
      {currentUser.role === 'admin' && (
        <nav aria-label="Admin screens" className="md:hidden border-t border-[#5B98C3]/20 overflow-x-auto">
          <div className="flex gap-1 px-3 text-sm font-medium whitespace-nowrap">
            {[
              ...(onNavigateActions ? [{ label: 'Needs action', onClick: onNavigateActions, on: activePage === 'actions' }] : []),
              { label: 'Province Map', onClick: onNavigateAdmin, on: activePage === 'admin' || activePage === 'lgu' },
              { label: 'SMS Registry', onClick: onNavigateRegistry, on: activePage === 'registry' },
            ].map((t) => (
              <button
                key={t.label}
                type="button"
                onClick={t.onClick}
                aria-current={t.on ? 'page' : undefined}
                className={`px-3 min-h-11 border-b-2 cursor-pointer shrink-0 ${
                  t.on ? 'border-[#FFD701] text-white' : 'border-transparent text-slate-300'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </nav>
      )}
    </header>
  );
}

export function SimulationNotice({ compact = false }: { compact?: boolean }) {
  return (
    <div
      className={`text-xs text-slate-300 flex flex-wrap items-center justify-between gap-2 ${
        compact
          ? 'py-2'
          : 'px-4 py-2.5 rounded-lg bg-[#0D1E32] border border-[#0C8A41]/45'
      }`}
    >
      <div className="flex items-center gap-2">
        <span className="w-2 h-2 rounded-full bg-[#4ADE80] animate-live-blink shrink-0" aria-hidden="true" />
        <span>
          <strong className="text-slate-100 font-semibold">Live public telemetry:</strong> Weather, rainfall, wind, hydrology, seismic, and regional alert feeds are live public data. SMS delivery and siren relays remain pilot logs (no carrier gateway connected), and alert thresholds are placeholders to be tuned with each LGU&apos;s MDRRMO. Official Mayon volcano alerts come from PHIVOLCS.
        </span>
      </div>
    </div>
  );
}
