// Klänge: räumlich (HRTF), hinter Wänden gedämpft, mit Umgebungsschleifen und Musik.
import * as THREE from 'three';

const ZWEI_TUEREN = new Set(['kueche|bad', 'bad|kueche', 'arbeitszimmer|schlafzimmer', 'schlafzimmer|arbeitszimmer',
  'kueche|arbeitszimmer', 'arbeitszimmer|kueche', 'kueche|schlafzimmer', 'schlafzimmer|kueche',
  'bad|arbeitszimmer', 'arbeitszimmer|bad', 'bad|schlafzimmer', 'schlafzimmer|bad']);

const vor = new THREE.Vector3();
const hoch = new THREE.Vector3();

export class Klang {
  constructor() {
    this.manifest = {};
    this.puffer = new Map();
    this.ctx = null;
    this.an = true;
    this.musikAn = true;
    this.hoererRaum = 'wohnzimmer';
    this.aktive = new Set();
    this.schleifen = new Map();
    this.naechsterTropfen = 6;
  }

  /** Lädt und dekodiert alle Klänge schon vor dem ersten Klick (ohne hörbaren Kontext). */
  async laden(fortschritt) {
    this.manifest = await (await fetch('klaenge/klaenge.json')).json();
    const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const dekoder = new Offline(2, 44100, 44100);
    const namen = Object.keys(this.manifest);
    let fertig = 0;
    await Promise.all(namen.map(async (name) => {
      try {
        const daten = await (await fetch('klaenge/' + this.manifest[name].datei)).arrayBuffer();
        this.puffer.set(name, await dekoder.decodeAudioData(daten));
      } catch (e) {
        console.warn('Klang konnte nicht geladen werden:', name, e);
      }
      fortschritt?.(++fertig / namen.length);
    }));
  }

