// Demo-Modus: Wenn keine Brücke oder kein Claude Code da ist, antwortet ein ehrlicher Platzhalter.

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

const ANLEITUNG = {
  'keine-bruecke':
    'So bekommst du die echte Verbindung:\n\n1. Öffne den Ordner `wohnung` auf deinem Rechner.\n'
    + '2. Starte `start.command` (Mac), `start.bat` (Windows) oder `start.sh` (Linux).\n'
    + '3. Öffne die Adresse, die im Fenster erscheint (sie beginnt mit `http://127.0.0.1`).',
  'nicht-erreichbar':
    'Die Brücke hat diese Seite ausgeliefert, antwortet aber gerade nicht. '
    + 'Schau, ob das Fenster mit dem Server noch offen ist, und starte es sonst neu.',
  'ohne-claude':
    'Die Brücke läuft, findet aber **Claude Code** nicht.\n\n'
    + '1. Installiere Claude Code und melde dich einmal im Terminal mit `claude` an.\n'
    + '2. Falls es trotzdem nicht klappt: Trag den Pfad zum Programm in `lokal.json` unter `claude_pfad` ein.\n'
    + '3. Starte die Brücke neu.',
};

function text({ objekt, kassette, nachricht, grund }) {
  const teile = [];
  teile.push('**Demo-Modus** – hier antwortet noch nicht deine KI, sondern ein Platzhalter.');
  if (kassette) {
    teile.push(`Du sprichst mit dem **${objekt.titel}**, im Schacht steckt **${kassette.titel}**. ${kassette.beschreibung || ''}`.trim());
    if (kassette.skill) teile.push(`Mit Verbindung würde deine Nachricht an dein lokales Claude Code gehen und dort deinen Skill „${kassette.skill}“ nutzen.`);
    else teile.push('Mit Verbindung würde deine Nachricht an dein lokales Claude Code gehen, mit der Bauanleitung dieser Kassette.');
  } else {
    teile.push(`Du sprichst mit dem **${objekt.titel}**. Der Schacht ist noch **offen** – trotzdem nutzbar: Mit Verbindung antwortet Claude Code dann in der Rolle des Gegenstands.`);
  }
  if (nachricht) teile.push('Deine Nachricht:\n\n> ' + nachricht.split('\n').slice(0, 6).join('\n> '));
  teile.push(ANLEITUNG[grund] || ANLEITUNG['keine-bruecke']);
  return teile.join('\n\n');
}

/** Liefert dieselben Ereignisse wie die Brücke, nur lokal erzeugt. */
export async function* demoAntwort(info, signal) {
  yield { typ: 'start', daten: { demo: true } };
  await pause(350);
  const ganz = text(info);
  const stuecke = ganz.match(/[\s\S]{1,7}/g) || [];
  for (const s of stuecke) {
    if (signal?.aborted) return;
    await pause(12 + Math.random() * 22);
    yield { typ: 'text', daten: { t: s } };
  }
  yield { typ: 'fertig', daten: { demo: true } };
}
