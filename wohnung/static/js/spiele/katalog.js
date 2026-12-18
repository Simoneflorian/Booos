// Verzeichnis aller Brettspiele (ohne DOM: auch für den Denk-Worker).
//
// Jedes Spielmodul bietet dieselbe Schnittstelle, Zustände sind reine JSON-Daten:
//   info                  { id, titel, kurz, sitze: [{ name, … }], wuerfel: false | 1 | 2,
//                           optionen?: [{ id, text, standard }], regeln: [Text], minSpieler?, sitzeFrei? }
//   neu(optionen)         → Anfangszustand z (z.zuege ist das Zugprotokoll)
//   amZug(z)              → Index des Platzes, der dran ist
//   zuege(z)              → erlaubte Züge [{ id, pfad: [Feld, …], wahl?, schlag, … }]
//   ziehe(z, zug)         → neuer Zustand
//   ergebnis(z)           → null oder { sieger: Index | null, text, linie? }
//   statusText(z)         → kurze Zeile für die Seitenleiste
//   kiZug(z, staerke, zufall) → einer der Züge aus zuege(z), für den Computer
//   Würfelspiele zusätzlich: brauchtWurf(z), wuerfle(z, augen); z.meldung und z.anzeige für die Anzeige.
// Gezeichnet wird in zeichnen.js (ZEICHNUNGEN[id]), Denkpausen und Bedienhinweise stehen in brettspiele.js.
import * as schach from './schach.js';
import * as dame from './dame.js';
import * as muehle from './muehle.js';
import * as viergewinnt from './viergewinnt.js';
import * as mensch from './mensch.js';
import * as backgammon from './backgammon.js';

/** Reihenfolge der Auswahlkarten. */
export const SPIELE = [schach, mensch, dame, muehle, viergewinnt, backgammon];
export const MODULE = Object.fromEntries(SPIELE.map((m) => [m.info.id, m]));
