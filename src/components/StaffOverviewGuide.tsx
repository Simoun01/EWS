import { useEffect } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, HelpCircle, X } from 'lucide-react';

export type StaffGuideSectionId =
  | 'kpi-strip'
  | 'map-panel'
  | 'feeds-panel'
  | 'lgu-grid'
  | 'header-actions';

export interface StaffGuideStep {
  id: StaffGuideSectionId;
  shortLabel: string;
  title: string;
  description: string;
  actionTip: string;
}

export const STAFF_GUIDE_STEPS: StaffGuideStep[] = [
  {
    id: 'kpi-strip',
    shortLabel: '1. Counters',
    title: 'Province Summary Counters',
    description:
      'Gives you an instant provincial snapshot across all 18 LGUs: Watch+ count, active operator-issued advisories, station telemetry health, and registered SMS subscribers.',
    actionTip: 'Watch the top bar fill indicators and Watch+ count when weather worsens.',
  },
  {
    id: 'map-panel',
    shortLabel: '2. 3D Map',
    title: 'Interactive 3D Province Map',
    description:
      'Shows real-time LGU alert beacons across Albay terrain, Mayon Volcano, its 6 km Permanent Danger Zone ring, and coastal islands. Beacon color and height reflect current severity and rainfall.',
    actionTip:
      'Drag to orbit, pick Overview / Mayon / Legazpi / Coast presets, Switch to 2D if needed, or click any beacon to open that LGU.',
  },
  {
    id: 'feeds-panel',
    shortLabel: '3. Feeds',
    title: 'Live Hazard Feeds & USGS Earthquakes',
    description:
      'Streams regional bulletins from Open-Meteo, GloFAS hydrology, GDACS cyclones, and recent USGS earthquakes within 180 km of Mayon. Official Mayon volcano alerts remain with PHIVOLCS.',
    actionTip: 'Click Refresh anytime or follow any Source link to inspect the upstream bulletin.',
  },
  {
    id: 'lgu-grid',
    shortLabel: '4. LGU Grid',
    title: 'All 18 Cities & Municipalities',
    description:
      'Automatically ranks all 3 cities and 15 municipalities by alert severity and rainfall rate. Each card shows rainfall, river level, wind, and seismic RSAM or subscriber counts.',
    actionTip:
      'Filter by alert level, search by city or hazard, or click Open on any LGU card to view gauges and draft advisories.',
  },
  {
    id: 'header-actions',
    shortLabel: '5. Actions',
    title: 'Command Actions & LEDWALL Mode',
    description:
      'Use Refresh live data to sync sensors manually, open Subscriber registry & SMS log to review resident sign-ups and simulated alerts, or launch the full-screen public LEDWALL display.',
    actionTip:
      'Use Launch LEDWALL mode when projecting provincial status onto an operations wall or public screen.',
  },
];

interface StaffOverviewGuideProps {
  open: boolean;
  stepIndex: number;
  onChangeStep: (index: number) => void;
  onClose: () => void;
  onComplete: () => void;
}

export function StaffOverviewGuide({
  open,
  stepIndex,
  onChangeStep,
  onClose,
  onComplete,
}: StaffOverviewGuideProps) {
  const safeIndex = Math.max(0, Math.min(STAFF_GUIDE_STEPS.length - 1, stepIndex));
  const step = STAFF_GUIDE_STEPS[safeIndex];
  const isFirst = safeIndex === 0;
  const isLast = safeIndex === STAFF_GUIDE_STEPS.length - 1;

  useEffect(() => {
    if (!open) return;
    const target = document.querySelector(`[data-tour="${step.id}"]`);
    if (target instanceof HTMLElement) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [open, step.id]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <aside
      role="dialog"
      aria-modal="false"
      aria-labelledby="staff-guide-title"
      data-testid="staff-guided-help-dialog"
      className="fixed bottom-4 right-4 z-50 w-[calc(100vw-2rem)] max-w-md rounded-xl bg-[#091625] border border-[#FFD701]/70 shadow-2xl overflow-hidden text-slate-100"
    >
      <div className="h-[3px] w-full bg-[#FFD701]" aria-hidden="true" />

      <div className="p-4 sm:p-5 space-y-4">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <HelpCircle className="w-5 h-5 text-[#FFD701] shrink-0" aria-hidden="true" />
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#E6AE46]">
                Staff Overview Guide · Step {safeIndex + 1} of {STAFF_GUIDE_STEPS.length}
              </div>
              <h2 id="staff-guide-title" className="font-display text-lg font-bold text-white leading-snug">
                {step.title}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close guided help"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#162D48] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Direct part jump tabs */}
        <div
          className="grid grid-cols-5 gap-1 p-1 rounded-lg bg-[#060E18] border border-[#5B98C3]/25"
          role="tablist"
          aria-label="Overview sections"
        >
          {STAFF_GUIDE_STEPS.map((item, idx) => {
            const active = idx === safeIndex;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onChangeStep(idx)}
                className={`px-1.5 py-1.5 rounded text-[11px] font-medium transition-colors cursor-pointer truncate ${
                  active
                    ? 'bg-[#244E78] text-white font-semibold'
                    : 'text-slate-400 hover:text-white hover:bg-[#102033]'
                }`}
              >
                {item.shortLabel}
              </button>
            );
          })}
        </div>

        {/* Explanation & Tip */}
        <div className="space-y-2.5 text-sm">
          <p className="text-slate-200 leading-relaxed">{step.description}</p>
          <div className="rounded-lg bg-[#102033] border border-[#5B98C3]/25 px-3 py-2 text-xs text-[#7DD3FC]">
            <span className="font-semibold text-[#FFD701]">What to try: </span>
            {step.actionTip}
          </div>
        </div>

        {/* Footer Controls */}
        <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#5B98C3]/20">
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-2 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-[#162D48] transition-colors cursor-pointer"
          >
            Close
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onChangeStep(safeIndex - 1)}
              disabled={isFirst}
              className="inline-flex items-center gap-1 px-3 min-h-[38px] rounded-lg bg-[#102033] hover:bg-[#162D48] disabled:opacity-40 disabled:cursor-not-allowed border border-[#5B98C3]/35 text-xs font-semibold text-white transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Back</span>
            </button>

            {isLast ? (
              <button
                type="button"
                onClick={onComplete}
                className="inline-flex items-center gap-1.5 px-4 min-h-[38px] rounded-lg bg-[#0C8A41] hover:bg-[#0fa14d] text-xs font-bold text-white transition-colors cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Done</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onChangeStep(safeIndex + 1)}
                className="inline-flex items-center gap-1 px-4 min-h-[38px] rounded-lg bg-[#FFD701] hover:bg-[#f7ec42] text-xs font-bold text-black transition-colors cursor-pointer"
              >
                <span>Next</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
