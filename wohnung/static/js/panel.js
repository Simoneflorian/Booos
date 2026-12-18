// Das Comic-Panel: Sprechblasen-Gespräch mit dem Gegenstand und seiner Kassette.
import { $, el, malKassette } from './ui.js';
import { markdown, jsonBloecke } from './markdown.js';
import { RAEUME } from './wohnung.js';

const WERKZEUGE = {
  Read: 'liest', Glob: 'sucht Dateien', Grep: 'durchsucht', WebSearch: 'sucht im Netz', WebFetch: 'liest Webseite',
  Skill: 'nutzt Skill', Bash: 'Terminal', Edit: 'bearbeitet', Write: 'schreibt', NotebookEdit: 'Notizbuch',
  TodoWrite: 'plant', Task: 'Helfer', Agent: 'Helfer', ToolSearch: 'sucht Werkzeug',
};

function werkzeugName(name) {
  if (name.startsWith('mcp__')) {
    const [, server = '', werkzeug = ''] = name.split('__');
    return `Connector ${server.replace(/^claude_ai_/, '').replace(/_/g, ' ')}${werkzeug ? ': ' + werkzeug.replace(/[-_]/g, ' ') : ''}`;
  }
  return WERKZEUGE[name] || name;
}

const touch = () => matchMedia('(pointer: coarse)').matches;

