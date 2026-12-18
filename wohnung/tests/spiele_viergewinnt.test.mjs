import test from 'node:test';
import assert from 'node:assert/strict';
import * as vier from '../static/js/spiele/viergewinnt.js';

function spiele(spalten) {
  let z = vier.neu();
  for (const c of spalten) z = vier.ziehe(z, { id: `s${c}` });
  return z;
}

test('69 Viererfenster und Schwerkraft', () => {
  assert.equal(vier._intern.FENSTER.length, 69);
  const z = spiele([3, 3, 3]);
  assert.deepEqual(z.letzter, { spalte: 3, zeile: 2, seite: 0 });
});

test('Sieg waagerecht, senkrecht, schräg und volle Spalte', () => {
  assert.equal(vier.ergebnis(spiele([0, 0, 1, 1, 2, 2, 3])).sieger, 0);
  assert.equal(vier.ergebnis(spiele([0, 1, 0, 1, 0, 1, 0])).sieger, 0);
  const schraeg = spiele([0, 1, 1, 2, 2, 3, 2, 3, 3, 6, 3]);
  const e = vier.ergebnis(schraeg);
  assert.equal(e.sieger, 0);
  assert.equal(e.linie.length, 4);
  const voll = spiele([0, 0, 0, 0, 0, 0]);
  assert.ok(!vier.zuege(voll).some((m) => m.spalte === 0));
});

test('Computer gewinnt sofort und blockiert Drohungen', () => {
  for (const stufe of ['leicht', 'mittel', 'schwer']) {
    assert.equal(vier.kiZug(spiele([0, 6, 1, 6, 2, 5]), stufe).spalte, 3, `${stufe}: Sieg in Spalte D`);
  }
  for (const stufe of ['mittel', 'schwer']) {
    assert.equal(vier.kiZug(spiele([0, 6, 1, 6, 2]), stufe).spalte, 3, `${stufe}: blockieren`);
  }
});

test('Schwer verliert nicht gegen Mittel und bleibt im Zeitlimit', () => {
  let z = vier.neu();
  let i = 0;
  while (!vier.ergebnis(z)) {
    const t0 = performance.now();
    const m = vier.kiZug(z, i % 2 === 0 ? 'schwer' : 'mittel');
    assert.ok(performance.now() - t0 < 2500);
    z = vier.ziehe(z, m);
    i++;
  }
  assert.notEqual(vier.ergebnis(z).sieger, 1);
});
