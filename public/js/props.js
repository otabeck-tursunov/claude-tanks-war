// Xarita obyektlari: uylar, devorlar, daraxtlar, qoyalar, minora va h.k.
import * as THREE from 'three';
import { Builder, boxUV } from './geo.js';
import {
  brickTexture, plasterTexture, roofTexture, woodTexture, barkTexture, leafTexture,
  noiseColor, texture, normalFromCanvas, labelTexture, glowTexture,
} from './textures.js';
import { addWind } from './environment.js';
import { heightAt, mulberry32, fbm, BASES, CAP } from '/shared/map.js';
import { TEAMS, POWERUPS } from '/shared/constants.js';

const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.9, ...o });

export function makeMaterials() {
  const [rockC] = noiseColor(512, [0x66625a, 0x989080, 0x4d4b45], 63, { base: 4, grain: 24, contrast: 2.5 });
  return {
    plaster: [
      std(plasterTexture(0xd9cdb4, 51)), std(plasterTexture(0xc9a98a, 52)), std(brickTexture(0xa5533c, 0xb7ab99, 53, 16, 8)),
    ],
    roof: [std(roofTexture(0x9c4a32, 54)), std(roofTexture(0x56606b, 55)), std(roofTexture(0x7c5a38, 56))],
    stone: std(brickTexture(0x8d877c, 0x5a554c, 57, 8, 4)),
    wood: std(woodTexture(0x8c6a42, 58)),
    darkWood: std(woodTexture(0x4f3a26, 59)),
    glass: std({ color: 0x1b2a36, roughness: 0.12, metalness: 0.7 }),
    sand: std(plasterTexture(0xa8946a, 60)),
    iron: std({ color: 0x4a4440, roughness: 0.55, metalness: 0.75 }),
    barrel: std({ color: 0xa8301f, roughness: 0.45, metalness: 0.55 }),
    hazard: std({ color: 0xe8b21c, roughness: 0.5, metalness: 0.4 }),
    rock: std({ map: texture(rockC), normalMap: normalFromCanvas(rockC, 3), roughness: 0.95 }),
    bark: std(barkTexture()),
    concrete: std(plasterTexture(0x93908a, 61)),
    char: std({ color: 0x24201c, roughness: 1 }),
  };
}

function house(M, o, rng) {
  const b = new Builder(0.28);
  const { hx, hz } = o, v = o.variant;
  const wall = M.plaster[v], H = 3.7;
  b.box(M.stone, hx * 2 + 0.25, 1.4, hz * 2 + 0.25, 0, 0, 0);
  b.box(wall, hx * 2, H, hz * 2, 0, 0.6 + H / 2, 0);
  // fronton va tom
  const rise = hz * 0.62;
  const tri = new THREE.Shape([new THREE.Vector2(-hz, 0), new THREE.Vector2(hz, 0), new THREE.Vector2(0, rise)]);
  const gable = new THREE.ExtrudeGeometry(tri, { depth: hx * 2 - 0.05, bevelEnabled: false });
  gable.translate(0, 0, -hx + 0.025);
  gable.rotateY(Math.PI / 2);
  b.add(gable, wall, 0, 0.6 + H, 0);
  const slope = Math.atan2(rise, hz), len = Math.hypot(hz, rise) + 0.55;
  for (const s of [-1, 1]) {
    b.box(M.roof[v], hx * 2 + 0.7, 0.18, len, 0, 0.6 + H + rise / 2 - Math.sin(slope) * 0.2 + 0.14, s * (hz / 2 + 0.2), s * slope, 0, 0);
    // karniz to'sinlari
    for (const e of [-1, 1])
      b.box(M.darkWood, 0.16, 0.22, len, e * (hx + 0.36), 0.6 + H + rise / 2 - Math.sin(slope) * 0.2 + 0.1, s * (hz / 2 + 0.2), s * slope, 0, 0);
  }
  b.box(M.darkWood, hx * 2 + 0.75, 0.2, 0.28, 0, 0.6 + H + rise + 0.22, 0);
  b.box(M.stone, 0.75, 2.1, 0.75, hx * 0.5, 0.6 + H + rise * 0.75, -hz * 0.35);
  b.box(M.darkWood, 1.0, 0.14, 1.0, hx * 0.5, 0.6 + H + rise * 0.75 + 1.1, -hz * 0.35);
  // burchak ustunlari va belbog'
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(M.darkWood, 0.26, H, 0.26, sx * hx, 0.6 + H / 2, sz * hz);
  b.box(M.darkWood, hx * 2 + 0.14, 0.18, hz * 2 + 0.14, 0, 0.6 + H - 0.05, 0);
  const windowAt = (x, y, z, ry) => {
    const c = Math.cos(ry), s = Math.sin(ry);
    const put = (mat, w, h, d, lx, ly, lz) => b.box(mat, w, h, d, x + lx * c + lz * s, y + ly, z - lx * s + lz * c, 0, ry, 0);
    put(M.glass, 1.0, 1.15, 0.08, 0, 0, 0);
    for (const k of [-0.55, 0, 0.55]) put(M.wood, 0.11, 1.28, 0.14, k, 0, 0);
    for (const k of [-0.62, 0, 0.62]) put(M.wood, 1.22, 0.11, 0.14, 0, k, 0);
    put(M.stone, 1.45, 0.14, 0.3, 0, -0.74, 0.04);
    for (const k of [-1, 1]) put(M.darkWood, 0.42, 1.25, 0.08, k * 0.85, 0, 0.02);
  };
  for (const k of [-0.58, 0.58]) {
    windowAt(k * hx, 2.5, hz + 0.02, 0);
    windowAt(k * hx, 2.5, -hz - 0.02, Math.PI);
  }
  windowAt(-hx - 0.02, 2.5, 0, -Math.PI / 2);
  b.box(M.darkWood, 0.14, 2.35, 1.3, hx + 0.03, 1.75, 0);
  b.box(M.wood, 0.1, 2.5, 0.14, hx + 0.08, 1.8, -0.75);
  b.box(M.wood, 0.1, 2.5, 0.14, hx + 0.08, 1.8, 0.75);
  b.box(M.wood, 0.14, 0.16, 1.7, hx + 0.08, 3.05, 0);
  b.box(M.stone, 0.9, 0.35, 1.8, hx + 0.5, 0.5, 0);
  return b.build();
}

