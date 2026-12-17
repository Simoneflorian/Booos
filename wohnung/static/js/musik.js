// Hintergrundmusik: spielt die Stücke aus musik/musik.json nacheinander in gemischter Reihenfolge.
// Man kann jederzeit weiterschalten oder ein Stück aus der Plattenkiste wählen.

const PAUSE_ZWISCHEN = 2.4;   // Sekunden Stille zwischen zwei Stücken
const GRUNDPEGEL = 0.5;

function gemischt(liste) {
  const a = [...liste];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export class Musik {
  /** klang: die Klang-Instanz (liefert AudioContext und Musik-Bus), speicher: für das zuletzt gespielte Stück */
  constructor(klang, speicher) {
    this.klang = klang;
    this.speicher = speicher;
    this.stuecke = [];
    this.reihe = [];
    this.pos = -1;
    this.aktuell = null;        // { stueck, quelle, gain, start, versatz }
    this.an = false;
    this.cache = new Map();     // id -> Promise<AudioBuffer>
    this.lauscher = new Set();
    this.zaehler = 0;
    this.weiterTimer = null;
    this.duck = 1;
    this.fortsetzen = null;     // { id, versatz } nach dem Ausschalten
  }

  get verfuegbar() { return this.stuecke.length > 0; }
  get jetzt() { return this.aktuell?.stueck || null; }

  async laden() {
    try {
      const antwort = await fetch('musik/musik.json');
      if (!antwort.ok) throw new Error(antwort.status);
      const m = await antwort.json();
      this.stuecke = (m.stuecke || []).filter((s) => s.id && s.datei);
    } catch (e) {
      console.warn('Keine Musikstücke gefunden, nutze die kurze Schleife.', e);
      this.stuecke = [];
    }
    return this.stuecke;
  }

  beiWechsel(fn) { this.lauscher.add(fn); return () => this.lauscher.delete(fn); }
  _melde(art) { for (const fn of this.lauscher) fn(art, this.jetzt); }

  _ausgang() {
    const ctx = this.klang.ctx;
    if (!ctx) return null;
    if (!this.ausgang) {
      this.ausgang = ctx.createGain();
      this.ausgang.gain.value = GRUNDPEGEL * this.duck;
      this.ausgang.connect(this.klang.busse.musik);
    }
    return this.ausgang;
  }

  _neueReihe(nichtZuerst) {
    let r = gemischt(this.stuecke);
    if (r.length > 1 && r[0].id === nichtZuerst) r = [...r.slice(1), r[0]];
    this.reihe = r;
    this.pos = -1;
  }

  _puffer(stueck) {
    if (!this.cache.has(stueck.id)) {
      const p = fetch('musik/' + stueck.datei)
        .then((a) => { if (!a.ok) throw new Error(`HTTP ${a.status}`); return a.arrayBuffer(); })
        .then((daten) => this.klang.ctx.decodeAudioData(daten));
      p.catch(() => this.cache.delete(stueck.id));
      this.cache.set(stueck.id, p);
      // höchstens drei dekodierte Stücke im Speicher halten (je ~35 MB)
      while (this.cache.size > 3) {
        const alt = [...this.cache.keys()].find((id) => id !== stueck.id && id !== this.jetzt?.id);
        if (!alt) break;
        this.cache.delete(alt);
      }
    }
    return this.cache.get(stueck.id);
  }

  _naechstesStueck() {
    if (!this.reihe.length) this._neueReihe(this.speicher?.einstellung('letztesStueck'));
    return this.reihe[(this.pos + 1) % this.reihe.length];
  }

  _vorladen() {
    if (!this.verfuegbar || !this.klang.ctx) return;
    const n = this._naechstesStueck();
    if (n && n.id !== this.jetzt?.id) this._puffer(n).catch(() => {});
  }

  /** Schaltet die Musik ein oder aus (aus = Position merken, beim Einschalten dort weiter). */
  setzeAn(an) {
    this.an = an;
    if (!this.klang.ctx || !this.verfuegbar) return;
    if (an) {
      if (this.aktuell) return;
      if (this.fortsetzen) {
        const { id, versatz } = this.fortsetzen;
        this.fortsetzen = null;
        this.spiele(id, { versatz, weich: true });
      } else {
        this.weiter({ weich: true });
      }
    } else {
      clearTimeout(this.weiterTimer);
      if (this.aktuell) {
        const k = this.aktuell;
        this.fortsetzen = { id: k.stueck.id, versatz: this._position(k) };
        this._stoppe(k, 0.6);
        this.aktuell = null;
        this._melde('aus');
      }
    }
  }

  _position(k) {
    return k.versatz + Math.max(0, this.klang.ctx.currentTime - k.start);
  }

  _stoppe(k, blende = 0.8) {
    if (!k) return;
    const ctx = this.klang.ctx;
    k.gestoppt = true;
    try {
      k.gain.gain.cancelScheduledValues(ctx.currentTime);
      k.gain.gain.setTargetAtTime(0, ctx.currentTime, blende / 4);
      k.quelle.stop(ctx.currentTime + blende + 0.1);
    } catch { /* schon gestoppt */ }
  }

  /** Nächstes Stück in der gemischten Reihe. */
  weiter({ weich = true } = {}) {
    if (!this.verfuegbar) return;
    if (!this.reihe.length) this._neueReihe(this.speicher?.einstellung('letztesStueck'));
    this.pos += 1;
    if (this.pos >= this.reihe.length) this._neueReihe(this.jetzt?.id);
    if (this.pos < 0) this.pos = 0;
    return this.spiele(this.reihe[this.pos].id, { weich, ausReihe: true });
  }

  /** Ein bestimmtes Stück auflegen (aus der Plattenkiste). */
  async spiele(id, { versatz = 0, weich = true, ausReihe = false } = {}) {
    const stueck = this.stuecke.find((s) => s.id === id);
    const ctx = this.klang.ctx;
    const ausgang = this._ausgang();
    if (!stueck || !ctx || !ausgang) return;
    if (!ausReihe) {
      const i = this.reihe.findIndex((s) => s.id === id);
      if (i >= 0) this.pos = i;
    }
    this.an = true;
    this.fortsetzen = null;
    clearTimeout(this.weiterTimer);
    const nummer = ++this.zaehler;
    this._melde('laedt');
    let puffer;
    try {
      puffer = await this._puffer(stueck);
    } catch (e) {
      console.warn('Stück konnte nicht geladen werden:', stueck.datei, e);
      if (nummer === this.zaehler) this._melde('fehler');
      return;
    }
    if (nummer !== this.zaehler || !this.an) return;   // inzwischen anders entschieden
    const alt = this.aktuell;
    this._stoppe(alt, weich ? 1.2 : 0.15);
    const quelle = ctx.createBufferSource();
    quelle.buffer = puffer;
    const gain = ctx.createGain();
    const t = ctx.currentTime + (alt ? 0.25 : 0.05);
    gain.gain.setValueAtTime(0, t);
    gain.gain.setTargetAtTime(1, t, versatz > 0 ? 0.25 : 0.02);
    quelle.connect(gain).connect(ausgang);
    versatz = Math.min(Math.max(0, versatz), Math.max(0, puffer.duration - 1));
    quelle.start(t, versatz);
    const k = { stueck, quelle, gain, start: t, versatz, gestoppt: false };
    quelle.onended = () => {
      try { quelle.disconnect(); gain.disconnect(); } catch { /* egal */ }
      if (k.gestoppt || this.aktuell !== k) return;
      this.aktuell = null;
      this._melde('pause');
      this.weiterTimer = setTimeout(() => { if (this.an && !this.aktuell) this.weiter(); }, PAUSE_ZWISCHEN * 1000);
    };
    this.aktuell = k;
    this.speicher?.einstellung('letztesStueck', stueck.id);
    this._melde('wechsel');
    setTimeout(() => this._vorladen(), 4000);
  }

  /** Musik leiser stellen (z. B. im Bett beim Träumen), 1 = normal. */
  ducken(faktor) {
    if (Math.abs(faktor - this.duck) < 0.01) return;
    this.duck = faktor;
    if (this.ausgang) this.ausgang.gain.setTargetAtTime(GRUNDPEGEL * faktor, this.klang.ctx.currentTime, 0.4);
  }
}
