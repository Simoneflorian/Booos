// Comic-Filter: Tuschelinien aus Normalen, Tiefe und Objekt-IDs, Rasterpunkte im Schatten,
// Papierkorn und Vignette. Ebene 0 = Objekte mit Kontur, Ebene 1 = ohne Kontur (Himmel, Glas, Dampf).
import * as THREE from 'three';
import { KONTUR, P } from './palette.js';

const NORMAL_VS = /* glsl */`
#include <common>
#include <skinning_pars_vertex>
uniform float kennung;
attribute float teil;
varying vec3 vNormale;
flat varying float vKennung;
void main() {
  vKennung = fract(kennung + teil * 0.7310);
  #ifdef USE_INSTANCING
    vKennung = fract(vKennung + float(gl_InstanceID) * 0.6180339);
  #endif
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <defaultnormal_vertex>
  vNormale = normalize(transformedNormal);
  #include <begin_vertex>
  #include <skinning_vertex>
  #include <project_vertex>
}`;

const NORMAL_FS = /* glsl */`
varying vec3 vNormale;
flat varying float vKennung;
void main() {
  vec3 n = normalize(vNormale);
  if (!gl_FrontFacing) n = -n;
  gl_FragColor = vec4(n * 0.5 + 0.5, 0.02 + vKennung * 0.96);
}`;

const ZUSAMMEN_VS = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const ZUSAMMEN_FS = /* glsl */`
#include <packing>
uniform sampler2D tFarbe;
uniform sampler2D tNormal;
uniform sampler2D tTiefe;
uniform vec2 aufloesung;
uniform float pr;
uniform float nah;
uniform float fern;
uniform float linie;
uniform vec3 tinte;
uniform vec3 raster;
uniform vec3 vignette;
uniform float traum;
varying vec2 vUv;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float rauschen(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float tiefeBei(vec2 uv) {
  float d = texture2D(tTiefe, uv).x;
  return -perspectiveDepthToViewZ(d, nah, fern);
}
vec3 srgb(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

void main() {
  vec2 px = 1.0 / aufloesung;
  // leicht wackelige Linienführung wie von Hand getuscht
  vec2 s = vUv * aufloesung / (38.0 * pr);
  vec2 wackel = (vec2(rauschen(s), rauschen(s + 17.3)) - 0.5) * 1.5 * pr * px;
  vec2 uv = vUv + wackel;

  vec4 nc4 = texture2D(tNormal, uv);
  vec3 nc = nc4.xyz * 2.0 - 1.0;
  float dc = tiefeBei(uv);
  float w = linie * pr;
  float kanteT = 0.0, kanteN = 0.0, kanteI = 0.0;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.785398;
    vec2 o = vec2(cos(a), sin(a)) * w * (i % 2 == 0 ? 1.0 : 0.8);
    vec2 q = uv + o * px;
    vec4 n4 = texture2D(tNormal, q);
    float d = tiefeBei(q);
    kanteT = max(kanteT, (d - dc) / max(dc, 0.05));
    kanteN = max(kanteN, 1.0 - dot(nc, n4.xyz * 2.0 - 1.0));
    kanteI = max(kanteI, abs(n4.a - nc4.a));
  }
  float flach = pow(1.0 - clamp(abs(nc.z), 0.0, 1.0), 3.0);
  float schwelle = 0.035 + 0.30 * flach;
  float strich = max(smoothstep(schwelle, schwelle * 1.8, kanteT), smoothstep(0.32, 0.55, kanteN));
  strich = max(strich, step(0.002, kanteI) * step(dc, fern * 0.9));
  strich *= 1.0 - smoothstep(24.0, 40.0, dc);

  vec3 farbe = texture2D(tFarbe, vUv).rgb;

  // Rasterpunkte (Ben-Day) in dunklen Bereichen
  float lum = dot(farbe, vec3(0.2126, 0.7152, 0.0722));
  float dunkel = 1.0 - smoothstep(0.035, 0.16, lum);
  vec2 g = gl_FragCoord.xy / (5.5 * pr);
  g = mat2(0.7071, -0.7071, 0.7071, 0.7071) * g;
  float r = length(fract(g) - 0.5);
  float radius = 0.48 * sqrt(dunkel);
  float punkt = 1.0 - smoothstep(radius - 0.07, radius + 0.07, r);
  farbe = mix(farbe, farbe * raster, punkt * 0.75);

  // Traum-Modus (im Bett): sanft entsättigt und violetter
  farbe = mix(farbe, vec3(dot(farbe, vec3(0.33))) * vec3(0.95, 0.75, 1.05), traum * 0.35);

  // Tinte
  farbe = mix(farbe, tinte, clamp(strich, 0.0, 1.0) * 0.94);

  // Papierkorn und Vignette
  farbe *= 1.0 + (hash(floor(gl_FragCoord.xy / pr)) - 0.5) * 0.06;
  float v = smoothstep(0.45, 1.05, length((vUv - 0.5) * vec2(1.25, 1.0)) * 1.3);
  farbe = mix(farbe, farbe * vignette, v * 0.5);

  gl_FragColor = vec4(srgb(farbe), 1.0);
}`;

