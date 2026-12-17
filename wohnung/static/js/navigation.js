// Begehbarkeit, Kollision und Wegsuche (A* auf einem feinen Raster, danach geglättet).
export class Navigation {
  constructor({ x0 = -11, x1 = 11, z0 = -6, z1 = 6, zelle = 0.2, radius = 0.3 } = {}) {
    Object.assign(this, { x0, x1, z0, z1, zelle, radius });
    this.flaechen = [];
    this.hindernisse = [];
    this.nx = Math.ceil((x1 - x0) / zelle);
    this.nz = Math.ceil((z1 - z0) / zelle);
    this.raster = null;
  }

  begehbar(f) { this.flaechen.push(f); this.raster = null; }

  /** Hindernis: Rechteck {x0,x1,z0,z1} oder Kreis {x,z,r}. */
  hindernis(h) { this.hindernisse.push(h); this.raster = null; }

  freiGenau(x, z) {
    let drin = false;
    for (const f of this.flaechen) {
      if (x >= f.x0 && x <= f.x1 && z >= f.z0 && z <= f.z1) { drin = true; break; }
    }
    if (!drin) return false;
    const r = this.radius;
    for (const h of this.hindernisse) {
      if (h.r !== undefined) {
        const dx = x - h.x, dz = z - h.z;
        if (dx * dx + dz * dz < (h.r + r) * (h.r + r)) return false;
      } else {
        const cx = Math.max(h.x0, Math.min(x, h.x1)), cz = Math.max(h.z0, Math.min(z, h.z1));
        const dx = x - cx, dz = z - cz;
        if (dx * dx + dz * dz < r * r) return false;
      }
    }
    return true;
  }

  _baueRaster() {
    this.raster = new Uint8Array(this.nx * this.nz);
    for (let j = 0; j < this.nz; j++) {
      for (let i = 0; i < this.nx; i++) {
        const [x, z] = this.mitte(i, j);
        this.raster[j * this.nx + i] = this.freiGenau(x, z) ? 1 : 0;
      }
    }
  }

  mitte(i, j) { return [this.x0 + (i + 0.5) * this.zelle, this.z0 + (j + 0.5) * this.zelle]; }
  zelleBei(x, z) {
    return [Math.floor((x - this.x0) / this.zelle), Math.floor((z - this.z0) / this.zelle)];
  }
  zelleFrei(i, j) {
    if (!this.raster) this._baueRaster();
    return i >= 0 && j >= 0 && i < this.nx && j < this.nz && this.raster[j * this.nx + i] === 1;
  }

  naechsterFrei(x, z, maxRadius = 3) {
    if (this.freiGenau(x, z)) return { x, z };
    if (!this.raster) this._baueRaster();
    const [ci, cj] = this.zelleBei(x, z);
    let best = null, bestD = Infinity;
    const n = Math.ceil(maxRadius / this.zelle);
    for (let dj = -n; dj <= n; dj++) {
      for (let di = -n; di <= n; di++) {
        if (!this.zelleFrei(ci + di, cj + dj)) continue;
        const [mx, mz] = this.mitte(ci + di, cj + dj);
        const d = (mx - x) ** 2 + (mz - z) ** 2;
        if (d < bestD) { bestD = d; best = { x: mx, z: mz }; }
      }
    }
    return best;
  }

  sicht(a, b) {
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.max(1, Math.ceil(d / 0.08));
    for (let k = 1; k < n; k++) {
      const t = k / n;
      if (!this.freiGenau(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)) return false;
    }
    return true;
  }

  /** Weg von a nach b als Liste von Punkten {x,z} (inklusive Start und Ziel) oder null. */
  pfad(a, b) {
    if (!this.raster) this._baueRaster();
    const start = this.freiGenau(a.x, a.z) ? a : this.naechsterFrei(a.x, a.z);
    const ziel = this.freiGenau(b.x, b.z) ? b : this.naechsterFrei(b.x, b.z);
    if (!start || !ziel) return null;
    if (this.sicht(start, ziel)) return [a, ziel];
    const [si, sj] = this.zelleBei(start.x, start.z);
    const [zi, zj] = this.zelleBei(ziel.x, ziel.z);
    const n = this.nx * this.nz;
    const g = new Float32Array(n).fill(Infinity);
    const vor = new Int32Array(n).fill(-1);
    const zu = new Uint8Array(n);
    const offen = [];
    const idx = (i, j) => j * this.nx + i;
    const h = (i, j) => Math.hypot(i - zi, j - zj);
    const s0 = idx(si, sj);
    g[s0] = 0;
    offen.push([h(si, sj), s0]);
    const nachbarn = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.4142], [1, -1, 1.4142], [-1, 1, 1.4142], [-1, -1, 1.4142]];
    let gefunden = false;
    while (offen.length) {
      // kleine Prioritätsliste: lineares Minimum reicht bei ~6000 Zellen
      let m = 0;
      for (let k = 1; k < offen.length; k++) if (offen[k][0] < offen[m][0]) m = k;
      const [, aktuell] = offen.splice(m, 1)[0];
      if (zu[aktuell]) continue;
      zu[aktuell] = 1;
      const ci = aktuell % this.nx, cj = Math.floor(aktuell / this.nx);
      if (ci === zi && cj === zj) { gefunden = true; break; }
      for (const [di, dj, kosten] of nachbarn) {
        const ni = ci + di, nj = cj + dj;
        const zielZelle = ni === zi && nj === zj;
        if (!zielZelle && !this.zelleFrei(ni, nj)) continue;
        if (di && dj && (!this.zelleFrei(ci + di, cj) || !this.zelleFrei(ci, cj + dj)) && !zielZelle) continue;
        const k = idx(ni, nj);
        const ng = g[aktuell] + kosten;
        if (ng < g[k]) { g[k] = ng; vor[k] = aktuell; offen.push([ng + h(ni, nj), k]); }
      }
    }
    if (!gefunden) return null;
    const zellen = [];
    for (let k = idx(zi, zj); k !== -1; k = vor[k]) zellen.push(k);
    zellen.reverse();
    const punkte = [a, ...zellen.slice(1, -1).map((k) => {
      const [x, z] = this.mitte(k % this.nx, Math.floor(k / this.nx));
      return { x, z };
    }), ziel];
    // Fadenziehen: unnötige Zwischenpunkte entfernen
    const glatt = [punkte[0]];
    let i = 0;
    while (i < punkte.length - 1) {
      let j = punkte.length - 1;
      while (j > i + 1 && !this.sicht(punkte[i], punkte[j])) j--;
      glatt.push(punkte[j]);
      i = j;
    }
    return glatt;
  }
}
