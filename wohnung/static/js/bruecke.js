// Verbindung zur lokalen Brücke (server.py). Ohne Brücke läuft die Wohnung im Demo-Modus.

const token = document.querySelector('meta[name="orangerie-token"]')?.getAttribute('content') || '';

function kopf(extra = {}) {
  return { 'X-Orangerie-Token': token, ...extra };
}

export class BrueckenFehler extends Error {
  constructor(nachricht, { hinweis = null, status = 0, modus = null } = {}) {
    super(nachricht);
    this.hinweis = hinweis;
    this.status = status;
    this.modus = modus;
  }
}

/** Liest einen Server-Sent-Events-Strom aus einer fetch-Antwort. */
async function* sseLesen(antwort, signal) {
  const leser = antwort.body.getReader();
  const dekoder = new TextDecoder();
  let puffer = '';
  try {
    while (true) {
      if (signal?.aborted) return;
      const { value, done } = await leser.read();
      if (done) break;
      puffer += dekoder.decode(value, { stream: true });
      let grenze;
      while ((grenze = puffer.indexOf('\n\n')) >= 0) {
        const block = puffer.slice(0, grenze);
        puffer = puffer.slice(grenze + 2);
        let typ = 'message';
        const daten = [];
        for (const z of block.split('\n')) {
          if (z.startsWith('event:')) typ = z.slice(6).trim();
          else if (z.startsWith('data:')) daten.push(z.slice(5).replace(/^ /, ''));
        }
        if (!daten.length) continue;
        let inhalt;
        try { inhalt = JSON.parse(daten.join('\n')); } catch { inhalt = { t: daten.join('\n') }; }
        yield { typ, daten: inhalt };
      }
    }
  } finally {
    try { leser.releaseLock(); } catch { /* egal */ }
  }
}

export const bruecke = {
  get hatToken() { return Boolean(token); },

  async status() {
    if (!token) return null;
    try {
      const r = await fetch('api/status', { headers: kopf(), cache: 'no-store' });
      if (!r.ok) return null;
      return await r.json();
    } catch {
      return null;
    }
  },

  /** Startet eine Anfrage und liefert die Ereignisse des Antwortstroms. */
  async *chat(nutzlast, signal) {
    let r;
    try {
      r = await fetch('api/chat', {
        method: 'POST',
        headers: kopf({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(nutzlast),
        signal,
      });
    } catch (e) {
      if (e.name === 'AbortError') return;
      throw new BrueckenFehler('Die Brücke antwortet nicht.', {
        hinweis: 'Läuft das Fenster mit server.py noch? Sonst starte es neu (siehe README).',
      });
    }
    if (!r.ok) {
      let d = {};
      try { d = await r.json(); } catch { /* keine JSON-Antwort */ }
      throw new BrueckenFehler(d.fehler || `Fehler ${r.status}`, { status: r.status, modus: d.modus || null });
    }
    yield* sseLesen(r, signal);
  },

  async stopp(anfrageId) {
    if (!token || !anfrageId) return false;
    try {
      const r = await fetch('api/stopp', {
        method: 'POST', headers: kopf({ 'Content-Type': 'application/json' }), body: JSON.stringify({ anfrage_id: anfrageId }),
      });
      return (await r.json()).gestoppt === true;
    } catch {
      return false;
    }
  },

  async ablage(datei, { kassette = null, objekt = null, eigene = false } = {}) {
    const form = new FormData();
    if (kassette) form.append('kassette', kassette);
    if (objekt) form.append('objekt', objekt);
    if (eigene) form.append('eigene', '1');
    form.append('datei', datei, datei.name);
    const r = await fetch('api/ablage', { method: 'POST', headers: kopf(), body: form });
    let d = {};
    try { d = await r.json(); } catch { /* leer */ }
    if (!r.ok) throw new BrueckenFehler(d.fehler || `Hochladen fehlgeschlagen (${r.status})`);
    return d;
  },

  /** Schickt Belege an den Excel-Export und lädt die Datei herunter. */
  async excel(belege) {
    const r = await fetch('api/quittungen/excel', {
      method: 'POST', headers: kopf({ 'Content-Type': 'application/json' }), body: JSON.stringify(belege),
    });
    if (!r.ok) {
      let d = {};
      try { d = await r.json(); } catch { /* leer */ }
      throw new BrueckenFehler(d.fehler || `Excel-Export fehlgeschlagen (${r.status})`);
    }
    const blob = await r.blob();
    const name = (r.headers.get('Content-Disposition') || '').match(/filename="?([^";]+)"?/)?.[1] || 'quittungen.xlsx';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    return name;
  },
};
