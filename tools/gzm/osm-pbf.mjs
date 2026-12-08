// Czytnik pliku mapy OSM (.osm.pbf) bez zewnętrznych programów: tylko to, czego potrzebują dojścia piesze (walk.mjs) —
// drogi, perony, korytarze i przejścia w wycinku bbox. Wynik w układzie Overpass: { elements: [node | way | relation] }.
import fs from "fs";
import zlib from "zlib";

class Pb {
  constructor(b, p = 0, e = b.length) { this.b = b; this.p = p; this.e = e; }
  // liczby > 2^32 (numery węzłów) — bez przesunięć bitowych, do 2^53
  v() { let r = 0, m = 1, x; do { x = this.b[this.p++]; r += (x & 127) * m; m *= 128; } while (x & 128); return r; }
  z() { const n = this.v(); return n % 2 ? -(n + 1) / 2 : n / 2; }
  sub() { const n = this.v(), s = new Pb(this.b, this.p, this.p + n); this.p += n; return s; }
  buf() { const n = this.v(); this.p += n; return this.b.subarray(this.p - n, this.p); }
  skip(w) { if (w === 0) this.v(); else if (w === 1) this.p += 8; else if (w === 2) { const n = this.v(); this.p += n; } else if (w === 5) this.p += 4; else throw new Error("pbf: typ pola " + w); }
  each(fn) { while (this.p < this.e) { const t = this.v(), f = Math.floor(t / 8), w = t % 8, p0 = this.p; if (fn(f, w) === false || this.p === p0) this.skip(w); } }
  list(fn) { const o = []; while (this.p < this.e) o.push(fn(this)); return o; }
}
const U = p => p.v(), Z = p => p.z();

function* blocks(file) {
  const fd = fs.openSync(file, "r"), size = fs.fstatSync(fd).size;
  const rd = (pos, n) => { const b = Buffer.allocUnsafe(n); if (fs.readSync(fd, b, 0, n, pos) !== n) throw new Error("pbf: ucięty plik"); return b; };
  try {
    for (let pos = 0; pos < size;) {
      const hl = rd(pos, 4).readUInt32BE(0); let type = "", len = 0;
      const h = new Pb(rd(pos + 4, hl)); h.each(f => { if (f === 1) type = h.buf().toString(); else if (f === 3) len = h.v(); else return false; });
      const blob = new Pb(rd(pos + 4 + hl, len)); let data = null;
      blob.each(f => { if (f === 1) data = blob.buf(); else if (f === 3) data = zlib.inflateSync(blob.buf()); else return false; });
      pos += 4 + hl + len;
      if (type === "OSMData") { if (!data) throw new Error("pbf: nieznana kompresja"); yield data; }
    }
  } finally { fs.closeSync(fd); }
}
function open(data) {
  const b = new Pb(data), o = { str: [], groups: [], gran: 100, la: 0, lo: 0 };
  b.each(f => {
    if (f === 1) { const s = b.sub(); s.each(g => { if (g === 1) o.str.push(s.buf()); else return false; }); }
    else if (f === 2) o.groups.push(b.sub()); else if (f === 17) o.gran = b.v(); else if (f === 19) o.la = b.v(); else if (f === 20) o.lo = b.v(); else return false;
  });
  return o;
}
const tagsOf = (S, K, V) => { const t = {}; K.forEach((k, i) => { t[S(k)] = S(V[i]); }); return t; };
const strs = B => { const c = []; return i => c[i] != null ? c[i] : (c[i] = B.str[i].toString()); };
const isWay = t => t.highway || t.railway === "platform" || t.public_transport === "platform" || /^(corridor|area|room)$/.test(t.indoor || "");
const isRel = t => t.railway === "platform" || (t.public_transport === "platform" && t.train === "yes");
const NODE_TAGS = /^(highway|railway|crossing|crossing:signals|crossing_ref|traffic_signals)$/;

