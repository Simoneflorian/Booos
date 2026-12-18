// Spielebene am Spieltisch: Spielauswahl, Einrichtung (Mensch oder Computer je Platz) und Partie im Comic-Stil.
// Regeln und Computergegner stehen in spiele/*.js; die Computer rechnen in einem Web Worker (spiele/denker.js).
// Spielstände bleiben nur in diesem Browser (localStorage „orangerie.spiele“).
import { el } from './ui.js';
import { P } from './palette.js';
import { SPIELE, MODULE } from './spiele/katalog.js';
import { ZEICHNUNGEN, zeichneEingepasst, zeichneSchachfigur } from './spiele/zeichnen.js';

const SPEICHER = 'orangerie.spiele';
const MAX_VERLAUF = 80;

const EINSTELLUNG = {
  schach: { denkPause: 550, drehbar: true },
  dame: { denkPause: 550, drehbar: true },
  muehle: { denkPause: 500 },
  viergewinnt: { denkPause: 450 },
  mensch: { denkPause: 420, sofort: true },
  backgammon: { denkPause: 380 },
};

const HINWEISE = {
  schach: 'Umwandlung: Zieht ein Bauer auf die letzte Reihe, fragt das Spiel nach der neuen Figur. Rochade: König zwei Felder Richtung Turm ziehen.',
  dame: 'Es gibt viele Dame-Varianten. Hier gilt die verbreitete deutsche Fassung; ob einfache Steine rückwärts schlagen dürfen, ist umstritten und deshalb einstellbar.',
  muehle: 'Zum Nehmen nach einer Mühle erst den Zug ausführen, dann den gegnerischen Stein antippen.',
  viergewinnt: 'Tippe einfach in die Spalte, in die dein Chip fallen soll.',
  mensch: 'Die Grundregeln folgen der verbreiteten Fassung von Schmidt Spiele. Schlagzwang und Überspringen im Ziel werden unterschiedlich gehandhabt und sind deshalb einstellbar.',
  backgammon: 'Erst den Stein antippen, dann das Ziel. Zum Abtragen das Fach rechts antippen. „Runde zurücksetzen“ nimmt deine Züge dieses Wurfs zurück.',
};

const ZWEI_FARBEN = {
  schach: [P.creme, P.maron], dame: [P.creme, P.maron], muehle: [P.creme, P.maron],
  viergewinnt: [P.safran, P.rost], backgammon: [P.creme, P.maron],
};
const sitzFarbe = (id, i) => (MODULE[id].info.sitze[i].farbe ? P[MODULE[id].info.sitze[i].farbe] : ZWEI_FARBEN[id][i]);

const WAHL = [
  { wert: 'mensch', text: 'Mensch' },
  { wert: 'leicht', text: 'Computer · leicht' },
  { wert: 'mittel', text: 'Computer · mittel' },
  { wert: 'schwer', text: 'Computer · schwer' },
];
const rolle = (s) => (s === 'mensch' ? 'Mensch' : s === 'frei' ? 'frei' : `Computer · ${s}`);

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const praefix = (pfad, weg) => weg.every((k, i) => pfad[i] === k);

/** Fairer Würfel (Rückweisung statt Modulo-Verzerrung). */
function wurf() {
  const a = new Uint8Array(1);
  do crypto.getRandomValues(a); while (a[0] >= 252);
  return 1 + (a[0] % 6);
}

function laden() {
  try {
    const d = JSON.parse(localStorage.getItem(SPEICHER));
    if (d && typeof d === 'object') return { aktuell: d.aktuell || null, partien: d.partien || {}, einrichtung: d.einrichtung || {} };
  } catch { /* defekter Eintrag: neu anfangen */ }
  return { aktuell: null, partien: {}, einrichtung: {} };
}

// ------------------------------------------------------------------ Denker (Web Worker mit Rückfallebene)
class Denker {
  constructor() {
    this.nr = 0;
    this.offen = new Map();
    this.worker = null;
    try {
      this.worker = new Worker(new URL('./spiele/denker.js', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e) => {
        const { id, zug, fehler } = e.data || {};
        const auftrag = this.offen.get(id);
        if (!auftrag) return;
        this.offen.delete(id);
        if (fehler) auftrag.nein(new Error(fehler)); else auftrag.ja(zug);
      };
      this.worker.onerror = (e) => { e.preventDefault?.(); this._ausfall(); };
    } catch {
      this.worker = null;
    }
  }

  /** Worker nicht nutzbar (z. B. Datei direkt geöffnet): offene Aufträge im Hauptthread rechnen. */
  _ausfall() {
    this.worker?.terminate();
    this.worker = null;
    for (const [id, a] of this.offen) {
      this.offen.delete(id);
      this._direkt(a.daten).then(a.ja, a.nein);
    }
  }

  _direkt({ spiel, zustand, staerke }) {
    return new Promise((ja, nein) => setTimeout(() => {
      try { ja(MODULE[spiel].kiZug(zustand, staerke)); } catch (f) { nein(f); }
    }, 30));
  }

  denke(spiel, zustand, staerke) {
    const daten = { spiel, zustand, staerke, saat: (Math.random() * 2 ** 32) >>> 0 };
    if (!this.worker) return this._direkt(daten);
    const id = ++this.nr;
    return new Promise((ja, nein) => {
      this.offen.set(id, { ja, nein, daten });
      this.worker.postMessage({ id, ...daten });
    });
  }
}

// ------------------------------------------------------------------ Spielebene
export class Brettspiele {
  /**
   * klang: Klang-Instanz, hud: für Lautmalerei, overlay: für Regeln und Auswahlfragen,
   * tisch: {spielbrett(malen|null)} am 3D-Spieltisch, tischWuerfeln(): Würfel auf dem Tisch rollen lassen,
   * beimOeffnen/beimSchliessen: Steuerung sperren und freigeben.
   */
  constructor({ klang, hud, overlay, tisch, tischWuerfeln, beimOeffnen, beimSchliessen }) {
    Object.assign(this, { klang, hud, overlay, tisch, tischWuerfeln, beimOeffnen, beimSchliessen });
    this.daten = laden();
    this.denker = null;
    this.wurzel = null;
    this.partie = null;
    this.token = 0;
    this.auswahl = [];
    this.kandidaten = [];
    this.hover = null;
    this.animation = null;
    this.denkt = false;
    this.wuerfelt = false;
    this.wuerfelBild = null;
    this.gedreht = false;
    // Eine laufende Partie liegt auch nach dem Neuladen auf dem Tisch
    const id = this.daten.aktuell;
    if (id && this.daten.partien[id] && !this.daten.partien[id].ende) this._wiederherstellen(id);
    if (this.partie) (document.fonts?.ready || Promise.resolve()).then(() => this._tisch());
  }

