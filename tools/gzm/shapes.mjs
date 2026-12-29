// TODO 196 (29.12): przebiegi tras do mapy dla Krakowa, MLD i kolejnych miast — shapes/<linia>.json → { s: { <skrót kodów przystanków>: łamana } }.
// Ten sam układ co w GZM (build.mjs writeShapes); nazwa pliku i skrót — jak w /mapa/index.html (shapeFile, shapeHash).
import fs from "fs";
import path from "path";
import * as G from "./gtfs.mjs";
import { simplify } from "./stop-walk.mjs";

export const shapeFile = line => String(line || "").replace(/[^A-Za-z0-9-]/g, "_").slice(0, 16) || "_";
export function shapeHash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0; return h.toString(36); }
function encodeLine(pts) {
  let out = "", la = 0, lo = 0;
  const num = v => { v = v < 0 ? ~(v << 1) : v << 1; while (v >= 32) { out += String.fromCharCode((32 | (v & 31)) + 63); v >>= 5; } out += String.fromCharCode(v + 63); };
  for (const p of pts) { const a = Math.round(p[0] * 1e5), b = Math.round(p[1] * 1e5); num(a - la); num(b - lo); la = a; lo = b; }
  return out;
}
// add(zip, shape_id, numer linii, kody przystanków) przy każdym kursie; write(katalog) czyta shapes.txt. Brak pliku = linie bez przebiegu.
export function shapeCollector() {
  const want = new Map();   // zip → shape_id → Set("plik skrót")
  return {
    add(zip, shape, line, codes) {
      if (!zip || !shape) return;
      const ids = want.get(zip) || want.set(zip, new Map()).get(zip);
      (ids.get(shape) || ids.set(shape, new Set()).get(shape)).add(shapeFile(line) + " " + shapeHash(codes.join(",")));
    },
    async write(dir) {
      const files = new Map();
      for (const [zip, ids] of want) {
        const pts = new Map();
        try {
          await G.streamTable(zip, "shapes.txt", r => { if (ids.has(r.shape_id)) (pts.get(r.shape_id) || pts.set(r.shape_id, []).get(r.shape_id)).push([+r.shape_pt_sequence, +r.shape_pt_lat, +r.shape_pt_lon]); });
        } catch (e) { console.log("przebiegi tras: brak shapes.txt (" + (e.message || e) + ")"); continue; }
        for (const [id, rows] of pts) {
          const line = encodeLine(simplify(rows.sort((a, b) => a[0] - b[0]).map(r => [r[1], r[2]]), 4));
          for (const key of ids.get(id)) { const [f, h] = key.split(" "); (files.get(f) || files.set(f, {}).get(f))[h] = line; }
        }
      }
      if (files.size) fs.mkdirSync(dir, { recursive: true });
      for (const [f, s] of files) fs.writeFileSync(path.join(dir, f + ".json"), JSON.stringify({ v: 1, s }));
      console.log("przebiegi tras (mapa): plików linii", files.size);
      return files.size;
    }
  };
}
