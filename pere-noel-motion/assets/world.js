// Père Noël & Cie — the isometric world.
// Every frame is drawn from timeline time alone (hf-seek). Nothing here reads the clock,
// uses requestAnimationFrame or an unseeded random: any frame renders the same on its own.
const THREE = window.THREE;

const W = 1920;
const H = 1080;
const ASPECT = W / H;

// ---------------------------------------------------------------- helpers
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, k) => a + (b - a) * k;
const seg = (t, a, b) => clamp((t - a) / (b - a));
const frac = (x) => x - Math.floor(x);
const E = {
  lin: (x) => x,
  in2: (x) => x * x,
  out2: (x) => 1 - (1 - x) * (1 - x),
  io2: (x) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2),
  in3: (x) => x * x * x,
  out3: (x) => 1 - Math.pow(1 - x, 3),
  io3: (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2),
  out4: (x) => 1 - Math.pow(1 - x, 4),
  outExpo: (x) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x)),
  inExpo: (x) => (x <= 0 ? 0 : Math.pow(2, 10 * x - 10)),
  outBack: (x) => {
    const s = 1.70158;
    return 1 + (s + 1) * Math.pow(x - 1, 3) + s * Math.pow(x - 1, 2);
  },
  sine: (x) => -(Math.cos(Math.PI * x) - 1) / 2,
};
// Damped spring from 0 to 1, damping ratio z, angular frequency w (rad/s), dt in seconds.
const spring = (dt, z = 0.5, w = 16) => {
  if (dt <= 0) return 0;
  const wd = w * Math.sqrt(1 - z * z);
  return 1 - Math.exp(-z * w * dt) * (Math.cos(wd * dt) + ((z * w) / wd) * Math.sin(wd * dt));
};
const mix = (a, b, k) => (Array.isArray(a) ? a.map((v, i) => lerp(v, b[i], k)) : lerp(a, b, k));
// keys: [[t, value, ease?], ...]; the ease of a key shapes the segment that ends on it.
function track(t, keys) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [t1, v1, e] = keys[i];
    if (t <= t1) {
      const [t0, v0] = keys[i - 1];
      return mix(v0, v1, (E[e] || E.io2)(seg(t, t0, t1)));
    }
  }
  return keys[keys.length - 1][1];
}
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------- palette
const C = {
  snow: "#EEF4F8",
  path: "#D3DEEA",
  rock1: "#4E6A8E",
  rock2: "#3A5070",
  rock3: "#2C3E5A",
  walls: ["#F7E4C6", "#F9C7B5", "#BEE3D7", "#F6DC96", "#D8CCF0", "#F5BCC8"],
  roofs: ["#B8443A", "#3D7D84", "#7C4F8F", "#C46A3B", "#8C3B2F"],
  doors: ["#B8443A", "#2F6B5A", "#3E5C9A", "#7A3E2B"],
  roofEdge: "#8C3B2F",
  brick: "#A64B3A",
  brickDark: "#7E3A2E",
  soot: "#110A09",
  pine: "#1F5B45",
  pine2: "#2A6E52",
  trunk: "#6B4A35",
  lit: "#FFC85A",
  litWarm: "#FFB347",
  dark: "#35507A",
  frame: "#F7F3EA",
  wood: "#8B5A3C",
  woodDark: "#5E3B27",
  door: "#7A3E2B",
  red: "#D7262E",
  red2: "#B81C24",
  gold: "#F4B63F",
  green: "#2E7A57",
  green2: "#3E9A6C",
  skin: "#F2C9A5",
  white: "#FFFFFF",
  ink: "#1C2433",
  steel: "#A3AEBB",
  steelDark: "#4A5262",
  rubber: "#2A2E36",
  concrete: "#D9CDBB",
  cream: "#F2E6D0",
  cardboard: "#C89B6D",
  sack: "#A8774A",
  deer: "#8B5E3C",
  deerLight: "#C49A6C",
  antler: "#E2CFA8",
  pink: "#F29BB0",
  hair: "#5A3A26",
  stone: "#B7C3CF",
  mailbox: "#2E6B57",
  eye: "#2B1D1A",
  blush: "#F7A3AE",
  nose: "#EE9585",
  noseElf: "#F4AA92",
  mouth: "#7A3B2E",
  fluff: "#F6EBDC",
  deerNose: "#3B2522",
  hoof: "#3B2A22",
};

// ---------------------------------------------------------------- materials & geometry
const matCache = new Map();
function mat(c) {
  if (c && c.isMaterial) return c;
  if (matCache.has(c)) return matCache.get(c);
  let m;
  if (c.startsWith("!")) m = new THREE.MeshBasicMaterial({ color: c.slice(1) });
  else m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.82, metalness: 0 });
  matCache.set(c, m);
  return m;
}

// Rounded box, after three.js examples/jsm/geometries/RoundedBoxGeometry.js (MIT).
const _rbN = new THREE.Vector3();
const _rbF = new THREE.Vector3();
const _rbT = new THREE.Vector3();
function rbUv(face, normal, uvAxis, projAxis, radius, side) {
  const arc = (2 * Math.PI * radius) / 4;
  const centre = Math.max(side - 2 * radius, 0);
  _rbT.copy(normal);
  _rbT[projAxis] = 0;
  _rbT.normalize();
  const arcUv = (0.5 * arc) / (arc + centre);
  const ang = 1.0 - _rbT.angleTo(face) / (Math.PI / 4);
  if (Math.sign(_rbT[uvAxis]) === 1) return ang * arcUv;
  return centre / (arc + centre) + arcUv + arcUv * (1.0 - ang);
}
function roundedBox(width, height, depth, segments, radius) {
  radius = Math.min(width / 2, height / 2, depth / 2, radius);
  const ts = segments * 2 + 1;
  const base = new THREE.BoxGeometry(1, 1, 1, ts, ts, ts);
  const g = base.toNonIndexed();
  base.dispose();
  const P = g.attributes.position.array;
  const N = g.attributes.normal.array;
  const U = g.attributes.uv.array;
  const bx = width / 2 - radius;
  const by = height / 2 - radius;
  const bz = depth / 2 - radius;
  const half = 0.5 / ts;
  const faceLen = P.length / 6;
  for (let i = 0, j = 0; i < P.length; i += 3, j += 2) {
    const px = P[i];
    const py = P[i + 1];
    const pz = P[i + 2];
    _rbN.set(px - Math.sign(px) * half, py - Math.sign(py) * half, pz - Math.sign(pz) * half).normalize();
    P[i] = bx * Math.sign(px) + _rbN.x * radius;
    P[i + 1] = by * Math.sign(py) + _rbN.y * radius;
    P[i + 2] = bz * Math.sign(pz) + _rbN.z * radius;
    N[i] = _rbN.x;
    N[i + 1] = _rbN.y;
    N[i + 2] = _rbN.z;
    const side = Math.floor(i / faceLen);
    const F = _rbF;
    if (side === 0) {
      F.set(1, 0, 0);
      U[j] = rbUv(F, _rbN, "z", "y", radius, depth);
      U[j + 1] = 1 - rbUv(F, _rbN, "y", "z", radius, height);
    } else if (side === 1) {
      F.set(-1, 0, 0);
      U[j] = 1 - rbUv(F, _rbN, "z", "y", radius, depth);
      U[j + 1] = 1 - rbUv(F, _rbN, "y", "z", radius, height);
    } else if (side === 2) {
      F.set(0, 1, 0);
      U[j] = 1 - rbUv(F, _rbN, "x", "z", radius, width);
      U[j + 1] = rbUv(F, _rbN, "z", "x", radius, depth);
    } else if (side === 3) {
      F.set(0, -1, 0);
      U[j] = 1 - rbUv(F, _rbN, "x", "z", radius, width);
      U[j + 1] = 1 - rbUv(F, _rbN, "z", "x", radius, depth);
    } else if (side === 4) {
      F.set(0, 0, 1);
      U[j] = 1 - rbUv(F, _rbN, "x", "y", radius, width);
      U[j + 1] = 1 - rbUv(F, _rbN, "y", "x", radius, height);
    } else {
      F.set(0, 0, -1);
      U[j] = rbUv(F, _rbN, "x", "y", radius, width);
      U[j + 1] = 1 - rbUv(F, _rbN, "y", "x", radius, height);
    }
  }
  return g;
}
const geoCache = new Map();
function G(kind, ...a) {
  const k = kind + ":" + a.join(",");
  let g = geoCache.get(k);
  if (!g) {
    if (kind === "box") {
      // every block gets soft, toy-like edges
      const m = Math.min(a[0], a[1], a[2]);
      const r = Math.min(0.2, m * 0.2);
      g = r < 0.012 ? new THREE.BoxGeometry(...a) : roundedBox(a[0], a[1], a[2], m > 0.5 ? 2 : 1, r);
    } else if (kind === "rbox") g = roundedBox(...a);
    else if (kind === "cyl") g = new THREE.CylinderGeometry(...a);
    else if (kind === "sph") g = new THREE.SphereGeometry(...a);
    else if (kind === "tor") g = new THREE.TorusGeometry(...a);
    else if (kind === "cap") g = new THREE.CapsuleGeometry(...a);
    else if (kind === "oct") g = new THREE.OctahedronGeometry(...a);
    else if (kind === "plane") g = new THREE.PlaneGeometry(...a);
    geoCache.set(k, g);
  }
  return g;
}
function mesh(p, geo, m, x = 0, y = 0, z = 0, shadow = true) {
  const o = new THREE.Mesh(geo, mat(m));
  o.position.set(x, y, z);
  o.castShadow = shadow;
  o.receiveShadow = true;
  p.add(o);
  return o;
}
// y is the bottom of the shape for box / cyl.
const box = (p, w, h, d, c, x = 0, y = 0, z = 0, sh = true) => mesh(p, G("box", w, h, d), c, x, y + h / 2, z, sh);
const cyl = (p, rt, rb, h, c, x = 0, y = 0, z = 0, seg = 16, sh = true) =>
  mesh(p, G("cyl", rt, rb, h, Math.max(seg, 12)), c, x, y + h / 2, z, sh);
const sph = (p, r, c, x = 0, y = 0, z = 0, seg = 16, sh = true) =>
  mesh(p, G("sph", r, Math.max(seg, 12), Math.max(9, Math.round(Math.max(seg, 12) * 0.75))), c, x, y, z, sh);
function grp(p, x = 0, y = 0, z = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  p.add(g);
  return g;
}
const UP = V(0, 1, 0);
function rod(p, a, b, r, c, seg = 8) {
  const A = V(...a);
  const B = V(...b);
  const o = mesh(p, G("cyl", r, r, A.distanceTo(B), seg), c);
  o.position.copy(A).add(B).multiplyScalar(0.5);
  o.quaternion.setFromUnitVectors(UP, B.clone().sub(A).normalize());
  return o;
}
function uniqueMat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.9,
    metalness: 0,
    transparent: true,
    depthWrite: opts.depthWrite ?? true,
    opacity: 1,
  });
}

// ---------------------------------------------------------------- renderer, camera, lights
const canvas = document.getElementById("world");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H, false);
renderer.setClearColor(0x000000, 0);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 2000);

const hemi = new THREE.HemisphereLight("#9DB4E0", "#2A3550", 1.5);
scene.add(hemi);
const key = new THREE.DirectionalLight("#DCE6FF", 2.5);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.bias = -0.0004;
key.shadow.normalBias = 0.03;
key.shadow.radius = 3;
key.shadow.camera.near = 1;
key.shadow.camera.far = 400;
scene.add(key);
scene.add(key.target);
const warm = new THREE.PointLight("#FFC98A", 0, 40, 1.4);
scene.add(warm);
// cool back light: separates round shapes from the night
const rim = new THREE.DirectionalLight("#9DB8FF", 0.9);
scene.add(rim);
scene.add(rim.target);
// depth haze over the night landscape (near/far set per frame)
scene.fog = new THREE.Fog("#1C3766", 1e5, 2e5);

// ---------------------------------------------------------------- textures (built after fonts load)
function canvasTex(w, h, draw) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
function drawBike(g, cx, cy, s, color) {
  g.save();
  g.translate(cx, cy);
  g.scale(s, s);
  g.lineCap = "round";
  g.lineJoin = "round";
  g.strokeStyle = "#2A2E36";
  g.lineWidth = 7;
  g.beginPath();
  g.arc(-62, 20, 38, 0, Math.PI * 2);
  g.stroke();
  g.beginPath();
  g.arc(62, 20, 38, 0, Math.PI * 2);
  g.stroke();
  g.strokeStyle = color;
  g.lineWidth = 9;
  g.beginPath();
  g.moveTo(-62, 20);
  g.lineTo(-8, 22);
  g.lineTo(-28, -32);
  g.lineTo(-62, 20);
  g.moveTo(-8, 22);
  g.lineTo(40, -30);
  g.lineTo(-28, -32);
  g.moveTo(40, -30);
  g.lineTo(62, 20);
  g.moveTo(40, -30);
  g.lineTo(34, -50);
  g.lineTo(52, -52);
  g.stroke();
  g.strokeStyle = "#2A2E36";
  g.lineWidth = 8;
  g.beginPath();
  g.moveTo(-42, -36);
  g.lineTo(-16, -36);
  g.stroke();
  g.restore();
}
let TEX = {};
let GLOW;
let POOL;
function buildTextures() {
  TEX.sign = canvasTex(1600, 220, (g, w, h) => {
    g.fillStyle = "#C8202A";
    roundRect(g, 0, 0, w, h, 26);
    g.fill();
    g.strokeStyle = "#F4B63F";
    g.lineWidth = 12;
    roundRect(g, 14, 14, w - 28, h - 28, 18);
    g.stroke();
    g.fillStyle = "#FFF6E8";
    g.font = "700 124px Fredoka";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("PÈRE NOËL & CIE", w / 2, h / 2 + 6);
  });
  TEX.page = canvasTex(720, 900, (g, w, h) => {
    g.fillStyle = "#FFFBF1";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "#C9D8EC";
    g.lineWidth = 2;
    for (let y = 150; y < h - 40; y += 64) {
      g.beginPath();
      g.moveTo(40, y);
      g.lineTo(w - 40, y);
      g.stroke();
    }
    g.strokeStyle = "#E7A9A9";
    g.beginPath();
    g.moveTo(84, 0);
    g.lineTo(84, h);
    g.stroke();
    g.fillStyle = "#24325A";
    g.font = "600 78px Caveat";
    g.textBaseline = "alphabetic";
    g.fillText("Cher Père Noël,", 110, 132);
    drawBike(g, w / 2 + 10, 380, 2.1, "#D7262E");
    g.fillStyle = "#D7262E";
    g.font = "600 104px Caveat";
    g.textAlign = "center";
    g.fillText("un vélo rouge !", w / 2 + 16, 640);
    g.fillStyle = "#24325A";
    g.font = "600 76px Caveat";
    g.fillText("Léa, 7 ans", w / 2 + 100, 800);
    g.fillStyle = "#D7262E";
    g.font = "600 70px Caveat";
    g.fillText("♥", w / 2 + 245, 802);
  });
  TEX.belt = canvasTex(256, 64, (g, w, h) => {
    g.fillStyle = "#30353F";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "#454B57";
    for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 10, h);
  });
  TEX.belt.wrapS = THREE.RepeatWrapping;
  TEX.belt.wrapT = THREE.RepeatWrapping;
  TEX.belt.repeat.set(22, 1);
  TEX.belt2 = TEX.belt.clone();
  TEX.belt2.needsUpdate = true;
  TEX.belt2.repeat.set(4, 1);
  TEX.planks = canvasTex(512, 512, (g, w, h) => {
    const cols = ["#B98A5E", "#B0805A", "#C09366", "#B58660"];
    for (let i = 0; i < 8; i++) {
      g.fillStyle = cols[i % 4];
      g.fillRect(0, i * 64, w, 64);
      g.fillStyle = "rgba(70,40,20,0.35)";
      g.fillRect(0, i * 64, w, 3);
      g.fillRect(((i * 197) % 400) + 40, i * 64, 3, 64);
    }
  });
  TEX.wallpaper = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = "#F4E3C8";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "rgba(200,32,42,0.22)";
    for (let x = 0; x < w; x += 64) g.fillRect(x + 28, 0, 8, h);
  });
  TEX.wallpaper.wrapS = THREE.RepeatWrapping;
  TEX.wallpaper.wrapT = THREE.RepeatWrapping;
  TEX.wallpaper.repeat.set(4, 2);
  TEX.glow = canvasTex(128, 128, (g, w, h) => {
    const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    r.addColorStop(0, "rgba(255,196,110,0.95)");
    r.addColorStop(0.35, "rgba(255,170,80,0.4)");
    r.addColorStop(1, "rgba(255,150,60,0)");
    g.fillStyle = r;
    g.fillRect(0, 0, w, h);
  });
  TEX.halo = canvasTex(64, 64, (g, w, h) => {
    const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    r.addColorStop(0, "rgba(255,255,255,1)");
    r.addColorStop(0.22, "rgba(255,255,255,0.6)");
    r.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = r;
    g.fillRect(0, 0, w, h);
  });
  GLOW = new THREE.MeshBasicMaterial({ map: TEX.glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.5 });
  POOL = new THREE.MeshBasicMaterial({ map: TEX.glow, color: "#FFB066", transparent: true, depthWrite: false, opacity: 0.2 });
  TEX.blob = canvasTex(256, 256, (g, w, h) => {
    const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    r.addColorStop(0, "rgba(40,0,0,0.55)");
    r.addColorStop(1, "rgba(40,0,0,0)");
    g.fillStyle = r;
    g.fillRect(0, 0, w, h);
  });
}

