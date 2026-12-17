// Surrealer 70er-Himmel: riesige Streifensonne, Ringplanet, Wolkenmeer unter der schwebenden Wohnung.
import * as THREE from 'three';
import { P } from './palette.js';
import { ohneKontur } from './nachbearbeitung.js';

const VS = /* glsl */`
varying vec3 vRichtung;
void main() {
  vRichtung = position;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;

const FS = /* glsl */`
uniform vec3 oben, mitte, horizont, sonne, sonneRand, planet, planetBand, ring, wolke, wolkeSchatten, tinte;
uniform float zeit;
varying vec3 vRichtung;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

vec3 scheibe(vec3 d, vec3 mitteR, out vec2 lokal) {
  vec3 rechts = normalize(cross(mitteR, vec3(0.0, 1.0, 0.0)));
  vec3 hoch = cross(rechts, mitteR);
  lokal = vec2(dot(d, rechts), dot(d, hoch));
  return rechts;
}

void main() {
  vec3 d = normalize(vRichtung);
  float h = d.y;
  vec3 c = mix(horizont, mitte, smoothstep(-0.02, 0.22, h));
  c = mix(c, oben, smoothstep(0.22, 0.85, h));

  // feine Sternchen oben
  vec2 sg = vec2(atan(d.z, d.x) * 40.0, h * 60.0);
  float st = step(0.985, hash(floor(sg))) * smoothstep(0.35, 0.7, h);
  c = mix(c, vec3(1.0, 0.93, 0.8), st * 0.8);

  // Streifensonne in Blickrichtung des Panoramafensters
  vec2 ls;
  scheibe(d, normalize(vec3(0.08, 0.10, -1.0)), ls);
  float rs = length(ls);
  float sonneR = 0.34;
  float aa = fwidth(rs) * 1.5;
  float inSonne = 1.0 - smoothstep(sonneR - aa, sonneR + aa, rs);
  float unten = clamp(-ls.y / sonneR, 0.0, 1.0);
  float band = fract(ls.y / sonneR * 4.5 + 0.15);
  float luecke = step(band, unten * 0.55) * step(0.08, unten);
  vec3 sonnenFarbe = mix(sonne, sonneRand, smoothstep(0.0, sonneR, rs));
  c = mix(c, sonnenFarbe, inSonne * (1.0 - luecke));
  float glanz = (1.0 - smoothstep(sonneR, sonneR * 2.6, rs)) * 0.35;
  c = mix(c, sonne, glanz * (1.0 - inSonne));
  float randS = smoothstep(aa * 2.5, 0.0, abs(rs - sonneR)) * (1.0 - luecke);
  c = mix(c, tinte, randS * 0.85);

  // Ringplanet
  vec2 lp;
  scheibe(d, normalize(vec3(0.85, 0.42, -0.28)), lp);
  float rp = length(lp);
  float planetR = 0.11;
  float ap = fwidth(rp) * 1.5;
  float inPlanet = 1.0 - smoothstep(planetR - ap, planetR + ap, rp);
  float baender = smoothstep(0.4, 0.6, sin(lp.y / planetR * 9.0 + lp.x * 6.0) * 0.5 + 0.5);
  vec3 pf = mix(planet, planetBand, baender * 0.6);
  pf *= mix(1.0, 0.72, smoothstep(-0.2, 1.0, (lp.x + lp.y * 0.6) / planetR));
  // Ring: geneigte Ellipse
  vec2 q = mat2(0.94, -0.34, 0.34, 0.94) * lp;
  float er = length(q / vec2(1.0, 0.28)) / planetR;
  float inRing = smoothstep(1.45, 1.5, er) * (1.0 - smoothstep(2.05, 2.1, er));
  float ringVorn = step(0.0, -q.y);
  c = mix(c, pf, inPlanet);
  c = mix(c, ring, inRing * (ringVorn + (1.0 - ringVorn) * (1.0 - inPlanet)));
  c = mix(c, tinte, smoothstep(ap * 2.5, 0.0, abs(rp - planetR)) * 0.85 * (1.0 - inRing * ringVorn));

  // Wolkenmeer unter dem Horizont
  float az = atan(d.x, -d.z);
  float wz = zeit * 0.004;
  float kante = -0.035 + 0.028 * sin(az * 7.0 + wz) + 0.018 * sin(az * 13.0 - wz * 1.7 + 1.3) + 0.01 * sin(az * 29.0 + 2.0);
  float inWolke = smoothstep(kante + 0.004, kante - 0.004, h);
  float kante2 = kante - 0.09 + 0.03 * sin(az * 5.0 - wz * 1.3 + 0.7) + 0.015 * sin(az * 17.0 + 4.0);
  float inWolke2 = smoothstep(kante2 + 0.004, kante2 - 0.004, h);
  vec3 wf = mix(wolke, wolkeSchatten, smoothstep(kante - 0.002, kante - 0.07, h) * 0.5);
  wf = mix(wf, wolkeSchatten, inWolke2 * 0.55);
  c = mix(c, wf, inWolke);
  float wrand = smoothstep(0.006, 0.0, abs(h - kante)) + smoothstep(0.006, 0.0, abs(h - kante2)) * inWolke;
  c = mix(c, tinte, clamp(wrand, 0.0, 1.0) * 0.6);

  gl_FragColor = vec4(c, 1.0);
}`;

export function baueHimmel() {
  const lin = (hex) => new THREE.Color(hex);
  const material = new THREE.ShaderMaterial({
    vertexShader: VS,
    fragmentShader: FS,
    uniforms: {
      oben: { value: lin(P.koralle).multiplyScalar(0.85) },
      mitte: { value: lin(P.mandarine) },
      horizont: { value: lin(P.aprikose) },
      sonne: { value: lin(P.creme) },
      sonneRand: { value: lin(P.safran) },
      planet: { value: lin(P.rost) },
      planetBand: { value: lin(P.terrakotta) },
      ring: { value: lin(P.aprikose) },
      wolke: { value: lin(P.creme) },
      wolkeSchatten: { value: lin(P.aprikose) },
      tinte: { value: lin(P.tinte) },
      zeit: { value: 0 },
    },
    side: THREE.BackSide,
    depthWrite: false,
  });
  const kugel = new THREE.Mesh(new THREE.SphereGeometry(80, 48, 32), material);
  kugel.renderOrder = -10;
  kugel.frustumCulled = false;
  ohneKontur(kugel);
  kugel.userData.update = (t) => { material.uniforms.zeit.value = t; };
  return kugel;
}