  get offen() { return Boolean(this.wurzel && !this.wurzel.hidden); }
  get partieLaeuft() { return Boolean(this.partie && !this.partie.ende); }

  // ---------------------------------------------------------------- Öffnen und Schließen
  oeffnen() {
    if (!this.wurzel) this._bauen();
    if (!this.denker) this.denker = new Denker();
    if (!this.offen) {
      this.wurzel.hidden = false;
      this.klang?.spiele('panel-auf');
      this.beimOeffnen?.();
    }
    if (this.partie) this._zeigePartie();
    else this._zeigeAuswahl();
    this._schleife();
  }

  schliessen() {
    if (!this.offen) return;
    this._abbrechen();
    this.wurzel.hidden = true;
    this.klang?.spiele('panel-zu');
    this.beimSchliessen?.();
    if (this.partie?.ende) { this.partie = null; this.daten.aktuell = null; this._speichern(); }
    this._tisch();
  }

  /** Escape: erst die Auswahl aufheben, dann schließen. */
  escape() {
    if (this.auswahl.length) { this.auswahl = []; return; }
    this.schliessen();
  }

  /** Tasten, solange die Spielebene offen ist. Gibt true zurück, wenn die Taste verbraucht wurde. */
  taste(e) {
    const ziel = e.target;
    if (ziel && ['BUTTON', 'SELECT', 'INPUT', 'TEXTAREA'].includes(ziel.tagName)) return false;
    if ((e.code === 'Space' || e.code === 'Enter') && this._menschWuerfelt()) { this._wuerfeln(); return true; }
    if ((e.code === 'KeyU' || e.code === 'Backspace') && this._kannZurueck()) { this._zurueck(); return true; }
    return false;
  }

  _abbrechen() {
    this.token++;
    this.denkt = false;
    this.wuerfelt = false;
    this.wuerfelBild = null;
    if (this.animation) { const fertig = this.animation.fertig; this.animation = null; fertig(); }
  }

  // ---------------------------------------------------------------- Gerüst
  _bauen() {
    this.titelEl = el('h2', { id: 'spiel-titel', text: 'Spieltisch' });
    this.zurueckKnopf = el('button', {
      class: 'rund-knopf', type: 'button', 'aria-label': 'Zur Spielauswahl', title: 'Alle Spiele',
      onclick: () => { this._abbrechen(); this._zeigeAuswahl(); },
    });
    this.zurueckKnopf.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M12.5 4 L6.5 10 L12.5 16"/></svg>';
    this.regelKnopf = el('button', { class: 'knopf klein zweit', type: 'button', onclick: () => this._regeln() }, 'Regeln');
    const zu = el('button', { class: 'rund-knopf', type: 'button', 'aria-label': 'Spieltisch schließen', title: 'Schließen (Esc)', onclick: () => this.schliessen() });
    zu.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5 L15 15 M15 5 L5 15"/></svg>';
    this.inhalt = el('div', { class: 'spiel-inhalt' });
    this.wurzel = el('div', { id: 'spielebene', class: 'spielebene', hidden: true },
      el('div', { class: 'spielkarte', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'spiel-titel' },
        el('header', { class: 'karte-kopf' }, this.zurueckKnopf, this.titelEl, this.regelKnopf, zu),
        this.inhalt));
    this.wurzel.addEventListener('pointerdown', (e) => { if (e.target === this.wurzel) this.schliessen(); });
    document.body.append(this.wurzel);
  }

  _leeren(klasse) {
    this.inhalt.replaceChildren();
    this.inhalt.className = `spiel-inhalt ${klasse}`;
    this.canvas = null;
    this.beobachter?.disconnect();
    this.beobachter = null;
  }

  // ---------------------------------------------------------------- Auswahl
  _zeigeAuswahl() {
    this._leeren('auswahl-ansicht');
    this.ansicht = 'auswahl';
    this.titelEl.textContent = 'Spieltisch';
    this.zurueckKnopf.hidden = true;
    this.regelKnopf.hidden = true;
    const karten = SPIELE.map((modul) => {
      const id = modul.info.id;
      const bild = el('canvas', { width: 396, height: 300, 'aria-hidden': 'true' });
      const gespeichert = this.daten.partien[id];
      const laeuft = gespeichert && !gespeichert.ende;
      const karte = el('button', {
        class: 'spiel-wahl', type: 'button', onclick: () => this._zeigeEinrichtung(id),
      }, bild,
      el('strong', { text: modul.info.titel }),
      el('small', { text: modul.info.kurz }),
      laeuft ? el('span', { class: 'marke', text: 'läuft' }) : null);
      requestAnimationFrame(() => {
        const ctx = bild.getContext('2d');
        ctx.fillStyle = P.pfirsich; ctx.fillRect(0, 0, 396, 300);
        zeichneEingepasst(ctx, 396, 300, id, laeuft ? gespeichert.z : modul.neu(), { tisch: true, letzter: Boolean(laeuft) });
      });
      return karte;
    });
    this.inhalt.append(
      el('div', { class: 'spiele-raster' }, ...karten),
      el('p', { class: 'hinweis spiele-fuss', text: 'Alle Spiele laufen ohne Internet direkt im Browser – gegen den Computer oder zu zweit an einem Gerät. Spielstände bleiben nur in diesem Browser.' }),
    );
  }