// ---------------------------------------------------------------- builders
function pine(p, x, z, s = 1, y = 0) {
  const g = grp(p, x, y, z);
  g.scale.setScalar(s);
  cyl(g, 0.12, 0.16, 0.45, C.trunk, 0, 0, 0, 12);
  const tiers = [
    [0.95, 1.15, 0.35],
    [0.76, 1.0, 0.95],
    [0.54, 0.86, 1.5],
  ];
  for (const [r, h, y0] of tiers) {
    cyl(g, 0, r, h, C.pine, 0, y0, 0, 16);
    // soft snow cap on every tier
    cyl(g, 0, r * 0.56, h * 0.5, C.snow, 0, y0 + h * 0.5 + 0.004, 0, 16);
  }
  sph(g, 0.085, C.snow, 0, 2.37, 0, 12);
  return g;
}

// Gable roof on a group, ridge along local x (or z when ridgeX is false). Returns its rise.
function gableRoof(g, w, d, y, wallColor, ridgeX = true, roofColor = C.roofEdge) {
  const r = grp(g, 0, y, 0);
  const L = ridgeX ? w : d;
  const S = ridgeX ? d : w;
  if (!ridgeX) r.rotation.y = Math.PI / 2;
  const p = 0.62;
  const rise = (S / 2) * Math.tan(p);
  const s = S / 2 + 0.3;
  const len = s / Math.cos(p);
  for (const sgn of [1, -1]) {
    const cy = rise - (s / 2) * Math.tan(p);
    const slab = mesh(r, G("box", L + 0.5, 0.16, len), roofColor, 0, cy, (sgn * s) / 2);
    slab.rotation.x = sgn * p;
    // a thick, pillowy blanket of snow
    const snow = mesh(r, G("rbox", L + 0.4, 0.3, len - 0.02, 2, 0.14), C.snow, 0, cy + Math.cos(p) * 0.21, (sgn * s) / 2 + sgn * Math.sin(p) * 0.21);
    snow.rotation.x = sgn * p;
  }
  // snow roll along the ridge
  const roll = mesh(r, G("cap", 0.17, L + 0.08, 6, 16), C.snow, 0, rise + 0.16, 0);
  roll.rotation.z = Math.PI / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-S / 2, 0);
  shape.lineTo(S / 2, 0);
  shape.lineTo(0, rise);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: L, bevelEnabled: false });
  geo.rotateY(Math.PI / 2);
  geo.translate(-L / 2, 0, 0);
  mesh(r, geo, wallColor);
  return { rise, eave: s };
}

function windowOn(g, face, u, y, half, lit = true, ww = 0.52, wh = 0.62) {
  const wg = grp(g);
  if (face === "z") wg.position.set(u, y, half + 0.02);
  else {
    wg.position.set(half + 0.02, y, u);
    wg.rotation.y = Math.PI / 2;
  }
  box(wg, ww + 0.14, wh + 0.14, 0.05, C.frame, 0, -wh / 2 - 0.07, 0, false);
  box(wg, ww, wh, 0.07, lit ? "!" + C.lit : C.dark, 0, -wh / 2, 0, false);
  box(wg, 0.045, wh, 0.09, C.frame, 0, -wh / 2, 0, false);
  box(wg, ww, 0.045, 0.09, C.frame, 0, -0.022, 0, false);
  box(wg, ww + 0.24, 0.1, 0.22, C.snow, 0, -wh / 2 - 0.12, 0.06, false);
  if (lit) {
    // warm halo on the wall and a pool of light on the snow
    const halo = mesh(wg, G("plane", ww * 2.4, wh * 2.2), GLOW, 0, -wh / 2, 0.09, false);
    halo.renderOrder = 2;
    const pool = mesh(wg, G("plane", ww * 3.4, 1.7), POOL, 0, -y + 0.045, 0.95, false);
    pool.rotation.x = -Math.PI / 2;
    pool.renderOrder = 2;
  }
  return wg;
}

// A house: walls, base, gable roof, windows on its two visible faces, a door, a chimney, fairy lights.
const bulbList = [];
const lampList = [];
function house(p, o) {
  const g = grp(p, o.x, 0, o.z);
  const { w, d, h } = o;
  box(g, w + 0.12, 0.28, d + 0.12, C.stone, 0, 0, 0);
  box(g, w, h, d, o.wall, 0, 0.0, 0);
  const roof = gableRoof(g, w, d, h, o.wall, o.ridgeX, o.roof || C.roofEdge);
  const rise = roof.rise;
  // chimney
  const cx = o.chimney[0];
  const cz = o.chimney[1];
  const cw = o.cw || 0.5;
  const topY = h + rise + 0.55;
  box(g, cw, topY - h, cw, C.brick, cx, h, cz);
  box(g, cw + 0.14, 0.14, cw + 0.14, C.brickDark, cx, topY - 0.14, cz);
  box(g, cw - 0.12, 0.02, cw - 0.12, C.soot, cx, topY, cz, false);
  // door on +z
  const dx = o.doorX ?? -w * 0.18;
  box(g, 0.66, 1.2, 0.08, o.door || C.door, dx, 0.28, d / 2 + 0.02);
  sph(g, 0.04, C.gold, dx + 0.22, 0.86, d / 2 + 0.09, 10, false);
  box(g, 0.9, 0.12, 0.5, C.stone, dx, 0, d / 2 + 0.28);
  // windows
  const lit = o.lit ?? [true, true, true];
  windowOn(g, "z", w * 0.24, h * 0.78, d / 2, lit[0]);
  windowOn(g, "x", -d * 0.18, h * 0.78, w / 2, lit[1]);
  if (d > 2.4) windowOn(g, "x", d * 0.24, h * 0.78, w / 2, lit[2]);
  // fairy lights along the eave that faces the camera
  const L = o.ridgeX ? w + 0.5 : d + 0.5;
  const n = Math.max(6, Math.round(L / 0.3));
  const ey = h - 0.215 - 0.1;
  const ox = p.position.x + o.x;
  const oz = p.position.z + o.z;
  const c0 = Math.floor((o.x * 7.1 + o.z * 3.3 + 100) % 5);
  for (let k = 0; k < n; k++) {
    const a = -L / 2 + 0.12 + ((L - 0.24) * k) / (n - 1);
    const sag = 0.07 * Math.abs(Math.sin((Math.PI * k) / 3));
    const along = o.ridgeX ? [a, roof.eave + 0.03] : [roof.eave + 0.03, -a];
    bulbList.push({ x: ox + along[0], y: ey - sag, z: oz + along[1], c: (c0 + k) % 5 });
  }
  const chimneyTop = V(o.x + cx, topY, o.z + cz).add(p.position);
  return { g, chimneyTop, roofY: h + rise, rise, w, d, h };
}

function island(p, w, d) {
  mesh(p, G("rbox", w, 0.7, d, 3, 0.34), C.snow, 0, -0.35, 0);
  mesh(p, G("rbox", w - 0.4, 2.2, d - 0.4, 2, 0.5), C.rock1, 0, -1.7, 0);
  mesh(p, G("rbox", (w - 0.4) * 0.74, 1.9, (d - 0.4) * 0.74, 2, 0.45), C.rock2, 0, -3.65, 0);
  mesh(p, G("rbox", (w - 0.4) * 0.44, 1.6, (d - 0.4) * 0.44, 2, 0.4), C.rock3, 0, -5.3, 0);
  mesh(p, G("rbox", (w - 0.4) * 0.18, 1.3, (d - 0.4) * 0.18, 2, 0.3), C.rock3, 0, -6.6, 0);
}

function lamp(p, x, z) {
  cyl(p, 0.05, 0.07, 1.5, "#2C2F3A", x, 0, z, 12);
  box(p, 0.24, 0.2, 0.24, "#2C2F3A", x, 1.5, z);
  sph(p, 0.11, "!#FFE2A0", x, 1.62, z, 14, false);
  lampList.push({ x: p.position.x + x, y: 1.62, z: p.position.z + z });
}

const villages = [];
const smokeSources = [];
function village(cx, cz, size, seed, lea = false) {
  const g = grp(scene, cx, 0, cz);
  island(g, size, size);
  const R = rng(seed);
  const R2 = rng(seed * 31 + 5);
  const houses = [];
  // street cross
  box(g, size - 1.2, 0.03, 1.3, C.path, 0, 0, size * 0.18);
  box(g, 1.3, 0.03, size - 1.2, C.path, -size * 0.12, 0, 0);
  const n = size >= 18 ? 3 : 2;
  const cell = (size - 2) / n;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const x = -size / 2 + 1 + cell * (i + 0.5);
      const z = -size / 2 + 1 + cell * (j + 0.5);
      if (lea && i === 1 && j === 1) continue;
      if (R() < 0.74) {
        const w = 2.4 + R() * 0.9;
        const d = 2.0 + R() * 0.8;
        const h = 1.6 + R() * 0.7;
        const hx = x + (R() - 0.5) * (cell - w) * 0.6;
        const hz = z + (R() - 0.5) * (cell - d) * 0.6;
        const ridgeX = R() < 0.6;
        const hs = house(g, {
          x: hx,
          z: hz,
          w,
          d,
          h,
          wall: C.walls[Math.floor(R() * C.walls.length)],
          roof: C.roofs[Math.floor(R2() * C.roofs.length)],
          door: C.doors[Math.floor(R2() * C.doors.length)],
          ridgeX,
          chimney: [w * (R() < 0.5 ? 0.25 : -0.25), ridgeX ? -d * 0.18 : d * 0.15],
          lit: [R() < 0.8, R() < 0.6, R() < 0.7],
        });
        houses.push(hs);
        if (R() < 0.6) pine(g, hx + w / 2 + 0.9, hz - d / 2 + 0.2, 0.7 + R() * 0.35);
        if (R() < 0.5) pine(g, hx - w / 2 - 0.7, hz + d / 2 - 0.4, 0.6 + R() * 0.3);
      } else {
        const k = 2 + Math.floor(R() * 3);
        for (let q = 0; q < k; q++) pine(g, x + (R() - 0.5) * cell * 0.7, z + (R() - 0.5) * cell * 0.7, 0.7 + R() * 0.6);
      }
    }
  }
  // edge pines and lamps
  for (let q = 0; q < Math.round(size / 3); q++) {
    const side = Math.floor(R() * 4);
    const a = (R() - 0.5) * (size - 2);
    const e = size / 2 - 0.8;
    const [x, z] = side === 0 ? [a, -e] : side === 1 ? [-e, a] : side === 2 ? [a, e] : [e, a];
    pine(g, x, z, 0.55 + R() * 0.4);
  }
  lamp(g, size * 0.2, size * 0.18 + 1.0);
  lamp(g, -size * 0.12 + 1.0, -size * 0.25);
  const v = { g, houses, size, center: V(cx, 0, cz) };
  villages.push(v);
  return v;
}

// --- characters: chibi proportions, big glossy eyes, rosy cheeks
function eyes(p, y, z, sep = 0.07, r = 0.028) {
  sph(p, r, C.ink, -sep, y, z, 6, false);
  sph(p, r, C.ink, sep, y, z, 6, false);
}
const _Z = V(0, 0, 1);
// A feature stuck on a sphere of radius r, in direction dir (local +z is the face).
function onSphere(p, r, dir, geo, m, scale) {
  const n = V(...dir).normalize();
  const o = mesh(p, geo, m, n.x * r, n.y * r, n.z * r, false);
  o.quaternion.setFromUnitVectors(_Z, n);
  if (scale) o.scale.set(...scale);
  return o;
}
function face(head, r, o = {}) {
  const sep = o.sep ?? 0.36;
  const ey = o.ey ?? 0.04;
  for (const s of [-1, 1]) {
    onSphere(head, r * 0.96, [s * sep, ey, 0.93], G("sph", r * 0.155, 16, 12), C.eye, [0.88, 1.16, 0.55]);
    onSphere(head, r * 1.05, [s * sep + 0.07, ey + 0.1, 0.93], G("sph", r * 0.05, 10, 8), "!#FFFFFF");
    onSphere(head, r * 1.035, [s * sep - 0.05, ey - 0.07, 0.93], G("sph", r * 0.025, 8, 6), "!#FFFFFF");
    onSphere(head, r * 0.975, [s * (sep + 0.22), ey - 0.27, 0.8], G("sph", r * 0.16, 14, 10), "!" + C.blush, [1, 0.6, 0.3]);
  }
  if (o.nose) onSphere(head, r * 0.98, [0, ey - 0.16, 1], G("sph", r * o.nose, 12, 10), o.noseColor || C.nose);
  if (o.mouth !== false) {
    const m = onSphere(head, r * 0.985, [0, ey - 0.36, 0.93], G("tor", r * 0.1, r * 0.024, 6, 14, Math.PI), C.mouth);
    m.rotateZ(Math.PI);
  }
}

