// Osmon, yorug'lik, relyef, suv, maysa va uzoq tog'lar (har bir xarita uslubi STYLES da)
import * as THREE from 'three';
import { heightAt, roadZ, riverDist, fbm, noise2, mulberry32, BASES, GRID_HALF } from '/shared/map.js';
import { WATER_LEVEL, smoothstep, MAP_HALF } from '/shared/constants.js';
import { groundTextures } from './textures.js';

export const SUN_DIR = new THREE.Vector3(-0.45, 0.62, 0.64).normalize();
export const FOG_COLOR = new THREE.Color(0xb9c9d6);
export const timeUniform = { value: 0 };

// Xaritaga xos yorug'lik, osmon va tuman sozlamalari
export const STYLES = {
  valley: {
    fog: 0xb9c9d6, fogDensity: 0.0033, sunDir: [-0.45, 0.62, 0.64], sunColor: 0xffe6bd, sunPower: 3.1,
    hemi: [0xbcd6ff, 0x5a4a30, 0.75], envGround: 0x4c4a33, envIntensity: 0.55, exposure: 0.95,
    sky: { mid: [0.30, 0.52, 0.80], zenith: [0.09, 0.22, 0.48], glow: [1.0, 0.72, 0.42], cloud: [0.5, 0.78], halo: 0.28, band: 0.22 },
    water: { shallow: [0.16, 0.28, 0.22], deep: [0.015, 0.085, 0.10], sky: 0x7f9fc0, foam: [0.85, 0.9, 0.9] },
    ambient: 0.015,
  },
  desert: {
    fog: 0xe0c9a0, fogDensity: 0.0029, sunDir: [-0.36, 0.52, 0.77], sunColor: 0xffd49a, sunPower: 3.7,
    hemi: [0xd8e6ff, 0x9a7440, 0.8], envGround: 0x9b7a4a, envIntensity: 0.62, exposure: 1.02,
    sky: { mid: [0.50, 0.66, 0.86], zenith: [0.12, 0.29, 0.62], glow: [1.0, 0.8, 0.5], cloud: [0.72, 0.92], halo: 0.42, band: 0.36 },
    water: { shallow: [0.12, 0.5, 0.46], deep: [0.01, 0.2, 0.26], sky: 0xa9c6d4, foam: [0.93, 0.92, 0.84] },
    ambient: 0.03,
  },
};

export const NOISE_GLSL = /* glsl */`
float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
float fb(vec2 p){ float a=0.5,s=0.0; for(int i=0;i<5;i++){ s+=a*vn(p); p=p*2.03+vec2(7.1,3.7); a*=0.5; } return s; }
`;

const SKY = {
  sunDir: { value: SUN_DIR }, time: timeUniform, horizon: { value: FOG_COLOR },
  midC: { value: new THREE.Color() }, zenithC: { value: new THREE.Color() }, glowC: { value: new THREE.Color() },
  cloud: { value: new THREE.Vector2() }, halo: { value: 0.28 }, band: { value: 0.22 },
};

function skyMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: SKY,
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: /* glsl */`
      uniform vec3 sunDir, horizon, midC, zenithC, glowC; uniform vec2 cloud; uniform float time, halo, band; varying vec3 vDir;
      ${NOISE_GLSL}
      void main(){
        vec3 d = normalize(vDir);
        float y = max(d.y, 0.0);
        vec3 col = mix(horizon, midC, smoothstep(0.0,band,y));
        col = mix(col, zenithC, smoothstep(0.2,0.85,y));
        float s = max(dot(d, sunDir), 0.0);
        col += glowC*pow(s,8.0)*halo + vec3(1.0,0.9,0.7)*pow(s,90.0)*0.5;
        col += vec3(1.0,0.93,0.78)*smoothstep(0.99955,0.99975,s)*7.0;
        if (d.y > 0.0) {
          vec2 uv = d.xz/(d.y+0.16)*1.5 + vec2(time*0.006, time*0.002);
          float c = fb(uv + fb(uv*1.7)*0.9);
          float cover = smoothstep(cloud.x,cloud.y,c)*smoothstep(0.015,0.16,d.y);
          float shade = smoothstep(0.55,0.95,fb(uv+sunDir.xz*0.12+fb(uv*1.7)*0.9));
          vec3 cc = mix(vec3(1.08,1.04,0.99), vec3(0.58,0.64,0.74), shade) + glowC*pow(s,6.0)*0.35;
          col = mix(col, cc, cover*0.92);
        }
        gl_FragColor = vec4(col,1.0);
      }`,
  });
}

