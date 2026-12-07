// Protsedurali tank modeli: korpus, zanjir, g'ildiraklar, minora, stvol
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Builder } from './geo.js';
import { camoTexture, labelTexture } from './textures.js';
import { CLASSES, TEAMS } from '/shared/constants.js';

const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0.35, ...o });
let shared = null;
const HUB = [0x8a7448, 0x56685c];

function materials() {
  if (shared) return shared;
  const palettes = [[0x8a7448, 0x5d4a2e, 0x6e3a2a], [0x56685c, 0x35464b, 0x728089]];
  const paint = palettes.map((p, i) => std({ ...camoTexture(p, 200 + i), roughness: 0.6, metalness: 0.38 }));
  shared = {
    paint,
    accent: TEAMS.map((t) => std({ color: t.color, emissive: t.color, emissiveIntensity: 0.35, roughness: 0.5 })),
    dark: std({ color: 0x2c2d2b, roughness: 0.75, metalness: 0.5 }),
    steel: std({ color: 0x6c6a64, roughness: 0.42, metalness: 0.85 }),
    rubber: std({ color: 0x17171a, roughness: 0.95, metalness: 0.05 }),
    track: std({ color: 0x45403a, roughness: 0.6, metalness: 0.75 }),
    glass: std({ color: 0x0e1c26, roughness: 0.08, metalness: 0.9 }),
    lamp: std({ color: 0xfff3cf, emissive: 0xffe7a8, emissiveIntensity: 1.6 }),
    tail: std({ color: 0xff3322, emissive: 0xff2211, emissiveIntensity: 1.4 }),
    wood: std({ color: 0x6b4a2c, roughness: 0.9, metalness: 0 }),
    canvas: std({ color: 0x6d6a4c, roughness: 1, metalness: 0 }),
    wheel: std({ vertexColors: true, roughness: 0.7, metalness: 0.4 }),
    wreck: std({ color: 0x1c1916, roughness: 0.95, metalness: 0.25 }),
  };
  return shared;
}

// yon profil (z, y) bo'yicha x o'qida cho'ziladi
function sideExtrude(points, width, bevel = 0.07) {
  const shape = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(-z, y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2 });
  g.translate(0, 0, -(width - bevel * 2) / 2);
  g.rotateY(Math.PI / 2);
  return g;
}

// yuqoridan ko'rinish (x, z) bo'yicha y o'qida cho'ziladi, tepasi torayadi
function turretShell(points, height, taper, bevel = 0.09) {
  const shape = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, -z)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: height - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, bevel, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = Math.max(0, Math.min(1, p.getY(i) / height));
    p.setX(i, p.getX(i) * (1 - taper * t));
    p.setZ(i, p.getZ(i) * (1 - taper * 0.75 * t));
  }
  g.computeVertexNormals();
  return g;
}

// zanjir yo'li: pastki chiziq, orqa/old g'ildirak yoylari, osilgan ustki chiziq
function trackPath(zr, zf, r, cy) {
  const straight = zf - zr, arc = Math.PI * r, total = straight * 2 + arc * 2;
  return {
    total,
    at(d, out) {
      d = ((d % total) + total) % total;
      if (d < straight) { out.z = zf - d; out.y = cy - r; out.a = 0; return out; }
      d -= straight;
      if (d < arc) {
        const t = d / r;
        out.z = zr - Math.sin(t) * r; out.y = cy - Math.cos(t) * r; out.a = t;
        return out;
      }
      d -= arc;
      if (d < straight) {
        const u = d / straight;
        out.z = zr + d; out.y = cy + r - Math.sin(u * Math.PI * 3) ** 2 * 0.05; out.a = Math.PI;
        return out;
      }
      const t = (d - straight) / r;
      out.z = zf + Math.sin(t) * r; out.y = cy + Math.cos(t) * r; out.a = Math.PI + t;
      return out;
    },
  };
}

const LAYOUT = {
  scout: { wheels: 4, wr: 0.43, trackW: 0.55, skirt: false },
  warrior: { wheels: 5, wr: 0.47, trackW: 0.68, skirt: false },
  titan: { wheels: 7, wr: 0.45, trackW: 0.86, skirt: true },
  destroyer: { wheels: 6, wr: 0.42, trackW: 0.74, skirt: true },
};

