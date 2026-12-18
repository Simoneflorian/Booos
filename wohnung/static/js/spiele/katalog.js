// Verzeichnis aller Brettspiele (ohne DOM: auch für den Denk-Worker).
import * as schach from './schach.js';
import * as dame from './dame.js';
import * as muehle from './muehle.js';
import * as viergewinnt from './viergewinnt.js';
import * as mensch from './mensch.js';
import * as backgammon from './backgammon.js';

/** Reihenfolge der Auswahlkarten. */
export const SPIELE = [schach, mensch, dame, muehle, viergewinnt, backgammon];
export const MODULE = Object.fromEntries(SPIELE.map((m) => [m.info.id, m]));
