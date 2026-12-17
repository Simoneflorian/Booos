// Lokaler Speicher – bleibt nur in diesem Browser auf deinem Rechner:
// Belegung der Schächte, selbst bespielte Kassetten, Gesprächs-IDs, Gesprächsverläufe, Einstellungen.

const S = {
  belegung: 'orangerie.belegung',
  eigene: 'orangerie.eigene',
  sitzungen: 'orangerie.sitzungen',
  verlauf: 'orangerie.verlauf',
  einstellungen: 'orangerie.einstellungen',
};
const MAX_NACHRICHTEN = 80;
const MAX_GESPRAECHE = 40;

function lesen(k, standard) {
  try {
    const v = JSON.parse(localStorage.getItem(k));
    return v && typeof v === 'object' ? v : standard;
  } catch {
    return standard;
  }
}
function schreiben(k, v) {
  try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; }
}

export function slug(text) {
  return String(text || '').toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 28) || 'kassette';
}

export class Speicher {
  constructor(register) {
    this.register = register;
    this.belegung = lesen(S.belegung, {});
    this.eigene = lesen(S.eigene, {});
    this.sitzungen = lesen(S.sitzungen, {});
    this.verlaeufe = lesen(S.verlauf, {});
    this.einstellungen = { ton: true, musik: true, hilfeGesehen: false, ...lesen(S.einstellungen, {}) };
  }

  // ------------------------------------------------------------ Kassetten
  existiert(id) { return Boolean(id && (this.register.kassetten[id] || this.eigene[id])); }

  kassetteVon(objektId) {
    const id = Object.prototype.hasOwnProperty.call(this.belegung, objektId)
      ? this.belegung[objektId]
      : this.register.objekte[objektId]?.kassette ?? null;
    return this.existiert(id) ? id : null;
  }

  eintrag(id) {
    if (!id) return null;
    const r = this.register.kassetten[id];
    if (r) return { id, eigen: false, ...r };
    const e = this.eigene[id];
    if (e) {
      return {
        id, eigen: true, art: 'eigene', titel: e.titel, etikett: e.etikett, farbe: e.farbe, skill: e.skill || null,
        anweisungen: e.anweisungen || '', beschreibung: e.beschreibung || 'Selbst bespielte Leerkassette.',
        begruessung: e.begruessung || `Kassette „${e.titel}“ läuft. Worum geht es?`,
        passt_zu: e.passt_zu || [], ablage: e.ablage !== false, werkzeuge: [],
      };
    }
    return null;
  }

  alle() {
    return [
      ...Object.keys(this.register.kassetten).map((id) => this.eintrag(id)),
      ...Object.keys(this.eigene).map((id) => this.eintrag(id)),
    ];
  }

  setzeKassette(objektId, id) {
    this.belegung[objektId] = id || null;
    schreiben(S.belegung, this.belegung);
  }

  /** Wo steckt diese Kassette gerade? Liefert Objekt-IDs. */
  steckIn(id) {
    return Object.keys(this.register.objekte).filter((o) => this.kassetteVon(o) === id);
  }

