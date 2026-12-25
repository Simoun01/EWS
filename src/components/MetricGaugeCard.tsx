import type { AlertLevel, Threshold } from '../types/ews';
import { ALERT_META } from '../utils/thresholds';

interface MetricGaugeCardProps {
  label: string;
  value: number;
  unit: string;
  decimals?: number;
  level: AlertLevel;
  threshold: Threshold;
  sourceNote?: string;
}

export function MetricGaugeCard({
  label,
  value,
  unit,
  decimals = 1,
  level,
  threshold,
  sourceNote,
}: MetricGaugeCardProps) {
  const meta = ALERT_META[level];
  const maxScale = threshold.evacuate * 1.18;
  const clampedFrac = Math.max(0, Math.min(1, value / maxScale));

  // Semi-circular arc geometry (180 degrees)
  const cx = 100;
  const cy = 94;
  const r = 74;
  const arcLen = Math.PI * r;
  const dashOffset = arcLen * (1 - clampedFrac);

  const ptAt = (frac: number, radius = r) => {
    const angle = Math.PI * (1 - Math.max(0, Math.min(1, frac)));
    return {
      x: cx + Math.cos(angle) * radius,
      y: cy - Math.sin(angle) * radius,
    };
  };

  const watchFrac = threshold.watch / maxScale;
  const alertFrac = threshold.alert / maxScale;
  const evacFrac = threshold.evacuate / maxScale;
  const evacIn = ptAt(evacFrac, r - 9);
  const evacOut = ptAt(evacFrac, r + 9);
  const watchIn = ptAt(watchFrac, r - 6);
  const watchOut = ptAt(watchFrac, r + 6);
  const alertIn = ptAt(alertFrac, r - 6);
  const alertOut = ptAt(alertFrac, r + 6);

  return (
    <div className="relative rounded-xl bg-gradient-to-b from-[#112438] to-[#0B1826] border border-[#5B98C3]/28 p-4 sm:p-5 flex flex-col justify-between overflow-hidden">
      <div
        className="absolute top-0 left-0 right-0 h-[2px]"
        style={{ backgroundColor: meta.hex, opacity: 0.72 }}
        aria-hidden="true"
      />

      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-semibold text-slate-300 tracking-wide">{label}</span>
        <span
          className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2 py-0.5 rounded-full border whitespace-nowrap"
          style={{
            color: meta.textOnDark,
            borderColor: meta.border,
            backgroundColor: meta.surfaceTint,
          }}
        >
          <span
            className="w-1.5 h-1.5 rounded-full"
            style={{ backgroundColor: meta.hex }}
            aria-hidden="true"
          />
          {level}
        </span>
      </div>

      {/* Precision SVG Semi-Circular Arc Gauge */}
      <div className="relative flex flex-col items-center justify-center my-1">
        <svg
          viewBox="0 0 200 108"
          className="w-full max-w-[220px] h-auto overflow-visible"
          role="img"
          aria-label={`${label}: ${value.toFixed(decimals)} ${unit}, ${level}`}
        >
          {/* Background track */}
          <path
            d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
            fill="none"
            stroke="rgba(148,163,184,0.16)"
            strokeWidth="12"
            strokeLinecap="round"
          />

          {/* Threshold ticks */}
          <line
            x1={watchIn.x}
            y1={watchIn.y}
            x2={watchOut.x}
            y2={watchOut.y}
            stroke="#FFD701"
            strokeWidth="2"
            strokeOpacity="0.85"
          />
          <line
            x1={alertIn.x}
            y1={alertIn.y}
            x2={alertOut.x}
            y2={alertOut.y}
            stroke="#F97316"
            strokeWidth="2"
            strokeOpacity="0.85"
          />

          {/* Active arc fill */}
          <path
            d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
            fill="none"
            stroke={meta.hex}
            strokeWidth="12"
            strokeLinecap="round"
            strokeDasharray={arcLen}
            strokeDashoffset={dashOffset}
            style={{ transition: 'stroke-dashoffset 550ms ease, stroke 300ms ease' }}
          />

          {/* Evacuate red threshold needle */}
          <line
            x1={evacIn.x}
            y1={evacIn.y}
            x2={evacOut.x}
            y2={evacOut.y}
            stroke="#EF4444"
            strokeWidth="2.8"
          />

          {/* Primary numeric value */}
          <text
            x={cx}
            y={cy - 16}
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="30"
            fontWeight="700"
            fontFamily="Outfit, sans-serif"
            style={{ fontVariantNumeric: 'tabular-nums' }}
          >
            {value.toFixed(decimals)}
          </text>
          <text
            x={cx}
            y={cy + 3}
            textAnchor="middle"
            fill="#94A3B8"
            fontSize="11"
            fontFamily="IBM Plex Mono, monospace"
          >
            {unit}
          </text>
        </svg>
      </div>

      <div className="space-y-1">
        <div className="flex items-center justify-between text-[11px] font-mono-num text-slate-400">
          <span>Adv {threshold.advisory} · Watch {threshold.watch}</span>
          <span className="text-[#FCA5A5] font-semibold">Evac {threshold.evacuate}</span>
        </div>
        {sourceNote && (
          <div className="text-[11px] text-slate-400 truncate" title={sourceNote}>
            {sourceNote}
          </div>
        )}
      </div>
    </div>
  );
}