function elf(p, x, z, ry = 0, hat = C.red) {
  const g = grp(p, x, 0, z);
  g.rotation.y = ry;
  // curly shoes and striped stockings
  for (const s of [-1, 1]) {
    cyl(g, 0.055, 0.055, 0.26, C.white, s * 0.1, 0.06, 0, 12);
    for (const yy of [0.1, 0.2]) cyl(g, 0.058, 0.058, 0.045, C.red, s * 0.1, yy, 0, 12);
    const shoe = sph(g, 0.085, C.woodDark, s * 0.1, 0.06, 0.05, 14);
    shoe.scale.set(0.95, 0.62, 1.45);
    sph(g, 0.03, C.gold, s * 0.1, 0.1, 0.17, 8, false);
  }
  // round tunic, belt, collar
  const tunic = sph(g, 0.27, C.green, 0, 0.5, 0, 22);
  tunic.scale.set(1, 1.0, 0.92);
  mesh(g, G("tor", 0.25, 0.045, 10, 24), C.woodDark, 0, 0.42, 0).rotation.x = Math.PI / 2;
  box(g, 0.11, 0.1, 0.05, C.gold, 0, 0.37, 0.245, false);
  mesh(g, G("tor", 0.17, 0.06, 10, 22), hat === C.red ? C.red : C.gold, 0, 0.73, 0).rotation.x = Math.PI / 2;
  // big head
  const head = grp(g, 0, 1.0, 0);
  sph(head, 0.3, C.skin, 0, 0, 0, 26);
  face(head, 0.3, { nose: 0.085, noseColor: C.noseElf });
  for (const s of [-1, 1]) {
    const ear = mesh(head, G("cyl", 0, 0.075, 0.22, 12), C.skin, s * 0.31, 0.02, -0.02);
    ear.rotation.z = -s * 1.2;
    ear.scale.set(1, 1, 0.55);
  }
  // floppy hat with a pompom
  const brim = mesh(head, G("tor", 0.26, 0.07, 10, 26), C.white, 0, 0.15, -0.01);
  brim.rotation.x = Math.PI / 2 - 0.12;
  const hg = grp(head, 0, 0.17, -0.03);
  hg.rotation.set(-0.32, 0, 0.22);
  cyl(hg, 0.1, 0.27, 0.32, hat, 0, 0, 0, 20);
  const tip = grp(hg, 0, 0.3, 0);
  tip.rotation.z = -0.75;
  cyl(tip, 0, 0.1, 0.3, hat, 0, 0, 0, 16);
  sph(tip, 0.075, C.white, 0, 0.3, 0, 14);
  const arms = [];
  for (const s of [-1, 1]) {
    const a = grp(g, s * 0.25, 0.66, 0);
    mesh(a, G("cap", 0.065, 0.18, 6, 12), C.green, 0, -0.15, 0);
    sph(a, 0.075, hat === C.red ? C.red : C.gold, 0, -0.31, 0, 14);
    a.rotation.z = s * 0.35;
    arms.push(a);
  }
  return { g, head, armL: arms[0], armR: arms[1] };
}

function santa(p, x, y, z) {
  const g = grp(p, x, y, z);
  // seated, facing +x: a round red belly
  const belly = sph(g, 0.46, C.red, 0, 0.36, 0, 26);
  belly.scale.set(1.02, 0.92, 1);
  mesh(g, G("tor", 0.42, 0.075, 10, 28), C.white, 0, 0.06, 0).rotation.x = Math.PI / 2;
  mesh(g, G("tor", 0.445, 0.05, 10, 28), C.ink, 0, 0.33, 0).rotation.x = Math.PI / 2;
  box(g, 0.08, 0.17, 0.2, C.gold, 0.47, 0.25, 0, false);
  for (const s of [-1, 1]) {
    // legs forward, round boots
    rod(g, [0.12, 0.12, s * 0.2], [0.56, 0.1, s * 0.22], 0.12, C.red, 14);
    const boot = sph(g, 0.14, C.ink, 0.66, 0.06, s * 0.22, 14);
    boot.scale.set(1.35, 0.8, 1);
  }
  const head = grp(g, 0.03, 0.98, 0);
  const hf = grp(head);
  hf.rotation.y = Math.PI / 2; // the face looks along +x
  sph(hf, 0.33, C.skin, 0, 0, 0, 26);
  face(hf, 0.33, { mouth: false, ey: 0.12, nose: 0.13, noseColor: C.nose });
  // fluffy beard, moustache, eyebrows
  for (const [dx, dy, dz, r] of [
    [0, -0.62, 0.7, 0.21],
    [-0.36, -0.5, 0.66, 0.18],
    [0.36, -0.5, 0.66, 0.18],
    [-0.64, -0.26, 0.6, 0.15],
    [0.64, -0.26, 0.6, 0.15],
    [0, -0.92, 0.42, 0.18],
    [-0.3, -0.82, 0.4, 0.15],
    [0.3, -0.82, 0.4, 0.15],
  ])
    onSphere(hf, 0.33, [dx, dy, dz], G("sph", r, 16, 12), C.white);
  for (const s of [-1, 1]) {
    const m = onSphere(hf, 0.34, [s * 0.16, -0.12, 0.98], G("sph", 0.085, 14, 10), C.white, [1.45, 0.72, 0.8]);
    m.rotateZ(s * -0.3);
    const b = onSphere(hf, 0.335, [s * 0.36, 0.42, 0.85], G("sph", 0.05, 10, 8), C.white, [1.5, 0.6, 0.6]);
    b.rotateZ(s * 0.25);
  }
  // hat: fur brim, slouchy cone, pompom
  const brim = mesh(hf, G("tor", 0.3, 0.085, 10, 28), C.white, 0, 0.18, -0.02);
  brim.rotation.x = Math.PI / 2 - 0.1;
  const hg = grp(hf, 0, 0.2, -0.04);
  hg.rotation.x = -0.45;
  cyl(hg, 0.12, 0.3, 0.34, C.red, 0, 0, 0, 22);
  const tip = grp(hg, 0, 0.32, 0);
  tip.rotation.x = -0.9;
  cyl(tip, 0, 0.12, 0.34, C.red, 0, 0, 0, 18);
  sph(tip, 0.095, C.white, 0, 0.34, 0, 14);
  const arms = [];
  for (const s of [-1, 1]) {
    const a = grp(g, 0.05, 0.52, s * 0.42);
    rod(a, [0, 0, 0], [0.4, -0.14, -s * 0.12], 0.095, C.red, 14);
    mesh(a, G("tor", 0.08, 0.04, 8, 16), C.white, 0.4, -0.14, -s * 0.12).rotation.y = Math.PI / 2;
    sph(a, 0.085, C.ink, 0.47, -0.16, -s * 0.13, 14);
    arms.push(a);
  }
  return { g, head, arms };
}

function reindeer(p, x, z) {
  const g = grp(p, x, 0, z);
  const body = grp(g, 0, 0, 0);
  const torso = mesh(body, G("cap", 0.27, 0.46, 8, 18), C.deer, 0, 0.88, 0);
  torso.rotation.z = Math.PI / 2;
  const belly = sph(body, 0.22, C.deerLight, 0.02, 0.78, 0, 18);
  belly.scale.set(1.55, 0.75, 1.08);
  sph(body, 0.17, C.fluff, 0.34, 0.94, 0, 16);
  sph(body, 0.11, C.fluff, -0.5, 1.02, 0, 14);
  rod(body, [0.3, 0.98, 0], [0.46, 1.24, 0], 0.13, C.deer, 14);
  const head = grp(body, 0.54, 1.38, 0);
  const hf = grp(head);
  hf.rotation.y = Math.PI / 2;
  sph(hf, 0.25, C.deer, 0, 0, 0, 24);
  const muzzle = sph(hf, 0.16, C.deerLight, 0, -0.1, 0.17, 18);
  muzzle.scale.set(1.1, 0.85, 1);
  sph(hf, 0.07, C.deerNose, 0, -0.03, 0.31, 14);
  sph(hf, 0.022, "!#FFFFFF", 0.025, 0.0, 0.37, 8, false);
  face(hf, 0.25, { mouth: false, ey: 0.2, sep: 0.44 });
  for (const s of [-1, 1]) {
    const ear = sph(hf, 0.08, C.deer, s * 0.28, 0.12, -0.04, 14);
    ear.scale.set(1.6, 0.55, 0.7);
    ear.rotation.z = s * 0.4;
    // antlers
    rod(head, [-0.04, 0.18, s * 0.09], [-0.12, 0.48, s * 0.22], 0.032, C.antler, 10);
    rod(head, [-0.08, 0.33, s * 0.15], [0.05, 0.5, s * 0.19], 0.026, C.antler, 10);
    rod(head, [-0.12, 0.48, s * 0.22], [-0.24, 0.58, s * 0.24], 0.026, C.antler, 10);
    sph(head, 0.032, C.antler, -0.12, 0.48, s * 0.22, 10);
  }
  mesh(body, G("tor", 0.14, 0.045, 10, 20), C.red, 0.36, 1.04, 0).rotation.set(0, Math.PI / 2, 0.6);
  sph(body, 0.065, C.gold, 0.46, 0.95, 0, 12);
  const legs = [];
  for (const [lx, lz] of [
    [0.24, 0.11],
    [0.24, -0.11],
    [-0.24, 0.11],
    [-0.24, -0.11],
  ]) {
    const l = grp(body, lx, 0.78, lz);
    cyl(l, 0.055, 0.05, 0.7, C.deer, 0, -0.7, 0, 12);
    cyl(l, 0.058, 0.062, 0.1, C.hoof, 0, -0.76, 0, 12);
    legs.push(l);
  }
  return { g, body, head, legs };
}

// radius of Léa's pyjama at height y (cone over a squashed sphere)
const leaR = (y) => (y >= 0.3 ? 0.25 - ((y - 0.3) / 0.36) * 0.1 : 0.25 * Math.sqrt(Math.max(0, 1 - ((y - 0.3) / 0.15) ** 2)));
function lea(p, x, z) {
  const g = grp(p, x, 0, z);
  const body = grp(g);
  // bunny slippers
  for (const s of [-1, 1]) {
    cyl(body, 0.06, 0.06, 0.26, C.pink, s * 0.09, 0.04, 0, 12);
    const sl = sph(body, 0.085, C.white, s * 0.09, 0.05, 0.04, 14);
    sl.scale.set(0.95, 0.68, 1.4);
    for (const e of [-1, 1]) {
      const ear = mesh(body, G("cap", 0.022, 0.07, 4, 8), C.white, s * 0.09 + e * 0.03, 0.15, 0.01);
      ear.rotation.z = e * 0.25;
    }
  }
  // pyjama with polka dots
  const skirt = sph(body, 0.25, C.pink, 0, 0.3, 0, 22);
  skirt.scale.set(1, 0.6, 1);
  cyl(body, 0.15, 0.25, 0.36, C.pink, 0, 0.3, 0, 22);
  for (const [dx, dy] of [
    [-0.1, 0.36],
    [0.09, 0.44],
    [-0.02, 0.55],
    [0.15, 0.3],
    [-0.17, 0.26],
  ])
    sph(body, 0.026, C.white, dx, dy, Math.sqrt(Math.max(0, leaR(dy) ** 2 - dx * dx)) + 0.004, 8, false);
  mesh(body, G("tor", 0.12, 0.035, 8, 20), C.white, 0, 0.65, 0).rotation.x = Math.PI / 2;
  // big head, fringe, pigtails
  const head = grp(body, 0, 0.92, 0);
  sph(head, 0.3, C.skin, 0, 0, 0, 26);
  const hair = sph(head, 0.318, C.hair, 0, 0.05, -0.05, 26);
  hair.scale.set(1.02, 0.98, 1);
  const fringe = sph(head, 0.2, C.hair, 0, 0.2, 0.15, 18);
  fringe.scale.set(1.35, 0.5, 0.75);
  face(head, 0.3, { ey: -0.02 });
  for (const s of [-1, 1]) {
    const tail = sph(head, 0.13, C.hair, s * 0.36, -0.02, -0.06, 16);
    tail.scale.set(0.9, 1.15, 0.9);
    sph(head, 0.055, C.red, s * 0.29, 0.08, -0.04, 12);
  }
  const arms = [];
  for (const s of [-1, 1]) {
    const a = grp(body, s * 0.2, 0.62, 0);
    mesh(a, G("cap", 0.055, 0.17, 6, 12), C.pink, 0, -0.14, 0);
    sph(a, 0.06, C.skin, 0, -0.29, 0, 12);
    a.rotation.z = s * 0.3;
    arms.push(a);
  }
  return { g, body, head, arms };
}

let HEART;
function heartGeo() {
  if (HEART) return HEART;
  const s = new THREE.Shape();
  s.moveTo(0, -0.5);
  s.bezierCurveTo(-0.12, -0.36, -0.5, -0.12, -0.5, 0.16);
  s.bezierCurveTo(-0.5, 0.44, -0.2, 0.56, 0, 0.3);
  s.bezierCurveTo(0.2, 0.56, 0.5, 0.44, 0.5, 0.16);
  s.bezierCurveTo(0.5, -0.12, 0.12, -0.36, 0, -0.5);
  HEART = new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 3, curveSegments: 12 });
  HEART.center();
  return HEART;
}

function envelope(p, seal = true) {
  const g = grp(p);
  box(g, 0.9, 0.06, 0.62, C.white, 0, -0.03, 0);
  const shape = new THREE.Shape();
  shape.moveTo(-0.45, 0);
  shape.lineTo(0.45, 0);
  shape.lineTo(0, 0.36);
  shape.closePath();
  const flap = mesh(g, new THREE.ShapeGeometry(shape), "#EDE4D3", 0, 0.035, -0.31, false);
  flap.rotation.x = -Math.PI / 2;
  flap.material = new THREE.MeshStandardMaterial({ color: "#EDE4D3", side: THREE.DoubleSide });
  if (seal) {
    const h = mesh(g, heartGeo(), C.red, 0, 0.045, 0.05, false);
    h.scale.setScalar(0.24);
    h.rotation.x = -Math.PI / 2;
  }
  return g;
}

