// Qizilqum cho'li: qum, yorilgan loy, shag'al, qumtosh qatlamlari va qadimiy tosh yotqizma
import * as THREE from 'three';
import { roadZ, riverDist, fbm, noise2, BASES, GRID_HALF, OASES } from '/shared/map.js';
import { smoothstep } from '/shared/constants.js';
import { desertTextures } from './textures.js';
import { NOISE_GLSL, terrainGeometry } from './environment.js';

// [loy/qattiq tuproq, qoya, tosh yotqizma]: butun relyef shu uch qiymat bilan bo'yaladi, qolgani qum
export function desertSplat(x, z, slope) {
  const wob = (noise2(x * 0.3, z * 0.3) - 0.5) * 2.6;
  let clay = 1 - smoothstep(3.0, 6.0, Math.abs(z - roadZ(x)) + wob);           // karvon yo'li
  clay = Math.max(clay, 1 - smoothstep(7, 13, riverDist(x, z) + wob));          // quruq o'zan
  clay = Math.max(clay, smoothstep(0.64, 0.78, fbm(x / 23 + 11, z / 23 + 31, 3)) * 0.8); // taqir dog'lari
  for (const b of BASES) clay = Math.max(clay, 1 - smoothstep(17, 29, Math.hypot(x - b.x, z - b.z) + wob * 2));
  for (const [ox, oz, r] of [...OASES, ...OASES.map(([a, b, c]) => [-a, -b, c])])
    clay = Math.max(clay, 1 - smoothstep(r * 1.1, r * 2.1, Math.hypot(x - ox, z - oz) + wob));
  const rock = smoothstep(0.34, 0.66, slope + wob * 0.04);
  const flag = 1 - smoothstep(16, 22, Math.hypot(x, z) + wob * 1.5);
  return [clay, rock, flag];
}

export function buildDesertTerrain(scene) {
  const tex = desertTextures();
  const size = GRID_HALF * 2;
  const geo = terrainGeometry(desertSplat);
  tex.detailNormal.repeat.set(size / 4, size / 4);
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.98, metalness: 0, normalMap: tex.detailNormal, normalScale: new THREE.Vector2(0.55, 0.55) });
  mat.envMapIntensity = 0.55;
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { tSand: { value: tex.sand }, tClay: { value: tex.clay }, tGravel: { value: tex.gravel }, tRock: { value: tex.rock }, tFlag: { value: tex.flag } });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 splat; varying vec3 vSplat; varying vec3 vW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSplat = splat; vW = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D tSand, tClay, tGravel, tRock, tFlag; varying vec3 vSplat; varying vec3 vW;
        ${NOISE_GLSL}
        vec3 layer(sampler2D t, vec2 uv){ return mix(texture2D(t, uv).rgb, texture2D(t, uv*0.217+0.41).rgb, 0.4); }`)
      .replace('#include <map_fragment>', `
        vec2 wp = vW.xz;
        // qum: katta masshtabda rang siljishi va shamol hosil qilgan mayda to'lqinlar
        vec3 sand = layer(tSand, wp/7.0);
        sand *= mix(vec3(0.9,0.86,0.82), vec3(1.1,1.06,0.98), smoothstep(0.3,0.7,fb(wp/47.0)));
        vec2 wd = vec2(0.814, 0.581);
        float rip = 0.5 + 0.5*sin(dot(wp, wd)*3.3 + fb(wp/5.5)*7.5);
        sand *= 0.92 + 0.15*rip*(0.35 + 0.65*smoothstep(0.2,0.8,fb(wp/19.0+vec2(3.0,8.0))));
        // shag'alli tekis yerlar
        vec3 gravel = layer(tGravel, wp/4.5);
        vec3 col = mix(sand, gravel, smoothstep(0.56,0.72, fb(wp/29.0+vec2(5.0,9.0)))*0.9);
        // yorilgan loy va zichlangan yo'l
        vec3 cl = mix(texture2D(tClay, wp/14.0).rgb, texture2D(tClay, wp/5.3+0.37).rgb, 0.28);
        cl = mix(cl, vec3(0.8, 0.64, 0.45), 0.3) * 1.04;
        float br = cl.r - 0.55;
        col = mix(col, cl, smoothstep(0.25,0.75, vSplat.x + br*vSplat.x*(1.0-vSplat.x)*3.0));
        // qadimiy tosh yotqizma
        col = mix(col, layer(tFlag, wp/8.0), smoothstep(0.3,0.7, vSplat.z + br*0.4*vSplat.z));
        // qumtosh qatlamlari: balandlik bo'yicha chiziqlar
        vec3 rock = layer(tRock, vec2((wp.x+wp.y)/19.0, vW.y/7.5 + fb(wp/13.0)*0.12));
        col = mix(col, rock, vSplat.y);
        // voha atrofidagi tuz qobig'i va ho'l qum
        float shore = smoothstep(-1.3,-1.05, vW.y) * (1.0 - smoothstep(-0.95,-0.7, vW.y));
        col = mix(col, vec3(0.9,0.87,0.78), shore*0.55);
        col *= mix(0.5, 1.0, smoothstep(-1.5,-0.9, vW.y));
        col *= 0.92 + 0.16*fb(wp/9.0);
        diffuseColor.rgb *= col;`);
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}