export function houseRubble(M, o, rng) {
  const b = new Builder(0.3);
  const wall = M.plaster[o.variant];
  b.box(M.stone, o.hx * 2 + 0.25, 0.7, o.hz * 2 + 0.25, 0, 0, 0);
  for (const s of [-1, 1]) {
    for (let x = -o.hx; x < o.hx; x += 1.1) b.box(wall, 1.1, 0.5 + rng() * (Math.abs(x) > o.hx * 0.5 ? 2.4 : 0.9), 0.35, x + 0.55, 0.8, s * (o.hz - 0.18));
  }
  for (let i = 0; i < 46; i++) {
    const x = (rng() - 0.5) * o.hx * 2.3, z = (rng() - 0.5) * o.hz * 2.3;
    const mats = [wall, M.stone, M.roof[o.variant], M.char];
    b.box(mats[(rng() * 4) | 0], 0.3 + rng() * 1.1, 0.15 + rng() * 0.5, 0.3 + rng() * 0.9, x, 0.35 + rng() * 0.6, z, rng() - 0.5, rng() * 6, rng() - 0.5);
  }
  for (let i = 0; i < 6; i++)
    b.box(M.char, 0.2, 0.2, 2.5 + rng() * 2.5, (rng() - 0.5) * o.hx * 1.6, 1 + rng(), (rng() - 0.5) * o.hz, rng() - 0.5, rng() * 6, 0);
  return b.build();
}

export function wall(M, o, rng, ruined) {
  const b = new Builder(0.4);
  const rows = ruined ? 1 : Math.max(2, Math.round(o.h / 0.48));
  const rh = ruined ? 0.35 : o.h / rows;
  for (let j = 0; j < rows; j++) {
    let x = -o.hx;
    while (x < o.hx - 0.05) {
      const w = Math.min(o.hx - x, 0.8 + rng() * 0.7);
      const skip = (j === rows - 1 && rng() < 0.28) || (ruined && rng() < 0.4);
      if (!skip)
        b.box(M.stone, w - 0.05, rh - 0.04, o.hz * 2 * (0.9 + rng() * 0.16), x + w / 2, j * rh + rh / 2 - 0.05, (rng() - 0.5) * (ruined ? 1.8 : 0.06),
          ruined ? rng() - 0.5 : 0, ruined ? rng() * 2 : (rng() - 0.5) * 0.05, 0);
      x += w;
    }
  }
  return b.build();
}

