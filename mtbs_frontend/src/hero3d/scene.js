import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';
import * as T from './textures.js';
import {
  DURATION, cameraStateAt, screenScheduleAt,
  smoothstep, lerp, clamp,
} from './timeline.js';

// ---------------------------------------------------------------------------
// CINEMORA 3D hero scene - framework-agnostic Three.js renderer
// ---------------------------------------------------------------------------
export function createCinemaScene(options = {}) {
  const { canvas, baseUrl = '', onProgress = null, config = {} } = options;
  const A = (p) => `${baseUrl}assets/${p}`;
  const urlParams = new URLSearchParams(window.location.search);
  const DEBUG_RAW = config.debugRaw ?? urlParams.has('debugraw');
  const CAPTURE = config.capture ?? urlParams.has('herodebug');
  let disposed = false;
  let ready = false;
  let ro = null;
  let composer, renderPass, gtaoPass, dofPass, bloomPass, gradePass, outputPass, depthRT, depthMat, envRT;
  let currentTime = 0;


// Sculta (x, y, z-up) -> Three.js (x, y-up, z)
const S = (x, y, z) => new THREE.Vector3(x, z, -y);

// layout constants (Sculta coordinates)
const TABLE = { x: 0.0, y: 8.15, top: 0.635 };
const BUCKET_POS = S(TABLE.x - 0.13, TABLE.y - 0.10, TABLE.top);
const CUP_POS = S(TABLE.x + 0.205, TABLE.y - 0.02, TABLE.top);
const REEL_POS = S(TABLE.x + 0.03, TABLE.y + 0.27, TABLE.top);
const TICKET_POS = S(TABLE.x - 0.25, TABLE.y + 0.12, TABLE.top);
const ROWS = [
  { y: 5.70, z: 0.00 }, { y: 4.52, z: 0.18 }, { y: 3.34, z: 0.36 },
  { y: 2.16, z: 0.54 }, { y: 0.98, z: 0.72 }, { y: -0.20, z: 0.90 },
];
const SEAT_XS = [];
for (const side of [-1, 1]) for (let i = 0; i < 7; i++) SEAT_XS.push(side * (0.88 + 0.66 * i));

// ---------------------------------------------------------------------------
// renderer / scene / camera
// ---------------------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({
  canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: CAPTURE,
});
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.085;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

let W = 1600, H = 900;
function viewportSize() {
  const host = (canvas && canvas.parentElement) || canvas;
  const w = host && host.clientWidth ? host.clientWidth : window.innerWidth;
  const h = host && host.clientHeight ? host.clientHeight : window.innerHeight;
  return { w: Math.max(320, w), h: Math.max(240, h) };
}
const DPR_TARGET = Math.min(window.devicePixelRatio || 1, config.maxDpr ?? 1.75);
let DPR = DPR_TARGET; // lowered by the frame-rate governor on slow GPUs

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x030408);
scene.fog = new THREE.FogExp2(0x05060c, 0.015);

const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.06, 70);
scene.add(camera);

RectAreaLightUniformsLib.init();

// ---------------------------------------------------------------------------
// loading helpers
// ---------------------------------------------------------------------------
const manager = new THREE.LoadingManager();
manager.onProgress = (url, loaded, total) => {
  if (onProgress && total > 0) onProgress(Math.min(1, loaded / total));
};
const texLoader = new THREE.TextureLoader(manager);
const gltfLoader = new GLTFLoader(manager);

function loadTex(url, { srgb = false, aniso = 8, wrap = true } = {}) {
  return new Promise((resolve, reject) => {
    texLoader.load(url, (t) => {
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.anisotropy = aniso;
      if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.needsUpdate = true;
      resolve(t);
    }, undefined, reject);
  });
}
function loadGLB(url) {
  return new Promise((resolve, reject) => {
    gltfLoader.load(url, (g) => resolve(g.scene), undefined, reject);
  });
}
function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

// ---------------------------------------------------------------------------
// UV helpers
// ---------------------------------------------------------------------------
function boxUV(geo, scale = 1) {
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i)), nz = Math.abs(nor.getZ(i));
    if (ny >= nx && ny >= nz) { uv[i * 2] = x * scale; uv[i * 2 + 1] = z * scale; }
    else if (nx >= nz) { uv[i * 2] = z * scale; uv[i * 2 + 1] = y * scale; }
    else { uv[i * 2] = x * scale; uv[i * 2 + 1] = y * scale; }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