  // ---------------------------------------------------------------- Einrichtung
  _zeigeEinrichtung(id) {
    this._abbrechen();
    const modul = MODULE[id], info = modul.info;
    this._leeren('einrichtung-ansicht');
    this.ansicht = 'einrichtung';
    this.einrichtungId = id;
    this.titelEl.textContent = info.titel;
    this.zurueckKnopf.hidden = false;
    this.regelKnopf.hidden = false;
    const alt = this.daten.einrichtung[id] || {};
    const sitze = info.sitze.map((_, i) => alt.sitze?.[i] ?? (i === 0 ? 'mensch' : 'mittel'));
    const optionen = Object.fromEntries((info.optionen || []).map((o) => [o.id, alt.optionen?.[o.id] ?? o.standard]));
    const start = el('button', {
      class: 'knopf gross', type: 'button',
      onclick: () => {
        this.daten.einrichtung[id] = { sitze: [...sitze], optionen: { ...optionen } };
        this._starte(id, [...sitze], { ...optionen });
      },
    }, 'Los geht’s!');
    const hinweis = el('p', { class: 'hinweis', role: 'status' });
    const pruefen = () => {
      const besetzt = sitze.filter((s) => s !== 'frei').length;
      const mindestens = info.minSpieler || info.sitze.length;
      start.disabled = besetzt < mindestens;
      hinweis.textContent = start.disabled ? `Mindestens ${mindestens} Plätze müssen besetzt sein.` : '';
    };
    const zeilen = info.sitze.map((s, i) => el('label', { class: 'sitz-zeile' },
      el('span', { class: 'sitz-farbe', style: { background: sitzFarbe(id, i) }, 'aria-hidden': 'true' }, s.zeichen || ''),
      el('strong', { text: s.name }),
      el('select', { onchange: (e) => { sitze[i] = e.target.value; pruefen(); } },
        ...WAHL.map((w) => el('option', { value: w.wert, selected: sitze[i] === w.wert }, w.text)),
        info.sitzeFrei ? el('option', { value: 'frei', selected: sitze[i] === 'frei' }, 'bleibt frei') : null)));
    const optZeilen = (info.optionen || []).map((o) => el('label', { class: 'option-zeile' },
      el('input', { type: 'checkbox', checked: optionen[o.id], onchange: (e) => { optionen[o.id] = e.target.checked; } }),
      o.text));
    // Liegt schon eine Partie auf dem Tisch, ist Weiterspielen der Hauptknopf
    const gespeichert = this.daten.partien[id];
    const fortsetzen = gespeichert && !gespeichert.ende
      ? el('button', { class: 'knopf gross', type: 'button', onclick: () => { this._wiederherstellen(id); this._zeigePartie(); } }, 'Weiterspielen')
      : null;
    if (fortsetzen) { start.className = 'knopf zweit'; start.textContent = 'Neu starten'; }
    const bild = el('canvas', { width: 330, height: 250, 'aria-hidden': 'true' });
    this.inhalt.append(el('div', { class: 'spiel-einrichtung' },
      el('div', { class: 'einrichtung-kopf' }, bild, el('div', {},
        el('p', { class: 'einrichtung-kurz', text: info.kurz }),
        el('p', { class: 'hinweis', text: HINWEISE[id] }))),
      el('h3', { text: 'Wer spielt?' }),
      ...zeilen,
      optZeilen.length ? el('h3', { text: 'Varianten' }) : null,
      ...optZeilen,
      el('div', { class: 'knopf-reihe' }, fortsetzen, start),
      hinweis));
    pruefen();
    requestAnimationFrame(() => {
      const ctx = bild.getContext('2d');
      ctx.fillStyle = P.pfirsich; ctx.fillRect(0, 0, 330, 250);
      zeichneEingepasst(ctx, 330, 250, id, modul.neu(optionen), { tisch: true });
    });
    setTimeout(() => (fortsetzen || start).focus({ preventScroll: true }), 60);
  }

  // ---------------------------------------------------------------- Partie anlegen
  _partieObjekt(id, sitze, optionen, z, verlauf = []) {
    return { id, modul: MODULE[id], zeichnung: ZEICHNUNGEN[id], sitze, optionen, z, verlauf, ende: null, rundenStart: null, schritte: 0 };
  }

  _starte(id, sitze, optionen) {
    this._abbrechen();
    const modul = MODULE[id];
    const z = modul.neu({ ...optionen, aktiv: sitze.map((s) => s !== 'frei') });
    this.partie = this._partieObjekt(id, sitze, optionen, z);
    const menschen = sitze.map((s, i) => (s === 'mensch' ? i : -1)).filter((i) => i >= 0);
    this.gedreht = Boolean(EINSTELLUNG[id].drehbar && menschen.length === 1 && menschen[0] === 1);
    this.klang?.spiele('karten', { lautstaerke: 0.5 });
    this._zeigePartie();
  }