function bike(p) {
  const g = grp(p);
  const frame = grp(g);
  const R = 0.42;
  const rear = [-0.62, R, 0];
  const front = [0.62, R, 0];
  const bb = [-0.08, 0.46, 0];
  const st = [-0.27, 1.02, 0];
  const ht = [0.4, 1.04, 0];
  const hb = [0.47, 0.85, 0];
  const r = 0.045;
  rod(frame, bb, st, r, C.red);
  rod(frame, st, ht, r, C.red);
  rod(frame, bb, hb, r * 1.1, C.red);
  rod(frame, hb, ht, r * 1.2, C.red);
  for (const s of [-1, 1]) {
    rod(frame, [bb[0], bb[1], s * 0.06], [rear[0], rear[1], s * 0.07], 0.028, C.red);
    rod(frame, [st[0] + 0.02, st[1] - 0.06, s * 0.03], [rear[0], rear[1], s * 0.07], 0.026, C.red);
    rod(frame, [hb[0], hb[1], s * 0.04], [front[0], front[1], s * 0.07], 0.03, C.red);
  }
  rod(frame, st, [st[0] - 0.04, st[1] + 0.16, 0], 0.025, C.steel);
  box(frame, 0.32, 0.07, 0.15, C.ink, st[0] - 0.06, st[1] + 0.15, 0);
  rod(frame, ht, [0.36, 1.2, 0], 0.03, C.steel);
  rod(frame, [0.36, 1.2, -0.3], [0.36, 1.2, 0.3], 0.028, C.ink);
  cyl(frame, 0.08, 0.08, 0.05, C.steel, bb[0], bb[1] - 0.025, 0, 10).rotation.x = Math.PI / 2;
  const wheels = [];
  for (const c of [rear, front]) {
    const w = grp(g, c[0], c[1], c[2]);
    mesh(w, G("tor", R, 0.055, 8, 24), C.rubber);
    mesh(w, G("tor", R - 0.06, 0.015, 4, 20), C.steel);
    for (let k = 0; k < 4; k++) {
      const s = mesh(w, G("cyl", 0.012, 0.012, 2 * (R - 0.06), 4), C.steel);
      s.rotation.z = (k * Math.PI) / 4;
    }
    cyl(w, 0.05, 0.05, 0.12, C.steel, 0, -0.06, 0, 8).rotation.x = Math.PI / 2;
    wheels.push(w);
  }
  return { g, frame, wheels };
}

// A gift box, bottom at y = 0. Children toggled for the wrapping sequence.
function gift(p, w = 2.0, h = 1.45, d = 0.95, wrapped = false) {
  const g = grp(p);
  const card = box(g, w, h, d, C.cardboard, 0, 0, 0);
  box(card, w * 0.98, 0.02, 0.16, "#B8875A", 0, h / 2 - 0.005, 0, false);
  const wrap = grp(g);
  box(wrap, w + 0.04, h + 0.03, d + 0.04, C.red, 0, 0, 0);
  const bandX = grp(g, 0, 0, 0);
  box(bandX, w + 0.07, 0.035, 0.2, C.gold, 0, h + 0.015, 0);
  box(bandX, 0.035, h + 0.04, 0.2, C.gold, w / 2 + 0.03, 0, 0);
  box(bandX, 0.035, h + 0.04, 0.2, C.gold, -w / 2 - 0.03, 0, 0);
  const bandZ = grp(g, 0, 0, 0);
  box(bandZ, 0.2, 0.035, d + 0.07, C.gold, 0, h + 0.02, 0);
  box(bandZ, 0.2, h + 0.04, 0.035, C.gold, 0, 0, d / 2 + 0.03);
  box(bandZ, 0.2, h + 0.04, 0.035, C.gold, 0, 0, -d / 2 - 0.03);
  const bow = grp(g, 0, h + 0.04, 0);
  for (const s of [-1, 1]) {
    const loop = mesh(bow, G("tor", 0.17, 0.055, 6, 14), C.gold, s * 0.16, 0.13, 0);
    loop.rotation.set(0, s * 0.5, s * 0.55);
    loop.scale.set(1, 1, 1.4);
  }
  sph(bow, 0.08, C.gold, 0, 0.05, 0, 8);
  if (wrapped) card.visible = false;
  else {
    wrap.scale.y = 0.0001;
    bandX.scale.set(0.0001, 1, 1);
    bandZ.scale.set(1, 1, 0.0001);
    bow.scale.setScalar(0.0001);
  }
  return { g, card, wrap, bandX, bandZ, bow };
}

function sleighTeam(p) {
  const team = grp(p);
  team.rotation.order = "YZX";
  const sl = grp(team);
  for (const s of [-1, 1]) {
    box(sl, 2.3, 0.06, 0.09, C.gold, 0.05, 0.0, s * 0.5);
    const curl = mesh(sl, G("tor", 0.22, 0.04, 6, 14, Math.PI), C.gold, 1.2, 0.22, s * 0.5);
    curl.rotation.z = -Math.PI / 2;
    for (const sx of [-0.7, 0.5]) rod(sl, [sx, 0.03, s * 0.5], [sx, 0.32, s * 0.45], 0.03, C.gold);
  }
  box(sl, 1.9, 0.55, 1.1, C.red, -0.05, 0.3, 0);
  box(sl, 1.96, 0.07, 1.16, C.gold, -0.05, 0.85, 0);
  box(sl, 0.4, 0.5, 1.1, C.red, 0.82, 0.55, 0).rotation.z = -0.5;
  box(sl, 0.28, 0.7, 1.1, C.red, -0.92, 0.85, 0);
  box(sl, 0.34, 0.07, 1.16, C.gold, -0.92, 1.55, 0);
  box(sl, 1.1, 0.12, 0.98, "#7A1218", -0.05, 0.84, 0);
  const sackG = grp(sl, -0.45, 0.86, 0);
  const sack = sph(sackG, 0.55, C.sack, 0, 0.5, 0, 12);
  sack.scale.set(0.95, 1.05, 0.9);
  cyl(sackG, 0.1, 0.16, 0.18, "#8A5E36", 0, 1.02, 0, 8);
  cyl(sackG, 0.13, 0.13, 0.05, C.gold, 0, 1.05, 0, 8);
  const santaR = santa(sl, 0.35, 0.92, 0);
  const deer = [];
  for (const [dx, dz] of [
    [2.5, 0.42],
    [2.5, -0.42],
    [3.55, 0.42],
    [3.55, -0.42],
  ])
    deer.push(reindeer(team, dx, dz));
  for (const s of [-1, 1]) {
    rod(team, [0.8, 1.35, s * 0.32], [2.85, 1.0, s * 0.42], 0.012, C.gold, 4);
    rod(team, [2.85, 0.95, s * 0.42], [3.9, 0.95, s * 0.42], 0.012, C.gold, 4);
  }
  return { team, sl, sackG, santa: santaR, deer };
}

// ---------------------------------------------------------------- the world
const HQ = V(-110, 0, -110);
const ROOM = V(400, 0, 400);
const LEA_HOUSE = { x: 0.5, z: 1.5, w: 3.6, d: 3.0, h: 2.4 };
const MAILBOX = V(3.7, 0, 3.15);

let W0; // Léa's village
let leaHouse;
let heroLetter;
let mailbox;
let letters;
let letterData = [];
const FUNNEL = HQ.clone().add(V(-10.5, 10.4, 1.0));
let hq = {};
let fx = {}; // factory things
let teamR;
let flight = {};
let room = {};
let smoke = [];

function buildVillages() {
  W0 = village(0, 0, 22, 7, true);
  leaHouse = house(W0.g, {
    x: LEA_HOUSE.x,
    z: LEA_HOUSE.z,
    w: LEA_HOUSE.w,
    d: LEA_HOUSE.d,
    h: LEA_HOUSE.h,
    wall: "#F3E6CF",
    ridgeX: true,
    chimney: [0.95, -0.55],
    cw: 0.66,
    doorX: -0.6,
    lit: [true, true, true],
  });
  W0.houses.push(leaHouse);
  // wreath on Léa's door
  const wr = mesh(leaHouse.g, G("tor", 0.17, 0.06, 6, 14), C.pine2, -0.6, 1.12, LEA_HOUSE.d / 2 + 0.08);
  sph(leaHouse.g, 0.05, C.red, -0.6, 0.97, LEA_HOUSE.d / 2 + 0.12, 6);
  wr.castShadow = false;
  // path from the door
  box(W0.g, 0.9, 0.035, 2.4, C.path, LEA_HOUSE.x - 0.6, 0, LEA_HOUSE.z + LEA_HOUSE.d / 2 + 1.2);
  pine(W0.g, -2.4, 3.4, 0.9);
  pine(W0.g, -3.1, 0.2, 1.15);
  pine(W0.g, 3.4, -1.6, 0.8);
  // mailbox
  mailbox = grp(W0.g, MAILBOX.x, 0, MAILBOX.z);
  cyl(mailbox, 0.06, 0.07, 1.0, C.wood, 0, 0, 0, 6);
  box(mailbox, 0.46, 0.42, 0.72, C.mailbox, 0, 1.0, 0);
  box(mailbox, 0.5, 0.06, 0.76, C.snow, 0, 1.42, 0);
  box(mailbox, 0.3, 0.04, 0.05, C.ink, 0, 1.3, 0.365, false);
  mailbox.userData.flag = grp(mailbox, 0.25, 1.1, 0.15);
  box(mailbox.userData.flag, 0.03, 0.42, 0.04, C.red, 0, 0, 0);
  box(mailbox.userData.flag, 0.03, 0.14, 0.2, C.red, 0, 0.28, 0.08);
  // the archipelago
  village(40, -14, 16, 11);
  village(-34, 22, 16, 12);
  village(18, 40, 14, 13);
  village(54, 24, 12, 14);
  village(-56, -8, 14, 15);
  village(-22, -44, 16, 16);
  village(34, -52, 12, 17);
  village(-60, -60, 14, 18);
  village(-4, -78, 12, 19);
  village(70, -30, 12, 20);
  village(-78, 30, 12, 21);
  village(42, 64, 12, 22);
  village(-30, -18, 12, 23);
  // smoke from the chimneys of the villages near the hook
  for (const v of villages.slice(0, 3))
    for (const hs of v.houses) if (hs !== leaHouse && hs.chimneyTop.distanceTo(leaHouse.chimneyTop) > 7.5) smokeSources.push(hs.chimneyTop);
}

function buildLetters() {
  heroLetter = envelope(scene, true);
  heroLetter.scale.setScalar(0.8);
  const N = 760;
  const geo = new THREE.BoxGeometry(0.72, 0.05, 0.5);
  letters = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: "#FFFFFF", roughness: 0.8 }), N);
  letters.castShadow = false;
  letters.frustumCulled = false;
  scene.add(letters);
  const R = rng(99);
  const origins = [];
  for (const v of villages) for (const hs of v.houses) origins.push({ p: hs.chimneyTop.clone(), first: v === W0 ? 2.9 : 3.6 });
  for (let i = 0; i < N; i++) {
    let o;
    let t0;
    if (i < 520) {
      const src = origins[i % origins.length];
      o = src.p.clone().add(V((R() - 0.5) * 1.5, 0.3, (R() - 0.5) * 1.5));
      t0 = src.first + R() * 6.5;
    } else {
      // from beyond the frame: the rest of the world
      const a = R() * Math.PI * 2;
      const rad = 130 + R() * 40;
      o = V(Math.cos(a) * rad, 6 + R() * 20, Math.sin(a) * rad);
      t0 = 3.4 + R() * 6.5;
    }
    const D = 5.6 + R() * 2.2;
    t0 = Math.min(t0, 13.6 - D);
    const p2 = FUNNEL.clone().add(V((R() - 0.5) * 1.2, R() * 0.5, (R() - 0.5) * 1.2));
    const mid = o.clone().lerp(p2, 0.5);
    const p1 = mid.add(V((R() - 0.5) * 18, 22 + R() * 18, (R() - 0.5) * 18));
    letterData.push({ p0: o, p1, p2, t0, D, ph: R() * 6.28, sp: 4 + R() * 5 });
  }
}

function bez(p0, p1, p2, u, out) {
  const a = (1 - u) * (1 - u);
  const b = 2 * (1 - u) * u;
  const c = u * u;
  return out.set(a * p0.x + b * p1.x + c * p2.x, a * p0.y + b * p1.y + c * p2.y, a * p0.z + b * p1.z + c * p2.z);
}

