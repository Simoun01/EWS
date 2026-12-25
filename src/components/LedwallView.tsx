import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import type { AlertLevel, AlertRecord, Lgu } from '../types/ews';
import { ALERT_LEVELS, ALERT_META, ALERT_RANK } from '../utils/thresholds';
import { AlbayMap3D } from './AlbayMap3D';
import { AlertLevelTag } from './AlertBadge';
import { ALBAY_SEAL_SRC } from './AppHeader';

import { formatPhTime } from '../utils/validation';

interface LedwallViewProps {
  lgus: Lgu[];
  alerts: AlertRecord[];
  lastSyncedAt: string | null;
  onExit: () => void;
}

export function LedwallView({ lgus, alerts, lastSyncedAt, onExit }: LedwallViewProps) {
  const [clock, setClock] = useState(() => new Date());
  const [slideIdx, setSlideIdx] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => setClock(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const watchPlusLgus = useMemo(
    () =>
      lgus
        .filter((l) => ALERT_RANK[l.currentLevel] >= ALERT_RANK.Watch)
        .sort((a, b) => ALERT_RANK[b.currentLevel] - ALERT_RANK[a.currentLevel]),
    [lgus]
  );

  useEffect(() => {
    if (watchPlusLgus.length <= 1) return;
    const id = window.setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % watchPlusLgus.length);
    }, 8000);
    return () => clearInterval(id);
  }, [watchPlusLgus.length]);

  const activeSlide =
    watchPlusLgus.length > 0 ? watchPlusLgus[slideIdx % watchPlusLgus.length] : null;

  const counts = useMemo(() => {
    const map: Record<AlertLevel, number> = {
      Normal: 0,
      Advisory: 0,
      Watch: 0,
      Alert: 0,
      Evacuate: 0,
    };
    lgus.forEach((l) => {
      map[l.currentLevel] += 1;
    });
    return map;
  }, [lgus]);

  const tickerItems = useMemo(() => {
    const active = alerts.filter((a) => a.status !== 'Stand-down').slice(0, 10);
    if (active.length === 0) {
      return [
        `Province of Albay live monitoring active (weather, river and earthquake feeds). All 18 LGUs within baseline thresholds.${lastSyncedAt ? ` Synced ${formatPhTime(lastSyncedAt)}.` : ''}`,
      ];
    }
    return active.map((a) => {
      const name = lgus.find((l) => l.id === a.lguId)?.name ?? a.lguId;
      return `[${a.level.toUpperCase()}] ${name} (${a.barangay}): ${a.advisoryText}`;
    });
  }, [alerts, lgus, lastSyncedAt]);

  const activeMeta = activeSlide ? ALERT_META[activeSlide.currentLevel] : ALERT_META.Normal;

  return (
    <div className="min-h-screen bg-[#040912] text-white flex flex-col justify-between overflow-hidden">
      {/* Big Province Header */}
      <header className="px-5 sm:px-8 py-4 bg-[#0D2138] border-b-2 border-[#E6AE46] flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-white p-1 shrink-0 flex items-center justify-center">
            <img
              src={ALBAY_SEAL_SRC}
              alt="Official Seal of the Province of Albay"
              className="w-full h-full object-contain"
              referrerPolicy="no-referrer"
            />
          </div>
          <div>
            <div className="font-display text-xl sm:text-3xl font-extrabold tracking-tight text-white leading-tight">
              PROVINCE OF ALBAY
            </div>
            <div className="text-xs sm:text-sm font-semibold text-[#FFD701] tracking-wider">
              EARLY WARNING SYSTEM · PUBLIC DISPLAY
            </div>
          </div>
        </div>

        <div className="flex items-center gap-4 sm:gap-6">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-[#DC2626]/20 border border-[#DC2626]/70">
            <span className="w-3 h-3 rounded-full bg-[#EF4444] animate-live-blink" aria-hidden="true" />
            <span className="font-display font-bold text-sm sm:text-base tracking-wider text-white">
              LIVE
            </span>
          </div>

          <div className="text-right">
            <div className="font-mono-num text-xl sm:text-3xl font-bold text-white leading-none">
              {clock.toLocaleTimeString('en-PH', { timeZone: 'Asia/Manila', hour12: false })}
            </div>
            <div className="text-xs text-slate-300 mt-0.5">
              {clock.toLocaleDateString('en-PH', {
                timeZone: 'Asia/Manila',
                weekday: 'short',
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-1.5 px-3 h-10 rounded-lg bg-[#081523] hover:bg-[#183656] border border-[#5B98C3]/40 text-xs font-semibold text-slate-200 cursor-pointer"
            aria-label="Exit LEDWALL mode"
          >
            <X className="w-4 h-4" aria-hidden="true" />
            <span>Exit</span>
          </button>
        </div>
      </header>

      {/* Large Current-Status Band */}
      <section
        aria-label="Current provincial alert counts"
        className="grid grid-cols-5 border-b border-[#5B98C3]/30"
      >
        {ALERT_LEVELS.map((lvl) => {
          const meta = ALERT_META[lvl];
          return (
            <div
              key={lvl}
              className="py-3 sm:py-4 px-2 sm:px-4 text-center border-r border-[#5B98C3]/20 last:border-r-0"
              style={{ backgroundColor: meta.surfaceTint }}
            >
              <div
                className="font-display font-extrabold text-3xl sm:text-5xl tabular-nums leading-none"
                style={{ color: meta.textOnDark }}
              >
                {counts[lvl]}
              </div>
              <div className="text-[11px] sm:text-sm font-bold text-white mt-1.5 tracking-wide">
                {lvl}
              </div>
            </div>
          );
        })}
      </section>

      {/* Center Split: Auto-Rotating Watch+ Carousel + Live 3D Map */}
      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-5 p-5 sm:p-7 items-stretch">
        {/* Carousel Slide */}
        <section
          aria-live="polite"
          className="lg:col-span-6 rounded-2xl p-6 sm:p-10 flex flex-col justify-between border-2"
          style={{
            backgroundColor: '#0A192B',
            borderColor: activeMeta.hex,
          }}
        >
          {activeSlide ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <AlertLevelTag level={activeSlide.currentLevel} size="xl" solid />
                <span className="font-mono-num text-sm text-slate-300">
                  {slideIdx + 1} / {watchPlusLgus.length} Watch+ LGUs
                </span>
              </div>

              <div className="my-6 space-y-5">
                <div>
                  <div className="text-sm sm:text-base font-semibold text-[#E6AE46] mb-1">
                    {activeSlide.dominantHazard}
                  </div>
                  <h1 className="font-display text-5xl sm:text-7xl font-extrabold text-white tracking-tight leading-none">
                    {activeSlide.name}
                  </h1>
                </div>

                <div className="space-y-3 pt-4 border-t border-white/15">
                  <p className="text-xl sm:text-2xl font-semibold text-white leading-snug">
                    {activeSlide.headlineEn}
                  </p>
                  <p className="text-lg sm:text-xl text-[#FDE047] leading-snug">
                    {activeSlide.headlineFil}
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                  <div>
                    <div className="text-xs text-slate-400">Rainfall</div>
                    <div className="font-mono-num text-2xl font-bold text-white">
                      {activeSlide.readings.rainfall.toFixed(1)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">River</div>
                    <div className="font-mono-num text-2xl font-bold text-white">
                      {activeSlide.readings.waterLevel.toFixed(2)}m
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">Wind</div>
                    <div className="font-mono-num text-2xl font-bold text-white">
                      {Math.round(activeSlide.readings.wind)} kph
                    </div>
                  </div>
                  {activeSlide.hasSeismic && (
                    <div>
                      <div className="text-xs text-slate-400">Seismic</div>
                      <div className="font-mono-num text-2xl font-bold text-[#FDBA74]">
                        {Math.round(activeSlide.readings.seismic)}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 pt-3 border-t border-white/10">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setSlideIdx((prev) => (prev - 1 + watchPlusLgus.length) % watchPlusLgus.length)
                    }
                    className="w-10 h-10 rounded-lg bg-[#162D48] hover:bg-[#244E78] flex items-center justify-center cursor-pointer"
                    aria-label="Previous alert slide"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSlideIdx((prev) => (prev + 1) % watchPlusLgus.length)}
                    className="w-10 h-10 rounded-lg bg-[#162D48] hover:bg-[#244E78] flex items-center justify-center cursor-pointer"
                    aria-label="Next alert slide"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </div>
                <span className="text-xs text-slate-400 font-mono-num">
                  Live telemetry · Weather · River · Earthquake{lastSyncedAt ? ` · Synced ${formatPhTime(lastSyncedAt)}` : ''}
                </span>
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-12">
              <AlertLevelTag level="Normal" size="xl" solid />
              <h1 className="font-display text-4xl sm:text-5xl font-bold text-white mt-6">
                No Watch+ Alerts Active
              </h1>
              <p className="text-lg text-slate-300 mt-3 max-w-md">
                All 18 cities and municipalities are currently at Normal or Advisory level based on live weather and hazard telemetry.
              </p>
              <p className="text-xs text-slate-400 font-mono-num mt-6">
                Live weather · river · earthquake · regional feeds{lastSyncedAt ? ` · Synced ${formatPhTime(lastSyncedAt)}` : ''}
              </p>
            </div>
          )}
        </section>

        {/* Live 3D Map Alongside */}
        <section className="lg:col-span-6 flex flex-col">
          <AlbayMap3D
            lgus={lgus}
            selectedLguId={activeSlide?.id ?? null}
            heightClass="h-[360px] lg:h-full lg:min-h-[460px]"
            showLegend
            autoRotate
          />
        </section>
      </main>

      {/* Bottom Active Advisories Marquee Ticker */}
      <footer className="bg-[#244E78] border-t-2 border-[#FFD701] py-3 overflow-hidden">
        <div className="animate-marquee flex items-center gap-12 whitespace-nowrap px-4">
          {[...tickerItems, ...tickerItems].map((line, i) => (
            <span key={i} className="text-base sm:text-lg font-semibold text-white">
              <span className="text-[#FFD701] mr-3">◆</span>
              {line}
            </span>
          ))}
        </div>
      </footer>
    </div>
  );
}
