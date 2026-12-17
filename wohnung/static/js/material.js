// Toon-Materialien und prozedurale 70er-Muster (alles aus Code, keine Bilddateien).
import * as THREE from 'three';
import { P } from './palette.js';

let verlauf = null;
/** Drei harte Lichtstufen: der Cel-Shading-Look. */
export function toonVerlauf() {
  if (!verlauf) {
    const stufen = new Uint8Array([105, 185, 255]);
    verlauf = new THREE.DataTexture(stufen, stufen.length, 1, THREE.RedFormat);
    verlauf.needsUpdate = true;
  }
  return verlauf;
}

const cache = new Map();

/**
 * Toon-Material mit Cache.
 * opt: map, emissive, leuchten (emissiveIntensity), transparent, deckkraft, seite ('doppelt'|'hinten')
 */
export function toon(farbe, opt = {}) {
  const schluessel = [farbe, opt.map?.uuid, opt.emissive, opt.leuchten, opt.transparent, opt.deckkraft, opt.seite, opt.eigen]
    .join('|');
  if (!opt.eigen && cache.has(schluessel)) return cache.get(schluessel);
  const m = new THREE.MeshToonMaterial({
    color: new THREE.Color(farbe),
    gradientMap: toonVerlauf(),
  });
  if (opt.map) m.map = opt.map;
  if (opt.emissive) {
    m.emissive = new THREE.Color(opt.emissive);
    m.emissiveIntensity = opt.leuchten ?? 1;
  }
  if (opt.transparent) {
    m.transparent = true;
    m.opacity = opt.deckkraft ?? 0.3;
    m.depthWrite = false;
  }
  if (opt.seite === 'doppelt') m.side = THREE.DoubleSide;
  if (opt.seite === 'hinten') m.side = THREE.BackSide;
  if (!opt.eigen) cache.set(schluessel, m);
  return m;
}

/** Unbeleuchtetes Material (Leuchtflächen, Bildschirme, Himmel-Deko). */
export function flach(farbe, opt = {}) {
  const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(farbe) });
  if (opt.map) m.map = opt.map;
  if (opt.transparent) {
    m.transparent = true;
    m.opacity = opt.deckkraft ?? 0.5;
    m.depthWrite = false;
  }
  if (opt.seite === 'doppelt') m.side = THREE.DoubleSide;
  return m;
}

// ------------------------------------------------------------------ Muster
const texturCache = new Map();

function leinwand(groesse) {
  const c = document.createElement('canvas');
  c.width = c.height = groesse;
  return [c, c.getContext('2d')];
}

function alsTextur(canvas, kachel) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.repeat.set(1 / kachel, 1 / kachel);
  return t;
}

