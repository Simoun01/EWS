import * as THREE from 'three';
import { MAYON_COORDS } from '../data/albaySeed';
import type { Lgu } from '../types/ews';

export const TERRAIN_SIZE = 56;
export const TERRAIN_SEGS = 192;

export function latLngToWorld(lat: number, lng: number): { x: number; z: number } {
  return {
    x: (lng - MAYON_COORDS.lng) * 28.5,
    z: -(lat - MAYON_COORDS.lat) * 28.5,
  };
}

function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function smoothNoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

export function fbm(x: number, y: number, octaves = 4): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    value += amp * smoothNoise(x * freq, y * freq);
    freq *= 2.04;
    amp *= 0.5;
  }
  return value;
}

// World +x is East, +z is South (z = -(lat - mayon.lat) * 28.5)
const MAINLAND_POLY: Array<[number, number]> = [
  [-9.8, -3.5],
  [-8.0, -5.8],
  [-5.2, -7.2],
  [-2.6, -7.8],
  [0.2, -6.9],
  [1.6, -5.1],
  [2.5, -3.2],
  [3.4, -1.6],
  [2.7, 0.8],
  [2.4, 2.2],
  [4.1, 3.2],
  [6.3, 3.5],
  [5.7, 5.2],
  [2.6, 5.7],
  [-0.3, 4.9],
  [-3.0, 5.8],
  [-5.6, 7.1],
  [-7.9, 6.9],
  [-8.8, 5.0],
  [-9.1, 2.1],
  [-8.4, -0.4],
];

const CAGARAY_POLY: Array<[number, number]> = [
  [3.3, -2.6],
  [5.2, -3.1],
  [6.1, -1.7],
  [5.0, -0.6],
  [3.3, -1.1],
];

const BATAN_POLY: Array<[number, number]> = [
  [6.3, -1.5],
  [8.8, -1.9],
  [9.6, -0.5],
  [8.0, 0.1],
  [6.2, -0.6],
];

const RAPU_RAPU_POLY: Array<[number, number]> = [
  [10.2, 1.1],
  [13.7, 0.7],
  [14.8, 1.9],
  [13.5, 3.0],
  [10.4, 2.6],
];

// Nearby Camarines Sur & Sorsogon border peninsulas (organic curved shapes)
const NORTH_BORDER_POLY: Array<[number, number]> = [
  [-15.5, -16.8],
  [-10.2, -17.5],
  [-6.2, -16.0],
  [-2.8, -14.2],
  [-2.0, -11.4],
  [-2.2, -9.0],
  [-3.8, -8.0],
  [-6.4, -7.2],
  [-9.1, -5.8],
  [-12.5, -5.4],
  [-15.5, -9.8],
];

const SOUTH_BORDER_POLY: Array<[number, number]> = [
  [-9.0, 7.6],
  [-5.2, 7.6],
  [-1.2, 6.6],
  [2.5, 6.0],
  [5.8, 5.8],
  [7.4, 7.4],
  [8.4, 10.6],
  [6.6, 14.5],
  [1.8, 15.2],
  [-4.2, 14.8],
  [-9.4, 13.6],
  [-11.2, 10.4],
];

const ALL_LAND_POLYS = [
  { poly: MAINLAND_POLY },
  { poly: CAGARAY_POLY },
  { poly: BATAN_POLY },
  { poly: RAPU_RAPU_POLY },
  { poly: NORTH_BORDER_POLY },
  { poly: SOUTH_BORDER_POLY },
];

