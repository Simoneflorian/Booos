// Tests der Schachregeln und des Computergegners: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import * as schach from '../static/js/spiele/schach.js';

const { perft } = schach._intern;

test('Perft: Grundstellung und bekannte Prüfstellungen', () => {
  assert.equal(perft('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 3), 8902);
  assert.equal(perft('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 4), 197281);
  assert.equal(perft('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', 3), 97862);
  assert.equal(perft('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', 4), 43238);
  assert.equal(perft('r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', 3), 9467);
  assert.equal(perft('rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', 3), 62379);
});

/** Spielt Züge in Koordinatenschreibweise (z. B. "e2e4", "a7a8q"). */
function spiele(z, folge) {
  for (const uci of folge.split(' ')) {
    const kandidaten = schach.zuege(z).filter((m) => m.pfad[0] + m.pfad[1] === uci.slice(0, 4));
    const m = uci.length > 4 ? kandidaten.find((k) => k.wahl?.toLowerCase().startsWith({ q: 'd', r: 't', b: 'l', n: 's' }[uci[4]])) : kandidaten[0];
    assert.ok(m, `Zug ${uci} sollte erlaubt sein`);
    z = schach.ziehe(z, m);
  }
  return z;
}

test('Schäfermatt: Notation und Matt-Erkennung', () => {
  const z = spiele(schach.neu(), 'e2e4 e7e5 f1c4 b8c6 d1h5 g8f6 h5f7');
  assert.deepEqual(z.zuege, ['e4', 'e5', 'Lc4', 'Sc6', 'Dh5', 'Sf6', 'Dxf7#']);
  const e = schach.ergebnis(z);
  assert.equal(e.sieger, 0);
  assert.match(e.text, /Schachmatt/);
});

test('Rochade, en passant und Umwandlung in der Notation', () => {
  let z = spiele(schach.neu(), 'e2e4 a7a6 e4e5 d7d5 e5d6');
  assert.equal(z.zuege.at(-1), 'exd6');
  assert.equal(z.letzter.geschlagen, 'd5');
  z = spiele(schach.neu(), 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 e1g1');
  assert.equal(z.zuege.at(-1), 'O-O');
  assert.deepEqual(z.letzter.rochade, { von: 'h1', nach: 'f1' });
  z = schach.ausFen('8/P7/8/8/8/8/8/k6K w - - 0 1');
  const umwandlungen = schach.zuege(z).filter((m) => m.pfad[0] === 'a7');
  assert.deepEqual(umwandlungen.map((m) => m.wahl).sort(), ['Dame', 'Läufer', 'Springer', 'Turm']);
  z = spiele(z, 'a7a8n');
  assert.equal(z.zuege.at(-1), 'a8S');
});

test('Mehrdeutige Züge bekommen eine Zusatzangabe', () => {
  // König auf e1 würde h1–d1 blockieren, deshalb steht er hier auf e2
  assert.equal(spiele(schach.ausFen('k7/8/8/8/8/8/4K3/R6R w - - 0 1'), 'a1d1').zuege.at(-1), 'Tad1');
  assert.equal(spiele(schach.ausFen('k7/8/8/8/8/8/8/R3K2R w KQ - 0 1'), 'a1d1').zuege.at(-1), 'Td1');
  assert.equal(spiele(schach.ausFen('k7/8/8/8/8/R7/8/R3K3 w - - 0 1'), 'a3a2').zuege.at(-1), 'T3a2+');
});

test('Remis: Patt, ungenügendes Material, 50 Züge, Wiederholung', () => {
  assert.match(schach.ergebnis(schach.ausFen('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')).text, /Patt/);
  assert.match(schach.ergebnis(schach.ausFen('8/8/4k3/8/8/2K5/8/8 w - - 0 1')).text, /Keiner kann/);
  assert.match(schach.ergebnis(schach.ausFen('8/8/4k3/8/8/2KB4/8/8 w - - 0 1')).text, /Keiner kann/);
  assert.equal(schach.ergebnis(schach.ausFen('8/8/4k3/8/8/2KR4/8/8 w - - 0 1')), null);
  assert.match(schach.ergebnis(schach.ausFen('8/8/4k3/8/8/2KR4/8/8 w - - 100 80')).text, /50-Züge/);
  const z = spiele(schach.neu(), 'g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8');
  assert.match(schach.ergebnis(z).text, /wiederholung/i);
});

test('Computer findet Matt in einem Zug (alle Stufen außer leicht)', () => {
  const z = schach.ausFen('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1');
  for (const stufe of ['mittel', 'schwer']) {
    const m = schach.kiZug(z, stufe);
    assert.deepEqual(m.pfad, ['a1', 'a8'], stufe);
  }
});

test('Computer schlägt eine hängende Dame und hält das Zeitlimit', () => {
  const z = schach.ausFen('rnb1kbnr/pppp1ppp/8/4p1q1/3P4/8/PPP1PPPP/RNBQKBNR w KQkq - 0 3');
  const t0 = performance.now();
  const m = schach.kiZug(z, 'schwer');
  const ms = performance.now() - t0;
  assert.deepEqual(m.pfad, ['c1', 'g5']);
  assert.ok(ms < 4000, `zu langsam: ${ms} ms`);
});

test('Computer findet ein Matt in zwei Zügen', () => {
  // Weiß: Kc6, Tb1; Schwarz: Ka8 – 1. Kb6 (oder Kc7) Kb8?? / Ka7 … Matt im zweiten Zug
  const z = schach.ausFen('k7/8/2K5/8/8/8/8/1R6 w - - 0 1');
  const m = schach.kiZug(z, 'schwer');
  const nach = schach.ziehe(z, m);
  if (schach.ergebnis(nach)?.sieger === 0) return;   // sofortiges Matt ist noch besser
  assert.equal(schach.ergebnis(nach), null, 'kein Patt');
  const antworten = schach.zuege(nach);
  for (const a of antworten) {
    const z2 = schach.ziehe(nach, a);
    const matt = schach.zuege(z2).some((w) => schach.ergebnis(schach.ziehe(z2, w))?.sieger === 0);
    assert.ok(matt, `nach ${a.pfad.join('-')} kein Matt gefunden`);
  }
});

test('Eine ganze Partie Computer gegen Computer bleibt regelkonform', () => {
  let z = schach.neu();
  for (let i = 0; i < 40 && !schach.ergebnis(z); i++) {
    const m = schach.kiZug(z, i % 2 ? 'leicht' : 'mittel');
    assert.ok(schach.zuege(z).some((x) => x.id === m.id));
    z = schach.ziehe(z, m);
  }
  assert.ok(z.zuege.length >= 10);
});
