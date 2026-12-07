// Zarrachalar, portlashlar, parchalar, izlar va snaryadlar
import * as THREE from 'three';
import { puffTexture, glowTexture, scorchTexture, trackMarkTexture } from './textures.js';
import { FOG_COLOR } from './environment.js';
import { heightAt } from '/shared/map.js';
import { WATER_LEVEL, TEAMS, ABILITY } from '/shared/constants.js';

const R = (a, b) => a + Math.random() * (b - a);

class Particles {
  constructor(scene, max, map, additive) {
    this.max = max;
    this.list = [];
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 4);
    this.extra = new Float32Array(max * 2);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('extra', new THREE.BufferAttribute(this.extra, 2).setUsage(THREE.DynamicDrawUsage));
    this.material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { map: { value: map }, scale: { value: 600 }, fogColor: { value: FOG_COLOR }, additive: { value: additive ? 1 : 0 } },
      vertexShader: `attribute vec4 color; attribute vec2 extra; uniform float scale; varying vec4 vC; varying float vR, vF;
        void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*mv;
          gl_PointSize = min(extra.x*scale/max(-mv.z,0.5), 900.0); vC = color; vR = extra.y;
          float d = -mv.z*0.0033; vF = 1.0 - exp(-d*d);
          vC.a *= smoothstep(0.8, 3.5, -mv.z); }`,
      fragmentShader: `uniform sampler2D map; uniform vec3 fogColor; uniform float additive; varying vec4 vC; varying float vR, vF;
        void main(){ vec2 p = gl_PointCoord-0.5; float c=cos(vR), s=sin(vR); p = mat2(c,-s,s,c)*p + 0.5;
          if (p.x<0.0||p.x>1.0||p.y<0.0||p.y>1.0) discard;
          vec4 t = texture2D(map,p); float a = t.a*vC.a; if (a<0.004) discard;
          vec3 col = vC.rgb;
          if (additive > 0.5) a *= 1.0-vF; else col = mix(col, fogColor, vF);
          gl_FragColor = vec4(col, a); }`,
    });
    this.points = new THREE.Points(g, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 3 : 2;
    scene.add(this.points);
  }

  add(p) {
    if (this.list.length >= this.max) this.list.shift();
    this.list.push({
      x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, age: 0, s0: 1, s1: 2, a: 1, fadeIn: 0.04,
      c0: [1, 1, 1], c1: null, grav: 0, drag: 1, rot: Math.random() * 6.28, spin: R(-0.6, 0.6), ...p,
    });
  }

  update(dt) {
    let n = 0;
    const alive = [];
    for (const p of this.list) {
      p.age += dt;
      if (p.age >= p.life) continue;
      const drag = Math.exp(-p.drag * dt);
      p.vx *= drag; p.vz *= drag; p.vy = p.vy * drag - p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.rot += p.spin * dt;
      alive.push(p);
      const t = p.age / p.life, c1 = p.c1 || p.c0;
      this.pos[n * 3] = p.x; this.pos[n * 3 + 1] = p.y; this.pos[n * 3 + 2] = p.z;
      this.col[n * 4] = p.c0[0] + (c1[0] - p.c0[0]) * t;
      this.col[n * 4 + 1] = p.c0[1] + (c1[1] - p.c0[1]) * t;
      this.col[n * 4 + 2] = p.c0[2] + (c1[2] - p.c0[2]) * t;
      this.col[n * 4 + 3] = p.a * Math.min(1, p.age / p.fadeIn) * (1 - t) ** 1.3;
      this.extra[n * 2] = p.s0 + (p.s1 - p.s0) * Math.sqrt(t);
      this.extra[n * 2 + 1] = p.rot;
      n++;
    }
    this.list = alive;
    const g = this.points.geometry;
    g.setDrawRange(0, n);
    for (const a of Object.values(g.attributes)) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * a.itemSize);
      a.needsUpdate = true;
    }
  }
}

export class Effects {
  // xaritaga xos chang va tuproq ranglari
  setTone(id) {
    this.tone = id === 'desert'
      ? { dust: [0.86, 0.72, 0.5], soil: [[0.72, 0.58, 0.38], [0.82, 0.7, 0.52]], chunk: 0x9a7a50 }
      : { dust: [0.66, 0.57, 0.43], soil: [[0.42, 0.33, 0.22], [0.62, 0.55, 0.43]], chunk: 0x5a4630 };
  }