  _wiederherstellen(id) {
    const d = this.daten.partien[id];
    try {
      const p = this._partieObjekt(id, d.sitze, d.optionen || {}, d.z);
      p.modul.zuege(p.z);
      p.modul.statusText(p.z);
      this.partie = p;
      const menschen = p.sitze.map((s, i) => (s === 'mensch' ? i : -1)).filter((i) => i >= 0);
      this.gedreht = Boolean(EINSTELLUNG[id].drehbar && menschen.length === 1 && menschen[0] === 1);
    } catch (f) {
      console.warn('Gespeicherte Partie ließ sich nicht laden', f);
      delete this.daten.partien[id];
      if (this.daten.aktuell === id) this.daten.aktuell = null;
      this.partie = null;
    }
  }

  _speichern() {
    const p = this.partie;
    if (p) {
      // Nur die aktuelle Stellung speichern: Der Rückgängig-Stapel bleibt im Arbeitsspeicher,
      // damit lange Partien den localStorage (dort liegen auch die Gespräche) nicht füllen.
      this.daten.partien[p.id] = { sitze: p.sitze, optionen: p.optionen, z: p.z, ende: Boolean(p.ende) };
      this.daten.aktuell = p.ende ? null : p.id;
    }
    try { localStorage.setItem(SPEICHER, JSON.stringify(this.daten)); } catch { /* Speicher voll: Partie läuft trotzdem weiter */ }
  }

  // ---------------------------------------------------------------- Partie-Ansicht
  _zeigePartie() {
    const p = this.partie;
    if (!p) { this._zeigeAuswahl(); return; }
    this._leeren('partie-ansicht');
    this.ansicht = 'partie';
    this.titelEl.textContent = p.modul.info.titel;
    this.zurueckKnopf.hidden = false;
    this.regelKnopf.hidden = false;
    this.auswahl = [];
    this.hover = null;

    this.canvas = el('canvas', { class: 'brett', tabindex: '0', role: 'img', 'aria-label': p.modul.info.titel });
    this.canvas.addEventListener('pointerdown', (e) => this._zeiger(e, true));
    this.canvas.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') this._zeiger(e, false); });
    this.canvas.addEventListener('pointerleave', () => { this.hover = null; });
    this.endeEl = el('div', { class: 'ende-banner', hidden: true, role: 'status' });
    this.flaeche = el('div', { class: 'brett-flaeche' }, this.canvas, this.endeEl);
    this.flaeche.style.setProperty('--verhaeltnis', String(p.zeichnung.verhaeltnis));

    this.chips = p.modul.info.sitze.map((s, i) => el('div', { class: `sitz-chip${p.sitze[i] === 'frei' ? ' frei' : ''}` },
      el('span', { class: 'sitz-farbe', style: { background: sitzFarbe(p.id, i) }, 'aria-hidden': 'true' }, s.zeichen || ''),
      el('span', { text: s.name }),
      el('small', { text: rolle(p.sitze[i]) })));
    this.statusEl = el('div', { class: 'spiel-status', role: 'status', 'aria-live': 'polite' });
    this.wuerfelKnopf = el('button', { class: 'knopf gross wuerfel-knopf', type: 'button', onclick: () => this._wuerfeln() }, 'Würfeln');
    this.wuerfelFeld = el('div', { class: 'wuerfel-feld', hidden: !p.modul.info.wuerfel }, this.wuerfelKnopf);
    this.zurueckZugKnopf = el('button', { class: 'knopf', type: 'button', title: 'Letzten eigenen Zug zurücknehmen (U)', onclick: () => this._zurueck() }, '↶ Zurück');
    this.rundeKnopf = el('button', { class: 'knopf', type: 'button', onclick: () => this._rundeZuruecksetzen() }, '↶ Runde zurücksetzen');
    const knoepfe = [
      p.modul.info.wuerfel ? this.rundeKnopf : this.zurueckZugKnopf,
      EINSTELLUNG[p.id].drehbar ? el('button', { class: 'knopf', type: 'button', onclick: () => { this.gedreht = !this.gedreht; this._tisch(); } }, '⟲ Brett drehen') : null,
      el('button', { class: 'knopf', type: 'button', onclick: (e) => this._neuNachfragen(e.currentTarget) }, '✦ Neue Partie'),
    ];
    this.zugListe = el('ol', { class: 'zugliste', 'aria-label': 'Zugliste' });
    const seite = el('aside', { class: 'spiel-seite' },
      el('div', { class: 'sitz-chips' }, ...this.chips),
      this.statusEl,
      this.wuerfelFeld,
      el('div', { class: 'spiel-knoepfe' }, ...knoepfe),
      this.zugListe);
    this.inhalt.append(el('div', { class: 'spiel-partie' }, this.flaeche, seite));

    this.beobachter = new ResizeObserver(() => this._groesse());
    this.beobachter.observe(this.flaeche);
    this._groesse();
    this._weiter();
  }

  _groesse() {
    if (!this.canvas || !this.flaeche) return;
    const r = this.flaeche.getBoundingClientRect();
    const stil = getComputedStyle(this.flaeche);
    const bw = r.width - parseFloat(stil.paddingLeft) - parseFloat(stil.paddingRight);
    const bh = r.height - parseFloat(stil.paddingTop) - parseFloat(stil.paddingBottom);
    if (bw < 20 || bh < 20) return;
    const v = this.partie.zeichnung.verhaeltnis;
    let w = bw, h = w / v;
    if (h > bh) { h = bh; w = h * v; }
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.style.width = `${Math.floor(w)}px`;
    this.canvas.style.height = `${Math.floor(h)}px`;
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
  }

  // ---------------------------------------------------------------- Ablauf
  _seite() { return this.partie.modul.amZug(this.partie.z); }
  _istMensch(i) { return this.partie.sitze[i] === 'mensch'; }

