// Die Welt: Renderer, Licht, Kamera, Wohnung, Deko, Gegenstände und der Comicfilter – alles an einem Ort.
import * as THREE from 'three';
import { Comicfilter } from './nachbearbeitung.js';
import { baueHimmel } from './himmel.js';
import { baueWohnung, begehbareFlaechen } from './wohnung.js';
import { Navigation } from './navigation.js';
import { richteDekoEin } from './moebel.js';
import { baueObjekte, schachtUpdate } from './objekte.js';

export const AUGENHOEHE = 1.6;

export function geraet() {
  const grob = matchMedia('(pointer: coarse)').matches;
  const klein = Math.min(innerWidth, innerHeight) < 620;
  return { mobil: grob || klein, beruehrung: grob };
}

export class Welt {
  constructor(leinwand, register) {
    const renderer = new THREE.WebGLRenderer({
      canvas: leinwand, antialias: false, stencil: false, powerPreference: 'high-performance',
    });
    if (!renderer.capabilities.isWebGL2) throw new Error('WebGL 2 wird nicht unterstützt');
    renderer.autoClear = false;
    this.renderer = renderer;
    this.geraet = geraet();
    this.prMax = Math.min(window.devicePixelRatio || 1, this.geraet.mobil ? 1.5 : 1.75);
    this.pr = this.prMax;

    const szene = new THREE.Scene();
    this.szene = szene;

    // Licht: warm, weich, drei harte Toon-Stufen. Nur feste Lichtquellen, damit nie neu kompiliert wird.
    szene.add(new THREE.AmbientLight(0xFFE8D0, 0.5));
    szene.add(new THREE.HemisphereLight(0xFFD8A8, 0xA94428, 0.6));
    const sonne = new THREE.DirectionalLight(0xFFF1DC, 2.3);
    sonne.position.set(0.45, 1, 0.6);
    szene.add(sonne);
    const fuell = new THREE.DirectionalLight(0xFFB870, 0.45);
    fuell.position.set(-0.6, 0.4, -0.8);
    szene.add(fuell);

    const kamera = new THREE.PerspectiveCamera(65, 1, 0.08, 200);
    kamera.rotation.order = 'YXZ';
    kamera.position.set(0.5, AUGENHOEHE, 4.6);
    this.kamera = kamera;

    this.himmel = baueHimmel();
    szene.add(this.himmel);

    this.wohnung = baueWohnung(szene);
    this.nav = new Navigation({ x0: -11.2, x1: 11.2, z0: -6.2, z1: 6.2, zelle: 0.2, radius: 0.3 });
    for (const f of begehbareFlaechen(0.3)) this.nav.begehbar(f);
    this.deko = richteDekoEin(this.wohnung.wurzel, this.nav);
    this.objekte = baueObjekte(szene, this.nav, register);

    // Alles, was man anklicken kann: Hüllen der Gegenstände plus Wände und Böden (die verdecken)
    this.huellen = [];
    for (const o of this.objekte.values()) {
      o.gruppe.traverse((m) => { if (m.userData.huelle) { m.userData.objektId = o.id; this.huellen.push(m); } });
    }
    this.verdecker = [...this.wohnung.waende, ...this.wohnung.boeden];

    this.filter = new Comicfilter(renderer, szene, kamera);
    this.filter.kennungenVergeben(szene);

    this.zustaende = new Map();
    for (const id of this.objekte.keys()) {
      this.zustaende.set(id, { aktiv: false, denkt: false, schreibt: false, musik: false, liegen: false });
    }
    this.groesse();
  }

  zustand(id) { return this.zustaende.get(id); }

  groesse() {
    const b = window.innerWidth, h = window.innerHeight;
    const k = this.kamera;
    k.aspect = b / h;
    if (k.aspect < 1) {
      // Hochformat: horizontales Sichtfeld halten, aber nicht zum Fischauge werden
      const hfov = THREE.MathUtils.degToRad(74);
      k.fov = Math.min(96, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(hfov / 2) / k.aspect)));
    } else {
      k.fov = 65;
    }
    k.updateProjectionMatrix();
    this.renderer.setPixelRatio(this.pr);
    this.renderer.setSize(b, h, false);
    this.filter.setSize(b, h, this.pr);
  }

  /** Passt die Auflösung an, wenn das Gerät nicht hinterherkommt (oder wieder Luft hat). */
  leistung(dt) {
    this.messung ??= { summe: 0, n: 0, ruhe: 0 };
    const m = this.messung;
    if (m.ruhe > 0) { m.ruhe -= dt; return; }
    m.summe += dt; m.n++;
    if (m.summe < 2) return;
    const mittel = m.summe / m.n;
    m.summe = 0; m.n = 0;
    let neu = this.pr;
    if (mittel > 1 / 40 && this.pr > 0.75) neu = Math.max(0.75, this.pr - 0.25);
    else if (mittel < 1 / 58 && this.pr < this.prMax) neu = Math.min(this.prMax, this.pr + 0.25);
    if (neu !== this.pr) { this.pr = neu; this.groesse(); m.ruhe = 1.5; }
  }

  update(t, dt) {
    this.himmel.position.copy(this.kamera.position);
    this.himmel.userData.update(t);
    this.deko.update(t);
    for (const [id, o] of this.objekte) {
      o.update(t, dt, this.zustaende.get(id));
      schachtUpdate(o, t);
    }
  }

  render() { this.filter.render(); }
}
