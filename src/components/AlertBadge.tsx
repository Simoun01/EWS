import type { AlertLevel } from '../types/ews';
import { ALERT_LEVELS, ALERT_META } from '../utils/thresholds';

interface LevelIndicatorProps {
  level: AlertLevel;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  solid?: boolean;
}

function LevelShape({ level, className }: { level: AlertLevel; className?: string }) {
  if (level === 'Evacuate') {
    return (
      <svg viewBox="0 0 12 12" className={className} aria-hidden="true">
        <polygon points="6,1 11,10.5 1,10.5" fill="currentColor" />
      </svg>
    );
  }
  if (level === 'Alert') {
    return (
      <svg viewBox="0 0 12 12" className={className} aria-hidden="true">
        <polygon points="6,1 11,6 6,11 1,6" fill="currentColor" />
      </svg>
    );
  }
  if (level === 'Watch') {
    return (
      <svg viewBox="0 0 12 12" className={className} aria-hidden="true">
        <rect x="2" y="2" width="8" height="8" rx="1" fill="currentColor" />
      </svg>
    );
  }
  if (level === 'Advisory') {
    return (
      <svg viewBox="0 0 12 12" className={className} aria-hidden="true">
        <circle cx="6" cy="6" r="4" fill="none" stroke="currentColor" strokeWidth="2.2" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 12 12" className={className} aria-hidden="true">
      <circle cx="6" cy="6" r="4" fill="currentColor" />
    </svg>
  );
}

/**
 * Color-coded alert indicator pairing hue with a distinct geometric marker and explicit text label.
 */
export function AlertLevelTag({ level, size = 'md', solid = false }: LevelIndicatorProps) {
  const meta = ALERT_META[level];
  const sizeClass =
    size === 'xl'
      ? 'px-5 py-2.5 text-lg font-bold gap-2.5 rounded-lg'
      : size === 'lg'
        ? 'px-4 py-1.5 text-sm font-bold gap-2 rounded-md'
        : size === 'sm'
          ? 'px-2 py-0.5 text-xs font-semibold gap-1.5 rounded'
          : 'px-2.5 py-1 text-xs font-semibold gap-1.5 rounded';

  const iconClass =
    size === 'xl' ? 'w-4 h-4' : size === 'lg' ? 'w-3 h-3' : 'w-2.5 h-2.5';

  return (
    <span
      className={`inline-flex items-center whitespace-nowrap shrink-0 tracking-wide ${sizeClass}`}
      style={
        solid
          ? {
              backgroundColor: meta.fillBg,
              color: meta.fillText,
            }
          : {
              backgroundColor: meta.surfaceTint,
              color: meta.textOnDark,
              border: `1px solid ${meta.border}`,
            }
      }
    >
      <LevelShape level={level} className={iconClass} />
      <span>{meta.label}</span>
    </span>
  );
}

export function AlertLegend({ compact = false }: { compact?: boolean }) {
  return (
    <div
      className={`flex flex-wrap items-center ${compact ? 'gap-x-3 gap-y-1.5 text-xs' : 'gap-x-5 gap-y-2 text-xs'}`}
      role="list"
      aria-label="Alert level color legend"
    >
      {ALERT_LEVELS.map((lvl) => {
        const meta = ALERT_META[lvl];
        return (
          <div key={lvl} className="inline-flex items-center gap-1.5 whitespace-nowrap" role="listitem">
            <span style={{ color: meta.textOnDark }} className="inline-flex items-center">
              <LevelShape level={lvl} className="w-2.5 h-2.5" />
            </span>
            <span className="font-semibold text-slate-100">{meta.label}</span>
            {!compact && (
              <span className="text-slate-400 hidden xl:inline">· {meta.actionSummary}</span>
            )}
          </div>
        );
      })}
    </div>
  );
}
