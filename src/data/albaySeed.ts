import type {
  AgencyFeedItem,
  AlertRecord,
  Barangay,
  HazardZone,
  Lgu,
  LguType,
  SensorNode,
  SmsLog,
  StaffAccount,
  Subscriber,
} from '../types/ews';

export const MAYON_COORDS = { lat: 13.2548, lng: 123.6861 };

interface LguCatalogSpec {
  id: string;
  name: string;
  type: LguType;
  lat: number;
  lng: number;
  zone: HazardZone;
  barangays: Array<{ name: string; pop: number; exposure: string }>;
}

const ZONE_HAZARDS: Record<HazardZone, string[]> = {
  mayon_ring: ['Lahar', 'Ashfall', 'Rainfall', 'Typhoon'],
  coastal: ['Storm surge', 'Flood', 'Rainfall', 'Typhoon'],
  inland_upland: ['Flood', 'Landslide', 'Rainfall', 'Typhoon'],
};

/**
 * Geographic catalog of the 18 LGUs of the Province of Albay (3 component cities, 15 municipalities)
 * with approximate town hall coordinates, hazard profile zones, and 4 real high-exposure barangays each.
 * Approximate barangay populations are reference figures pending local MDRRMO sync.
 */
const LGU_SPECS: LguCatalogSpec[] = [
  // Component Cities (3)
  {
    id: 'legazpi',
    name: 'Legazpi City',
    type: 'city',
    lat: 13.1391,
    lng: 123.7438,
    zone: 'mayon_ring',
    barangays: [
      { name: 'Padang', pop: 4620, exposure: 'Mayon lahar gully & PDZ edge' },
      { name: 'Matanag', pop: 2140, exposure: 'Upper Buyuan lahar channel' },
      { name: 'Rawis', pop: 5890, exposure: 'Coastal surge & river mouth' },
      { name: 'Victory Village', pop: 6320, exposure: 'Urban coastal flood zone' },
    ],
  },
  {
    id: 'ligao',
    name: 'Ligao City',
    type: 'city',
    lat: 13.2414,
    lng: 123.5396,
    zone: 'mayon_ring',
    barangays: [
      { name: 'Nabonton', pop: 3250, exposure: 'Western Mayon ashfall corridor' },
      { name: 'Amurao', pop: 2890, exposure: 'Upper river basin runoff' },
      { name: 'Binatagan', pop: 4100, exposure: 'Floodplain & bridge approach' },
      { name: 'Tambo', pop: 1960, exposure: 'Volcanic drainage channel' },
    ],
  },
  {
    id: 'tabaco',
    name: 'Tabaco City',
    type: 'city',
    lat: 13.3589,
    lng: 123.7336,
    zone: 'mayon_ring',
    barangays: [
      { name: 'Buhian', pop: 2780, exposure: 'Mayon slope ashfall & lahar' },
      { name: 'Comon', pop: 3450, exposure: 'Northern lahar gully sector' },
      { name: 'San Roque', pop: 6150, exposure: 'Port surge & tidal flooding' },
      { name: 'Mariroc', pop: 2340, exposure: 'Upland runoff & bridge corridor' },
    ],
  },
  // Municipalities (15)
  {
    id: 'bacacay',
    name: 'Bacacay',
    type: 'municipality',
    lat: 13.2925,
    lng: 123.7924,
    zone: 'coastal',
    barangays: [
      { name: 'Bonga', pop: 2640, exposure: 'Albay Gulf surge corridor' },
      { name: 'Pili', pop: 3120, exposure: 'Low coastal plain' },
      { name: 'Sogod', pop: 2890, exposure: 'Exposed shoreline & seawall' },
      { name: 'San Pedro', pop: 1950, exposure: 'Cagraray coastal strait' },
    ],
  },
  {
    id: 'camalig',
    name: 'Camalig',
    type: 'municipality',
    lat: 13.1806,
    lng: 123.6542,
    zone: 'mayon_ring',
    barangays: [
      { name: 'Anoling', pop: 2480, exposure: 'Quirangay lahar & PDC sector' },
      { name: 'Sua', pop: 1840, exposure: 'Southern Mayon 6km PDZ flank' },
      { name: 'Quirangay', pop: 2110, exposure: 'Major active lahar channel' },
      { name: 'Tumpa', pop: 1620, exposure: 'Ashfall & debris-flow slope' },
    ],
  },
  {
    id: 'daraga',
    name: 'Daraga',
    type: 'municipality',
    lat: 13.1494,
    lng: 123.7117,
    zone: 'mayon_ring',
    barangays: [
      { name: 'Mi-isi', pop: 2940, exposure: 'Mi-isi gully lahar path' },
      { name: 'Budiao', pop: 2210, exposure: 'Old Budiao flood & lahar zone' },
      { name: 'Bañadero', pop: 3820, exposure: 'Yawa River flood terrace' },
      { name: 'Anislag', pop: 5410, exposure: 'Low-lying resettlement runoff' },
    ],
  },
  {
    id: 'guinobatan',
    name: 'Guinobatan',
    type: 'municipality',
    lat: 13.1922,
    lng: 123.5994,
    zone: 'mayon_ring',
    barangays: [
      { name: 'Maninila', pop: 2760, exposure: 'Masarawag-Maninila lahar bank' },
      { name: 'Travesia', pop: 4920, exposure: 'River crossing flash-flood zone' },
      { name: 'Muladbucad Grande', pop: 2430, exposure: 'High-volume ashfall zone' },
      { name: 'Tandarora', pop: 1710, exposure: 'PDZ western slope channel' },
    ],
  },
  {
    id: 'jovellar',
    name: 'Jovellar',
    type: 'municipality',
    lat: 13.0686,
    lng: 123.6003,
    zone: 'inland_upland',
    barangays: [
      { name: 'Bagacay', pop: 1850, exposure: 'Steep upland landslide slope' },
      { name: 'Quitinday', pop: 1420, exposure: 'Quinali tributary ravine' },
      { name: 'San Roque', pop: 2190, exposure: 'Riverbank flash-flood bend' },
      { name: 'Magsaysay', pop: 1680, exposure: 'Ridge road rain-induced slip' },
    ],
  },
  {
    id: 'libon',
    name: 'Libon',
    type: 'municipality',
    lat: 13.2974,
    lng: 123.4375,
    zone: 'inland_upland',
    barangays: [
      { name: 'Buga', pop: 3240, exposure: 'Lake Bato backwater floodplain' },
      { name: 'San Antonio', pop: 2780, exposure: 'Low agricultural basin' },
      { name: 'Zone 4', pop: 3610, exposure: 'Poblacion drainage outflow' },
      { name: 'Pantao', pop: 2150, exposure: 'Western escarpment landslide' },
    ],
  },
  {
    id: 'malilipot',
    name: 'Malilipot',
    type: 'municipality',
    lat: 13.3189,
    lng: 123.7367,
    zone: 'mayon_ring',
    barangays: [
      { name: 'Calbayog', pop: 2540, exposure: 'Mayon northeast lahar plain' },
      { name: 'Canaway', pop: 1980, exposure: 'High ashfall & creek overflow' },
      { name: 'San Roque', pop: 3120, exposure: 'Coastal confluence basin' },
      { name: 'Salvacion', pop: 2410, exposure: 'Flood-prone highway section' },
    ],
  },
  {
    id: 'malinao',
    name: 'Malinao',
    type: 'municipality',
    lat: 13.4017,
    lng: 123.7025,
    zone: 'coastal',
    barangays: [
      { name: 'Baybay', pop: 2890, exposure: 'Lagonoy Gulf wave run-up' },
      { name: 'Sugcad', pop: 2410, exposure: 'Coastal fishing settlements' },
      { name: 'Ogob', pop: 2230, exposure: 'Low river delta flooding' },
      { name: 'Estancia', pop: 1920, exposure: 'Tidal marsh inundation' },
    ],
  },
  {
    id: 'manito',
    name: 'Manito',
    type: 'municipality',
    lat: 13.1233,
    lng: 123.8697,
    zone: 'coastal',
    barangays: [
      { name: 'Balabagon', pop: 2140, exposure: 'Open bay storm surge zone' },
      { name: 'Pawa', pop: 2580, exposure: 'Coastal cliff & shoreline' },
      { name: 'Cawayan', pop: 1870, exposure: 'Creek mouth tidal surge' },
      { name: 'It-Ba', pop: 1640, exposure: 'Exposed jetty road' },
    ],
  },
  {
    id: 'oas',
    name: 'Oas',
    type: 'municipality',
    lat: 13.2589,
    lng: 123.4953,
    zone: 'inland_upland',
    barangays: [
      { name: 'Bongoran', pop: 2650, exposure: 'Lowland rice basin flooding' },
      { name: 'Cagmanaba', pop: 2380, exposure: 'River levee overflow area' },
      { name: 'Ilaor Sur', pop: 2920, exposure: 'Urban stormwater bottleneck' },
      { name: 'Sabino', pop: 1740, exposure: 'Upland soil saturation slope' },
    ],
  },
  {
    id: 'pioduran',
    name: 'Pio Duran',
    type: 'municipality',
    lat: 13.0319,
    lng: 123.4578,
    zone: 'coastal',
    barangays: [
      { name: 'Caratagan', pop: 3180, exposure: 'Ragay Gulf surge & pier' },
      { name: 'Rawis', pop: 2490, exposure: 'Low coastal plain' },
      { name: 'Marigondon', pop: 2120, exposure: 'Estuary flood zone' },
      { name: 'Banawan', pop: 1840, exposure: 'Exposed coastal road' },
    ],
  },
  {
    id: 'polangui',
    name: 'Polangui',
    type: 'municipality',
    lat: 13.2928,
    lng: 123.4856,
    zone: 'inland_upland',
    barangays: [
      { name: 'Ubaliw', pop: 4820, exposure: 'Polangui River urban flood' },
      { name: 'Gabon', pop: 3940, exposure: 'Drainage basin & highway low point' },
      { name: 'Basud', pop: 3420, exposure: 'Quinali floodplain corridor' },
      { name: 'Magurang', pop: 2790, exposure: 'Overflow diversion bank' },
    ],
  },
  {
    id: 'rapurapu',
    name: 'Rapu-Rapu',
    type: 'municipality',
    lat: 13.1869,
    lng: 124.1328,
    zone: 'coastal',
    barangays: [
      { name: 'Poblacion', pop: 3640, exposure: 'Open Pacific storm surge' },
      { name: 'Batan', pop: 2180, exposure: 'Island strait high winds' },
      { name: 'Galicia', pop: 1920, exposure: 'Wave splash & ferry wharf' },
      { name: 'Mancao', pop: 1580, exposure: 'Coastal headland exposure' },
    ],
  },
  {
    id: 'santodomingo',
    name: 'Santo Domingo',
    type: 'municipality',
    lat: 13.2356,
    lng: 123.7764,
    zone: 'mayon_ring',
    barangays: [
      { name: 'Lidong', pop: 2890, exposure: 'Lidong lahar gully outlet' },
      { name: 'Fidel Surtida', pop: 2140, exposure: '6km PDZ ashfall exposure' },
      { name: 'San Fernando', pop: 2610, exposure: 'Coastal surge & runoff' },
      { name: 'Santa Misericordia', pop: 1970, exposure: 'Lower volcanic fan drainage' },
    ],
  },
  {
    id: 'tiwi',
    name: 'Tiwi',
    type: 'municipality',
    lat: 13.4586,
    lng: 123.6814,
    zone: 'coastal',
    barangays: [
      { name: 'Naga', pop: 2960, exposure: 'Lagonoy Gulf coastal surge' },
      { name: 'Bagumbayan', pop: 3120, exposure: 'Low-lying shoreline strip' },
      { name: 'Sogod', pop: 2040, exposure: 'Geothermal hill runoff' },
      { name: 'Coro-Coro', pop: 1780, exposure: 'Creek delta flood zone' },
    ],
  },
];