function buildHQ() {
  const g = grp(scene, HQ.x, HQ.y, HQ.z);
  hq.g = g;
  const isl = grp(g, 5, 0, 0);
  island(isl, 58, 34);
  // pines around the HQ
  const R = rng(5);
  for (let i = 0; i < 26; i++) {
    const side = i % 3;
    const x = side === 0 ? -19 + R() * 4 : side === 1 ? -20 + R() * 50 : 26 + R() * 6;
    const z = side === 0 ? -14 + R() * 28 : side === 1 ? -15.5 + R() * 4 : -14 + R() * 8;
    pine(g, x, z, 0.9 + R() * 0.7);
  }
  for (let i = 0; i < 6; i++) pine(g, -16 + i * 2.6, 13 + (i % 2) * 1.6, 0.8 + (i % 3) * 0.2);
  // floor & interior walls (back)
  box(g, 26.6, 0.22, 14.6, C.concrete, 0, 0, 0);
  for (let x = -12; x <= 12; x += 3) box(g, 0.05, 0.005, 14.4, "#CDBFAA", x, 0.22, 0, false);
  const back = grp(g);
  box(back, 26.8, 7, 0.4, C.cream, 0, 0, -7.3);
  box(back, 26.8, 1.6, 0.05, "#B8433A", 0, 0, -7.08, false);
  box(back, 0.4, 7, 14.6, C.cream, -13.2, 0, 0);
  box(back, 0.05, 1.6, 14.6, "#B8433A", -12.98, 0, 0, false);
  // arched windows on the back walls (night outside)
  for (let x = -10; x <= 10; x += 5) {
    box(back, 2.0, 2.6, 0.06, C.frame, x, 3.2, -7.08, false);
    box(back, 1.7, 2.3, 0.08, "#24406A", x, 3.35, -7.06, false);
    box(back, 0.06, 2.3, 0.1, C.frame, x, 3.35, -7.03, false);
  }
  // shelves of gifts on the back wall
  const R2 = rng(77);
  const giftCols = [C.red, C.gold, C.green2, "#3F7CC4", "#F29BB0", C.white, "#7D4FB0"];
  for (const sx of [-11.2, 6.2]) {
    for (let lvl = 0; lvl < 3; lvl++) {
      box(back, 4.2, 0.1, 0.9, C.wood, sx + 2.1, 0.6 + lvl * 1.25, -6.6);
      let x = sx + 0.2;
      while (x < sx + 3.9) {
        const w = 0.4 + R2() * 0.45;
        const h = 0.35 + R2() * 0.5;
        const c = giftCols[Math.floor(R2() * giftCols.length)];
        box(back, w, h, 0.5, c, x + w / 2, 0.7 + lvl * 1.25, -6.55);
        box(back, 0.08, h + 0.01, 0.52, c === C.gold ? C.red : C.gold, x + w / 2, 0.7 + lvl * 1.25, -6.55, false);
        x += w + 0.12;
      }
    }
  }
  // garland on the left wall
  for (let k = 0; k < 28; k++) {
    const z = -6.8 + k * 0.5;
    const y = 5.6 - Math.sin((k / 27) * Math.PI * 3) ** 2 * 0.5;
    sph(back, 0.11, giftCols[k % 4], -12.9, y, z, 6, false);
  }
  // front walls (they sink in the cut-away)
  hq.front = grp(g);
  const fr = hq.front;
  box(fr, 26.8, 7, 0.4, C.brick, 0, 0, 7.3);
  box(fr, 0.4, 7, 6.1, C.brick, 13.2, 0, -4.25);
  box(fr, 0.4, 7, 3.9, C.brick, 13.2, 0, 5.35);
  box(fr, 0.4, 2.2, 4.6, C.brick, 13.2, 4.8, 1.1);
  for (let x = -11; x <= 11; x += 3.2) {
    if (Math.abs(x) < 7.5) continue;
    box(fr, 1.5, 1.9, 0.06, C.frame, x, 1.8, 7.52, false);
    box(fr, 1.25, 1.65, 0.08, "!" + C.lit, x, 1.93, 7.52, false);
  }
  for (const z of [-5.9, -3.0]) {
    box(fr, 0.06, 1.9, 1.5, C.frame, 13.42, 1.8, z, false);
    box(fr, 0.08, 1.65, 1.25, "!" + C.lit, 13.42, 1.93, z, false);
  }
  box(fr, 27.2, 0.35, 0.6, "#8E3A2C", 0, 6.65, 7.3);
  const sign = mesh(fr, new THREE.PlaneGeometry(14, 1.93), new THREE.MeshBasicMaterial({ map: TEX.sign }), 0, 4.4, 7.53, false);
  hq.sign = sign;
  // hangar door frame on +x
  box(fr, 0.6, 4.9, 0.4, C.gold, 13.25, 0, -1.2);
  box(fr, 0.6, 4.9, 0.4, C.gold, 13.25, 0, 3.4);
  box(fr, 0.6, 0.35, 5.0, C.gold, 13.25, 4.75, 1.1);
  // roof
  hq.roof = grp(g, 0, 7, 0);
  const rf = hq.roof;
  box(rf, 27.2, 0.45, 15.2, "#8E3A2C", 0, 0, 0);
  box(rf, 27.0, 0.12, 15.0, C.snow, 0, 0.45, 0);
  for (let i = 0; i < 4; i++) {
    const x0 = -13 + i * 6.5;
    const tooth = grp(rf, x0, 0.5, 0);
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(6.5, 0);
    shape.lineTo(6.5, 2.3);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 14.6, bevelEnabled: false });
    geo.translate(0, 0, -7.3);
    mesh(tooth, geo, C.snow);
    box(tooth, 0.12, 2.1, 14.2, "!" + "#FFD27A", 6.48, 0.05, 0, false);
  }
  const fun = grp(rf, -10.5, 2.6, 1.0);
  cyl(fun, 0.6, 0.6, 1.2, C.steel, 0, -1.6, 0, 12);
  const cone = cyl(fun, 2.2, 0.6, 1.8, C.red, 0, -0.4, 0, 16);
  cone.material = new THREE.MeshStandardMaterial({ color: C.red, side: THREE.DoubleSide, roughness: 0.85 });
  cone.geometry = new THREE.CylinderGeometry(2.2, 0.6, 1.8, 16, 1, true);
  mesh(fun, G("tor", 2.2, 0.12, 6, 24), C.gold, 0, 1.4, 0).rotation.x = Math.PI / 2;
  for (const [x, z] of [
    [7.5, -4.5],
    [10.5, -4.5],
  ]) {
    box(rf, 1.1, 3.6, 1.1, C.brick, x, 0.4, z);
    box(rf, 1.3, 0.25, 1.3, C.brickDark, x, 3.9, z);
    smokeSources.push(HQ.clone().add(V(x, 11.2, z)));
  }
  // ---------------- interior: the line
  const L = grp(g);
  hq.line = L;
  const beltLen = 25.2;
  const beltX0 = -11.8;
  box(L, beltLen, 0.62, 1.5, C.steelDark, beltX0 + beltLen / 2, 0.22, 1.0);
  const beltTop = mesh(L, new THREE.BoxGeometry(beltLen, 0.06, 1.22), new THREE.MeshStandardMaterial({ map: TEX.belt, roughness: 0.9 }), beltX0 + beltLen / 2, 0.87, 1.0);
  beltTop.castShadow = false;
  fx.beltTex = TEX.belt;
  for (let x = beltX0 + 0.6; x < beltX0 + beltLen; x += 2.4) {
    box(L, 0.12, 0.22, 0.12, C.ink, x, 0, 0.35);
    box(L, 0.12, 0.22, 0.12, C.ink, x, 0, 1.65);
  }
  box(L, beltLen, 0.08, 0.1, C.gold, beltX0 + beltLen / 2, 0.84, 1.8);
  // letter pipe
  cyl(L, 0.42, 0.42, 5.0, C.steel, -10.5, 2.0, 1.0, 12);
  cyl(L, 0.55, 0.42, 0.3, C.steel, -10.5, 1.7, 1.0, 12);
  // scanner arch
  const arch = grp(L, -7.5, 0.9, 1.0);
  box(arch, 0.22, 2.0, 0.22, C.white, 0, 0, 0.78);
  box(arch, 0.22, 2.0, 0.22, C.white, 0, 0, -0.78);
  box(arch, 0.3, 0.3, 1.8, C.red, 0, 2.0, 0);
  const beamMat = new THREE.MeshBasicMaterial({ color: "#FFD45A", transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  fx.beam = mesh(arch, new THREE.PlaneGeometry(0.06, 1.9), beamMat, 0, 1.0, 0, false);
  fx.beam.rotation.y = Math.PI / 2;
  fx.beam.scale.set(1, 1, 1);
  fx.beamWide = mesh(arch, new THREE.PlaneGeometry(1.5, 1.9), beamMat, 0, 1.0, 0, false);
  fx.beamWide.rotation.y = Math.PI / 2;
  fx.beamMat = beamMat;
  // station signs on the floor
  // corkboard at the atelier
  const board = grp(L, -3.0, 0.22, -1.9);
  box(board, 0.1, 2.6, 0.1, C.woodDark, -1.0, 0, 0);
  box(board, 0.1, 2.6, 0.1, C.woodDark, 1.0, 0, 0);
  box(board, 2.3, 1.6, 0.12, "#C79B6A", 0, 1.2, 0);
  box(board, 2.42, 1.72, 0.08, C.woodDark, 0, 1.14, -0.04);
  fx.boardPos = HQ.clone().add(V(-3.0, 0.22 + 2.0, -1.9 + 0.1));
  // workbench lamp
  // wrapping gantry
  const gan = grp(L, 3.0, 0.22, 1.0);
  box(gan, 0.2, 4.6, 0.2, C.gold, -1.4, 0, -1.0);
  box(gan, 0.2, 4.6, 0.2, C.gold, 1.4, 0, -1.0);
  box(gan, 3.0, 0.25, 0.3, C.gold, 0, 4.6, -1.0);
  box(gan, 0.3, 0.25, 1.4, C.gold, 0, 4.6, -0.4);
  fx.cable = box(gan, 0.04, 1, 0.04, C.ink, 0, 3.6, 0);
  // rolls of paper behind the gantry
  for (let i = 0; i < 4; i++) {
    const rr = mesh(L, G("cyl", 0.22, 0.22, 1.5, 12), [C.red, C.gold, C.green2, "#3F7CC4"][i], 1.8 + i * 0.75, 0.6, -2.2);
    rr.rotation.x = Math.PI / 2;
  }
  box(L, 3.6, 0.35, 0.6, C.wood, 2.9, 0.22, -2.2);
  // dock outside the hangar door
  const dock = grp(g, 0, 0, 0);
  box(dock, 12, 0.22, 7, "#CBBFAE", 19.5, 0, 1.0);
  // incline loader
  const inc = grp(dock, 13.4, 0.9, 1.0);
  const incLen = 3.0;
  const ang = 0.5;
  inc.rotation.z = ang;
  box(inc, incLen, 0.12, 1.0, C.steelDark, incLen / 2, -0.12, 0);
  const incTop = mesh(inc, new THREE.BoxGeometry(incLen, 0.04, 0.84), new THREE.MeshStandardMaterial({ map: TEX.belt2, roughness: 0.9 }), incLen / 2, 0.02, 0);
  incTop.castShadow = false;
  rod(dock, [14.0, 0.2, 0.55], [14.0, 1.2, 0.55], 0.06, C.ink);
  rod(dock, [15.6, 0.2, 0.55], [15.6, 2.0, 0.55], 0.06, C.ink);
  fx.incTop = HQ.clone().add(V(13.4 + Math.cos(ang) * incLen, 0.9 + Math.sin(ang) * incLen + 0.08, 1.0));
  // elves
  fx.elves = [
    elf(L, -8.9, -0.7, 0.4, C.red),
    elf(L, -4.3, -0.55, 0.3, C.green2),
    elf(L, -1.7, -0.55, -0.3, C.red),
    elf(L, 4.6, -0.6, -0.2, C.red),
    elf(L, 11.6, -0.8, 0.5, C.green2),
  ];
  // hero items in the factory
  fx.letter = envelope(L, true);
  fx.page = mesh(scene, new THREE.PlaneGeometry(2.0, 2.5), new THREE.MeshBasicMaterial({ map: TEX.page, side: THREE.DoubleSide }), 0, 0, 0, false);
  fx.bike = bike(L);
  fx.gift = gift(L, 2.35, 1.45, 0.95);
  // a stream of other letters on the belt at the sorting station
  fx.others = [];
  for (let i = 0; i < 7; i++) {
    const e = envelope(L, false);
    e.scale.setScalar(0.9);
    fx.others.push(e);
  }
}

function buildTeam() {
  teamR = sleighTeam(scene);
}

// Monotone cubic (Fritsch–Carlson) through [t, u] keys: smooth speed, no overshoot.
function monoSlopes(keys) {
  const n = keys.length;
  const d = [];
  const m = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) d.push((keys[i + 1][1] - keys[i][1]) / (keys[i + 1][0] - keys[i][0]));
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }
    const a = m[i] / d[i];
    const b = m[i + 1] / d[i];
    const q = a * a + b * b;
    if (q > 9) {
      const tau = 3 / Math.sqrt(q);
      m[i] = tau * a * d[i];
      m[i + 1] = tau * b * d[i];
    }
  }
  return m;
}
function monoEval(t, keys, m) {
  if (t <= keys[0][0]) return keys[0][1];
  const n = keys.length;
  if (t >= keys[n - 1][0]) return keys[n - 1][1];
  let i = 0;
  while (t > keys[i + 1][0]) i++;
  const [t0, u0] = keys[i];
  const [t1, u1] = keys[i + 1];
  const h = t1 - t0;
  const x = (t - t0) / h;
  const x2 = x * x;
  const x3 = x2 * x;
  return (2 * x3 - 3 * x2 + 1) * u0 + (x3 - 2 * x2 + x) * h * m[i] + (-2 * x3 + 3 * x2) * u1 + (x3 - x2) * h * m[i + 1];
}

function buildFlight() {
  const C0 = leaHouse.chimneyTop;
  // one house per village on the way: the one nearest the village centre
  const pick = (cx, cz) => {
    const v = villages.find((q) => q.center.x === cx && q.center.z === cz);
    let best = null;
    let bd = 1e9;
    for (const hs of v.houses) {
      const d = Math.hypot(hs.chimneyTop.x - cx - 1.5, hs.chimneyTop.z - cz - 1.5);
      if (d < bd) {
        bd = d;
        best = hs;
      }
    }
    return best.chimneyTop.clone();
  };
  flight.targets = [pick(-60, -60), pick(-22, -44), pick(-30, -18)];
  const above = (c) => c.clone().add(V(-0.3, 3.0, 0));
  const pts = [
    HQ.clone().add(V(16.5, 0.22, 1.0)),
    HQ.clone().add(V(22.5, 0.9, 1.5)),
    HQ.clone().add(V(30, 5, 6)),
    above(flight.targets[0]),
    above(flight.targets[1]),
    above(flight.targets[2]),
    C0.clone().add(V(-3.4, 2.5, -0.8)),
    C0.clone().add(V(-1.15, 1.9, 0)),
  ];
  const times = [29.0, 29.45, 29.85, 30.9, 31.75, 32.45, 33.45, 34.15];
  flight.dropTimes = [30.9, 31.75, 32.45];
  flight.curve = new THREE.CatmullRomCurve3(pts, false, "centripetal");
  const per = 200;
  const lens = flight.curve.getLengths((pts.length - 1) * per);
  const total = lens[lens.length - 1];
  flight.keys = times.map((t, i) => [t, lens[i * per] / total]);
  flight.slopes = monoSlopes(flight.keys);
  const N = 170;
  flight.dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshBasicMaterial({ color: C.gold }), N);
  flight.dots.frustumCulled = false;
  scene.add(flight.dots);
  flight.dotU = [];
  for (let i = 0; i < N; i++) flight.dotU.push(0.03 + (i / (N - 1)) * 0.93);
  flight.drops = [];
  for (let i = 0; i < 3; i++) {
    const gg = grp(scene);
    box(gg, 0.5, 0.36, 0.5, i % 2 ? C.green2 : C.red, 0, -0.18, 0);
    box(gg, 0.54, 0.04, 0.12, C.gold, 0, 0.16, 0);
    box(gg, 0.12, 0.04, 0.54, C.gold, 0, 0.16, 0);
    flight.drops.push(gg);
  }
  flight.gift = gift(scene, 1.0, 0.62, 0.42, true);
}