export function sandbags(M, o, rng, ruined) {
  const b = new Builder(0.6);
  const bag = new THREE.SphereGeometry(0.5, 10, 7);
  const p = bag.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const f = (v) => Math.sign(v) * Math.pow(Math.abs(v * 2), 0.55) / 2;
    p.setXYZ(i, f(p.getX(i)) * 1.1, f(p.getY(i)) * 0.42, f(p.getZ(i)) * 0.72);
  }
  bag.computeVertexNormals();
  const rows = ruined ? 1 : 3;
  for (let j = 0; j < rows; j++)
    for (let x = -o.hx + 0.55 + (j % 2) * 0.4; x <= o.hx - 0.4; x += 1.02)
      for (const z of j < 2 ? [-0.32, 0.32] : [0]) {
        if (ruined && rng() < 0.5) continue;
        b.add(bag, M.sand, x, 0.2 + j * 0.39, z + (ruined ? (rng() - 0.5) * 2 : 0), (rng() - 0.5) * 0.15, (rng() - 0.5) * (ruined ? 3 : 0.2), 0);
      }
  return b.build();
}

export function crate(M, o) {
  const b = new Builder(0.55);
  const s = o.hx * 2, h = o.h;
  b.box(M.wood, s - 0.08, h - 0.08, s - 0.08, 0, h / 2, 0);
  for (const x of [-1, 1]) for (const z of [-1, 1]) b.box(M.darkWood, 0.16, h, 0.16, x * (s / 2 - 0.07), h / 2, z * (s / 2 - 0.07));
  for (const y of [0.08, h - 0.08])
    for (const k of [-1, 1]) {
      b.box(M.darkWood, s, 0.16, 0.16, 0, y, k * (s / 2 - 0.07));
      b.box(M.darkWood, 0.16, 0.16, s, k * (s / 2 - 0.07), y, 0);
    }
  for (const k of [-1, 1]) {
    b.box(M.darkWood, 0.14, Math.hypot(s, h) - 0.35, 0.06, 0, h / 2, k * (s / 2), 0, 0, Math.atan2(s, h));
    b.box(M.darkWood, 0.06, Math.hypot(s, h) - 0.35, 0.14, k * (s / 2), h / 2, 0, Math.atan2(s, h), 0, 0);
  }
  return b.build();
}

export function barrel(M) {
  const b = new Builder(0.8);
  b.cyl(M.barrel, 0.62, 0.62, 1.45, 0, 0.73, 0, 0, 0, 0, 18);
  for (const y of [0.06, 0.48, 0.98, 1.42]) b.cyl(M.iron, 0.66, 0.66, 0.08, 0, y, 0, 0, 0, 0, 18);
  b.cyl(M.hazard, 0.635, 0.635, 0.2, 0, 0.73, 0, 0, 0, 0, 18);
  b.cyl(M.iron, 0.1, 0.1, 0.08, 0.3, 1.48, 0);
  return b.build();
}

export function hedgehog(M) {
  const b = new Builder(0.5);
  const beam = (rx, ry, rz) => {
    const q = new THREE.Euler(rx, ry, rz);
    for (const [w, d, off] of [[0.3, 0.07, 0.11], [0.3, 0.07, -0.11], [0.07, 0.22, 0]]) {
      const g = new THREE.BoxGeometry(w, 2.7, d);
      g.translate(0, 0, off);
      b.add(g, M.iron, 0, 0.85, 0, q.x, q.y, q.z);
    }
  };
  beam(0.95, 0, 0); beam(-0.45, 0, 0.88); beam(-0.45, 0, -0.88);
  return b.build();
}

export function rockGeometry(seed) {
  const g = new THREE.IcosahedronGeometry(1, 3);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 0.68 + fbm(x * 1.7 + seed * 9 + z, y * 1.7 - z * 1.3 + seed, 4) * 0.75;
    p.setXYZ(i, x * k, y * k * 0.85, z * k);
  }
  g.computeVertexNormals();
  return boxUV(g, 0.8);
}

