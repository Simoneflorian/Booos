import test from 'node:test';
import assert from 'node:assert/strict';
import * as muehle from '../static/js/spiele/muehle.js';

/** Stellung aus Punktnamen bauen: hell/dunkel = Listen wie ['a7', 'd7']. */
function stellung({ hell = [], dunkel = [], amZug = 0, setzen = [0, 0] }) {
  const b = Array(24).fill('.');
  for (const p of hell) b[muehle._intern.punktNr(p)] = 'w';
  for (const p of dunkel) b[muehle._intern.punktNr(p)] = 's';
  const t = b.join('');
  return { brett: t, amZug, setzen, ohneMuehle: 0, verlauf: [t + amZug], zuege: [], letzter: null };
}

test('Brettgeometrie: 24 Punkte, 32 Linien, 16 Mühlen', () => {
  assert.equal(muehle.PUNKTE.length, 24);
  const kanten = muehle.NACHBARN.reduce((n, l) => n + l.length, 0) / 2;
  assert.equal(kanten, 32);
  for (const [i, l] of muehle.NACHBARN.entries()) for (const j of l) assert.ok(muehle.NACHBARN[j].includes(i));
  assert.equal(muehle.MUEHLEN.length, 16);
  assert.deepEqual(muehle.PUNKTE.map((_, i) => muehle.punktName(i)).slice(0, 8), ['a7', 'd7', 'g7', 'g4', 'g1', 'd1', 'a1', 'a4']);
});

test('Setzphase: 24 freie Punkte, Mühle nimmt einen Stein', () => {
  assert.equal(muehle.zuege(muehle.neu()).length, 24);
  const z = stellung({ hell: ['a7', 'd7'], dunkel: ['b6', 'f6'], setzen: [7, 7] });
  const muehlenZuege = muehle.zuege(z).filter((m) => m.nach === 'g7');
  assert.deepEqual(muehlenZuege.map((m) => m.nimm).sort(), ['b6', 'f6']);
});

test('Steine aus Mühlen sind geschützt, außer alle stehen in Mühlen', () => {
  const z = stellung({ hell: ['a7', 'd7', 'a1', 'd1'], dunkel: ['b6', 'd6', 'f6', 'c3'], setzen: [0, 0] });
  // Hell zieht a1-a4? a4 ist frei; Mühle a7-a4-a1 entsteht
  const m = muehle.zuege(z).filter((x) => x.von === 'a1' && x.nach === 'a4');
  assert.ok(m.length === 1 && !m[0].nimm, 'a1 nach a4 bricht die Linie, das ist keine Mühle');
  const z2 = stellung({ hell: ['a7', 'g7', 'b4'], dunkel: ['b6', 'd6', 'f6', 'c3', 'e3', 'c5'], setzen: [0, 0] });
  // Hell hat 3 Steine: springt nach d7 → Mühle; b6-d6-f6 ist geschützt
  const opfer = muehle.zuege(z2).filter((x) => x.nach === 'd7' && x.von === 'b4').map((x) => x.nimm).sort();
  assert.deepEqual(opfer, ['c3', 'c5', 'e3']);
  const z3 = stellung({ hell: ['a7', 'g7', 'b4'], dunkel: ['b6', 'd6', 'f6'], setzen: [0, 0] });
  const alle = muehle.zuege(z3).filter((x) => x.nach === 'd7' && x.von === 'b4').map((x) => x.nimm).sort();
  assert.deepEqual(alle, ['b6', 'd6', 'f6']);
});

test('Springen mit drei Steinen, Verlust mit zwei, eingesperrt verliert', () => {
  const z = stellung({ hell: ['a7', 'g1', 'd5'], dunkel: ['b6', 'd6', 'f6', 'c3'], setzen: [0, 0] });
  assert.ok(muehle.zuege(z).some((m) => m.art === 'springen'));
  assert.match(muehle.statusText(z), /springen/);
  const zwei = stellung({ hell: ['a7', 'g1'], dunkel: ['b6', 'd6', 'f6'], setzen: [0, 0] });
  assert.equal(muehle.ergebnis(zwei).sieger, 1);
  const gesperrt = stellung({ hell: ['a7', 'd7', 'g7', 'a4'], dunkel: ['a1', 'd6', 'b4', 'g4', 'c5'], setzen: [0, 0] });
  // Hell: a7 (Nachbarn d7, a4 belegt), d7 (a7, g7, d6 belegt), g7 (d7, g4 belegt), a4 (a7, a1, b4 belegt)
  assert.equal(muehle.ergebnis(gesperrt).sieger, 1);
});

test('Computer schließt eine Mühle und verhindert gegnerische', () => {
  const z = stellung({ hell: ['a7', 'd7'], dunkel: ['b6', 'f2'], setzen: [7, 7] });
  assert.equal(muehle.kiZug(z, 'mittel').nach, 'g7');
  const z2 = stellung({ hell: ['b6', 'f2'], dunkel: ['a7', 'd7'], setzen: [7, 7] });
  assert.equal(muehle.kiZug(z2, 'mittel').nach, 'g7');
});

test('Ganze Partie Computer gegen Computer', () => {
  let z = muehle.neu();
  for (let i = 0; i < 80 && !muehle.ergebnis(z); i++) {
    const m = muehle.kiZug(z, i % 2 ? 'leicht' : 'mittel');
    assert.ok(muehle.zuege(z).some((x) => x.id === m.id));
    z = muehle.ziehe(z, m);
  }
  assert.ok(z.zuege.length >= 18);
});