  _menschWuerfelt() {
    const p = this.partie;
    return Boolean(p && this.ansicht === 'partie' && !p.ende && p.modul.info.wuerfel && p.modul.brauchtWurf(p.z)
      && this._istMensch(this._seite()) && !this.wuerfelt && !this.animation);
  }

  _menschZieht() {
    const p = this.partie;
    return Boolean(p && this.ansicht === 'partie' && !p.ende && !this.denkt && !this.animation && !this.wuerfelt
      && this._istMensch(this._seite()) && !(p.modul.info.wuerfel && p.modul.brauchtWurf(p.z)));
  }

  _kannZurueck() {
    const p = this.partie;
    // Nur wenn es eine frühere Stellung gibt, in der ein Mensch am Zug war
    return Boolean(p && !p.modul.info.wuerfel && !this.animation && p.verlauf.some((z) => this._istMensch(p.modul.amZug(z))));
  }

  async _weiter() {
    const p = this.partie;
    if (!p || this.ansicht !== 'partie') return;
    const token = this.token;
    this.auswahl = [];
    this.kandidaten = this._menschZieht() ? p.modul.zuege(p.z) : [];
    this._speichern();
    this._tisch();
    const e = p.modul.ergebnis(p.z);
    if (e) { this._ende(e); this._aktualisieren(); return; }
    this.endeEl.hidden = true;
    this._aktualisieren();
    if (!this.offen) return;
    const seite = this._seite();
    if (this._istMensch(seite)) return;
    if (p.modul.info.wuerfel && p.modul.brauchtWurf(p.z)) {
      await pause(420);
      if (token === this.token) this._wuerfeln();
      return;
    }
    this.denkt = true;
    this._aktualisieren();
    const t0 = performance.now();
    let zug = null;
    try {
      zug = await this.denker.denke(p.id, p.z, p.sitze[seite]);
    } catch (f) {
      console.error('Computerzug fehlgeschlagen', f);
    }
    if (token !== this.token) return;
    const rest = EINSTELLUNG[p.id].denkPause - (performance.now() - t0);
    if (rest > 0) await pause(rest);
    if (token !== this.token) return;
    this.denkt = false;
    if (!zug) zug = p.modul.zuege(p.z)[0];
    if (zug) await this._ausfuehren(zug);
  }

  async _wuerfeln() {
    const p = this.partie;
    if (!p || this.wuerfelt || !p.modul.info.wuerfel || !p.modul.brauchtWurf(p.z)) return;
    const token = this.token;
    const augen = p.modul.info.wuerfel === 1 ? wurf() : [wurf(), wurf()];
    this.wuerfelt = true;
    this._aktualisieren();
    this.klang?.spiele('wuerfel', { lautstaerke: 0.7 });
    this.tischWuerfeln?.();
    const start = performance.now();
    const dauer = this._istMensch(this._seite()) ? 560 : 400;
    // Die Würfel rollen sichtbar auf dem Brett; das Ergebnis steht vorher fest
    while (performance.now() - start < dauer) {
      const zufall = () => 1 + Math.floor(Math.random() * 6);
      this.wuerfelBild = { augen: p.modul.info.wuerfel === 1 ? [zufall()] : [zufall(), zufall()], dreh: (Math.random() - 0.5) * 0.9 };
      await pause(70);
      if (token !== this.token) return;
    }
    this.wuerfelBild = null;
    this.wuerfelt = false;
    p.z = p.modul.wuerfle(p.z, augen);
    p.schritte++;
    // Backgammon: Stand nach dem Wurf merken, damit eigene Teilzüge dieser Runde zurückgenommen werden können
    p.rundenStart = p.id === 'backgammon' && this._istMensch(p.modul.amZug(p.z)) && !p.modul.brauchtWurf(p.z) ? p.z : null;
    this._weiter();
  }

  async _ausfuehren(zug) {
    const p = this.partie;
    const token = this.token;
    const vorher = p.z;
    let nachher;
    try {
      nachher = p.modul.ziehe(vorher, zug);
    } catch (f) {
      console.error(f);
      this.auswahl = [];
      this._aktualisieren('Dieser Zug geht leider nicht.');
      return;
    }
    this.auswahl = [];
    this.kandidaten = [];
    const bew = this.canvas ? p.zeichnung.bewegung?.(vorher, nachher, zug, this.canvas.width, this.canvas.height, { gedreht: this.gedreht }) : null;
    p.z = nachher;
    p.schritte++;
    if (!p.modul.info.wuerfel) {
      p.verlauf.push(vorher);
      if (p.verlauf.length > MAX_VERLAUF) p.verlauf.shift();
    }
    this._aktualisieren();
    if (bew && this.offen) await this._animiere(bew);
    if (token !== this.token) return;
    this._nachZug(zug, nachher, bew);
    this._weiter();
  }

  _nachZug(zug, nachher, bew) {
    const p = this.partie;
    const name = p.id === 'viergewinnt' ? 'spiel-chip' : zug.schlag ? 'spiel-schlagen' : 'spiel-setzen';
    this.klang?.spiele(name, { lautstaerke: 0.9, rate: 0.94 + Math.random() * 0.12 });
    let wort = null;
    if (p.id === 'schach' && nachher.letzter?.schach) wort = p.modul.ergebnis(nachher) ? 'MATT!' : 'SCHACH!';
    else if (p.id === 'muehle' && zug.nimm) wort = 'MÜHLE!';
    else if (p.id === 'mensch' && zug.schlag) wort = 'RAUS!';
    else if (zug.schlag) wort = ['ZACK!', 'PENG!', 'KLONK!'][Math.floor(Math.random() * 3)];
    const ziel = bew?.punkte?.[bew.punkte.length - 1];
    if (wort && ziel && this.hud) {
      const s = this._bildschirm(ziel);
      this.hud.lautmalerei(wort, s.x, s.y - 20);
    }
  }