function pointInPoly(x: number, z: number, poly: Array<[number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const zi = poly[i][1];
    const xj = poly[j][0];
    const zj = poly[j][1];
    const intersect = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function distToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const vx = bx - ax;
  const vz = bz - az;
  const wx = px - ax;
  const wz = pz - az;
  const lenSq = vx * vx + vz * vz + 1e-9;
  const t = Math.max(0, Math.min(1, (wx * vx + wz * vz) / lenSq));
  return Math.hypot(px - (ax + vx * t), pz - (az + vz * t));
}

function signedDistanceToPoly(x: number, z: number, poly: Array<[number, number]>): number {
  let minD = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const d = distToSegment(x, z, poly[j][0], poly[j][1], poly[i][0], poly[i][1]);
    if (d < minD) minD = d;
  }
  return pointInPoly(x, z, poly) ? minD : -minD;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

const VOLCANOES = [
  { name: 'Mayon', x: 0, z: 0, radius: 3.55, height: 3.4, gullyAmp: 0.27, crater: true },
  { name: 'Malinao', x: -1.6, z: -4.25, radius: 2.35, height: 1.62, gullyAmp: 0.13, crater: false },
  { name: 'Masaraga', x: -2.4, z: -1.7, radius: 1.8, height: 1.28, gullyAmp: 0.09, crater: false },
  { name: 'Manito Ridge', x: 3.6, z: 4.1, radius: 2.1, height: 0.78, gullyAmp: 0.06, crater: false },
  { name: 'Pio Duran Hills', x: -5.6, z: 4.4, radius: 2.4, height: 0.68, gullyAmp: 0.05, crater: false },
  { name: 'Rapu-Rapu Ridge', x: 12.1, z: 1.85, radius: 1.9, height: 0.72, gullyAmp: 0.05, crater: false },
];

const HIGHWAY_ROUTES: Array<Array<[number, number]>> = [
  // AH26 Mainline
  [
    [-7.6, -2.5],
    [-5.8, -1.0],
    [-5.1, 0.2],
    [-4.3, 1.0],
    [-3.1, 2.0],
    [-1.9, 2.5],
    [-0.9, 3.0],
    [0.1, 3.3],
    [1.1, 3.2],
  ],
  // Eastern Coastal Road
  [
    [1.1, 3.2],
    [2.0, 1.2],
    [2.2, -0.5],
    [2.0, -2.0],
    [1.4, -3.5],
    [0.6, -4.7],
    [-0.9, -5.8],
  ],
  // Ligao -> Pio Duran
  [
    [-4.3, 1.0],
    [-5.2, 2.7],
    [-6.1, 4.7],
    [-6.9, 6.0],
  ],
  // Legazpi -> Manito
  [
    [1.1, 3.2],
    [2.9, 3.6],
    [4.8, 3.8],
  ],
];

export function getCoastDistance(x: number, z: number): { sd: number; isBorder: boolean } {
  const warp = (fbm(x * 0.34 + 11.4, z * 0.34 - 4.7, 4) - 0.5) * 1.45;
  let best = -Infinity;
  let isBorder = false;
  for (let i = 0; i < ALL_LAND_POLYS.length; i++) {
    const entry = ALL_LAND_POLYS[i];
    const sd = signedDistanceToPoly(x, z, entry.poly) + warp * 0.68;
    if (sd > best) {
      best = sd;
      isBorder = i >= 4;
    }
  }
  const edgeDist = Math.min(TERRAIN_SIZE / 2 - Math.abs(x), TERRAIN_SIZE / 2 - Math.abs(z));
  if (edgeDist < 6.0) {
    best -= (6.0 - edgeDist) * 0.8;
  }
  return { sd: best, isBorder };
}

export function terrainHeightAt(x: number, z: number): number {
  const { sd, isBorder } = getCoastDistance(x, z);
  if (sd <= 0) {
    return Math.max(-0.75, sd * 0.32 * (0.55 + 0.35 * fbm(x * 0.25, z * 0.25, 2)));
  }

  const landFactor = smoothstep(0, 1.1, sd);
  const ridgeNoise = fbm(x * 0.42 + 3.2, z * 0.42 - 7.1, 4);
  const microRelief = (fbm(x * 1.4 - 4.1, z * 1.4 + 2.7, 3) - 0.5) * 0.1;
  let elev = (0.14 + ridgeNoise * 0.32 + microRelief) * landFactor * (isBorder ? 0.6 : 1.0);

  for (const v of VOLCANOES) {
    const dx = x - v.x;
    const dz = z - v.z;
    const d = Math.hypot(dx, dz);
    if (d < v.radius * 1.45) {
      const norm = d / v.radius;
      let cone = v.height * Math.exp(-norm * norm * 1.92) * smoothstep(1.42, 0.16, norm);
      if (v.crater) {
        const peakBonus = 1.72 * Math.exp(-Math.pow(d / 0.98, 1.44));
        cone += peakBonus;
        const rimAng = Math.atan2(dz, dx);
        const rimJagged = Math.sin(rimAng * 7) * 0.06 + Math.cos(rimAng * 11) * 0.035;
        if (d < 0.42) {
          const rimRing = Math.exp(-Math.pow((d - 0.27) / 0.1, 2)) * (0.14 + rimJagged);
          const dip = smoothstep(0.28, 0.03, d) * 0.46;
          cone += rimRing - dip;
        }
      }
      const angle = Math.atan2(dz, dx);
      const gullyNoise = fbm(dx * 1.55 + 2.1, dz * 1.55 - 1.3, 3);
      const gullyWave =
        Math.sin(angle * 16 + gullyNoise * 1.85) * 0.55 +
        Math.sin(angle * 31 - gullyNoise * 1.1) * 0.35 +
        Math.cos(angle * 9 + 0.5) * 0.2;
      const gullyMask = smoothstep(0.14, 0.6, norm) * smoothstep(1.3, 0.42, norm);
      cone += gullyWave * v.gullyAmp * gullyMask;
      elev += cone * smoothstep(0, 0.45, sd + 0.35);
    }
  }

  if (isBorder) {
    elev += 0.22 * fbm(x * 0.44 - 2.0, z * 0.44 + 6.5, 3) * landFactor;
  }

  return elev;
}

export function buildAlbayTerrainGeometry(): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, TERRAIN_SEGS, TERRAIN_SEGS);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, terrainHeightAt(x, z));
  }
  geo.computeVertexNormals();
  return geo;
}

