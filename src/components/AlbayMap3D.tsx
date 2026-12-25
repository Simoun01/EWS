import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Lgu } from '../types/ews';
import { ALERT_META, ALERT_RANK } from '../utils/thresholds';
import {
  TERRAIN_SIZE,
  buildAlbayTerrainGeometry,
  generateLandscapeProps,
  generateTerrainTextures,
  latLngToWorld,
  terrainHeightAt,
} from '../utils/albayTerrain';
import { AlbayMap2D } from './AlbayMap2D';
import { AlertLegend } from './AlertBadge';

interface AlbayMap3DProps {
  lgus: Lgu[];
  selectedLguId?: string | null;
  onSelectLgu?: (lguId: string) => void;
  focusLguId?: string | null;
  heightClass?: string;
  showLegend?: boolean;
  autoRotate?: boolean;
}

type CameraPreset = 'overview' | 'mayon' | 'legazpi' | 'coast';

const KEY_LABEL_IDS = new Set([
  'legazpi',
  'tabaco',
  'ligao',
  'tiwi',
  'polangui',
  'pioduran',
  'rapurapu',
  'manito',
]);

const SUN_DIR = new THREE.Vector3(20, 19, 14).normalize();
const FOG_HEX = '#16324d';

function detectSoftwareGl(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createSkyDome(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(115, 36, 22);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color('#06111e') },
      midColor: { value: new THREE.Color('#0e2842') },
      horizonColor: { value: new THREE.Color('#274c6b') },
      sunWarmColor: { value: new THREE.Color('#f7b267') },
      sunCoreColor: { value: new THREE.Color('#fff5d6') },
      uSunDir: { value: SUN_DIR.clone() },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 sunWarmColor;
      uniform vec3 sunCoreColor;
      uniform vec3 uSunDir;
      varying vec3 vWorldDir;
      void main() {
        vec3 d = normalize(vWorldDir);
        float h = clamp(d.y, 0.0, 1.0);
        vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.24, h));
        col = mix(col, topColor, smoothstep(0.20, 0.72, h));

        float sunAmt = max(dot(d, normalize(uSunDir)), 0.0);
        // Wide golden-hour atmospheric scatter
        col = mix(col, sunWarmColor, pow(sunAmt, 6.0) * 0.34 * (1.0 - smoothstep(0.25, 0.9, h)));
        // Tight Mie bloom halo
        col += sunWarmColor * pow(sunAmt, 42.0) * 0.55;
        // Crisp solar disk
        col += sunCoreColor * smoothstep(0.9965, 0.9992, sunAmt) * 1.1;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return new THREE.Mesh(geo, mat);
}