  _ende(e) {
    const p = this.partie;
    const neu = !p.ende;
    p.ende = e;
    this.denkt = false;
    const menschen = p.sitze.map((s, i) => (s === 'mensch' ? i : -1)).filter((i) => i >= 0);
    const namen = p.modul.info.sitze.map((s) => s.name);
    let titel;
    let klang = 'spiel-sieg';
    if (e.sieger === null || e.sieger === undefined) { titel = 'Remis!'; klang = 'fertig'; }
    else if (menschen.length === 1) {
      titel = menschen[0] === e.sieger ? 'Gewonnen!' : 'Verloren!';
      if (menschen[0] !== e.sieger) klang = 'spiel-verloren';
    } else titel = `${namen[e.sieger]} gewinnt!`;
    this.endeEl.replaceChildren(
      el('h3', { text: titel }),
      el('p', { text: e.text }),
      el('div', { class: 'knopf-reihe' },
        el('button', { class: 'knopf', type: 'button', onclick: () => this._neuePartie() }, 'Nochmal'),
        el('button', { class: 'knopf zweit', type: 'button', onclick: () => { this.endeEl.hidden = true; } }, 'Brett ansehen'),
        el('button', { class: 'knopf zweit', type: 'button', onclick: () => { this._abbrechen(); this._zeigeAuswahl(); } }, 'Andere Spiele')));
    this.endeEl.hidden = false;
    if (neu) {
      this.klang?.spiele(klang, { lautstaerke: 0.8 });
      const r = this.flaeche.getBoundingClientRect();
      this.hud?.lautmalerei(titel === 'Verloren!' ? 'MIST!' : titel === 'Remis!' ? 'REMIS!' : 'SIEG!', r.left + r.width / 2, r.top + r.height * 0.22);
      this._speichern();
    }
  }

  _neuePartie() {
    const p = this.partie;
    if (!p) return;
    this._starte(p.id, p.sitze, p.optionen);
  }

  /** Neue Partie mitten im Spiel erst nach einem zweiten Klick (ein Fehlklick soll nichts löschen). */
  _neuNachfragen(knopf) {
    const p = this.partie;
    // Backgammon schreibt Züge erst am Rundenende ins Protokoll: deshalb auch eigene Schritte zählen
    const begonnen = p && !p.ende && ((p.z.zuege || []).length > 0 || p.schritte > 0);
    if (!begonnen || knopf.dataset.sicher === 'ja') { this._neuePartie(); return; }
    knopf.dataset.sicher = 'ja';
    knopf.textContent = 'Wirklich neu?';
    knopf.classList.add('warnung');
    setTimeout(() => {
      if (!knopf.isConnected) return;
      knopf.dataset.sicher = '';
      knopf.textContent = '✦ Neue Partie';
      knopf.classList.remove('warnung');
    }, 3000);
  }

  _zurueck() {
    const p = this.partie;
    if (!this._kannZurueck()) return;
    this._abbrechen();
    let z = p.verlauf.pop();
    while (p.verlauf.length && !this._istMensch(p.modul.amZug(z))) z = p.verlauf.pop();
    p.z = z;
    p.ende = null;
    this.klang?.spiele('kassette-raus', { lautstaerke: 0.5 });
    this._weiter();
  }

  _rundeZuruecksetzen() {
    const p = this.partie;
    if (!p?.rundenStart || this.animation) return;
    p.z = p.rundenStart;
    this.klang?.spiele('kassette-raus', { lautstaerke: 0.5 });
    this._weiter();
  }

  // ---------------------------------------------------------------- Eingabe
  _feldAus(e) {
    const r = this.canvas.getBoundingClientRect();
    const x = (e.clientX - r.left) * (this.canvas.width / r.width);
    const y = (e.clientY - r.top) * (this.canvas.height / r.height);
    return this.partie.zeichnung.feldBei(x, y, this.canvas.width, this.canvas.height, this.partie.z, { gedreht: this.gedreht });
  }

  _zeiger(e, klick) {
    if (!this.partie || !this.canvas) return;
    const key = this._feldAus(e);
    if (!klick) {
      if (key !== this.hover) {
        this.hover = key;
        this.canvas.classList.toggle('zeigt', Boolean(key && this._klickbar(key)));
      }
      return;
    }
    e.preventDefault();
    this.canvas.focus({ preventScroll: true });
    if (this._menschWuerfelt()) { this._wuerfeln(); return; }
    if (!key || !this._menschZieht()) return;
    this._waehle(key);
  }

  _klickbar(key) {
    if (!this._menschZieht()) return false;
    const weg = [...this.auswahl, key];
    return this.kandidaten.some((m) => praefix(m.pfad, weg) || m.pfad[0] === key);
  }

  _waehle(key) {
    const k = this.kandidaten;
    if (this.auswahl.length === 1 && this.auswahl[0] === key) { this.auswahl = []; return; }
    let weg = [...this.auswahl, key];
    let passend = k.filter((m) => praefix(m.pfad, weg));
    if (!passend.length) {
      weg = [key];
      passend = k.filter((m) => m.pfad[0] === key);
      if (!passend.length) { this.auswahl = []; this._aktualisieren(); return; }
    }
    this.auswahl = weg;
    const voll = passend.filter((m) => m.pfad.length === weg.length);
    if (voll.length && voll.length === passend.length) { this._entscheide(voll); return; }
    if (EINSTELLUNG[this.partie.id].sofort && passend.length === 1) { this._entscheide(passend); return; }
    this.klang?.spiele('klick', { lautstaerke: 0.4 });
    this._aktualisieren();
  }