export interface TerrainTextures {
  albedo: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
  emissive: THREE.CanvasTexture;
  coastMask: THREE.CanvasTexture;
  smokeSprite: THREE.CanvasTexture;
  glowSprite: THREE.CanvasTexture;
  dispose: () => void;
}

function createSoftSprite(innerColor: string, midColor: string): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, innerColor);
  grad.addColorStop(0.4, midColor);
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates high-resolution satellite albedo, tangent-space normalMap, roughnessMap,
 * night-ops emissive city-light map, and coastal distance mask for the GLSL ocean shader.
 */
export function generateTerrainTextures(lgus: Lgu[], maxAniso: number): TerrainTextures {
  const size = 1024;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;
  const aImg = aCtx.createImageData(size, size);
  const aData = aImg.data;

  const normCanvas = document.createElement('canvas');
  normCanvas.width = size;
  normCanvas.height = size;
  const nCtx = normCanvas.getContext('2d')!;
  const nImg = nCtx.createImageData(size, size);
  const nData = nImg.data;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);
  const rData = rImg.data;

  const coastCanvas = document.createElement('canvas');
  coastCanvas.width = 512;
  coastCanvas.height = 512;
  const cCtx = coastCanvas.getContext('2d')!;
  const cImg = cCtx.createImageData(512, 512);
  const cData = cImg.data;

  // Heightfield cache at 1024x1024 for crisp tangent-space normal calculation
  const heights = new Float32Array(size * size);
  for (let py = 0; py < size; py++) {
    const z = (py / (size - 1) - 0.5) * TERRAIN_SIZE;
    for (let px = 0; px < size; px++) {
      const x = (px / (size - 1) - 0.5) * TERRAIN_SIZE;
      heights[py * size + px] = terrainHeightAt(x, z);
    }
  }

  const eps = TERRAIN_SIZE / size;
  const normalStrength = 3.2;

  for (let py = 0; py < size; py++) {
    const z = (py / (size - 1) - 0.5) * TERRAIN_SIZE;
    const py0 = Math.max(0, py - 1);
    const py1 = Math.min(size - 1, py + 1);
    for (let px = 0; px < size; px++) {
      const x = (px / (size - 1) - 0.5) * TERRAIN_SIZE;
      const px0 = Math.max(0, px - 1);
      const px1 = Math.min(size - 1, px + 1);

      const h = heights[py * size + px];
      const hx0 = heights[py * size + px0];
      const hx1 = heights[py * size + px1];
      const hz0 = heights[py0 * size + px];
      const hz1 = heights[py1 * size + px];

      const microBump = fbm(x * 3.8 + 1.1, z * 3.8 - 2.3, 2) - 0.5;
      const dx = ((hx0 - hx1) / (eps * 2)) * normalStrength + microBump * 0.24;
      const dz = ((hz0 - hz1) / (eps * 2)) * normalStrength + microBump * 0.24;
      const invLen = 1 / Math.hypot(dx, dz, 1.0);
      const nx = dx * invLen;
      const ny = dz * invLen;
      const nz = invLen;

      const idx = (py * size + px) * 4;
      nData[idx] = Math.floor((nx * 0.5 + 0.5) * 255);
      nData[idx + 1] = Math.floor((ny * 0.5 + 0.5) * 255);
      nData[idx + 2] = Math.floor((nz * 0.5 + 0.5) * 255);
      nData[idx + 3] = 255;

      const { sd, isBorder } = getCoastDistance(x, z);
      const slope = Math.hypot((hx1 - hx0) / (eps * 2), (hz1 - hz0) / (eps * 2));
      const detail = fbm(x * 1.45 + 5.3, z * 1.45 + 2.1, 3);
      const macro = fbm(x * 0.28 - 1.7, z * 0.28 + 8.4, 3);
      const canopy = fbm(x * 4.5 - 3.0, z * 4.5 + 1.9, 2);

      let r = 0;
      let g = 0;
      let b = 0;
      let rough = 220;

      if (sd <= 0.0) {
        const depth = clamp01(-sd / 3.4);
        const shelf = clamp01(1 - -sd / 1.15);
        r = 5 + (1 - depth) * 14 + shelf * 28;
        g = 24 + (1 - depth) * 52 + shelf * 56;
        b = 46 + (1 - depth) * 68 + shelf * 44;
        rough = 68;
      } else {
        const distMayon = Math.hypot(x, z);
        const mayonAngle = Math.atan2(z, x);

        // Coastal volcanic black/olive sandy beach rim
        if (sd < 0.2) {
          r = 92 + detail * 28;
          g = 96 + detail * 22;
          b = 76 + detail * 18;
          rough = 205;
        } else {
          // Lush tropical rainforest & rice-field lowland mosaic
          const farmPatch = smoothstep(0.45, 0.72, macro) * smoothstep(0.65, 0.15, h);
          r = 26 + macro * 26 + canopy * 18 + farmPatch * 28;
          g = 72 + macro * 38 + canopy * 28 + farmPatch * 22;
          b = 34 + macro * 14 + canopy * 10 - farmPatch * 4;
          rough = 216 + canopy * 24;

          // Rich darker montane cloud forest on volcanic mid-slopes
          const montane = smoothstep(0.45, 1.55, h);
          r = r * (1 - montane * 0.42) + 18 * montane * 0.42;
          g = g * (1 - montane * 0.34) + 54 * montane * 0.34;
          b = b * (1 - montane * 0.3) + 28 * montane * 0.3;

          // Radiating ash/lahar gullies on Mayon
          const laharFactor =
            clamp01(Math.sin(mayonAngle * 16 + detail * 1.45) - 0.32) *
            smoothstep(3.55, 1.05, distMayon) *
            smoothstep(0.28, 0.78, distMayon);
          if (laharFactor > 0) {
            const blend = clamp01(laharFactor * 1.45);
            r = r * (1 - blend) + (82 + detail * 30) * blend;
            g = g * (1 - blend) + (75 + detail * 24) * blend;
            b = b * (1 - blend) + (68 + detail * 20) * blend;
            rough = 240;
          }

          // Dark cooling basaltic lava flows down SE & SW sectors (Bonga / Miisi / Mabinit style)
          const lavaSe = Math.exp(-Math.pow((mayonAngle - 1.15) / 0.18, 2));
          const lavaSw = Math.exp(-Math.pow((mayonAngle - 2.05) / 0.14, 2));
          const lavaFlow = (lavaSe + lavaSw * 0.8) * smoothstep(2.45, 0.8, distMayon) * smoothstep(0.24, 0.52, distMayon);
          if (lavaFlow > 0.08) {
            const lb = clamp01(lavaFlow * (0.75 + detail * 0.4));
            r = r * (1 - lb) + (36 + detail * 18) * lb;
            g = g * (1 - lb) + (33 + detail * 16) * lb;
            b = b * (1 - lb) + (32 + detail * 16) * lb;
            rough = 195;
          }

          // Exposed volcanic tuff / andesite rock at high altitude & steep ridges
          const noisyAlt = h + (detail - 0.5) * 0.92 + Math.sin(mayonAngle * 16) * 0.28;
          const rockMask = clamp01(smoothstep(1.55, 3.35, noisyAlt) + smoothstep(0.85, 1.5, slope) * 0.52);
          if (rockMask > 0) {
            const rCol = 64 + detail * 38;
            const gCol = 58 + detail * 30;
            const bCol = 52 + detail * 26;
            r = r * (1 - rockMask) + rCol * rockMask;
            g = g * (1 - rockMask) + gCol * rockMask;
            b = b * (1 - rockMask) + bCol * rockMask;
            rough = 244;
          }

          // Scorched summit rim & subtle sulfur tint
          if (distMayon < 0.72) {
            const rim = smoothstep(0.72, 0.18, distMayon);
            r = r * (1 - rim * 0.65) + (98 + detail * 34) * rim * 0.65;
            g = g * (1 - rim * 0.65) + (74 + detail * 26) * rim * 0.65;
            b = b * (1 - rim * 0.65) + (50 + detail * 20) * rim * 0.65;
          }
        }

        if (isBorder) {
          r = r * 0.34 + 14;
          g = g * 0.4 + 28;
          b = b * 0.52 + 42;
        }
      }

      const shade = clamp01(0.85 + ((hx0 - hx1) * 1.15 + (hz0 - hz1) * 0.85) * 2.4);
      aData[idx] = Math.min(255, Math.max(0, r * shade));
      aData[idx + 1] = Math.min(255, Math.max(0, g * shade));
      aData[idx + 2] = Math.min(255, Math.max(0, b * shade));
      aData[idx + 3] = 255;

      const rByte = Math.min(255, Math.max(0, rough));
      rData[idx] = rByte;
      rData[idx + 1] = rByte;
      rData[idx + 2] = rByte;
      rData[idx + 3] = 255;
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  nCtx.putImageData(nImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  // Coast signed-distance texture for animated ocean surf foam & turquoise lagoon absorption
  for (let py = 0; py < 512; py++) {
    const z = (py / 511 - 0.5) * TERRAIN_SIZE;
    for (let px = 0; px < 512; px++) {
      const x = (px / 511 - 0.5) * TERRAIN_SIZE;
      const { sd } = getCoastDistance(x, z);
      // Map sd [-4.0 .. +1.0] -> [0 .. 255], where shoreline (sd = 0) is ~204
      const byteVal = Math.floor(clamp01((sd + 4.0) / 5.0) * 255);
      const idx = (py * 512 + px) * 4;
      cData[idx] = byteVal;
      cData[idx + 1] = byteVal;
      cData[idx + 2] = byteVal;
      cData[idx + 3] = 255;
    }
  }
  cCtx.putImageData(cImg, 0, 0);

  const toPx = (wx: number, wz: number): [number, number] => [
    ((wx / TERRAIN_SIZE) + 0.5) * size,
    ((wz / TERRAIN_SIZE) + 0.5) * size,
  ];

  // Emissive map for warm city glows + AH26 highway network
  const emCanvas = document.createElement('canvas');
  emCanvas.width = size;
  emCanvas.height = size;
  const eCtx = emCanvas.getContext('2d')!;
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, size, size);

  for (const route of HIGHWAY_ROUTES) {
    aCtx.beginPath();
    eCtx.beginPath();
    route.forEach(([wx, wz], i) => {
      const [px, py] = toPx(wx, wz);
      if (i === 0) {
        aCtx.moveTo(px, py);
        eCtx.moveTo(px, py);
      } else {
        aCtx.lineTo(px, py);
        eCtx.lineTo(px, py);
      }
    });
    aCtx.strokeStyle = 'rgba(218, 208, 184, 0.45)';
    aCtx.lineWidth = 2.4;
    aCtx.lineCap = 'round';
    aCtx.lineJoin = 'round';
    aCtx.stroke();

    eCtx.strokeStyle = 'rgba(255, 198, 92, 0.28)';
    eCtx.lineWidth = 2.0;
    eCtx.lineCap = 'round';
    eCtx.lineJoin = 'round';
    eCtx.stroke();
  }

  for (const lgu of lgus) {
    const w = latLngToWorld(lgu.lat, lgu.lng);
    const [cx, cy] = toPx(w.x, w.z);
    const radius = lgu.type === 'city' ? 24 : 13;

    const grad = eCtx.createRadialGradient(cx, cy, 1, cx, cy, radius);
    grad.addColorStop(0, lgu.type === 'city' ? 'rgba(255, 218, 134, 0.72)' : 'rgba(255, 202, 114, 0.42)');
    grad.addColorStop(0.55, lgu.type === 'city' ? 'rgba(230, 162, 68, 0.28)' : 'rgba(230, 162, 68, 0.14)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    eCtx.fillStyle = grad;
    eCtx.beginPath();
    eCtx.arc(cx, cy, radius, 0, Math.PI * 2);
    eCtx.fill();

    const aGrad = aCtx.createRadialGradient(cx, cy, 1, cx, cy, radius * 0.7);
    aGrad.addColorStop(0, 'rgba(146, 140, 130, 0.58)');
    aGrad.addColorStop(1, 'rgba(146, 140, 130, 0)');
    aCtx.fillStyle = aGrad;
    aCtx.beginPath();
    aCtx.arc(cx, cy, radius * 0.7, 0, Math.PI * 2);
    aCtx.fill();
  }

  // Subtle golden provincial coastline boundary accent
  aCtx.save();
  aCtx.setLineDash([6, 5]);
  aCtx.beginPath();
  MAINLAND_POLY.forEach(([wx, wz], i) => {
    const [px, py] = toPx(wx, wz);
    if (i === 0) aCtx.moveTo(px, py);
    else aCtx.lineTo(px, py);
  });
  aCtx.closePath();
  aCtx.strokeStyle = 'rgba(255, 215, 1, 0.26)';
  aCtx.lineWidth = 1.5;
  aCtx.stroke();
  aCtx.restore();

  const albedo = new THREE.CanvasTexture(albedoCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.anisotropy = maxAniso;

  const normal = new THREE.CanvasTexture(normCanvas);
  normal.anisotropy = maxAniso;

  const roughness = new THREE.CanvasTexture(roughCanvas);
  roughness.anisotropy = maxAniso;

  const emissive = new THREE.CanvasTexture(emCanvas);
  emissive.colorSpace = THREE.SRGBColorSpace;
  emissive.anisotropy = maxAniso;

  const coastMask = new THREE.CanvasTexture(coastCanvas);
  coastMask.wrapS = THREE.ClampToEdgeWrapping;
  coastMask.wrapT = THREE.ClampToEdgeWrapping;

  const smokeSprite = createSoftSprite('rgba(242, 238, 230, 0.80)', 'rgba(195, 206, 220, 0.34)');
  const glowSprite = createSoftSprite('rgba(255, 170, 50, 0.92)', 'rgba(255, 80, 15, 0.32)');

  return {
    albedo,
    normal,
    roughness,
    emissive,
    coastMask,
    smokeSprite,
    glowSprite,
    dispose: () => {
      albedo.dispose();
      normal.dispose();
      roughness.dispose();
      emissive.dispose();
      coastMask.dispose();
      smokeSprite.dispose();
      glowSprite.dispose();
    },
  };
}

export interface TreeInstance {
  x: number;
  y: number;
  z: number;
  scale: number;
  tint: number;
}

export interface BuildingInstance {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rotY: number;
  lit: boolean;
}

/**
 * Generates deterministic rainforest canopy clusters and coastal settlement buildings
 * grounded on Albay's real 3D heightfield for human scale.
 */
export function generateLandscapeProps(lgus: Lgu[]): {
  trees: TreeInstance[];
  buildings: BuildingInstance[];
} {
  const trees: TreeInstance[] = [];
  for (let i = 0; i < 680; i++) {
    const rx = (hash2(i * 1.31, 4.7) - 0.5) * 28.0;
    const rz = (hash2(7.3, i * 1.77) - 0.5) * 18.0;
    const { sd, isBorder } = getCoastDistance(rx, rz);
    if (sd < 0.25 || isBorder) continue;
    const h = terrainHeightAt(rx, rz);
    // Keep high rocky Mayon cone clear of trees
    if (h > 1.75 || h < 0.08) continue;
    // Skip right on top of city hubs
    let tooCloseToCity = false;
    for (const lgu of lgus) {
      const w = latLngToWorld(lgu.lat, lgu.lng);
      if (Math.hypot(rx - w.x, rz - w.z) < (lgu.type === 'city' ? 0.85 : 0.48)) {
        tooCloseToCity = true;
        break;
      }
    }
    if (tooCloseToCity) continue;

    trees.push({
      x: rx,
      y: h,
      z: rz,
      scale: 0.055 + hash2(i, i * 0.37) * 0.055,
      tint: hash2(i * 2.1, 9.4),
    });
  }

  const buildings: BuildingInstance[] = [];
  for (const lgu of lgus) {
    const w = latLngToWorld(lgu.lat, lgu.lng);
    const count = lgu.type === 'city' ? 18 : 6;
    const spread = lgu.type === 'city' ? 0.68 : 0.34;
    for (let j = 0; j < count; j++) {
      const ang = hash2(j * 3.1 + w.x, w.z) * Math.PI * 2;
      const dist = 0.08 + hash2(w.x, j * 1.9 + w.z) * spread;
      const bx = w.x + Math.cos(ang) * dist;
      const bz = w.z + Math.sin(ang) * dist;
      const { sd } = getCoastDistance(bx, bz);
      if (sd < 0.08) continue;
      const by = terrainHeightAt(bx, bz);
      const sx = 0.05 + hash2(bx, j) * (lgu.type === 'city' ? 0.09 : 0.05);
      const sz = 0.05 + hash2(j, bz) * (lgu.type === 'city' ? 0.09 : 0.05);
      const sy = 0.045 + hash2(bx + j, bz) * (lgu.type === 'city' ? 0.14 : 0.05);
      buildings.push({
        x: bx,
        y: by + sy * 0.42,
        z: bz,
        sx,
        sy,
        sz,
        rotY: hash2(j, bx) * Math.PI,
        lit: hash2(bx * 2.2, bz * 3.1) > 0.32,
      });
    }
  }

  return { trees, buildings };
}