// bbox: { s, w, n, e }
export function readPbf(file, box) {
  const rels = [], need = new Set();
  // 1) relacje peronów — ich obrysy bywają liniami bez własnych oznaczeń
  for (const data of blocks(file)) {
    const B = open(data), S = strs(B);
    for (const g of B.groups) g.each(f => {
      if (f !== 4) return false;
      const r = g.sub(); let id = 0, K = [], V = [], M = [], T = [];
      r.each(x => { if (x === 1) id = r.v(); else if (x === 2) K = r.sub().list(U); else if (x === 3) V = r.sub().list(U); else if (x === 9) M = r.sub().list(Z); else if (x === 10) T = r.sub().list(U); else return false; });
      const tags = tagsOf(S, K, V); if (!isRel(tags)) return;
      let a = 0; const members = M.map((d, i) => ({ type: ["node", "way", "relation"][T[i]], ref: a += d }));
      members.forEach(m => { if (m.type === "way") need.add(m.ref); }); rels.push({ type: "relation", id, tags, members });
    });
  }
  // 2) węzły z wycinka (w pliku rosnąco po numerze) i drogi
  let cap = 1 << 22, n = 0, ids = new Float64Array(cap), la = new Float64Array(cap), lo = new Float64Array(cap);
  const nt = new Map(), ways = [], used = new Set();
  const find = id => { let a = 0, b = n; while (a < b) { const m = (a + b) >>> 1; if (ids[m] < id) a = m + 1; else b = m; } return a < n && ids[a] === id ? a : -1; };
  for (const data of blocks(file)) {
    const B = open(data), S = strs(B), k = 1e-9;
    for (const g of B.groups) g.each(f => {
      if (f === 1) throw new Error("pbf: zwykłe węzły (bez DenseNodes) nieobsługiwane");
      if (f === 2) {
        const d = g.sub(); let I, A, O, KV = null;
        d.each(x => { if (x === 1) I = d.sub(); else if (x === 8) A = d.sub(); else if (x === 9) O = d.sub(); else if (x === 10) KV = d.sub(); else return false; });
        let id = 0, a = 0, o = 0;
        while (I.p < I.e) {
          id += I.z(); a += A.z(); o += O.z();
          const lat = k * (B.la + B.gran * a), lon = k * (B.lo + B.gran * o), ok = lat >= box.s && lat <= box.n && lon >= box.w && lon <= box.e;
          let t = null;
          if (KV && KV.p < KV.e) for (let q; (q = KV.v()) !== 0;) { const v = KV.v(); if (ok && NODE_TAGS.test(S(q))) (t = t || {})[S(q)] = S(v); }
          if (!ok) continue;
          if (n && id <= ids[n - 1]) throw new Error("pbf: węzły nie po kolei");
          if (n === cap) { cap *= 2; const gr = x => { const y = new Float64Array(cap); y.set(x); return y; }; ids = gr(ids); la = gr(la); lo = gr(lo); }
          ids[n] = id; la[n] = lat; lo[n] = lon; n++; if (t) nt.set(id, t);
        }
      } else if (f === 3) {
        const w = g.sub(); let id = 0, K = [], V = [], R = null;
        w.each(x => { if (x === 1) id = w.v(); else if (x === 2) K = w.sub().list(U); else if (x === 3) V = w.sub().list(U); else if (x === 8) R = w.sub(); else return false; });
        const tags = tagsOf(S, K, V); if (!R || !(need.has(id) || isWay(tags))) return;
        let a = 0; const nodes = R.list(Z).map(d => a += d);
        if (!nodes.some(x => find(x) >= 0)) return;
        nodes.forEach(x => used.add(x)); ways.push({ type: "way", id, tags, nodes });
      } else return false;
    });
  }
  const nodes = []; for (const id of used) { const i = find(id); if (i >= 0) { const e = { type: "node", id, lat: la[i], lon: lo[i] }; if (nt.has(id)) e.tags = nt.get(id); nodes.push(e); } }
  const have = new Set(ways.map(w => w.id));
  return { elements: nodes.concat(ways, rels.filter(r => r.members.some(m => have.has(m.ref)))) };
}
