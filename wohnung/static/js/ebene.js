// Gemeinsamer Rahmen für Vollbild-Ebenen (Bauecke, Flipper) im Stil der Spielebene.
import { el } from './ui.js';

export class Ebene {
  /** id: DOM-Kennung, titel: Überschrift, klang, beimOeffnen/beimSchliessen: Steuerung sperren und freigeben. */
  constructor({ id, titel, klang, beimOeffnen, beimSchliessen }) {
    Object.assign(this, { id, titel, klang, beimOeffnen, beimSchliessen });
    this.wurzel = null;
  }

  get offen() { return Boolean(this.wurzel && !this.wurzel.hidden); }

  oeffnen() {
    if (!this.wurzel) this._rahmen();
    if (this.offen) return;
    this.wurzel.hidden = false;
    this.klang?.spiele('panel-auf');
    this.beimOeffnen?.();
    this.gezeigt();
  }

  schliessen() {
    if (!this.offen) return;
    this.wurzel.hidden = true;
    this.klang?.spiele('panel-zu');
    this.beimSchliessen?.();
    this.verborgen();
  }

  escape() { this.schliessen(); }

  // Von Unterklassen überschrieben
  gezeigt() {}
  verborgen() {}
  kopfKnoepfe() { return []; }
  baueInhalt() {}

  _rahmen() {
    const titelId = `${this.id}-titel`;
    this.titelEl = el('h2', { id: titelId, text: this.titel });
    const zu = el('button', { class: 'rund-knopf', type: 'button', 'aria-label': `${this.titel} schließen`, title: 'Schließen (Esc)', onclick: () => this.schliessen() });
    zu.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5 L15 15 M15 5 L5 15"/></svg>';
    this.inhalt = el('div', { class: 'spiel-inhalt' });
    this.wurzel = el('div', { id: this.id, class: 'spielebene', hidden: true },
      el('div', { class: 'spielkarte', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titelId },
        el('header', { class: 'karte-kopf' }, this.titelEl, ...this.kopfKnoepfe(), zu),
        this.inhalt));
    this.wurzel.addEventListener('pointerdown', (e) => { if (e.target === this.wurzel) this.schliessen(); });
    document.body.append(this.wurzel);
    this.baueInhalt();
  }
}