export function buildTank(cls, team, number = 1) {
  const M = materials();
  const spec = CLASSES[cls], L = LAYOUT[cls];
  const paint = M.paint[team], accent = M.accent[team];
  const { w, l, hullTop, top } = spec;
  const half = l / 2, tw = L.trackW, trackX = w / 2 - tw / 2;
  const cy = L.wr + 0.12, tr = L.wr + 0.04;
  const root = new THREE.Group();
  const body = new THREE.Group(); // amortizatorda tebranadigan qism
  root.add(body);

  // ---- korpus ----
  const h = new Builder(0.34);
  const innerW = w - tw * 2 - 0.08;
  const deck = hullTop;
  h.add(sideExtrude([
    [-half + 0.35, 0.45], [half - 0.9, 0.45], [half - 0.02, 1.02], [half - 0.15, 1.16],
    [half - 1.7, deck], [-half + 0.25, deck], [-half, deck - 0.45], [-half + 0.05, 0.8],
  ], innerW), paint);
  // zanjir ustidagi qanotlar
  const fenderY = cy + tr + 0.16;
  for (const s of [-1, 1]) {
    h.add(sideExtrude([
      [-half - 0.02, fenderY - 0.14], [-half + 0.25, fenderY], [half - 0.35, fenderY], [half + 0.1, fenderY - 0.28],
      [half + 0.08, fenderY - 0.2], [half - 0.35, fenderY + 0.09], [-half + 0.25, fenderY + 0.09],
    ], tw + 0.12, 0.02), paint, s * trackX, 0, 0);
    h.box(paint, tw + 0.02, Math.max(0.12, deck - fenderY - 0.12), l * 0.6, s * (trackX - 0.05), fenderY + (deck - fenderY - 0.12) / 2 + 0.06, -0.25);
    // asbob qutilari
    h.box(paint, tw * 0.75, 0.28, 0.9, s * trackX, deck - 0.02, -half + 0.95);
    h.box(M.dark, tw * 0.77, 0.04, 0.08, s * trackX, deck + 0.13, -half + 0.75);
    h.box(M.dark, tw * 0.77, 0.04, 0.08, s * trackX, deck + 0.13, -half + 1.15);
    // jamoa chizig'i
    h.box(accent, 0.05, 0.12, l * 0.34, s * (w / 2 + 0.035), fenderY + 0.17, -0.3);
    // faralar
    h.cyl(M.dark, 0.15, 0.17, 0.22, s * trackX, fenderY + 0.2, half - 0.45, Math.PI / 2);
    h.cyl(M.lamp, 0.115, 0.115, 0.04, s * trackX, fenderY + 0.2, half - 0.325, Math.PI / 2);
    h.box(M.tail, 0.22, 0.1, 0.05, s * (innerW / 2 - 0.2), deck - 0.55, -half - 0.02);
    // tirkash ilgaklari
    h.add(new THREE.TorusGeometry(0.13, 0.045, 8, 14), M.steel, s * (innerW / 2 - 0.25), 0.78, half - 0.28, 0, Math.PI / 2, 0);
    // chiqindi quvurlari
    h.cyl(M.dark, 0.17, 0.17, 0.75, s * (innerW / 2 - 0.55), deck - 0.42, -half - 0.16, 0, 0, Math.PI / 2);
    h.cyl(M.steel, 0.1, 0.1, 0.24, s * (innerW / 2 - 0.9), deck - 0.4, -half - 0.24, Math.PI / 2);
    if (L.skirt)
      for (let k = 0; k < 5; k++)
        h.box(paint, 0.09, 0.62, l * 0.17, s * (w / 2 + 0.09), fenderY - 0.34, -half + 0.75 + k * l * 0.178, 0, 0, s * 0.04);
  }
  // motor panjarasi, lyuklar
  for (let k = 0; k < 7; k++) h.box(M.dark, innerW * 0.66, 0.05, 0.09, 0, deck + 0.075, -half + 0.55 + k * 0.17);
  h.box(paint, innerW * 0.78, 0.07, 1.45, 0, deck + 0.04, -half + 1.05);
  h.cyl(paint, 0.34, 0.36, 0.09, -innerW * 0.22, deck + 0.07, half - 2.05, 0, 0, 0, 18);
  h.box(M.glass, 0.34, 0.07, 0.07, -innerW * 0.22, deck + 0.13, half - 1.75);
  // qiya old zirhda zaxira zanjir bo'laklari
  const glacis = Math.atan2(deck - 1.16, 1.55);
  for (let k = -2; k <= 2; k++) h.box(M.track, 0.3, 0.09, 0.42, k * 0.36, (deck + 1.16) / 2 + 0.1, half - 0.93, glacis, 0, 0);
  h.box(paint, innerW + 0.1, 0.07, 0.14, 0, (deck + 1.16) / 2 - 0.12, half - 0.55, glacis);
  // orqada yog'och, bochka va brezent
  h.cyl(M.wood, 0.09, 0.09, w * 0.6, 0, deck - 0.16, -half - 0.08, 0, 0, Math.PI / 2, 10);
  for (const s of [-1, 1]) h.box(M.dark, 0.08, 0.24, 0.22, s * w * 0.2, deck - 0.16, -half - 0.06);
  if (cls !== 'scout') {
    h.cyl(M.canvas, 0.2, 0.2, innerW * 0.75, 0, deck + 0.24, -half + 0.2, 0, 0, Math.PI / 2, 10);
    for (const k of [-0.4, 0.4]) h.cyl(M.dark, 0.215, 0.215, 0.07, k * innerW * 0.6, deck + 0.24, -half + 0.2, 0, 0, Math.PI / 2, 10);
  }
  // tros
  const cable = new THREE.CatmullRomCurve3([
    new THREE.Vector3(innerW / 2 - 0.1, deck + 0.08, half - 1.9), new THREE.Vector3(trackX, fenderY + 0.16, half - 1.1),
    new THREE.Vector3(trackX - 0.12, fenderY + 0.16, 0.2), new THREE.Vector3(trackX + 0.08, fenderY + 0.16, -0.9),
  ]);
  h.add(new THREE.TubeGeometry(cable, 24, 0.035, 6), M.steel);
  h.build(body);

  // ---- g'ildiraklar va zanjir ----
  const zr = -half + tr + 0.05, zf = half - tr - 0.05;
  const path = trackPath(zr, zf, tr, cy);
  // g'ildiraklar: har bir tur uchun bitta instansli mesh (kam chizish chaqiruvi)
  const wheelGeometry = (radius, toothed) => {
    const parts = [];
    const add = (geo, color, x, y, z, rx = 0, rz = 0) => {
      const g = geo.toNonIndexed();
      g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, 0, rz)).setPosition(x, y, z));
      const c = new THREE.Color(color), n = g.attributes.position.count, data = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) data.set([c.r, c.g, c.b], i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(data, 3));
      parts.push(g);
    };
    const disc = (r, width, color, seg) => add(new THREE.CylinderGeometry(r, r, width, seg), color, 0, 0, 0, 0, Math.PI / 2);
    if (toothed) {
      disc(radius * 0.82, tw * 0.55, 0x6c6a64, 18);
      for (let k = 0; k < 11; k++) {
        const an = (k / 11) * Math.PI * 2;
        add(new THREE.BoxGeometry(tw * 0.6, 0.12, 0.09), 0x6c6a64, 0, Math.cos(an) * radius * 0.88, Math.sin(an) * radius * 0.88, an);
      }
    } else {
      disc(radius, tw * 0.62, 0x1b1b1e, 20);
      disc(radius * 0.74, tw * 0.68, HUB[team], 16);
    }
    disc(radius * 0.34, tw * 0.82, 0x2c2d2b, 10);
    for (let k = 0; k < 6; k++) {
      const an = (k / 6) * Math.PI * 2;
      add(new THREE.BoxGeometry(tw * 0.74, 0.085, 0.085), 0x2c2d2b, 0, Math.cos(an) * radius * 0.55, Math.sin(an) * radius * 0.55, an);
    }
    const merged = mergeGeometries(parts);
    parts.forEach((g) => g.dispose());
    return merged;
  };
  const roadR = Math.min(L.wr * 0.92, (zf - zr - tr * 1.4) / (L.wheels * 2) + 0.06);
  const wheelSets = [
    { radius: tr - 0.1, toothed: true, spots: [[zr, cy]] },
    { radius: tr - 0.12, toothed: false, spots: [[zf, cy]] },
    {
      radius: roadR, toothed: false,
      spots: Array.from({ length: L.wheels }, (_, i) => {
        const a = zr + tr + roadR * 0.55;
        return [a + (i / (L.wheels - 1)) * (zf - tr - roadR * 0.55 - a), 0.08 + roadR];
      }),
    },
  ].map((set) => {
    const mesh = new THREE.InstancedMesh(wheelGeometry(set.radius, set.toothed), M.wheel, set.spots.length * 2);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    root.add(mesh);
    return { ...set, mesh };
  });
  const angle = [0, 0];
  const wheelDummy = new THREE.Object3D();
  function layWheels() {
    for (const set of wheelSets) {
      let n = 0;
      [-1, 1].forEach((s, side) => {
        for (const [z, y] of set.spots) {
          wheelDummy.position.set(s * trackX, y, z);
          wheelDummy.rotation.set((angle[side] / set.radius) % (Math.PI * 2), 0, 0);
          wheelDummy.updateMatrix();
          set.mesh.setMatrixAt(n++, wheelDummy.matrix);
        }
      });
      set.mesh.instanceMatrix.needsUpdate = true;
    }
  }
  layWheels();
  const linkLen = 0.27, linkCount = Math.floor(path.total / linkLen);
  const lb = new Builder(1);
  lb.box(M.track, tw, 0.075, linkLen * 0.8, 0, 0, 0);
  lb.box(M.track, tw * 0.96, 0.06, linkLen * 0.24, 0, -0.055, 0);
  lb.box(M.track, 0.09, 0.14, linkLen * 0.4, 0, 0.08, 0);
  const linkGeo = lb.build().children[0].geometry;
  const tracks = [-1, 1].map((s) => {
    const mesh = new THREE.InstancedMesh(linkGeo, M.track, linkCount);
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    root.add(mesh);
    return { mesh, s, dist: 0 };
  });
  const tmp = { z: 0, y: 0, a: 0 }, dummy = new THREE.Object3D();
  function layTrack(t) {
    for (let i = 0; i < linkCount; i++) {
      path.at(i * (path.total / linkCount) + t.dist, tmp);
      dummy.position.set(t.s * trackX, tmp.y, tmp.z);
      dummy.rotation.set(tmp.a, 0, 0);
      dummy.updateMatrix();
      t.mesh.setMatrixAt(i, dummy.matrix);
    }
    t.mesh.instanceMatrix.needsUpdate = true;
  }
  tracks.forEach(layTrack);

  // ---- minora ----
  const turret = new THREE.Group();
  turret.position.set(0, deck + 0.04, -0.25);
  body.add(turret);
  const th = top - deck - 0.08, hw = spec.turretW / 2;
  const t = new Builder(0.34);
  const shapes = {
    scout: [[-hw * 0.55, 1.15], [hw * 0.55, 1.15], [hw, 0.25], [hw * 0.82, -1.0], [-hw * 0.82, -1.0], [-hw, 0.25]],
    warrior: [[-hw * 0.5, 1.45], [hw * 0.5, 1.45], [hw, 0.6], [hw * 1.02, -0.5], [hw * 0.7, -1.55], [-hw * 0.7, -1.55], [-hw * 1.02, -0.5], [-hw, 0.6]],
    titan: [[-hw * 0.72, 1.65], [hw * 0.72, 1.65], [hw, 1.1], [hw, -1.35], [hw * 0.84, -1.85], [-hw * 0.84, -1.85], [-hw, -1.35], [-hw, 1.1]],
    destroyer: [[-hw * 0.55, 1.75], [hw * 0.55, 1.75], [hw, 0.95], [hw, -1.4], [hw * 0.82, -1.95], [-hw * 0.82, -1.95], [-hw, -1.4], [-hw, 0.95]],
  }[cls];
  const rear = Math.min(...shapes.map((p) => p[1])), front = Math.max(...shapes.map((p) => p[1]));
  t.cyl(M.dark, hw * 0.82, hw * 0.86, 0.14, 0, 0.02, 0, 0, 0, 0, 28);
  t.add(turretShell(shapes, th, cls === 'titan' ? 0.12 : 0.22), paint, 0, 0.07, 0);
  const roof = th + 0.07;
  // qo'mondon gumbazi
  t.cyl(paint, 0.38, 0.43, 0.24, -hw * 0.38, roof + 0.1, -0.38, 0, 0, 0, 18);
  t.cyl(M.dark, 0.3, 0.3, 0.07, -hw * 0.38, roof + 0.25, -0.38, 0, 0, 0, 18);
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2;
    t.box(M.glass, 0.15, 0.09, 0.05, -hw * 0.38 + Math.sin(a) * 0.41, roof + 0.11, -0.38 + Math.cos(a) * 0.41, 0, a, 0);
  }
  t.cyl(paint, 0.27, 0.29, 0.09, hw * 0.35, roof + 0.03, -0.2, 0, 0, 0, 16);
  t.box(M.dark, 0.26, 0.2, 0.3, hw * 0.4, roof + 0.1, 0.42);
  t.box(M.glass, 0.18, 0.11, 0.03, hw * 0.4, roof + 0.12, 0.58);
  // pulemyot
  t.cyl(M.dark, 0.05, 0.05, 0.28, -hw * 0.38, roof + 0.38, -0.02);
  t.box(M.dark, 0.14, 0.15, 0.5, -hw * 0.38, roof + 0.56, 0.02);
  t.cyl(M.dark, 0.032, 0.032, 0.75, -hw * 0.38, roof + 0.58, 0.6, Math.PI / 2);
  t.box(M.canvas, 0.16, 0.18, 0.22, -hw * 0.38 - 0.16, roof + 0.52, -0.02);
  // orqadagi yuk savati
  t.box(M.dark, hw * 1.35, 0.05, 0.5, 0, 0.22, rear - 0.2);
  t.box(M.dark, hw * 1.35, 0.05, 0.05, 0, 0.56, rear - 0.43);
  for (let k = -3; k <= 3; k++) t.box(M.dark, 0.04, 0.36, 0.04, k * hw * 0.22, 0.38, rear - 0.43);
  t.box(M.canvas, hw * 0.55, 0.3, 0.36, -hw * 0.3, 0.4, rear - 0.2);
  t.box(paint, hw * 0.42, 0.32, 0.34, hw * 0.38, 0.4, rear - 0.2);
  // tutun mortiralari
  for (const s of [-1, 1]) {
    for (let k = 0; k < 3; k++)
      t.cyl(M.dark, 0.075, 0.075, 0.36, s * (hw * 0.93 + 0.04), th * 0.62, 0.55 - k * 0.2, 1.0, s * (0.55 + k * 0.2), 0, 8);
    t.box(accent, 0.05, 0.16, 0.75, s * (hw * (cls === 'titan' ? 0.96 : 0.93) + 0.045), th * 0.34, -0.45, 0, 0, s * 0.18);
  }
  if (cls === 'titan') for (const s of [-1, 1]) t.box(paint, 0.12, th * 0.7, 0.9, s * (hw + 0.07), th * 0.45, 0.35, 0, s * -0.08, 0);
  t.build(turret);

  // raqam
  const numTex = labelTexture((c) => {
    c.font = 'bold 150px Impact, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineWidth = 10; c.strokeStyle = '#111'; c.fillStyle = '#e9e5d6';
    const text = String(100 + (number % 900));
    c.strokeText(text, 128, 134); c.fillText(text, 128, 134);
  });
  const numMat = new THREE.MeshStandardMaterial({ map: numTex, transparent: true, polygonOffset: true, polygonOffsetFactor: -4, depthWrite: false });
  const decals = [-1, 1].map((s) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), numMat);
    m.position.set(s * (hw * 0.98 + 0.07), th * 0.55 + 0.05, -0.55);
    m.rotation.set(0, s * Math.PI / 2, 0);
    if (cls !== 'titan') m.position.x = s * (hw * 0.95 + 0.075);
    turret.add(m);
    return m;
  });

  // antenna
  const antenna = new THREE.Group();
  antenna.position.set(hw * 0.55, roof, rear + 0.4);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.028, 2.4, 6), M.dark);
  rod.position.y = 1.2;
  const pennant = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.28), new THREE.MeshBasicMaterial({ color: TEAMS[team].color, side: THREE.DoubleSide }));
  pennant.position.set(0, 2.22, -0.26);
  pennant.rotation.y = Math.PI / 2;
  antenna.add(rod, pennant);
  turret.add(antenna);

  // ---- stvol ----
  const gun = new THREE.Group();
  const gunY = spec.turretY - turret.position.y;
  const mount = front - 0.12;
  gun.position.set(0, gunY, -turret.position.z);
  turret.add(gun);
  const barrel = new THREE.Group();
  gun.add(barrel);
  const zm = mount + turret.position.z, tip = spec.barrel;
  const br = { scout: 0.1, warrior: 0.14, titan: 0.19, destroyer: 0.17 }[cls];
  const fixed = new Builder(0.5);
  fixed.cyl(paint, th * 0.34, th * 0.34, hw * 0.85, 0, 0, zm - 0.1, 0, 0, Math.PI / 2, 18);
  fixed.box(paint, hw * 0.62, th * 0.55, 0.34, 0, 0, zm + 0.12);
  fixed.cyl(M.dark, 0.045, 0.045, 0.5, hw * 0.22, 0.02, zm + 0.4, Math.PI / 2);
  fixed.build(gun);
  const g = new Builder(0.5);
  const len = tip - zm;
  g.cyl(paint, br * 1.55, br * 1.65, len * 0.25, 0, 0, zm + len * 0.18, Math.PI / 2, 0, 0, 16);
  g.cyl(paint, br, br * 1.15, len * 0.9, 0, 0, zm + len * 0.52, Math.PI / 2, 0, 0, 16);
  g.cyl(M.dark, br * 1.25, br * 1.25, 0.1, 0, 0, zm + len * 0.62, Math.PI / 2, 0, 0, 16);
  if (cls !== 'scout') g.cyl(paint, br * 1.45, br * 1.45, 0.55, 0, 0, zm + len * 0.55, Math.PI / 2, 0, 0, 16);
  g.cyl(M.dark, br * 1.6, br * 1.6, 0.42, 0, 0, tip - 0.22, Math.PI / 2, 0, 0, 16);
  for (const s of [-1, 1]) g.box(M.rubber, 0.04, br * 1.3, 0.16, s * br * 1.6, 0, tip - 0.22);
  g.cyl(M.rubber, br * 0.72, br * 0.72, 0.03, 0, 0, tip, Math.PI / 2, 0, 0, 12);
  g.build(barrel);

  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0, tip + 0.1);
  gun.add(muzzle);

  const meshes = [];
  root.traverse((o) => { if (o.isMesh) meshes.push([o, o.material]); });

  let recoil = 0, wrecked = false;
  return {
    root, body, turret, gun, muzzle, antenna, spec,
    kick() { recoil = 1; },
    // chap va o'ng zanjir bosib o'tgan masofa
    roll(dl, dr) {
      if (Math.abs(dl) < 1e-4 && Math.abs(dr) < 1e-4) return;
      [dl, dr].forEach((d, i) => {
        // tracks[0] — x manfiy tomon (o'ng), tracks[1] — chap
        const k = 1 - i;
        tracks[k].dist -= d;
        angle[k] += d;
        layTrack(tracks[k]);
      });
      layWheels();
    },
    update(dt) {
      recoil = Math.max(0, recoil - dt * 3.2);
      barrel.position.z = -Math.pow(recoil, 3) * 0.75;
    },
    setWrecked(v) {
      if (wrecked === v) return;
      wrecked = v;
      for (const [mesh, mat] of meshes) mesh.material = v ? M.wreck : mat;
      for (const d of decals) d.visible = !v;
      antenna.visible = !v;
      turret.position.y = deck + (v ? 0.2 : 0.04);
      turret.rotation.z = v ? 0.13 : 0;
    },
    dispose() {
      root.traverse((o) => { if (o.isMesh && o.geometry) o.geometry.dispose(); });
      numTex.dispose();
      numMat.dispose();
    },
  };
}
