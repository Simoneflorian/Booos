// Gemeinsame Helfer der Brettspiel-Regeln (ohne DOM: laufen im Browser, im Web Worker und in Node).

/** Schneller, reproduzierbarer Zufall (mulberry32). Liefert Zahlen in [0, 1). */
export function zufallsQuelle(saat = (Math.random() * 2 ** 32) >>> 0) {
  let s = saat >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Millisekunden-Uhr, die überall läuft. */
export const jetzt = () => (globalThis.performance?.now ? globalThis.performance.now() : Date.now());

/** Zwei unabhängige 32-Bit-Schlüsseltabellen für Zobrist-Hashing (zusammen 64 Bit). */
export function zobristTabelle(anzahl, saat) {
  const r = zufallsQuelle(saat);
  const a = new Int32Array(anzahl);
  const b = new Int32Array(anzahl);
  for (let i = 0; i < anzahl; i++) {
    a[i] = (r() * 4294967296) | 0;
    b[i] = (r() * 4294967296) | 0;
  }
  return { a, b };
}

/** Wählt zufällig ein Element. */
export const waehle = (liste, zufall = Math.random) => liste[Math.floor(zufall() * liste.length)];

/** Stärke-Stufen der Computergegner. */
export const STAERKEN = [
  { id: 'leicht', name: 'Leicht' },
  { id: 'mittel', name: 'Mittel' },
  { id: 'schwer', name: 'Schwer' },
];

export const MATT = 30000;