  /** Muss in einer Nutzeraktion (Klick) aufgerufen werden. */
  starten() {
    if (this.ctx) { this.ctx.resume(); return; }
    const Kontext = window.AudioContext || window.webkitAudioContext;
    if (!Kontext) return;
    const ctx = new Kontext({ latencyHint: 'interactive' });
    this.ctx = ctx;
    const komp = ctx.createDynamicsCompressor();
    komp.threshold.value = -16; komp.knee.value = 10; komp.ratio.value = 4; komp.attack.value = 0.004; komp.release.value = 0.22;
    this.haupt = ctx.createGain();
    this.haupt.gain.value = this.an ? 0.9 : 0;
    this.haupt.connect(komp).connect(ctx.destination);
    this.busse = {};
    for (const k of ['ui', 'objekt', 'ambient', 'musik', 'schritt']) {
      const g = ctx.createGain();
      g.connect(this.haupt);
      this.busse[k] = g;
    }
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) this.ctx.suspend(); else this.ctx.resume();
    });
  }

  get bereit() { return Boolean(this.ctx); }

  setzeAn(an) {
    this.an = an;
    if (this.ctx) this.haupt.gain.setTargetAtTime(an ? 0.9 : 0, this.ctx.currentTime, 0.08);
  }

  _kette(name, { pos = null, raum = null, lautstaerke = 1, rate = 1, schleife = false, bus = null } = {}) {
    const ctx = this.ctx;
    const puffer = this.puffer.get(name);
    if (!ctx || !puffer) return null;
    const info = this.manifest[name] || {};
    const quelle = ctx.createBufferSource();
    quelle.buffer = puffer;
    quelle.loop = schleife;
    quelle.playbackRate.value = rate;
    const gain = ctx.createGain();
    gain.gain.value = (info.lautstaerke ?? 0.6) * lautstaerke;
    quelle.connect(gain);
    const k = { name, quelle, gain, raum, filter: null, raumGain: null, panner: null };
    let ende = gain;
    if (pos) {
      k.filter = ctx.createBiquadFilter();
      k.filter.type = 'lowpass';
      k.filter.Q.value = 0.4;
      k.raumGain = ctx.createGain();
      k.panner = ctx.createPanner();
      Object.assign(k.panner, { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: 1.3, maxDistance: 40, rolloffFactor: 1.25 });
      if (k.panner.positionX) {
        k.panner.positionX.value = pos.x; k.panner.positionY.value = pos.y; k.panner.positionZ.value = pos.z;
      } else {
        k.panner.setPosition(pos.x, pos.y, pos.z);
      }
      ende.connect(k.filter).connect(k.raumGain).connect(k.panner);
      ende = k.panner;
      this._daempfung(k, true);
    }
    const kategorie = bus || (info.kategorie === 'ambient' ? 'ambient' : info.kategorie) || 'objekt';
    ende.connect(this.busse[kategorie] || this.busse.objekt);
    return k;
  }

  _daempfung(k, sofort = false) {
    if (!k.filter) return;
    let freq = 20000, faktor = 1;
    if (k.raum && this.hoererRaum && k.raum !== this.hoererRaum) {
      const weit = ZWEI_TUEREN.has(`${k.raum}|${this.hoererRaum}`);
      freq = weit ? 520 : 1300;
      faktor = weit ? 0.3 : 0.6;
    }
    const t = this.ctx.currentTime;
    const zeit = sofort ? 0.001 : 0.22;
    k.filter.frequency.setTargetAtTime(freq, t, zeit);
    k.raumGain.gain.setTargetAtTime(faktor, t, zeit);
  }

  /** Einmaliger Klang. opt: pos {x,y,z}, raum, lautstaerke, rate, verzoegerung, bus */
  spiele(name, opt = {}) {
    if (!this.ctx || !this.an) return null;
    const k = this._kette(name, opt);
    if (!k) return null;
    this.aktive.add(k);
    k.quelle.onended = () => { this.aktive.delete(k); try { k.quelle.disconnect(); } catch { /* schon getrennt */ } };
    k.quelle.start(this.ctx.currentTime + (opt.verzoegerung || 0));
    return k;
  }

  /** Schaltet eine benannte Schleife weich an oder aus (darf jedes Bild aufgerufen werden). */
  schleife(id, name, an, opt = {}) {
    if (!this.ctx) return;
    const vorhanden = this.schleifen.get(id);
    const t = this.ctx.currentTime;
    if (an && !vorhanden) {
      const k = this._kette(name, { ...opt, schleife: true });
      if (!k) return;
      const ziel = k.gain.gain.value;
      k.gain.gain.value = 0;
      k.gain.gain.setTargetAtTime(ziel, t, opt.einblenden ?? 0.35);
      k.ziel = ziel;
      k.quelle.start(t, Math.random() * (k.quelle.buffer.duration * 0.9));
      this.schleifen.set(id, k);
      this.aktive.add(k);
    } else if (!an && vorhanden) {
      this.schleifen.delete(id);
      vorhanden.gain.gain.setTargetAtTime(0, t, opt.ausblenden ?? 0.3);
      vorhanden.quelle.stop(t + 1.6);
      vorhanden.quelle.onended = () => { this.aktive.delete(vorhanden); try { vorhanden.quelle.disconnect(); } catch { /* egal */ } };
    }
  }

  setzeMusik(an) {
    this.musikAn = an;
  }

  /** Ohr = Kamera. Jedes Bild aufrufen. */
  hoerer(kamera, raum, dt) {
    if (!this.ctx) return;
    const l = this.ctx.listener;
    const t = this.ctx.currentTime;
    const p = kamera.position;
    kamera.getWorldDirection(vor);
    hoch.set(0, 1, 0).applyQuaternion(kamera.quaternion);
    if (l.positionX) {
      l.positionX.setTargetAtTime(p.x, t, 0.03); l.positionY.setTargetAtTime(p.y, t, 0.03); l.positionZ.setTargetAtTime(p.z, t, 0.03);
      l.forwardX.setTargetAtTime(vor.x, t, 0.03); l.forwardY.setTargetAtTime(vor.y, t, 0.03); l.forwardZ.setTargetAtTime(vor.z, t, 0.03);
      l.upX.setTargetAtTime(hoch.x, t, 0.03); l.upY.setTargetAtTime(hoch.y, t, 0.03); l.upZ.setTargetAtTime(hoch.z, t, 0.03);
    } else {
      l.setPosition(p.x, p.y, p.z);
      l.setOrientation(vor.x, vor.y, vor.z, hoch.x, hoch.y, hoch.z);
    }
    if (raum && raum !== this.hoererRaum) {
      this.hoererRaum = raum;
      for (const k of this.aktive) this._daempfung(k);
    }
    // ab und zu tropft der Wasserhahn im Bad
    this.naechsterTropfen -= dt;
    if (this.naechsterTropfen <= 0) {
      this.naechsterTropfen = 5 + Math.random() * 9;
      this.spiele('tropfen', { pos: { x: -9.15, y: 0.95, z: 0.62 }, raum: 'bad', rate: 0.9 + Math.random() * 0.25, lautstaerke: 0.8 });
    }
  }
}
