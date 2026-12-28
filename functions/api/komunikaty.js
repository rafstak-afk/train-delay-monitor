// TODO 336: komunikaty przewoźników o utrudnieniach. GET /api/komunikaty?src=km|pr|ic|le
// Osobno dla każdego przewoźnika (limit CPU darmowego planu; awaria jednego nie psuje reszty). Odpowiedź trzymana
// 10 min w pamięci brzegowej — strony przewoźników pytamy rzadko. Bez zapytań do PLK.
const UA = "Mozilla/5.0 (compatible; komunikaty/1.0)", TTL = 600, MAX = 40;
export const SOURCES = {
  km: "https://kolejemalopolskie.com.pl/pl/komunikaty",
  pr: "https://polregio.pl/pl/rozklad-jazdy-i-mapa-polaczen/odwolania-i-opoznienia-pociagow/",
  ic: "https://www.intercity.pl/pl/site/o-nas/dzial-prasowy/komunikaty/",
  le: "https://www.leoexpress.com/pl/aktualny-stan-polaczen"
};
const ENT = { nbsp: " ", amp: "&", quot: '"', lt: "<", gt: ">", ndash: "–", mdash: "—", bdquo: "„", rdquo: "”", ldquo: "“", oacute: "ó", Oacute: "Ó", apos: "'" };
export const text = s => String(s || "").replace(/<(script|style)[\s\S]*?<\/\1>/g, "").replace(/<br\s*\/?>|<\/(p|li|div)>/gi, " ").replace(/<[^>]+>/g, "")
  .replace(/&#x([0-9a-f]+);/gi, (m, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(+n)).replace(/&([a-z]+);/gi, (m, n) => ENT[n] ?? m).replace(/\s+/g, " ").trim();
const cut = (s, n = 700) => s.length > n ? s.slice(0, n).replace(/\s+\S*$/, "") + "…" : s;

// Koleje Małopolskie: ramka na linię; ten sam komunikat przy kilku liniach łączymy. Linie A… to autobusy MLD — pomijamy.
export function parseKm(html) {
  const out = new Map();
  for (const box of html.split('class="impediment_box"').slice(1)) {
    const line = text((/<strong>([\s\S]*?)<\/strong>/.exec(box) || [])[1]);
    if (/^A\d/i.test(line)) continue;
    for (const part of box.split('class="desc_bottom_row"').slice(1)) {
      const title = text((/class="title">\s*<strong>([\s\S]*?)<\/strong>/.exec(part) || [])[1]);
      if (!title) continue;
      const i = part.indexOf('class="problem_desc"');
      const body = i < 0 ? "" : text(part.slice(part.indexOf(">", i) + 1).split('class="desc_top"')[0].replace(/<[^>]*$/, ""));
      const n = out.get(title) || out.set(title, { title, text: cut(body), lines: [] }).get(title);
      if (line && !n.lines.includes(line)) n.lines.push(line);
    }
  }
  return [...out.values()];
}
// POLREGIO „Dzisiejsze utrudnienia”: godzina, województwo i treść po polsku (pierwszy blok „lang”; drugi to angielski)
export function parsePr(html) {
  const out = [];
  for (const box of html.split('class="notices-section_notice_left-side"').slice(1)) {
    const body = text((/<div class="lang">\s*<span>([\s\S]*?)<\/span>/.exec(box) || [])[1]);
    if (!body) continue;
    const pick = re => text((re.exec(box) || [])[1]);
    out.push({
      when: pick(/notices-section_notice_right-side_time">([\s\S]*?)<\/span>/), region: pick(/left-side_bottom-item">\s*<span>([\s\S]*?)<\/span>/),
      text: cut(body), trains: [...new Set([...body.matchAll(/poci[ąa]g(?:u|i|ów)?\s+(?:nr\.?\s*)?(\d{4,6})/gi)].map(m => m[1]))]
    });
  }
  return out;
}
// PKP Intercity: tytuł, data i odnośnik; tylko komunikaty o ruchu pociągów
export function parseIc(html) {
  const out = [];
  for (const m of html.matchAll(/<a href="(site\/o-nas\/dzial-prasowy\/[^"]*komunikaty\/[^"]+\.html)"[\s\S]*?<\/a>/g)) {
    const h = (/<h2[^>]*>([\s\S]*?)<\/h2>/.exec(m[0]) || [])[1];
    if (!h) continue;
    const title = text(h.split("<span")[0]);
    if (!/utrudnien|odwoł|honorowanie|zastępcz|przerwa|opóźnie|objazd|wstrzym|sprzedaży/i.test(title)) continue;
    const w = /(\d{4}-\d{2}-\d{2}),\s*(\d{1,2}:\d{2})/.exec(h);
    out.push({ title, when: w ? w[1] + " " + w[2] : "", url: new URL(m[1], "https://www.intercity.pl/pl/").href });
  }
  return out;
}
export function parseLe(data, now = Date.now()) {
  return ((data && data.data && data.data.cmsnotices) || []).filter(n => n.enabled !== false && !(Date.parse(n.valid_to) < now)).map(n => {
    const m = (n.message && (n.message.pl && n.message.pl.message ? n.message.pl : n.message.en)) || {};
    return { title: text(m.header || n.name), text: cut(text(m.message)) };
  }).filter(n => n.title || n.text);
}

const get = async (url, opt = {}) => {
  const r = await fetch(url, { ...opt, headers: { "User-Agent": UA, ...(opt.headers || {}) }, signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r;
};
const LOAD = {
  km: async () => parseKm(await (await get(SOURCES.km)).text()),
  ic: async () => parseIc(await (await get(SOURCES.ic)).text()),
  pr: async () => parsePr(await (await get("https://polregio.pl/umbraco/Surface/PolRegioTrainCancellationsAndDelays/SubmitList", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", "X-Requested-With": "XMLHttpRequest", Referer: SOURCES.pr },
    body: "Filter.CurrentPageId=41043&Filter.SelectedRegionId=0" })).text()),
  le: async () => parseLe(await (await get("https://graph.leoexpress.com/le", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query: '{ cmsnotices(locale:"pl"){ name enabled valid_to message { pl { header message } en { header message } } } }' }) })).json())
};
const json = (d, status = 200, age = 120) => new Response(JSON.stringify(d), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=" + age } });

export async function onRequestGet({ request, waitUntil }) {
  const src = new URL(request.url).searchParams.get("src") || "";
  if (!Object.hasOwn(LOAD, src)) return json({ ok: false, error: "src=km|pr|ic|le" }, 400);
  const key = new Request("https://cache.local/komunikaty/1/" + src), cache = caches.default;
  const hit = await cache.match(key);
  if (hit) return json(await hit.json());
  try {
    const items = (await LOAD[src]()).slice(0, MAX), body = { ok: true, src, at: new Date().toISOString(), url: SOURCES[src], items };
    waitUntil(cache.put(key, json(body, 200, TTL)));
    return json(body);
  } catch (e) { return json({ ok: false, src, url: SOURCES[src] }, 502, 30); }
}
