// Kleiner, sicherer Markdown-Renderer für die Sprechblasen.
// Alles wird zuerst maskiert; danach entstehen nur die Tags, die dieser Code selbst erzeugt.

function maskiere(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function zeile(text) {
  // Inline-Code zuerst herauslösen, damit darin nichts formatiert wird
  const codes = [];
  let s = text.replace(/`([^`\n]+)`/g, (_, c) => { codes.push(c); return `\u0000${codes.length - 1}\u0000`; });
  s = maskiere(s);
  // Links: nur http(s) und mailto
  s = s.replace(/\[([^\]\n]{1,300})\]\(((?:https?:\/\/|mailto:)[^\s)]{1,800})\)/g,
    (_, t, url) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${t}</a>`);
  // nackte URLs
  s = s.replace(/(^|[\s(])(https?:\/\/[^\s<)]{3,800})/g,
    (_, vor, url) => `${vor}<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`);
  s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/__([^_\n]+)__/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*\w])\*([^*\n]+)\*(?!\w)/g, '$1<em>$2</em>');
  s = s.replace(/(^|[^_\w])_([^_\n]+)_(?!\w)/g, '$1<em>$2</em>');
  s = s.replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
  s = s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${maskiere(codes[+i])}</code>`);
  return s;
}

function tabellenZeile(z) {
  let t = z.trim();
  if (t.startsWith('|')) t = t.slice(1);
  if (t.endsWith('|')) t = t.slice(0, -1);
  return t.split('|').map((x) => x.trim());
}

/** Markdown-Text → sicheres HTML. */
export function markdown(text) {
  const zeilen = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
  const aus = [];
  let i = 0;
  let absatz = [];
  const absatzSchliessen = () => {
    if (absatz.length) { aus.push(`<p>${absatz.map(zeile).join('<br>')}</p>`); absatz = []; }
  };
  while (i < zeilen.length) {
    const z = zeilen[i];
    // Codeblock
    const zaun = z.match(/^\s*(```|~~~)\s*([\w+-]*)\s*$/);
    if (zaun) {
      absatzSchliessen();
      const inhalt = [];
      i++;
      while (i < zeilen.length && !zeilen[i].trim().startsWith(zaun[1])) { inhalt.push(zeilen[i]); i++; }
      i++;
      const sprache = zaun[2] ? ` data-sprache="${maskiere(zaun[2])}"` : '';
      aus.push(`<pre${sprache}><code>${maskiere(inhalt.join('\n'))}</code></pre>`);
      continue;
    }
    if (!z.trim()) { absatzSchliessen(); i++; continue; }
    // Überschrift
    const h = z.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      absatzSchliessen();
      const stufe = Math.min(4, h[1].length);
      aus.push(`<h${stufe}>${zeile(h[2].replace(/\s+#+\s*$/, ''))}</h${stufe}>`);
      i++; continue;
    }
    // Trennlinie
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(z)) { absatzSchliessen(); aus.push('<hr>'); i++; continue; }
    // Tabelle
    if (z.includes('|') && i + 1 < zeilen.length && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(zeilen[i + 1])) {
      absatzSchliessen();
      const kopf = tabellenZeile(z);
      i += 2;
      const reihen = [];
      while (i < zeilen.length && zeilen[i].includes('|') && zeilen[i].trim()) { reihen.push(tabellenZeile(zeilen[i])); i++; }
      aus.push('<table><thead><tr>' + kopf.map((k) => `<th>${zeile(k)}</th>`).join('') + '</tr></thead><tbody>'
        + reihen.map((r) => '<tr>' + kopf.map((_, k) => `<td>${zeile(r[k] ?? '')}</td>`).join('') + '</tr>').join('')
        + '</tbody></table>');
      continue;
    }
    // Zitat
    if (/^\s*>/.test(z)) {
      absatzSchliessen();
      const inhalt = [];
      while (i < zeilen.length && /^\s*>/.test(zeilen[i])) { inhalt.push(zeilen[i].replace(/^\s*>\s?/, '')); i++; }
      aus.push(`<blockquote>${markdown(inhalt.join('\n'))}</blockquote>`);
      continue;
    }
    // Liste
    const li = z.match(/^(\s*)([-*+]|\d{1,3}[.)])\s+(.*)$/);
    if (li) {
      absatzSchliessen();
      const geordnet = /\d/.test(li[2]);
      const punkte = [];
      while (i < zeilen.length) {
        const m = zeilen[i].match(/^(\s*)([-*+]|\d{1,3}[.)])\s+(.*)$/);
        if (m && /\d/.test(m[2]) === geordnet) {
          let eintrag = m[3].replace(/^\[( |x|X)\]\s+/, (_, x) => (x.trim() ? '☑ ' : '☐ '));
          punkte.push({ text: eintrag, tiefe: Math.floor(m[1].length / 2) });
          i++;
        } else if (zeilen[i].trim() && /^\s{2,}/.test(zeilen[i]) && punkte.length) {
          punkte[punkte.length - 1].text += ' ' + zeilen[i].trim();
          i++;
        } else break;
      }
      const tag = geordnet ? 'ol' : 'ul';
      aus.push(`<${tag}>` + punkte.map((p) => `<li${p.tiefe ? ` style="margin-left:${p.tiefe * 1.1}em"` : ''}>${zeile(p.text)}</li>`).join('') + `</${tag}>`);
      continue;
    }
    absatz.push(z);
    i++;
  }
  absatzSchliessen();
  return aus.join('');
}

/** Findet ```json-Blöcke (z. B. Belege des Quittungsscanners). */
export function jsonBloecke(text) {
  const funde = [];
  const re = /```json\s*\n([\s\S]*?)```/g;
  let m;
  while ((m = re.exec(String(text)))) {
    try { funde.push(JSON.parse(m[1])); } catch { /* unvollständig oder kein JSON */ }
  }
  return funde;
}