export class Comicfilter {
  constructor(renderer, szene, kamera) {
    this.renderer = renderer;
    this.szene = szene;
    this.kamera = kamera;
    const ext = renderer.extensions;
    const halbfloat = ext.has('EXT_color_buffer_float') || ext.has('EXT_color_buffer_half_float');
    this.farbZiel = new THREE.WebGLRenderTarget(2, 2, {
      type: halbfloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
      samples: 4,
    });
    this.normalZiel = new THREE.WebGLRenderTarget(2, 2, {
      type: THREE.UnsignedByteType,
      depthTexture: new THREE.DepthTexture(2, 2),
    });
    this.normalZiel.texture.minFilter = this.normalZiel.texture.magFilter = THREE.NearestFilter;
    this.normalZiel.texture.generateMipmaps = false;

    this.idMaterial = new THREE.ShaderMaterial({
      vertexShader: NORMAL_VS,
      fragmentShader: NORMAL_FS,
      uniforms: { kennung: { value: 0 } },
      side: THREE.DoubleSide,
    });

    const lin = (hex) => new THREE.Color(hex);
    this.material = new THREE.ShaderMaterial({
      vertexShader: ZUSAMMEN_VS,
      fragmentShader: ZUSAMMEN_FS,
      uniforms: {
        tFarbe: { value: this.farbZiel.texture },
        tNormal: { value: this.normalZiel.texture },
        tTiefe: { value: this.normalZiel.depthTexture },
        aufloesung: { value: new THREE.Vector2(2, 2) },
        pr: { value: 1 },
        nah: { value: kamera.near },
        fern: { value: kamera.far },
        linie: { value: 1.0 },
        tinte: { value: lin(KONTUR) },
        raster: { value: new THREE.Vector3(0.42, 0.24, 0.16) },
        vignette: { value: lin(P.karamell) },
        traum: { value: 0 },
      },
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.quad.frustumCulled = false;
    this.quadSzene = new THREE.Scene();
    this.quadSzene.add(this.quad);
    this.quadKamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.klar = new THREE.Color(0.5, 0.5, 1.0);
  }

  /** Gibt jedem Mesh eine Kennung, damit sich berührende Teile eine Trennlinie bekommen. */
  kennungenVergeben(wurzel) {
    const idMat = this.idMaterial;
    wurzel.traverse((o) => {
      if (!o.isMesh) return;
      if (o.userData.kennung === undefined) o.userData.kennung = 0.02 + Math.random() * 0.96;
      o.onBeforeRender = (r, s, k, g, material) => {
        if (material === idMat) {
          idMat.uniforms.kennung.value = o.userData.kennung;
          idMat.uniformsNeedUpdate = true;
        }
      };
    });
  }

  setSize(breite, hoehe, pr) {
    const b = Math.max(2, Math.floor(breite * pr)), h = Math.max(2, Math.floor(hoehe * pr));
    this.farbZiel.setSize(b, h);
    this.normalZiel.setSize(b, h);
    this.material.uniforms.aufloesung.value.set(b, h);
    this.material.uniforms.pr.value = pr;
  }

  set traum(w) { this.material.uniforms.traum.value = w; }

  render() {
    const { renderer: r, szene, kamera } = this;
    const hintergrund = szene.background;
    // 1) Normalen, Tiefe, Kennung – nur Ebene 0
    kamera.layers.set(0);
    szene.overrideMaterial = this.idMaterial;
    szene.background = null;
    r.setRenderTarget(this.normalZiel);
    r.setClearColor(this.klar, 0);
    r.clear();
    r.render(szene, kamera);
    szene.overrideMaterial = null;
    szene.background = hintergrund;
    // 2) Farbe – alle Ebenen
    kamera.layers.enable(1);
    r.setRenderTarget(this.farbZiel);
    r.setClearColor(0x000000, 1);
    r.clear();
    r.render(szene, kamera);
    // 3) Zusammensetzen auf den Bildschirm
    r.setRenderTarget(null);
    r.render(this.quadSzene, this.quadKamera);
  }
}

/** Objekt (samt Kindern) ohne Tuschelinie zeichnen. */
export function ohneKontur(obj) {
  obj.traverse((o) => o.layers.set(1));
  return obj;
}