function createOceanMaterial(coastMask: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uCoastMask: { value: coastMask },
      uTerrainSize: { value: TERRAIN_SIZE },
      uSunDir: { value: SUN_DIR.clone() },
      uFogColor: { value: new THREE.Color(FOG_HEX) },
      uDeepColor: { value: new THREE.Color('#09243b') },
      uMidColor: { value: new THREE.Color('#0d3b5c') },
      uShallowColor: { value: new THREE.Color('#198296') },
      uSkyRefl: { value: new THREE.Color('#4d89b3') },
      uSunColor: { value: new THREE.Color('#ffdca8') },
      uFoamColor: { value: new THREE.Color('#e6f4fb') },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform sampler2D uCoastMask;
      uniform float uTerrainSize;
      uniform vec3 uSunDir;
      uniform vec3 uFogColor;
      uniform vec3 uDeepColor;
      uniform vec3 uMidColor;
      uniform vec3 uShallowColor;
      uniform vec3 uSkyRefl;
      uniform vec3 uSunColor;
      uniform vec3 uFoamColor;
      varying vec3 vWorldPos;

      float waveHeight(vec2 p, float t) {
        float w1 = sin(dot(p, vec2(0.85, 0.52)) * 1.65 + t * 1.15);
        float w2 = sin(dot(p, vec2(-0.62, 0.78)) * 2.35 - t * 0.92);
        float w3 = cos(dot(p, vec2(0.28, -0.96)) * 3.9 + t * 1.45) * 0.55;
        float w4 = sin(dot(p, vec2(0.95, -0.31)) * 5.8 - t * 1.85) * 0.30;
        return (w1 + w2 + w3 + w4) * 0.045;
      }

      void main() {
        vec2 uv = vec2(
          vWorldPos.x / uTerrainSize + 0.5,
          0.5 - vWorldPos.z / uTerrainSize
        );
        float inBounds = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
        float coastRaw = inBounds > 0.5 ? texture2D(uCoastMask, clamp(uv, 0.0, 1.0)).r : 0.0;
        // coastRaw maps sd [-4.0 .. +1.0] -> [0 .. 1]
        float sd = coastRaw * 5.0 - 4.0;

        // Smooth edge disappearance over dry land beaches
        if (sd > 0.08) discard;
        float edgeAlpha = 1.0 - smoothstep(-0.04, 0.08, sd);

        // Distance from camera to damp high-frequency waves far away (avoids moire)
        float distCam = length(cameraPosition - vWorldPos);
        float waveFade = 1.0 - smoothstep(18.0, 75.0, distCam);

        vec2 p = vWorldPos.xz;
        float e = 0.08;
        float hC = waveHeight(p, uTime);
        float hX = waveHeight(p + vec2(e, 0.0), uTime);
        float hZ = waveHeight(p + vec2(0.0, e), uTime);
        vec3 n = normalize(vec3((hC - hX) * waveFade * 2.8, 1.0, (hC - hZ) * waveFade * 2.8));

        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        vec3 sunDir = normalize(uSunDir);

        // Base water absorption from deep Philippine Sea to turquoise coastal shelf
        float shelf = smoothstep(-2.4, -0.05, sd);
        float midMix = smoothstep(-4.0, -0.8, sd);
        vec3 baseCol = mix(uDeepColor, uMidColor, midMix);
        baseCol = mix(baseCol, uShallowColor, shelf * 0.85);

        // Fresnel sky reflection
        float ndotv = max(dot(n, viewDir), 0.0);
        float fresnel = pow(1.0 - ndotv, 3.6);
        vec3 col = mix(baseCol, uSkyRefl, fresnel * 0.56);

        // Subtle diffuse sun warmth
        float ndotl = max(dot(n, sunDir), 0.0);
        col *= 0.82 + ndotl * 0.28;

        // Golden-hour specular glitter path
        vec3 halfVec = normalize(sunDir + viewDir);
        float specTight = pow(max(dot(n, halfVec), 0.0), 140.0) * 1.15;
        float specBroad = pow(max(dot(n, halfVec), 0.0), 22.0) * 0.14;
        col += uSunColor * (specTight + specBroad);

        // Animated shoreline surf foam bands with organic noise breakup kissing the coast
        float nearShore = smoothstep(-0.52, -0.01, sd);
        float breakup = 0.5 + 0.5 * sin(p.x * 3.8 - p.y * 2.9 + uTime * 0.6);
        float ripple = sin(sd * 28.0 - uTime * 2.1 + sin(p.x * 2.1 + p.y * 1.7) * 1.8);
        float foamBand = smoothstep(0.68, 0.97, ripple) * nearShore * breakup;
        float shoreLine = smoothstep(-0.08, -0.005, sd) * (0.65 + 0.35 * breakup);
        float foam = clamp(foamBand * 0.36 + shoreLine * 0.58, 0.0, 1.0);
        col = mix(col, uFoamColor, foam * 0.68);

        // Seamless exponential + radial horizon fog fade (eliminates any square ocean seam)
        float fogAmt = 1.0 - exp(-pow(distCam * 0.0175, 2.0));
        float radialFade = smoothstep(38.0, 92.0, length(p));
        col = mix(col, uFogColor, clamp(max(fogAmt, radialFade * 0.92), 0.0, 1.0));

        float opacity = mix(0.86, 0.96, fresnel * 0.5 + (1.0 - shelf) * 0.5) * edgeAlpha;
        gl_FragColor = vec4(col, clamp(opacity, 0.0, 1.0));
      }
    `,
  });
}

interface MarkerRig {
  group: THREE.Group;
  mast: THREE.Mesh;
  beacon: THREE.Mesh;
  halo: THREE.Sprite;
  pulseRing: THREE.Mesh;
  beam: THREE.Mesh;
  hitbox: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  haloMat: THREE.SpriteMaterial;
  ringMat: THREE.MeshBasicMaterial;
  beamMat: THREE.MeshBasicMaterial;
  baseY: number;
  anchorY: number;
}

interface PlumePuff {
  sprite: THREE.Sprite;
  age: number;
  life: number;
  driftX: number;
  driftZ: number;
  baseScale: number;
}

interface LabelEntry {
  key: string;
  text: string;
  worldPos: THREE.Vector3;
  el: HTMLDivElement | null;
  isLandmark?: boolean;
  isCity?: boolean;
}

// Reusable scratch objects outside animation loop
const _tmpColor = new THREE.Color();
const _targetCamPos = new THREE.Vector3();
const _targetLookAt = new THREE.Vector3();
const _pointer = new THREE.Vector2();
const _proj = new THREE.Vector3();
const _dummy = new THREE.Object3D();

export function AlbayMap3D({
  lgus,
  selectedLguId = null,
  onSelectLgu,
  focusLguId = null,
  heightClass = 'h-[440px] lg:h-[520px]',
  showLegend = true,
  autoRotate = true,
}: AlbayMap3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const labelLayerRef = useRef<HTMLDivElement | null>(null);
  const presetTriggerRef = useRef<((preset: CameraPreset) => void) | null>(null);

  const [mode, setMode] = useState<'3d' | '2d'>('3d');
  const [failed, setFailed] = useState(false);
  const [activePreset, setActivePreset] = useState<CameraPreset>('overview');
  const [hoveredName, setHoveredName] = useState<{
    name: string;
    level: string;
    rain: number;
    wind: number;
    x: number;
    y: number;
  } | null>(null);

  const lgusRef = useRef(lgus);
  const selectedRef = useRef(selectedLguId);
  const focusRef = useRef(focusLguId);
  const onSelectRef = useRef(onSelectLgu);
  const autoRotateRef = useRef(autoRotate);

  lgusRef.current = lgus;
  selectedRef.current = selectedLguId;
  focusRef.current = focusLguId;
  onSelectRef.current = onSelectLgu;
  autoRotateRef.current = autoRotate;

  useEffect(() => {
    if (mode !== '3d') return;
    const container = mountRef.current;
    const labelLayer = labelLayerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    let isSoftwareGl = true;

    try {
      isSoftwareGl = detectSoftwareGl();
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setFailed(true);
      return;
    }

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 460;

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setFailed(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(FOG_HEX);
    scene.fog = new THREE.FogExp2(FOG_HEX, 0.0175);

    // Atmospheric coastal twilight sky dome
    const skyDome = createSkyDome();
    scene.add(skyDome);

    // Studio environment reflection on every device
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTexture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 180);
    camera.position.set(16.2, 12.2, 18.8);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 5.2;
    controls.maxDistance = 42;
    controls.maxPolarAngle = Math.PI / 2.15;
    controls.target.set(1.2, 0.9, 0.2);
    controls.autoRotate = !isSoftwareGl && autoRotateRef.current && !focusRef.current;
    controls.autoRotateSpeed = 0.36;

    let userInteracted = false;
    let transitioning = false;
    const handleControlStart = () => {
      userInteracted = true;
      transitioning = false;
      controls.autoRotate = false;
    };
    controls.addEventListener('start', handleControlStart);

    // Realistic golden-hour coastal lighting rig (warm sunlight + cool Philippine Sea fill + rim)
    const hemiLight = new THREE.HemisphereLight('#8dc6f0', '#162b22', 0.95);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#ffd8a3', 2.25);
    keyLight.position.set(20, 19, 14);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(2048, 2048);
      keyLight.shadow.camera.left = -22;
      keyLight.shadow.camera.right = 22;
      keyLight.shadow.camera.top = 22;
      keyLight.shadow.camera.bottom = -22;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.025;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#6eb4e8', 1.05);
    rimLight.position.set(-18, 12, -16);
    scene.add(rimLight);

    // Real continuous 3D topographic Albay terrain + satellite/road/city texture maps
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const textures = generateTerrainTextures(lgusRef.current, maxAniso);
    const terrainGeo = buildAlbayTerrainGeometry();
    const terrainMat = new THREE.MeshStandardMaterial({
      map: textures.albedo,
      normalMap: textures.normal,
      normalScale: new THREE.Vector2(1.45, 1.45),
      roughnessMap: textures.roughness,
      roughness: 1.0,
      metalness: 0.04,
      emissive: new THREE.Color('#ffcf80'),
      emissiveMap: textures.emissive,
      emissiveIntensity: 0.62,
    });
    const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    terrainMesh.receiveShadow = !isSoftwareGl;
    terrainMesh.castShadow = !isSoftwareGl;
    scene.add(terrainMesh);

    // Instanced 3D rainforest canopy & coastal/city buildings grounded on real heightfield
    const landscapeProps = generateLandscapeProps(lgusRef.current);

    if (landscapeProps.trees.length > 0) {
      // Soft rounded tropical crown silhouette
      const treeGeo = new THREE.IcosahedronGeometry(1, 1);
      treeGeo.scale(1.05, 0.74, 1.05);
      const treeMat = new THREE.MeshStandardMaterial({
        color: '#ffffff',
        roughness: 0.94,
        metalness: 0.0,
      });
      const treeMesh = new THREE.InstancedMesh(treeGeo, treeMat, landscapeProps.trees.length);
      treeMesh.castShadow = !isSoftwareGl;
      treeMesh.receiveShadow = !isSoftwareGl;
      landscapeProps.trees.forEach((tr, i) => {
        _dummy.position.set(tr.x, tr.y + tr.scale * 0.28, tr.z);
        _dummy.rotation.set(0, tr.tint * Math.PI * 2, 0);
        _dummy.scale.set(
          tr.scale * (0.9 + tr.tint * 0.35),
          tr.scale * (0.85 + tr.tint * 0.35),
          tr.scale * (0.9 + tr.tint * 0.3)
        );
        _dummy.updateMatrix();
        treeMesh.setMatrixAt(i, _dummy.matrix);
        // Deep lush tropical rainforest hues converted properly to linear space
        _tmpColor.setHSL(0.28 + tr.tint * 0.08, 0.42 + tr.tint * 0.14, 0.14 + tr.tint * 0.09);
        treeMesh.setColorAt(i, _tmpColor);
      });
      treeMesh.instanceMatrix.needsUpdate = true;
      if (treeMesh.instanceColor) treeMesh.instanceColor.needsUpdate = true;
      treeMesh.computeBoundingSphere();
      scene.add(treeMesh);
    }

    const litBuildings = landscapeProps.buildings.filter((b) => b.lit);
    const unlitBuildings = landscapeProps.buildings.filter((b) => !b.lit);

    if (litBuildings.length > 0) {
      const bGeo = new THREE.BoxGeometry(1, 1, 1);
      const bMat = new THREE.MeshStandardMaterial({
        color: '#e5e7eb',
        emissive: new THREE.Color('#ffbe66'),
        emissiveIntensity: 0.42,
        roughness: 0.55,
        metalness: 0.18,
      });
      const bMesh = new THREE.InstancedMesh(bGeo, bMat, litBuildings.length);
      litBuildings.forEach((b, i) => {
        _dummy.position.set(b.x, b.y, b.z);
        _dummy.rotation.set(0, b.rotY, 0);
        _dummy.scale.set(b.sx, b.sy, b.sz);
        _dummy.updateMatrix();
        bMesh.setMatrixAt(i, _dummy.matrix);
      });
      bMesh.instanceMatrix.needsUpdate = true;
      bMesh.computeBoundingSphere();
      scene.add(bMesh);
    }

    if (unlitBuildings.length > 0) {
      const bGeo = new THREE.BoxGeometry(1, 1, 1);
      const bMat = new THREE.MeshStandardMaterial({
        color: '#64748b',
        roughness: 0.72,
        metalness: 0.15,
      });
      const bMesh = new THREE.InstancedMesh(bGeo, bMat, unlitBuildings.length);
      unlitBuildings.forEach((b, i) => {
        _dummy.position.set(b.x, b.y, b.z);
        _dummy.rotation.set(0, b.rotY, 0);
        _dummy.scale.set(b.sx, b.sy, b.sz);
        _dummy.updateMatrix();
        bMesh.setMatrixAt(i, _dummy.matrix);
      });
      bMesh.instanceMatrix.needsUpdate = true;
      bMesh.computeBoundingSphere();
      scene.add(bMesh);
    }

    // Custom GLSL Ocean Shader (animated waves, Fresnel reflection, turquoise shelf, surf foam, seamless fog fade)
    const seaGeo = new THREE.PlaneGeometry(220, 220, 1, 1);
    const seaMat = createOceanMaterial(textures.coastMask);
    const seaMesh = new THREE.Mesh(seaGeo, seaMat);
    seaMesh.rotation.x = -Math.PI / 2;
    seaMesh.position.y = 0.0;
    seaMesh.renderOrder = 1;
    scene.add(seaMesh);

    // Mayon summit crater recessed ember core + additive volumetric magma glow halo
    const summitY = terrainHeightAt(0, 0);
    const craterGeo = new THREE.CircleGeometry(0.11, 20);
    craterGeo.rotateX(-Math.PI / 2);
    const craterMat = new THREE.MeshStandardMaterial({
      color: '#ff6a00',
      emissive: new THREE.Color('#ff3c00'),
      emissiveIntensity: 1.5,
      roughness: 0.4,
    });
    const craterMesh = new THREE.Mesh(craterGeo, craterMat);
    craterMesh.position.set(0, summitY - 0.015, 0);
    scene.add(craterMesh);

    const craterGlowMat = new THREE.SpriteMaterial({
      map: textures.glowSprite,
      color: '#ff8a2a',
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const craterGlow = new THREE.Sprite(craterGlowMat);
    craterGlow.position.set(0, summitY + 0.14, 0);
    craterGlow.scale.set(0.95, 0.75, 1);
    craterGlow.renderOrder = 3;
    scene.add(craterGlow);

    const craterLight = new THREE.PointLight('#ff6a00', 2.0, 9.5);
    craterLight.position.set(0, summitY + 0.45, 0);
    scene.add(craterLight);

    // 6 km Permanent Danger Zone ring draped seamlessly along terrain elevation
    const pdzPts: THREE.Vector3[] = [];
    const pdzSegs = 72;
    const pdzRadius = 2.6;
    for (let i = 0; i < pdzSegs; i++) {
      const a = (i / pdzSegs) * Math.PI * 2;
      const px = Math.cos(a) * pdzRadius;
      const pz = Math.sin(a) * pdzRadius;
      pdzPts.push(new THREE.Vector3(px, Math.max(0.08, terrainHeightAt(px, pz)) + 0.08, pz));
    }
    const pdzGeo = new THREE.BufferGeometry().setFromPoints(pdzPts);
    const pdzMat = new THREE.LineDashedMaterial({
      color: '#FFD701',
      transparent: true,
      opacity: 0.68,
      dashSize: 0.28,
      gapSize: 0.16,
    });
    const pdzLine = new THREE.LineLoop(pdzGeo, pdzMat);
    pdzLine.computeLineDistances();
    scene.add(pdzLine);

    // Subtle volcanic steam / fumarolic plume drifting gently northeast
    const plumePuffs: PlumePuff[] = [];
    const puffCount = 12;
    for (let i = 0; i < puffCount; i++) {
      const sm = new THREE.SpriteMaterial({
        map: textures.smokeSprite,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(sm);
      const age = (i / puffCount) * 6.0;
      sp.position.set(0, summitY + 0.25, 0);
      sp.renderOrder = 3;
      scene.add(sp);
      plumePuffs.push({
        sprite: sp,
        age,
        life: 6.0,
        driftX: 0.42 + (i % 3) * 0.08,
        driftZ: -0.28 + ((i + 1) % 3) * 0.06,
        baseScale: 0.52 + (i % 4) * 0.08,
      });
    }

    // Soft drifting high-altitude coastal clouds
    const cloudSprites: Array<{ sprite: THREE.Sprite; speed: number; minX: number; maxX: number }> = [];
    const cloudPositions = [
      { x: -12, y: 7.4, z: -7, sx: 11, sy: 4.5, op: 0.11, spd: 0.14 },
      { x: 9, y: 8.1, z: -5, sx: 13, sy: 5.0, op: 0.10, spd: 0.11 },
      { x: 4, y: 7.6, z: 8, sx: 10, sy: 4.2, op: 0.09, spd: 0.12 },
      { x: -6, y: 8.5, z: 5, sx: 12, sy: 4.8, op: 0.08, spd: 0.10 },
    ];
    for (const cp of cloudPositions) {
      const cm = new THREE.SpriteMaterial({
        map: textures.smokeSprite,
        color: '#dbeafe',
        transparent: true,
        opacity: cp.op,
        depthWrite: false,
      });
      const cs = new THREE.Sprite(cm);
      cs.position.set(cp.x, cp.y, cp.z);
      cs.scale.set(cp.sx, cp.sy, 1);
      cs.renderOrder = 2;
      scene.add(cs);
      cloudSprites.push({ sprite: cs, speed: cp.spd, minX: -24, maxX: 24 });
    }

    // Shared geometries for sleek multi-part radar-tower alert beacons
    const padGeo = new THREE.CylinderGeometry(0.21, 0.27, 0.09, 8);
    const collarGeo = new THREE.CylinderGeometry(0.11, 0.145, 0.12, 8);
    const mastGeo = new THREE.CylinderGeometry(0.024, 0.044, 1, 8);
    const beaconGeo = new THREE.OctahedronGeometry(0.135, 0);
    const pulseGeo = new THREE.RingGeometry(0.24, 0.35, 28);
    pulseGeo.rotateX(-Math.PI / 2);
    const beamGeo = new THREE.CylinderGeometry(0.02, 0.13, 3.2, 10, 1, true);
    const hitboxGeo = new THREE.CylinderGeometry(0.62, 0.62, 3.2, 8);
    const padMat = new THREE.MeshStandardMaterial({
      color: '#223e5c',
      roughness: 0.34,
      metalness: 0.72,
    });
    const collarMat = new THREE.MeshStandardMaterial({
      color: '#47688a',
      roughness: 0.28,
      metalness: 0.82,
    });
    const hitboxMat = new THREE.MeshBasicMaterial({ visible: false });

    const markers = new Map<string, MarkerRig>();
    const interactables: THREE.Object3D[] = [];
    const labelEntries: LabelEntry[] = [];

    if (labelLayer) {
      labelLayer.innerHTML = '';
    }

    const createHtmlLabel = (text: string, isLandmark = false, isCity = false): HTMLDivElement | null => {
      if (!labelLayer) return null;
      const el = document.createElement('div');
      el.textContent = text;
      el.style.position = 'absolute';
      el.style.left = '0';
      el.style.top = '0';
      el.style.pointerEvents = 'none';
      el.style.whiteSpace = 'nowrap';
      el.style.fontFamily = isLandmark ? 'Outfit, sans-serif' : 'DM Sans, sans-serif';
      el.style.fontSize = isLandmark ? '11px' : isCity ? '10.5px' : '9.5px';
      el.style.fontWeight = isLandmark ? '700' : isCity ? '700' : '600';
      el.style.letterSpacing = isLandmark ? '0.09em' : '0.02em';
      el.style.color = isLandmark ? '#FFD701' : isCity ? '#FFFFFF' : 'rgba(226, 232, 240, 0.92)';
      el.style.textShadow = '0 1px 4px rgba(2, 8, 16, 0.98), 0 0 8px rgba(2, 8, 16, 0.92)';
      el.style.transform = 'translate(-50%, -100%)';
      labelLayer.appendChild(el);
      return el;
    };

    // Mayon landmark label
    labelEntries.push({
      key: 'mayon-peak',
      text: 'MAYON · 2,463m',
      worldPos: new THREE.Vector3(0, summitY + 0.78, 0),
      el: createHtmlLabel('MAYON · 2,463m', true, false),
      isLandmark: true,
    });

    for (const lgu of lgusRef.current) {
      const pos = latLngToWorld(lgu.lat, lgu.lng);
      const baseY = Math.max(0.05, terrainHeightAt(pos.x, pos.z));
      const group = new THREE.Group();
      group.position.set(pos.x, baseY, pos.z);

      const pad = new THREE.Mesh(padGeo, padMat);
      pad.position.y = 0.045;
      group.add(pad);

      const collar = new THREE.Mesh(collarGeo, collarMat);
      collar.position.y = 0.13;
      group.add(collar);

      const meta = ALERT_META[lgu.currentLevel];
      const mat = new THREE.MeshStandardMaterial({
        color: meta.hex,
        emissive: new THREE.Color(meta.hex),
        emissiveIntensity: 0.55,
        roughness: 0.18,
        metalness: 0.42,
      });

      const mast = new THREE.Mesh(mastGeo, mat);
      mast.position.y = 0.56;
      group.add(mast);

      const beacon = new THREE.Mesh(beaconGeo, mat);
      beacon.position.y = 1.12;
      group.add(beacon);

      const haloMat = new THREE.SpriteMaterial({
        map: textures.glowSprite,
        color: meta.hex,
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const halo = new THREE.Sprite(haloMat);
      halo.position.y = 1.12;
      halo.scale.set(0.68, 0.68, 1);
      halo.renderOrder = 4;
      group.add(halo);

      const ringMat = new THREE.MeshBasicMaterial({
        color: meta.hex,
        transparent: true,
        opacity: 0.18,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const pulseRing = new THREE.Mesh(pulseGeo, ringMat);
      pulseRing.position.y = 0.08;
      group.add(pulseRing);

      const beamMat = new THREE.MeshBasicMaterial({
        color: meta.hex,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.y = 1.8;
      group.add(beam);

      const hitbox = new THREE.Mesh(hitboxGeo, hitboxMat);
      hitbox.position.y = 1.15;
      hitbox.userData = { lguId: lgu.id };
      group.add(hitbox);
      interactables.push(hitbox);

      scene.add(group);
      markers.set(lgu.id, {
        group,
        mast,
        beacon,
        halo,
        pulseRing,
        beam,
        hitbox,
        mat,
        haloMat,
        ringMat,
        beamMat,
        baseY,
        anchorY: baseY + 1.42,
      });

      if (KEY_LABEL_IDS.has(lgu.id) || focusRef.current === lgu.id || selectedRef.current === lgu.id) {
        const cleanName = lgu.name.replace(' City', '');
        labelEntries.push({
          key: lgu.id,
          text: cleanName,
          worldPos: new THREE.Vector3(pos.x, baseY + 1.32, pos.z),
          el: createHtmlLabel(cleanName, false, lgu.type === 'city'),
          isCity: lgu.type === 'city',
        });
      }
    }

    // Camera presets with smooth exponential damping
    const applyPreset = (preset: CameraPreset) => {
      userInteracted = false;
      if (preset === 'overview') {
        _targetLookAt.set(1.2, 1.1, 0.2);
        _targetCamPos.set(16.6, 12.6, 19.2);
      } else if (preset === 'mayon') {
        // Frame complete symmetric Mayon cone, summit glow, lava gullies, and fumarolic plume
        _targetLookAt.set(0, summitY * 0.56, 0);
        _targetCamPos.set(8.6, summitY * 1.12, 10.6);
      } else if (preset === 'legazpi') {
        // Dramatic coastal vista across Albay Gulf & Legazpi city buildings up to full Mayon peak
        _targetLookAt.set(0.15, summitY * 0.50, 0.55);
        _targetCamPos.set(7.8, 4.2, 10.8);
      } else if (preset === 'coast') {
        _targetLookAt.set(5.6, 0.5, 1.0);
        _targetCamPos.set(17.5, 8.6, 13.5);
      }
      if (isSoftwareGl) {
        controls.target.copy(_targetLookAt);
        camera.position.copy(_targetCamPos);
      } else {
        transitioning = true;
      }
    };
    presetTriggerRef.current = applyPreset;

    const applyFocusTarget = (id: string | null | undefined) => {
      if (!id) return;
      const targetLgu = lgusRef.current.find((l) => l.id === id);
      if (!targetLgu) return;
      const p = latLngToWorld(targetLgu.lat, targetLgu.lng);
      const h = Math.max(0.05, terrainHeightAt(p.x, p.z));
      _targetLookAt.set(p.x * 0.65, h + 1.1, p.z * 0.65);
      _targetCamPos.set(p.x + 5.8, h + 5.6, p.z + 7.2);
      controls.target.copy(_targetLookAt);
      camera.position.copy(_targetCamPos);
    };
    if (focusRef.current) {
      applyFocusTarget(focusRef.current);
      transitioning = false;
    }

    // Raycasting interactions
    const raycaster = new THREE.Raycaster();
    let pointerDownPos = { x: 0, y: 0 };
    let lastMoveRaycast = 0;

    const handlePointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const handlePointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (dist > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      _pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(_pointer, camera);
      const hits = raycaster.intersectObjects(interactables, false);
      if (hits.length > 0) {
        const lguId = hits[0].object.userData?.lguId as string | undefined;
        if (lguId && onSelectRef.current) {
          onSelectRef.current(lguId);
        }
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastMoveRaycast < 60) return;
      lastMoveRaycast = now;

      const rect = renderer.domElement.getBoundingClientRect();
      _pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(_pointer, camera);
      const hits = raycaster.intersectObjects(interactables, false);
      if (hits.length > 0) {
        const lguId = hits[0].object.userData?.lguId as string | undefined;
        const found = lgusRef.current.find((l) => l.id === lguId);
        if (found) {
          renderer.domElement.style.cursor = 'pointer';
          setHoveredName({
            name: found.name,
            level: found.currentLevel,
            rain: found.readings.rainfall,
            wind: found.readings.wind,
            x: e.clientX - rect.left,
            y: e.clientY - rect.top,
          });
          return;
        }
      }
      renderer.domElement.style.cursor = 'grab';
      setHoveredName(null);
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);
    renderer.domElement.addEventListener('pointermove', handlePointerMove);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 640;
      const h = container.clientHeight || 400;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const resizeObs = new ResizeObserver(handleResize);
    resizeObs.observe(container);

    // Render loop — paced with afterDraw on software WebGL
    let disposed = false;
    let frameId = 0;
    let lastTimeMs = performance.now();
    let elapsedTotal = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 10);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 85);
        }
      };
      frameId = window.setTimeout(poll, 10);
    }

    const updateScene = (dt: number) => {
      elapsedTotal += dt;
      const currentLgus = lgusRef.current;
      let maxSeismic = 0;

      // Animate GLSL ocean waves & shoreline surf foam
      seaMat.uniforms.uTime.value = elapsedTotal;

      for (const cl of cloudSprites) {
        cl.sprite.position.x += cl.speed * dt;
        if (cl.sprite.position.x > cl.maxX) cl.sprite.position.x = cl.minX;
      }

      for (const lgu of currentLgus) {
        if (lgu.hasSeismic && lgu.readings.seismic > maxSeismic) {
          maxSeismic = lgu.readings.seismic;
        }
        const rig = markers.get(lgu.id);
        if (!rig) continue;

        const meta = ALERT_META[lgu.currentLevel];
        const rank = ALERT_RANK[lgu.currentLevel];
        const isSelected = selectedRef.current === lgu.id || focusRef.current === lgu.id;
        const rainNorm = Math.min(1.4, lgu.readings.rainfall / 22);
        const targetH = 0.62 + rank * 0.36 + rainNorm * 0.68 + (isSelected ? 0.32 : 0);

        const h = THREE.MathUtils.damp(rig.mast.scale.y, targetH, 6, Math.min(dt, 0.25));
        rig.mast.scale.y = h;
        rig.mast.position.y = 0.14 + h / 2;
        rig.beacon.position.y = 0.14 + h + 0.15;
        rig.beacon.rotation.y += dt * (rank >= 3 ? 2.1 : 0.7);
        rig.halo.position.y = rig.beacon.position.y;
        rig.anchorY = rig.baseY + 0.14 + h + 0.44;

        _tmpColor.set(meta.hex);
        rig.mat.color.copy(_tmpColor);
        rig.mat.emissive.copy(_tmpColor);
        rig.haloMat.color.copy(_tmpColor);

        if (rank >= 3) {
          const pulse = 0.5 + 0.5 * Math.sin(elapsedTotal * 4.2 + lgu.lat * 15);
          rig.mat.emissiveIntensity = 0.75 + pulse * 0.95;
          rig.haloMat.opacity = 0.55 + pulse * 0.4;
          const hs = 0.9 + pulse * 0.45;
          rig.halo.scale.set(hs, hs, 1);
          rig.ringMat.color.copy(_tmpColor);
          rig.ringMat.opacity = (1 - pulse) * 0.85;
          const s = 1 + pulse * 1.5;
          rig.pulseRing.scale.set(s, s, 1);
          rig.beamMat.color.copy(_tmpColor);
          rig.beamMat.opacity = 0.22 + pulse * 0.2;
        } else if (isSelected) {
          rig.mat.emissiveIntensity = 1.0;
          rig.haloMat.color.set('#FFD701');
          rig.haloMat.opacity = 0.75;
          rig.halo.scale.set(0.95, 0.95, 1);
          rig.ringMat.color.set('#FFD701');
          rig.ringMat.opacity = 0.9;
          rig.pulseRing.scale.set(1.4, 1.4, 1);
          rig.beamMat.color.set('#FFD701');
          rig.beamMat.opacity = 0.2;
        } else {
          rig.mat.emissiveIntensity = 0.42 + rank * 0.16;
          rig.haloMat.opacity = 0.34 + rank * 0.12;
          rig.halo.scale.set(0.66, 0.66, 1);
          rig.ringMat.color.copy(_tmpColor);
          rig.ringMat.opacity = 0.22;
          rig.pulseRing.scale.set(1.0, 1.0, 1);
          rig.beamMat.opacity = 0;
        }
      }

      // Mayon crater ember core, additive volumetric glow halo & fumarolic plume scale with USGS seismic index
      const seismicNorm = Math.max(0, Math.min(1, maxSeismic / 70));
      const lavaPulse = 0.86 + 0.14 * Math.sin(elapsedTotal * 2.6);
      craterMat.emissiveIntensity = (0.55 + seismicNorm * 2.4) * lavaPulse;
      craterGlowMat.opacity = (0.48 + seismicNorm * 0.42) * lavaPulse;
      const gScale = (0.85 + seismicNorm * 0.75) * (0.94 + 0.06 * lavaPulse);
      craterGlow.scale.set(gScale, gScale * 0.78, 1);
      craterLight.intensity = (0.8 + seismicNorm * 3.6) * lavaPulse;

      for (const puff of plumePuffs) {
        puff.age += dt;
        if (puff.age > puff.life) puff.age -= puff.life;
        const u = puff.age / puff.life;
        puff.sprite.position.set(
          puff.driftX * puff.age + Math.sin(elapsedTotal * 0.6 + puff.age) * 0.14,
          summitY + 0.15 + u * (2.15 + seismicNorm * 1.25),
          puff.driftZ * puff.age
        );
        const s = puff.baseScale * (0.75 + u * (2.6 + seismicNorm * 0.95));
        puff.sprite.scale.set(s, s * 0.85, 1);
        const alphaFade = Math.sin(u * Math.PI) * (0.36 + seismicNorm * 0.28);
        puff.sprite.material.opacity = alphaFade;
      }

      if (transitioning && !userInteracted) {
        controls.target.lerp(_targetLookAt, 1 - Math.exp(-4.5 * dt));
        camera.position.lerp(_targetCamPos, 1 - Math.exp(-3.8 * dt));
        if (camera.position.distanceTo(_targetCamPos) < 0.08) {
          transitioning = false;
        }
      }

      controls.update();

      // Update projected 2D HTML city & landmark labels directly (no React state churn)
      if (labelLayer) {
        const vw = container.clientWidth || 800;
        const vh = container.clientHeight || 460;
        for (const entry of labelEntries) {
          if (!entry.el) continue;
          const rig = markers.get(entry.key);
          if (rig) {
            entry.worldPos.y = rig.anchorY;
          }
          _proj.copy(entry.worldPos).project(camera);
          const inFront = _proj.z > -1 && _proj.z < 1;
          const sx = (_proj.x * 0.5 + 0.5) * vw;
          const sy = (-_proj.y * 0.5 + 0.5) * vh;
          const inBounds = sx > 32 && sx < vw - 32 && sy > 36 && sy < vh - 42;
          if (inFront && inBounds) {
            entry.el.style.opacity = '1';
            entry.el.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -100%)`;
          } else {
            entry.el.style.opacity = '0';
          }
        }
      }
    };

    const tick = () => {
      if (disposed) return;
      const nowMs = performance.now();
      const dt = Math.min((nowMs - lastTimeMs) / 1000, 0.2);
      lastTimeMs = nowMs;
      updateScene(dt);
      renderer.render(scene, camera);
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      presetTriggerRef.current = null;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObs.disconnect();
      controls.removeEventListener('start', handleControlStart);
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
          obj.geometry?.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material?.dispose();
          }
        } else if (obj instanceof THREE.Sprite) {
          obj.material.dispose();
        }
      });
      textures.dispose();
      envTexture.dispose();
      renderer.dispose();
    };
  }, [mode]);

  const handlePreset = (p: CameraPreset) => {
    setActivePreset(p);
    presetTriggerRef.current?.(p);
  };

  return (
    <div
      className={`relative w-full ${heightClass} rounded-xl overflow-hidden border border-[#5B98C3]/35 bg-[#0e253d]`}
      data-testid="albay-map-container"
    >
      {mode === '2d' || failed ? (
        <AlbayMap2D
          lgus={lgus}
          selectedLguId={selectedLguId || focusLguId}
          onSelectLgu={onSelectLgu}
        />
      ) : (
        <>
          <div
            ref={mountRef}
            className="w-full h-full"
            data-testid="albay-map-3d-canvas"
            aria-label="Interactive 3D topographic map of the Province of Albay showing Mayon Volcano, Malinao, Masaraga, coastal islands, and 18 LGU telemetry stations."
          />
          <div
            ref={labelLayerRef}
            className="pointer-events-none absolute inset-0 overflow-hidden z-[5]"
            aria-hidden="true"
          />
        </>
      )}

      {/* Hover tooltip */}
      {hoveredName && mode === '3d' && !failed && (
        <div
          className="pointer-events-none absolute z-20 px-3 py-1.5 rounded-md bg-[#091625]/95 border border-[#5B98C3]/55 text-xs text-slate-100 shadow-lg whitespace-nowrap"
          style={{
            left: Math.min(hoveredName.x + 12, 580),
            top: Math.max(hoveredName.y - 44, 12),
          }}
        >
          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-white">{hoveredName.name}</span>
            <span className="text-slate-500">·</span>
            <span style={{ color: ALERT_META[hoveredName.level as keyof typeof ALERT_META]?.textOnDark }}>
              {hoveredName.level}
            </span>
          </div>
          <div className="font-mono-num text-[11px] text-slate-300 mt-0.5">
            Rain {hoveredName.rain.toFixed(1)} mm/hr · Wind {Math.round(hoveredName.wind)} kph
          </div>
        </div>
      )}

      {/* Minimal top-left view mode & camera presets */}
      <div className="absolute top-3 left-3 z-10 flex flex-wrap items-center gap-1.5">
        <div className="px-2.5 py-1 rounded-md bg-[#091625]/90 border border-[#5B98C3]/35 text-[11px] font-medium text-slate-200 whitespace-nowrap">
          {failed
            ? '2D Topographic Fallback'
            : mode === '3d'
              ? '3D Albay Relief · Drag to orbit'
              : '2D Topographic Map'}
        </div>
        {!failed && mode === '3d' && !focusLguId && (
          <div className="flex items-center rounded-md bg-[#091625]/90 border border-[#5B98C3]/35 p-0.5">
            {(['overview', 'mayon', 'legazpi', 'coast'] as CameraPreset[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => handlePreset(p)}
                className={`px-2 py-0.5 rounded text-[11px] font-medium capitalize transition-colors cursor-pointer ${
                  activePreset === p
                    ? 'bg-[#244E78] text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        )}
        {!failed && (
          <button
            type="button"
            onClick={() => setMode((m) => (m === '3d' ? '2d' : '3d'))}
            className="px-2.5 py-1 rounded-md bg-[#244E78] hover:bg-[#2d6094] text-white text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap min-h-[26px]"
          >
            {mode === '3d' ? 'Switch to 2D' : 'Switch to 3D'}
          </button>
        )}
      </div>

      {/* Bottom Legend Bar (solid rgba, no backdrop-blur over WebGL) */}
      {showLegend && (
        <div className="absolute bottom-3 left-3 right-3 z-10 flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#091625]/92 border border-[#5B98C3]/30">
          <AlertLegend compact />
          <span className="text-[11px] text-slate-300 whitespace-nowrap">
            6 km PDZ ring · AH26 highway · Mayon fumarolic plume
          </span>
        </div>
      )}
    </div>
  );
}
