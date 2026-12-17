// Bewegung und Blick: Ziehen zum Umschauen, Tippen zum Hingleiten, WASD/Pfeile zum Laufen, Mausrad für kleine Schritte,
// Hinlegen ins Bett. Alles in Ego-Sicht.
import * as THREE from 'three';
import { raumBei, RAEUME } from './wohnung.js';
import { AUGENHOEHE } from './welt.js';

const PI = Math.PI;
const TEMPO = 2.4;            // m/s beim Gleiten (lange Wege werden schneller)
const LAUF = 2.5;             // m/s mit Tasten
const SCHRITT = 0.64;         // m zwischen zwei Schrittgeräuschen
const ZIEH_SCHWELLE = 7;      // px: darüber wird aus Tippen ein Ziehen

const winkelDiff = (a, b) => {
  let d = (b - a) % (2 * PI);
  if (d > PI) d -= 2 * PI;
  if (d < -PI) d += 2 * PI;
  return d;
};
const sanft = (p) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, p)));
const naeher = (wert, ziel, dt, tempo) => wert + (ziel - wert) * (1 - Math.exp(-dt * tempo));
const istEingabe = (el) => el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);

export class Steuerung {
  /**
   * rueckrufe: objektGewaehlt(id, bildschirm), bodenGewaehlt(ziel), eingangstuer(), hover(id|null, x, y),
   *            schritt(bodenart), raumGewechselt(id), bewegt(), aufgestanden()
   */
  constructor(welt, leinwand, rueckrufe = {}) {
    this.welt = welt;
    this.kamera = welt.kamera;
    this.leinwand = leinwand;
    this.r = rueckrufe;
    this.pos = new THREE.Vector3(welt.kamera.position.x, 0, welt.kamera.position.z);
    this.augen = AUGENHOEHE;
    this.gier = welt.kamera.rotation.y;
    this.nick = welt.kamera.rotation.x;
    this.ziel = null;            // automatisches Hindrehen {gier, nick}
    this.fahrt = null;
    this.liegend = null;
    this.tasten = new Set();
    this.zeiger = new Map();
    this.ray = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();
    this.maus = null;
    this.hoverPruefen = false;
    this.hoverId = null;
    this.gesperrt = true;
    this.schrittWeg = 0;
    this.wippen = 0;
    this.raum = raumBei(this.pos.x, this.pos.z);
    this.versatz = { x: 0, y: 0, zx: 0, zy: 0 };
    this.zuletztBewegt = 0;
    this._binden();
  }