export function buildSky(scene, renderer) {
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 20), skyMaterial());
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  scene.add(sky);
  scene.fog = new THREE.FogExp2(FOG_COLOR, 0.0033);

  const sun = new THREE.DirectionalLight(0xffe6bd, 3.1);
  sun.castShadow = true;
  sun.shadow.camera.near = 20;
  sun.shadow.camera.far = 320;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.05;
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(0xbcd6ff, 0x5a4a30, 0.75);
  scene.add(hemi);
  const env = { scene, renderer, sky, sun, hemi, cache: new Map() };
  applyStyle(env, 'valley');
  return env;
}

// Osmon, tuman, quyosh va atrof-muhit yoritishini tanlangan xarita uslubiga o'tkazadi
export function applyStyle(env, id) {
  const st = STYLES[id] || STYLES.valley;
  const k = st.sky;
  SKY.midC.value.setRGB(...k.mid);
  SKY.zenithC.value.setRGB(...k.zenith);
  SKY.glowC.value.setRGB(...k.glow);
  SKY.cloud.value.set(...k.cloud);
  SKY.halo.value = k.halo;
  SKY.band.value = k.band;
  FOG_COLOR.set(st.fog);
  SUN_DIR.set(...st.sunDir).normalize();
  env.scene.fog.density = st.fogDensity;
  env.sun.color.set(st.sunColor);
  env.sun.intensity = st.sunPower;
  env.hemi.color.set(st.hemi[0]);
  env.hemi.groundColor.set(st.hemi[1]);
  env.hemi.intensity = st.hemi[2];
  env.renderer.toneMappingExposure = st.exposure;
  if (!env.cache.has(id)) {
    const envScene = new THREE.Scene();
    envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 20), skyMaterial()));
    const ground = new THREE.Mesh(new THREE.CircleGeometry(49, 24), new THREE.MeshBasicMaterial({ color: st.envGround }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -3;
    envScene.add(ground);
    const pm = new THREE.PMREMGenerator(env.renderer);
    env.cache.set(id, pm.fromScene(envScene, 0, 0.1, 100).texture);
    pm.dispose();
  }
  env.scene.environment = env.cache.get(id);
  env.scene.environmentIntensity = st.envIntensity;
  return st;
}

export function setShadowQuality(sun, size, extent) {
  sun.shadow.mapSize.set(size, size);
  const c = sun.shadow.camera;
  c.left = c.bottom = -extent;
  c.right = c.top = extent;
  c.updateProjectionMatrix();
  sun.shadow.map?.dispose();
  sun.shadow.map = null;
}

// soya maydoni kameraga ergashadi (teksel to'riga yopishtirib, titramasligi uchun)
export function followSun(sun, focus) {
  const texel = (sun.shadow.camera.right * 2) / sun.shadow.mapSize.x;
  const x = Math.round(focus.x / texel) * texel, z = Math.round(focus.z / texel) * texel;
  sun.target.position.set(x, 0, z);
  sun.position.set(x, 0, z).addScaledVector(SUN_DIR, 150);
}

export function splatAt(x, z, slope) {
  const wob = (noise2(x * 0.35, z * 0.35) - 0.5) * 2.4;
  let dirt = 1 - smoothstep(3.2, 6.2, Math.abs(z - roadZ(x)) + wob);
  dirt = Math.max(dirt, smoothstep(0.6, 0.74, fbm(x / 19 + 40, z / 19 + 7, 3)) * 0.85);
  dirt = Math.max(dirt, 1 - smoothstep(9, 13, riverDist(x, z) + wob));
  for (const b of BASES) dirt = Math.max(dirt, 1 - smoothstep(18, 30, Math.hypot(x - b.x, z - b.z) + wob * 2));
  const rock = smoothstep(0.42, 0.75, slope + wob * 0.04);
  const cobble = 1 - smoothstep(17, 22, Math.hypot(x, z) + wob * 1.5);
  return [dirt, rock, cobble];
}

