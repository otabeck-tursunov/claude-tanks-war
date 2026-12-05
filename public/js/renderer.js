// Render quvuri: HDR → bloom → tone mapping → rang korreksiyasi
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const Grade = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, damage: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float time, damage; varying vec2 vUv;
    void main(){
      vec2 d = vUv-0.5;
      float edge = dot(d,d);
      vec2 off = d*edge*(0.006 + damage*0.03);
      vec3 c = vec3(texture2D(tDiffuse,vUv-off).r, texture2D(tDiffuse,vUv).g, texture2D(tDiffuse,vUv+off).b);
      float l = dot(c, vec3(0.299,0.587,0.114));
      c = mix(vec3(l), c, 1.12 - damage*0.9);
      c = (c-0.5)*1.06+0.5;
      c *= mix(vec3(0.96,0.99,1.06), vec3(1.05,1.01,0.95), smoothstep(0.15,0.8,l));
      c *= 1.0 - edge*0.38;
      c += (fract(sin(dot(vUv*vec2(1287.0,731.0)+fract(time), vec2(12.9898,78.233)))*43758.5453)-0.5)*0.018;
      gl_FragColor = vec4(c,1.0);
    }`,
};

export const QUALITY = {
  low: { dpr: 0.85, shadows: 1024, extent: 55, post: false, samples: 0, grass: 0.3, range: 65 },
  medium: { dpr: 1, shadows: 2048, extent: 65, post: true, samples: 2, grass: 0.65, range: 90 },
  high: { dpr: 1.35, shadows: 2048, extent: 65, post: true, samples: 4, grass: 1, range: 125 },
};

export function createRenderer(canvas, scene, camera) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  let composer = null, grade = null, q = QUALITY.high;

  function build() {
    composer?.dispose();
    composer = null;
    if (!q.post) return;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: q.samples });
    composer = new EffectComposer(renderer, target);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.42, 0.5, 0.92));
    composer.addPass(new OutputPass());
    grade = new ShaderPass(Grade);
    composer.addPass(grade);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(innerWidth, innerHeight);
  }

  return {
    renderer,
    resize() {
      renderer.setPixelRatio(Math.min(devicePixelRatio, q.dpr));
      renderer.setSize(innerWidth, innerHeight, false);
      camera.aspect = innerWidth / innerHeight;
      camera.updateProjectionMatrix();
      build();
    },
    setQuality(name) {
      q = QUALITY[name] || QUALITY.high;
      this.resize();
      return q;
    },
    render(time, damage) {
      if (!composer) return renderer.render(scene, camera);
      grade.uniforms.time.value = time;
      grade.uniforms.damage.value = damage;
      composer.render();
    },
  };
}
