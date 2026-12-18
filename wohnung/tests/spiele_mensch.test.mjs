import test from 'node:test';
import assert from 'node:assert/strict';
import * as mensch from '../static/js/spiele/mensch.js';
import { zufallsQuelle } from '../static/js/spiele/gemeinsam.js';

/** Stellung bauen: figuren je Spieler als relative Positionen, Spieler p hat d gewürfelt. */
function stellung(figuren, p, d, optionen = {}) {
  const z = mensch.neu(optionen);
  z.figuren = figuren.map((f) => f.slice());
  z.amZug = p;
  return mensch.wuerfle(z, d);
}
const HAUS = [-1, -1, -1, -1];
const pfade = (z) => mensch.zuege(z).map((m) => m.pfad.join('>')).sort();

test('Drei Versuche ohne bewegliche Figur, dann ist die nächste Person dran', () => {
  let z = mensch.neu();
  z = mensch.wuerfle(z, 3);
  assert.equal(z.amZug, 0); assert.equal(z.versuche, 1);
  z = mensch.wuerfle(z, 2);
  assert.equal(z.amZug, 0); assert.equal(z.versuche, 2);
  z = mensch.wuerfle(z, 1);
  assert.equal(z.amZug, 1); assert.equal(z.versuche, 0);
});

test('Mit einer 6 heraus, danach noch einmal würfeln', () => {
  let z = mensch.wuerfle(mensch.neu(), 6);
  assert.deepEqual(pfade(z), ['h0-0>b0', 'h0-1>b0', 'h0-2>b0', 'h0-3>b0']);
  z = mensch.ziehe(z, { id: 'f2' });
  assert.deepEqual(z.figuren[0], [-1, -1, 0, -1]);
  assert.equal(z.amZug, 0); assert.ok(mensch.brauchtWurf(z));
  // Figur steht auf dem Startfeld, Figuren warten: Startfeld muss geräumt werden
  z = mensch.wuerfle(z, 4);
  assert.deepEqual(pfade(z), ['b0>b4']);
});

test('Herausziehen ist Pflicht und geht vor; eigene Figur blockiert', () => {
  const z = stellung([[-1, -1, 12, 30], HAUS, HAUS, HAUS], 0, 6);
  assert.deepEqual(pfade(z), ['h0-0>b0', 'h0-1>b0']);
  // Startfeld von eigener Figur belegt, deren Ziel ebenfalls: freie Wahl unter den anderen
  const z2 = stellung([[-1, 0, 6, 20], HAUS, HAUS, HAUS], 0, 6);
  assert.deepEqual(pfade(z2), ['b20>b26', 'b6>b12']);
});

test('Schlagen schickt die fremde Figur ins Haus – auch beim Herauskommen', () => {
  // Koralle startet auf Bahnfeld 10; relativ 38 ist Bahnfeld 8 – genau 3 Felder vor Safran auf Feld 5
  assert.equal(mensch._intern.absolut(1, 38), 8);
  let z = stellung([[5, -1, -1, -1], [38, -1, -1, -1], HAUS, HAUS], 0, 3);
  const m = mensch.zuege(z)[0];
  assert.deepEqual(m.schlag, { spieler: 1, k: 0 });
  z = mensch.ziehe(z, m);
  assert.deepEqual(z.figuren[1], HAUS);
  // Fremde Figur auf dem eigenen Startfeld wird beim Herauskommen geschlagen
  z = stellung([[-1, -1, -1, -1], [30, -1, -1, -1], HAUS, HAUS], 0, 6);
  z = mensch.ziehe(z, mensch.zuege(z)[0]);
  assert.deepEqual(z.figuren[0], [0, -1, -1, -1]);
  assert.deepEqual(z.figuren[1], HAUS);
});

test('Ziel: genaue Augenzahl, kein Überschießen, Überspringen nur mit Option', () => {
  const z = stellung([[38, 41, 43, 10], HAUS, HAUS, HAUS], 0, 4);
  // 38+4 = 42 frei (41 wird übersprungen) → erlaubt; 41+4 zu weit; 10+4 = 14
  assert.deepEqual(pfade(z), ['b10>b14', 'b38>z0-2']);
  const ohne = stellung([[38, 41, 43, 10], HAUS, HAUS, HAUS], 0, 4, { zielSpringen: false });
  assert.deepEqual(pfade(ohne), ['b10>b14']);
  // Eigene Figur auf dem Zielfeld blockiert
  const block = stellung([[37, 42, 43, 10], HAUS, HAUS, HAUS], 0, 5);
  assert.deepEqual(pfade(block), ['b10>b15']);
});

test('Schlagzwang nur mit Option, Freimachen geht vor', () => {
  const frei = stellung([[5, 20, -1, -1], [38, -1, -1, -1], HAUS, HAUS], 0, 3);
  assert.equal(mensch.zuege(frei).length, 2);
  const zwang = stellung([[5, 20, 40, 41], [38, -1, -1, -1], HAUS, HAUS], 0, 3, { schlagzwang: true });
  assert.deepEqual(pfade(zwang), ['b5>b8']);
  // Startfeld räumen geht vor dem Schlagen
  const raeumen = stellung([[0, 5, -1, -1], [38, -1, -1, -1], HAUS, HAUS], 0, 3, { schlagzwang: true });
  assert.deepEqual(pfade(raeumen), ['b0>b3']);
});

test('Sieg, wenn alle vier Figuren im Ziel sind; drei Versuche auch mit fertigen Zielfiguren', () => {
  let z = stellung([[39, 41, 42, 43], HAUS, HAUS, HAUS], 0, 1);
  z = mensch.ziehe(z, mensch.zuege(z)[0]);
  assert.equal(mensch.ergebnis(z).sieger, 0);
  // Ziel 42, 43 belegt, Rest im Haus: nichts kann ziehen → drei Versuche
  const drei = stellung([[42, 43, -1, -1], HAUS, HAUS, HAUS], 0, 2);
  assert.equal(drei.amZug, 0); assert.equal(drei.versuche, 1);
  // Zielfigur auf 40 könnte noch vorrücken → kein Dreifachversuch
  const einmal = stellung([[40, 43, -1, -1], HAUS, HAUS, HAUS], 0, 3);
  assert.equal(einmal.amZug, 1);
});

test('Computer schlägt lieber, als nur zu laufen', () => {
  const z = stellung([[5, 20, -1, -1], [38, -1, -1, -1], HAUS, HAUS], 0, 3);
  for (const stufe of ['mittel', 'schwer']) assert.ok(mensch.kiZug(z, stufe, zufallsQuelle(7)).schlag, stufe);
});

test('Vier Computer spielen eine ganze Partie, auch mit freien Plätzen', () => {
  for (const aktiv of [[true, true, true, true], [true, false, true, false], [false, true, true, true]]) {
    const zufall = zufallsQuelle(aktiv.filter(Boolean).length * 11);
    let z = mensch.neu({ aktiv });
    let schritte = 0;
    while (!mensch.ergebnis(z) && schritte < 20000) {
      if (mensch.brauchtWurf(z)) z = mensch.wuerfle(z, 1 + Math.floor(zufall() * 6));
      else z = mensch.ziehe(z, mensch.kiZug(z, ['leicht', 'mittel', 'schwer'][z.amZug % 3], zufall));
      assert.ok(aktiv[z.amZug], 'nur aktive Plätze sind am Zug');
      schritte++;
    }
    const e = mensch.ergebnis(z);
    assert.ok(e && aktiv[e.sieger], `Partie mit ${aktiv} endet regulär`);
    assert.equal(mensch.brett(z).length, aktiv.filter(Boolean).length * 4);
  }
});