// Relyef to'ri: balandlik va qoplama aralashmasi (splat) vertekslarga yoziladi
export function terrainGeometry(splatFn) {
  const size = GRID_HALF * 2, seg = 370;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)));
  geo.computeVertexNormals();
  const splat = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++)
    splat.set(splatFn(pos.getX(i), pos.getZ(i), 1 - geo.attributes.normal.getY(i) ** 3), i * 3);
  geo.setAttribute('splat', new THREE.BufferAttribute(splat, 3));
  return geo;
}

export function buildTerrain(scene) {
  const tex = groundTextures();
  const size = GRID_HALF * 2;
  const geo = terrainGeometry(splatAt);
  tex.detailNormal.repeat.set(size / 5, size / 5);
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.96, metalness: 0, normalMap: tex.detailNormal, normalScale: new THREE.Vector2(0.65, 0.65) });
  mat.envMapIntensity = 0.5;
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, {
      tGrass: { value: tex.grass }, tDirt: { value: tex.dirt }, tRock: { value: tex.rock }, tCobble: { value: tex.cobble },
    });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 splat; varying vec3 vSplat; varying vec3 vW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSplat = splat; vW = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D tGrass, tDirt, tRock, tCobble; varying vec3 vSplat; varying vec3 vW;
        ${NOISE_GLSL}
        vec3 layer(sampler2D t, vec2 uv){ return mix(texture2D(t, uv).rgb, texture2D(t, uv*0.231+0.37).rgb, 0.42); }`)
      .replace('#include <map_fragment>', `
        vec2 wp = vW.xz;
        vec3 grass = layer(tGrass, wp/6.0);
        grass *= mix(vec3(0.82,0.95,0.78), vec3(1.28,1.13,0.82), smoothstep(0.3,0.72,fb(wp/31.0)));
        vec3 dirt = layer(tDirt, wp/5.0);
        float br = (texture2D(tDirt, wp/2.3).r - 0.3);
        vec3 col = mix(grass, dirt, smoothstep(0.25,0.75, vSplat.x + br*vSplat.x*(1.0-vSplat.x)*4.0));
        col = mix(col, layer(tCobble, wp/7.0), smoothstep(0.3,0.7, vSplat.z + br*0.5*vSplat.z));
        vec3 rock = mix(layer(tRock, vec2(wp.x+wp.y, vW.y*1.7)/11.0), layer(tRock, wp/9.0), 0.35);
        col = mix(col, rock, vSplat.y);
        col = mix(col, vec3(0.72,0.76,0.82), smoothstep(24.0,34.0, vW.y + fb(wp/9.0)*8.0) * (1.0-vSplat.y*0.6));
        col *= 0.88 + 0.24*fb(wp/9.0);
        col *= mix(0.55, 1.0, smoothstep(${(WATER_LEVEL - 0.1).toFixed(2)}, ${(WATER_LEVEL + 0.75).toFixed(2)}, vW.y));
        diffuseColor.rgb *= col;`);
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

export function buildWater(scene, pal = STYLES.valley.water) {
  const n = GRID_HALF * 2 + 1;
  const data = new Uint8Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++)
      data[j * n + i] = Math.max(0, Math.min(255, ((WATER_LEVEL - heightAt(i - GRID_HALF, j - GRID_HALF)) / 2 + 0.25) * 204));
  const depth = new THREE.DataTexture(data, n, n, THREE.RedFormat);
  depth.magFilter = depth.minFilter = THREE.LinearFilter;
  depth.needsUpdate = true;

  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog]),
    vertexShader: `#include <fog_pars_vertex>
      varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz;
      vec4 mvPosition = viewMatrix*w; gl_Position = projectionMatrix*mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D depthMap; uniform float time; uniform vec3 sunDir, sky, shallowC, deepC, foamC; varying vec3 vW;
      #include <fog_pars_fragment>
      ${NOISE_GLSL}
      float wave(vec2 p){ return vn(p*0.55+vec2(time*0.5,time*0.2))*0.6 + vn(p*1.4-vec2(time*0.3,time*0.7))*0.3 + vn(p*3.3+vec2(time,-time))*0.1; }
      void main(){
        float dp = texture2D(depthMap, (vW.xz + ${GRID_HALF}.5)/${n}.0).r*1.25 - 0.25;
        if (dp < 0.0) discard;
        float e = 0.18;
        vec3 N = normalize(vec3(wave(vW.xz-vec2(e,0))-wave(vW.xz+vec2(e,0)), 0.75, wave(vW.xz-vec2(0,e))-wave(vW.xz+vec2(0,e))));
        vec3 V = normalize(cameraPosition - vW);
        float fres = 0.06 + 0.94*pow(1.0-max(dot(N,V),0.0), 4.0);
        float d = clamp(dp*1.6,0.0,1.0);
        vec3 col = mix(shallowC, deepC, d);
        col = mix(col, sky, fres);
        col += vec3(1.0,0.9,0.7)*pow(max(dot(reflect(-sunDir,N),V),0.0), 160.0)*3.0;
        float foam = smoothstep(0.16,0.0,dp - vn(vW.xz*1.7+time*0.7)*0.09);
        col = mix(col, foamC, foam*0.65);
        gl_FragColor = vec4(col, clamp(0.45 + d*0.4 + fres*0.4 + foam, 0.0, 0.96));
        #include <fog_fragment>
      }`,
  });
  mat.uniforms.depthMap = { value: depth };
  mat.uniforms.time = timeUniform;
  mat.uniforms.sunDir = { value: SUN_DIR };
  mat.uniforms.sky = { value: new THREE.Color(pal.sky) };
  mat.uniforms.shallowC = { value: new THREE.Color(...pal.shallow) };
  mat.uniforms.deepC = { value: new THREE.Color(...pal.deep) };
  mat.uniforms.foamC = { value: new THREE.Color(...pal.foam) };
  const water = new THREE.Mesh(new THREE.PlaneGeometry(GRID_HALF * 2, GRID_HALF * 2), mat);
  water.rotation.x = -Math.PI / 2;
  water.position.y = WATER_LEVEL;
  scene.add(water);
  return water;
}

export function addWind(material, strength, heightScale = 1) {
  material.onBeforeCompile = (s) => {
    s.uniforms.time = timeUniform;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float time;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec2 ip = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
        #else
          vec2 ip = vec2(0.0);
        #endif
        float w = max(position.y, 0.0) * ${heightScale.toFixed(3)};
        float ph = time*1.7 + ip.x*0.13 + ip.y*0.17;
        transformed.x += (sin(ph) + 0.4*sin(ph*2.7 + position.z*2.0)) * w * ${strength.toFixed(3)};
        transformed.z += cos(ph*0.8) * w * ${(strength * 0.6).toFixed(3)};`);
  };
  return material;
}