// cylindrical UVs for the bucket / cup wraps (front at local +Z)
function cylUV(geo, radiusAvg = 0.11, height = 0.24) {
  const pos = geo.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const u = 0.5 + Math.atan2(x, z) / (2 * Math.PI);
    const v = clamp(y / height, 0, 1);
    uv[i * 2] = u; uv[i * 2 + 1] = v;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

// ---------------------------------------------------------------------------
// init
// ---------------------------------------------------------------------------
const UV_SCALE = {
  velvet: 6.0, leather_dark: 10.0, brass: 5.0, metal_dark: 3.0, carpet: 0.85,
  wall_dark: 1.2, panel_dark: 1.6, ceiling_dark: 0.8, wood_dark: 2.2,
};

let screenCtl, screenMat, screenLight;
let beamGroup = null;
let dustMat = null;
let dustPoints = null;
let curtainWind = { value: 0 };
const lightBases = {};
const LOOK = {
  ambient: 0.42,
  screen: 1.0,
  sconce: 1.0,
  down: 1.0,
  aisle: 1.0,
  curtain: 1.0,
  key: 1.0,
  steps: 1.0,
};

async function init() {
  // fonts first (canvas textures draw text)
  await Promise.race([
    Promise.all([
      document.fonts.load('800 80px HeroOutfit'),
      document.fonts.load('600 30px HeroOutfit'),
      document.fonts.load('600 30px "HeroJakarta"'),
      document.fonts.load('700 30px "HeroJakarta"'),
    ]).catch(() => {}),
    new Promise((resolve) => setTimeout(resolve, 2500)),
  ]);
  if (disposed) throw new Error('Cinema hero disposed');

  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  // ----- textures -----
  const [vDiff, vNor, vRough, vAo, cDiff, cNor, cRough, cAo, lDiff, lNor, lRough, lAo, wDiff, wNor, wRough, wAo, noirImg, hdr] = await Promise.all([
    loadTex(A('textures/velour_velvet/diff.webp'), { srgb: true, aniso }),
    loadTex(A('textures/velour_velvet/nor.webp'), { aniso }),
    loadTex(A('textures/velour_velvet/rough.webp'), { aniso }),
    loadTex(A('textures/velour_velvet/ao.webp'), { aniso }),
    loadTex(A('textures/dirty_carpet/diff.webp'), { srgb: true, aniso }),
    loadTex(A('textures/dirty_carpet/nor.webp'), { aniso }),
    loadTex(A('textures/dirty_carpet/rough.webp'), { aniso }),
    loadTex(A('textures/dirty_carpet/ao.webp'), { aniso }),
    loadTex(A('textures/brown_leather/diff.webp'), { srgb: true, aniso }),
    loadTex(A('textures/brown_leather/nor.webp'), { aniso }),
    loadTex(A('textures/brown_leather/rough.webp'), { aniso }),
    loadTex(A('textures/brown_leather/ao.webp'), { aniso }),
    loadTex(A('textures/dark_wood/diff.webp'), { srgb: true, aniso }),
    loadTex(A('textures/dark_wood/nor.webp'), { aniso }),
    loadTex(A('textures/dark_wood/rough.webp'), { aniso }),
    loadTex(A('textures/dark_wood/ao.webp'), { aniso }),
    loadImage(A('textures/screen-still-noir.webp')),
    new HDRLoader(manager).loadAsync(A('hdri/cinema_hall_1k.hdr')),
  ]);

  if (disposed) throw new Error('Cinema hero disposed');

  // ----- environment -----
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  const pmrem = new THREE.PMREMGenerator(renderer);
  envRT = pmrem.fromEquirectangular(hdr);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.26;
  pmrem.dispose();
  hdr.dispose();
  if (disposed) throw new Error('Cinema hero disposed');

  // ----- procedural textures -----
  const brushed = T.makeBrushedNoise();
  const dustSprite = T.makeDustSprite();
  const bucketTex = new THREE.CanvasTexture(T.makeBucketCanvas());
  bucketTex.colorSpace = THREE.SRGBColorSpace; bucketTex.anisotropy = aniso;
  const cupTex = new THREE.CanvasTexture(T.makeCupCanvas());
  cupTex.colorSpace = THREE.SRGBColorSpace; cupTex.anisotropy = aniso;
  const ticketMainTex = new THREE.CanvasTexture(T.makeTicketMainCanvas());
  ticketMainTex.colorSpace = THREE.SRGBColorSpace; ticketMainTex.anisotropy = aniso;
  const ticketStubTex = new THREE.CanvasTexture(T.makeTicketStubCanvas());
  ticketStubTex.colorSpace = THREE.SRGBColorSpace; ticketStubTex.anisotropy = aniso;

  // ----- live screen content -----
  screenCtl = T.createScreenController({ noirImage: noirImg, screenScheduleAt });
  screenMat = new THREE.MeshBasicMaterial({ map: screenCtl.texture, fog: false, side: THREE.DoubleSide });
  screenMat.color.setRGB(1.15, 1.15, 1.15);

  screenLight = new THREE.RectAreaLight(0xffd9c2, LOOK.screen * 2.3, 9.8, 4.05);
  screenLight.position.copy(S(0, 10.1, 3.57));
  screenLight.lookAt(0, 3.2, 0);
  if (config.rectAreaLight !== false) scene.add(screenLight);
  lightBases.screen = 2.3;

  // ----- materials -----
  function std(o) { return new THREE.MeshStandardMaterial(o); }
  function phys(o) { return new THREE.MeshPhysicalMaterial(o); }

  const velvetMat = phys({
    map: vDiff, normalMap: vNor, roughnessMap: vRough, aoMap: vAo,
    color: new THREE.Color('#d24a5f'),
    roughness: 1.0, metalness: 0.0,
    sheen: 0.85, sheenColor: new THREE.Color('#ff6274'), sheenRoughness: 0.52,
    normalScale: new THREE.Vector2(0.72, 0.72),
    envMapIntensity: 0.55,
  });
  velvetMat.name = 'velvet';

  const curtainMat = velvetMat.clone();
  curtainMat.name = 'velvet_curtain';
  curtainMat.side = THREE.DoubleSide;
  curtainMat.color = new THREE.Color('#cf3d55');
  curtainMat.sheenColor = new THREE.Color('#ff566b');
  curtainMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = curtainWind;
    shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       float _sway = 1.0 - smoothstep(0.2, 5.6, position.y);
       transformed.x += sin(uTime * 0.55 + position.y * 1.15 + position.x * 1.7) * 0.020 * _sway;
       transformed.z += sin(uTime * 0.42 + position.y * 0.90 + position.x * 2.3 + 1.7) * 0.030 * _sway;`
    );
  };

  const leatherMat = phys({
    map: lDiff, normalMap: lNor, roughnessMap: lRough, aoMap: lAo,
    color: new THREE.Color('#c8bec7'),
    roughness: 1.0, metalness: 0.0,
    clearcoat: 0.30, clearcoatRoughness: 0.48,
    normalScale: new THREE.Vector2(0.85, 0.85),
    envMapIntensity: 0.75,
  });
  const brassMat = std({
    color: new THREE.Color(0.95, 0.68, 0.33), metalness: 1.0, roughness: 0.42,
    roughnessMap: brushed, envMapIntensity: 1.45,
  });
  const metalDarkMat = std({
    color: new THREE.Color('#3b3e45'), metalness: 0.9, roughness: 0.42,
    envMapIntensity: 0.95,
  });
  // aged brass for the table rim / foot ring: deeper and rougher than the polished
  // brass so the rim reads as a lit metal edge instead of a uniform glow ring
  const rimBrassMat = std({
    color: new THREE.Color(0.66, 0.42, 0.18), metalness: 0.92, roughness: 0.50,
    roughnessMap: brushed, envMapIntensity: 0.85,
  });
  const carpetMat = std({
    map: cDiff, normalMap: cNor, roughnessMap: cRough, aoMap: cAo,
    color: new THREE.Color('#82506a'),
    roughness: 1.0, metalness: 0.0,
    normalScale: new THREE.Vector2(1.1, 1.1),
    envMapIntensity: 0.22,
  });
  const wallMat = std({
    color: new THREE.Color('#2c2a36'), roughness: 0.94, metalness: 0.0,
    normalMap: vNor, normalScale: new THREE.Vector2(0.7, 0.7),
    envMapIntensity: 0.25,
  });
  const panelMat = std({
    color: new THREE.Color('#383444'), roughness: 0.88, metalness: 0.0,
    normalMap: vNor, normalScale: new THREE.Vector2(0.9, 0.9),
    envMapIntensity: 0.3,
  });
  const ceilMat = std({ color: new THREE.Color('#15161c'), roughness: 0.96, envMapIntensity: 0.2 });
  const woodMat = phys({
    map: wDiff, normalMap: wNor, roughnessMap: wRough, aoMap: wAo,
    color: new THREE.Color('#c8b6a8'),
    roughness: 0.75, metalness: 0.0,
    clearcoat: 0.22, clearcoatRoughness: 0.42,
    normalScale: new THREE.Vector2(0.9, 0.9),
    envMapIntensity: 0.85,
  });

  // HDR emissive basics (linear values > 1 feed the bloom pass)
  const glow = (r, g, b) => { const m = new THREE.MeshBasicMaterial({ fog: false }); m.color.setRGB(r, g, b); return m; };
  const sconceMat = glow(2.2, 1.35, 0.70);
  const coveMat = glow(1.05, 0.50, 0.21);
  const downMat = glow(2.2, 1.85, 1.35);
  const stepMat = glow(2.3, 1.05, 0.38);
  const footMat = glow(1.35, 0.82, 0.40);

  const bucketMat = phys({
    map: bucketTex, color: new THREE.Color(1, 1, 1), roughness: 0.34, metalness: 0.05,
    clearcoat: 0.55, clearcoatRoughness: 0.25, envMapIntensity: 0.9,
  });
  const cupMat = phys({
    map: cupTex, color: new THREE.Color(1, 1, 1), roughness: 0.32, metalness: 0.05,
    clearcoat: 0.6, clearcoatRoughness: 0.22, envMapIntensity: 0.9,
  });
  const lidMat = phys({
    color: new THREE.Color(0.045, 0.045, 0.05), roughness: 0.28, metalness: 0.0,
    clearcoat: 0.8, clearcoatRoughness: 0.18, envMapIntensity: 0.8,
  });
  const strawMat = phys({ color: new THREE.Color('#e11d48'), roughness: 0.32, clearcoat: 0.5, clearcoatRoughness: 0.3 });
  const filmMat = phys({
    color: new THREE.Color(0.055, 0.036, 0.026), roughness: 0.26, metalness: 0.1,
    clearcoat: 0.65, clearcoatRoughness: 0.22, envMapIntensity: 1.0,
  });
  const reelMetalMat = std({
    color: new THREE.Color(0.58, 0.61, 0.66), metalness: 1.0, roughness: 0.34,
    roughnessMap: brushed, envMapIntensity: 1.45,
  });
  const paperMat = std({ color: new THREE.Color(0.80, 0.73, 0.58), roughness: 0.8, envMapIntensity: 0.3 });

  const matByName = {
    velvet: velvetMat, leather_dark: leatherMat, brass: brassMat, metal_dark: metalDarkMat,
    carpet: carpetMat, wall_dark: wallMat, panel_dark: panelMat, ceiling_dark: ceilMat,
    wood_dark: woodMat, screen: screenMat, sconce: sconceMat, cove: coveMat,
    downlight: downMat, step_light: stepMat, footlight: footMat, bucket: bucketMat,
    cup: cupMat, lid_plastic: lidMat, straw: strawMat, film_dark: filmMat,
    reel_metal: reelMetalMat, paper: paperMat,
  };

  function upgradeMesh(obj, { shadows = true, uv = true } = {}) {
    const raw = obj.material && obj.material.name ? obj.material.name : '';
    let mat = matByName[raw];
    if (obj.name === 'curtain_L' || obj.name === 'curtain_R' || obj.name === 'valance') {
      mat = curtainMat;
      if (uv) boxUV(obj.geometry, UV_SCALE.velvet);
    } else if (uv && !obj.geometry.attributes.uv && UV_SCALE[raw] !== undefined) {
      boxUV(obj.geometry, UV_SCALE[raw]);
    }
    if (uv && obj.name === 'top') {
      // planar top-projected UVs so the wood grain never stretches around the rim
      boxUV(obj.geometry, 1.55);
    }
    if (obj.name === 'rim' || obj.name === 'foot_ring') mat = rimBrassMat;
    if (obj.name === 'collar') mat = brassMat;
    if (mat) obj.material = mat;
    if (shadows) { obj.castShadow = true; obj.receiveShadow = true; }
    return obj;
  }

  // ----- load geometry -----
  const [auditorium, seatGLB, tableGLB, bucketGLB, cupGLB, kernelGLB, reelGLB, ticketGLB] = await Promise.all([
    loadGLB(A('models/auditorium.glb')),
    loadGLB(A('models/seat.glb')),
    loadGLB(A('models/table.glb')),
    loadGLB(A('models/bucket.glb')),
    loadGLB(A('models/cup.glb')),
    loadGLB(A('models/kernel.glb')),
    loadGLB(A('models/reel.glb')),
    loadGLB(A('models/ticket.glb')),
  ]);

  // ----- auditorium -----
  auditorium.traverse((o) => {
    if (!o.isMesh) return;
    upgradeMesh(o);
    if (o.name === 'screen') {
      // planar UVs for the curved screen (x in [-4.9, 4.9], height y in [1.55, 5.60])
      const pos = o.geometry.attributes.position;
      const uv = new Float32Array(pos.count * 2);
      for (let i = 0; i < pos.count; i++) {
        uv[i * 2] = clamp((pos.getX(i) + 4.9) / 9.8, 0, 1);
        uv[i * 2 + 1] = clamp((pos.getY(i) - 1.55) / 4.05, 0, 1);
      }
      o.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      o.material = screenMat;
      o.castShadow = false; o.receiveShadow = false;
    }
    if (['sconce_glass', 'cove_L', 'cove_R', 'downlights', 'step_lights', 'footlights'].includes(o.name)) {
      o.castShadow = false; o.receiveShadow = false;
    }
  });
  scene.add(auditorium);

  // ----- seats (instanced across all rows) -----
  {
    const seatRoot = seatGLB;
    seatRoot.updateMatrixWorld(true);
    const rootInv = new THREE.Matrix4().copy(seatRoot.matrixWorld).invert();
    const parts = [];
    seatRoot.traverse((o) => {
      if (!o.isMesh) return;
      const raw = o.material && o.material.name ? o.material.name : '';
      if (UV_SCALE[raw] !== undefined && !o.geometry.attributes.uv) boxUV(o.geometry, UV_SCALE[raw]);
      const rel = new THREE.Matrix4().multiplyMatrices(rootInv, o.matrixWorld);
      parts.push({ geo: o.geometry, mat: matByName[raw] || o.material, rel });
    });
    const total = ROWS.length * SEAT_XS.length;
    for (const part of parts) {
      const inst = new THREE.InstancedMesh(part.geo, part.mat, total);
      inst.castShadow = true; inst.receiveShadow = true; inst.frustumCulled = false;
      const m = new THREE.Matrix4();
      const pos = new THREE.Vector3();
      const quat = new THREE.Quaternion();
      const scl = new THREE.Vector3(1, 1, 1);
      const eul = new THREE.Euler();
      let k = 0;
      const seatCol = new THREE.Color();
      for (const row of ROWS) {
        for (const sx of SEAT_XS) {
          pos.copy(S(sx, row.y, row.z));
          // tiny organic yaw variation
          const yaw = (((Math.round(sx * 100) * 37 + Math.round(row.y * 100) * 17) % 11) - 5) * 0.0022;
          eul.set(0, yaw, 0);
          quat.setFromEuler(eul);
          m.compose(pos, quat, scl);
          inst.setMatrixAt(k, m);
          // subtle fabric fade / dye variation from seat to seat
          const h1 = Math.sin(k * 12.9898) * 43758.5453;
          const r1 = h1 - Math.floor(h1);
          const h2 = Math.sin(k * 78.233 + 1.7) * 24634.6345;
          const r2 = h2 - Math.floor(h2);
          const bb = 0.86 + 0.22 * r1;
          seatCol.setRGB(bb * (1.0 + 0.05 * (r2 - 0.5)), bb * (0.96 + 0.04 * r2), bb * (0.94 + 0.05 * r1));
          inst.setColorAt(k, seatCol);
          k++;
        }
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      scene.add(inst);
    }
  }

  // ----- helper to create placed prop groups -----
  function placeGroup(glb, position, rotY = 0, opts = {}) {
    const g = new THREE.Group();
    glb.traverse((o) => { if (o.isMesh) upgradeMesh(o, opts); });
    g.add(glb);
    g.position.copy(position);
    g.rotation.y = rotY;
    return g;
  }

  // table
  const tableGroup = placeGroup(tableGLB, S(TABLE.x, TABLE.y, 0), 0);
  scene.add(tableGroup);

  // bucket + popcorn heap — yawed so the wrap's front (the wordmark medallion)
  // faces the opening camera from the left of the table
  const BUCKET_YAW = 0.24;
  const bucketGroup = placeGroup(bucketGLB, BUCKET_POS, BUCKET_YAW);
  bucketGroup.traverse((o) => {
    if (o.isMesh && o.material === bucketMat) { cylUV(o.geometry, 0.11, 0.245); }
  });
  scene.add(bucketGroup);

  const CUP_YAW = 0.06;
  const cupGroup = placeGroup(cupGLB, CUP_POS, CUP_YAW);
  cupGroup.traverse((o) => {
    if (o.isMesh && o.material === cupMat) cylUV(o.geometry, 0.05, 0.165);
  });
  scene.add(cupGroup);

  // reel sits further back on the table so the whole disc reads instead of being
  // wedged between the bucket and cup
  const reelGroup = placeGroup(reelGLB, REEL_POS, 0.62);
  reelGroup.scale.setScalar(0.80);
  scene.add(reelGroup);

  // ticket cards + crisp printed planes
  {
    const g = new THREE.Group();
    ticketGLB.traverse((o) => { if (o.isMesh) upgradeMesh(o, { uv: false }); });
    g.add(ticketGLB);
    const planeGeoMain = new THREE.PlaneGeometry(0.084, 0.054);
    const planeGeoStub = new THREE.PlaneGeometry(0.029, 0.054);
    const printMat = (tex) => std({ map: tex, roughness: 0.72, metalness: 0.0, envMapIntensity: 0.35 });
    const pm = new THREE.Mesh(planeGeoMain, printMat(ticketMainTex));
    pm.rotation.x = -Math.PI / 2; pm.position.set(-0.016, 0.0039, 0); pm.receiveShadow = true;
    const ps = new THREE.Mesh(planeGeoStub, printMat(ticketStubTex));
    ps.rotation.x = -Math.PI / 2; ps.position.set(0.044, 0.0039, 0); ps.receiveShadow = true;
    g.add(pm, ps);
    g.position.copy(TICKET_POS);
    g.rotation.y = 0.42;
    g.position.y += 0.0005;
    scene.add(g);
  }

  // ----- popcorn kernels -----
  {
    const noise = new ImprovedNoise();
    const baseGeo = kernelGLB.getObjectByProperty('isMesh', true).geometry.clone();
    baseGeo.center();
    function kernelGeo(seed) {
      const g = baseGeo.clone();
      const pos = g.attributes.position;
      const v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        const n = v.clone().normalize();
        const d = noise.noise(v.x * 1.30 + seed, v.y * 1.30 + seed * 1.7, v.z * 1.30 - seed)
          + 0.5 * noise.noise(v.x * 2.6 - seed, v.y * 2.6 + seed, v.z * 2.6 + seed * 0.5);
        v.addScaledVector(n, d * 0.20);
        pos.setXYZ(i, v.x, v.y, v.z);
      }
      g.computeVertexNormals();
      g.scale(0.0128, 0.0098, 0.0112);
      boxUV(g, 55);
      return g;
    }
    const kernelMat = phys({
      color: 0xffffff, roughness: 0.68, metalness: 0.0,
      clearcoat: 0.06, clearcoatRoughness: 0.66,
      envMapIntensity: 0.28,
    });
    kernelMat.name = 'popcorn';
    const geos = [kernelGeo(1.7), kernelGeo(4.3), kernelGeo(8.9)];
    const palette = ['#efd9a9', '#e9cb8d', '#dcb16a', '#c58e47', '#a86f30', '#f2e2bd', '#99632c'];
    const rng = T.mulberry32(2026);

    const layers = [
      { y: 0.150, R: 0.082, n: 34 }, { y: 0.174, R: 0.090, n: 40 },
      { y: 0.198, R: 0.097, n: 45 }, { y: 0.221, R: 0.101, n: 48 },
      { y: 0.244, R: 0.103, n: 50 }, { y: 0.266, R: 0.095, n: 44 },
      { y: 0.286, R: 0.080, n: 36 }, { y: 0.305, R: 0.060, n: 26 },
      { y: 0.320, R: 0.040, n: 15 }, { y: 0.333, R: 0.018, n: 6 },
    ];
    const items = [];
    for (const L of layers) {
      for (let i = 0; i < L.n; i++) {
        const ang = rng() * Math.PI * 2;
        const rr = Math.pow(rng(), 0.62) * L.R;
        const dy = (rng() - 0.5) * 0.013;
        items.push({
          local: new THREE.Vector3(Math.cos(ang) * rr, L.y + dy, Math.sin(ang) * rr),
          variant: Math.floor(rng() * 3),
          quat: new THREE.Quaternion().setFromEuler(new THREE.Euler(rng() * 6.28, rng() * 6.28, rng() * 6.28)),
          scl: new THREE.Vector3(0.82 + rng() * 0.45, 0.78 + rng() * 0.5, 0.82 + rng() * 0.45),
          color: new THREE.Color(palette[Math.floor(rng() * palette.length)]),
        });
      }
    }
    // kernels inside the bucket (local to bucketRig)
    const bucketRig = new THREE.Group();
    bucketRig.position.copy(BUCKET_POS);
    bucketRig.rotation.y = BUCKET_YAW;
    for (let vi = 0; vi < 3; vi++) {
      const subset = items.filter((it) => it.variant === vi);
      const inst = new THREE.InstancedMesh(geos[vi], kernelMat, subset.length);
      inst.castShadow = true; inst.receiveShadow = false; inst.frustumCulled = false;
      const m = new THREE.Matrix4();
      subset.forEach((it, i) => {
        m.compose(it.local, it.quat, it.scl);
        inst.setMatrixAt(i, m);
        inst.setColorAt(i, it.color);
      });
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      bucketRig.add(inst);
    }
    scene.add(bucketRig);

    // a few kernels spilled on the table around the bucket (world space)
    const spill = [
      [0.10, 0.075], [0.16, 0.02], [0.045, 0.13], [0.175, 0.11],
      [0.125, 0.155], [0.02, 0.085], [0.20, 0.055], [-0.03, 0.12],
    ];
    for (const vi of [0, 1, 2]) {
      const sub = spill.filter((_, i) => i % 3 === vi);
      const inst = new THREE.InstancedMesh(geos[vi], kernelMat, sub.length);
      inst.castShadow = true; inst.receiveShadow = false; inst.frustumCulled = false;
      const m = new THREE.Matrix4();
      sub.forEach((sp, i) => {
        // offset from bucket centre on the table, laid flat on the table top
        const wp = BUCKET_POS.clone().add(new THREE.Vector3(sp[0], 0.0085, -sp[1]));
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler((rng() - 0.5) * 0.7, rng() * 6.28, (rng() - 0.5) * 0.7));
        const sc = new THREE.Vector3(0.92, 0.70, 0.92);
        m.compose(wp, q, sc);
        inst.setMatrixAt(i, m);
        inst.setColorAt(i, new THREE.Color(palette[Math.floor(rng() * palette.length)]));
      });
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      scene.add(inst);
    }

  }

  // ----- projector beam (two additive cones) -----
  beamGroup = new THREE.Group();
  {
    const P0 = S(0, -2.25, 5.55);            // projector port (above the back wall)
    const P1 = S(0, 10.20, 3.57);            // screen centre
    const dir = new THREE.Vector3().subVectors(P1, P0);
    const L = dir.length();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    const makeBeam = (rScreen, rProjector, intensity, color) => {
      const geo = new THREE.CylinderGeometry(rScreen, rProjector, L, 64, 24, true);
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 }, uIntensity: { value: intensity },
          uColor: { value: new THREE.Color(color[0], color[1], color[2]) },
          uSeed: { value: Math.random() * 10 },
        },
        vertexShader: `
          varying vec2 vUv; varying vec3 vNormal; varying vec3 vView;
          void main() {
            vUv = uv;
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vView = normalize(-mv.xyz);
            vNormal = normalize(normalMatrix * normal);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: `
          uniform float uTime; uniform float uIntensity; uniform vec3 uColor;
          varying vec2 vUv; varying vec3 vNormal; varying vec3 vView;
          void main() {
            float facing = abs(dot(normalize(vNormal), normalize(vView)));
            float edge = pow(facing, 1.7);
            float along = vUv.y;
            float fade = smoothstep(0.0, 0.04, along) * (1.0 - smoothstep(0.82, 1.0, along));
            float streak = 0.82 + 0.18 * sin(along * 31.0 + uTime * 0.22) * sin(along * 13.0 - uTime * 0.15);
            float a = uIntensity * edge * fade * streak;
            gl_FragColor = vec4(uColor * a, a);
          }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide, fog: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(P0).addScaledVector(dir, 0.5);
      mesh.quaternion.copy(q);
      mesh.renderOrder = 5;
      return mesh;
    };
    const inner = makeBeam(2.15, 0.07, 0.115, [0.82, 0.86, 1.0]);
    const outer = makeBeam(3.1, 0.22, 0.045, [0.70, 0.76, 0.95]);
    beamGroup.add(inner, outer);
    beamGroup.userData.mats = [inner.material, outer.material];
    beamGroup.userData.baseIntensity = [0.115, 0.045];
    scene.add(beamGroup);
  }

  // ----- dust motes -----
  {
    const N = 900;
    const pos = new Float32Array(N * 3);
    const seed = new Float32Array(N);
    const size = new Float32Array(N);
    const rng = T.mulberry32(77);
    const P0 = S(0, -2.25, 5.55), P1 = S(0, 10.2, 3.57);
    for (let i = 0; i < N; i++) {
      if (i < 560) {
        // inside the projector beam cone
        const u = Math.pow(rng(), 0.7); // 0 near projector, 1 at screen
        const p = P0.clone().lerp(P1, 0.03 + u * 0.93);
        const rad = 0.10 + u * 2.2;
        const a = rng() * Math.PI * 2, rr = Math.sqrt(rng()) * rad;
        p.x += Math.cos(a) * rr; p.y += Math.sin(a) * rr * 0.7; p.z += (rng() - 0.5) * 0.8;
        pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
        size[i] = 0.007 + Math.pow(rng(), 2.4) * 0.022;
      } else {
        // ambient room dust
        pos[i * 3] = (rng() - 0.5) * 11.5;
        pos[i * 3 + 1] = 0.5 + rng() * 5.2;
        pos[i * 3 + 2] = -9.8 + rng() * 12.5;
        size[i] = 0.006 + Math.pow(rng(), 2.2) * 0.016;
      }
      seed[i] = rng() * 100;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    dustMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uMap: { value: dustSprite }, uIntensity: { value: 1.0 },
        uColor: { value: new THREE.Color(1.0, 0.86, 0.68) }, uScale: { value: 600 },
      },
      vertexShader: `
        attribute float aSeed; attribute float aSize;
        uniform float uTime; uniform float uScale;
        varying float vTw;
        void main() {
          vec3 p = position;
          p.x += sin(uTime * 0.11 + aSeed * 1.7) * 0.32;
          p.y += sin(uTime * 0.07 + aSeed * 2.3) * 0.22 + mod(uTime * 0.012 + aSeed * 0.1, 0.2);
          p.z += cos(uTime * 0.09 + aSeed * 1.3) * 0.30;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = max(1.0, aSize * uScale / max(0.4, -mv.z));
          vTw = 0.55 + 0.45 * sin(uTime * 0.9 + aSeed * 6.0);
        }`,
      fragmentShader: `
        uniform sampler2D uMap; uniform vec3 uColor; uniform float uIntensity;
        varying float vTw;
        void main() {
          vec4 t = texture2D(uMap, gl_PointCoord);
          gl_FragColor = vec4(uColor * t.rgb, t.a * vTw * uIntensity);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    });
    dustPoints = new THREE.Points(geo, dustMat);
    dustPoints.frustumCulled = false;
    dustPoints.renderOrder = 6;
    scene.add(dustPoints);
  }

  // ----- lights -----
  const addSpot = (opts) => {
    const l = new THREE.SpotLight(opts.color, opts.intensity, opts.distance || 18, opts.angle || 0.5, opts.penumbra ?? 0.9, opts.decay ?? 2);
    l.position.copy(opts.pos);
    l.target.position.copy(opts.target);
    scene.add(l, l.target);
    if (opts.shadow) {
      l.castShadow = true;
      l.shadow.mapSize.set(opts.shadowSize || 2048, opts.shadowSize || 2048);
      l.shadow.camera.near = 0.4; l.shadow.camera.far = opts.shadowFar || 16;
      l.shadow.bias = -0.0006; l.shadow.normalBias = 0.018;
      l.shadow.radius = 2.5;
    }
    if (opts.key) lightBases[opts.key] = l;
    return l;
  };

  // warm key over the table still-life
  addSpot({
    key: 'key', color: 0xffd2a6, intensity: 195, pos: S(0.85, 5.35, 5.6), target: S(-0.02, 8.12, 0.82),
    angle: 0.42, penumbra: 0.9, shadow: true, shadowSize: 2048, shadowFar: 14,
  });
  // low back/rim light from the screen side: separates the props (esp. the film
  // reel and the cup) from the dark room
  addSpot({
    key: 'rim', color: 0xffcf9e, intensity: 3.5, pos: S(-0.35, 9.25, 1.20), target: S(0.0, 8.15, 0.72),
    angle: 0.30, penumbra: 0.95,
  });
  // aisle pools
  addSpot({
    key: 'aisle', color: 0xffc188, intensity: 110, pos: S(0.0, 4.4, 5.95), target: S(0.0, 4.9, 0.2),
    angle: 0.62, penumbra: 0.95, shadow: true, shadowSize: 1024, shadowFar: 14,
  });
  addSpot({
    key: 'aisle2', color: 0xffc188, intensity: 85, pos: S(0.0, 1.6, 6.02), target: S(0.0, 1.4, 0.6),
    angle: 0.62, penumbra: 0.95,
  });
  // curtain / stage washes
  addSpot({ key: 'curtain', color: 0xffb070, intensity: 70, pos: S(-4.0, 7.0, 5.92), target: S(-5.55, 10.25, 2.9), angle: 0.42, penumbra: 0.9 });
  addSpot({ key: 'curtain2', color: 0xffb070, intensity: 70, pos: S(4.0, 7.0, 5.92), target: S(5.55, 10.25, 2.9), angle: 0.42, penumbra: 0.9 });

  // sconce point lights
  const sconceYs = [-1.35, 1.85, 4.95, 8.05];
  lightBases.sconceLights = [];
  for (const sx of [-1, 1]) {
    for (const y of sconceYs) {
      const pl = new THREE.PointLight(0xffb15e, 11.5, 7.0, 2);
      pl.position.copy(S(sx * 5.92, y, 2.95));
      scene.add(pl);
      lightBases.sconceLights.push(pl);
    }
  }
  // recessed downlight point lights (soft tops)
  lightBases.downLights = [];
  const downPos = [[-3.4, 1.0], [3.4, 1.0], [-3.4, 4.4], [3.4, 4.4], [-3.4, 7.4], [3.4, 7.4], [0, 2.7], [0, 6.2]];
  for (const [x, y] of downPos) {
    const pl = new THREE.PointLight(0xffe0c2, 18, 9.0, 2);
    pl.position.copy(S(x, y, 5.1));
    scene.add(pl);
    lightBases.downLights.push(pl);
  }
  // amber glow from centre-aisle step lights
  lightBases.stepLights = [];
  for (const [y, z] of [[4.55, 0.30], [3.37, 0.48], [2.19, 0.66], [1.01, 0.84], [-0.17, 1.02]]) {
    const pl = new THREE.PointLight(0xff8a3a, 2.8, 3.4, 2);
    pl.position.copy(S(0, y, z));
    scene.add(pl);
    lightBases.stepLights.push(pl);
  }
  // faint cool fill from the screen side for the room
  const hemi = new THREE.HemisphereLight(0x7688b0, 0x1a0a08, 0.16);
  scene.add(hemi);
  lightBases.hemi = hemi;

  // ----- dynamic shader hooks -----
  // (velvet curtains handled through curtainWind uniform)

  // ----- post-processing -----
  const msaa = config.msaa ?? 4;
  if (msaa <= 0) {
    composer = new EffectComposer(renderer);
  } else {
    // 4x MSAA by default: the composer renders into an off-screen target, so the
    // renderer's own antialias flag does not apply.
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: msaa });
    composer = new EffectComposer(renderer, rt);
  }

  renderPass = new RenderPass(scene, camera);

  // depth target for DOF (transparent beam/dust are hidden for this pass)
  depthRT = new THREE.WebGLRenderTarget(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  depthRT.depthTexture = new THREE.DepthTexture(1, 1);
  depthRT.depthTexture.type = THREE.UnsignedIntType;
  depthRT.depthTexture.minFilter = THREE.NearestFilter;
  depthRT.depthTexture.magFilter = THREE.NearestFilter;
  depthMat = new THREE.MeshDepthMaterial();

  dofPass = new ShaderPass(DofShader);
  dofPass.uniforms.tDepth.value = depthRT.depthTexture;

  const bl = String(config.bloomParams || '0.36,0.72,0.92').split(',').map(Number);
  bloomPass = new UnrealBloomPass(new THREE.Vector2(1600, 900), bl[0], bl[1], bl[2]);
  gradePass = new ShaderPass(GradeShader);
  outputPass = new OutputPass();

  composer.addPass(renderPass);
  if (config.ao !== false) {
    gtaoPass = new GTAOPass(scene, camera, W, H);
    gtaoPass.output = GTAOPass.OUTPUT.Default;
    gtaoPass.blendIntensity = 0.74;
    gtaoPass.updateGtaoMaterial({
      radius: 0.42, distanceExponent: 1.15, thickness: 1.1, scale: 1.0,
      samples: 16, distanceFallOff: 1.0, screenSpaceRadius: false,
    });
    gtaoPass.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 4, radiusExponent: 1, rings: 2, samples: 16 });
    // the additive projector beam cone is not geometry: keep it out of the AO
    // normal/depth buffer so it doesn't cut a dark hole into the room
    const _aoHide = gtaoPass._overrideVisibility.bind(gtaoPass);
    const _aoRestore = gtaoPass._restoreVisibility.bind(gtaoPass);
    gtaoPass._overrideVisibility = function () {
      _aoHide();
      for (const o of [beamGroup, dustPoints]) {
        if (o && o.visible) { o.visible = false; this._visibilityCache.push(o); }
      }
    };
    gtaoPass._restoreVisibility = function () { _aoRestore(); };
    // render the AO + denoise targets at half resolution: AO is low-frequency and
    // this keeps the interactive frame rate healthy (?aofull=1 for full res)
    const aoScale = config.aoFull ? 1 : 0.5;
    if (gtaoPass.normalRenderTarget) {
      // the normal/depth GBuffer is only read by the AO shader, so keep it half
      // res too (saves a full-resolution extra scene render every frame)
      const rt = gtaoPass.normalRenderTarget;
      const _rtSetSize = rt.setSize.bind(rt);
      rt.setSize = (w, h) => _rtSetSize(Math.max(1, Math.floor(w * aoScale)), Math.max(1, Math.floor(h * aoScale)));
    }
    const _gtaoSetSize = gtaoPass.setSize.bind(gtaoPass);
    gtaoPass.setSize = function (w, h) {
      _gtaoSetSize(Math.max(1, Math.floor(w * aoScale)), Math.max(1, Math.floor(h * aoScale)));
    };
    _gtaoSetSize(gtaoPass.width, gtaoPass.height);
    composer.addPass(gtaoPass);
  }
  if (config.dof !== false) composer.addPass(dofPass);
  if (config.bloom !== false) composer.addPass(bloomPass);
  if (config.grade !== false) composer.addPass(gradePass);
  composer.addPass(outputPass);

  // shadows: lights and occluders are static, so bake the shadow maps once instead
  // of re-rendering them on every composer/DOF/AO pass
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;

  if (disposed) throw new Error('Cinema hero disposed');

  // resize + first frame
  resize();
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => resize());
    ro.observe(canvas.parentElement || canvas);
  }
  window.addEventListener('resize', resize);
  if (onProgress) onProgress(1);
  ready = true;
  return api;
}

