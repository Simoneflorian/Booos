// Comic-Bausteine der Oberfläche: Titelkarte, HUD, Schwebeschild, Lautmalerei, Overlay-Karten
// sowie die Inhalte Kassettenkiste, Leerkassette, Kassettenturm-Übersicht, Grundriss und Hilfe.
import { RAEUME, TUEREN } from './wohnung.js';
import { P } from './palette.js';
import { zeichneKassette } from './objekte.js';

export const $ = (id) => document.getElementById(id);

/** Element bauen, ohne innerHTML (Kinder: Strings werden zu Text). */
export function el(tag, attrs = {}, ...kinder) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const kind of kinder.flat()) {
    if (kind === null || kind === undefined || kind === false) continue;
    e.append(kind instanceof Node ? kind : document.createTextNode(String(kind)));
  }
  return e;
}

/** Kürzt an einer Wortgrenze und hängt „…“ an. */
export function kuerze(text, n) {
  const t = (text || '').trim();
  if (t.length <= n) return t;
  const schnitt = t.slice(0, n);
  const leer = schnitt.lastIndexOf(' ');
  return (leer > n * 0.6 ? schnitt.slice(0, leer) : schnitt).replace(/[\s,;:.(–-]+$/, '') + ' …';
}

const SVG = 'http://www.w3.org/2000/svg';
function svg(tag, attrs = {}, ...kinder) {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  for (const kind of kinder) e.append(kind instanceof Node ? kind : document.createTextNode(String(kind)));
  return e;
}

/** Kleines Kassettenbild als Canvas (für Karten und Panel). */
export function kassettenBild(eintrag, b = 160, h = 100) {
  const c = el('canvas', { width: b * 2, height: h * 2, 'aria-hidden': 'true' });
  malKassette(c, eintrag);
  return c;
}

export function malKassette(c, eintrag) {
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, c.width, c.height);
  if (eintrag) {
    zeichneKassette(ctx, 0, 0, c.width, c.height, eintrag.etikett || eintrag.titel, eintrag.farbe || P.orange);
  } else {
    // leerer Schacht
    const b = c.width, h = c.height, r = h * 0.12;
    ctx.setLineDash([b * 0.04, b * 0.03]);
    ctx.lineWidth = b * 0.025;
    ctx.strokeStyle = P.zimt;
    ctx.beginPath();
    ctx.roundRect(b * 0.04, h * 0.06, b * 0.92, h * 0.88, r);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = P.zimt;
    ctx.font = `${Math.round(h * 0.3)}px Bangers, Impact, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('OFFEN', b / 2, h * 0.53);
  }
}

// ------------------------------------------------------------------ Titelkarte
export class Titel {
  constructor() {
    this.wurzel = $('titel');
    this.statusEl = $('titel-status');
    this.balken = $('ladebalken');
    this.knopf = $('eintreten');
  }
  status(text) { this.statusEl.textContent = text; }
  fortschritt(p) { this.balken.style.width = `${Math.round(Math.max(0, Math.min(1, p)) * 100)}%`; }
  bereit(beimEintreten) {
    this.knopf.disabled = false;
    this.knopf.focus({ preventScroll: true });
    this.knopf.addEventListener('click', () => beimEintreten(), { once: true });
  }
  weg() {
    this.wurzel.classList.add('weg');
    setTimeout(() => { this.wurzel.hidden = true; }, 850);
  }
}

// ------------------------------------------------------------------ HUD
export class Hud {
  constructor() {
    this.wurzel = $('hud');
    this.schild = $('raumschild');
    this.modusEl = $('modus');
    this.schwebeEl = $('schild');
    this.ebene = $('lautmalerei-ebene');
  }
  zeigen() { this.wurzel.hidden = false; }

  raum(id) {
    const name = RAEUME[id]?.name;
    if (!name || this.schild.textContent === name) return;
    this.schild.textContent = name;
    this.schild.classList.remove('wechsel');
    void this.schild.offsetWidth;
    this.schild.classList.add('wechsel');
    setTimeout(() => this.schild.classList.remove('wechsel'), 380);
  }

  modus(art, text) {
    this.modusEl.replaceChildren(el('span', { class: `punkt ${art}` }), text);
    this.modusEl.title = text;
  }

  schwebe(titel, unter, x, y) {
    const s = this.schwebeEl;
    if (!titel) { s.hidden = true; return; }
    if (s.dataset.titel !== titel + '|' + unter) {
      s.replaceChildren(titel, unter ? el('small', { text: unter }) : null);
      s.dataset.titel = titel + '|' + unter;
    }
    s.hidden = false;
    const rand = 90;
    s.style.left = `${Math.max(rand, Math.min(window.innerWidth - rand, x))}px`;
    s.style.top = `${Math.max(70, y - 12)}px`;
  }

  /** Plattenschild unten rechts: zeigt das laufende Stück (oder blendet sich aus). */
  platte(stueck, zustand) {
    const schild = $('plattenschild');
    if (!schild) return;
    if (!stueck && zustand !== 'laedt' && zustand !== 'pause') { schild.hidden = true; return; }
    schild.hidden = false;
    const name = zustand === 'laedt' ? 'Platte wird aufgelegt …' : zustand === 'pause' ? 'Gleich kommt die nächste Platte …' : stueck.titel;
    const span = $('platte-name');
    if (span.textContent !== name) {
      span.textContent = name;
      schild.classList.remove('neu');
      void schild.offsetWidth;
      schild.classList.add('neu');
    }
    schild.classList.toggle('laeuft', zustand === 'wechsel');
  }

  lautmalerei(text, x, y) {
    if (!text) return;
    const e = el('div', { class: 'lautmalerei', text });
    const rand = 120;
    e.style.left = `${Math.max(rand, Math.min(window.innerWidth - rand, x))}px`;
    e.style.top = `${Math.max(90, Math.min(window.innerHeight - 90, y))}px`;
    e.style.setProperty('--dreh', `${(Math.random() * 16 - 8).toFixed(1)}deg`);
    this.ebene.append(e);
    setTimeout(() => e.remove(), 1350);
  }
}

// ------------------------------------------------------------------ Overlay-Karte
export class Overlay {
  constructor() {
    this.wurzel = $('overlay');
    this.titelEl = $('overlay-titel');
    this.inhalt = $('overlay-inhalt');
    this.beimSchliessen = null;
    $('overlay-zu').addEventListener('click', () => this.schliessen());
    this.wurzel.addEventListener('pointerdown', (e) => { if (e.target === this.wurzel) this.schliessen(); });
  }
  get offen() { return !this.wurzel.hidden; }
  oeffnen(titel, inhalt, { beimSchliessen = null } = {}) {
    this.titelEl.textContent = titel;
    this.beimSchliessen = beimSchliessen;
    this.wurzel.hidden = false;
    this.inhalt.replaceChildren(inhalt);
    // Erst sichtbar machen, dann nach oben: an versteckten Elementen wirkt scrollTop nicht.
    this.inhalt.scrollTop = 0;
    setTimeout(() => {
      this.inhalt.querySelector('button, input, textarea')?.focus({ preventScroll: true });
      this.inhalt.scrollTop = 0;
    }, 60);
  }
  schliessen() {
    if (this.wurzel.hidden) return;
    this.wurzel.hidden = true;
    this.inhalt.replaceChildren();
    const f = this.beimSchliessen;
    this.beimSchliessen = null;
    f?.();
  }
}

// ------------------------------------------------------------------ Kassettenkiste
/**
 * Auswahl einer Kassette für einen Schacht.
 * opt: objekt {id, daten}, speicher, status (Brückenstatus), beiWahl(id|null), beiNeu(), beiBearbeiten(id)
 */
export function kassettenKiste({ objekt, speicher, status, beiWahl, beiNeu, beiBearbeiten }) {
  const thema = objekt.daten.thema;
  const aktuell = speicher.kassetteVon(objekt.id);
  const alle = speicher.alle();
  const passend = alle.filter((k) => (k.passt_zu || []).includes(thema));
  const rest = alle.filter((k) => !(k.passt_zu || []).includes(thema));

  const karte = (k) => {
    const steckt = speicher.steckIn(k.id).filter((o) => o !== objekt.id);
    const info = status?.kassetten?.[k.id];
    const marke = k.id === aktuell ? el('span', { class: 'marke', text: 'steckt hier' })
      : k.eigen ? el('span', { class: 'marke', text: 'eigene' })
        : info && info.skill_gefunden === false ? el('span', { class: 'marke fehlt', text: 'Skill?' }) : null;
    const knopf = el('button', {
      class: `kassetten-karte${(k.passt_zu || []).includes(thema) ? ' passt' : ''}${k.id === aktuell ? ' steckt' : ''}`,
      type: 'button',
      title: k.beschreibung || k.titel,
      onclick: () => beiWahl(k.id),
    }, kassettenBild(k), el('strong', { text: k.titel }),
    el('small', { text: kuerze(k.beschreibung, 110) }),
    steckt.length ? el('small', { text: `auch im ${steckt.map((o) => speicher.register.objekte[o]?.titel || o).join(', ')}` }) : null,
    marke);
    if (k.eigen) {
      knopf.append(el('small', {}, el('a', {
        href: '#', text: 'bearbeiten',
        onclick: (e) => { e.preventDefault(); e.stopPropagation(); beiBearbeiten(k.id); },
      })));
    }
    return knopf;
  };

  const leer = el('button', { class: 'kassetten-karte leer-kassette', type: 'button', onclick: () => beiWahl(null) },
    kassettenBild(null), el('strong', { text: 'Schacht leer lassen' }),
    el('small', { text: 'Der Gegenstand antwortet dann in seiner Grundrolle – sofort nutzbar.' }));
  const neu = el('button', { class: 'kassetten-karte leer-kassette', type: 'button', onclick: () => beiNeu() },
    el('div', { style: { fontFamily: 'var(--comic)', fontSize: '2.4rem', lineHeight: '1' }, text: '+' }),
    el('strong', { text: 'Leerkassette bespielen' }),
    el('small', { text: 'Eigene KI-Anwendung: Name, Anweisungen und optional ein lokaler Skill.' }));

  return el('div', {},
    el('p', { class: 'hinweis', text: `Was soll in den Schacht vom ${objekt.daten.titel}? Hervorgehoben: passt thematisch.` }),
    passend.length ? el('h3', { text: 'Passt gut' }) : null,
    passend.length ? el('div', { class: 'kassetten-raster' }, passend.map(karte)) : null,
    el('h3', { text: passend.length ? 'Alle anderen' : 'Alle Kassetten' }),
    el('div', { class: 'kassetten-raster' }, rest.map(karte), leer, neu),
  );
}

const FARBEN = [P.kuerbis, P.orange, P.mandarine, P.safran, P.honig, P.koralle, P.rost, P.terrakotta, P.kupfer, P.karamell];

/** Formular für eine selbst bespielte Kassette. */
export function leerkassette({ vorlage = null, beiSpeichern, beiEntfernen = null, beiAbbruch }) {
  let farbe = vorlage?.farbe || P.orange;
  const titel = el('input', { type: 'text', maxlength: '60', required: true, placeholder: 'z. B. Bewerbungs-Coach', value: vorlage?.titel || '' });
  const etikett = el('input', { type: 'text', maxlength: '22', placeholder: 'Etikett (Großbuchstaben)', value: vorlage?.etikett || '' });
  const skill = el('input', { type: 'text', maxlength: '80', placeholder: 'optional, z. B. mein-skill', value: vorlage?.skill || '' });
  const anweisungen = el('textarea', { maxlength: '8000', placeholder: 'Was soll diese Kassette tun? Rolle, Ablauf, Regeln, Format der Antworten …' });
  anweisungen.value = vorlage?.anweisungen || '';
  const ablage = el('input', { type: 'checkbox' });
  ablage.checked = vorlage ? vorlage.ablage !== false : true;
  const vorschau = el('canvas', { width: 320, height: 200, style: { width: '160px', height: '100px' }, 'aria-hidden': 'true' });
  const neuMalen = () => malKassette(vorschau, { etikett: (etikett.value || titel.value || 'LEERKASSETTE').toUpperCase(), farbe });
  const farbKnoepfe = FARBEN.map((f) => el('button', {
    type: 'button', style: { background: f }, 'aria-label': `Farbe ${f}`, 'aria-pressed': String(f === farbe),
    onclick: (e) => {
      farbe = f;
      for (const k of farbKnoepfe) k.setAttribute('aria-pressed', String(k === e.currentTarget));
      neuMalen();
    },
  }));
  titel.addEventListener('input', neuMalen);
  etikett.addEventListener('input', neuMalen);
  setTimeout(neuMalen, 0);

  const form = el('form', { class: 'formular', onsubmit: (e) => {
    e.preventDefault();
    if (!titel.value.trim()) { titel.focus(); return; }
    beiSpeichern({
      titel: titel.value.trim(), etikett: etikett.value.trim() || titel.value.trim(), farbe, skill: skill.value.trim(),
      anweisungen: anweisungen.value.trim(), ablage: ablage.checked,
    });
  } },
  vorschau,
  el('label', {}, 'Name der Kassette', titel),
  el('label', {}, 'Etikett', etikett),
  el('label', {}, 'Farbe', el('div', { class: 'farbwahl' }, farbKnoepfe)),
  el('label', {}, 'Anweisungen (werden an Claude Code als Zusatz-Systemprompt übergeben)', anweisungen),
  el('label', {}, 'Lokaler Skill (Name des Ordners unter deinen Claude-Skills, optional)', skill),
  el('label', { style: { display: 'flex', gap: '8px', alignItems: 'center' } }, ablage, 'Dateien ablegen erlauben (Büroklammer)'),
  el('p', { class: 'hinweis', text: 'Die Kassette wird nur in diesem Browser gespeichert. Der Skill-Inhalt bleibt auf deinem Rechner und wird erst beim Senden von der Brücke gelesen.' }),
  el('div', { class: 'knopf-reihe' },
    el('button', { class: 'knopf', type: 'submit', text: vorlage ? 'Speichern' : 'Bespielen & einlegen' }),
    el('button', { class: 'knopf zweit', type: 'button', text: 'Abbrechen', onclick: () => beiAbbruch() }),
    beiEntfernen ? el('button', { class: 'knopf warnung', type: 'button', text: 'Kassette wegwerfen', onclick: () => beiEntfernen() }) : null,
  ));
  return form;
}

// ------------------------------------------------------------------ Kassettenturm-Übersicht
export function turmUebersicht({ objekte, speicher, beiWaehlen, beiHingehen }) {
  const zeilen = [...objekte.values()].filter((o) => o.schacht).map((o) => {
    const k = speicher.eintrag(speicher.kassetteVon(o.id));
    return el('li', { class: 'mit-ziel' },
      el('button', { type: 'button', title: 'Kassette wechseln', onclick: () => beiWaehlen(o.id) },
        el('strong', { text: o.daten.titel }),
        el('small', { text: `${RAEUME[o.daten.raum]?.name || ''} · ${k ? k.titel : 'offener Slot'}` })),
      el('button', {
        type: 'button', class: 'hin', title: `Zum ${o.daten.titel} gehen`, 'aria-label': `Zum ${o.daten.titel} gehen`,
        onclick: () => beiHingehen(o.id),
      }, 'Hin ➜'));
  });
  return el('div', {},
    el('p', { class: 'hinweis', text: 'Jeder Gegenstand hat einen Schacht. Tippe auf einen Eintrag, um eine andere Kassette einzulegen – offene Schächte sind trotzdem nutzbar.' }),
    el('ul', { class: 'objekt-liste' }, zeilen));
}

// ------------------------------------------------------------------ Grundriss
const RAUMFARBE = {
  wohnzimmer: P.mandarine, kueche: P.safran, bad: P.koralle, arbeitszimmer: P.karamell, schlafzimmer: P.terrakotta,
};

export function grundriss({ objekte, speicher, position, gier, beiRaum, beiObjekt }) {
  const rand = 0.6;
  const vb = `${-11 - rand} ${-6 - rand} ${22 + rand * 2} ${12 + rand * 2}`;
  const karte = svg('svg', { viewBox: vb, class: 'grundriss', role: 'img', 'aria-label': 'Grundriss der Wohnung' });
  for (const [id, r] of Object.entries(RAEUME)) {
    karte.append(svg('rect', {
      class: 'raum', x: r.x0, y: r.z0, width: r.x1 - r.x0, height: r.z1 - r.z0, rx: 0.25, fill: RAUMFARBE[id],
      onclick: () => beiRaum(id),
    }, svg('title', {}, r.name)));
  }
  for (const t of TUEREN) {
    karte.append(svg('rect', { x: t.x - 0.16, y: t.z - 0.6, width: 0.32, height: 1.2, fill: P.creme, 'pointer-events': 'none' }));
  }
  // Punkte etwas vom Gegenstand Richtung Standplatz gezogen, damit sie nicht in der Wand kleben
  const punkte = [...objekte.values()].map((o, i) => {
    const b = o.blick, p = o.anker;
    return { o, nummer: i + 1, x: b.x + (p.x - b.x) * 0.25, z: b.z + (p.z - b.z) * 0.25 };
  });
  // Raumnamen dorthin, wo kein Punkt und nicht der eigene Pfeil liegt (oben bevorzugt)
  const hindernisse = [...punkte, { x: position.x, z: position.z }];
  for (const r of Object.values(RAEUME)) {
    const breite = Math.min(r.x1 - r.x0 - 0.3, r.name.length * 0.36);
    const mitte = (r.x0 + r.x1) / 2;
    let platz = null, kosten = Infinity;
    for (const f of [0.17, 0.3, 0.5, 0.7, 0.84]) {
      const y = r.z0 + (r.z1 - r.z0) * f;
      let k = f * 0.4;
      for (const h of hindernisse) {
        const d = Math.hypot(Math.max(0, Math.abs(h.x - mitte) - breite / 2), Math.max(0, Math.abs(h.z - y) - 0.32));
        if (d < 0.55) k += (0.55 - d) * 10;
      }
      if (k < kosten) { kosten = k; platz = y; }
    }
    karte.append(svg('text', { class: 'raumname', x: mitte, y: platz + 0.22 }, r.name));
  }
  for (const { o, nummer, x, z } of punkte) {
    const k = speicher.eintrag(speicher.kassetteVon(o.id));
    karte.append(svg('g', { class: 'punkt', onclick: () => beiObjekt(o.id) },
      svg('title', {}, `${o.daten.titel}${o.schacht ? ' · ' + (k ? k.titel : 'offener Slot') : ''}`),
      svg('circle', { cx: x, cy: z, r: 0.44, fill: o.schacht ? (k?.farbe || P.creme) : P.sand }),
      svg('text', { x, y: z + 0.18 }, String(nummer))));
  }
  // Du bist hier (Pfeil in Blickrichtung)
  const dx = -Math.sin(gier), dz = -Math.cos(gier);
  const px = position.x, pz = position.z;
  const spitze = `${px + dx * 0.55},${pz + dz * 0.55} ${px - dz * 0.3 - dx * 0.2},${pz + dx * 0.3 - dz * 0.2} ${px + dz * 0.3 - dx * 0.2},${pz - dx * 0.3 - dz * 0.2}`;
  karte.append(svg('polygon', { class: 'ich', points: spitze }, svg('title', {}, 'Du')));

  const liste = el('ul', { class: 'objekt-liste' }, [...objekte.values()].map((o, i) => {
    const k = speicher.eintrag(speicher.kassetteVon(o.id));
    return el('li', {}, el('button', { type: 'button', onclick: () => beiObjekt(o.id) },
      el('strong', {}, el('span', { class: 'nr', text: String(i + 1) }), o.daten.titel),
      el('small', { text: `${RAEUME[o.daten.raum]?.name || ''}${o.schacht ? ' · ' + (k ? k.titel : 'offener Slot') : ''}` })));
  }));
  return el('div', {},
    el('p', { class: 'hinweis', text: 'Tippe auf einen Raum oder einen Gegenstand, um hinzugleiten.' }),
    karte, liste);
}

// ------------------------------------------------------------------ Hilfe
// ------------------------------------------------------------------ Plattenkiste
const HUELLEN = ['var(--kuerbis)', 'var(--rost)', 'var(--zimt)', 'var(--koralle)', 'var(--mandarine)', 'var(--terrakotta)', 'var(--honig)'];

/** Auswahl der Musikstücke. opt: musik (Musik-Instanz), beiWahl(id) */
export function plattenkiste({ musik, beiWahl }) {
  const jetzt = musik.jetzt?.id;
  const minuten = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
  const karten = musik.stuecke.map((st, i) => el('button', {
    class: `platte-karte${st.id === jetzt ? ' laeuft' : ''}`, type: 'button', style: `--farbe: ${HUELLEN[i % HUELLEN.length]}`,
    'aria-label': `${st.titel} auflegen`, onclick: () => beiWahl(st.id),
  },
  el('div', { class: 'huelle', 'aria-hidden': 'true' }, el('span', { text: st.titel })),
  el('div', { class: 'text' },
    el('strong', { text: st.titel }),
    el('span', { text: st.beschreibung || '' }),
    el('small', { text: `${minuten(st.dauer || 0)}${st.id === jetzt ? ' · läuft gerade' : ''}` }))));
  return el('div', {},
    el('p', { text: 'Der Plattenspieler legt die Stücke von selbst nacheinander auf, in gemischter Reihenfolge. Hier legst du eins direkt auf. Weiterschalten geht auch mit dem Knopf unten rechts oder der Taste N.' }),
    el('div', { class: 'plattenkiste' }, ...karten),
    el('p', { class: 'hinweis', text: 'Eigene Kompositionen im Geist alter Rätsel-Abenteuer (Akkordeon, Walzer, Pizzicato) mit einer Prise 70er – komplett aus Code synthetisiert.' }));
}

export function hilfe({ modusText }) {
  const taste = (t, beschreibung) => [el('span', {}, ...t.split(' ').map((x) => el('kbd', { text: x }))), el('span', { text: beschreibung })];
  return el('div', {},
    el('h3', { text: 'So bewegst du dich' }),
    el('div', { class: 'tasten' },
      ...taste('Klick', 'auf einen Gegenstand: hingehen und Panel öffnen'),
      ...taste('Klick', 'auf den Boden: dorthin gleiten'),
      ...taste('Ziehen', 'umschauen (Maus oder Finger)'),
      ...taste('W A S D', 'laufen (Pfeiltasten gehen auch, Q/E drehen)'),
      ...taste('Mausrad', 'kleine Schritte vor und zurück'),
      ...taste('M', 'Grundriss und Schnellreise'),
      ...taste('K', 'Kassettenkiste: alle Schächte belegen'),
      ...taste('N', 'nächstes Musikstück'),
      ...taste('P', 'Plattenkiste: ein Stück auswählen'),
      ...taste('B', 'Brettspiele am Spieltisch'),
      ...taste('Esc', 'Panel oder Karte schließen, aus dem Bett aufstehen'),
    ),
    el('h3', { text: 'Kassetten und Schächte' }),
    el('p', { text: 'Jeder Gegenstand hat einen Kassettenschacht. Eine Kassette ist eine KI-Anwendung: einer deiner lokalen Skills oder eine eingebaute Bauanleitung. Ein offener Schacht ist trotzdem nutzbar – dann antwortet der Gegenstand in seiner Grundrolle. Mit „Leerkassette bespielen“ baust du eigene Anwendungen.' }),
    el('h3', { text: 'Brettspiele' }),
    el('p', { text: 'Am Spieltisch liegen Schach, Mensch ärgere dich nicht, Dame, Mühle, Vier gewinnt und Backgammon – gegen den Computer in drei Stärken oder zu zweit an einem Gerät. Öffnen mit B oder über das Panel des Spieltischs. Die laufende Partie liegt auch im Raum auf der Tischplatte und bleibt in diesem Browser gespeichert.' }),
    el('h3', { text: 'Verbindung' }),
    el('p', { text: modusText }),
    el('h3', { text: 'Was wo gespeichert wird' }),
    el('p', { text: 'Deine Gespräche, eigene Kassetten, die Schacht-Belegung und die Brettspiel-Partien liegen nur im Speicher dieses Browsers. Die Brücke läuft nur auf deinem Rechner (127.0.0.1) und gibt deine Nachrichten an dein lokal installiertes Claude Code weiter. Skill-Inhalte werden erst beim Senden lokal gelesen und nie in diese Seite eingebettet.' }),
    el('p', { class: 'hinweis', text: 'Alle Klänge, Muster und Modelle sind aus Code erzeugt. Schriften: Shrikhand, Bangers, Comic Neue (SIL Open Font License). 3D: three.js (MIT).' }),
  );
}
