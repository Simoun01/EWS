import { useState, type FormEvent } from 'react';
import { ArrowLeft, CheckCircle2, MonitorPlay, Smartphone } from 'lucide-react';
import type { AlertLevel, Barangay, Lgu, Subscriber } from '../types/ews';
import { ALERT_LEVELS } from '../utils/thresholds';
import { normalizePhPhone } from '../utils/validation';
import { ALBAY_SEAL_SRC, SimulationNotice } from './AppHeader';
import { AlertLevelTag } from './AlertBadge';

interface PublicRegisterViewProps {
  lgus: Lgu[];
  barangays: Barangay[];
  onRegister: (payload: {
    name?: string;
    phone: string;
    lguId: string;
    barangayId: string;
    minLevel: AlertLevel;
  }) => Subscriber;
  onBackToLogin: () => void;
  onOpenLedwall: () => void;
}

const NOTIFY_LEVELS = ALERT_LEVELS.filter((l) => l !== 'Normal');

export function PublicRegisterView({
  lgus,
  barangays,
  onRegister,
  onBackToLogin,
  onOpenLedwall,
}: PublicRegisterViewProps) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [lguId, setLguId] = useState(lgus[0]?.id ?? 'legazpi');
  const availableBarangays = barangays.filter((b) => b.lguId === lguId);
  const [barangayId, setBarangayId] = useState(availableBarangays[0]?.id ?? '');
  const [minLevel, setMinLevel] = useState<AlertLevel>('Watch');

  const [errors, setErrors] = useState<{ phone?: string; lguId?: string; barangayId?: string }>({});
  const [confirmed, setConfirmed] = useState<Subscriber | null>(null);

  const handleLguChange = (nextLguId: string) => {
    setLguId(nextLguId);
    const nextList = barangays.filter((b) => b.lguId === nextLguId);
    setBarangayId(nextList[0]?.id ?? '');
    setErrors((prev) => ({ ...prev, barangayId: undefined }));
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const nextErrors: { phone?: string; lguId?: string; barangayId?: string } = {};

    const normalized = normalizePhPhone(phone);
    if (!phone.trim()) {
      nextErrors.phone = 'Enter your Philippine mobile number (for example 09171234567).';
    } else if (!normalized) {
      nextErrors.phone =
        'Use a valid Philippine mobile format: 09XXXXXXXXX (11 digits) or +639XXXXXXXXX.';
    }
    if (!lguId) {
      nextErrors.lguId = 'Select your city or municipality.';
    }
    const validBrgy = barangays.find((b) => b.id === barangayId && b.lguId === lguId);
    if (!validBrgy) {
      nextErrors.barangayId = 'Select a barangay in the chosen city or municipality.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    const sub = onRegister({
      name: name.trim() || undefined,
      phone: normalized!,
      lguId,
      barangayId: validBrgy!.id,
      minLevel,
    });
    setConfirmed(sub);
  };

  const handleReset = () => {
    setConfirmed(null);
    setName('');
    setPhone('');
    setErrors({});
  };

  const confirmedLgu = confirmed ? lgus.find((l) => l.id === confirmed.lguId) : null;
  const confirmedBrgy = confirmed ? barangays.find((b) => b.id === confirmed.barangayId) : null;

  return (
    <div className="min-h-screen bg-[#060E18] text-slate-100 flex flex-col">
      <div className="h-1.5 w-full flex" aria-hidden="true">
        <div className="flex-1 bg-[#244E78]" />
        <div className="w-24 bg-[#0C8A41]" />
        <div className="w-20 bg-[#E6AE46]" />
        <div className="w-16 bg-[#FFD701]" />
      </div>

      <header className="border-b border-[#5B98C3]/25 bg-[#0C1B2D]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-full bg-white p-0.5 shrink-0 flex items-center justify-center">
              <img
                src={ALBAY_SEAL_SRC}
                alt="Official Seal of the Province of Albay"
                className="w-full h-full object-contain"
                referrerPolicy="no-referrer"
              />
            </div>
            <div className="min-w-0">
              <div className="font-display font-bold text-white text-sm sm:text-base truncate">
                Public SMS Warning Registration
              </div>
              <div className="text-[11px] text-[#7DD3FC] truncate">
                Province of Albay Early Warning System
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenLedwall}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 h-9 rounded-lg bg-[#244E78] hover:bg-[#2c5f91] text-white text-xs font-medium cursor-pointer whitespace-nowrap"
            >
              <MonitorPlay className="w-4 h-4 text-[#FFD701]" aria-hidden="true" />
              <span>LEDWALL</span>
            </button>
            <button
              type="button"
              onClick={onBackToLogin}
              className="inline-flex items-center gap-1.5 px-3 h-9 rounded-lg border border-slate-600 hover:bg-[#162D48] text-slate-100 text-xs font-medium cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Staff Sign in</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-2xl w-full mx-auto px-4 sm:px-6 py-8">
        <SimulationNotice />

        {confirmed ? (
          <section
            aria-live="polite"
            className="mt-6 rounded-xl bg-[#102033] border border-[#0C8A41]/60 p-6 sm:p-8"
          >
            <div className="flex items-start gap-3 mb-5">
              <CheckCircle2 className="w-7 h-7 text-[#4ADE80] shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h1 className="font-display text-2xl font-bold text-white">
                  Subscription saved
                </h1>
                <p className="text-sm text-slate-300 mt-1">
                  This resident mobile number is saved in your local browser registry. No telecom SMS gateway is connected yet, so no real SMS will be sent.
                </p>
              </div>
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-5 border-y border-[#5B98C3]/20 text-sm">
              <div>
                <dt className="text-slate-400 text-xs">Mobile number</dt>
                <dd className="font-mono-num text-white font-semibold mt-0.5">{confirmed.phone}</dd>
              </div>
              <div>
                <dt className="text-slate-400 text-xs">Resident name</dt>
                <dd className="text-white mt-0.5">{confirmed.name || 'Not provided'}</dd>
              </div>
              <div>
                <dt className="text-slate-400 text-xs">City / Municipality</dt>
                <dd className="text-white font-medium mt-0.5">{confirmedLgu?.name}</dd>
              </div>
              <div>
                <dt className="text-slate-400 text-xs">Barangay</dt>
                <dd className="text-white font-medium mt-0.5">{confirmedBrgy?.name}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-slate-400 text-xs mb-1">Minimum alert level to notify</dt>
                <dd>
                  <AlertLevelTag level={confirmed.minLevel} size="sm" />
                </dd>
              </div>
            </dl>

            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={handleReset}
                className="min-h-[44px] px-5 rounded-lg bg-[#0C8A41] hover:bg-[#0e9f4b] text-white text-sm font-semibold cursor-pointer"
              >
                Register another number
              </button>
              <button
                type="button"
                onClick={onOpenLedwall}
                className="min-h-[44px] px-5 rounded-lg bg-[#244E78] hover:bg-[#2c5f91] text-white text-sm font-semibold cursor-pointer"
              >
                Open Public LEDWALL
              </button>
              <button
                type="button"
                onClick={onBackToLogin}
                className="min-h-[44px] px-5 rounded-lg border border-slate-600 hover:bg-[#162D48] text-slate-100 text-sm font-medium cursor-pointer"
              >
                Back to Sign in
              </button>
            </div>
          </section>
        ) : (
          <section className="mt-6 rounded-xl bg-[#102033] border border-[#5B98C3]/28 p-6 sm:p-8">
            <div className="flex items-center gap-2.5 mb-2">
              <Smartphone className="w-5 h-5 text-[#4ADE80]" aria-hidden="true" />
              <h1 className="font-display text-2xl font-bold text-white">
                Subscribe to Albay Alerts
              </h1>
            </div>
            <p className="text-sm text-slate-300 mb-6">
              Register a mobile number to test barangay-level alert subscriptions in the pilot registry. Fields marked with * are required.
            </p>

            <form onSubmit={handleSubmit} className="space-y-5" noValidate>
              <div>
                <label htmlFor="reg-name" className="block text-sm font-medium text-slate-200 mb-1.5">
                  Full name <span className="text-slate-400 font-normal">(optional)</span>
                </label>
                <input
                  id="reg-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Juan Dela Cruz"
                  className="w-full min-h-[44px] px-3.5 rounded-lg bg-[#081523] border border-[#5B98C3]/35 text-white placeholder-slate-500 text-sm"
                />
              </div>

              <div>
                <label htmlFor="reg-phone" className="block text-sm font-medium text-slate-200 mb-1.5">
                  Philippine mobile number *
                </label>
                <input
                  id="reg-phone"
                  type="tel"
                  inputMode="tel"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    if (errors.phone) setErrors((prev) => ({ ...prev, phone: undefined }));
                  }}
                  placeholder="09171234567 or +639171234567"
                  aria-invalid={Boolean(errors.phone)}
                  aria-describedby={errors.phone ? 'reg-phone-error' : 'reg-phone-hint'}
                  className={`w-full min-h-[44px] px-3.5 rounded-lg bg-[#081523] border text-white placeholder-slate-500 font-mono-num text-sm ${
                    errors.phone ? 'border-[#EF4444]' : 'border-[#5B98C3]/35'
                  }`}
                />
                {errors.phone ? (
                  <p id="reg-phone-error" role="alert" className="mt-1.5 text-xs text-[#FCA5A5]">
                    {errors.phone}
                  </p>
                ) : (
                  <p id="reg-phone-hint" className="mt-1.5 text-xs text-slate-400">
                    Accepts 11-digit 09XXXXXXXXX or international +639XXXXXXXXX format.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="reg-lgu" className="block text-sm font-medium text-slate-200 mb-1.5">
                    City / Municipality *
                  </label>
                  <select
                    id="reg-lgu"
                    value={lguId}
                    onChange={(e) => handleLguChange(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-lg bg-[#081523] border border-[#5B98C3]/35 text-white text-sm"
                  >
                    {lgus.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="reg-brgy" className="block text-sm font-medium text-slate-200 mb-1.5">
                    Barangay *
                  </label>
                  <select
                    id="reg-brgy"
                    value={barangayId}
                    onChange={(e) => setBarangayId(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-lg bg-[#081523] border border-[#5B98C3]/35 text-white text-sm"
                  >
                    {availableBarangays.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                  {errors.barangayId && (
                    <p role="alert" className="mt-1.5 text-xs text-[#FCA5A5]">
                      {errors.barangayId}
                    </p>
                  )}
                </div>
              </div>

              <fieldset>
                <legend className="block text-sm font-medium text-slate-200 mb-2">
                  Minimum alert level to notify *
                </legend>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {NOTIFY_LEVELS.map((lvl) => {
                    const active = minLevel === lvl;
                    return (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setMinLevel(lvl)}
                        className={`min-h-[44px] px-3 rounded-lg border text-sm font-medium transition-colors cursor-pointer flex items-center justify-center ${
                          active
                            ? 'bg-[#244E78] border-[#FFD701] text-white'
                            : 'bg-[#081523] border-[#5B98C3]/30 text-slate-300 hover:border-[#5B98C3]/60'
                        }`}
                        aria-pressed={active}
                      >
                        <AlertLevelTag level={lvl} size="sm" />
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1.5 text-xs text-slate-400">
                  Matches operator-issued advisories at this level and higher in the pilot SMS log.
                </p>
              </fieldset>

              <div className="pt-2">
                <button
                  type="submit"
                  className="w-full min-h-[48px] px-5 rounded-lg bg-[#0C8A41] hover:bg-[#0e9f4b] text-white font-semibold text-sm transition-colors cursor-pointer"
                >
                  Save SMS subscription
                </button>
                <p className="mt-2 text-center text-xs text-slate-400">
                  Pilot notice: Stored locally in this browser. No real SMS messages are sent until a telecom gateway is connected.
                </p>
              </div>
            </form>
          </section>
        )}
      </main>
    </div>
  );
}