  eigeneSpeichern(daten, alteId = null) {
    let id = alteId;
    if (!id) {
      const basis = 'eigen-' + slug(daten.titel);
      id = basis;
      let n = 2;
      while (this.existiert(id)) id = `${basis}-${n++}`;
    }
    const vorher = this.eigene[id];
    this.eigene[id] = {
      titel: String(daten.titel || 'Leerkassette').slice(0, 60),
      etikett: String(daten.etikett || daten.titel || 'LEER').toUpperCase().slice(0, 22),
      farbe: daten.farbe || '#F57C1F',
      skill: daten.skill ? String(daten.skill).trim().slice(0, 80) : '',
      anweisungen: String(daten.anweisungen || '').slice(0, 8000),
      beschreibung: String(daten.beschreibung || '').slice(0, 300),
      ablage: daten.ablage !== false,
    };
    schreiben(S.eigene, this.eigene);
    // Claude Code friert den Systemprompt beim ersten Aufruf eines Gesprächs ein. Neue Anweisungen
    // oder ein anderer Skill wirken also nur in neuen Sitzungen: laufende Sitzungen dieser Kassette beenden.
    const neu = this.eigene[id];
    if (vorher && (vorher.anweisungen !== neu.anweisungen || vorher.skill !== neu.skill)) {
      for (const schluessel of Object.keys(this.sitzungen)) {
        if (!schluessel.endsWith(`|${id}`)) continue;
        delete this.sitzungen[schluessel];
        const v = this.verlaeufe[schluessel];
        if (v?.nachrichten?.length) {
          v.nachrichten.push({ rolle: 'system', text: 'Kassette neu bespielt – ab hier beginnt Claude das Gespräch von vorn.', zeit: Date.now() });
        }
      }
      schreiben(S.sitzungen, this.sitzungen);
      schreiben(S.verlauf, this.verlaeufe);
    }
    return id;
  }

  eigeneEntfernen(id) {
    if (!this.eigene[id]) return;
    delete this.eigene[id];
    for (const [o, k] of Object.entries(this.belegung)) if (k === id) this.belegung[o] = null;
    schreiben(S.eigene, this.eigene);
    schreiben(S.belegung, this.belegung);
  }

  // ------------------------------------------------------------ Gespräche
  schluessel(objektId, kassetteId) { return `${objektId}|${kassetteId || 'offen'}`; }

  sitzung(o, k) { return this.sitzungen[this.schluessel(o, k)] || null; }
  setzeSitzung(o, k, id) {
    const s = this.schluessel(o, k);
    if (id) this.sitzungen[s] = id; else delete this.sitzungen[s];
    schreiben(S.sitzungen, this.sitzungen);
  }

  verlauf(o, k) { return this.verlaeufe[this.schluessel(o, k)]?.nachrichten || []; }

  anhaengen(o, k, nachricht) {
    const s = this.schluessel(o, k);
    const v = this.verlaeufe[s] || { nachrichten: [] };
    v.nachrichten.push({ ...nachricht, zeit: Date.now() });
    if (v.nachrichten.length > MAX_NACHRICHTEN) v.nachrichten = v.nachrichten.slice(-MAX_NACHRICHTEN);
    v.zuletzt = Date.now();
    this.verlaeufe[s] = v;
    const schluessel = Object.keys(this.verlaeufe);
    if (schluessel.length > MAX_GESPRAECHE) {
      schluessel.sort((a, b) => (this.verlaeufe[a].zuletzt || 0) - (this.verlaeufe[b].zuletzt || 0));
      for (const alt of schluessel.slice(0, schluessel.length - MAX_GESPRAECHE)) delete this.verlaeufe[alt];
    }
    // Wenn der Speicher voll ist: ältere Hälfte der längsten Gespräche kürzen
    while (!schreiben(S.verlauf, this.verlaeufe)) {
      const laengstes = Object.values(this.verlaeufe).sort((a, b) => b.nachrichten.length - a.nachrichten.length)[0];
      if (!laengstes || laengstes.nachrichten.length <= 2) break;
      laengstes.nachrichten = laengstes.nachrichten.slice(Math.floor(laengstes.nachrichten.length / 2));
    }
  }

  vergessen(o, k) {
    const s = this.schluessel(o, k);
    delete this.verlaeufe[s];
    delete this.sitzungen[s];
    schreiben(S.verlauf, this.verlaeufe);
    schreiben(S.sitzungen, this.sitzungen);
  }

  // ------------------------------------------------------------ Einstellungen
  einstellung(k, v) {
    if (v === undefined) return this.einstellungen[k];
    this.einstellungen[k] = v;
    schreiben(S.einstellungen, this.einstellungen);
    return v;
  }
}