function buildRoom() {
  const g = grp(scene, ROOM.x, ROOM.y, ROOM.z);
  room.g = g;
  const S = 9;
  const st = grp(g);
  room.static = st;
  // floor slab with planks
  const floorMats = [mat("#6E4A33"), mat("#6E4A33"), new THREE.MeshStandardMaterial({ map: TEX.planks, roughness: 0.85 }), mat("#6E4A33"), mat("#6E4A33"), mat("#6E4A33")];
  TEX.planks.wrapS = TEX.planks.wrapT = THREE.RepeatWrapping;
  TEX.planks.repeat.set(1.5, 1.5);
  const floor = new THREE.Mesh(new THREE.BoxGeometry(S, 0.5, S), floorMats);
  floor.position.y = -0.25;
  floor.receiveShadow = true;
  st.add(floor);
  room.floor = floor;
  // walls (pivot groups so they can fall away)
  const wpMat = new THREE.MeshStandardMaterial({ map: TEX.wallpaper, roughness: 0.95 });
  const wallSide = mat("#E9D6B8");
  const wallTop = mat(C.roofEdge);
  const wallL = grp(st, -S / 2, 0, 0);
  const wl = new THREE.Mesh(new THREE.BoxGeometry(0.3, 5, S + 0.3), [wpMat, wallSide, wallTop, wallSide, wallSide, wallSide]);
  wl.position.set(-0.15, 2.5, -0.15);
  wl.receiveShadow = true;
  wl.castShadow = true;
  wallL.add(wl);
  const wallR = grp(st, 0, 0, -S / 2);
  const wr = new THREE.Mesh(new THREE.BoxGeometry(S, 5, 0.3), [wallSide, wallSide, wallTop, wallSide, wpMat, wallSide]);
  wr.position.set(0, 2.5, -0.15);
  wr.receiveShadow = true;
  wr.castShadow = true;
  wallR.add(wr);
  room.wallL = wallL;
  room.wallR = wallR;
  // skirting
  box(wallL, 0.06, 0.35, S, "#FFFFFF", 0.03, 0, 0, false);
  box(wallR, S, 0.35, 0.06, "#FFFFFF", 0, 0, 0.03, false);
  // window on the left wall
  const win = grp(wallL, 0.05, 1.6, -1.2);
  box(win, 0.1, 2.3, 1.9, C.frame, 0, 0, 0, false);
  room.paneMat = new THREE.MeshBasicMaterial({ color: "#1E3360" });
  mesh(win, new THREE.BoxGeometry(0.12, 2.0, 1.6), room.paneMat, 0.0, 1.15, 0, false);
  room.moonInPane = sph(win, 0.22, "!#FFF3D6", 0.07, 1.65, 0.35, 12, false);
  room.moonInPane.scale.set(0.2, 1, 1);
  box(win, 0.16, 2.0, 0.07, C.frame, 0, 0.15, 0, false);
  box(win, 0.16, 0.07, 1.6, C.frame, 0, 1.15, 0, false);
  box(win, 0.4, 0.1, 2.1, C.frame, 0.1, -0.05, 0, false);
  // door on the left wall
  const dr = grp(wallL, 0.04, 0, 2.6);
  box(dr, 0.1, 2.6, 1.3, C.frame, 0, 0, 0, false);
  const hinge = grp(dr, 0, 0, -0.55);
  room.doorPivot = hinge;
  box(hinge, 0.12, 2.45, 1.1, C.door, 0, 0, 0.55, false);
  sph(hinge, 0.06, C.gold, 0.1, 1.2, 0.95, 6, false);
  // fireplace on the right wall
  const fp = grp(st, 0.6, 0, -S / 2 + 0.4);
  box(fp, 3.0, 0.15, 1.3, C.stone, 0, 0, 0.25);
  box(fp, 2.6, 2.25, 0.8, "#B5533C", 0, 0, 0);
  box(fp, 1.45, 1.2, 0.06, C.soot, 0, 0.18, 0.41, false);
  box(fp, 1.65, 0.12, 0.1, "#7E3A2E", 0, 1.36, 0.42, false);
  box(fp, 3.1, 0.18, 1.0, C.wood, 0, 2.25, 0.1);
  for (const [i, c] of [
    [-0.9, C.red],
    [0, C.green2],
    [0.9, C.red],
  ]) {
    const s = grp(fp, i, 1.55, 0.62);
    box(s, 0.32, 0.6, 0.12, c, 0, 0, 0, false);
    box(s, 0.28, 0.2, 0.12, c, 0.12, 0, 0, false);
    box(s, 0.36, 0.16, 0.14, C.white, 0, 0.55, 0, false);
  }
  room.fireMouth = ROOM.clone().add(V(0.6, 0.78, -S / 2 + 0.4 + 0.44));
  // picture frame
  const pf = grp(wallR, 3.1, 2.4, 0.04);
  box(pf, 1.3, 1.0, 0.06, C.gold, 0, 0, 0, false);
  box(pf, 1.1, 0.8, 0.08, "#3E6E9A", 0, 0.1, 0, false);
  // the tree, in the far corner
  const tree = grp(st, -2.75, 0, -2.75);
  room.tree = tree;
  cyl(tree, 1.1, 1.1, 0.06, C.red, 0, 0, 0, 40);
  cyl(tree, 0.14, 0.18, 0.5, C.trunk, 0, 0, 0, 6);
  const tiers = [
    [1.2, 1.3, 0.4],
    [0.98, 1.15, 1.15],
    [0.72, 1.0, 1.85],
    [0.45, 0.8, 2.5],
  ];
  const R = rng(42);
  for (const [r, h, y0] of tiers) {
    cyl(tree, 0, r, h, C.pine2, 0, y0, 0, 28);
    for (let k = 0; k < 7; k++) {
      const a = R() * Math.PI * 2;
      const yy = y0 + 0.1 + R() * 0.25;
      const rr = r * (1 - (yy - y0) / h) + 0.02;
      sph(tree, 0.075, [C.red, C.gold, "#3F7CC4", C.white][k % 4], Math.cos(a) * rr, yy, Math.sin(a) * rr, 8, false);
    }
  }
  const star = mesh(tree, G("oct", 0.22, 0), "!#FFD45A", 0, 3.4, 0, false);
  star.scale.set(1, 1.3, 0.5);
  room.star = star;
  // rug & armchair & lamp
  const rug = cyl(st, 2.2, 2.2, 0.03, "#B81C24", 0.4, 0, 0.6, 24);
  rug.scale.set(1, 1, 0.7);
  cyl(st, 1.8, 1.8, 0.035, "#D9B66A", 0.4, 0, 0.6, 24).scale.set(1, 1, 0.7);
  const chair = grp(st, 3.0, 0, -1.8);
  chair.rotation.y = -0.6;
  box(chair, 1.3, 0.55, 1.2, C.green, 0, 0.1, 0);
  box(chair, 1.3, 1.1, 0.3, C.green, 0, 0.1, -0.5);
  box(chair, 0.25, 0.75, 1.2, C.green, -0.6, 0.1, 0);
  box(chair, 0.25, 0.75, 1.2, C.green, 0.6, 0.1, 0);
  for (const [x, z] of [
    [-0.5, -0.45],
    [0.5, -0.45],
    [-0.5, 0.45],
    [0.5, 0.45],
  ])
    box(chair, 0.1, 0.12, 0.1, C.woodDark, x, 0, z);
  const fl = grp(st, 3.6, 0, -3.6);
  cyl(fl, 0.25, 0.3, 0.06, C.ink, 0, 0, 0, 10);
  cyl(fl, 0.03, 0.03, 2.2, C.ink, 0, 0, 0, 6);
  room.shadeMat = new THREE.MeshBasicMaterial({ color: "#FFD69A" });
  mesh(fl, new THREE.CylinderGeometry(0.25, 0.4, 0.45, 12), room.shadeMat, 0, 2.3, 0, false);
  // soot puffs
  room.puffs = [];
  for (let i = 0; i < 6; i++) {
    const m = uniqueMat("#5D5560", { depthWrite: false });
    const s = mesh(scene, G("sph", 0.3, 8, 6), m, 0, 0, 0, false);
    room.puffs.push(s);
  }
  // Léa
  room.lea = lea(g, 0, 0);
  // the gift that arrives
  room.gift = gift(scene, 1.0, 0.62, 0.42, true);
  room.blob = mesh(scene, new THREE.PlaneGeometry(1.6, 1.6), new THREE.MeshBasicMaterial({ map: TEX.blob, transparent: true, depthWrite: false, opacity: 0 }), 0, 0, 0, false);
  room.blob.rotation.x = -Math.PI / 2;
  room.light = new THREE.PointLight("#FFB868", 0, 14, 1.2);
  room.light.position.copy(ROOM).add(V(-2.6, 2.2, -2.4));
  scene.add(room.light);
}

function buildSmoke() {
  for (const src of smokeSources) {
    for (let k = 0; k < 4; k++) {
      const m = uniqueMat("#E3E9F2", { depthWrite: false });
      const s = mesh(scene, G("sph", 0.5, 8, 6), m, 0, 0, 0, false);
      smoke.push({ s, src, k, ph: (src.x * 0.37 + src.z * 0.11) % 1, near: src.distanceTo(leaHouse.chimneyTop) < 13 });
    }
  }
}

// ---------------------------------------------------------------- per-frame state
const tmp = V();
const tmp2 = V();
const dummy = new THREE.Object3D();
const RIGHT = (az) => V(Math.cos(az), 0, -Math.sin(az));

// Camera keys for the scripted part (target xyz, half-height h, azimuth deg).
const HQv = (x, y, z) => [HQ.x + x, HQ.y + y, HQ.z + z];
const PAGE_AT = HQv(-6.7, 2.55, 2.75);
const PAGE_CAM = HQv(-6.7, 2.85, 2.75);
const CAM = [
  [0.0, [2.15, 1.25, 2.45], 3.75, 45],
  [1.8, [2.15, 1.25, 2.45], 3.55, 45, "io2"],
  [2.7, [2.6, 1.9, 2.6], 3.6, 45, "io2"],
  [4.6, [-1.5, 8.5, -3.5], 15, 43, "io2"],
  [9.3, [-16, 4, -18], 52, 39, "io2"],
  [10.7, HQv(-4.5, 7, -0.5), 21, 42, "io3"],
  [13.9, HQv(-5, 7.2, -1), 19.5, 44, "io2"],
  [15.2, HQv(-8.6, 1.2, 1.4), 4.9, 45, "io3"],
  [16.15, HQv(-8.2, 1.2, 1.4), 4.7, 45, "io2"],
  [16.6, PAGE_CAM, 2.7, 45, "io3"],
  [18.0, PAGE_CAM, 2.62, 45, "lin"],
  [18.8, HQv(-3, 1.35, 1.0), 3.7, 45, "io2"],
  [21.0, HQv(-3, 1.35, 1.0), 3.6, 45, "lin"],
  [21.9, HQv(3, 1.6, 1.0), 3.95, 45, "io2"],
  [24.1, HQv(3, 1.6, 1.0), 3.85, 45, "lin"],
  [25.1, HQv(15.4, 1.5, 1.4), 5.1, 45, "io2"],
  [28.6, HQv(15.8, 1.5, 1.4), 4.9, 45, "lin"],
];
function scriptedCam(t) {
  if (t <= CAM[0][0]) return { tg: CAM[0][1], h: CAM[0][2], az: CAM[0][3] };
  for (let i = 1; i < CAM.length; i++) {
    if (t <= CAM[i][0]) {
      const k = (E[CAM[i][4]] || E.io2)(seg(t, CAM[i - 1][0], CAM[i][0]));
      return { tg: mix(CAM[i - 1][1], CAM[i][1], k), h: lerp(CAM[i - 1][2], CAM[i][2], k), az: lerp(CAM[i - 1][3], CAM[i][3], k) };
    }
  }
  const l = CAM[CAM.length - 1];
  return { tg: l[1], h: l[2], az: l[3] };
}

const T_LAUNCH = 29.0;
const T_ARRIVE = 34.15;
function flightU(t) {
  return clamp(monoEval(t, flight.keys, flight.slopes), 0, 1);
}

const RC_PUSH = [ROOM.x - 1.0, ROOM.y + 0.75, ROOM.z - 1.45];
function cameraAt(t) {
  let tg;
  let h;
  let az;
  if (t < 28.6) ({ tg, h, az } = scriptedCam(t));
  else if (t < 35.3) {
    const s = scriptedCam(28.6);
    const u = flightU(t - 0.1);
    const p = flight.curve.getPointAt(clamp(u, 0, 1));
    let f = [p.x, p.y + 0.6, p.z];
    let fh = track(t, [
      [28.6, 4.9],
      [29.6, 8.0, "io2"],
      [30.5, 12.5, "io2"],
      [32.9, 12.5, "lin"],
      [33.9, 7.0, "io2"],
      [34.45, 4.6, "io2"],
    ]);
    const faz = track(t, [
      [28.6, 45],
      [30.3, -45, "io2"],
      [34.4, -45, "lin"],
    ]);
    const w = E.io2(seg(t, 28.6, 29.5));
    tg = mix(s.tg, f, w);
    h = lerp(s.h, fh, w);
    az = lerp(s.az, faz, w);
    // dive into the chimney
    const ct = leaHouse.chimneyTop;
    const k = seg(t, 34.4, 35.3);
    if (k > 0) {
      const e = E.in3(k);
      const ke = E.io2(seg(t, 34.4, 34.9));
      tg = mix(tg, [ct.x, ct.y, ct.z], ke);
      h = lerp(h, 0.13, e);
    }
  } else if (t < 39.8) {
    const mouth = room.fireMouth;
    const rc = [ROOM.x - 0.9, ROOM.y + 1.25, ROOM.z - 0.9];
    const k = E.outExpo(seg(t, 35.3, 36.5));
    tg = mix([mouth.x, mouth.y, mouth.z], rc, k);
    h = lerp(0.24, 4.9, k);
    h = lerp(h, 4.45, E.io2(seg(t, 36.5, 38.0)));
    // push in on Léa and her gift as she jumps
    const pk = E.io2(seg(t, 38.0, 38.9));
    tg = mix(tg, RC_PUSH, pk);
    h = lerp(h, 3.0, pk);
    az = 45 - 3 * E.io2(seg(t, 36.5, 39.8));
  } else {
    const gp = ROOM.clone().add(V(-1.55, 0, -1.25));
    const k = E.io3(seg(t, 39.8, 41.0));
    const hEnd = 1.38;
    const r = RIGHT((45 * Math.PI) / 180);
    const off = (0.333 * hEnd * ASPECT) * 1.0;
    const endTg = [gp.x + r.x * off, gp.y + 0.36, gp.z + r.z * off];
    tg = mix(RC_PUSH, endTg, k);
    h = lerp(3.0, hEnd, k);
    az = lerp(42, 45, k);
  }
  const azr = (az * Math.PI) / 180;
  const el = Math.atan(1 / Math.SQRT2);
  const dist = 300;
  camera.position.set(tg[0] + Math.sin(azr) * Math.cos(el) * dist, tg[1] + Math.sin(el) * dist, tg[2] + Math.cos(azr) * Math.cos(el) * dist);
  camera.up.set(0, 1, 0);
  camera.lookAt(tg[0], tg[1], tg[2]);
  camera.left = -h * ASPECT;
  camera.right = h * ASPECT;
  camera.top = h;
  camera.bottom = -h;
  camera.near = 1;
  camera.far = 900;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  // the shadow map follows the view
  const ext = Math.max(8, h * 2.2);
  key.target.position.set(tg[0], tg[1], tg[2]);
  const da = azr - Math.PI / 4;
  key.position.set(tg[0] - 30 * Math.cos(da) + 45 * Math.sin(da), tg[1] + 70, tg[2] + 30 * Math.sin(da) + 45 * Math.cos(da));
  rim.target.position.set(tg[0], tg[1], tg[2]);
  rim.position.set(tg[0] - Math.sin(azr) * 40, tg[1] + 12, tg[2] - Math.cos(azr) * 40);
  const sc = key.shadow.camera;
  sc.left = -ext;
  sc.right = ext;
  sc.top = ext;
  sc.bottom = -ext;
  sc.updateProjectionMatrix();
  return { tg, h, az };
}