// shoxlar: kesishgan shaffof tekisliklar to'plami
export function foliageGeometry(kind) {
  const rng = mulberry32(kind ? 12 : 11);
  const b = new Builder();
  const key = {};
  if (kind === 0) {
    // archa: qavatma-qavat osilgan shoxlar
    for (let tier = 0; tier < 8; tier++) {
      const t = tier / 7;
      const y = 0.24 + t * 0.7, r = 0.31 * (1 - t * 0.82);
      const n = 9 - Math.floor(t * 4);
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + tier * 0.8 + rng() * 0.3;
        const g = new THREE.PlaneGeometry(r * 1.25, r * 1.5);
        g.rotateX(-Math.PI / 2 + 0.38);
        g.translate(0, -0.025, r * 0.55);
        b.add(g, key, 0, y + rng() * 0.025, 0, 0, a, 0, true);
      }
    }
    b.add(new THREE.PlaneGeometry(0.13, 0.2), key, 0, 0.98, 0, 0, 0, 0, true);
    b.add(new THREE.PlaneGeometry(0.13, 0.2), key, 0, 0.98, 0, 0, Math.PI / 2, 0, true);
  } else {
    for (let k = 0; k < 46; k++) {
      const a = rng() * 6.28, e = Math.acos(rng() * 2 - 1), r = 0.5 + rng() * 0.5;
      const g = new THREE.PlaneGeometry(0.27, 0.27);
      b.add(g, key, Math.sin(e) * Math.cos(a) * r * 0.3, 0.69 + Math.cos(e) * r * 0.25, Math.sin(e) * Math.sin(a) * r * 0.3,
        rng() * 3 - 1.5, rng() * 6.28, rng() - 0.5, true);
    }
  }
  const g = b.build().children[0].geometry;
  // yorug'lik yumshoq tushishi uchun normallar tojdan tashqariga qaratiladi
  const p = g.attributes.position, n = g.attributes.normal, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.set(p.getX(i), (p.getY(i) - (kind ? 0.69 : p.getY(i) - 0.18)) , p.getZ(i)).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

