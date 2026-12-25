import { useState } from 'react';
import type { Reading, Threshold } from '../types/ews';
import { formatPhTime } from '../utils/validation';

interface RainfallTrendChartProps {
  history: Reading[];
  threshold: Threshold;
}

function buildSmoothPath(points: Array<{ x: number; y: number }>, minY: number, maxY: number): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x.toFixed(1)},${points[0].y.toFixed(1)}`;
  const clampY = (y: number) => Math.max(minY, Math.min(maxY, y));
  let d = `M ${points[0].x.toFixed(1)},${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const tension = 0.22;
    const cp1x = p1.x + (p2.x - p0.x) * tension;
    const cp1y = clampY(p1.y + (p2.y - p0.y) * tension);
    const cp2x = p2.x - (p3.x - p1.x) * tension;
    const cp2y = clampY(p2.y - (p3.y - p1.y) * tension);
    d += ` C ${cp1x.toFixed(1)},${cp1y.toFixed(1)} ${cp2x.toFixed(1)},${cp2y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
  }
  return d;
}

export function RainfallTrendChart({ history, threshold }: RainfallTrendChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const width = 680;
  const height = 230;
  const padL = 44;
  const padR = 20;
  const padT = 16;
  const padB = 34;
  const chartW = width - padL - padR;
  const chartH = height - padT - padB;
  const bottomY = padT + chartH;

  const maxVal = Math.max(
    threshold.evacuate + 8,
    ...history.map((r) => r.value),
    38
  );

  const xAt = (i: number) =>
    padL + (history.length <= 1 ? chartW / 2 : (i / (history.length - 1)) * chartW);
  const yAt = (v: number) => bottomY - (v / maxVal) * chartH;

  const pts = history.map((r, i) => ({ x: xAt(i), y: yAt(r.value) }));
  const linePath = buildSmoothPath(pts, padT, bottomY);

  const areaPath =
    pts.length > 0
      ? `${linePath} L ${pts[pts.length - 1].x.toFixed(1)},${bottomY.toFixed(1)} L ${pts[0].x.toFixed(1)},${bottomY.toFixed(1)} Z`
      : '';

  const hovered = hoverIdx !== null ? history[hoverIdx] : null;
  const latest = history[history.length - 1];

  const yAdv = yAt(threshold.advisory);
  const yWatch = yAt(threshold.watch);
  const yEvac = yAt(threshold.evacuate);

  return (
    <div className="relative rounded-xl bg-gradient-to-b from-[#112438] to-[#0B1826] border border-[#5B98C3]/28 p-5 h-full flex flex-col justify-between overflow-hidden">
      <div
        className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-[#5B98C3] via-[#FFD701]/60 to-[#EF4444]/60"
        aria-hidden="true"
      />
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
        <div>
          <h3 className="font-display text-base font-bold text-white">
            Rainfall Trend (Last 24 Hourly Readings · Open-Meteo)
          </h3>
          <p className="text-xs text-slate-400">
            Shaded risk bands: Advisory ({threshold.advisory}), Watch ({threshold.watch}), and Evacuate ({threshold.evacuate}) {threshold.unit}
          </p>
        </div>
        <div className="font-mono-num text-sm font-semibold text-[#7DD3FC]">
          {hovered
            ? `${hovered.value.toFixed(1)} ${threshold.unit} at ${formatPhTime(hovered.timestamp)}`
            : latest
              ? `Latest: ${latest.value.toFixed(1)} ${threshold.unit}`
              : 'Loading Open-Meteo...'}
        </div>
      </div>

      {history.length === 0 ? (
        <div className="h-[220px] flex items-center justify-center rounded-lg bg-[#081523] border border-[#5B98C3]/15 text-sm text-slate-400">
          Waiting for live Open-Meteo hourly precipitation series...
        </div>
      ) : (
        <div className="w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-auto min-w-[440px]"
            role="img"
            aria-label="24-reading rainfall trend smooth line chart with shaded advisory, watch, and evacuate risk bands"
            onMouseLeave={() => setHoverIdx(null)}
          >
            <defs>
              <linearGradient id="rainAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.46" />
                <stop offset="65%" stopColor="#5B98C3" stopOpacity="0.16" />
                <stop offset="100%" stopColor="#0e253d" stopOpacity="0.02" />
              </linearGradient>
              <linearGradient id="rainLineGrad" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#5B98C3" />
                <stop offset="100%" stopColor="#7DD3FC" />
              </linearGradient>
              <filter id="dotGlow" x="-80%" y="-80%" width="260%" height="260%">
                <feGaussianBlur stdDeviation="2.5" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Shaded risk-zone bands */}
            <rect
              x={padL}
              y={padT}
              width={chartW}
              height={Math.max(0, yEvac - padT)}
              fill="rgba(239, 68, 68, 0.085)"
            />
            <rect
              x={padL}
              y={yEvac}
              width={chartW}
              height={Math.max(0, yWatch - yEvac)}
              fill="rgba(255, 215, 1, 0.055)"
            />
            <rect
              x={padL}
              y={yWatch}
              width={chartW}
              height={Math.max(0, yAdv - yWatch)}
              fill="rgba(91, 152, 195, 0.065)"
            />

            {/* Horizontal gridlines */}
            {[0, 10, 20, 30, 40].filter((v) => v <= maxVal).map((val) => {
              const y = yAt(val);
              return (
                <g key={val}>
                  <line
                    x1={padL}
                    y1={y}
                    x2={width - padR}
                    y2={y}
                    stroke="rgba(148,163,184,0.12)"
                    strokeWidth="1"
                  />
                  <text
                    x={padL - 8}
                    y={y + 4}
                    textAnchor="end"
                    fill="#94A3B8"
                    fontSize="10"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {val}
                  </text>
                </g>
              );
            })}

            {/* Advisory hairline */}
            <line
              x1={padL}
              y1={yAdv}
              x2={width - padR}
              y2={yAdv}
              stroke="#5B98C3"
              strokeWidth="0.9"
              strokeDasharray="3 4"
              strokeOpacity="0.45"
            />

            {/* Watch Threshold Line */}
            <line
              x1={padL}
              y1={yWatch}
              x2={width - padR}
              y2={yWatch}
              stroke="#FFD701"
              strokeWidth="1.25"
              strokeDasharray="5 4"
              strokeOpacity="0.72"
            />
            <text
              x={width - padR - 4}
              y={yWatch - 4}
              textAnchor="end"
              fill="#FDE047"
              fontSize="10"
              fontWeight="500"
              fontFamily="DM Sans, sans-serif"
            >
              Watch {threshold.watch}
            </text>

            {/* Evacuate Threshold Line */}
            <line
              x1={padL}
              y1={yEvac}
              x2={width - padR}
              y2={yEvac}
              stroke="#EF4444"
              strokeWidth="1.5"
              strokeDasharray="6 4"
              strokeOpacity="0.88"
            />
            <text
              x={width - padR - 4}
              y={yEvac - 4}
              textAnchor="end"
              fill="#FCA5A5"
              fontSize="10"
              fontWeight="600"
              fontFamily="DM Sans, sans-serif"
            >
              Evacuate {threshold.evacuate}
            </text>

            {/* Baseline */}
            <line
              x1={padL}
              y1={bottomY}
              x2={width - padR}
              y2={bottomY}
              stroke="rgba(148,163,184,0.28)"
              strokeWidth="1"
            />

            {/* Smooth Area & Curve */}
            {areaPath && <path d={areaPath} fill="url(#rainAreaGrad)" />}
            {linePath && (
              <path
                d={linePath}
                fill="none"
                stroke="url(#rainLineGrad)"
                strokeWidth="2.6"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            )}

            {/* Vertical hover crosshair */}
            {hoverIdx !== null && pts[hoverIdx] && (
              <line
                x1={pts[hoverIdx].x}
                y1={padT}
                x2={pts[hoverIdx].x}
                y2={bottomY}
                stroke="rgba(125,211,252,0.5)"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
            )}

            {/* Data Points */}
            {history.map((r, i) => {
              const x = pts[i].x;
              const y = pts[i].y;
              const isActive = hoverIdx === i || i === history.length - 1;
              const dotColor =
                r.value >= threshold.evacuate
                  ? '#EF4444'
                  : r.value >= threshold.alert
                    ? '#F97316'
                    : r.value >= threshold.watch
                      ? '#FFD701'
                      : '#7DD3FC';

              return (
                <g key={`${r.timestamp}-${i}`}>
                  <circle
                    cx={x}
                    cy={y}
                    r={isActive ? 4.8 : 2.3}
                    fill={dotColor}
                    stroke="#091625"
                    strokeWidth="1.5"
                    filter={isActive ? 'url(#dotGlow)' : undefined}
                  />
                  <rect
                    x={x - chartW / Math.max(24, history.length * 2)}
                    y={padT}
                    width={chartW / Math.max(12, history.length)}
                    height={chartH}
                    fill="transparent"
                    onMouseEnter={() => setHoverIdx(i)}
                    className="cursor-crosshair"
                  />
                </g>
              );
            })}

            {/* X-axis start/mid/end timestamps */}
            {history.length >= 2 && (
              <>
                <text
                  x={padL}
                  y={height - 10}
                  fill="#94A3B8"
                  fontSize="10"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {formatPhTime(history[0].timestamp)}
                </text>
                <text
                  x={padL + chartW / 2}
                  y={height - 10}
                  textAnchor="middle"
                  fill="#94A3B8"
                  fontSize="10"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {formatPhTime(history[Math.floor(history.length / 2)].timestamp)}
                </text>
                <text
                  x={width - padR}
                  y={height - 10}
                  textAnchor="end"
                  fill="#94A3B8"
                  fontSize="10"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {formatPhTime(history[history.length - 1].timestamp)}
                </text>
              </>
            )}
          </svg>
        </div>
      )}
    </div>
  );
}
