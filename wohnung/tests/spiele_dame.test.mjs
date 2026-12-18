import test from 'node:test';
import assert from 'node:assert/strict';
import * as dame from '../static/js/spiele/dame.js';

/** Baut ein Brett aus einer Liste "feld:stein" (stein: w, W, s, S). */
function stellung(liste, amZug = 0, optionen = {}) {
  const felder = Array(64).fill('.');
  for (const eintrag of liste) {
    const [feld, stein] = eintrag.split(':');
    const i = (8 - Number(feld[1])) * 8 + 'abcdefgh'.indexOf(feld[0]);
    felder[i] = stein;
  }
  const text = felder.join('');
  return { brett: text, amZug, optionen, ohneFortschritt: 0, verlauf: [text + amZug], zuege: [], letzter: null };
}

test('Grundstellung: 12 Steine je Seite, 7 Eröffnungszüge', () => {
  const z = dame.neu();
  assert.equal([...z.brett].filter((c) => c === 'w').length, 12);
  assert.equal([...z.brett].filter((c) => c === 's').length, 12);
  assert.equal(dame.zuege(z).length, 7);
});

test('Schlagzwang: nur Schläge sind erlaubt', () => {
  const z = stellung(['c3:w', 'd4:s', 'g3:w', 'h8:s']);
  const zw = dame.zuege(z);
  assert.deepEqual(zw.map((m) => m.id), ['c3-e5']);
  assert.match(dame.statusText(z), /Schlagzwang/);
});

test('Mehrfachsprung muss zu Ende gezogen werden', () => {
  const z = stellung(['a1:w', 'b2:s', 'd4:s', 'h8:s']);
  assert.deepEqual(dame.zuege(z).map((m) => m.pfad.join('-')), ['a1-c3-e5']);
});

test('Steine schlagen nur vorwärts – außer mit der Option', () => {
  const z = stellung(['d4:w', 'c3:s', 'h8:s']);
  assert.ok(!dame.zuege(z).some((m) => m.schlag));
  const mit = stellung(['d4:w', 'c3:s', 'h8:s'], 0, { rueckwaerts: true });
  assert.deepEqual(dame.zuege(mit).filter((m) => m.schlag).map((m) => m.id), ['d4-b2']);
});

test('Fliegende Dame schlägt aus der Ferne und landet frei dahinter', () => {
  const z = stellung(['a1:W', 'e5:s', 'h2:s']);
  const ziele = dame.zuege(z).map((m) => m.pfad.at(-1)).sort();
  assert.deepEqual(ziele, ['f6', 'g7', 'h8']);
});

test('Ein Stein darf in einer Serie nicht zweimal übersprungen werden', () => {
  // Dame auf d4 mit vier schwarzen Steinen im Quadrat: höchstens jeder Stein einmal
  const z = stellung(['a1:W', 'c3:s', 'c5:s', 'e5:s', 'e3:s']);
  for (const m of dame.zuege(z)) assert.equal(new Set(m.geschlagen).size, m.geschlagen.length);
});

test('Umwandlung erst am Zugende auf der Grundreihe', () => {
  const z = dame.ziehe(stellung(['b7:w', 'h2:s']), { id: dame.zuege(stellung(['b7:w', 'h2:s'])).find((m) => m.pfad[1] === 'a8').id });
  assert.ok(z.brett.includes('W'));
  // Mit Rückwärtsschlagen: Stein erreicht mitten in der Serie die Grundreihe, schlägt rückwärts weiter → bleibt Stein
  const ohne = stellung(['b4:w', 'c5:s', 'e7:s', 'a1:s'], 0, { rueckwaerts: true });
  const kurz = dame.zuege(ohne).find((m) => m.id === 'b4-d6-f8');
  assert.ok(kurz, 'Serie b4-d6-f8 erwartet');
  assert.equal(kurz.befoerdert, true);
  const mit = stellung(['b4:w', 'c5:s', 'e7:s', 'g7:s', 'a1:s'], 0, { rueckwaerts: true });
  const lang = dame.zuege(mit).find((m) => m.id === 'b4-d6-f8-h6');
  assert.ok(lang, 'Serie b4-d6-f8-h6 erwartet');
  assert.equal(lang.befoerdert, false);
  assert.ok(!dame.zuege(mit).some((m) => m.id === 'b4-d6-f8'), 'Serie muss weitergehen');
});

test('Wer nicht ziehen kann, verliert', () => {
  const z = stellung(['a1:w', 'b2:s', 'c3:s'], 0);
  assert.equal(dame.ergebnis(z).sieger, 1);
});

test('Computer nimmt einen freien Stein und spielt regelkonform', () => {
  const z = stellung(['c3:w', 'e3:w', 'd4:s', 'h8:s', 'f8:s'], 0);
  assert.ok(['c3-e5', 'e3-c5'].includes(dame.kiZug(z, 'mittel').id));
  let s = dame.neu();
  for (let i = 0; i < 60 && !dame.ergebnis(s); i++) {
    const m = dame.kiZug(s, i % 2 ? 'leicht' : 'mittel');
    assert.ok(dame.zuege(s).some((x) => x.id === m.id));
    s = dame.ziehe(s, m);
  }
});
