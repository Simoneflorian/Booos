// Einstieg: lädt alles, baut die Welt und verbindet Steuerung, Klang, Brücke und Comic-Oberfläche.
import * as THREE from 'three';
import { Welt, AUGENHOEHE, geraet } from './welt.js';
import { Steuerung } from './steuerung.js';
import { Klang } from './klang.js';
import { Musik } from './musik.js';
import { bruecke } from './bruecke.js';
import { demoAntwort } from './demo.js';
import { Speicher } from './speicher.js';
import { Panel } from './panel.js';
import { Brettspiele } from './brettspiele.js';
import { Bauecke } from './bauecke.js';
import { Flipper } from './flipper.js';
import { $, el, Titel, Hud, Overlay, kassettenKiste, leerkassette, turmUebersicht, grundriss, hilfe, plattenkiste } from './ui.js';
import { steckeKassette, leuchte } from './objekte.js';
import { RAEUME } from './wohnung.js';

const parameter = new URLSearchParams(location.search);
const TESTMODUS = parameter.has('kamera');
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const naechstesBild = () => new Promise((r) => requestAnimationFrame(() => r()));

/** Blendet die Erste-Schritte-Blase aus, falls sie noch steht. */
function tippWeg() {
  const tipp = document.querySelector('.tippblase:not(.weg)');
  if (!tipp) return;
  tipp.classList.add('weg');
  setTimeout(() => tipp.remove(), 400);
}

// Feste Klangorte (Mitte der Geräuschquelle)
const ORT = {
  kuehlschrank: { pos: { x: -10.45, y: 1.0, z: -0.75 }, raum: 'kueche' },
  wecker: { pos: { x: 10.45, y: 0.6, z: 4.98 }, raum: 'schlafzimmer' },
  plattenspieler: { pos: { x: -4.62, y: 0.62, z: 0.75 }, raum: 'wohnzimmer' },
  herd: { pos: { x: -8.5, y: 0.95, z: -5.5 }, raum: 'kueche' },
  fernseher: { pos: { x: -4.6, y: 0.95, z: -0.85 }, raum: 'wohnzimmer' },
  schreibmaschine: { pos: { x: 7.85, y: 0.85, z: -5.42 }, raum: 'arbeitszimmer' },
  eingang: { pos: { x: -2.4, y: 1.2, z: 5.8 }, raum: 'wohnzimmer' },
};

async function schriftenLaden() {
  const namen = ['32px "Shrikhand"', '32px "Bangers"', '32px "Comic Neue"', 'bold 32px "Comic Neue"'];
  try { await Promise.all(namen.map((n) => document.fonts.load(n))); } catch { /* Ersatzschrift reicht */ }
}

function modusText(verbindung, status) {
  if (verbindung.modus === 'claude') {
    const v = status?.claude?.version ? ` · ${String(status.claude.version).split(' ')[0]}` : '';
    return { art: 'an', text: `Claude Code verbunden${v}` };
  }
  if (verbindung.grund === 'ohne-claude') return { art: 'aus', text: 'Claude Code nicht gefunden · Demo-Modus' };
  if (verbindung.grund === 'nicht-erreichbar') return { art: 'aus', text: 'Brücke antwortet nicht · Demo-Modus' };
  return { art: 'demo', text: 'Demo-Modus · Brücke nicht gestartet' };
}

function verbindungBauen(modus, grund = null) {
  return {
    modus, grund,
    chat: (nutzlast, signal, info) => (modus === 'claude'
      ? bruecke.chat(nutzlast, signal)
      : demoAntwort({ objekt: info.objekt.daten, kassette: info.kassette, nachricht: nutzlast.text, grund }, signal)),
    ablage: (datei, ziel) => bruecke.ablage(datei, ziel),
    excel: (belege) => bruecke.excel(belege),
    stopp: (id) => bruecke.stopp(id),
  };
}