export function buildFlag(color, w = 3.2, h = 1.9) {
  const geo = new THREE.PlaneGeometry(w, h, 16, 6);
  geo.translate(w / 2, 0, 0);
  const mat = std({ color, side: THREE.DoubleSide, roughness: 0.7 });
  const time = { value: 0 };
  mat.onBeforeCompile = (s) => {
    s.uniforms.time = time;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float time;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        transformed.z += sin(position.x*2.6 - time*6.0)*0.2*position.x/${w.toFixed(1)};
        transformed.y += sin(position.x*1.7 - time*4.0)*0.07*position.x/${w.toFixed(1)};`);
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.userData.time = time;
  return mesh;
}

function tower(M, rng) {
  const b = new Builder(0.3);
  const profile = [[3.1, -1], [2.75, 0.8], [2.45, 3], [2.25, 8.5], [2.5, 9], [2.5, 9.7]].map(([x, y]) => new THREE.Vector2(x, y));
  b.add(new THREE.LatheGeometry(profile, 20), M.stone);
  b.cyl(M.darkWood, 2.5, 2.5, 0.2, 0, 9.55, 0, 0, 0, 0, 20);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    b.box(M.stone, 0.75, 0.7 + rng() * 0.45, 0.45, Math.sin(a) * 2.28, 10.1, Math.cos(a) * 2.28, 0, a, 0);
  }
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.3, y = 2.6 + (i % 3) * 2.2;
    const r = 2.5 - (y - 3) * 0.035;
    b.box(M.glass, 0.38, 0.95, 0.2, Math.sin(a) * r, y, Math.cos(a) * r, 0, a, 0);
    b.box(M.concrete, 0.62, 0.16, 0.32, Math.sin(a) * r, y - 0.55, Math.cos(a) * r, 0, a, 0);
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    b.box(M.darkWood, 0.18, 2.2, 0.18, Math.sin(a) * 1.7, 10.7, Math.cos(a) * 1.7);
  }
  b.add(new THREE.ConeGeometry(2.7, 1.7, 8), M.roof[1], 0, 12.6, 0);
  b.cyl(M.iron, 0.09, 0.09, 4.4, 0, 15.2, 0);
  return b.build();
}

// markaziy bayroq, egallash halqasi va ikkala baza belgilari (barcha xaritalar uchun umumiy)
export function buildObjectives(scene, M) {
  const flag = buildFlag(0xe8e4d8);
  flag.position.set(0, heightAt(0, 0) + 16.2, 0);
  scene.add(flag);
  const ringGeo = new THREE.RingGeometry(CAP.r - 0.45, CAP.r, 128, 1);
  ringGeo.rotateX(-Math.PI / 2);
  const rp = ringGeo.attributes.position;
  for (let i = 0; i < rp.count; i++) rp.setY(i, heightAt(rp.getX(i), rp.getZ(i)) + 0.18);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.65, depthWrite: false });
  scene.add(new THREE.Mesh(ringGeo, ringMat));

  // bazalar
  const flags = [flag];
  BASES.forEach((base, team) => {
    const color = new THREE.Color(TEAMS[team].color);
    const b = new Builder(0.35);
    const dir = team === 0 ? -1 : 1;
    for (const z of [-27, 27]) {
      const x = base.x + dir * 10, y = heightAt(x, z);
      b.cyl(M.iron, 0.12, 0.16, 11, x, y + 5.5, z);
      b.cyl(M.concrete, 0.8, 0.95, 0.5, x, y + 0.2, z);
      const f = buildFlag(color, 3.6, 2.2);
      f.position.set(x, y + 9.8, z);
      scene.add(f);
      flags.push(f);
    }
    b.build(scene);
    const g = new THREE.RingGeometry(25.4, 26, 96, 1);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + base.x, z = p.getZ(i) + base.z;
      p.setXYZ(i, x, heightAt(x, z) + 0.15, z);
    }
    scene.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.35, depthWrite: false })));
  });

  const setCapture = (owner, v) => {
    const target = owner >= 0 ? new THREE.Color(TEAMS[owner].color) : new THREE.Color(0xe8e4d8);
    flag.material.color.lerp(target, 0.1);
    ringMat.color.copy(target);
    if (owner < 0 && Math.abs(v) > 1) ringMat.color.lerp(new THREE.Color(TEAMS[v < 0 ? 0 : 1].color), Math.abs(v) / 100);
  };
  return { flags, setCapture };
}

export function buildProps(scene, world) {
  const M = makeMaterials();
  const views = new Map(); // id -> {destroy(dx,dz,instant), restore()}
  const falling = [];
  const dummy = new THREE.Object3D();
  const trees = [[], []], rocks = [[], [], [], []];

  const place = (group, o, sink = 0) => {
    group.position.set(o.x, o.y - sink, o.z);
    group.rotation.y = o.rot;
    scene.add(group);
    return group;
  };

  const batched = { crate: [], barrel: [] };

  for (const o of world.obstacles) {
    if (batched[o.type]) { batched[o.type].push(o); continue; }
    if (o.type === 'tree') { trees[o.variant].push(o); continue; }
    if (o.type === 'rock') { rocks[o.variant].push(o); continue; }
    const rng = mulberry32(o.id * 977 + 3);
    if (o.type === 'tower') { place(tower(M, rng), o); continue; }
    if (o.type === 'hedgehog') { place(hedgehog(M), o); continue; }
    const make = { house, wall, sandbag: sandbags }[o.type];
    const intact = place(make(M, o, rng), o, o.type === 'wall' ? 0.05 : 0);
    let rubble = null;
    if (o.type === 'house') rubble = houseRubble(M, o, rng);
    else if (o.type === 'wall') rubble = wall(M, o, rng, true);
    else if (o.type === 'sandbag') rubble = sandbags(M, o, rng, true);
    if (rubble) { place(rubble, o); rubble.visible = false; }
    views.set(o.id, {
      destroy() { intact.visible = false; if (rubble) rubble.visible = true; },
      restore() { intact.visible = true; if (rubble) rubble.visible = false; },
    });
  }

  // yashik va bochkalar: bitta namuna, ko'p nusxa
  for (const [type, list] of Object.entries(batched)) {
    const proto = type === 'crate' ? crate(M, { hx: 0.88, h: 1.76 }) : barrel(M);
    const meshes = proto.children.map((c) => new THREE.InstancedMesh(c.geometry, c.material, list.length));
    list.forEach((o, i) => {
      const set = (scale) => {
        dummy.position.set(o.x, o.y - 0.03, o.z);
        dummy.rotation.set(0, o.rot, 0);
        dummy.scale.setScalar(scale);
        dummy.updateMatrix();
        for (const m of meshes) { m.setMatrixAt(i, dummy.matrix); m.instanceMatrix.needsUpdate = true; }
      };
      set(1);
      views.set(o.id, { destroy: () => set(0), restore: () => set(1) });
    });
    for (const m of meshes) {
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
      scene.add(m);
    }
  }

  // qoyalar
  rocks.forEach((list, v) => {
    const mesh = new THREE.InstancedMesh(rockGeometry(v + 1), M.rock, list.length);
    list.forEach((o, i) => {
      dummy.position.set(o.x, o.y + o.r * 0.18, o.z);
      dummy.rotation.set(0, o.rot, 0);
      dummy.scale.set(o.r * 1.12, o.h * 0.9, o.r * 1.12);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
  });
  // bezak toshlari
  {
    const rng = mulberry32(404);
    const mesh = new THREE.InstancedMesh(rockGeometry(7), M.rock, 700);
    for (let i = 0; i < 700; i++) {
      const x = (rng() - 0.5) * 390, z = (rng() - 0.5) * 390, s = 0.1 + rng() ** 3 * 0.5;
      dummy.position.set(x, heightAt(x, z), z);
      dummy.rotation.set(rng(), rng() * 6, rng());
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.receiveShadow = true;
    scene.add(mesh);
  }

  // daraxtlar (o'yin ichidagi + chetdagi bezak o'rmon)
  const decor = [[], []];
  {
    const rng = mulberry32(808);
    for (let i = 0; i < 1100; i++) {
      const x = (rng() - 0.5) * 420, z = (rng() - 0.5) * 420, e = Math.max(Math.abs(x), Math.abs(z));
      const y = heightAt(x, z);
      if (e < 171 || y > 27 || fbm(x / 33, z / 33, 3) < 0.42) continue;
      decor[rng() < 0.75 ? 0 : 1].push({ x, z, y, h: 6 + rng() * 6, rot: rng() * 6 });
    }
  }
  const trunkGeo = new THREE.CylinderGeometry(0.018, 0.042, 0.75, 8);
  trunkGeo.translate(0, 0.34, 0);
  const leaves = [
    leafTexture(['#1f3d22', '#2b5430', '#3c6b34', '#173018'], true),
    leafTexture(['#4c7a24', '#6b9a2e', '#86ad3a', '#3a5f1e', '#a5a83c']),
  ];
  [0, 1].forEach((kind) => {
    const list = [...trees[kind], ...decor[kind]];
    const trunk = new THREE.InstancedMesh(trunkGeo, M.bark, list.length);
    const leafMat = addWind(new THREE.MeshLambertMaterial({ map: leaves[kind], alphaTest: 0.45, side: THREE.DoubleSide }), 0.012, 1);
    const crown = new THREE.InstancedMesh(foliageGeometry(kind), leafMat, list.length);
    const depth = addWind(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leaves[kind], alphaTest: 0.45 }), 0.012, 1);
    crown.customDepthMaterial = depth;
    const color = new THREE.Color();
    const rng = mulberry32(606 + kind);
    list.forEach((o, i) => {
      const set = (tilt, dx, dz, sink = 0) => {
        dummy.position.set(o.x, o.y - 0.15 - sink, o.z);
        dummy.quaternion.setFromAxisAngle(new THREE.Vector3(dz, 0, -dx).normalize(), tilt)
          .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), o.rot));
        dummy.scale.set(o.h * (kind ? 1.05 : 1), o.h, o.h * (kind ? 1.05 : 1));
        dummy.updateMatrix();
        trunk.setMatrixAt(i, dummy.matrix);
        crown.setMatrixAt(i, dummy.matrix);
        trunk.instanceMatrix.needsUpdate = crown.instanceMatrix.needsUpdate = true;
      };
      set(0, 1, 0);
      const k = 0.8 + rng() * 0.45;
      crown.setColorAt(i, color.setRGB(k * (0.9 + rng() * 0.25), k, k * 0.9));
      if (o.id === undefined) return;
      let anim = null;
      views.set(o.id, {
        destroy(dx = 1, dz = 0, instant = false) {
          anim = { t: instant ? 5 : 0, set, dx, dz, groundTilt: Math.PI / 2 - 0.06 };
          if (instant) set(anim.groundTilt, dx, dz, 0.1);
          else falling.push(anim);
        },
        restore() {
          if (anim) anim.t = 99;
          anim = null;
          set(0, 1, 0);
        },
      });
    });
    trunk.castShadow = crown.castShadow = true;
    trunk.receiveShadow = true;
    trunk.computeBoundingSphere();
    crown.computeBoundingSphere();
    trunk.frustumCulled = crown.frustumCulled = false;
    scene.add(trunk, crown);
  });

  const obj = buildObjectives(scene, M);
  const { flags, setCapture } = obj;

  return {
    destroy(id, dx, dz, instant) { views.get(id)?.destroy(dx, dz, instant); },
    restore(id) { views.get(id)?.restore(); },
    restoreAll() { falling.length = 0; for (const v of views.values()) v.restore(); },
    setCapture,
    update(dt, time) {
      for (const f of flags) f.userData.time.value = time + f.position.x;
      for (let i = falling.length - 1; i >= 0; i--) {
        const a = falling[i];
        if (a.t > 50) { falling.splice(i, 1); continue; }
        a.t += dt;
        const k = Math.min(1, (a.t / 1.1) ** 2.2);
        const bounce = a.t > 1.1 ? Math.max(0, Math.sin((a.t - 1.1) * 11)) * 0.07 * Math.max(0, 1 - (a.t - 1.1) * 2) : 0;
        a.set(a.groundTilt * k - bounce, a.dx, a.dz, 0.1 * k);
        if (a.t > 1.8) falling.splice(i, 1);
      }
    },
  };
}

export function buildPowerups(scene, spots) {
  const glow = glowTexture();
  const icons = {
    hp: (c) => { c.fillRect(104, 56, 48, 144); c.fillRect(56, 104, 144, 48); },
    rapid: (c) => { c.beginPath(); [[150, 30], [70, 140], [122, 140], [100, 226], [188, 108], [134, 108]].forEach(([x, y]) => c.lineTo(x, y)); c.fill(); },
    shield: (c) => { c.beginPath(); c.moveTo(128, 34); c.lineTo(204, 66); c.quadraticCurveTo(200, 180, 128, 224); c.quadraticCurveTo(56, 180, 52, 66); c.fill(); },
    charge: (c) => { c.beginPath(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, r = i % 2 ? 40 : 100; c.lineTo(128 + Math.cos(a) * r, 132 + Math.sin(a) * r); } c.fill(); },
  };
  const iconTex = Object.fromEntries(Object.entries(icons).map(([k, draw]) => [k, labelTexture((c) => {
    c.fillStyle = '#fff'; c.shadowColor = '#000'; c.shadowBlur = 14; draw(c);
  })]));
  const beamGeo = new THREE.CylinderGeometry(1.1, 1.1, 9, 24, 1, true);
  beamGeo.translate(0, 4.5, 0);
  const beamTex = labelTexture((c, w, h) => {
    const g = c.createLinearGradient(0, h, 0, 0);
    g.addColorStop(0, 'rgba(255,255,255,.75)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  }, 8, 128);
  const items = spots.map(([x, z]) => {
    const group = new THREE.Group();
    group.position.set(x, heightAt(x, z), z);
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.75), new THREE.MeshStandardMaterial({ roughness: 0.2, metalness: 0.6 }));
    core.position.y = 2.2;
    const icon = new THREE.Sprite(new THREE.SpriteMaterial({ depthWrite: false }));
    icon.position.y = 3.8;
    icon.scale.setScalar(1.5);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.5 }));
    halo.position.y = 2.2;
    halo.scale.setScalar(4);
    const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ map: beamTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, opacity: 0.4 }));
    group.add(core, icon, halo, beam);
    group.visible = false;
    scene.add(group);
    return { group, core, icon, halo, beam, type: 0 };
  });
  return {
    set(list) {
      list.forEach((type, i) => {
        const it = items[i];
        if (!it || it.type === type) return;
        it.type = type;
        it.group.visible = !!type;
        if (!type) return;
        const color = new THREE.Color(POWERUPS[type].color);
        it.core.material.color.copy(color);
        it.core.material.emissive.copy(color).multiplyScalar(0.9);
        it.halo.material.color.copy(color);
        it.beam.material.color.copy(color);
        it.icon.material.map = iconTex[type];
        it.icon.material.needsUpdate = true;
      });
    },
    items,
    update(time) {
      items.forEach((it, i) => {
        it.core.rotation.y = time * 1.6 + i;
        it.core.position.y = 2.2 + Math.sin(time * 2.2 + i) * 0.28;
      });
    },
  };
}