  /** Mehrere Züge mit gleichem Weg (Umwandlung, Würfelwahl): nachfragen. */
  _entscheide(zuege) {
    if (zuege.length === 1) { this._ausfuehren(zuege[0]); return; }
    const p = this.partie;
    const knoepfe = zuege.map((m) => {
      const kinder = [];
      if (p.id === 'schach') {
        const c = el('canvas', { width: 64, height: 64, 'aria-hidden': 'true', class: 'wahl-figur' });
        const zeichen = { Dame: 'q', Turm: 'r', Läufer: 'b', Springer: 'n' }[m.wahl] || 'q';
        zeichneSchachfigur(c.getContext('2d'), this._seite() === 0 ? zeichen.toUpperCase() : zeichen, 32, 33, 58, 2.2);
        kinder.push(c);
      }
      return el('button', {
        class: 'knopf wahl-knopf', type: 'button',
        onclick: () => { this.overlay.schliessen(); this._ausfuehren(m); },
      }, ...kinder, m.wahl || m.id);
    });
    const frage = p.id === 'schach' ? 'In welche Figur soll sich der Bauer verwandeln?' : 'Mit welchem Würfel?';
    this.overlay.oeffnen(p.id === 'schach' ? 'Umwandlung' : 'Würfel wählen',
      el('div', {}, el('p', { text: frage }), el('div', { class: 'knopf-reihe wahl-reihe' }, ...knoepfe)),
      { beimSchliessen: () => { if (this.auswahl.length) { this.auswahl = []; this._aktualisieren(); } } });
  }

  // ---------------------------------------------------------------- Anzeige
  _hinweis() {
    const p = this.partie;
    if (this.denkt) return 'Der Computer denkt nach';
    if (this.wuerfelt) return 'Die Würfel rollen …';
    if (this._menschWuerfelt()) return 'Würfeln: Knopf, Brett antippen oder Leertaste.';
    if (!this._menschZieht()) return '';
    if (this.auswahl.length) {
      const passend = this.kandidaten.filter((m) => praefix(m.pfad, this.auswahl));
      if (p.id === 'muehle' && passend.some((m) => m.nimm && m.pfad.length === this.auswahl.length + 1)) return 'Mühle! Tippe einen Stein der Gegenseite an, um ihn zu nehmen.';
      if (p.id === 'dame' && this.auswahl.length > 1) return 'Weiter schlagen: nächstes Feld antippen.';
      return 'Und jetzt das Zielfeld.';
    }
    if (p.id === 'viergewinnt') return 'Tippe die Spalte für deinen Chip an.';
    if (p.id === 'muehle' && p.z.setzen?.[this._seite()] > 0) return 'Tippe einen freien Punkt an, um einen Stein zu setzen.';
    if (p.id === 'mensch') return this.kandidaten.length === 1 ? 'Tippe die leuchtende Figur an.' : 'Tippe eine der leuchtenden Figuren an.';
    return 'Tippe eine eigene Figur an.';
  }

  _aktualisieren(sonderText = null) {
    const p = this.partie;
    if (!p || this.ansicht !== 'partie') return;
    const seite = this._seite();
    this.chips.forEach((c, i) => c.classList.toggle('am-zug', !p.ende && i === seite && !(p.modul.info.wuerfel && p.z.phase === 'eroeffnung')));
    const hinweis = sonderText || this._hinweis();
    const meldung = p.modul.info.wuerfel && p.z.meldung ? p.z.meldung : '';
    // replaceChildren macht aus null den Text „null“: leere Teile vorher herausfiltern
    this.statusEl.replaceChildren(...[
      el('strong', { text: p.ende ? 'Partie beendet' : p.modul.statusText(p.z) }),
      p.ende ? el('span', { class: 'meldung', text: p.ende.text }) : meldung ? el('span', { class: 'meldung', text: meldung }) : null,
      hinweis ? el('span', { text: hinweis }) : null,
    ].filter(Boolean));
    this.statusEl.classList.toggle('denkt', this.denkt);
    this.canvas?.setAttribute('aria-label', `${p.modul.info.titel}: ${p.ende ? p.ende.text : p.modul.statusText(p.z)}`);
    if (p.modul.info.wuerfel) {
      const mensch = this._menschWuerfelt();
      this.wuerfelKnopf.disabled = !mensch;
      this.wuerfelKnopf.textContent = mensch ? 'Würfeln!' : this.wuerfelt ? 'Rollt …' : 'Würfeln';
      this.rundeKnopf.hidden = !(p.id === 'backgammon' && p.rundenStart && p.z !== p.rundenStart && this._menschZieht());
    } else {
      this.zurueckZugKnopf.disabled = !this._kannZurueck();
    }
    this._zugliste();
  }

  _zugliste() {
    const p = this.partie;
    const liste = p.z.zuege || [];
    const eintraege = [];
    if (p.id === 'schach') {
      for (let i = 0; i < liste.length; i += 2) eintraege.push(`${liste[i]}${liste[i + 1] ? `   ${liste[i + 1]}` : ''}`);
    } else eintraege.push(...liste);
    const sichtbar = eintraege.slice(-150);
    const start = eintraege.length - sichtbar.length + 1;
    if (this.zugListe.dataset.anzahl === String(eintraege.length) && this.zugListe.dataset.spiel === p.id) return;
    this.zugListe.dataset.anzahl = String(eintraege.length);
    this.zugListe.dataset.spiel = p.id;
    this.zugListe.start = start;
    this.zugListe.replaceChildren(...sichtbar.map((t) => el('li', { text: t })));
    if (!sichtbar.length) this.zugListe.append(el('li', { class: 'leer', text: 'Noch keine Züge.' }));
    this.zugListe.scrollTop = this.zugListe.scrollHeight;
  }

