// Bauhelfer: Grundformen mit Cache, Platzieren, statisches Verschmelzen.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const geoCache = new Map();
function gecacht(schluessel, bauen) {
  if (!geoCache.has(schluessel)) geoCache.set(schluessel, bauen());
  return geoCache.get(schluessel);
}

const r3 = (v) => Math.round(v * 1000) / 1000;

export const G = {
  kiste(b, h, t, r = 0.03, seg = 3) {
    const rr = Math.max(0.001, Math.min(r, Math.min(b, h, t) / 2 - 0.002));
    return gecacht(`kiste|${r3(b)}|${r3(h)}|${r3(t)}|${r3(rr)}|${seg}`, () => new RoundedBoxGeometry(b, h, t, seg, rr));
  },
  box(b, h, t) {
    return gecacht(`box|${r3(b)}|${r3(h)}|${r3(t)}`, () => new THREE.BoxGeometry(b, h, t));
  },
  zyl(ro, ru, h, seg = 28, offen = false, start = 0, laenge = Math.PI * 2) {
    return gecacht(`zyl|${r3(ro)}|${r3(ru)}|${r3(h)}|${seg}|${offen}|${r3(start)}|${r3(laenge)}`,
      () => new THREE.CylinderGeometry(ro, ru, h, seg, 1, offen, start, laenge));
  },
  kugel(r, w = 28, h = 18, ps = 0, pl = Math.PI * 2, ts = 0, tl = Math.PI) {
    return gecacht(`kugel|${r3(r)}|${w}|${h}|${r3(ps)}|${r3(pl)}|${r3(ts)}|${r3(tl)}`,
      () => new THREE.SphereGeometry(r, w, h, ps, pl, ts, tl));
  },
  torus(r, rohr, rs = 12, ts = 40, bogen = Math.PI * 2) {
    return gecacht(`torus|${r3(r)}|${r3(rohr)}|${rs}|${ts}|${r3(bogen)}`, () => new THREE.TorusGeometry(r, rohr, rs, ts, bogen));
  },
  kegel(r, h, seg = 24) {
    return gecacht(`kegel|${r3(r)}|${r3(h)}|${seg}`, () => new THREE.ConeGeometry(r, h, seg));
  },
  kapsel(r, l, seg = 8) {
    return gecacht(`kapsel|${r3(r)}|${r3(l)}|${seg}`, () => new THREE.CapsuleGeometry(r, l, seg, 16));
  },
  dreh(punkte, seg = 32, name = null) {
    const schluessel = name ? `dreh|${name}|${seg}` : `dreh|${punkte.map((p) => p.map(r3).join(',')).join(';')}|${seg}`;
    return gecacht(schluessel, () => new THREE.LatheGeometry(punkte.map(([x, y]) => new THREE.Vector2(x, y)), seg));
  },
  scheibe(r, seg = 32) {
    return gecacht(`scheibe|${r3(r)}|${seg}`, () => new THREE.CircleGeometry(r, seg));
  },
  ebene(b, h) {
    return gecacht(`ebene|${r3(b)}|${r3(h)}`, () => new THREE.PlaneGeometry(b, h));
  },
  ikosa(r) {
    return gecacht(`ikosa|${r3(r)}`, () => new THREE.IcosahedronGeometry(r, 0));
  },
  oktaeder(r) {
    return gecacht(`okta|${r3(r)}`, () => new THREE.OctahedronGeometry(r, 0));
  },
};

/** Mesh erzeugen, platzieren und anhängen. */
export function teil(eltern, geo, mat, pos = [0, 0, 0], rot = [0, 0, 0], skal = null) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(pos[0], pos[1], pos[2]);
  m.rotation.set(rot[0], rot[1], rot[2]);
  if (skal) m.scale.set(skal[0], skal[1], skal[2]);
  eltern.add(m);
  return m;
}

export function gruppe(eltern, pos = [0, 0, 0], rotY = 0) {
  const g = new THREE.Group();
  g.position.set(pos[0], pos[1], pos[2]);
  g.rotation.y = rotY;
  if (eltern) eltern.add(g);
  return g;
}

/**
 * Verschmilzt alle unbewegten Meshes einer Gruppe pro Material zu wenigen Meshes.
 * Jedes Originalteil behält über das Attribut „teil“ eine eigene Kennung für die Tuschelinien.
 * Kinder mit userData.beweglich bleiben unangetastet.
 */
export function verschmelzen(wurzel) {
  wurzel.updateMatrixWorld(true);
  const proMaterial = new Map();
  const weg = [];
  wurzel.traverse((o) => {
    if (o === wurzel) return;
    let p = o, beweglich = false;
    while (p && p !== wurzel) { if (p.userData.beweglich) { beweglich = true; break; } p = p.parent; }
    if (beweglich || !o.isMesh || o.isInstancedMesh || Array.isArray(o.material) || !o.visible) return;
    const layer = o.layers.mask;
    const schluessel = o.material.uuid + '|' + layer;
    if (!proMaterial.has(schluessel)) proMaterial.set(schluessel, { material: o.material, layer, teile: [] });
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    g.applyMatrix4(o.matrixWorld);
    const kennung = 0.02 + Math.random() * 0.96;
    g.setAttribute('teil', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(kennung), 1));
    g.clearGroups();
    proMaterial.get(schluessel).teile.push(g);
    weg.push(o);
  });
  for (const o of weg) o.parent.remove(o);
  const inv = new THREE.Matrix4().copy(wurzel.matrixWorld).invert();
  for (const { material, layer, teile } of proMaterial.values()) {
    const g = mergeGeometries(teile, false);
    if (!g) continue;
    g.applyMatrix4(inv);
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, material);
    m.layers.mask = layer;
    m.userData.verschmolzen = true;
    wurzel.add(m);
  }
}
