import { CalendarRange } from 'lucide-react';
import type { DataCoverage } from '../types/ews';

const TZ = 'Asia/Manila';
const day = (iso: string) => new Date(iso).toLocaleDateString('en-PH', { timeZone: TZ, month: 'short', day: 'numeric' });
const dayTime = (iso: string) =>
  new Date(iso).toLocaleString('en-PH', { timeZone: TZ, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const time = (iso: string) => new Date(iso).toLocaleTimeString('en-PH', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
const sameDay = (a: string, b: string) => day(a) === day(b);

interface Row {
  what: string;
  span: string;
  window: string;
  backup?: boolean;
}

function rows(c: DataCoverage | null): Row[] {
  return [
    {
      what: 'Rain, wind & humidity',
      span: c?.weather?.backup ? 'Current hour; rain is a next-hour estimate' : 'Past 24 hours, measured',
      backup: c?.weather?.backup,
      window: !c?.weather
        ? 'Not available'
        : c.weather.from === c.weather.to
          ? dayTime(c.weather.from)
          : `${dayTime(c.weather.from)} – ${sameDay(c.weather.from, c.weather.to) ? time(c.weather.to) : dayTime(c.weather.to)}`,
    },
    {
      what: 'River flow',
      span: c?.river?.backup ? 'Estimated from rainfall' : 'Daily values, last 3 days',
      backup: c?.river?.backup,
      window: !c?.river ? 'Not available' : c.river.backup ? `As of ${dayTime(c.river.to)}` : `${day(c.river.from)} – ${day(c.river.to)}`,
    },
    {
      what: 'Earthquakes near Mayon',
      span: c?.seismic ? `Past 30 days, latest ${c.seismic.maxEvents}` : 'Past 30 days',
      backup: c?.seismic?.backup,
      window: c?.seismic ? `${day(c.seismic.from)} – ${day(c.seismic.to)}` : 'Not available',
    },
    {
      what: 'Regional disaster alerts',
      span: 'Active right now',
      backup: c?.regional?.backup,
      window: c?.regional ? `As of ${time(c.regional.asOf)}` : 'Not available',
    },
  ];
}

/**
 * States the time span behind every number on screen. The app shows recent measurements,
 * not forecasts, so the label says so plainly.
 */
export function DataCoverageNote({ coverage, compact = false }: { coverage: DataCoverage | null; compact?: boolean }) {
  const list = rows(coverage);
  return (
    <section
      aria-label="Time period the data covers"
      className="rounded-xl border border-[#5B98C3]/25 bg-[#0D1E32] px-4 py-3 text-xs text-slate-300"
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mb-2">
        <CalendarRange className="w-3.5 h-3.5 text-[#FFD701]" aria-hidden="true" />
        <span className="font-semibold text-slate-100">Data covers</span>
        <span className="text-slate-400">Recent measurements, not a forecast. Times in PHT.</span>
      </div>
      <dl className={`grid gap-x-6 gap-y-2 ${compact ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-4'}`}>
        {list.map((r) => (
          <div key={r.what} className="min-w-0">
            <dt className="text-slate-400">
              {r.what}
              {r.backup && (
                <span className="ml-1.5 inline-block rounded px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide bg-[#E6AE46]/20 text-[#FDE68A] border border-[#E6AE46]/50">
                  Backup
                </span>
              )}
            </dt>
            <dd className="m-0">
              <span className="text-slate-100 font-medium">{r.span}</span>
              <span className="block font-mono-num text-[11px] text-[#7DD3FC]">{r.window}</span>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