export class Panel {
  /**
   * verbindung: { modus: 'claude'|'demo', grund, chat(nutzlast, signal), ablage(datei, ziel), excel(belege), stopp(id) }
   * r (Rückrufe): zustand(objektId, teil), kassetteWaehlen(objektId), wuerfeln(seiten, ergebnis), musik(an?) -> bool,
   *               musikWeiter(), plattenkiste(), brettspiele(), geschlossen(objektId), tippen()
   */
  constructor({ speicher, klang, verbindung, rueckrufe }) {
    this.speicher = speicher;
    this.klang = klang;
    this.verbindung = verbindung;
    this.r = rueckrufe;
    this.status = null;
    this.objekt = null;
    this.kassette = null;
    this.laufende = new Map();   // Gesprächsschlüssel -> laufende Anfrage (läuft auch weiter, wenn das Panel zu ist)
    this.domSchluessel = null;
    this.anhaenge = [];

    this.wurzel = $('panel');
    this.verlaufEl = $('verlauf');
    this.leiste = $('werkzeugleiste');
    this.text = $('eingabe-text');
    this.sendenKnopf = $('senden');
    this.stoppKnopf = $('stopp');
    this.dateiWahl = $('datei-wahl');

    $('panel-zu').addEventListener('click', () => this.schliessen());
    $('panel-wechseln').addEventListener('click', () => this.objekt && this.r.kassetteWaehlen(this.objekt.id));
    $('eingabe').addEventListener('submit', (e) => { e.preventDefault(); this.senden(); });
    this.stoppKnopf.addEventListener('click', () => this.stoppen());
    this.text.addEventListener('input', () => this._hoehe());
    this.text.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !touch()) { e.preventDefault(); this.senden(); }
      else if (e.key === 'Escape') { e.preventDefault(); this.text.blur(); }
      else if (this.objekt?.id === 'schreibmaschine' && e.key.length === 1) this.r.tippen?.();
    });
    this.dateiWahl.addEventListener('change', () => this._dateienAblegen([...this.dateiWahl.files]));
  }

  get offen() { return !this.wurzel.hidden; }

  _hoehe() {
    this.text.style.height = 'auto';
    this.text.style.height = `${Math.min(160, this.text.scrollHeight + 2)}px`;
  }

  get laeuft() { return this.laufende.has(this.domSchluessel); }

  oeffnen(objekt) {
    this.objekt = objekt;
    this.kassette = this.speicher.kassetteVon(objekt.id);
    this.anhaenge = [];
    $('panel-raum').textContent = (RAEUME[objekt.daten.raum]?.name || '').toUpperCase();
    $('panel-titel').textContent = objekt.daten.titel;
    this._kopf();
    this._verlaufZeigen();
    this._leiste();
    if (!this.offen) {
      this.wurzel.classList.remove('raus');
      this.wurzel.hidden = false;
      this.klang.spiele('panel-auf');
    }
    if (!touch()) setTimeout(() => this.text.focus({ preventScroll: true }), 120);
  }

  schliessen() {
    if (!this.offen) return;
    const id = this.objekt?.id;
    this.wurzel.classList.add('raus');
    this.klang.spiele('panel-zu');
    setTimeout(() => { this.wurzel.hidden = true; this.wurzel.classList.remove('raus'); }, 210);
    this.text.blur();
    this.r.geschlossen?.(id);
    this.objekt = null;
  }

  /** Nach einem Kassettenwechsel: neues Gespräch für die neue Kombination zeigen. */
  kassetteGewechselt() {
    if (!this.objekt) return;
    this.kassette = this.speicher.kassetteVon(this.objekt.id);
    this.anhaenge = [];
    this._kopf();
    this._verlaufZeigen();
    this._leiste();
  }

  setzeVerbindung(verbindung) {
    this.verbindung = verbindung;
    if (this.objekt) this._kopf();
  }

  _kopf() {
    const k = this.speicher.eintrag(this.kassette);
    malKassette($('panel-kassette'), k);
    $('panel-kassette-titel').textContent = k ? k.titel : 'Offener Schacht';
    let info;
    if (!k) info = 'ohne Kassette nutzbar – Grundrolle des Gegenstands';
    else if (k.art === 'skill') {
      const s = this.status?.kassetten?.[k.id];
      info = s && s.skill_gefunden === false ? `Skill „${k.skill}“ – Datei nicht gefunden, Claude Code sucht selbst` : `nutzt deinen Skill „${k.skill}“`;
    } else if (k.eigen) info = k.skill ? `eigene Kassette · Skill „${k.skill}“` : 'eigene Kassette';
    else info = 'eingebaute Kassette';
    if (this.verbindung.modus !== 'claude') info += ' · Demo-Modus';
    $('panel-kassette-info').textContent = info;
  }

  _name() { return (this.objekt?.daten.titel || 'KI').split(/[ &]/)[0].toUpperCase(); }

  _blase(rolle, inhalt, { md = false, name = true } = {}) {
    const b = el('div', { class: `blase ${rolle}` });
    if (name && (rolle === 'ki' || rolle === 'du')) b.append(el('span', { class: 'name', text: rolle === 'du' ? 'DU' : this._name() }));
    const koerper = el('div', { class: 'inhalt' });
    if (md) koerper.innerHTML = markdown(inhalt);
    else koerper.textContent = inhalt;
    b.append(koerper);
    this.verlaufEl.append(b);
    return b;
  }

  _nachUnten(sanft = true) {
    const v = this.verlaufEl;
    v.scrollTo({ top: v.scrollHeight, behavior: sanft ? 'smooth' : 'auto' });
  }

  _verlaufZeigen() {
    this.verlaufEl.replaceChildren();
    this.domSchluessel = this.speicher.schluessel(this.objekt.id, this.kassette);
    const k = this.speicher.eintrag(this.kassette);
    const verlauf = this.speicher.verlauf(this.objekt.id, this.kassette);
    if (!verlauf.length) {
      const gruss = k?.begruessung
        || `Hier steckt noch keine Kassette – ich helfe trotzdem: ${this.objekt.daten.grundverhalten || 'Frag mich einfach.'} `
          + 'Oben rechts kannst du eine Kassette einlegen.';
      this._blase('ki', gruss, { md: true });
      if (this.verbindung.modus !== 'claude') {
        this._blase('system', this.verbindung.grund === 'ohne-claude'
          ? 'Demo-Modus: Die Brücke läuft, findet aber Claude Code nicht. Antworten sind Platzhalter.'
          : 'Demo-Modus: Ohne gestartete Brücke antworten hier Platzhalter. Wie du sie startest, steht in der README.', { name: false });
      }
    }
    for (const n of verlauf) {
      if (n.rolle === 'ki') this._blase('ki', n.text, { md: true });
      else if (n.rolle === 'du') this._blase('du', n.text);
      else this._blase(n.rolle === 'fehler' ? 'fehler' : 'system', n.text, { md: n.rolle === 'fehler', name: false });
    }
    const lauf = this.laufende.get(this.domSchluessel);
    if (lauf) for (const e of [lauf.chips, lauf.blase, lauf.blase ? null : lauf.denkwolke]) if (e) this.verlaufEl.append(e);
    this._knoepfe();
    this._nachUnten(false);
  }

  _leiste() {
    const k = this.speicher.eintrag(this.kassette);
    const knoepfe = [];
    const ablageErlaubt = k ? k.ablage : true;
    if (ablageErlaubt) {
      knoepfe.push(el('button', {
        class: 'knopf', type: 'button', title: 'Dateien in den Arbeitsordner dieser Kassette legen',
        onclick: () => {
          if (this.verbindung.modus !== 'claude') { this._system('Dateien ablegen geht erst mit gestarteter Brücke und Claude Code.'); return; }
          this.dateiWahl.value = '';
          this.dateiWahl.click();
        },
      }, '📎 Ablegen'));
    }
    if (this.objekt.id === 'spieltisch' && this.r.brettspiele) {
      knoepfe.push(el('button', {
        class: 'knopf brettspiel-knopf', type: 'button', title: 'Schach, Mensch ärgere dich nicht und mehr (B)',
        onclick: () => this.r.brettspiele(),
      }, this.r.partieLaeuft?.() ? '♟ Partie fortsetzen' : '♟ Brettspiele'));
    }
    if (this.objekt.id === 'bauecke' && this.r.bauecke) {
      knoepfe.push(el('button', { class: 'knopf brettspiel-knopf', type: 'button', title: 'Mit Klemmbausteinen bauen (L)', onclick: () => this.r.bauecke() }, '🧱 Bauen'));
    }
    if (this.objekt.id === 'flipper' && this.r.flipper) {
      knoepfe.push(el('button', { class: 'knopf brettspiel-knopf', type: 'button', title: 'Flipper spielen (F)', onclick: () => this.r.flipper() }, '✦ Flippern'));
    }
    if (k?.wuerfel || this.objekt.id === 'spieltisch') {
      const becher = el('div', { class: 'wuerfelbecher', role: 'group', 'aria-label': 'Würfelbecher' });
      for (const s of [4, 6, 8, 10, 12, 20, 100]) {
        becher.append(el('button', { class: 'knopf', type: 'button', title: `W${s} würfeln`, onclick: () => this._wuerfeln(s) }, `W${s}`));
      }
      knoepfe.push(becher);
    }
    if (k?.excel) {
      knoepfe.push(el('button', { class: 'knopf', type: 'button', onclick: () => this._excel() }, '📊 Belege → Excel'));
    }
    if (this.objekt.id === 'plattenspieler') {
      const an = this.r.musik?.();
      knoepfe.push(el('button', {
        class: 'knopf', type: 'button', onclick: (e) => {
          const jetzt = this.r.musik?.(!this.r.musik?.());
          e.currentTarget.textContent = jetzt ? '⏸ Platte anhalten' : '▶ Platte auflegen';
        },
      }, an ? '⏸ Platte anhalten' : '▶ Platte auflegen'));
      if (this.r.musikWeiter) {
        knoepfe.push(el('button', { class: 'knopf', type: 'button', title: 'Nächstes Stück (N)', onclick: () => this.r.musikWeiter() }, '⏭ Nächste Platte'));
        knoepfe.push(el('button', { class: 'knopf', type: 'button', title: 'Plattenkiste (P)', onclick: () => this.r.plattenkiste() }, '💿 Plattenkiste'));
      }
    }
    knoepfe.push(el('button', {
      class: 'knopf', type: 'button', title: 'Verlauf dieses Gesprächs löschen und neu anfangen',
      onclick: () => {
        this.stoppen();
        this.speicher.vergessen(this.objekt.id, this.kassette);
        this.klang.spiele('kassette-raus');
        this._verlaufZeigen();
      },
    }, '✦ Neues Gespräch'));
    this.leiste.replaceChildren(...knoepfe);
  }

  _system(text) {
    this._blase('system', text, { name: false });
    this._nachUnten();
  }

  _wuerfeln(seiten) {
    const zahl = new Uint32Array(1);
    crypto.getRandomValues(zahl);
    const ergebnis = 1 + (zahl[0] % seiten);
    const text = `🎲 W${seiten}: ${ergebnis}`;
    this._system(text);
    this.speicher.anhaengen(this.objekt.id, this.kassette, { rolle: 'system', text });
    const zusatz = `[Wurf W${seiten}: ${ergebnis}]`;
    this.text.value = this.text.value ? `${this.text.value.trimEnd()} ${zusatz}` : zusatz;
    this._hoehe();
    this.r.wuerfeln?.(seiten, ergebnis);
  }

  async _dateienAblegen(dateien) {
    if (!dateien.length || !this.objekt) return;
    const k = this.speicher.eintrag(this.kassette);
    for (const d of dateien) {
      if (d.size > 25 * 1024 * 1024) { this._system(`„${d.name}“ ist größer als 25 MB und bleibt draußen.`); continue; }
      try {
        const antwort = await this.verbindung.ablage(d, {
          kassette: k ? k.id : null, objekt: k ? null : this.objekt.id, eigene: Boolean(k?.eigen),
        });
        this.anhaenge.push(antwort.datei);
        this._system(`📎 „${d.name}“ liegt im Arbeitsordner und geht mit der nächsten Nachricht mit.`);
        this.klang.spiele('aktenordner', { lautstaerke: 0.5 });
      } catch (e) {
        this._system(`📎 „${d.name}“: ${e.message}`);
        this.klang.spiele('fehler');
      }
    }
  }

  async _excel() {
    const belege = [];
    for (const n of this.speicher.verlauf(this.objekt.id, this.kassette)) {
      if (n.rolle !== 'ki') continue;
      for (const b of jsonBloecke(n.text)) {
        if (Array.isArray(b)) belege.push(...b.filter((x) => x && typeof x === 'object'));
        else if (b && typeof b === 'object') belege.push(...(Array.isArray(b.belege) ? b.belege : [b]));
      }
    }
    if (!belege.length) {
      this._system('Noch keine Belege gefunden. Leg Kassenbons ab (📎) und bitte mich, sie auszulesen – ich gebe sie als JSON aus.');
      return;
    }
    if (this.verbindung.modus !== 'claude') { this._system('Der Excel-Export braucht die gestartete Brücke.'); return; }
    try {
      const name = await this.verbindung.excel(belege);
      this._system(`📊 ${belege.length} Beleg${belege.length === 1 ? '' : 'e'} als „${name}“ gespeichert (Download-Ordner).`);
      this.klang.spiele('quittungen');
    } catch (e) {
      this._system(`Excel-Export: ${e.message}`);
      this.klang.spiele('fehler');
    }
  }

  stoppen() {
    const lauf = this.laufende.get(this.domSchluessel);
    if (!lauf) return;
    lauf.abgebrochen = true;
    lauf.abbruch.abort();
    if (lauf.anfrageId) this.verbindung.stopp(lauf.anfrageId);
  }

  _knoepfe() {
    const an = this.laeuft;
    this.sendenKnopf.hidden = an;
    this.stoppKnopf.hidden = !an;
  }

  async senden() {
    if (!this.objekt || this.laeuft) return;
    const text = this.text.value.trim();
    if (!text && !this.anhaenge.length) return;
    const objekt = this.objekt;
    const kassetteId = this.kassette;
    const k = this.speicher.eintrag(kassetteId);
    const schluessel = this.speicher.schluessel(objekt.id, kassetteId);
    const dateien = this.anhaenge;
    this.anhaenge = [];
    this.text.value = '';
    this._hoehe();

    const anzeige = text || '(neue Dateien abgelegt)';
    this._blase('du', anzeige + (dateien.length ? `\n📎 ${dateien.length} Datei${dateien.length === 1 ? '' : 'en'}` : ''));
    this.speicher.anhaengen(objekt.id, kassetteId, { rolle: 'du', text: anzeige });
    this.klang.spiele('senden');

    const lauf = {
      abbruch: new AbortController(), anfrageId: null, abgebrochen: false, blase: null, chips: null,
      denkwolke: el('div', { class: 'denkwolke', 'aria-label': 'denkt nach' }, el('span'), el('span'), el('span'), ' denkt nach'),
    };
    this.laufende.set(schluessel, lauf);
    const sichtbar = () => this.domSchluessel === schluessel;
    this.verlaufEl.append(lauf.denkwolke);
    this._nachUnten();
    this._knoepfe();
    this.r.zustand(objekt.id, { denkt: true, schreibt: false });

    const nutzlast = {
      objekt: objekt.id,
      kassette: kassetteId,
      text: text || 'Ich habe dir neue Dateien abgelegt.',
      dateien,
      session_id: this.speicher.sitzung(objekt.id, kassetteId),
    };
    if (k?.eigen) nutzlast.eigene = { titel: k.titel, skill: k.skill || '', anweisungen: k.anweisungen || '', beschreibung: k.beschreibung || '' };

    let antwort = '';
    let koerper = null;
    let fertig = null, fehler = null;
    let zuletztGemalt = 0, geplant = false;
    const malen = (sofort = false) => {
      if (!koerper) return;
      const jetzt = performance.now();
      if (!sofort && jetzt - zuletztGemalt < 70) {
        if (!geplant) { geplant = true; setTimeout(() => { geplant = false; malen(); }, 75); }
        return;
      }
      zuletztGemalt = jetzt;
      const v = this.verlaufEl;
      const unten = v.scrollHeight - v.scrollTop - v.clientHeight < 140;
      koerper.innerHTML = markdown(antwort);
      if (unten && sichtbar()) v.scrollTop = v.scrollHeight;
    };

    try {
      for await (const { typ, daten } of this.verbindung.chat(nutzlast, lauf.abbruch.signal, { objekt, kassette: k })) {
        if (typ === 'anfrage') {
          lauf.anfrageId = daten.anfrage_id;
        } else if (typ === 'start') {
          if (daten.session_id) this.speicher.setzeSitzung(objekt.id, kassetteId, daten.session_id);
        } else if (typ === 'text') {
          if (!lauf.blase) {
            lauf.blase = el('div', { class: 'blase ki schreibt' }, el('span', { class: 'name', text: this._name() }), el('div', { class: 'inhalt' }));
            koerper = lauf.blase.querySelector('.inhalt');
            if (lauf.denkwolke.parentNode) lauf.denkwolke.replaceWith(lauf.blase);
            this.r.zustand(objekt.id, { denkt: false, schreibt: true });
          }
          antwort += daten.t || '';
          malen();
        } else if (typ === 'werkzeug') {
          if (!lauf.chips) {
            lauf.chips = el('div', { class: 'werkzeug-chips' });
            const anker = lauf.blase || lauf.denkwolke;
            if (anker.parentNode) anker.before(lauf.chips);
          }
          lauf.chips.append(el('span', { class: 'chip', 'data-name': daten.name || '', title: daten.info || '' },
            `⚙ ${werkzeugName(daten.name || '')}${daten.info ? ': ' + daten.info.slice(0, 60) : ''}`));
          if (sichtbar()) this.klang.spiele('klick', { lautstaerke: 0.5, rate: 1.4 });
        } else if (typ === 'werkzeug_info') {
          const chip = lauf.chips ? [...lauf.chips.querySelectorAll('.chip')].filter((c) => c.dataset.name === daten.name).pop() : null;
          if (chip && daten.info) { chip.textContent = `⚙ ${werkzeugName(daten.name)}: ${daten.info.slice(0, 60)}`; chip.title = daten.info; }
        } else if (typ === 'fertig') {
          fertig = daten;
          if (daten.session_id) this.speicher.setzeSitzung(objekt.id, kassetteId, daten.session_id);
        } else if (typ === 'fehler') {
          fehler = daten;
        }
      }
    } catch (e) {
      if (e.name !== 'AbortError') {
        fehler = { nachricht: e.message, hinweis: e.hinweis || null };
        if (e.modus === 'ohne-claude') this.r.modusVerloren?.('ohne-claude');
      }
    } finally {
      lauf.denkwolke.remove();
      if (lauf.blase) { malen(true); lauf.blase.classList.remove('schreibt'); }
      this.laufende.delete(schluessel);
      if (sichtbar()) this._knoepfe();
      this.r.zustand(objekt.id, { denkt: false, schreibt: false });
    }

    if (antwort.trim()) this.speicher.anhaengen(objekt.id, kassetteId, { rolle: 'ki', text: antwort });
    if (lauf.abgebrochen) {
      this.speicher.anhaengen(objekt.id, kassetteId, { rolle: 'system', text: 'Angehalten.' });
      if (sichtbar()) this._system('Angehalten.');
      return;
    }
    if (fehler) {
      if (fehler.sitzung_neu) this.speicher.setzeSitzung(objekt.id, kassetteId, null);
      const meldung = `**Das hat nicht geklappt:** ${fehler.nachricht || 'Unbekannter Fehler'}${fehler.hinweis ? `\n\n${fehler.hinweis}` : ''}`
        + (fehler.sitzung_neu ? '\n\nBeim nächsten Senden fange ich ein neues Gespräch an.' : '');
      this.speicher.anhaengen(objekt.id, kassetteId, { rolle: 'fehler', text: meldung });
      if (sichtbar()) { this._blase('fehler', meldung, { md: true, name: false }); this._nachUnten(); }
      this.klang.spiele('fehler');
      this.r.fehler?.(objekt.id);
      return;
    }
    if (!antwort.trim() && sichtbar()) this._system('(Keine Textantwort erhalten.)');
    if (fertig && sichtbar() && !fertig.demo) {
      const teile = [];
      if (fertig.dauer_ms) teile.push(`${Math.max(1, Math.round(fertig.dauer_ms / 1000))} s`);
      if (fertig.runden) teile.push(`${fertig.runden} Runde${fertig.runden === 1 ? '' : 'n'}`);
      if (teile.length) this.verlaufEl.append(el('div', { class: 'fussnote', text: `fertig · ${teile.join(' · ')}` }));
      this._nachUnten();
    }
    this.klang.spiele('fertig');
    this.r.fertig?.(objekt.id, sichtbar());
    if (k?.excel && jsonBloecke(antwort).length && sichtbar()) {
      this._system('Belege erkannt – mit „📊 Belege → Excel“ speicherst du sie als Tabelle.');
    }
  }
}