async function start() {
  const titel = new Titel();
  titel.status('Lade Schriften …');
  titel.fortschritt(0.04);
  await schriftenLaden();
  const register = await (await fetch('register.json')).json();
  titel.fortschritt(0.1);

  const klang = new Klang();
  titel.status('Stimme Klänge …');
  const klaengeFertig = klang.laden((p) => titel.fortschritt(0.1 + p * 0.55)).catch((e) => console.warn(e));
  const musik = new Musik(klang, null);
  const musikFertig = musik.laden();
  const statusFertig = bruecke.status();

  await naechstesBild();
  titel.status('Baue Wohnung …');
  await naechstesBild();
  const leinwand = $('leinwand');
  const welt = new Welt(leinwand, register);
  const speicher = new Speicher(register);
  musik.speicher = speicher;
  titel.fortschritt(0.75);

  // Schächte mit der gespeicherten Belegung füllen
  for (const o of welt.objekte.values()) {
    if (!o.schacht) continue;
    const eintrag = speicher.eintrag(speicher.kassetteVon(o.id));
    if (eintrag) steckeKassette(o, eintrag, 0, true);
    welt.filter.kennungenVergeben(o.schacht.halter);
  }

  // Verbindung bestimmen
  let status = await statusFertig;
  let verbindung;
  if (!bruecke.hatToken) verbindung = verbindungBauen('demo', 'keine-bruecke');
  else if (!status) verbindung = verbindungBauen('demo', 'nicht-erreichbar');
  else if (status.modus !== 'claude-code') verbindung = verbindungBauen('demo', 'ohne-claude');
  else verbindung = verbindungBauen('claude');

  const hud = new Hud();
  const overlay = new Overlay();
  const zeigeModus = () => { const m = modusText(verbindung, status); hud.modus(m.art, m.text); return m; };
  zeigeModus();

  // ---------------------------------------------------------------- Zustand
  let tonAn = speicher.einstellung('ton') !== false;
  let musikAn = speicher.einstellung('musik') !== false;
  let hoverObjekt = null;
  let aktivesObjekt = null;
  let traum = 0;
  let naechsterTipp = 0;
  let uhrZeit = 0;

  const zustand = (id) => welt.zustand(id);
  const bildschirm = (v3) => {
    const v = new THREE.Vector3(v3.x, v3.y, v3.z).project(welt.kamera);
    if (v.z > 1) return { x: innerWidth / 2, y: innerHeight / 2 };
    return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight };
  };

  function setzeTon(an) {
    tonAn = an;
    speicher.einstellung('ton', an);
    klang.setzeAn(an);
    $('knopf-ton').setAttribute('aria-pressed', String(an));
  }
  function setzeMusik(an) {
    musikAn = an;
    speicher.einstellung('musik', an);
    $('knopf-musik').setAttribute('aria-pressed', String(an));
    zustand('plattenspieler').musik = an;
    if (an) klang.spiele('plattenspieler', ORT.plattenspieler);
    if (klang.bereit) musik.setzeAn(an);
    return an;
  }
  /** Nächstes Stück (schaltet die Musik bei Bedarf ein). */
  function musikWeiter() {
    if (!musik.verfuegbar) return;
    if (!musikAn) { setzeMusik(true); return; }
    klang.spiele('plattenspieler', { ...ORT.plattenspieler, lautstaerke: 0.6 });
    musik.weiter();
  }
  function zeigePlattenkiste() {
    if (!musik.verfuegbar) return;
    overlay.oeffnen('Plattenkiste', plattenkiste({
      musik,
      beiWahl: (id) => {
        overlay.schliessen();
        if (!musikAn) { musikAn = true; speicher.einstellung('musik', true); $('knopf-musik').setAttribute('aria-pressed', 'true'); zustand('plattenspieler').musik = true; }
        klang.spiele('plattenspieler', { ...ORT.plattenspieler, lautstaerke: 0.6 });
        musik.spiele(id);
      },
    }));
  }
  musik.beiWechsel((art, stueck) => hud.platte(stueck, art));
  setzeTon(tonAn);
  zustand('plattenspieler').musik = musikAn;
  $('knopf-musik').setAttribute('aria-pressed', String(musikAn));

  // ---------------------------------------------------------------- Panel
  const panel = new Panel({
    speicher, klang, verbindung,
    rueckrufe: {
      zustand: (id, teil) => Object.assign(zustand(id), teil),
      kassetteWaehlen: (id) => waehleKassette(id),
      wuerfeln: () => {
        welt.objekte.get('spieltisch')?.wuerfeln?.(uhrZeit);
        klang.spiele('wuerfel', { pos: welt.objekte.get('spieltisch').blick, raum: 'wohnzimmer' });
      },
      musik: (an) => (an === undefined ? musikAn : setzeMusik(an)),
      musikWeiter: () => musikWeiter(),
      plattenkiste: () => zeigePlattenkiste(),
      brettspiele: () => brettspiele.oeffnen(),
      bauecke: () => bauecke.oeffnen(),
      flipper: () => flipperSpiel.oeffnen(),
      partieLaeuft: () => brettspiele.partieLaeuft,
      geschlossen: (id) => {
        if (id) zustand(id).aktiv = false;
        if (aktivesObjekt === id) aktivesObjekt = null;
        steuerung.bildVersatz(0, 0);
        if (id === 'bett' && steuerung.liegt) steuerung.aufstehen();
      },
      tippen: () => {
        const n = 1 + Math.floor(Math.random() * 3);
        klang.spiele(`tipp-${n}`, { ...ORT.schreibmaschine, lautstaerke: 1.4, rate: 0.9 + Math.random() * 0.2 });
      },
      fertig: (id, sichtbar) => {
        if (!sichtbar) {
          const o = welt.objekte.get(id);
          hud.lautmalerei('FERTIG!', innerWidth / 2, 110);
          o && klang.spiele('funkeln');
        }
      },
      modusVerloren: async () => {
        status = await bruecke.status();
        verbindung = status && status.modus === 'claude-code' ? verbindungBauen('claude') : verbindungBauen('demo', status ? 'ohne-claude' : 'nicht-erreichbar');
        panel.setzeVerbindung(verbindung);
        zeigeModus();
      },
    },
  });
  panel.status = status;

  // ---------------------------------------------------------------- Brettspiele am Spieltisch
  let sperreVorher = false;
  const brettspiele = new Brettspiele({
    klang, hud, overlay,
    tisch: welt.objekte.get('spieltisch'),
    tischWuerfeln: () => welt.objekte.get('spieltisch')?.wuerfeln?.(uhrZeit),
    // Solange die Spielebene offen ist, bleibt man am Tisch sitzen (kein WASD, kein Umschauen)
    beimOeffnen: () => { sperreVorher = steuerung.gesperrt; steuerung.gesperrt = true; hud.schwebe(null); },
    beimSchliessen: () => { steuerung.gesperrt = sperreVorher; },
  });
  // Bauecke und Flipper nutzen dieselbe Sperre (es ist immer nur eine Ebene offen)
  const sperre = {
    beimOeffnen: () => { sperreVorher = steuerung.gesperrt; steuerung.gesperrt = true; hud.schwebe(null); },
    beimSchliessen: () => { steuerung.gesperrt = sperreVorher; },
  };
  const bauecke = new Bauecke({ klang, overlay, ecke: welt.objekte.get('bauecke'), ...sperre });
  const flipperSpiel = new Flipper({ klang, overlay, hud, ...sperre });
  const flipperStarten = flipperSpiel._starte.bind(flipperSpiel);
  flipperSpiel._starte = (nr) => { flipperStarten(nr); welt.objekte.get('flipper')?.zeigeTisch?.(nr); };
  // Welche Ebene ist offen, und mit welcher Taste schließt sie?
  const ebenen = [[brettspiele, 'KeyB'], [bauecke, 'KeyL'], [flipperSpiel, 'KeyF']];
  const offeneEbene = () => ebenen.find(([x]) => x.offen);

  function panelVersatz() {
    if (!panel.offen) { steuerung.bildVersatz(0, 0); return; }
    const r = $('panel').getBoundingClientRect();
    if (innerWidth > 720) steuerung.bildVersatz((innerWidth - r.left) * 0.5, 0);
    else steuerung.bildVersatz(0, (innerHeight - r.top) * 0.42);
  }

  async function verbindungPruefen() {
    if (verbindung.modus === 'claude' || !bruecke.hatToken) return;
    const neu = await bruecke.status();
    if (neu && neu.modus === 'claude-code') {
      status = neu;
      verbindung = verbindungBauen('claude');
      panel.status = status;
      panel.setzeVerbindung(verbindung);
      zeigeModus();
    }
  }

  // ---------------------------------------------------------------- Gegenstände
  function aktivieren(id) {
    for (const [oid, z] of welt.zustaende) z.aktiv = oid === id;
    aktivesObjekt = id;
  }

  function ankommen(o) {
    tippWeg();
    const p = bildschirm(o.blick);
    const ort = { pos: o.blick, raum: o.daten.raum };
    const k = speicher.eintrag(speicher.kassetteVon(o.id));
    switch (o.id) {
      case 'telefon': {
        const ring = klang.spiele('telefon-klingeln', ort);
        o.klingeln?.();
        if (ring) ring.quelle.stop(klang.ctx.currentTime + 1.0);
        klang.spiele('telefon', { ...ort, verzoegerung: 0.95 });
        break;
      }
      case 'wecker': {
        const ring = klang.spiele('telefon-klingeln', { ...ort, rate: 1.55, lautstaerke: 0.8 });
        if (ring) ring.quelle.stop(klang.ctx.currentTime + 1.1);
        o.klingeln?.();
        break;
      }
      case 'spieltisch':
        klang.spiele(k && k.id === 'magic-werkstatt' ? 'karten' : 'wuerfel', ort);
        if (!k || k.id !== 'magic-werkstatt') o.wuerfeln?.(uhrZeit);
        break;
      default:
        klang.spiele(o.daten.klang, ort);
    }
    hud.lautmalerei(o.daten.lautmalerei, p.x, p.y - 40);
    if (o.id === 'kassettenturm') { zeigeTurm(); return; }
    aktivieren(o.id);
    if (o.id === 'bett') {
      steuerung.hinlegen(o);
      zustand('bett').liegen = true;
    }
    panel.oeffnen(o);
    requestAnimationFrame(panelVersatz);
    verbindungPruefen();
  }

  function geheZuObjekt(id) {
    const o = welt.objekte.get(id);
    if (!o) return;
    overlay.schliessen();
    if (aktivesObjekt && aktivesObjekt !== id) zustand(aktivesObjekt).aktiv = false;
    if (steuerung.liegend) {
      if (id === 'bett') return;
      if (steuerung.liegt) { steuerung.aufstehen(); zustand('bett').liegen = false; }
      setTimeout(() => geheZuObjekt(id), 350);
      return;
    }
    const ok = steuerung.gehe(o.anker, { blick: o.blick, danach: () => ankommen(o) });
    if (!ok) { steuerung.ansehen(o.blick); ankommen(o); }
  }

  function geheInRaum(id) {
    const r = RAEUME[id];
    if (!r) return;
    if (panel.offen) panel.schliessen();
    if (steuerung.liegend) { if (steuerung.liegt) steuerung.aufstehen(); setTimeout(() => geheInRaum(id), 350); return; }
    steuerung.gehe({ x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 });
  }

  // ---------------------------------------------------------------- Kassetten
  function einlegen(objektId, kassetteId) {
    const o = welt.objekte.get(objektId);
    const alt = speicher.kassetteVon(objektId);
    speicher.setzeKassette(objektId, kassetteId);
    if (o?.schacht) {
      steckeKassette(o, speicher.eintrag(kassetteId), uhrZeit);
      welt.filter.kennungenVergeben(o.schacht.halter);
      const ort = { pos: o.blick, raum: o.daten.raum };
      if (alt) klang.spiele('kassette-raus', ort);
      if (kassetteId) klang.spiele('kassette-rein', { ...ort, verzoegerung: alt ? 0.35 : 0 });
    }
    if (panel.offen && panel.objekt?.id === objektId) panel.kassetteGewechselt();
  }

  function schaechteAuffrischen() {
    for (const o of welt.objekte.values()) {
      if (!o.schacht) continue;
      steckeKassette(o, speicher.eintrag(speicher.kassetteVon(o.id)), uhrZeit, true);
      welt.filter.kennungenVergeben(o.schacht.halter);
    }
    if (panel.offen) panel.kassetteGewechselt();
  }

  function waehleKassette(objektId) {
    const o = welt.objekte.get(objektId);
    if (!o?.schacht) return;
    klang.spiele('kassettenturm', { lautstaerke: 0.6 });
    overlay.oeffnen('Kassettenkiste', kassettenKiste({
      objekt: o, speicher, status,
      beiWahl: (id) => { overlay.schliessen(); einlegen(objektId, id); },
      beiNeu: () => neueKassette(objektId),
      beiBearbeiten: (id) => bearbeiteKassette(id, objektId),
    }));
  }

  function neueKassette(objektId) {
    overlay.oeffnen('Leerkassette bespielen', leerkassette({
      beiSpeichern: (daten) => {
        const id = speicher.eigeneSpeichern(daten);
        overlay.schliessen();
        einlegen(objektId, id);
        klang.spiele('funkeln');
      },
      beiAbbruch: () => waehleKassette(objektId),
    }));
  }

  function bearbeiteKassette(id, objektId) {
    const vorlage = speicher.eigene[id];
    if (!vorlage) return;
    overlay.oeffnen('Kassette bearbeiten', leerkassette({
      vorlage,
      beiSpeichern: (daten) => { speicher.eigeneSpeichern(daten, id); schaechteAuffrischen(); klang.spiele('funkeln'); waehleKassette(objektId); },
      beiEntfernen: () => { speicher.eigeneEntfernen(id); schaechteAuffrischen(); klang.spiele('kassette-raus'); waehleKassette(objektId); },
      beiAbbruch: () => waehleKassette(objektId),
    }));
  }

  function zeigeTurm() {
    overlay.oeffnen('Kassettenturm', turmUebersicht({
      objekte: welt.objekte, speicher,
      beiWaehlen: (id) => waehleKassette(id),
      beiHingehen: (id) => { overlay.schliessen(); geheZuObjekt(id); },
    }));
  }

  function zeigeGrundriss() {
    klang.spiele('grundriss');
    overlay.oeffnen('Grundriss', grundriss({
      objekte: welt.objekte, speicher, position: steuerung.pos, gier: steuerung.gier,
      beiRaum: (id) => { overlay.schliessen(); geheInRaum(id); },
      beiObjekt: (id) => { overlay.schliessen(); geheZuObjekt(id); },
    }));
  }

  function zeigeHilfe() {
    klang.spiele('klick');
    overlay.oeffnen('Hilfe', hilfe({
      modusText: verbindung.modus === 'claude'
        ? 'Verbunden: Deine Nachrichten gehen über die lokale Brücke an dein Claude Code. Login und Skills kommen von dort; Connectoren (MCP) laufen, sobald du sie in lokal.json freigibst.'
        : `${zeigeModus().text}. Ohne Brücke antworten Platzhalter. Start: im Ordner „wohnung“ die Datei start.command (Mac), start.bat (Windows) oder start.sh (Linux) öffnen.`,
    }));
  }

  // ---------------------------------------------------------------- Steuerung
  const steuerung = new Steuerung(welt, leinwand, {
    objektGewaehlt: (id) => { klang.spiele('klick', { lautstaerke: 0.6 }); geheZuObjekt(id); },
    bodenGewaehlt: (ziel) => {
      if (panel.offen) panel.schliessen();
      steuerung.gehe(ziel);
    },
    eingangstuer: (p) => {
      klang.spiele('tuer', ORT.eingang);
      hud.lautmalerei('KNARZ … ZU!', p.x, p.y);
    },
    hover: (id, x, y, nurPosition) => {
      if (!nurPosition) {
        if (hoverObjekt && hoverObjekt !== id) leuchte(welt.objekte.get(hoverObjekt), 0);
        hoverObjekt = id;
        if (id) {
          leuchte(welt.objekte.get(id), 0.22);
          klang.spiele('hover');
        }
      }
      if (!id) { hud.schwebe(null); return; }
      const o = welt.objekte.get(id);
      const k = speicher.eintrag(speicher.kassetteVon(id));
      const unter = id === 'kassettenturm' ? 'alle Schächte im Überblick' : k ? `Kassette: ${k.titel}` : 'offener Schacht';
      hud.schwebe(o.daten.titel, unter, x, y);
    },
    schritt: (boden) => {
      const n = 1 + Math.floor(Math.random() * 3);
      klang.spiele(`schritt-${boden}-${n}`, { bus: 'schritt', rate: 0.93 + Math.random() * 0.14 });
    },
    raumGewechselt: (id) => hud.raum(id),
    bewegt: () => {
      if (panel.offen && aktivesObjekt) {
        const o = welt.objekte.get(aktivesObjekt);
        if (o && Math.hypot(steuerung.pos.x - o.anker.x, steuerung.pos.z - o.anker.z) > 1.6) panel.schliessen();
      }
    },
    aufgestanden: () => {
      zustand('bett').liegen = false;
      if (panel.offen && panel.objekt?.id === 'bett') panel.schliessen();
    },
  });

  // ---------------------------------------------------------------- Knöpfe und Tasten
  $('knopf-grundriss').addEventListener('click', zeigeGrundriss);
  $('knopf-kassetten').addEventListener('click', () => { klang.spiele('kassettenturm', { lautstaerke: 0.6 }); zeigeTurm(); });
  $('knopf-musik').addEventListener('click', () => setzeMusik(!musikAn));
  $('platte-weiter').addEventListener('click', musikWeiter);
  $('platte-titel').addEventListener('click', () => (overlay.offen ? overlay.schliessen() : zeigePlattenkiste()));
  $('knopf-ton').addEventListener('click', () => setzeTon(!tonAn));
  $('knopf-hilfe').addEventListener('click', zeigeHilfe);
  window.addEventListener('keydown', (e) => {
    const ziel = e.target;
    const tippt = ziel && (ziel.tagName === 'INPUT' || ziel.tagName === 'TEXTAREA' || ziel.isContentEditable);
    if (e.key === 'Escape') {
      if (overlay.offen) overlay.schliessen();
      else if (offeneEbene()) offeneEbene()[0].escape();
      else if (panel.offen && !tippt) panel.schliessen();
      else if (steuerung.liegt) steuerung.aufstehen();
      return;
    }
    if (tippt || e.ctrlKey || e.metaKey || e.altKey) return;
    const offen = offeneEbene();
    if (offen) {
      // In einer Spielebene gelten nur ihre Tasten, Musik (N, P) und B/L/F zum Schließen
      if (overlay.offen) return;
      const [ebene, zu] = offen;
      if (ebene.taste(e, true)) e.preventDefault();
      else if (e.code === zu) ebene.schliessen();
      else if (e.code === 'KeyN') musikWeiter();
      else if (e.code === 'KeyP') zeigePlattenkiste();
      return;
    }
    if (steuerung.gesperrt) return;
    if (e.code === 'KeyB') { if (!overlay.offen) brettspiele.oeffnen(); }
    else if (e.code === 'KeyL') { if (!overlay.offen) bauecke.oeffnen(); }
    else if (e.code === 'KeyF') { if (!overlay.offen) flipperSpiel.oeffnen(); }
    else if (e.code === 'KeyM') { overlay.offen ? overlay.schliessen() : zeigeGrundriss(); }
    else if (e.code === 'KeyK') { overlay.offen ? overlay.schliessen() : zeigeTurm(); }
    else if (e.code === 'KeyH' || e.key === '?') { overlay.offen ? overlay.schliessen() : zeigeHilfe(); }
    else if (e.code === 'KeyN') musikWeiter();
    else if (e.code === 'KeyP') { overlay.offen ? overlay.schliessen() : zeigePlattenkiste(); }
  });
  // Flipper braucht auch das Loslassen der Tasten (Flipper runter, Feder abschießen)
  window.addEventListener('keyup', (e) => {
    if (flipperSpiel.offen && !overlay.offen && flipperSpiel.taste(e, false)) e.preventDefault();
  });
  window.addEventListener('resize', () => { welt.groesse(); panelVersatz(); });

  // ---------------------------------------------------------------- Schleife
  const uhr = new THREE.Timer();
  uhr.connect(document);
  let laeuft = false;
  welt.renderer.setAnimationLoop((zeitstempel) => {
    uhr.update(zeitstempel);
    const dt = Math.min(0.05, uhr.getDelta());
    const t = uhr.getElapsed();
    uhrZeit = t;
    steuerung.update(dt);

    // Traum im Bett: Sternendecke, Traumfilter, Traumklang
    traum += ((steuerung.liegt ? 1 : 0) - traum) * (1 - Math.exp(-dt * 1.6));
    welt.filter.traum = traum;
    welt.deko.sternDecke(Math.min(1, traum * 1.15));

    welt.update(t, dt);
    welt.render();
    if (laeuft) welt.leistung(dt);

    if (klang.bereit) {
      klang.hoerer(welt.kamera, steuerung.raum, dt);
      const an = tonAn;
      klang.schleife('raumton', 'raumton', an);
      klang.schleife('kuehlschrank', 'kuehlschrank-brummen', an, ORT.kuehlschrank);
      klang.schleife('wecker', 'wecker-ticken', an, ORT.wecker);
      // Ohne Musikstücke (musik/musik.json fehlt) spielt die kurze Lounge-Schleife am Plattenspieler
      klang.schleife('musik', 'musik-schleife', an && musikAn && !musik.verfuegbar, { ...ORT.plattenspieler, bus: 'musik', lautstaerke: 0.9 });
      musik.ducken(traum > 0.3 ? 0.35 : 1);
      klang.schleife('knistern', 'vinyl-knistern', an && musikAn, { ...ORT.plattenspieler, lautstaerke: 0.5 });
      klang.schleife('pfanne', 'pfanne-bruzzeln', an && zustand('herd').aktiv, ORT.herd);
      klang.schleife('rauschen', 'fernseher-rauschen', an && zustand('fernseher').denkt, ORT.fernseher);
      klang.schleife('traum', 'traum-flaeche', an && traum > 0.3, { bus: 'musik' });
      const denkend = [...welt.zustaende.entries()].find(([, z]) => z.denkt);
      klang.schleife('spulen', 'kassette-spult', an && Boolean(denkend), { lautstaerke: 0.8 });
      if (zustand('schreibmaschine').schreibt && t > naechsterTipp) {
        naechsterTipp = t + 0.07 + Math.random() * 0.12;
        klang.spiele(`tipp-${1 + Math.floor(Math.random() * 3)}`, { ...ORT.schreibmaschine, lautstaerke: 1.6, rate: 0.85 + Math.random() * 0.3 });
      }
    }
  });

  window.orangerie = { welt, steuerung, panel, speicher, klang, musik, brettspiele, bauecke, flipper: flipperSpiel, geheZuObjekt, einlegen, THREE };

  // ---------------------------------------------------------------- Eintreten
  await klaengeFertig;
  titel.fortschritt(1);

  const eintreten = (mitIntro) => {
    laeuft = true;
    hud.zeigen();
    hud.raum(steuerung.raum || 'wohnzimmer');
    steuerung.gesperrt = false;
    titel.weg();
    if (!mitIntro) return;
    klang.spiele('tuer', ORT.eingang);
    steuerung.setze(-2.4, 5.2, 0, -0.05);
    setTimeout(() => {
      steuerung.gehe({ x: -0.9, z: 3.3 }, { blick: new THREE.Vector3(0.4, 1.3, -6) });
    }, 450);
    if (!speicher.einstellung('hilfeGesehen')) {
      setTimeout(() => {
        const tipp = geraet().beruehrung
          ? el('div', { class: 'tippblase', role: 'status' },
            el('strong', { text: 'Willkommen in der Orangerie!' }),
            ' Tipp auf einen Gegenstand: Jeder hat einen Kassettenschacht mit einer KI-Anwendung. Wischen = umschauen, oben rechts liegen Grundriss, Kassetten und Hilfe.')
          : el('div', { class: 'tippblase', role: 'status' },
            el('strong', { text: 'Willkommen in der Orangerie!' }),
            ' Klick auf einen Gegenstand: Jeder hat einen Kassettenschacht mit einer KI-Anwendung. Ziehen = umschauen, ',
            el('kbd', { text: 'M' }), ' = Grundriss, ', el('kbd', { text: 'H' }), ' = Hilfe.');
        document.body.append(tipp);
        setTimeout(tippWeg, 11000);
        leinwand.addEventListener('pointerdown', tippWeg, { once: true });
        speicher.einstellung('hilfeGesehen', true);
      }, 1900);
    }
  };

  if (TESTMODUS) {
    const [x, y, z, gier, nick] = parameter.get('kamera').split(',').map(Number);
    steuerung.setze(x, z, THREE.MathUtils.degToRad(gier || 0), THREE.MathUtils.degToRad(nick || 0));
    steuerung.augen = Number.isFinite(y) ? y : AUGENHOEHE;
    eintreten(false);
    return;
  }

  titel.status(verbindung.modus === 'claude'
    ? 'Bereit. Claude Code ist verbunden.'
    : `Bereit. ${zeigeModus().text}.`);
  steuerung.setze(-2.4, 5.2, 0, -0.05);
  await musikFertig;
  titel.bereit(() => {
    klang.starten();
    klang.setzeAn(tonAn);
    if (musikAn) musik.setzeAn(true);
    eintreten(true);
  });
}

start().catch((e) => {
  console.error(e);
  const s = document.getElementById('titel-status');
  if (s) s.textContent = `Das hat beim Laden nicht geklappt: ${e.message}`;
});