// Malilipot and Malinao share the first three letters; give Malinao its own
// station code so sensor and siren node IDs stay unique.
const NODE_CODE_OVERRIDES: Record<string, string> = { malinao: 'MLN' };

export function buildInitialData(): {
  lgus: Lgu[];
  barangays: Barangay[];
  nodes: SensorNode[];
  subscribers: Subscriber[];
  alerts: AlertRecord[];
  smsLogs: SmsLog[];
  staffAccounts: StaffAccount[];
  agencyFeeds: AgencyFeedItem[];
} {
  const nowIso = new Date().toISOString();

  // Neutral zeroed readings before live Open-Meteo / GloFAS / USGS data arrives
  const lgus: Lgu[] = LGU_SPECS.map((spec) => ({
    id: spec.id,
    name: spec.name,
    type: spec.type,
    lat: spec.lat,
    lng: spec.lng,
    zone: spec.zone,
    hazardProfile: ZONE_HAZARDS[spec.zone],
    hasSeismic: spec.zone === 'mayon_ring',
    currentLevel: 'Normal',
    dominantHazard: 'Awaiting live feed',
    readings: {
      rainfall: 0,
      waterLevel: 0,
      seismic: 0,
      wind: 0,
    },
    rainfallHistory: [],
    lastUpdated: nowIso,
    headlineEn: `${spec.name}: Fetching live meteorological and hazard telemetry.`,
    headlineFil: `${spec.name}: Kinukuha ang live na datos ng panahon at hazard.`,
    riverDischargeM3s: null,
    riverSource: 'Open-Meteo runoff model',
    windGustsKph: 0,
    humidityPct: 0,
    pressureHpa: 0,
    soilMoisture: 0,
    rainfall24hMm: 0,
    dataSourceLabel: 'Pending live sync',
  }));

  const barangays: Barangay[] = [];
  for (const spec of LGU_SPECS) {
    spec.barangays.forEach((b, idx) => {
      barangays.push({
        id: `${spec.id}-b${idx + 1}`,
        lguId: spec.id,
        name: b.name,
        population: b.pop,
        status: 'Normal',
        exposureNote: b.exposure,
      });
    });
  }

  // Station catalog backed by real public telemetry APIs (no fabricated battery/signal values)
  const nodes: SensorNode[] = [];
  for (const spec of LGU_SPECS) {
    const code = NODE_CODE_OVERRIDES[spec.id] ?? spec.id.slice(0, 3).toUpperCase();
    nodes.push(
      {
        id: `ND-${code}-RN1`,
        lguId: spec.id,
        type: 'Rain Gauge',
        location: `${spec.lat.toFixed(4)}°N, ${spec.lng.toFixed(4)}°E`,
        lastSeen: nowIso,
        battery: null,
        signal: null,
        online: false,
        source: 'Open-Meteo Forecast API',
      },
      {
        id: `ND-${code}-WL1`,
        lguId: spec.id,
        type: 'Water Level',
        location: `${spec.barangays[1].name} basin`,
        lastSeen: nowIso,
        battery: null,
        signal: null,
        online: false,
        source: 'GloFAS / Open-Meteo Hydrology',
      },
      {
        id: `ND-${code}-WN1`,
        lguId: spec.id,
        type: 'Anemometer',
        location: `${spec.name} grid cell`,
        lastSeen: nowIso,
        battery: null,
        signal: null,
        online: false,
        source: 'Open-Meteo 10m Wind',
      },
      {
        id: `ND-${code}-SR1`,
        lguId: spec.id,
        type: 'Siren Relay',
        location: `${spec.barangays[0].name} Plaza (pilot stub)`,
        lastSeen: nowIso,
        battery: null,
        signal: null,
        online: true,
        source: 'Pilot software stub',
      }
    );

    if (spec.zone === 'mayon_ring') {
      nodes.push({
        id: `ND-${code}-SM1`,
        lguId: spec.id,
        type: 'Seismic (RSAM)',
        location: 'Mayon region (180km radius)',
        lastSeen: nowIso,
        battery: null,
        signal: null,
        online: false,
        source: 'USGS FDSN Earthquake API',
      });
    }
  }

  const staffAccounts: StaffAccount[] = [
    {
      id: 'staff-pdrrmo',
      username: 'pdrrmo.admin',
      displayName: 'Provincial PDRRMO Admin',
      role: 'admin',
      group: 'Provincial',
      office: 'Albay Provincial Disaster Risk Reduction & Management Office',
    },
    ...LGU_SPECS.filter((s) => s.type === 'city').map((s) => ({
      id: `staff-${s.id}`,
      username: `${s.id}.cdrrmo`,
      displayName: `${s.name} Operator`,
      role: 'lgu' as const,
      lguId: s.id,
      group: 'Component cities' as const,
      office: `${s.name} CDRRMO`,
    })),
    ...LGU_SPECS.filter((s) => s.type === 'municipality').map((s) => ({
      id: `staff-${s.id}`,
      username: `${s.id}.mdrrmo`,
      displayName: `${s.name} Operator`,
      role: 'lgu' as const,
      lguId: s.id,
      group: 'Municipalities' as const,
      office: `${s.name} MDRRMO`,
    })),
  ];

  // Clean registries: ZERO mock people, ZERO mock phone numbers, ZERO fake SMS logs, ZERO fake alerts
  return {
    lgus,
    barangays,
    nodes,
    subscribers: [],
    alerts: [],
    smsLogs: [],
    staffAccounts,
    agencyFeeds: [],
  };
}