function lightsAt(t) {
  const night = { key: new THREE.Color("#DCE6FF"), ki: 2.5, sky: new THREE.Color("#9DB4E0"), gnd: new THREE.Color("#2A3550"), hi: 1.5 };
  const dawn = { key: new THREE.Color("#FFD9A8"), ki: 2.9, sky: new THREE.Color("#FFE6CC"), gnd: new THREE.Color("#8A6A5A"), hi: 1.7 };
  const roomNight = { key: new THREE.Color("#A9BDF0"), ki: 1.5, sky: new THREE.Color("#7F95C8"), gnd: new THREE.Color("#3A2E3A"), hi: 1.25 };
  const endL = { key: new THREE.Color("#FFF1E0"), ki: 2.6, sky: new THREE.Color("#FFE8DA"), gnd: new THREE.Color("#7A2020"), hi: 1.45 };
  let a = night;
  let b = night;
  let k = 0;
  if (t >= 35.3 && t < 40.0) {
    a = roomNight;
    b = dawn;
    k = E.io2(seg(t, 36.3, 37.4));
  } else if (t >= 40.0) {
    a = dawn;
    b = endL;
    k = E.io2(seg(t, 40.0, 40.7));
  }
  key.color.copy(a.key).lerp(b.key, k);
  key.intensity = lerp(a.ki, b.ki, k);
  hemi.color.copy(a.sky).lerp(b.sky, k);
  hemi.groundColor.copy(a.gnd).lerp(b.gnd, k);
  hemi.intensity = lerp(a.hi, b.hi, k);
  // warm interior light in the factory
  warm.intensity = track(t, [
    [13.8, 0],
    [15.0, 14, "io2"],
    [28.4, 14, "lin"],
    [29.5, 0, "io2"],
  ]);
  warm.position.copy(HQ).add(V(1, 6.5, 1.5));
  room.light.intensity = t > 35 && t < 40.2 ? lerp(9, 2, E.io2(seg(t, 36.3, 37.4))) : 0;
  room.paneMat.color.set("#1E3360").lerp(new THREE.Color("#FFD39A"), E.io2(seg(t, 36.3, 37.4)));
  room.moonInPane.visible = t < 36.9;
  room.shadeMat.color.set("#FFD69A");
  rim.intensity = t < 35.3 ? 0.9 : 0.35;
  rim.color.set(t < 35.3 ? "#9DB8FF" : "#FFE2C4");
}

function updateHook(t) {
  // mailbox flag snaps up at 1.3
  const fk = spring(t - 1.3, 0.45, 22);
  mailbox.userData.flag.rotation.z = lerp(-Math.PI / 2, 0, fk);
  // hero letter: rises out of the mailbox, then launches into its stream
  const mbTop = V(MAILBOX.x, 1.5, MAILBOX.z);
  const hl = heroLetter;
  hl.visible = t >= 1.85 && t < 12.6;
  if (!hl.visible) return;
  if (t < 2.7) {
    const k = E.outExpo(seg(t, 1.9, 2.5));
    const dip = Math.sin(Math.PI * seg(t, 2.45, 2.7)) * 0.12;
    hl.position.set(mbTop.x, mbTop.y - 0.25 + k * 0.95 - dip, mbTop.z);
    hl.rotation.set(-0.35 * k, k * 0.6, 0.15 * Math.sin(t * 5));
    hl.scale.setScalar(0.8 * Math.min(1, seg(t, 1.85, 2.0) * 1.2));
    return;
  }
  const p0 = V(mbTop.x, mbTop.y + 0.7, mbTop.z);
  const p2 = FUNNEL.clone().add(V(0, 1.0, 0));
  const p1 = V(-20, 40, -30);
  const u = E.in2(seg(t, 2.7, 12.4)) * 0.5 + seg(t, 2.7, 12.4) * 0.5;
  bez(p0, p1, p2, u, hl.position);
  bez(p0, p1, p2, Math.min(1, u + 0.01), tmp);
  hl.lookAt(tmp);
  hl.rotateZ(Math.sin(t * 6) * 0.35);
  hl.scale.setScalar(0.8 * clamp(currentH / 5, 1, 4.5));
}

let currentH = 5;
function updateLetters(t) {
  const sc = clamp(currentH / 12, 1, 3.4);
  for (let i = 0; i < letterData.length; i++) {
    const d = letterData[i];
    const k = (t - d.t0) / d.D;
    if (k < 0 || k >= 1 || t > 14.2) {
      dummy.scale.setScalar(0);
      dummy.position.set(0, -999, 0);
    } else {
      const u = E.sine(k) * 0.7 + k * 0.3;
      bez(d.p0, d.p1, d.p2, u, dummy.position);
      bez(d.p0, d.p1, d.p2, Math.min(1, u + 0.01), tmp);
      dummy.lookAt(tmp);
      dummy.rotateZ(Math.sin(t * d.sp + d.ph) * 0.5);
      const pop = Math.min(1, (t - d.t0) / 0.25);
      const land = 1 - E.in2(seg(k, 0.94, 1));
      dummy.scale.setScalar(sc * pop * land);
    }
    dummy.updateMatrix();
    letters.setMatrixAt(i, dummy.matrix);
  }
  letters.instanceMatrix.needsUpdate = true;
}

function updateHQ(t) {
  // roof flies off, front walls sink
  const rk = seg(t, 13.95, 14.75);
  hq.roof.visible = rk < 1;
  hq.roof.position.y = 7 + E.in2(rk) * 42 + E.outBack(seg(t, 13.95, 14.15)) * 0.6;
  hq.roof.position.x = E.in2(rk) * -16;
  hq.roof.rotation.z = E.in2(rk) * 0.45;
  const fk = E.in2(seg(t, 14.0, 14.55));
  hq.front.position.y = -7.5 * fk;
  hq.front.visible = fk < 1;
}

// Belt displacement follows what rides on it.
function beltShift(t) {
  return track(t, [
    [15.3, 0],
    [16.0, 3.0, "io2"],
    [17.9, 3.0, "lin"],
    [18.5, 4.5, "io2"],
    [21.0, 4.5, "lin"],
    [21.9, 10.5, "io2"],
    [24.2, 10.5, "lin"],
    [25.0, 20.3, "io2"],
  ]);
}

function updateFactory(t) {
  const L = hq.line;
  const show = t > 13.9 && t < 29.6;
  L.visible = show || t < 14.2;
  const shift = beltShift(t);
  fx.beltTex.offset.x = (-shift / 25.2) * 22;
  TEX.belt2.offset.x = -seg(t, 25.0, 25.6) * 2;
  // other letters stream through the sorting station
  for (let i = 0; i < fx.others.length; i++) {
    const e = fx.others[i];
    const base = 14.2 + i * 0.55;
    const k = (t - base) / 2.6;
    e.visible = show && k > 0 && k < 1 && t < 18.6;
    if (!e.visible) continue;
    const drop = seg(k, 0, 0.12);
    const x = -10.5 + Math.max(0, k - 0.12) * 9.5;
    e.position.set(x, lerp(1.6, 0.92, E.in2(drop)), 1.0 + ((i % 3) - 1) * 0.25);
    e.rotation.set(0, (i % 2 ? 0.2 : -0.15), 0);
    // sorted off the belt past the scanner
    if (x > -6.6) {
      e.position.z += (x + 6.6) * 1.4 * (i % 2 ? 1 : -1);
      e.position.y -= Math.max(0, x + 6.6) * 0.6;
    }
  }
  // Léa's letter
  const lt = fx.letter;
  lt.visible = t > 15.2 && t < 17.95;
  if (lt.visible) {
    const drop = E.in2(seg(t, 15.2, 15.45));
    const x = -10.5 + track(t, [
      [15.45, 0],
      [16.0, 3.0, "io2"],
    ]);
    lt.position.set(x, lerp(1.7, 0.93, drop), 1.0);
    lt.rotation.set(0, 0.1, 0);
    lt.scale.setScalar(1.15);
    // envelope empties into a bin once read
    const k = seg(t, 17.6, 17.95);
    lt.scale.setScalar(1.15 * (1 - E.in3(k)));
  }
  // scanner beam
  const bk = seg(t, 15.95, 16.45);
  fx.beamMat.opacity = Math.sin(Math.PI * bk) * 0.55;
  fx.beam.visible = false;
  fx.beamWide.visible = bk > 0 && bk < 1;
  // the page: rises out, faces the camera, then flies to the board
  const pg = fx.page;
  pg.visible = t > 16.3 && t < 29.6;
  if (pg.visible) {
    const start = HQ.clone().add(V(-7.5, 1.0, 1.0));
    const read = V(...PAGE_AT);
    const k1 = E.outBack(seg(t, 16.3, 16.75));
    const k2 = E.io3(seg(t, 18.0, 18.75));
    pg.position.copy(start).lerp(read, k1);
    const camQ = camera.quaternion.clone();
    const boardQ = new THREE.Quaternion();
    pg.quaternion.copy(camQ);
    if (k2 > 0) {
      pg.position.copy(read).lerp(fx.boardPos, k2);
      pg.quaternion.copy(camQ).slerp(boardQ, k2);
    }
    const s = lerp(0.15, 1, E.out3(seg(t, 16.3, 16.6)));
    pg.scale.setScalar(s * lerp(1, 0.5, k2));
  }
  // the bike assembles at the atelier
  const bk2 = fx.bike;
  bk2.g.visible = t > 18.7 && t < 22.45;
  if (bk2.g.visible) {
    const bx = -3 + track(t, [
      [21.0, 0],
      [21.9, 6, "io2"],
    ]);
    bk2.g.position.set(bx, 0.9, 1.0);
    const fr = spring(t - 18.85, 0.5, 15);
    bk2.frame.position.y = (1 - fr) * 2.6;
    bk2.frame.visible = t > 18.85;
    const w1 = spring(t - 19.25, 0.5, 16);
    const w2 = spring(t - 19.55, 0.5, 16);
    bk2.wheels[0].position.x = -0.62 - (1 - w1) * 2.2;
    bk2.wheels[1].position.x = 0.62 + (1 - w2) * 2.2;
    bk2.wheels[0].visible = t > 19.25;
    bk2.wheels[1].visible = t > 19.55;
    bk2.wheels[0].rotation.z = (1 - w1) * 6;
    bk2.wheels[1].rotation.z = -(1 - w2) * 6;
    const settle = spring(t - 19.9, 0.35, 20);
    bk2.g.scale.set(1 + (1 - settle) * 0.08 * (t > 19.9 ? 1 : 0), 1 - (1 - settle) * 0.08 * (t > 19.9 ? 1 : 0), 1);
  }
  // box, wrap, ribbon, bow
  const gf = fx.gift;
  gf.g.visible = t > 21.95 && t < 25.95;
  if (gf.g.visible) {
    const lower = E.out4(seg(t, 22.0, 22.4));
    const gx = 3 + track(t, [
      [24.2, 0],
      [25.0, 9.8, "io2"],
    ]);
    let gy = lerp(2.95, 0.9, lower);
    let gxx = gx;
    // the incline, then the sack
    const ki = seg(t, 25.0, 25.6);
    if (ki > 0) {
      const a = 0.5;
      gxx = 12.8 + 0.6 + Math.cos(a) * 3.0 * ki;
      gy = 0.9 + Math.sin(a) * 3.0 * ki + 0.08;
    }
    gf.g.position.set(gxx, gy, 1.0);
    gf.g.rotation.z = ki > 0 && ki < 1 ? 0.5 : 0;
    const kd = seg(t, 25.6, 25.9);
    if (kd > 0) {
      const sack = teamR.sackG.getWorldPosition(tmp2).sub(HQ);
      gf.g.position.set(lerp(gxx, sack.x, E.in2(kd)), lerp(gy, sack.y + 1.1, kd) + Math.sin(Math.PI * kd) * 0.8, lerp(1.0, sack.z, kd));
      gf.g.rotation.z = lerp(0.5, 1.4, kd);
    }
    gf.g.scale.setScalar(1 - E.in3(kd) * 0.9);
    // cable of the gantry
    gf.wrap.scale.y = Math.max(0.0001, E.io2(seg(t, 22.5, 23.0)));
    gf.card.visible = t < 23.0;
    gf.bandX.scale.x = Math.max(0.0001, E.out4(seg(t, 23.0, 23.3)));
    gf.bandZ.scale.z = Math.max(0.0001, E.out4(seg(t, 23.15, 23.45)));
    gf.bow.scale.setScalar(Math.max(0.0001, spring(t - 23.45, 0.4, 18)));
  }
  {
    const lower = E.out4(seg(t, 22.0, 22.4));
    const topL = lerp(2.95, 0.9, lower) + 1.45 - 0.22;
    const len = Math.max(0.05, 4.6 - topL);
    fx.cable.scale.y = len;
    fx.cable.position.y = topL + len / 2;
    fx.cable.visible = t > 13.9 && t < 22.5;
  }
  // elves act
  const el = fx.elves;
  // sorter checks the scan
  el[0].armR.rotation.z = 0.25 + (t > 16 && t < 17.2 ? -1.6 * E.out3(seg(t, 16.0, 16.3)) : 0);
  el[0].head.rotation.y = t > 16 && t < 18 ? 0.5 : 0;
  // hammering at the atelier
  for (const [i, ph] of [
    [1, 0],
    [2, 1.3],
  ]) {
    const on = t > 19.0 && t < 20.8 ? 1 : 0;
    el[i].armR.rotation.x = -1.1 - on * 0.9 * Math.abs(Math.sin((t - 19.0) * 9 + ph));
    el[i].armL.rotation.x = -0.5;
    el[i].g.position.y = on * Math.abs(Math.sin((t - 19.0) * 9 + ph)) * 0.04;
  }
  // wrapper
  el[3].armR.rotation.x = t > 22.4 && t < 23.6 ? -1.4 + Math.sin((t - 22.4) * 10) * 0.4 : -0.3;
  el[3].armL.rotation.x = t > 22.4 && t < 23.6 ? -1.4 - Math.sin((t - 22.4) * 10) * 0.4 : -0.3;
  // dock elf waves Santa off
  const wave = t > 26.2 && t < 29.6 ? 1 : 0;
  el[4].armR.rotation.z = -0.25 - wave * (2.4 + Math.sin((t - 26.2) * 8) * 0.35);
  el[4].head.rotation.y = wave * 0.6;
}

function teamPose(t) {
  const tr = teamR;
  if (t < T_LAUNCH) {
    tr.team.position.copy(HQ).add(V(16.5, 0.22, 1.0));
    tr.team.rotation.set(0, 0, 0);
  } else {
    const u = flightU(t);
    const p = flight.curve.getPointAt(clamp(u, 0, 1));
    const tn = flight.curve.getTangentAt(clamp(u, 0.001, 0.999));
    tr.team.position.copy(p);
    const yaw = Math.atan2(-tn.z, tn.x);
    const hl = Math.hypot(tn.x, tn.z);
    let pitch = Math.atan2(tn.y, hl) * 0.8;
    // hover over the roof at the end
    if (t > T_ARRIVE) pitch = 0;
    tr.team.rotation.set(0, yaw, pitch);
    tr.team.position.y += t > T_ARRIVE ? Math.sin((t - T_ARRIVE) * 6) * 0.06 : 0;
  }
  tr.team.visible = t < 35.3;
  // sack bulges when the gift lands
  const sb = spring(t - 25.9, 0.35, 20);
  const bulge = t > 25.9 ? (1 - sb) * 0.25 : 0;
  tr.sackG.scale.set(1 + bulge, 1 - bulge * 0.6, 1 + bulge);
  // reindeer gallop
  const flying = t > T_LAUNCH - 0.4;
  tr.deer.forEach((d, i) => {
    const sp = flying ? 11 : 3;
    const amp = flying ? 0.75 : 0.12;
    const ph = i * 0.9;
    d.legs.forEach((l, j) => {
      l.rotation.z = Math.sin(t * sp + ph + (j < 2 ? 0 : Math.PI)) * amp;
    });
    d.body.position.y = flying ? Math.abs(Math.sin(t * sp * 0.5 + ph)) * 0.12 : Math.sin(t * 2 + ph) * 0.015;
    d.head.rotation.z = flying ? 0.15 : Math.sin(t * 1.6 + ph) * 0.12;
  });
  // Santa: looks back at the sack when the gift lands, waves at launch
  tr.santa.head.rotation.y = -0.55 + (t > 25.7 && t < 26.8 ? 1.5 * E.io2(seg(t, 25.7, 25.95)) : 0);
  const wv = t > 27.2 && t < 28.6 ? 1 : 0;
  tr.santa.arms[1].rotation.z = wv * (1.7 + Math.sin((t - 27.2) * 9) * 0.3);
}