// ---------------------------------------------------------------------------
// post-processing shaders
// ---------------------------------------------------------------------------
const DofShader = {
  name: 'DofShader',
  uniforms: {
    tDiffuse: { value: null }, tDepth: { value: null },
    uFocus: { value: 2.0 }, uAperture: { value: 0.0015 }, uMaxBlur: { value: 0.012 },
    uNear: { value: 0.06 }, uFar: { value: 70.0 }, uAspect: { value: 16 / 9 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    #include <packing>
    uniform sampler2D tDiffuse; uniform sampler2D tDepth;
    uniform float uFocus; uniform float uAperture; uniform float uMaxBlur; uniform float uNear; uniform float uFar; uniform float uAspect;
    varying vec2 vUv;
    float viewZAt(vec2 uv) {
      float d = texture2D(tDepth, uv).x;
      return perspectiveDepthToViewZ(d, uNear, uFar);
    }
    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      float vz = viewZAt(vUv);
      float coc = clamp((uFocus + vz) * uAperture, -uMaxBlur, uMaxBlur);
      float r = abs(coc);
      if (r < 0.000035) { gl_FragColor = base; return; }
      vec3 acc = base.rgb;
      float wsum = 1.0;
      const int N = 32;
      for (int i = 0; i < N; i++) {
        float fi = float(i) + 0.5;
        float rr = sqrt(fi / float(N)) * r * 2.0;
        float ang = fi * 2.39996323;
        vec2 off = vec2(cos(ang) / uAspect, sin(ang)) * rr;
        vec2 suv = clamp(vUv + off, vec2(0.001), vec2(0.999));
        // gentle radial falloff: bokeh discs keep their shape but with a softer edge
        float w = 1.0 - 0.55 * (rr / max(r * 2.0, 1e-5));
        acc += texture2D(tDiffuse, suv).rgb * w;
        wsum += w;
      }
      gl_FragColor = vec4(acc / wsum, 1.0);
    }`,
};

const GradeShader = {
  name: 'GradeShader',
  uniforms: {
    tDiffuse: { value: null }, uTime: { value: 0 },
    uResolution: { value: new THREE.Vector2(1600, 900) },
    uVignette: { value: 0.42 }, uGrain: { value: 0.026 }, uCA: { value: 0.0014 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime; uniform vec2 uResolution;
    uniform float uVignette; uniform float uGrain; uniform float uCA;
    varying vec2 vUv;
    float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    void main() {
      vec2 c = vUv - 0.5;
      float r2 = dot(c, c);
      vec2 off = c * r2 * uCA * 5.0;
      vec3 col;
      col.r = texture2D(tDiffuse, vUv + off).r;
      col.g = texture2D(tDiffuse, vUv).g;
      col.b = texture2D(tDiffuse, vUv - off).b;
      float vig = 1.0 - smoothstep(0.28, 0.86, length(c * vec2(1.0, 0.94)));
      col *= mix(1.0 - uVignette, 1.0, vig);
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(col * vec3(0.94, 0.98, 1.08), col * vec3(1.05, 1.00, 0.95), smoothstep(0.04, 0.75, lum));
      float g = hash(floor(vUv * uResolution) + fract(uTime * 7.13) * 311.7) - 0.5;
      col += g * uGrain * (0.35 + 0.65 * smoothstep(0.0, 0.55, lum));
      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }`,
};

function resize() {
  if (disposed) return;
  const s = viewportSize();
  W = s.w; H = s.h;
  camera.aspect = W / H;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(DPR);
  renderer.setSize(W, H, false);
  if (composer) {
    composer.setPixelRatio(DPR);
    composer.setSize(W, H);
  }
  if (depthRT) depthRT.setSize(Math.floor(W * DPR), Math.floor(H * DPR));
  if (dofPass) dofPass.uniforms.uAspect.value = W / H;
  if (gradePass) gradePass.uniforms.uResolution.value.set(W * DPR, H * DPR);
  if (dustMat) dustMat.uniforms.uScale.value = (H * DPR) / (2 * Math.tan((camera.fov * Math.PI) / 360));
  if (bloomPass) bloomPass.resolution.set(W * DPR, H * DPR);
}

// ---------------------------------------------------------------------------
// apply timeline state
// ---------------------------------------------------------------------------
const _cA = new THREE.Color(), _cB = new THREE.Color(), _cT = new THREE.Color(), _cMix = new THREE.Color();
const _cScreenA = new THREE.Color(1.0, 0.80, 0.72);
const _cScreenB = new THREE.Color(1.0, 0.72, 0.46);
const _cScreenT = new THREE.Color(1.0, 0.44, 0.42);

function applyTime(t) {
  currentTime = t;
  const cam = cameraStateAt(t);
  camera.position.copy(S(cam.pos[0], cam.pos[1], cam.pos[2]));
  const target = S(cam.target[0], cam.target[1], cam.target[2]);
  camera.lookAt(target);
  if (Math.abs(camera.fov - cam.fov) > 1e-4) {
    camera.fov = cam.fov;
    camera.updateProjectionMatrix();
  }
  // DOF
  if (dofPass) {
    dofPass.uniforms.uFocus.value = cam.focus;
    dofPass.uniforms.uAperture.value = cam.aperture;
    dofPass.uniforms.uMaxBlur.value = cam.maxblur;
    dofPass.uniforms.uNear.value = camera.near;
    dofPass.uniforms.uFar.value = camera.far;
  }
  if (dustMat) dustMat.uniforms.uScale.value = (H * DPR) / (2 * Math.tan((camera.fov * Math.PI) / 360));

  // film schedule
  const sched = screenScheduleAt(t);
  screenCtl.update(t, sched);
  const screenBoost = 1.09 + 0.02 * sched.b + 0.15 * sched.title;
  screenMat.color.setRGB(screenBoost, screenBoost, screenBoost);

  // screen area light colour follows the film
  _cA.copy(_cScreenA).multiplyScalar(sched.a);
  _cB.copy(_cScreenB).multiplyScalar(sched.b);
  _cT.copy(_cScreenT).multiplyScalar(sched.title);
  _cMix.copy(_cA).add(_cB).add(_cT);
  screenLight.color.copy(_cMix);
  const flick = 1.0 + 0.025 * Math.sin(t * 29.0) * Math.sin(t * 7.3) + 0.015 * Math.sin(t * 53.0);
  screenLight.intensity = lightBases.screen * LOOK.screen * flick * (0.95 + 0.05 * sched.b);

  // exposure: the opening still-life sits a little hotter (the dark rim/room
  // otherwise crushes), then settles as the auditorium reveals
  renderer.toneMappingExposure = lerp(1.38, 1.085, smoothstep(2.5, 13.5, t));

  // lighting narrative: dim opening, reveal as the camera pulls back, settle at the end
  const reveal = smoothstep(4.0, 14.5, t);
  const finale = 1.0 - 0.06 * smoothstep(33.0, 41.0, t);
  const roomGain = (0.42 + 0.58 * reveal) * finale;
  const aurora = 1.0 + 0.04 * Math.sin(t * 0.7);

  if (lightBases.key) lightBases.key.intensity = 195 * LOOK.key * lerp(1.0, 0.80, reveal) * lerp(1.0, 0.92, smoothstep(34, 42, t));
  if (lightBases.rim) lightBases.rim.intensity = 3.5 * lerp(1.0, 0.55, reveal);
  if (lightBases.aisle) lightBases.aisle.intensity = 110 * LOOK.aisle * roomGain * aurora;
  if (lightBases.aisle2) lightBases.aisle2.intensity = 85 * LOOK.aisle * roomGain * aurora;
  if (lightBases.curtain) lightBases.curtain.intensity = 70 * LOOK.curtain * roomGain;
  if (lightBases.curtain2) lightBases.curtain2.intensity = 70 * LOOK.curtain * roomGain;
  if (lightBases.sconceLights) {
    const k = LOOK.sconce * (0.45 + 0.55 * reveal) * finale * (0.98 + 0.02 * Math.sin(t * 5.1));
    lightBases.sconceLights.forEach((l, i) => { l.intensity = 11.5 * k * (0.94 + 0.06 * Math.sin(t * 1.7 + i * 1.3)); });
  }
  if (lightBases.downLights) {
    const k = LOOK.down * (0.25 + 0.75 * reveal) * finale;
    lightBases.downLights.forEach((l) => { l.intensity = 18 * k; });
  }
  if (lightBases.stepLights) {
    const k = LOOK.steps * finale;
    lightBases.stepLights.forEach((l, i) => { l.intensity = 2.8 * k * (0.72 + 0.28 * Math.sin(t * 1.8 - i * 0.75)); });
  }
  if (lightBases.hemi) lightBases.hemi.intensity = 0.22 * (0.50 + 0.50 * reveal) * finale;
  scene.environmentIntensity = 0.26 * (0.78 + 0.22 * reveal);

  // shaders
  curtainWind.value = t;
  if (beamGroup && beamGroup.userData.mats) {
    beamGroup.userData.mats.forEach((m, i) => {
      m.uniforms.uTime.value = t;
      m.uniforms.uIntensity.value = beamGroup.userData.baseIntensity[i] * (0.85 + 0.15 * reveal) * (0.94 + 0.06 * Math.sin(t * 2.3 + i));
    });
  }
  if (dustMat) {
    dustMat.uniforms.uTime.value = t;
    dustMat.uniforms.uIntensity.value = (0.85 + 0.15 * reveal) * lerp(1.0, 0.8, smoothstep(36, 43, t));
  }
  gradePass.uniforms.uTime.value = t;
}

// ---------------------------------------------------------------------------
// render
// ---------------------------------------------------------------------------
function renderFrame() {
  if (!ready) return;
  if (dofPass && depthRT) {
    // depth-only pass for DOF (hide transparent beam / dust points)
    const wasBeam = beamGroup ? beamGroup.visible : false;
    const wasDust = dustPoints ? dustPoints.visible : false;
    if (beamGroup) beamGroup.visible = false;
    if (dustPoints) dustPoints.visible = false;
    scene.overrideMaterial = depthMat;
    renderer.setRenderTarget(depthRT);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    scene.overrideMaterial = null;
    if (beamGroup) beamGroup.visible = wasBeam;
    if (dustPoints) dustPoints.visible = wasDust;
  }

  if (DEBUG_RAW) {
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
  } else {
    composer.render();
  }
}



// ---------------------------------------------------------------------------
// public API (scroll / playback is driven by the host component)
// ---------------------------------------------------------------------------
let perfAcc = 0, perfN = 0;
function govern(rawDt) {
  if (disposed || !ready || rawDt > 0.25 || rawDt <= 0) return;
  perfAcc += rawDt; perfN++;
  if (perfN < 45) return;
  const avg = perfAcc / perfN; perfAcc = 0; perfN = 0;
  if (avg > 0.026 && DPR > 1) {
    DPR = Math.max(1, DPR * 0.72);
    resize();
  }
}

function dispose() {
  if (disposed) return;
  disposed = true;
  try { if (ro) ro.disconnect(); } catch (e) {}
  window.removeEventListener('resize', resize);
  try {
    scene.traverse((o) => {
      if (o.geometry && o.geometry.dispose) o.geometry.dispose();
      const mats = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
      for (const m of mats) {
        if (!m) continue;
        for (const k in m) {
          const v = m[k];
          if (v && v.isTexture) { try { v.dispose(); } catch (e) {} }
        }
        if (m.uniforms) {
          for (const k in m.uniforms) {
            const v = m.uniforms[k] && m.uniforms[k].value;
            if (v && v.isTexture) { try { v.dispose(); } catch (e) {} }
          }
        }
        if (m.dispose) { try { m.dispose(); } catch (e) {} }
      }
    });
  } catch (e) {}
  try { if (envRT) envRT.dispose(); } catch (e) {}
  try { if (depthRT) depthRT.dispose(); } catch (e) {}
  try { if (composer && composer.renderTarget1) composer.renderTarget1.dispose(); } catch (e) {}
  try { if (composer && composer.renderTarget2) composer.renderTarget2.dispose(); } catch (e) {}
  try { if (composer && composer.dispose) composer.dispose(); } catch (e) {}
  try { if (gtaoPass && gtaoPass.dispose) gtaoPass.dispose(); } catch (e) {}
  try { renderer.dispose(); } catch (e) {}
  try { if (renderer.forceContextLoss) renderer.forceContextLoss(); } catch (e) {}
  try { if (window.__cinemaHero === api) delete window.__cinemaHero; } catch (e) {}
}

const api = {
  ready: null,
  duration: DURATION,
  isReady: () => ready,
  applyTime: (t) => applyTime(clamp(t, 0, DURATION)),
  renderFrame,
  resize,
  govern,
  dispose,
  getDPR: () => DPR,
  renderAt(t, type = 'image/png', quality = 1) {
    applyTime(clamp(t, 0, DURATION));
    renderFrame();
    return canvas.toDataURL(type, quality);
  },
  state() {
    let screenMean = null;
    try {
      const c = screenCtl.canvas, g = c.getContext('2d');
      const d = g.getImageData(0, 0, c.width, c.height).data;
      let sum = 0; for (let i = 0; i < d.length; i += 4 * 97) sum += d[i] + d[i + 1] + d[i + 2];
      screenMean = sum / (3 * Math.floor(d.length / (4 * 97))) / 255;
    } catch (e) {}
    return {
      time: currentTime, renderer: renderer.info.render, memory: renderer.info.memory,
      size: [canvas.width, canvas.height], screenMean, dpr: DPR,
    };
  },
  probe(t) {
    applyTime(clamp(t, 0, DURATION));
    camera.updateMatrixWorld(true);
    camera.updateProjectionMatrix();
    const rc = new THREE.Raycaster();
    const out = { cam: camera.position.toArray(), hits: {} };
    const pts = { center: [0, 0], top: [0, 0.85], bottom: [0, -0.85], left: [-0.9, 0], right: [0.9, 0] };
    for (const [k, [x, y]] of Object.entries(pts)) {
      rc.setFromCamera(new THREE.Vector2(x, y), camera);
      const hits = rc.intersectObjects(scene.children, true).filter(h => h.object.visible && h.object.type !== 'Points' && !h.object.material?.isShaderMaterial);
      out.hits[k] = hits.slice(0, 3).map(h => `${h.object.name || h.object.type}:${h.distance.toFixed(2)}`);
    }
    return out;
  },
};

api.ready = init().catch((err) => {
  if (disposed && /disposed/.test(String(err && err.message))) return api;
  throw err;
});

try { window.__cinemaHero = api; } catch (e) {}

return api;
}