  constructor(scene) {
    this.setTone('valley');
    this.scene = scene;
    const puff = puffTexture(), glow = glowTexture();
    this.smoke = new Particles(scene, 2600, puff, false);
    this.fire = new Particles(scene, 1800, glow, true);
    this.flames = new Particles(scene, 700, puff, true);
    this.glow = glow;
    this.timers = [];
    this.shake = 0;
    this.listener = new THREE.Vector3();

    // chaqnash chiroqlari soni o'zgarmas — shader qayta kompilyatsiya bo'lmaydi
    this.lights = Array.from({ length: 5 }, () => {
      const l = new THREE.PointLight(0xffaa55, 0, 40, 1.6);
      scene.add(l);
      return { l, t: 0, life: 1, power: 0 };
    });

    // parchalar
    const MAX = 420;
    this.debrisMesh = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.3), new THREE.MeshStandardMaterial({ roughness: 0.85 }), MAX);
    this.debrisMesh.castShadow = true;
    this.debrisMesh.frustumCulled = false;
    this.debrisMesh.count = 0;
    this.debris = [];
    this.debrisMesh.setColorAt(0, new THREE.Color());
    scene.add(this.debrisMesh);

    const decalPool = (map, size, max, opacity) => {
      const geo = new THREE.PlaneGeometry(size[0], size[1]);
      geo.rotateX(-Math.PI / 2);
      const mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({
        map, transparent: true, depthWrite: false, opacity, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6,
      }), max);
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.renderOrder = 1;
      scene.add(mesh);
      return { mesh, next: 0, max };
    };
    this.scorches = decalPool(scorchTexture(), [1, 1], 90, 0.85);
    this.tracks = decalPool(trackMarkTexture(), [0.62, 1.15], 2400, 0.55);

    this.ringGeo = new THREE.RingGeometry(0.72, 1, 48);
    this.ringGeo.rotateX(-Math.PI / 2);
    this.rings = [];
    this.shells = new Map();
    this.shellGeo = new THREE.CylinderGeometry(0.09, 0.02, 2.6, 6);
    this.shellGeo.rotateX(Math.PI / 2);
    this.strikes = [];
    this.dummy = new THREE.Object3D();
  }

  decal(pool, x, z, scale, yaw) {
    const d = this.dummy;
    const y = heightAt(x, z);
    const n = new THREE.Vector3(heightAt(x - 0.6, z) - heightAt(x + 0.6, z), 1.2, heightAt(x, z - 0.6) - heightAt(x, z + 0.6)).normalize();
    d.position.set(x, y + 0.045, z);
    d.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw));
    d.scale.setScalar(scale);
    d.updateMatrix();
    pool.mesh.setMatrixAt(pool.next, d.matrix);
    pool.next = (pool.next + 1) % pool.max;
    pool.mesh.count = Math.min(pool.max, pool.mesh.count + 1);
    pool.mesh.instanceMatrix.needsUpdate = true;
  }

  trackMark(x, z, yaw) {
    if (heightAt(x, z) > WATER_LEVEL) this.decal(this.tracks, x, z, 1, yaw);
  }

  flash(p, color, power, life, range = 40) {
    let slot = this.lights[0];
    for (const s of this.lights) if (s.t >= s.life) { slot = s; break; } else if (s.t / s.life > slot.t / slot.life) slot = s;
    slot.l.position.set(p.x, p.y + 0.5, p.z);
    slot.l.color.set(color);
    slot.l.distance = range;
    Object.assign(slot, { t: 0, life, power });
  }

  ring(p, size, life, color = 0xffe2b0, opacity = 0.55) {
    const mesh = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    mesh.position.set(p.x, p.y + 0.25, p.z);
    this.scene.add(mesh);
    this.rings.push({ mesh, t: 0, life, size, opacity });
  }

  chunks(p, count, color, speed = 9, size = 1) {
    const c = new THREE.Color(color);
    for (let i = 0; i < count; i++) {
      if (this.debris.length >= 420) this.debris.shift();
      const a = R(0, 6.28), s = R(0.25, 1) * speed;
      this.debris.push({
        x: p.x + R(-0.5, 0.5), y: p.y + R(0, 0.8), z: p.z + R(-0.5, 0.5),
        vx: Math.cos(a) * s, vy: R(0.4, 1.25) * speed, vz: Math.sin(a) * s,
        rx: R(0, 6), ry: R(0, 6), wx: R(-9, 9), wy: R(-9, 9),
        s: R(0.35, 1.3) * size, life: R(2.5, 5), c: c.clone().multiplyScalar(R(0.7, 1.2)),
      });
    }
  }

  addShake(p, amount) {
    const d = this.listener.distanceTo(p);
    this.shake = Math.min(1.4, this.shake + amount / (1 + (d / 18) ** 2));
  }

  muzzle(p, dir, size) {
    for (let i = 0; i < 14; i++) {
      const s = R(4, 30) * size;
      this.flames.add({
        x: p.x, y: p.y, z: p.z, vx: dir.x * s + R(-2, 2), vy: dir.y * s + R(-2, 2), vz: dir.z * s + R(-2, 2),
        life: R(0.06, 0.18), s0: R(0.5, 1.1) * size, s1: R(1.2, 2.3) * size, drag: 9, c0: [1, 0.92, 0.6], c1: [1, 0.3, 0.05], fadeIn: 0.005,
      });
    }
    this.fire.add({ x: p.x, y: p.y, z: p.z, life: 0.09, s0: 5 * size, s1: 6 * size, c0: [1, 0.75, 0.4], a: 0.9, fadeIn: 0.001 });
    for (let i = 0; i < 12; i++) {
      const s = R(2, 13);
      this.smoke.add({
        x: p.x, y: p.y, z: p.z, vx: dir.x * s + R(-1.5, 1.5), vy: dir.y * s + R(-0.5, 1.8), vz: dir.z * s + R(-1.5, 1.5),
        life: R(0.7, 1.8), s0: 0.6 * size, s1: R(2.2, 4) * size, drag: 3.2, grav: -0.4, a: 0.45, c0: [0.78, 0.74, 0.68], c1: [0.55, 0.55, 0.56],
      });
    }
    // stvol ostidagi chang
    const gy = heightAt(p.x, p.z);
    if (p.y - gy < 4)
      for (let i = 0; i < 10; i++) {
        const a = R(0, 6.28);
        this.smoke.add({ x: p.x, y: gy + 0.3, z: p.z, vx: Math.cos(a) * R(3, 9), vy: R(0, 1), vz: Math.sin(a) * R(3, 9), life: R(0.7, 1.4), s0: 0.8, s1: 3, drag: 3.5, a: 0.35, c0: [0.65, 0.55, 0.4] });
      }
    this.flash(p, 0xffb45a, 120 * size, 0.14, 30);
    this.addShake(p, 0.28 * size);
  }

  explosion(p, size = 1, shock = true) {
    for (let i = 0; i < 26 * size; i++) {
      const a = R(0, 6.28), e = R(-0.2, 1.4), s = R(1, 10) * size;
      this.flames.add({
        x: p.x, y: p.y + 0.3, z: p.z, vx: Math.cos(a) * Math.cos(e) * s, vy: Math.sin(e) * s, vz: Math.sin(a) * Math.cos(e) * s,
        life: R(0.2, 0.65), s0: R(0.9, 1.8) * size, s1: R(2.5, 4.2) * size, drag: 4.5, grav: -2, c0: [1, 0.82, 0.38], c1: [0.75, 0.12, 0.02], fadeIn: 0.01,
      });
    }
    this.fire.add({ x: p.x, y: p.y + 1, z: p.z, life: 0.22, s0: 7 * size, s1: 11 * size, c0: [1, 0.72, 0.38], fadeIn: 0.001 });
    for (let i = 0; i < 40 * size; i++) {
      this.fire.add({
        x: p.x, y: p.y + 0.4, z: p.z, vx: R(-15, 15), vy: R(2, 19), vz: R(-15, 15),
        life: R(0.35, 1.2), s0: 0.28, s1: 0.06, grav: 20, drag: 0.8, c0: [1, 0.8, 0.35], c1: [1, 0.3, 0.05],
      });
    }
    for (let i = 0; i < 20 * size; i++) {
      const g = R(0.1, 0.24);
      this.smoke.add({
        x: p.x + R(-1, 1) * size, y: p.y + R(0.2, 1.6), z: p.z + R(-1, 1) * size, vx: R(-4, 4) * size, vy: R(0.8, 6) * size, vz: R(-4, 4) * size,
        life: R(1.4, 3.8), s0: 1.2 * size, s1: R(3.5, 6.5) * size, drag: 2, grav: -0.5, a: 0.75, c0: [g + 0.08, g + 0.05, g], c1: [0.42, 0.42, 0.43], fadeIn: 0.12,
      });
    }
    this.flash(p, 0xff8a30, 320 * size, 0.45, 26 + size * 16);
    if (shock) this.ring(p, 6 * size, 0.35, 0xffe2b0, 0.35);
    this.addShake(p, 0.75 * size);
  }

  ground(p, size = 1) {
    if (p.y < WATER_LEVEL + 0.3) {
      for (let i = 0; i < 46 * size; i++)
        this.smoke.add({ x: p.x, y: WATER_LEVEL, z: p.z, vx: R(-4, 4), vy: R(3, 15) * size, vz: R(-4, 4), life: R(0.6, 1.5), s0: 0.4, s1: 1.8, grav: 16, drag: 0.7, a: 0.8, c0: [0.85, 0.93, 0.96] });
      this.ring({ x: p.x, y: WATER_LEVEL - 0.2, z: p.z }, 6 * size, 1.1, 0xbfe4ff, 0.4);
      return;
    }
    for (let i = 0; i < 24 * size; i++)
      this.smoke.add({ x: p.x, y: p.y + 0.2, z: p.z, vx: R(-5, 5), vy: R(1, 11) * size, vz: R(-5, 5), life: R(0.8, 2.2), s0: 0.7, s1: R(2, 4.5) * size, grav: 3.5, drag: 1.8, a: 0.8, c0: this.tone.soil[0], c1: this.tone.soil[1] });
    this.chunks(p, 12 * size, this.tone.chunk, 9, 0.7);
    this.decal(this.scorches, p.x, p.z, R(2.6, 3.6) * size, R(0, 6));
  }

  metalHit(p, n) {
    for (let i = 0; i < 34; i++)
      this.fire.add({
        x: p.x, y: p.y, z: p.z, vx: n.x * R(3, 18) + R(-7, 7), vy: n.y * R(3, 18) + R(-4, 9), vz: n.z * R(3, 18) + R(-7, 7),
        life: R(0.15, 0.7), s0: 0.3, s1: 0.04, grav: 18, drag: 1.5, c0: [1, 0.93, 0.65], c1: [1, 0.4, 0.05],
      });
    this.fire.add({ x: p.x, y: p.y, z: p.z, life: 0.12, s0: 3.5, s1: 4, c0: [1, 0.85, 0.55], fadeIn: 0.001 });
    this.flash(p, 0xffc070, 90, 0.18, 18);
  }

  dust(x, y, z, vx, vz, strength) {
    const water = y < WATER_LEVEL;
    this.smoke.add({
      x: x + R(-0.3, 0.3), y: water ? WATER_LEVEL + 0.15 : y + 0.25, z: z + R(-0.3, 0.3),
      vx: vx + R(-1, 1), vy: water ? R(1, 4) : R(0.2, 1.3), vz: vz + R(-1, 1),
      life: water ? R(0.4, 0.9) : R(0.9, 2.2), s0: 0.7, s1: R(2, 3.8), drag: 1.8, grav: water ? 9 : -0.15,
      a: strength * (water ? 0.65 : 0.34), c0: water ? [0.85, 0.92, 0.95] : this.tone.dust,
    });
  }

  exhaust(p, power) {
    this.smoke.add({
      x: p.x, y: p.y, z: p.z, vx: R(-0.4, 0.4), vy: R(0.8, 1.8), vz: R(-0.4, 0.4), life: R(0.6, 1.4), s0: 0.25, s1: 1.2 + power,
      drag: 1, grav: -0.3, a: 0.16 + power * 0.3, c0: [0.18, 0.17, 0.16], c1: [0.5, 0.5, 0.5],
    });
  }

  boostFlame(p) {
    this.flames.add({ x: p.x, y: p.y, z: p.z, vx: R(-0.6, 0.6), vy: R(0, 1), vz: R(-0.6, 0.6), life: R(0.08, 0.22), s0: 0.65, s1: 0.2, c0: [0.55, 0.75, 1], c1: [1, 0.35, 0.05] });
  }

  burn(p, intensity) {
    if (Math.random() < 0.75 * intensity)
      this.flames.add({ x: p.x + R(-0.8, 0.8), y: p.y + R(-0.2, 0.4), z: p.z + R(-0.8, 0.8), vy: R(1.2, 3), life: R(0.25, 0.65), s0: R(0.7, 1.4) * intensity, s1: 0.4, c0: [1, 0.7, 0.2], c1: [0.8, 0.15, 0.02], a: 0.85 });
    if (Math.random() < 0.3)
      this.smoke.add({ x: p.x + R(-0.5, 0.5), y: p.y + 0.8, z: p.z + R(-0.5, 0.5), vx: R(0.3, 1.5), vy: R(2, 3.6), vz: R(-0.4, 0.7), life: R(2, 4.5), s0: 0.8, s1: R(3, 5.5), drag: 0.35, a: 0.55 * intensity, c0: [0.09, 0.08, 0.075], c1: [0.38, 0.38, 0.39], fadeIn: 0.2 });
  }

  smokeScreen(x, z, dur) {
    const y = heightAt(x, z);
    const rad = ABILITY.smoke.radius;
    for (let i = 0; i < 95; i++) {
      const a = R(0, 6.28), r = Math.sqrt(Math.random()) * rad * 0.9;
      this.smoke.add({
        x: x + Math.cos(a) * r * 0.35, y: y + R(0.4, 3.8), z: z + Math.sin(a) * r * 0.35,
        vx: Math.cos(a) * r * 1.5, vy: R(0, 0.35), vz: Math.sin(a) * r * 1.5, drag: 1.5,
        life: dur * R(0.95, 1.35), s0: 1.5, s1: R(5.5, 8.5), a: 0.9, fadeIn: 0.7, c0: [0.82, 0.84, 0.86], c1: [0.62, 0.64, 0.67], spin: R(-0.18, 0.18),
      });
    }
  }

  pickup(x, z, color) {
    const c = new THREE.Color(color), y = heightAt(x, z);
    for (let i = 0; i < 40; i++)
      this.fire.add({ x: x + R(-1.5, 1.5), y: y + R(0, 2), z: z + R(-1.5, 1.5), vy: R(2, 8), life: R(0.5, 1.3), s0: 0.5, s1: 0.1, c0: [c.r, c.g, c.b] });
    this.ring({ x, y, z }, 6, 0.6, color, 0.8);
  }

  addShell(id, p, v, team, he) {
    const color = he ? 0xffa030 : team === 0 ? 0xffc39a : 0xbfe0ff;
    const mesh = new THREE.Mesh(this.shellGeo, new THREE.MeshBasicMaterial({ color }));
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glow, color, blending: THREE.AdditiveBlending, depthWrite: false }));
    halo.scale.setScalar(he ? 1.8 : 1.3);
    halo.position.z = 1;
    mesh.add(halo);
    mesh.position.set(p.x, p.y, p.z);
    this.scene.add(mesh);
    this.shells.set(id, { mesh, p: { ...p }, v: { ...v }, age: 0, hidden: false });
  }

  removeShell(id) {
    const s = this.shells.get(id);
    if (!s) return;
    this.scene.remove(s.mesh);
    s.mesh.material.dispose();
    s.mesh.children[0].material.dispose();
    this.shells.delete(id);
  }

  airstrike(x, z, delay, team) {
    const y = heightAt(x, z);
    const mat = new THREE.MeshBasicMaterial({ color: TEAMS[team].color, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.position.set(x, y + 0.5, z);
    this.scene.add(mesh);
    this.strikes.push({ mesh, x, y, z, t: 0, delay });
  }

  clear() {
    this.debris.length = 0;
    this.scorches.mesh.count = this.tracks.mesh.count = 0;
    this.scorches.next = this.tracks.next = 0;
    for (const id of [...this.shells.keys()]) this.removeShell(id);
  }

  update(dt, stepShellVisual) {
    for (const s of this.shells.values()) {
      s.age += dt;
      if (!s.hidden) stepShellVisual(s, dt);
      s.mesh.visible = !s.hidden;
      if (!s.hidden) {
        s.mesh.position.set(s.p.x, s.p.y, s.p.z);
        s.mesh.lookAt(s.p.x + s.v.x, s.p.y + s.v.y, s.p.z + s.v.z);
        const puffs = Math.min(14, Math.max(3, Math.ceil(Math.hypot(s.v.x, s.v.y, s.v.z) * dt / 1.4)));
        for (let k = 0; k < puffs; k++) {
          const b = (k / puffs) * dt;
          this.smoke.add({ x: s.p.x - s.v.x * b, y: s.p.y - s.v.y * b, z: s.p.z - s.v.z * b, life: 0.55, s0: 0.22, s1: 0.8, a: 0.26, c0: [0.85, 0.85, 0.85] });
        }
      }
    }
    for (const [id, s] of this.shells) if (s.age > 7) this.removeShell(id);

    for (const s of this.strikes) {
      s.t += dt;
      const k = Math.min(1, s.t / s.delay);
      s.mesh.scale.setScalar(ABILITY.airstrike.spread * (1.35 - 0.35 * k));
      s.mesh.material.opacity = (0.45 + 0.4 * Math.sin(s.t * 18)) * (s.t > s.delay + 1.3 ? 0 : 1);
      // tushayotgan bombalar
      if (s.t > s.delay - 0.9 && s.t < s.delay + 1 && Math.random() < dt * 14)
        this.fire.add({ x: s.x + R(-12, 12), y: s.y + 55, z: s.z + R(-12, 12), vy: -70, life: 0.75, s0: 1.4, s1: 1, c0: [1, 0.7, 0.35], drag: 0 });
      if (s.t > s.delay + 2) { this.scene.remove(s.mesh); s.mesh.material.dispose(); s.done = true; }
    }
    this.strikes = this.strikes.filter((s) => !s.done);

    for (const r of this.rings) {
      r.t += dt;
      const k = r.t / r.life;
      r.mesh.scale.setScalar(Math.max(0.01, r.size * Math.sqrt(k)));
      r.mesh.material.opacity = r.opacity * Math.max(0, 1 - k);
      if (k >= 1) { this.scene.remove(r.mesh); r.mesh.material.dispose(); }
    }
    this.rings = this.rings.filter((r) => r.t < r.life);

    for (const s of this.lights) {
      s.t += dt;
      s.l.intensity = s.t < s.life ? s.power * (1 - s.t / s.life) ** 2 : 0;
    }

    let n = 0;
    this.debris = this.debris.filter((d) => (d.life -= dt) > 0);
    for (const d of this.debris) {
      d.vy -= 22 * dt;
      d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
      const gy = heightAt(d.x, d.z) + 0.08;
      if (d.y < gy) {
        d.y = gy;
        d.vy = Math.abs(d.vy) > 3 ? -d.vy * 0.32 : 0;
        d.vx *= 0.65; d.vz *= 0.65; d.wx *= 0.5; d.wy *= 0.5;
      }
      d.rx += d.wx * dt; d.ry += d.wy * dt;
      this.dummy.position.set(d.x, d.y, d.z);
      this.dummy.rotation.set(d.rx, d.ry, 0);
      this.dummy.scale.setScalar(d.s * Math.min(1, d.life * 2));
      this.dummy.updateMatrix();
      this.debrisMesh.setMatrixAt(n, this.dummy.matrix);
      this.debrisMesh.setColorAt(n, d.c);
      n++;
    }
    this.debrisMesh.count = n;
    this.debrisMesh.instanceMatrix.needsUpdate = true;
    if (this.debrisMesh.instanceColor) this.debrisMesh.instanceColor.needsUpdate = true;

    this.smoke.update(dt);
    this.fire.update(dt);
    this.flames.update(dt);
    this.shake = Math.max(0, this.shake - dt * 2.6);
  }

  setPointScale(v) {
    this.smoke.material.uniforms.scale.value = this.fire.material.uniforms.scale.value = this.flames.material.uniforms.scale.value = v;
  }
}