  // ------------------------------------------------------------------ Eingaben
  _binden() {
    const c = this.leinwand;
    c.addEventListener('pointerdown', (e) => {
      if (this.gesperrt) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      c.setPointerCapture?.(e.pointerId);
      this.zeiger.set(e.pointerId, {
        x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t0: performance.now(), gezogen: false, typ: e.pointerType,
      });
      c.focus({ preventScroll: true });
    });
    c.addEventListener('pointermove', (e) => {
      const z = this.zeiger.get(e.pointerId);
      if (!z) {
        if (e.pointerType === 'mouse' && !this.gesperrt) { this.maus = { x: e.clientX, y: e.clientY }; this.hoverPruefen = true; }
        return;
      }
      const dx = e.clientX - z.x, dy = e.clientY - z.y;
      z.x = e.clientX; z.y = e.clientY;
      if (!z.gezogen && Math.hypot(e.clientX - z.x0, e.clientY - z.y0) > ZIEH_SCHWELLE) {
        z.gezogen = true;
        c.classList.add('zieht');
        this._hoverSetzen(null);
      }
      if (z.gezogen && this.zeiger.size === 1) {
        const empf = (z.typ === 'touch' ? 0.0065 : 0.0042) * (this.kamera.fov / 65);
        this.gier += dx * empf;
        this.nick += dy * empf;
        this._nickBegrenzen();
        this.ziel = null;
        if (this.fahrt) this.fahrt.manuell = true;
      }
    });
    const ende = (e) => {
      const z = this.zeiger.get(e.pointerId);
      if (!z) return;
      this.zeiger.delete(e.pointerId);
      c.classList.remove('zieht');
      if (!z.gezogen && e.type === 'pointerup' && performance.now() - z.t0 < 650) this._tippen(e.clientX, e.clientY);
    };
    c.addEventListener('pointerup', ende);
    c.addEventListener('pointercancel', ende);
    c.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !this.zeiger.size) { this.maus = null; this._hoverSetzen(null); } });
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (this.gesperrt || this.liegend) return;
      const schritt = Math.max(-0.6, Math.min(0.6, -e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0022)));
      this._schieben(-Math.sin(this.gier) * schritt, -Math.cos(this.gier) * schritt);
      this.fahrt = null;
      this.r.bewegt?.();
    }, { passive: false });
    c.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('keydown', (e) => {
      if (this.gesperrt || istEingabe(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      const code = e.code;
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyQ', 'KeyE', 'ShiftLeft', 'ShiftRight'].includes(code)) {
        if (code.startsWith('Arrow')) e.preventDefault();
        this.tasten.add(code);
        if (this.liegend && ['KeyW', 'KeyS', 'ArrowUp', 'ArrowDown'].includes(code)) this.aufstehen();
      }
    });
    window.addEventListener('keyup', (e) => this.tasten.delete(e.code));
    window.addEventListener('blur', () => this.tasten.clear());
  }

  _nickBegrenzen() {
    if (this.liegend) this.nick = Math.max(0.15, Math.min(1.5, this.nick));
    else this.nick = Math.max(-1.25, Math.min(1.2, this.nick));
  }

  /** Was liegt unter dem Bildschirmpunkt? */
  treffer(x, y, mitDeko = false) {
    this.ndc.set((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
    this.ray.setFromCamera(this.ndc, this.kamera);
    const w = this.welt;
    const ziele = [...w.huellen, ...w.verdecker, w.wohnung.eingangstuer];
    if (mitDeko) ziele.push(w.deko.deko);
    const funde = this.ray.intersectObjects(ziele, true);
    const f = funde.find((t) => t.distance > 0.05);
    if (!f) return null;
    let o = f.object;
    while (o) {
      if (o.userData.objektId) return { art: 'objekt', id: o.userData.objektId, punkt: f.point, abstand: f.distance };
      if (o.userData.eingang) return { art: 'eingang', punkt: f.point, abstand: f.distance };
      if (o.userData.boden) return { art: 'boden', punkt: f.point, abstand: f.distance };
      o = o.parent;
    }
    return { art: w.verdecker.includes(f.object) ? 'wand' : 'deko', punkt: f.point, abstand: f.distance };
  }

  _tippen(x, y) {
    if (this.liegend) {
      // im Bett: Tippen aufs Bett bleibt liegen, alles andere heißt aufstehen
      const t = this.treffer(x, y);
      if (!t || t.id !== this.liegend.o.id) this.aufstehen();
      return;
    }
    const t = this.treffer(x, y, true);
    if (!t) return;
    if (t.art === 'objekt') { this.r.objektGewaehlt?.(t.id, { x, y }); return; }
    if (t.art === 'eingang') { this.r.eingangstuer?.({ x, y }); return; }
    let zx = t.punkt.x, zz = t.punkt.z;
    if (t.art === 'wand' || t.art === 'deko') {
      // ein Stück vor der Wand / dem Möbel stehen bleiben
      const d = new THREE.Vector3(zx - this.pos.x, 0, zz - this.pos.z);
      const l = d.length();
      if (l > 0.01) { d.multiplyScalar(Math.max(0, l - 0.6) / l); zx = this.pos.x + d.x; zz = this.pos.z + d.z; }
    }
    this.r.bodenGewaehlt?.({ x: zx, z: zz });
  }

  _hoverSetzen(id, x, y) {
    if (id !== this.hoverId) {
      this.hoverId = id;
      this.leinwand.classList.toggle('zeigt', Boolean(id));
      this.r.hover?.(id, x, y);
    } else if (id) {
      this.r.hover?.(id, x, y, true);
    }
  }

  // ------------------------------------------------------------------ Bewegungen
  /** Gleitet zu einem Punkt. opt: blick (Vector3, wohin am Ende geschaut wird), danach (Funktion) */
  gehe(ziel, { blick = null, danach = null } = {}) {
    if (this.liegend) return false;
    const nav = this.welt.nav;
    const frei = nav.freiGenau(ziel.x, ziel.z) ? ziel : nav.naechsterFrei(ziel.x, ziel.z);
    if (!frei) return false;
    const start = { x: this.pos.x, z: this.pos.z };
    const pfad = nav.pfad(start, frei);
    if (!pfad) return false;
    const punkte = pfad.map((p) => new THREE.Vector3(p.x, 0, p.z));
    const luftlinie = Math.hypot(frei.x - start.x, frei.z - start.z);
    if (luftlinie < 0.12) {
      this.fahrt = null;
      if (blick) this.ansehen(blick);
      danach?.();
      return true;
    }
    const kurve = punkte.length > 2
      ? new THREE.CatmullRomCurve3(punkte, false, 'centripetal', 0.5)
      : new THREE.LineCurve3(punkte[0], punkte[punkte.length - 1]);
    const laenge = kurve.getLength();
    const tempo = Math.max(TEMPO, laenge / 3.2);
    this.fahrt = { kurve, laenge, t: 0, dauer: Math.max(0.45, laenge / tempo + 0.35), blick, danach, manuell: false, letzter: punkte[0].clone() };
    this.ziel = null;
    return true;
  }

  /** Dreht den Blick weich zu einem Punkt. */
  ansehen(punkt, ausPos = this.pos) {
    const dx = punkt.x - ausPos.x, dz = punkt.z - ausPos.z;
    const gier = Math.atan2(-dx, -dz);
    const nick = Math.atan2(punkt.y - this.augen, Math.hypot(dx, dz));
    this.ziel = { gier: this.gier + winkelDiff(this.gier, gier), nick: Math.max(-0.9, Math.min(0.6, nick)) };
  }

  /** Sofort an einen Ort setzen (Intro, Tests). */
  setze(x, z, gier = this.gier, nick = this.nick) {
    this.pos.set(x, 0, z);
    this.gier = gier; this.nick = nick;
    this.fahrt = null; this.ziel = null;
    this.raum = raumBei(x, z);
  }

  hinlegen(o) {
    if (this.liegend || !o.liegen) return;
    this.fahrt = null;
    this.liegend = {
      o, phase: 'runter', t: 0,
      von: { x: this.pos.x, z: this.pos.z, augen: this.augen, gier: this.gier, nick: this.nick },
    };
  }

  aufstehen() {
    if (!this.liegend || this.liegend.phase === 'hoch') return;
    const l = this.liegend;
    l.phase = 'hoch';
    l.t = 0;
    l.aus = { x: this.pos.x, z: this.pos.z, augen: this.augen, gier: this.gier, nick: this.nick };
  }

  get liegt() { return Boolean(this.liegend && this.liegend.phase !== 'hoch'); }

  /** Verschiebt das Bild (wenn ein Panel einen Teil verdeckt), in Pixeln. */
  bildVersatz(x, y) { this.versatz.zx = x; this.versatz.zy = y; }

  _schieben(dx, dz) {
    const nav = this.welt.nav;
    const nx = this.pos.x + dx, nz = this.pos.z + dz;
    let bewegt = 0;
    if (nav.freiGenau(nx, nz)) { this.pos.x = nx; this.pos.z = nz; bewegt = Math.hypot(dx, dz); }
    else if (nav.freiGenau(nx, this.pos.z)) { this.pos.x = nx; bewegt = Math.abs(dx); }
    else if (nav.freiGenau(this.pos.x, nz)) { this.pos.z = nz; bewegt = Math.abs(dz); }
    this._schritte(bewegt);
    return bewegt;
  }

  _schritte(weg) {
    if (weg <= 0) return;
    this.schrittWeg += weg;
    this.wippen += weg * (PI / SCHRITT);
    this.zuletztBewegt = performance.now();
    if (this.schrittWeg >= SCHRITT) {
      this.schrittWeg -= SCHRITT;
      const raum = RAEUME[raumBei(this.pos.x, this.pos.z)];
      this.r.schritt?.(raum ? raum.boden : 'teppich');
    }
  }

  // ------------------------------------------------------------------ Bild für Bild
  update(dt) {
    const k = this.kamera;
    // Tasten
    if (!this.gesperrt && !this.liegend) {
      const t = this.tasten;
      const vorwaerts = (t.has('KeyW') || t.has('ArrowUp') ? 1 : 0) - (t.has('KeyS') || t.has('ArrowDown') ? 1 : 0);
      const seitlich = (t.has('KeyD') ? 1 : 0) - (t.has('KeyA') ? 1 : 0);
      const drehen = (t.has('ArrowLeft') || t.has('KeyQ') ? 1 : 0) - (t.has('ArrowRight') || t.has('KeyE') ? 1 : 0);
      if (drehen) { this.gier += drehen * dt * 1.9; this.ziel = null; }
      if (vorwaerts || seitlich) {
        if (this.fahrt) this.fahrt = null;
        this.ziel = null;
        const schnell = t.has('ShiftLeft') || t.has('ShiftRight') ? 1.6 : 1;
        let dx = -Math.sin(this.gier) * vorwaerts + Math.cos(this.gier) * seitlich;
        let dz = -Math.cos(this.gier) * vorwaerts - Math.sin(this.gier) * seitlich;
        const l = Math.hypot(dx, dz);
        dx /= l; dz /= l;
        this._schieben(dx * LAUF * schnell * dt, dz * LAUF * schnell * dt);
        this.r.bewegt?.();
      }
    }

    // Gleiten
    const f = this.fahrt;
    if (f) {
      f.t += dt;
      const p = Math.min(1, f.t / f.dauer);
      const u = sanft(p);
      const punkt = f.kurve.getPointAt(u);
      const weg = Math.hypot(punkt.x - f.letzter.x, punkt.z - f.letzter.z);
      f.letzter.copy(punkt);
      this.pos.x = punkt.x; this.pos.z = punkt.z;
      this._schritte(weg);
      if (!f.manuell) {
        let zielGier, zielNick;
        if (f.blick && p > 0.4) {
          const ende = f.kurve.getPointAt(1);
          zielGier = Math.atan2(-(f.blick.x - ende.x), -(f.blick.z - ende.z));
          zielNick = Math.max(-0.9, Math.min(0.6, Math.atan2(f.blick.y - this.augen, Math.hypot(f.blick.x - ende.x, f.blick.z - ende.z))));
        } else {
          const tan = f.kurve.getTangentAt(Math.min(1, u + 0.04));
          zielGier = Math.atan2(-tan.x, -tan.z);
          zielNick = -0.06;
        }
        this.gier += winkelDiff(this.gier, zielGier) * (1 - Math.exp(-dt * (f.blick && p > 0.4 ? 5.5 : 3.6)));
        this.nick = naeher(this.nick, zielNick, dt, 3.5);
      }
      if (p >= 1) {
        this.fahrt = null;
        if (f.blick && !f.manuell) this.ansehen(f.blick);
        f.danach?.();
      }
    } else if (this.ziel && !this.liegend) {
      this.gier = naeher(this.gier, this.ziel.gier, dt, 5);
      this.nick = naeher(this.nick, this.ziel.nick, dt, 5);
      if (Math.abs(this.gier - this.ziel.gier) < 0.002 && Math.abs(this.nick - this.ziel.nick) < 0.002) this.ziel = null;
    }

    // Liegen
    const l = this.liegend;
    if (l) {
      l.t += dt;
      const lg = l.o.liegen;
      if (l.phase === 'runter') {
        const p = Math.min(1, l.t / 1.7);
        const e = sanft(p);
        this.pos.x = THREE.MathUtils.lerp(l.von.x, lg.pos.x, e);
        this.pos.z = THREE.MathUtils.lerp(l.von.z, lg.pos.z, e);
        this.augen = THREE.MathUtils.lerp(l.von.augen, lg.pos.y, e) + Math.sin(p * PI) * 0.18;
        this.gier = l.von.gier + winkelDiff(l.von.gier, lg.yaw) * e;
        this.nick = THREE.MathUtils.lerp(l.von.nick, lg.pitch, e);
        if (p >= 1) l.phase = 'liegt';
      } else if (l.phase === 'hoch') {
        const p = Math.min(1, l.t / 1.25);
        const e = sanft(p);
        this.pos.x = THREE.MathUtils.lerp(l.aus.x, l.von.x, e);
        this.pos.z = THREE.MathUtils.lerp(l.aus.z, l.von.z, e);
        this.augen = THREE.MathUtils.lerp(l.aus.augen, AUGENHOEHE, e) + Math.sin(p * PI) * 0.1;
        this.gier = l.aus.gier + winkelDiff(l.aus.gier, l.von.gier) * e;
        this.nick = THREE.MathUtils.lerp(l.aus.nick, -0.05, e);
        if (p >= 1) { this.liegend = null; this.augen = AUGENHOEHE; this.r.aufgestanden?.(); }
      }
    }

    // Raumwechsel
    const raum = raumBei(this.pos.x, this.pos.z);
    if (raum && raum !== this.raum) { this.raum = raum; this.r.raumGewechselt?.(raum); }

    // Kamera setzen (mit leichtem Comic-Wippen beim Gehen)
    const inBewegung = performance.now() - this.zuletztBewegt < 160;
    const wipp = !this.liegend && inBewegung ? Math.abs(Math.sin(this.wippen)) * 0.035 - 0.015 : 0;
    this.wippAktuell = naeher(this.wippAktuell ?? 0, wipp, dt, 12);
    k.position.set(this.pos.x, this.augen + this.wippAktuell, this.pos.z);
    k.rotation.set(this.nick, this.gier, 0);

    // Bildversatz (Panel)
    const v = this.versatz;
    v.x = naeher(v.x, v.zx, dt, 6);
    v.y = naeher(v.y, v.zy, dt, 6);
    const b = window.innerWidth, h = window.innerHeight;
    if (Math.abs(v.x) > 0.5 || Math.abs(v.y) > 0.5) k.setViewOffset(b, h, v.x, v.y, b, h);
    else if (k.view && k.view.enabled) k.clearViewOffset();

    // Hover nur mit Maus und wenn sich etwas geändert hat
    if (this.maus && !this.zeiger.size && (this.hoverPruefen || this.fahrt || inBewegung)) {
      this.hoverPruefen = false;
      const t = this.treffer(this.maus.x, this.maus.y);
      this._hoverSetzen(t && t.art === 'objekt' ? t.id : null, this.maus.x, this.maus.y);
    }
  }
}