function grassGeometry(lowHex = 0x3c5418, highHex = 0xa9b85a) {
  const rng = mulberry32(5);
  const pos = [], col = [], nor = [];
  const low = new THREE.Color(lowHex), high = new THREE.Color(highHex);
  for (let b = 0; b < 9; b++) {
    const x = (rng() - 0.5) * 1.1, z = (rng() - 0.5) * 1.1, a = rng() * 6.28;
    const h = 0.3 + rng() * 0.42, w = 0.045 + rng() * 0.035;
    const dx = Math.cos(a) * w, dz = Math.sin(a) * w;
    const tx = x + (rng() - 0.5) * 0.28, tz = z + (rng() - 0.5) * 0.28;
    pos.push(x - dx, 0, z - dz, x + dx, 0, z + dz, tx, h, tz);
    for (const c of [low, low, high]) col.push(c.r, c.g, c.b);
    for (let k = 0; k < 3; k++) nor.push(0, 1, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

// opts: low/high (rang), splat (qoplama funksiyasi), perChunk (zichlik), keep (qoldirish ehtimoli), tint (RGB ko'paytirgich)
export function buildGrass(scene, world, opts = {}) {
  const { low = 0x3c5418, high = 0xa9b85a, splat: splatFn = splatAt, perChunk = 520, keep = 1, tint = [0.85, 0.95, 0.85] } = opts;
  const geo = grassGeometry(low, high);
  const mat = addWind(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 0.16, 1);
  const rng = mulberry32(31);
  const CELL = 40, chunks = [];
  const dummy = new THREE.Object3D(), color = new THREE.Color();
  for (let cx = -MAP_HALF - 12; cx < MAP_HALF + 12; cx += CELL)
    for (let cz = -MAP_HALF - 12; cz < MAP_HALF + 12; cz += CELL) {
      const list = [];
      for (let i = 0; i < perChunk; i++) {
        const x = cx + rng() * CELL, z = cz + rng() * CELL;
        if (keep < 1 && rng() > keep) continue;
        const y = heightAt(x, z);
        if (y < WATER_LEVEL + 0.35) continue;
        const slope = Math.abs(heightAt(x + 1, z) - y) + Math.abs(heightAt(x, z + 1) - y);
        const [dirt, rock, cobble] = splatFn(x, z, Math.min(1, slope * 0.5));
        if (dirt > 0.35 || rock > 0.3 || cobble > 0.2 || slope > 0.9) continue;
        const inHouse = [...world.query(x - 1, z - 1, x + 1, z + 1)]
          .some((o) => o.type === 'house' && Math.hypot(o.x - x, o.z - z) < o.bound);
        if (!inHouse) list.push([x, y, z]);
      }
      if (!list.length) continue;
      const mesh = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach(([x, y, z], i) => {
        dummy.position.set(x, y - 0.04, z);
        dummy.rotation.set(0, rng() * 6.28, 0);
        dummy.scale.setScalar(0.65 + rng() * 0.8 + smoothstep(0.55, 0.75, fbm(x / 14, z / 14, 3)) * 0.7);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        const k = fbm(x / 31, z / 31, 3);
        mesh.setColorAt(i, color.setRGB(tint[0] + k * 0.55, tint[1] + k * 0.25, tint[2]));
      });
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      scene.add(mesh);
      chunks.push({ mesh, x: cx + CELL / 2, z: cz + CELL / 2, full: list.length });
    }
  const state = { range: 110, density: 1 };
  return {
    state,
    update(cam) {
      for (const c of chunks) {
        const d = Math.hypot(c.x - cam.x, c.z - cam.z);
        c.mesh.visible = d < state.range;
        c.mesh.count = Math.floor(c.full * state.density * (d > state.range * 0.65 ? 0.5 : 1));
      }
    },
  };
}

export function buildMountains(scene, opts = {}) {
  const { rings = [[330, 62, 0x5f7488, 3], [430, 105, 0x7c93aa, 9]], snow = true, mesa = false } = opts;
  const meshes = [];
  for (const [radius, tall, color, seed] of rings) {
    const seg = 220, rows = 10;
    const geo = new THREE.CylinderGeometry(radius, radius, 1, seg, rows, true);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const base = new THREE.Color(color), snowCol = new THREE.Color(0xe4ecf5), c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const a = Math.atan2(pos.getZ(i), pos.getX(i));
      const t = pos.getY(i) + 0.5;
      const ridge = mesa ? fbm(Math.cos(a) * 2.6 + seed, Math.sin(a) * 2.6 + seed, 3) : fbm(Math.cos(a) * 6 + seed, Math.sin(a) * 6 + seed, 5);
      // mesa: tekis tepali va tik yonbag'irli qatlamli qoyalar
      const peak = mesa ? tall * (0.32 + 0.95 * smoothstep(0.4, 0.46, ridge)) * (0.94 + fbm(a * 5 + seed, 3, 2) * 0.12) : tall * Math.pow(ridge, 1.6) * 2.1;
      const r = radius + (1 - t) * -60 + (fbm(a * 30, t * 7 + seed, 3) - 0.5) * 22 * t;
      const tt = mesa ? Math.min(1, Math.round(t * 5 + (fbm(a * 9 + seed, 1, 2) - 0.5) * 0.6) / 5 * 0.55 + t * 0.45) : t;
      const y = -4 + tt * peak;
      pos.setXYZ(i, Math.cos(a) * r, y, Math.sin(a) * r);
      c.copy(base).multiplyScalar(0.75 + fbm(a * 55, t * 16, 3) * 0.5);
      if (mesa) c.multiplyScalar(0.8 + 0.2 * Math.sin(y * 0.85 + fbm(a * 40, t * 5, 2) * 5));
      else if (snow) c.lerp(snowCol, smoothstep(tall * 0.72, tall * 0.95, y + fbm(a * 70, t * 9, 3) * 18));
      c.lerp(FOG_COLOR, (1 - t) * 0.65 + (seed > 5 ? 0.25 : 0.08));
      colors.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false }));
    scene.add(mesh);
    meshes.push(mesh);
  }
  return meshes;
}