function updateFlight(t) {
  // route dots appear as the sleigh passes
  const u = t >= T_LAUNCH ? flightU(t) : -1;
  const vis = t > T_LAUNCH && t < 35.3;
  for (let i = 0; i < flight.dotU.length; i++) {
    const du = flight.dotU[i];
    const passed = vis && u > du + 0.004;
    const tPass = T_LAUNCH + (du / 1) * (T_ARRIVE - T_LAUNCH);
    if (!passed) {
      dummy.position.set(0, -999, 0);
      dummy.scale.setScalar(0);
    } else {
      const p = flight.curve.getPointAt(du);
      dummy.position.set(p.x, p.y - 0.25, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(clamp(currentH / 12, 1, 1.6) * Math.min(1, (u - du) * 60));
    }
    dummy.updateMatrix();
    flight.dots.setMatrixAt(i, dummy.matrix);
  }
  flight.dots.instanceMatrix.needsUpdate = true;
  // presents dropped into the chimneys on the way
  flight.dropTimes.forEach((td, i) => {
    const d = flight.drops[i];
    const k = seg(t, td - 0.05, td + 0.33);
    d.visible = k > 0 && k < 1;
    if (!d.visible) return;
    const p = flight.curve.getPointAt(flightU(td - 0.05));
    const c = flight.targets[i];
    d.position.set(lerp(p.x - 0.4, c.x, E.out2(k)), lerp(p.y + 1.3, c.y + 0.05, E.in2(k)) + Math.sin(Math.PI * k) * 0.5, lerp(p.z, c.z, E.out2(k)));
    d.rotation.set(0, k * 3, 0);
    d.scale.setScalar(lerp(1, 0.55, E.in2(k)));
  });
  // Léa's present into the chimney
  const fg = flight.gift;
  const k = seg(t, 34.25, 34.75);
  fg.g.visible = k > 0 && k < 1;
  if (fg.g.visible) {
    const ct = leaHouse.chimneyTop;
    const from = teamR.sackG.getWorldPosition(tmp2).add(V(0, 1.0, 0));
    fg.g.position.set(lerp(from.x, ct.x, E.out2(k)), lerp(from.y, ct.y - 0.6, E.in2(k)) + Math.sin(Math.PI * k) * 0.7, lerp(from.z, ct.z, E.out2(k)));
    fg.g.rotation.set(0, k * 2.5, k * 0.8);
    fg.g.scale.setScalar(lerp(0.85, 0.45, k));
  }
}

function updateRoom(t) {
  const on = t >= 35.3;
  room.g.visible = on;
  room.static.visible = on;
  room.gift.g.visible = on;
  room.blob.visible = on;
  room.puffs.forEach((p) => (p.visible = false));
  if (!on) return;
  // the gift: out of the fireplace, bounce, under the tree
  const g = room.gift.g;
  const mouth = room.fireMouth;
  const rest = ROOM.clone().add(V(-1.55, 0, -1.25));
  const k = seg(t, 35.35, 36.3);
  const bounce1 = seg(t, 35.35, 35.75);
  const bounce2 = seg(t, 35.75, 36.05);
  const bounce3 = seg(t, 36.05, 36.25);
  const hy = bounce1 < 1 ? Math.sin(Math.PI * bounce1) * 0.9 : bounce2 < 1 ? Math.sin(Math.PI * bounce2) * 0.32 : Math.sin(Math.PI * bounce3) * 0.1;
  const px = lerp(mouth.x, rest.x, E.out2(k));
  const pz = lerp(mouth.z - 0.15, rest.z, E.out2(k));
  g.position.set(px, Math.max(0, hy) + (t < 35.35 ? 0.3 : 0), pz);
  g.rotation.set(0, lerp(0.6, -0.12, E.out3(k)), 0);
  g.scale.setScalar(1);
  // soot puff at the mouth
  room.puffs.forEach((p, i) => {
    const pk = seg(t, 35.3 + i * 0.03, 36.1 + i * 0.05);
    p.visible = pk > 0 && pk < 1;
    if (!p.visible) return;
    const a = i * 1.1;
    p.position.set(mouth.x + Math.cos(a) * pk * 0.9, mouth.y - 0.3 + pk * 0.6 + (i % 2) * 0.2, mouth.z + 0.3 + Math.abs(Math.sin(a)) * pk * 0.8);
    p.scale.setScalar(0.4 + E.out3(pk) * 1.1);
    p.material.opacity = (1 - pk) * 0.7;
  });
  // Léa comes in and jumps for joy
  const L = room.lea;
  const enter = seg(t, 37.35, 38.35);
  L.g.visible = t > 37.3;
  const doorP = ROOM.clone().add(V(-3.9, 0, 2.6));
  const spot = ROOM.clone().add(V(-0.35, 0, -1.6));
  L.g.position.copy(doorP).lerp(spot, E.io2(enter));
  L.g.position.sub(ROOM);
  const look = Math.atan2(rest.x - (L.g.position.x + ROOM.x), rest.z - (L.g.position.z + ROOM.z));
  L.g.rotation.y = enter < 1 ? Math.atan2(spot.x - doorP.x, spot.z - doorP.z) : lerp(look, Math.PI / 4 - 0.3, E.io2(seg(t, 38.2, 38.5)));
  const walk = enter > 0 && enter < 1 ? Math.abs(Math.sin(t * 14)) * 0.08 : 0;
  let jumpY = 0;
  let squash = 0;
  for (const j0 of [38.45, 39.05]) {
    const jk = seg(t, j0, j0 + 0.5);
    if (jk > 0 && jk < 1) jumpY = Math.sin(Math.PI * jk) * 0.55;
    const pre = seg(t, j0 - 0.12, j0);
    if (pre > 0 && pre < 1) squash = Math.sin(Math.PI * pre) * 0.18;
    const post = seg(t, j0 + 0.5, j0 + 0.65);
    if (post > 0 && post < 1) squash = Math.sin(Math.PI * post) * 0.12;
  }
  L.body.position.y = walk + jumpY;
  L.body.scale.set(1 + squash * 0.6, 1 - squash, 1 + squash * 0.6);
  const armsUp = E.outBack(seg(t, 38.35, 38.6));
  L.arms[0].rotation.z = lerp(-0.3, -2.6, armsUp);
  L.arms[1].rotation.z = lerp(0.3, 2.6, armsUp);
  L.head.rotation.x = -0.25 * armsUp;
  // door opens for her
  room.doorPivot.rotation.y = -1.2 * E.out3(seg(t, 37.1, 37.45)) * (1 - E.io2(seg(t, 38.5, 39.0)));
  // end: the room folds away, the gift becomes the mark
  const fk = seg(t, 39.95, 40.65);
  const fe = E.in3(fk);
  room.wallL.rotation.z = fe * 1.6;
  room.wallR.rotation.x = -fe * 1.6;
  room.static.position.y = -fe * 1.5;
  room.static.scale.setScalar(1 - fe * 0.98);
  room.static.visible = fk < 1;
  L.g.visible = L.g.visible && fk < 0.6;
  if (t > 39.9) {
    const turn = E.outBack(seg(t, 40.45, 41.2));
    g.rotation.y = lerp(-0.12, -0.12 + Math.PI / 2, turn);
    g.position.y = 0.0 + Math.sin(Math.PI * seg(t, 40.4, 40.9)) * 0.35;
    const bowPop = spring(t - 41.0, 0.4, 18);
    room.gift.bow.scale.setScalar(t > 41.0 ? 0.6 + 0.4 * bowPop : 1);
  }
  // contact shadow for the mark
  room.blob.position.set(g.position.x, 0.01, g.position.z);
  room.blob.material.opacity = E.io2(seg(t, 40.3, 40.9)) * 0.9;
  room.blob.scale.setScalar(1 - (g.position.y / 0.35) * 0.25);
  room.star.rotation.y = t * 0.8;
}

function updateSmoke(t) {
  for (const s of smoke) {
    const ph = frac(t * 0.28 + s.k / 4 + s.ph);
    // no smoke in the opening close-up: it would cover the letter leaving the mailbox
    s.s.visible = t < 35.3 && !(s.src.x < -60 && t > 13.95) && !(s.near && t < 4.6);
    s.s.position.set(s.src.x + ph * 1.0, s.src.y + 0.2 + ph * 2.4, s.src.z - ph * 0.5);
    s.s.scale.setScalar(0.3 + ph * 0.8);
    s.s.material.opacity = Math.sin(Math.PI * ph) * 0.32;
  }
}

function draw(t) {
  const c = cameraAt(t);
  currentH = c.h;
  lightsAt(t);
  updateHook(t);
  updateLetters(t);
  updateHQ(t);
  teamPose(t);
  updateFactory(t);
  updateFlight(t);
  updateRoom(t);
  updateSmoke(t);
  // the archipelago is not drawn once we are inside the room
  for (const v of villages) v.g.visible = t < 35.3;
  hq.g.visible = t < 35.3;
  // depth haze over the night landscape, off indoors
  const fogOn = t < 14.2 ? 1 : t < 15.0 ? 1 - E.io2(seg(t, 14.2, 15.0)) : t < 28.6 ? 0 : t < 35.3 ? E.io2(seg(t, 28.6, 29.6)) : 0;
  scene.fog.near = fogOn > 0.001 ? 300 + c.h * 0.4 : 1e5;
  scene.fog.far = fogOn > 0.001 ? 300 + (c.h * 4.4) / fogOn : 2e5;
  // fairy-light halos keep a constant size in the world
  const px = 540 / c.h;
  bulbs.visible = bulbHalo.visible = lampHalo.visible = t < 35.3;
  bulbHalo.material.size = Math.min(220, 0.36 * px);
  lampHalo.material.size = Math.min(300, 1.2 * px);
  renderer.render(scene, camera);
  drawSnow(t);
}

// ---------------------------------------------------------------- fairy lights
const BULB_COLORS = ["#FF5A6E", "#FFD15C", "#5FE08F", "#5CC2FF", "#FF8BD8"];
let bulbs;
let bulbHalo;
let lampHalo;
function haloPoints(list, colorOf, opacity) {
  const pos = new Float32Array(list.length * 3);
  const col = new Float32Array(list.length * 3);
  const c = new THREE.Color();
  list.forEach((b, i) => {
    pos.set([b.x, b.y, b.z], i * 3);
    c.set(colorOf(b));
    col.set([c.r, c.g, c.b], i * 3);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const m = new THREE.PointsMaterial({ map: TEX.halo, vertexColors: true, size: 10, sizeAttenuation: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity });
  const pts = new THREE.Points(geo, m);
  pts.frustumCulled = false;
  scene.add(pts);
  return pts;
}
function buildLights() {
  bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.065, 12, 9), new THREE.MeshBasicMaterial({ color: "#FFFFFF" }), bulbList.length);
  const c = new THREE.Color();
  bulbList.forEach((b, i) => {
    dummy.position.set(b.x, b.y, b.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    bulbs.setMatrixAt(i, dummy.matrix);
    bulbs.setColorAt(i, c.set(BULB_COLORS[b.c]));
  });
  bulbs.castShadow = false;
  bulbs.frustumCulled = false;
  scene.add(bulbs);
  bulbHalo = haloPoints(bulbList, (b) => BULB_COLORS[b.c], 0.75);
  lampHalo = haloPoints(lampList, () => "#FFC977", 0.55);
}

// ---------------------------------------------------------------- falling snow (2D layer over the world)
const snowCanvas = document.getElementById("snowfx");
const sctx = snowCanvas ? snowCanvas.getContext("2d") : null;
let FLAKES = null;
let flakeImg = null;
function drawSnow(t) {
  if (!sctx) return;
  if (!FLAKES) {
    const R = rng(4242);
    FLAKES = [];
    for (let i = 0; i < 230; i++) {
      const d = 0.3 + 0.7 * R();
      FLAKES.push({ x: R() * (W + 80), y: R() * (H + 80), d, r: 2 + d * d * 7, v: 35 + d * 95, amp: 8 + R() * 26, f: 0.35 + R() * 0.8, ph: R() * 6.283 });
    }
    flakeImg = document.createElement("canvas");
    flakeImg.width = 64;
    flakeImg.height = 64;
    const g = flakeImg.getContext("2d");
    const rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    rg.addColorStop(0, "rgba(255,255,255,1)");
    rg.addColorStop(0.45, "rgba(255,255,255,0.85)");
    rg.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = rg;
    g.fillRect(0, 0, 64, 64);
  }
  sctx.clearRect(0, 0, W, H);
  const a = t < 14.0 ? 1 : t < 14.6 ? 1 - seg(t, 14.0, 14.6) : t < 28.8 ? 0 : t < 34.9 ? seg(t, 28.8, 29.6) : t < 35.3 ? 1 - seg(t, 34.9, 35.3) : 0;
  if (a <= 0) return;
  const WW = W + 80;
  const HH = H + 80;
  for (const f of FLAKES) {
    const y = ((f.y + t * f.v) % HH) - 40;
    const x = ((((f.x + Math.sin(t * f.f + f.ph) * f.amp + t * 10 * f.d) % WW) + WW) % WW) - 40;
    sctx.globalAlpha = a * (0.35 + 0.55 * f.d);
    sctx.drawImage(flakeImg, x - f.r, y - f.r, f.r * 2, f.r * 2);
  }
  sctx.globalAlpha = 1;
}

function waitForGpu() {
  const gl = renderer.getContext();
  const px = new Uint8Array(4);
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
}

async function setup() {
  await Promise.all([document.fonts.load("700 64px Fredoka"), document.fonts.load("600 64px Caveat")]);
  buildTextures();
  buildVillages();
  buildLetters();
  buildHQ();
  buildTeam();
  buildFlight();
  buildRoom();
  buildSmoke();
  buildLights();
  scene.traverse((o) => {
    if (o.isMesh && o.material && o.material.isMeshBasicMaterial) o.castShadow = false;
  });
  draw(0);
  await renderer.compileAsync(scene, camera);
  draw(0);
  waitForGpu();
}

const ready = setup();
window.__hf = window.__hf || {};
window.__hf.buildReady = window.__hf.buildReady || {};
window.__hf.buildReady.world = ready;
let queue = ready;
let shown = null;
window.addEventListener("hf-seek", (e) => {
  const time = e.detail.time;
  queue = queue
    .catch(() => {})
    .then(() => ready)
    .then(() => {
      if (time === shown) return;
      draw(time);
      waitForGpu();
      shown = time;
    });
  e.detail.waitUntil(queue);
});
// for debugging in the browser
window.__world = { draw, scene, camera };