  _ansicht() {
    const p = this.partie;
    const a = { zeit: performance.now() / 1000, gedreht: this.gedreht, auswahl: this.auswahl, hover: this.hover, seite: this._seite() };
    if (this.animation) { a.verbergen = this.animation.verbergen; a.fliegend = this.animation.fliegend; }
    if (this._menschZieht()) {
      const k = this.kandidaten;
      if (this.auswahl.length) {
        const passend = k.filter((m) => praefix(m.pfad, this.auswahl));
        a.ziele = new Set(passend.map((m) => m.pfad[this.auswahl.length]).filter(Boolean));
        a.schlagZiele = new Set(passend.filter((m) => m.schlag && m.pfad.length === this.auswahl.length + 1).map((m) => m.pfad[this.auswahl.length]));
      } else {
        a.startbar = new Set(k.map((m) => m.pfad[0]));
        if (p.id === 'viergewinnt') a.ziele = a.startbar;
        if (p.id === 'mensch' && this.hover) {
          const m = k.find((x) => x.pfad[0] === this.hover);
          if (m) { a.hoverZiel = m.pfad[1]; if (m.schlag) a.schlagZiele = new Set([m.pfad[1]]); }
        }
      }
    }
    if (this.wuerfelBild) {
      a.wuerfel = p.id === 'mensch' ? { spieler: this._seite(), augen: this.wuerfelBild.augen[0] } : this.wuerfelBild.augen;
      a.wuerfelDreh = this.wuerfelBild.dreh;
    }
    return a;
  }

  _zeichne() {
    const p = this.partie;
    if (!p || !this.canvas || this.ansicht !== 'partie') return;
    const ctx = this.canvas.getContext('2d');
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    p.zeichnung.zeichne(ctx, this.canvas.width, this.canvas.height, p.z, this._ansicht());
  }

  _bildschirm(pt) {
    const r = this.canvas.getBoundingClientRect();
    return { x: r.left + pt.x * (r.width / this.canvas.width), y: r.top + pt.y * (r.height / this.canvas.height) };
  }

  /** Malt die aktuelle Partie auf die Tischplatte im 3D-Raum (oder legt die Abenteuerkarte zurück). */
  _tisch() {
    if (!this.tisch) return;
    const p = this.partie;
    if (p && (!p.ende || this.offen)) {
      const { id, z } = p;
      this.tisch.spielbrett((ctx, w, h) => zeichneEingepasst(ctx, w, h, id, z, { tisch: true }));
    } else this.tisch.spielbrett(null);
  }

  // ---------------------------------------------------------------- Animation
  _animiere(bew) {
    return new Promise((fertig) => {
      const pk = bew.punkte;
      const segmente = Math.max(1, pk.length - 1);
      const dauer = bew.huepfen ? 95 * segmente + 90 : bew.fallen ? 300 * (bew.dauerFaktor || 1) : 240 + 90 * (segmente - 1);
      this.animation = {
        start: performance.now(), dauer, bew, segmente, verbergen: bew.verbergen,
        fliegend: { x: pk[0].x, y: pk[0].y, malen: bew.malen }, fertig,
      };
    });
  }

  _animationsSchritt(jetzt) {
    const an = this.animation;
    const { bew, segmente } = an;
    const pk = bew.punkte;
    const t = Math.min(1, (jetzt - an.start) / an.dauer);
    let x, y;
    if (bew.fallen) {
      const e = t < 0.8 ? (t / 0.8) ** 2 : 1;
      const prall = t < 0.8 ? 0 : Math.sin(((t - 0.8) / 0.2) * Math.PI) * 0.09;
      x = pk[0].x;
      y = pk[0].y + (pk[1].y - pk[0].y) * e - Math.abs(pk[1].y - pk[0].y) * prall;
    } else {
      const lauf = bew.huepfen ? t : t * t * (3 - 2 * t);
      const pos = lauf * segmente;
      const i = Math.min(segmente - 1, Math.floor(pos));
      const f = pos - i;
      const a = pk[i], b = pk[Math.min(pk.length - 1, i + 1)];
      const abstand = Math.hypot(b.x - a.x, b.y - a.y);
      x = a.x + (b.x - a.x) * f;
      y = a.y + (b.y - a.y) * f - Math.sin(f * Math.PI) * (bew.huepfen ? abstand * 0.45 : Math.min(abstand * 0.22, this.canvas.width * 0.05));
    }
    an.fliegend.x = x;
    an.fliegend.y = y;
    if (t >= 1) {
      this.animation = null;
      an.fertig();
    }
  }

  _schleife() {
    if (this.laeuft) return;
    this.laeuft = true;
    const schritt = () => {
      if (!this.offen) { this.laeuft = false; return; }
      if (this.animation) this._animationsSchritt(performance.now());
      this._zeichne();
      requestAnimationFrame(schritt);
    };
    requestAnimationFrame(schritt);
  }

  // ---------------------------------------------------------------- Regeln
  _regeln() {
    const id = this.ansicht === 'partie' ? this.partie?.id : this.einrichtungId;
    if (!id) return;
    const info = MODULE[id].info;
    this.overlay.oeffnen(`Regeln: ${info.titel}`, el('div', { class: 'regeln' },
      ...info.regeln.map((r) => el('p', { text: r })),
      el('p', { class: 'hinweis', text: HINWEISE[id] }),
      el('h3', { text: 'Bedienung' }),
      el('p', { text: 'Figur antippen, dann das Ziel. Ein zweites Antippen hebt die Auswahl auf. Würfelspiele: Leertaste oder Knopf. U nimmt einen Zug zurück (nicht bei Würfelspielen). Esc schließt den Spieltisch – die Partie bleibt gespeichert.' })));
  }
}
