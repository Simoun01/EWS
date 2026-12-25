import type { Lgu } from '../types/ews';
import { MAYON_COORDS } from '../data/albaySeed';
import { ALERT_META } from '../utils/thresholds';

interface AlbayMap2DProps {
  lgus: Lgu[];
  selectedLguId?: string | null;
  onSelectLgu?: (lguId: string) => void;
  compact?: boolean;
}

const LNG_MIN = 123.35;
const LNG_MAX = 124.22;
const LAT_MIN = 12.96;
const LAT_MAX = 13.54;

function project(lat: number, lng: number) {
  const x = ((lng - LNG_MIN) / (LNG_MAX - LNG_MIN)) * 680 + 40;
  const y = ((LAT_MAX - lat) / (LAT_MAX - LAT_MIN)) * 380 + 30;
  return { x, y };
}

// Approximate coastline paths matching Province of Albay & eastern islands
const ALBAY_LAND_PATH =
  'M 95,120 L 145,105 L 220,75 L 285,55 L 330,68 L 352,125 L 378,180 L 420,215 L 405,275 L 465,305 L 515,310 L 490,348 L 410,355 L 335,342 L 265,358 L 195,382 L 135,368 L 112,315 L 122,250 L 95,180 Z';
const RAPU_RAPU_PATH =
  'M 575,268 L 635,248 L 675,262 L 668,284 L 610,295 L 568,286 Z';
const BATAN_PATH =
  'M 498,198 L 552,188 L 566,210 L 535,222 L 496,214 Z';
const CAGRARAY_PATH =
  'M 428,175 L 485,165 L 502,190 L 462,210 L 430,200 Z';

// Stylized Maharlika Highway (AH26) & eastern coastal road
const AH26_PATH =
  'M 135,175 L 185,205 L 220,235 L 260,260 L 295,280 L 325,290 L 360,285 L 385,255 L 392,210 L 382,165 L 365,125 L 330,90';

