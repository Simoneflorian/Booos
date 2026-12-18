// Web Worker: Die Computergegner rechnen hier, damit Wohnung und Oberfläche flüssig bleiben.
// Nachricht rein: {id, spiel, zustand, staerke, saat} – raus: {id, zug} oder {id, fehler}.
import { MODULE } from './katalog.js';
import { zufallsQuelle } from './gemeinsam.js';

self.onmessage = (e) => {
  const { id, spiel, zustand, staerke, saat } = e.data || {};
  try {
    const modul = MODULE[spiel];
    if (!modul) throw new Error(`Unbekanntes Spiel: ${spiel}`);
    self.postMessage({ id, zug: modul.kiZug(zustand, staerke, zufallsQuelle(saat)) });
  } catch (f) {
    self.postMessage({ id, fehler: String(f?.message || f) });
  }
};