// kleiner deterministischer Zufall, damit Muster bei jedem Start gleich aussehen
function zufall(saat) {
  let s = saat >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ZEICHNER = {
  // 70er-Tapete: versetzte Kreise mit Ringen
  kreise(ctx, g, [a, b, c]) {
    ctx.fillStyle = a; ctx.fillRect(0, 0, g, g);
    const n = 2, s = g / n;
    for (let y = 0; y < n + 1; y++) {
      for (let x = -1; x < n + 1; x++) {
        const cx = x * s + (y % 2 ? s / 2 : 0) + s / 2, cy = y * s;
        for (const [r, f] of [[0.46, b], [0.34, a], [0.24, c], [0.12, a]]) {
          ctx.fillStyle = f; ctx.beginPath(); ctx.arc(cx, cy, r * s, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
  },
  // Wellenbänder
  wellen(ctx, g, [a, b, c]) {
    ctx.fillStyle = a; ctx.fillRect(0, 0, g, g);
    const reihen = 4;
    for (let i = 0; i < reihen; i++) {
      ctx.strokeStyle = i % 2 ? b : c;
      ctx.lineWidth = g / reihen * 0.32;
      ctx.beginPath();
      for (let x = 0; x <= g; x += 4) {
        const y = (i + 0.5) * g / reihen + Math.sin(x / g * Math.PI * 4) * g * 0.04;
        x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  },
  // Schachbrett-Fliesen
  karo(ctx, g, [a, b, fuge]) {
    const n = 2, s = g / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      ctx.fillStyle = (x + y) % 2 ? a : b; ctx.fillRect(x * s, y * s, s, s);
    }
    ctx.strokeStyle = fuge; ctx.lineWidth = g * 0.012;
    for (let i = 0; i <= n; i++) {
      ctx.beginPath(); ctx.moveTo(i * s, 0); ctx.lineTo(i * s, g); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i * s); ctx.lineTo(g, i * s); ctx.stroke();
    }
  },
  // Holzdielen
  dielen(ctx, g, [a, b, fuge], saat = 7) {
    const r = zufall(saat), n = 4, h = g / n;
    ctx.fillStyle = b; ctx.fillRect(0, 0, g, g);
    for (let i = 0; i < n; i++) {
      const versatz = r() * g * 0.7;
      for (let k = -2; k < 2; k++) {
        const x0 = versatz + k * g * 0.7;
        ctx.fillStyle = r() > 0.5 ? a : b;
        ctx.fillRect(x0, i * h, g * 0.7, h);
        ctx.strokeStyle = fuge; ctx.lineWidth = g * 0.008;
        ctx.strokeRect(x0, i * h, g * 0.7, h);
      }
      ctx.strokeStyle = 'rgba(43,19,9,0.18)'; ctx.lineWidth = 1.5;
      for (let m = 0; m < 3; m++) {
        const y = i * h + h * (0.25 + 0.25 * m) + (r() - 0.5) * 4;
        ctx.beginPath(); ctx.moveTo(0, y);
        for (let x = 0; x <= g; x += 16) ctx.lineTo(x, y + Math.sin(x * 0.05 + m) * 2);
        ctx.stroke();
      }
    }
  },
  // Flauschteppich mit Ringen
  teppich(ctx, g, [a, b, c], saat = 3) {
    ctx.fillStyle = a; ctx.fillRect(0, 0, g, g);
    const r = zufall(saat);
    ctx.lineCap = 'round';
    for (let i = 0; i < g * 14; i++) {
      ctx.strokeStyle = r() > 0.45 ? b : c;
      ctx.globalAlpha = 0.28 + r() * 0.3;
      ctx.lineWidth = 1.5 + r() * 2;
      const x = r() * g, y = r() * g, w = r() * Math.PI * 2, l = 3 + r() * 6;
      for (const dx of [-g, 0, g]) for (const dy of [-g, 0, g]) {
        if (x + dx < -12 || x + dx > g + 12 || y + dy < -12 || y + dy > g + 12) continue;
        ctx.beginPath(); ctx.moveTo(x + dx, y + dy); ctx.lineTo(x + dx + Math.cos(w) * l, y + dy + Math.sin(w) * l); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  },
  // quadratische Fliesen
  fliesen(ctx, g, [a, b, fuge]) {
    const n = 4, s = g / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      ctx.fillStyle = (x * 7 + y * 3) % 5 === 0 ? b : a;
      ctx.fillRect(x * s, y * s, s, s);
    }
    ctx.strokeStyle = fuge; ctx.lineWidth = g * 0.014;
    for (let i = 0; i <= n; i++) {
      ctx.beginPath(); ctx.moveTo(i * s, 0); ctx.lineTo(i * s, g); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i * s); ctx.lineTo(g, i * s); ctx.stroke();
    }
  },
  // Flower-Power
  blumen(ctx, g, [a, b, c]) {
    ctx.fillStyle = a; ctx.fillRect(0, 0, g, g);
    const blume = (x, y, r, f1, f2) => {
      ctx.fillStyle = f1;
      for (let i = 0; i < 6; i++) {
        const w = i / 6 * Math.PI * 2;
        ctx.beginPath(); ctx.arc(x + Math.cos(w) * r * 0.62, y + Math.sin(w) * r * 0.62, r * 0.42, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = f2; ctx.beginPath(); ctx.arc(x, y, r * 0.36, 0, Math.PI * 2); ctx.fill();
    };
    for (const [x, y] of [[0.25, 0.25], [0.75, 0.75], [0.75, -0.25], [-0.25, 0.75], [1.25, 0.25], [0.25, 1.25], [1.25, 1.25], [-0.25, -0.25], [0.75, 0.25 + 1]]) {
      blume(x * g, y * g, g * 0.17, b, c);
    }
  },
  // Retro-Streifen
  streifen(ctx, g, farben) {
    const n = farben.length * 2, s = g / n;
    for (let i = 0; i < n; i++) { ctx.fillStyle = farben[i % farben.length]; ctx.fillRect(i * s, 0, s + 1, g); }
  },
  // Rauputz für Decken: leise Tupfen in zwei Nachbartönen
  putz(ctx, g, [a, b, c], saat = 11) {
    ctx.fillStyle = a; ctx.fillRect(0, 0, g, g);
    const r = zufall(saat);
    for (let i = 0; i < g * 3; i++) {
      ctx.fillStyle = r() > 0.5 ? b : c;
      ctx.globalAlpha = 0.18 + r() * 0.22;
      const x = r() * g, y = r() * g, rad = 1.5 + r() * 4.5;
      for (const dx of [-g, 0, g]) for (const dy of [-g, 0, g]) {
        if (x + dx < -8 || x + dx > g + 8 || y + dy < -8 || y + dy > g + 8) continue;
        ctx.beginPath(); ctx.arc(x + dx, y + dy, rad, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  },
  // Sechseck-Fliesen fürs Bad
  waben(ctx, g, [a, b, fuge]) {
    const r = g / (4 * Math.sqrt(3)), w = Math.sqrt(3) * r;
    ctx.fillStyle = fuge; ctx.fillRect(0, 0, g, ctx.canvas.height);
    for (let zeile = -1; zeile < 6; zeile++) {
      for (let spalte = -1; spalte < 6; spalte++) {
        const cx = spalte * w + (zeile % 2 ? w / 2 : 0), cy = zeile * r * 1.5;
        ctx.fillStyle = (((spalte + zeile * 2) % 4) + 4) % 4 === 0 ? b : a;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const winkel = Math.PI / 6 + i * Math.PI / 3;
          ctx.lineTo(cx + Math.cos(winkel) * r * 0.93, cy + Math.sin(winkel) * r * 0.93);
        }
        ctx.closePath(); ctx.fill();
      }
    }
  },
};

/** Liefert ein Muster als Textur. kachel = Kantenlänge eines Musterfelds in Metern. */
export function muster(art, farben, kachel = 1, groesse = 256) {
  const schluessel = `${art}|${farben.join(',')}|${kachel}|${groesse}`;
  if (texturCache.has(schluessel)) return texturCache.get(schluessel);
  const [c, ctx] = leinwand(groesse);
  const hoehe = art === 'waben' ? Math.round(groesse * Math.sqrt(3) / 2) : groesse;
  c.height = hoehe;
  ZEICHNER[art](ctx, groesse, farben);
  const t = alsTextur(c, kachel);
  if (hoehe !== groesse) t.repeat.y = 1 / (kachel * hoehe / groesse);
  texturCache.set(schluessel, t);
  return t;
}

/** Beschriftung auf Canvas (Etiketten, Buchrücken, Schilder). */
export function schild(text, { breite = 256, hoehe = 64, grund = P.creme, farbe = P.tinte, schrift = 'Bangers', groesse = 0.62, rand = null, drehen = false } = {}) {
  const c = document.createElement('canvas');
  c.width = breite; c.height = hoehe;
  const ctx = c.getContext('2d');
  ctx.fillStyle = grund; ctx.fillRect(0, 0, breite, hoehe);
  if (rand) { ctx.strokeStyle = rand; ctx.lineWidth = Math.max(2, hoehe * 0.06); ctx.strokeRect(0, 0, breite, hoehe); }
  ctx.fillStyle = farbe;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let px = Math.floor((drehen ? breite : hoehe) * groesse);
  ctx.font = `${px}px ${schrift}, sans-serif`;
  const platz = (drehen ? hoehe : breite) * 0.9;
  while (ctx.measureText(text).width > platz && px > 8) { px -= 2; ctx.font = `${px}px ${schrift}, sans-serif`; }
  if (drehen) {
    ctx.translate(breite / 2, hoehe / 2); ctx.rotate(-Math.PI / 2); ctx.fillText(text, 0, 2);
  } else {
    ctx.fillText(text, breite / 2, hoehe / 2 + 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Leinwand-Textur, die man pro Bild neu bemalen kann (Fernseher, Sterne). */
export function malflaeche(breite, hoehe) {
  const c = document.createElement('canvas');
  c.width = breite; c.height = hoehe;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return { canvas: c, ctx: c.getContext('2d'), textur: t };
}
