import test from 'node:test';
import assert from 'node:assert/strict';
import * as bg from '../static/js/spiele/backgammon.js';
import { zufallsQuelle } from '../static/js/spiele/gemeinsam.js';

/** Stellung bauen: hell/dunkel = {Zunge: Anzahl}, dann würfelt Seite p. */
function stellung({ hell = {}, dunkel = {}, bar = [0, 0], aus = null }, p, wurf) {
  const z = bg.neu();
  z.punkte = new Array(24).fill(0);
  for (const [n, k] of Object.entries(hell)) z.punkte[n - 1] += k;
  for (const [n, k] of Object.entries(dunkel)) z.punkte[n - 1] -= k;
  const summe = (o) => Object.values(o).reduce((a, b) => a + b, 0);
  z.bar = bar.slice();
  z.aus = aus || [15 - summe(hell) - bar[0], 15 - summe(dunkel) - bar[1]];
  z.phase = 'wurf';
  z.amZug = p;
  return bg.wuerfle(z, wurf);
}
const pfade = (z) => [...new Set(bg.zuege(z).map((m) => m.pfad.join('>') + ':' + m.wuerfel))].sort();

test('Startaufstellung: je 15 Steine und 167 Pips', () => {
  const z = bg.neu();
  for (const p of [0, 1]) {
    const { m } = bg._intern.sicht(z, p);
    let steine = 0, pips = 0;
    for (let s = 0; s <= 25; s++) { steine += m[s]; pips += m[s] * s; }
    assert.equal(steine, 15);
    assert.equal(pips, 167);
  }
});

test('Eröffnungswurf: Gleichstand wiederholen, sonst beginnt die höhere Zahl', () => {
  let z = bg.wuerfle(bg.neu(), [4, 4]);
  assert.equal(z.phase, 'eroeffnung');
  z = bg.wuerfle(z, [1, 3]);
  assert.equal(z.amZug, 1);
  assert.deepEqual(z.rest, [1, 3]);
  assert.ok(bg.zuege(z).length > 0);
});

test('Beide Würfel nutzen, wenn es irgendwie geht', () => {
  // Mit der 3 zuerst von 9 nach 6 wäre die 6 danach nicht spielbar – also nur 13/10
  const z = stellung({ hell: { 13: 1, 9: 1 }, dunkel: { 7: 2, 3: 2, 24: 11 } }, 0, [6, 3]);
  assert.deepEqual(pfade(z), ['p13>p10:3']);
});

test('Geht nur ein Würfel, muss es der höhere sein', () => {
  const z = stellung({ hell: { 13: 1 }, dunkel: { 5: 2, 24: 13 } }, 0, [6, 2]);
  assert.deepEqual(pfade(z), ['p13>p7:6']);
  const n = bg.ziehe(z, bg.zuege(z)[0]);
  assert.equal(n.amZug, 1, 'die 2 ist danach nicht spielbar, die Runde endet');
});

test('Schlagen, Bar und Einsetzen', () => {
  let z = stellung({ hell: { 13: 2, 6: 13 }, dunkel: { 10: 1, 24: 14 } }, 0, [3, 1]);
  const schlag = bg.zuege(z).find((m) => m.pfad.join('>') === 'p13>p10');
  assert.ok(schlag.schlag);
  z = bg.ziehe(z, schlag);
  assert.deepEqual(z.bar, [0, 1]);
  // Wer auf der Bar steht, muss zuerst einsetzen: mit Augenzahl d auf Zunge d (Dunkel)
  const d = stellung({ hell: { 6: 15 }, dunkel: { 24: 14 }, bar: [0, 1] }, 1, [5, 2]);
  assert.ok(bg.zuege(d).every((m) => m.pfad[0] === 'bar1'));
  assert.deepEqual(pfade(d), ['bar1>p2:2', 'bar1>p5:5']);
  // Beide Einsetzfelder gesperrt: kein Zug, die andere Seite ist dran
  const zu = stellung({ hell: { 2: 2, 5: 2, 6: 11 }, dunkel: { 24: 14 }, bar: [0, 1] }, 1, [5, 2]);
  assert.equal(zu.amZug, 0);
  assert.match(zu.meldung, /nicht ziehen/);
});

test('Abtragen: passende Zahl oder höhere vom höchsten Feld, nur mit allen Steinen daheim', () => {
  const z = stellung({ hell: { 5: 2, 3: 1 }, dunkel: { 24: 15 } }, 0, [6, 1]);
  assert.deepEqual(pfade(z), ['p3>p2:1', 'p5>aus0:6', 'p5>p4:1']);
  const drau = stellung({ hell: { 7: 1, 5: 2 }, dunkel: { 24: 15 } }, 0, [6, 5]);
  assert.ok(!pfade(drau).some((p) => p.includes('aus')), 'kein Abtragen mit einem Stein auf 7');
});

test('Pasch zählt vierfach', () => {
  let z = stellung({ hell: { 24: 2, 13: 5, 8: 3, 6: 5 }, dunkel: { 1: 2, 12: 5, 17: 3, 19: 5 } }, 0, [4, 4]);
  for (let i = 0; i < 4; i++) { assert.equal(z.amZug, 0); z = bg.ziehe(z, bg.zuege(z)[0]); }
  assert.equal(z.amZug, 1);
  assert.match(z.zuege.at(-1), /^Hell 4-4: (\S+ ){3}\S+$/);
});

test('Gewinnarten: einfach, Gammon, Backgammon', () => {
  const fall = (dunkel, aus) => {
    let z = stellung({ hell: { 1: 1 }, dunkel, aus }, 0, [2, 1]);
    z = bg.ziehe(z, bg.zuege(z)[0]);
    return bg.ergebnis(z).wert;
  };
  assert.equal(fall({ 20: 14 }, [14, 1]), 1);
  assert.equal(fall({ 20: 15 }, [14, 0]), 2);
  assert.equal(fall({ 20: 14, 3: 1 }, [14, 0]), 3);
});

test('Computer baut mit 3-1 zum Auftakt den Fünfer-Punkt', () => {
  for (const stufe of ['mittel', 'schwer']) {
    let z = bg.wuerfle(bg.neu(), [3, 1]);
    assert.equal(z.amZug, 0);
    while (z.amZug === 0) z = bg.ziehe(z, bg.kiZug(z, stufe));
    assert.equal(z.punkte[4], 2, `${stufe}: zwei Steine auf der 5`);
  }
});

test('Zwei Computer spielen eine ganze Partie in vertretbarer Zeit', () => {
  const zufall = zufallsQuelle(2024);
  const w = () => 1 + Math.floor(zufall() * 6);
  let z = bg.neu();
  let langsamster = 0, schritte = 0;
  while (!bg.ergebnis(z) && schritte < 5000) {
    if (bg.brauchtWurf(z)) z = bg.wuerfle(z, [w(), w()]);
    else {
      const t0 = performance.now();
      const m = bg.kiZug(z, z.amZug === 0 ? 'schwer' : 'leicht');
      langsamster = Math.max(langsamster, performance.now() - t0);
      z = bg.ziehe(z, m);
    }
    const steine = (p) => z.bar[p] + z.aus[p] + z.punkte.reduce((s, v) => s + (p === 0 ? Math.max(v, 0) : Math.max(-v, 0)), 0);
    assert.equal(steine(0), 15); assert.equal(steine(1), 15);
    schritte++;
  }
  assert.ok(bg.ergebnis(z), 'Partie endet');
  assert.ok(langsamster < 1500, `langsamster Zug ${langsamster.toFixed(0)} ms`);
});