export function AlbayMap2D({ lgus, selectedLguId, onSelectLgu, compact = false }: AlbayMap2DProps) {
  const mayon = project(MAYON_COORDS.lat, MAYON_COORDS.lng);
  const malinao = { x: mayon.x - 36, y: mayon.y - 78 };
  const masaraga = { x: mayon.x - 54, y: mayon.y - 30 };

  return (
    <div
      className="relative w-full h-full bg-[#092038] overflow-hidden select-none"
      data-testid="albay-map-2d"
    >
      <svg
        viewBox="0 0 760 440"
        className="w-full h-full object-contain"
        role="img"
        aria-label="2D topographic Province of Albay early warning map"
      >
        <defs>
          <radialGradient id="oceanGrad" cx="55%" cy="48%" r="65%">
            <stop offset="0%" stopColor="#133d5f" />
            <stop offset="60%" stopColor="#0b2842" />
            <stop offset="100%" stopColor="#07192b" />
          </radialGradient>
          <radialGradient id="mayonRelief" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#5a5347" stopOpacity="0.9" />
            <stop offset="32%" stopColor="#264e36" stopOpacity="0.82" />
            <stop offset="70%" stopColor="#1d422c" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#183827" stopOpacity="0" />
          </radialGradient>
          <pattern id="seaGrid" width="44" height="44" patternUnits="userSpaceOnUse">
            <path d="M 44 0 L 0 0 0 44" fill="none" stroke="rgba(125,211,252,0.08)" strokeWidth="1" />
          </pattern>
        </defs>

        <rect width="760" height="440" fill="url(#oceanGrad)" />
        <rect width="760" height="440" fill="url(#seaGrid)" />

        {/* Shallow coastal shelf glow */}
        <path
          d={ALBAY_LAND_PATH}
          fill="#1b5972"
          fillOpacity="0.35"
          stroke="#277996"
          strokeOpacity="0.28"
          strokeWidth="16"
          strokeLinejoin="round"
        />
        <path d={RAPU_RAPU_PATH} fill="none" stroke="#277996" strokeOpacity="0.28" strokeWidth="12" strokeLinejoin="round" />

        {/* Sea Labels */}
        <text x="530" y="130" fill="rgba(148,197,232,0.52)" fontSize="10.5" fontFamily="DM Sans, sans-serif" letterSpacing="2">
          LAGONOY GULF
        </text>
        <text x="505" y="346" fill="rgba(148,197,232,0.52)" fontSize="10.5" fontFamily="DM Sans, sans-serif" letterSpacing="2">
          ALBAY GULF
        </text>
        <text x="48" y="388" fill="rgba(148,197,232,0.48)" fontSize="9.5" fontFamily="DM Sans, sans-serif" letterSpacing="1.6">
          RAGAY GULF
        </text>

        {/* Landmasses with tropical vegetation tones */}
        <path
          d={ALBAY_LAND_PATH}
          fill="#1b3f2b"
          stroke="#6ca8c7"
          strokeOpacity="0.58"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path d={CAGRARAY_PATH} fill="#1d442e" stroke="#6ca8c7" strokeOpacity="0.48" strokeWidth="1.3" />
        <path d={BATAN_PATH} fill="#1d442e" stroke="#6ca8c7" strokeOpacity="0.48" strokeWidth="1.3" />
        <path d={RAPU_RAPU_PATH} fill="#1d442e" stroke="#6ca8c7" strokeOpacity="0.55" strokeWidth="1.5" />

        {/* Secondary volcanic peak contours: Malinao & Masaraga */}
        <circle cx={malinao.x} cy={malinao.y} r="32" fill="#133021" fillOpacity="0.6" stroke="rgba(226,232,240,0.16)" strokeWidth="1" />
        <circle cx={malinao.x} cy={malinao.y} r="16" fill="none" stroke="rgba(226,232,240,0.18)" strokeWidth="0.9" />
        <circle cx={masaraga.x} cy={masaraga.y} r="22" fill="#133021" fillOpacity="0.55" stroke="rgba(226,232,240,0.16)" strokeWidth="1" />

        {/* Mayon relief shading & contour rings */}
        <circle cx={mayon.x} cy={mayon.y} r="76" fill="url(#mayonRelief)" />
        <circle cx={mayon.x} cy={mayon.y} r="58" fill="none" stroke="rgba(255,215,1,0.52)" strokeWidth="1.2" strokeDasharray="5 4" />
        <circle cx={mayon.x} cy={mayon.y} r="38" fill="none" stroke="rgba(226,232,240,0.22)" strokeWidth="0.9" />
        <circle cx={mayon.x} cy={mayon.y} r="21" fill="none" stroke="rgba(226,232,240,0.28)" strokeWidth="0.9" />

        {/* Maharlika Highway AH26 */}
        <path
          d={AH26_PATH}
          fill="none"
          stroke="rgba(235, 224, 198, 0.45)"
          strokeWidth="1.6"
          strokeDasharray="4 3"
          strokeLinejoin="round"
        />

        {/* Mayon Peak Symbol */}
        <polygon
          points={`${mayon.x},${mayon.y - 12} ${mayon.x + 11},${mayon.y + 8} ${mayon.x - 11},${mayon.y + 8}`}
          fill="#3b3630"
          stroke="#FFD701"
          strokeWidth="1.6"
        />
        <circle cx={mayon.x} cy={mayon.y - 9} r="2.8" fill="#ff7300" />
        <text
          x={mayon.x}
          y={mayon.y + 21}
          textAnchor="middle"
          fill="#FFD701"
          fontSize="9.5"
          fontWeight="700"
          fontFamily="Outfit, sans-serif"
          letterSpacing="0.8"
        >
          MAYON · 2,463m
        </text>

        {/* 18 LGU Markers */}
        {lgus.map((lgu) => {
          const p = project(lgu.lat, lgu.lng);
          const meta = ALERT_META[lgu.currentLevel];
          const isSelected = selectedLguId === lgu.id;
          const r = isSelected ? 9.5 : lgu.type === 'city' ? 7.5 : 6;

          return (
            <g
              key={lgu.id}
              transform={`translate(${p.x}, ${p.y})`}
              onClick={() => onSelectLgu?.(lgu.id)}
              className={onSelectLgu ? 'cursor-pointer' : ''}
              role={onSelectLgu ? 'button' : undefined}
              tabIndex={onSelectLgu ? 0 : undefined}
              aria-label={`${lgu.name}, ${lgu.currentLevel}`}
              onKeyDown={(e) => {
                if ((e.key === 'Enter' || e.key === ' ') && onSelectLgu) {
                  e.preventDefault();
                  onSelectLgu(lgu.id);
                }
              }}
            >
              {(lgu.currentLevel === 'Alert' || lgu.currentLevel === 'Evacuate' || isSelected) && (
                <circle
                  r={r + 7}
                  fill="none"
                  stroke={meta.hex}
                  strokeWidth={isSelected ? 2.4 : 1.5}
                  strokeOpacity="0.72"
                />
              )}
              <circle r={r} fill={meta.hex} stroke="#071322" strokeWidth="2" />
              {(!compact || isSelected || lgu.type === 'city') && (
                <text
                  y={lgu.id === 'daraga' ? r + 11 : lgu.id === 'legazpi' ? r + 12 : -r - 5}
                  x={lgu.id === 'daraga' ? -8 : lgu.id === 'legazpi' ? 12 : 0}
                  textAnchor="middle"
                  fill={isSelected ? '#FFD701' : '#F1F5F9'}
                  fontSize={isSelected ? 11 : 9.2}
                  fontWeight={isSelected ? '700' : '600'}
                  fontFamily="DM Sans, sans-serif"
                  style={{ textShadow: '0 1px 3px rgba(0,0,0,0.9)' }}
                >
                  {lgu.name.replace(' City', '')}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
