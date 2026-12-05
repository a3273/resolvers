═══════════════════════════════════════════════════════════════
   TVNOW-CF v10.57 — COMPLETO — PARTE 1 di 2
   Provider: Daddy · NTV · Vavoo
   ═══════════════════════════════════════════════════════════════ */

/* ───────── 1. CONTESTO MODULO & BUDGET SUBREQUEST ───────── */
const MODULE_CTX = {
  isNetlify: false,
  gRuntime: globalThis,
  gRuntimeSubrequestsLeft: 45,
  hardBudgetCap: 45,
  allowExternalInit: true,
  diagnostics: { budgetDaddy: 45, budgetNtv: 45, budgetVavoo: 45, budgetAll: 45, clientAgnostic: true },
};
MODULE_CTX.gRuntime.__TVNOW_MODULE_CTX = MODULE_CTX;

function subFree() { return MODULE_CTX.gRuntimeSubrequestsLeft; }
function subSpend(n = 1) {
  MODULE_CTX.gRuntimeSubrequestsLeft = Math.max(0, MODULE_CTX.gRuntimeSubrequestsLeft - n);
  return MODULE_CTX.gRuntimeSubrequestsLeft;
}
function bg(fn, tag = "bg") {
  try { Promise.resolve(fn()).catch(e => console.log(`[${tag}]`, e?.message || e)); }
  catch (e) { console.log(`[${tag}] sync`, e?.message || e); }
}
function withTimeout(promise, ms, tag = "op") {
  return Promise.race([
    promise,
    new Promise((_, rej) => setTimeout(() => rej(new Error(`${tag} timeout ${ms}ms`)), ms)),
  ]);
}

/* ───────── 2. COSTANTI ───────── */
const VER = "TVNOW-CF v10.57";
const CACHE = caches.default;
const TOKEN_TTL = 3600e3;
const KV_TTL = 4800;
const DEBUG = true;
const TOKEN_PREFIX = "ntv:tok";
const NTV_BASE = "https://vedere-tvnow-italia-api.onrender.com";
const DEFAULT_REF = "https://vedere-tvnow-italia-2011.pages.dev/";
const PREFERRED_REF = DEFAULT_REF;
const NTV_KEY = "94c3lqap1s";
const DIRECT_MASTER_HOSTS = ["live.dc4.pl", "vavoo-live-eu-1.pf.dna.ninja", "tvcontent2.l24.center", "tvcontent.l24.center", "content.l24.center"];
const REF_PRIORITY = ["https://vedere-tvnow-italia-2011.pages.dev/", "https://nontondotv.com/", "https://js.barcelonastream.top/", "https://maxplay1.live/"];
const REF_FOR_HOST = {
  "live.dc4.pl": "https://maxplay1.live/", "maxplay1.live": "https://maxplay1.live/",
  "vedere-tvnow-italia-2011.pages.dev": DEFAULT_REF, "nontondotv.com": "https://nontondotv.com/",
  "js.barcelonastream.top": "https://js.barcelonastream.top/", "daddylive.sx": "https://daddylive.sx/",
  "daddylive.ru": "https://daddylive.ru/", "daddylive.mp": "https://daddylive.mp/",
  "86910d92f78f51d62d0b6b897427326c.smarthls.top": "https://132122.smarthls.top/",
  "132122.smarthls.top": "https://132122.smarthls.top/", "radarportalen.com": "https://radarportalen.com/",
  "www.radarportalen.com": "https://radarportalen.com/", "170703.smarthls.top": "https://170703.smarthls.top/",
  "289148.smarthls.top": "https://289148.smarthls.top/", "132120.smarthls.top": "https://132120.smarthls.top/",
  "535bf7bb2e1a8db70a03384d2b386c3e.smarthls.top": "https://radarportalen.com/",
  "cdn.tvcontent.net": "https://tvcontent.net/", "tvcontent.net": "https://tvcontent.net/",
  "cdn.tvcontent2.l24.center": "https://tvcontent2.l24.center/",
  "vavoo-live-eu-1.pf.dna.ninja": "https://vavoo.to/", "vavoo.to": "https://vavoo.to/",
};
const JSBAR_START = "https://js.barcelonastream.top";
const KUYUN_MAP = {
  "7843a239b7662353833d37488bfbccc1.smarthls.top": "4895326e319bd6556412392e5a130c57.smarthls.top",
  "132120.smarthls.top": "170703.smarthls.top",
};
const PROXY_WINDOW = 45;
const SEG_CACHE_CAP = 200;
const SEG_CACHE_TTL = 30000;
const SEG_CACHE_HARD_CAP = 250;
const SEG_CACHE_BYTES_CAP = 30 * 1024 * 1024;
const SEG_CACHE_MIN_BYTES = 512;
const SEG_CACHE_MAX_BYTES = 12 * 1024 * 1024;
const SEG_CACHE_TRIM_STEP = 40;
const SEG_STORE_HEVC = false;
const SEG_VALIDATE_STRIP_EMPTY = true;
const SEG_REF_MAP = {
  "cdn.tvcontent.net": ["https://tvcontent.net/"],
  "cdn.tvcontent2.l24.center": ["https://tvcontent2.l24.center/"],
  "535bf7bb2e1a8db70a03384d2b386c3e.smarthls.top": ["https://radarportalen.com/"],
  "132122.smarthls.top": ["https://radarportalen.com/"],
  "170703.smarthls.top": ["https://radarportalen.com/"],
  "289148.smarthls.top": ["https://radarportalen.com/"],
  "86910d92f78f51d62d0b6b897427326c.smarthls.top": ["https://132122.smarthls.top/"],
};
const PL_CACHE_CAP = 18;
const PL_TTL = 6000;
const CACHE_SIZE = 1200;
const MAX_TRACKING_KEYS = 500;
const MAX_HB_KEYS = 800;
const MAX_PRELOAD_MAP = 25;
const MAX_PLAYERS = 5;
const MAX_DADDY_RESPONSES = 3;
const DADDY_CHAIN_URLS = 8;
const DADDY_CHAIN_FETCHES = 12;
const DADDY_HTML_MAX = 350 * 1024;
const DADDY_PLAYER_FETCH = 64 * 1024;
const PLAYERS_TIMEOUT = 3200;
const RESOLVE_TIMEOUT = 7200;
const SUBREQ_TIMEOUT = 2200;
const DIR_RESOLVE_TIMEOUT = 1600;
const EDGE_RELAY_URL = "https://86910d92f78f51d62d0b6b897427326c.smarthls.top/hls/";
const DADDY_EDGE_IDS = ["869", "870", "871", "872"];
const FALLBACK_STANDBY_CHANNEL = "sky-sport-24";
const FALLBACK_STANDBY_URL = "";
const FALLBACK_STANDBY_PROVIDER = "NTV";
const FALLBACK_STANDBY_HEADERS = {};
const VAVOO_MAP_URL = "https://vavoo.to/apps/freetv/playlist.json";
const VAVOO_MAP_TTL_MS = 300000;
const VAVOO_MAP_MAX = 1600;
const VAVOO_RESOLVE_TTL = 300000;
const VAVOO_RESOLVE_CAP = 200;
const DADDY_CACHE_EXPIRES_MS = 2200;
const DADDY_HOT_TTL_MS = 5000;
const MIN_PLAYERS = 3;
const NTV_PLAYLIST_TIMEOUT = 2200;
const NTV_REFRESH_BACKOFF = 30000;
const HEARTBEAT_INTERVAL = 12000;
const HB_MAX_TRACK = 300;
const PREFETCH_TTL = 12000;
const PLAYLIST_TTL = 6000;
const PROVIDER_TIMEOUT = 4000;
const ROOM_MAX = { daddy: 2, ntv: 2, vavoo: 2 };
const WATCH_TTL = 300000;
const PLAYERS_TTL_MS = 10000;
const PLAYERS_MAX = 60;
const REF_TTL = 300000;

/* ───────── 3. WHITELIST & HEADERS ───────── */
const HOST_WHITELIST = new Set([
  "cdn.tvcontent.net", "cdn.tvcontent2.l24.center", "535bf7bb2e1a8db70a03384d2b386c3e.smarthls.top",
  "132122.smarthls.top", "170703.smarthls.top", "289148.smarthls.top", "132120.smarthls.top",
  "4895326e319bd6556412392e5a130c57.smarthls.top", "7843a239b7662353833d37488bfbccc1.smarthls.top",
  "live.dc4.pl", "vavoo-live-eu-1.pf.dna.ninja", "daddylive.sx", "daddylive.ru", "daddylive.mp",
  "86910d92f78f51d62d0b6b897427326c.smarthls.top", "vedere-tvnow-italia-2011.pages.dev",
  "nontondotv.com", "radarportalen.com", "www.radarportalen.com", "tvcontent.net", "tvcontent2.l24.center",
  "vedere-tvnow-italia-api.onrender.com", "js.barcelonastream.top", "vavoo.to", "maxplay1.live",
  "tvcontent.l24.center", "content.l24.center",
]);
const UA_LIST = [
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Safari/605.1.15",
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Mobile/15E148 Safari/604.1",
];

function getBrowserHeaders(ref = PREFERRED_REF, key = NTV_KEY) {
  let origin = "";
  try { origin = new URL(ref).origin; } catch {}
  return {
    "Accept": "*/*",
    "Accept-Language": "it-IT,it;q=0.9,en-US;q=0.8",
    "User-Agent": UA_LIST[Math.floor(Math.random() * UA_LIST.length)],
    "Origin": origin,
    "Referer": ref,
    "X-Key": key,
  };
}
function getNavHeaders(ref = PREFERRED_REF, key = NTV_KEY) {
  let origin = "";
  try { origin = new URL(ref).origin; } catch {}
  return {
    "User-Agent": UA_LIST[Math.floor(Math.random() * UA_LIST.length)],
    "Referer": ref,
    "Origin": origin,
    "X-Key": key,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  };
}
function pickSegRef(host) {
  const m = SEG_REF_MAP[host];
  if (m?.length) return m[0];
  return REF_FOR_HOST[host] || PREFERRED_REF;
}

/* ───────── 4. CANALI ───────── */
const CHANNELS = [
  { slug: "sky-sport-24", name: "Sky Sport 24", ntv: ["999908", "371106"], vavoo: ["skysport24.it"], daddy: ["144", "145"], vid6: "hLSport24", vid7: "SkySport24" },
  { slug: "sky-sport-uno", name: "Sky Sport Uno", ntv: ["188801", "38801"], vavoo: ["skysportuno.it"], daddy: ["110", "111"], vid6: "hLSportUno", vid7: "SkySportUno" },
  { slug: "sky-sport-calcio", name: "Sky Sport Calcio", ntv: ["999913", "355006"], vavoo: ["skysportcalcio.it"], daddy: ["114", "115"], vid6: "hLSportCalcio", vid7: "SkySportCalcio" },
  { slug: "sky-sport-tennis", name: "Sky Sport Tennis", ntv: ["422002", "353002"], vavoo: ["skysporttennis.it"], daddy: ["208", "209"], vid6: "hLSportTennis", vid7: "SkySportTennis" },
  { slug: "sky-sport-f1", name: "Sky Sport F1", ntv: ["356003", "366003"], vavoo: ["skysportf1.it"], daddy: ["143", "210"], vid6: "hLSportF1", vid7: "SkySportF1" },
  { slug: "sky-sport-motogp", name: "Sky Sport MotoGP", ntv: ["353003", "353006"], vavoo: ["skysportmotogp.it"], daddy: ["211", "212"], vid6: "hLSportMotoGP", vid7: "SkySportMotoGP" },
  { slug: "sky-sport-arena", name: "Sky Sport Arena", ntv: ["355011", "365011"], vavoo: ["skysportarena.it"], daddy: ["112", "113"], vid6: "hLSportArena", vid7: "SkySportArena" },
  { slug: "sky-sport-nba", name: "Sky Sport NBA", ntv: ["353005", "422006"], vavoo: ["skysportnba.it"], daddy: ["213", "214"], vid6: "hLSportNBA", vid7: "SkySportNBA" },
  { slug: "sky-sport-uk", name: "Sky Sports Main Event", ntv: ["113103", "123103"], vavoo: ["skysportsmainevent.uk"], daddy: ["215", "216"], vid6: "hLSportUK", vid7: "SkySportUK" },
  { slug: "sky-cinema-uno", name: "Sky Cinema Uno", ntv: ["366001", "376001"], vavoo: ["skycinemauno.it"], daddy: ["131", "132"], vid6: "hLCinemaUno", vid7: "SkyCinemaUno" },
  { slug: "sky-cinema-due", name: "Sky Cinema Due", ntv: ["366002", "376002"], vavoo: ["skycinemadue.it"], daddy: ["133", "134"], vid6: "hLCinemaDue", vid7: "SkyCinemaDue" },
  { slug: "sky-cinema-comedy", name: "Sky Cinema Comedy", ntv: ["366004", "376004"], vavoo: ["skycinemacomedy.it"], daddy: ["141", "142"], vid6: "hLCinemaComedy", vid7: "SkyCinemaComedy" },
  { slug: "sky-cinema-drama", name: "Sky Cinema Drama", ntv: ["366007", "376007"], vavoo: ["skycinemadrama.it"], daddy: ["228", "229"], vid6: "hLCinemaDrama", vid7: "SkyCinemaDrama" },
  { slug: "sky-cinema-family", name: "Sky Cinema Family", ntv: ["366005", "376005"], vavoo: ["skycinemafamily.it"], daddy: ["137", "138"], vid6: "hLCinemaFamily", vid7: "SkyCinemaFamily" },
  { slug: "sky-cinema-romance", name: "Sky Cinema Romance", ntv: ["366006", "376006"], vavoo: ["skycinemaromance.it"], daddy: ["226", "227"], vid6: "hLCinemaRomance", vid7: "SkyCinemaRomance" },
  { slug: "sky-cinema-suspense", name: "Sky Cinema Suspense", ntv: ["366003", "376003"], vavoo: ["skycinemasuspense.it"], daddy: ["135", "136"], vid6: "hLCinemaSuspense", vid7: "SkyCinemaSuspense" },
  { slug: "sky-cinema-action", name: "Sky Cinema Action", ntv: ["443", "444"], vavoo: ["skycinemaaction.it"], daddy: ["139", "140"], vid6: "hLCinemaAction", vid7: "SkyCinemaAction" },
  { slug: "sky-uno", name: "Sky Uno", ntv: ["365002", "375002"], vavoo: ["skyuno.it"], daddy: ["126", "127"], vid6: "hLOne", vid7: "SkyUno" },
  { slug: "sky-serie", name: "Sky Serie", ntv: ["422003", "377003"], vavoo: ["skyserie.it"], daddy: ["128", "129"], vid6: "hLSerie", vid7: "SkySerie" },
  { slug: "sky-documentaries", name: "Sky Documentaries", ntv: ["422001", "353001"], vavoo: ["skydocumentaries.it"], daddy: ["122", "123"], vid6: "hLDocumentaries", vid7: "SkyDocumentaries" },
  { slug: "sky-nature", name: "Sky Nature", ntv: ["422004", "353004"], vavoo: ["skynature.it"], daddy: ["124", "125"], vid6: "hLNature", vid7: "SkyNature" },
  { slug: "sky-atlantic", name: "Sky Atlantic", ntv: ["372003", "382003"], vavoo: ["skyatlantic.it"], daddy: ["120", "121"], vid6: "hLAtlantic", vid7: "SkyAtlantic" },
  { slug: "sky-investigation", name: "Sky Investigation", ntv: ["422005", "353005"], vavoo: ["skyinvestigation.it"], daddy: ["118", "119"], vid6: "hLInvestigation", vid7: "SkyInvestigation" },
  { slug: "dazn-1", name: "DAZN 1", ntv: ["393201", "403201"], vavoo: ["dazn1.it"], daddy: ["116", "117"], vid6: "hLDAZN1", vid7: "DAZN1" },
  { slug: "dazn-2", name: "DAZN 2", ntv: ["393202", "403202"], vavoo: ["dazn2.it"], daddy: ["108", "109"], vid6: "hLDAZN2", vid7: "DAZN2" },
  { slug: "eurosport-1", name: "Eurosport 1", ntv: ["372001", "382001"], vavoo: ["eurosport1.it"], daddy: ["217", "218"], vid6: "hLEurosport1", vid7: "Eurosport1" },
  { slug: "eurosport-2", name: "Eurosport 2", ntv: ["372002", "382002"], vavoo: ["eurosport2.it"], daddy: ["219", "220"], vid6: "hLEurosport2", vid7: "Eurosport2" },
  { slug: "rai-1", name: "Rai 1", ntv: ["300118", "310118"], vavoo: ["rai1.it"], daddy: ["221", "222"], vid6: "hLRai1", vid7: "Rai1" },
];
const ALIASES = {
  "sss": "sky-sport-24", "ss24": "sky-sport-24", "ssuno": "sky-sport-uno", "sscalcio": "sky-sport-calcio",
  "ssten": "sky-sport-tennis", "ssf1": "sky-sport-f1", "ssmoto": "sky-sport-motogp", "ssarena": "sky-sport-arena",
  "ssnba": "sky-sport-nba", "ssuk": "sky-sport-uk", "sc1": "sky-cinema-uno", "sc2": "sky-cinema-due",
  "scc": "sky-cinema-comedy", "scd": "sky-cinema-drama", "scf": "sky-cinema-family", "scr": "sky-cinema-romance",
  "scs": "sky-cinema-suspense", "sca": "sky-cinema-action", "sun": "sky-uno", "sser": "sky-serie",
  "sdoc": "sky-documentaries", "snat": "sky-nature", "sat": "sky-atlantic", "sin": "sky-investigation",
  "dz1": "dazn-1", "dz2": "dazn-2", "eu1": "eurosport-1", "eu2": "eurosport-2", "r1": "rai-1",
};

/* ───────── 5. UTILITY ───────── */
function norm(s = "") { return String(s).toLowerCase().replace(/[^a-z0-9]/g, ""); }
const BY_KEY = new Map();
for (const c of CHANNELS) { BY_KEY.set(norm(c.slug), c); BY_KEY.set(norm(c.name), c); }
for (const [a, s] of Object.entries(ALIASES)) { const c = BY_KEY.get(norm(s)); if (c) BY_KEY.set(norm(a), c); }
function findCh(x = "") {
  const k = norm(x);
  if (!k) return null;
  if (BY_KEY.has(k)) return BY_KEY.get(k);
  for (const [key, ch] of BY_KEY) { if (key.includes(k) || k.includes(key)) return ch; }
  return null;
}
function stripBust(u) { return String(u || "").replace(/([?&])_=\d+(&)?/g, (m, a, b) => (b ? a : "")).replace(/\?$/, ""); }
function plBust(u) { const s = String(u || ""); return s + (s.includes("?") ? "&" : "?") + "_=" + Date.now(); }
function hashRange(s, a = 0, b = s.length) { let h = 5381; for (let i = a; i < b; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h; }
function strHash(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h; }
function hostAllowed(u) {
  try { return HOST_WHITELIST.has(new URL(u).hostname.toLowerCase()); } catch { return false; }
}

/* ───────── 6. STATO ADATTIVO ───────── */
const chAdapt = new Map();
function getAdapt(slug) {
  let a = chAdapt.get(slug);
  if (!a) { a = { slug, profile: 3, targetDur: 3, downTrend: 0, upTrend: 0, lastDur: 3, segCount: 0, avgDur: 3, totalDur: 0, avgLatency: 0 }; chAdapt.set(slug, a); }
  return a;
}
function noteSegDur(slug, dur) {
  if (!slug || !(dur > 0)) return;
  const a = getAdapt(slug);
  a.segCount++; a.totalDur += dur; a.avgDur = a.totalDur / a.segCount; a.lastDur = dur;
  if (dur < a.targetDur) { a.downTrend++; a.upTrend = 0; } else if (dur > a.targetDur) { a.upTrend++; a.downTrend = 0; }
  if (a.downTrend >= 2 && a.profile > 1) { a.profile--; a.targetDur = [3, 5, 7][a.profile - 1] || 3; a.downTrend = 0; }
  if (a.upTrend >= 3 && a.profile < 3) { a.profile++; a.targetDur = [3, 5, 7][a.profile - 1] || 3; a.upTrend = 0; }
}
function noteSegLatency(slug, ms) {
  if (!slug || !(ms >= 0)) return;
  const a = getAdapt(slug);
  a.avgLatency = a.avgLatency ? Math.round(a.avgLatency * 0.7 + ms * 0.3) : Math.round(ms);
}
function adaptReport() {
  return Array.from(chAdapt.values()).map(a => ({
    slug: a.slug, profile: a.profile, targetDur: a.targetDur, segCount: a.segCount,
    avgDur: +a.avgDur.toFixed(2), lastDur: a.lastDur, avgLatency: a.avgLatency,
  }));
}

/* ───────── 7. STATO GLOBALE ───────── */
const vavooMapCache = new Map();
const trackMap = new Map();
const segCache = new Map();
const segInflight = new Map();
const preloadMap = new Map();
const playlistCache = new Map();
const hevcMap = new Map();
const probeMap = new Map();
const cbCounters = new Map();
const cbPerma = new Map();
const roomCounters = new Map();
const rooms = new Map();
const vavooHealth = new Map();
const watchCache = new Map();
const playersCache = new Map();
let segCacheBytes = 0;

/* ───────── 8. CIRCUIT BREAKER ───────── */
function cbKey(prov, host) { return `${prov}:${host}`; }
function cbRecordFail(prov, host) {
  const k = cbKey(prov, host);
  const e = cbCounters.get(k) || { fails: 0, ts: 0 };
  e.fails++; e.ts = Date.now(); cbCounters.set(k, e);
  if (e.fails >= 3) cbPerma.set(k, Date.now());
  if (prov === "vavoo") vavooHealthNote(false);
}
function cbForceCooldown(prov, host) {
  const k = cbKey(prov, host);
  const e = cbCounters.get(k) || { fails: 0, ts: 0 };
  e.fails = Math.max(e.fails, 1); e.ts = Date.now(); cbCounters.set(k, e);
}
function cbInHardBlock(prov, host) {
  const p = cbPerma.get(cbKey(prov, host));
  return !!p && (Date.now() - p) < 300000;
}
function cbInPermBlock(prov, host) {
  const p = cbPerma.get(cbKey(prov, host));
  return !!p && (Date.now() - p) >= 300000 && (Date.now() - p) < 900000;
}
function cbInCooldown(prov, host) {
  const e = cbCounters.get(cbKey(prov, host));
  return !!e && (Date.now() - e.ts) < 25000;
}
function noteProviderOk(prov, slug) {
  cbCounters.delete(cbKey(prov, slug));
  cbPerma.delete(cbKey(prov, slug));
  if (prov === "vavoo") vavooHealthNote(true);
}

/* ───────── 9. PROVIDER ROOM ───────── */
function roomEnter(prov) {
  const r = rooms.get(prov) || { active: 0 };
  if (r.active >= (ROOM_MAX[prov] || 2)) return false;
  r.active++; rooms.set(prov, r); roomCounters.set(prov, r.active);
  return true;
}
function roomLeave(prov) {
  const r = rooms.get(prov);
  if (r) { r.active = Math.max(0, r.active - 1); roomCounters.set(prov, r.active); }
}

/* ───────── 10. VAVOO HEALTH ───────── */
function vavooHealthNote(ok) {
  const h = vavooHealth.get("vavoo") || { ok: 0, fail: 0, ts: 0 };
  if (ok) { h.ok++; h.fail = Math.max(0, h.fail - 1); } else h.fail++;
  h.ts = Date.now(); vavooHealth.set("vavoo", h);
}
function vavooHealthy() {
  const h = vavooHealth.get("vavoo");
  if (!h) return true;
  if (h.fail >= 3 && h.ok === 0) return false;
  return true;
}

/* ───────── 11. TRACKING SEQ & WINDOW ───────── */
function trackSeq(slug, prov, seq) {
  const k = `${slug}:${prov}`;
  const e = trackMap.get(k) || { last: -1, misses: 0, ts: Date.now() };
  if (e.last >= 0 && seq <= e.last) e.misses++;
  e.last = seq; e.ts = Date.now();
  if (trackMap.size > MAX_TRACKING_KEYS) trackMap.delete(trackMap.keys().next().value);
  trackMap.set(k, e);
}
function pickWindow(segs, count = PROXY_WINDOW) {
  const n = Math.min(segs.length, Math.max(1, count));
  return { segs: segs.slice(-n), count: n };
}

/* ───────── 12. KV CON FALLBACK MEMORIA ───────── */
const kvMem = new Map();
async function kvGetJson(env, k) {
  try { if (env?.KV) return await env.KV.get(k, "json"); } catch {}
  const m = kvMem.get(k);
  return (m && Date.now() < m.exp) ? m.v : null;
}
async function kvPutJson(env, k, v, ttlSec = KV_TTL) {
  try { if (env?.KV) { await env.KV.put(k, JSON.stringify(v), { expirationTtl: ttlSec }); return; } } catch {}
  kvMem.set(k, { v, exp: Date.now() + ttlSec * 1000 });
}

/* ───────── 13. PLAYLIST FETCH SMART ───────── */
async function fetchUpstreamPl(url, headers, timeout = 2500) {
  try {
    const r = await withTimeout(fetch(url, { headers: { ...headers }, redirect: "follow" }), timeout, "pl");
    const txt = await r.text();
    return { ok: r.ok, status: r.status, txt };
  } catch (e) { return { ok: false, status: 0, txt: "", err: String(e?.message || e) }; }
}
async function fetchPlaylistSmart(url, slug, extraHeaders = null) {
  let host = "";
  try { host = new URL(url).hostname; } catch { return null; }
  const ref = pickSegRef(host);
  const h = extraHeaders || getBrowserHeaders(ref);
  for (let attempt = 0; attempt < 2; attempt++) {
    const u2 = attempt === 0 ? url : plBust(url);
    const r = await fetchUpstreamPl(u2, h, 2500);
    if (r.ok && r.txt.includes("#EXTM3U")) return r.txt;
    if (r.status === 401 || r.status === 403) {
      const h2 = getBrowserHeaders(REF_PRIORITY[(attempt + 1) % REF_PRIORITY.length]);
      const r2 = await fetchUpstreamPl(plBust(url), h2, 2500);
      if (r2.ok && r2.txt.includes("#EXTM3U")) return r2.txt;
    }
  }
  return null;
}

/* ───────── 14. HEVC / H265 DETECTION ───────── */
function tsParseVideoCodec(buf) {
  try {
    const b = new Uint8Array(buf);
    if (b.length < 188 || b[0] !== 0x47) return null;
    let pmtPid = -1;
    for (let off = 0; off + 188 <= b.length; off += 188) {
      if (b[off] !== 0x47) continue;
      const pid = ((b[off + 1] & 0x1f) << 8) | b[off + 2];
      const pusi = (b[off + 1] & 0x40) !== 0;
      const afc = (b[off + 3] >> 4) & 3;
      let pos = off + 4;
      if (afc === 2 || afc === 3) { if (pos >= off + 188) continue; pos += 1 + b[pos]; }
      if (pos + 3 >= off + 188) continue;
      if (pid === 0 && pusi) {
        const secLen = ((b[pos + 1] & 0x0f) << 8) | b[pos + 2];
        const end = Math.min(pos + 3 + secLen - 4, off + 188);
        for (let p = pos + 8; p + 4 <= end; p += 4) {
          const prog = (b[p] << 8) | b[p + 1];
          const ppid = ((b[p + 2] & 0x1f) << 8) | b[p + 3];
          if (prog !== 0) { pmtPid = ppid; break; }
        }
      } else if (pmtPid >= 0 && pid === pmtPid && pusi) {
        const secLen = ((b[pos + 1] & 0x0f) << 8) | b[pos + 2];
        const progInfoLen = ((b[pos + 10] & 0x0f) << 8) | b[pos + 11];
        let p = pos + 12 + progInfoLen;
        const end = Math.min(pos + 3 + secLen - 4, off + 188);
        while (p + 5 <= end) {
          const st = b[p];
          const eLen = ((b[p + 3] & 0x0f) << 8) | b[p + 4];
          if (st === 0x1b) return "h264";
          if (st === 0x24 || st === 0x27) return "hevc";
          p += 5 + eLen;
        }
      }
    }
  } catch {}
  return null;
}
function masterCodecVerdict(txt) {
  const s = String(txt || "");
  if (/CODECS="[^"]*(hvc1|hev1|h265)/i.test(s)) return "hevc";
  if (/CODECS="[^"]*avc1/i.test(s)) return "h264";
  return null;
}
async function probeH265(segUrl, headers) {
  const ck = `probe:${segUrl}`;
  const c = probeMap.get(ck);
  if (c && Date.now() - c.ts < 300000) return c.v;
  let v = null;
  try {
    const r = await withTimeout(fetch(segUrl, { headers: { ...headers, Range: "bytes=0-200000" } }), 2500, "probe");
    if (r.ok) v = tsParseVideoCodec(await r.arrayBuffer());
  } catch {}
  probeMap.set(ck, { v, ts: Date.now() });
  return v;
}

/* ───────── 15. SEGMENT CACHE + SINGLE-FLIGHT ───────── */
function segCacheKey(url) { return stripBust(url); }
function validateSegment(buf, url = "") {
  if (!buf || buf.byteLength === 0) return { ok: false, why: "empty" };
  if (buf.byteLength < SEG_CACHE_MIN_BYTES) return { ok: false, why: "too-small" };
  if (/\.ts(\?|$)/i.test(url)) {
    const b = new Uint8Array(buf);
    if (b[0] !== 0x47) return { ok: false, why: "no-ts-sync" };
  }
  return { ok: true };
}
function segCacheSet(key, entry) {
  if (entry.bytes > SEG_CACHE_MAX_BYTES) return;
  const old = segCache.get(key);
  if (old) segCacheBytes -= old.bytes || 0;
  segCache.delete(key);
  segCache.set(key, entry);
  segCacheBytes += entry.bytes || 0;
  while (segCache.size > SEG_CACHE_CAP || segCacheBytes > SEG_CACHE_BYTES_CAP) {
    const oldest = segCache.keys().next().value;
    if (oldest === undefined) break;
    const e = segCache.get(oldest);
    segCacheBytes -= e?.bytes || 0;
    segCache.delete(oldest);
  }
}
function withSegSingleFlight(key, fn) {
  const cur = segInflight.get(key);
  if (cur) return cur;
  const p = (async () => { try { return await fn(); } finally { segInflight.delete(key); } })();
  segInflight.set(key, p);
  return p;
}
async function fetchSegmentWithCache(url, headers, slug = "") {
  const key = segCacheKey(url);
  const now = Date.now();
  const hit = segCache.get(key);
  if (hit && now - hit.ts < SEG_CACHE_TTL) {
    segCache.delete(key); segCache.set(key, hit);
    return { buf: hit.buf, ct: hit.ct, cached: true, hevc: !!hit.hevc };
  }
  return withSegSingleFlight(key, async () => {
    const t0 = Date.now();
    const r = await withTimeout(fetch(url, { headers }), 3500, "seg");
    if (!r.ok) throw new Error(`seg upstream ${r.status}`);
    const ct = r.headers.get("Content-Type") || "video/mp2t";
    const buf = await r.arrayBuffer();
    const v = validateSegment(buf, url);
    if (!v.ok) throw new Error(`seg invalid: ${v.why}`);
    noteSegLatency(slug, Date.now() - t0);
    const codec = tsParseVideoCodec(buf);
    const isHevc = codec === "hevc";
    if (isHevc) hevcMap.set(key, Date.now());
    if (isHevc && !SEG_STORE_HEVC) return { buf, ct, cached: false, hevc: true };
    segCacheSet(key, { buf, ct, ts: Date.now(), bytes: buf.byteLength, hevc: isHevc });
    return { buf, ct, cached: false, hevc: isHevc };
  });
}

/* ───────── 16. NTV ───────── */
let _ntvInflight = null;
async function ntvToken(env, ref = PREFERRED_REF, force = false) {
  const k = `${TOKEN_PREFIX}:${ref}:${NTV_KEY}`;
  if (!force) {
    const cached = await kvGetJson(env, k);
    if (cached && Date.now() < cached.exp) return cached;
  }
  if (_ntvInflight) return _ntvInflight;
  _ntvInflight = (async () => {
    try {
      const h = getNavHeaders(ref);
      const r = await withTimeout(fetch(`${NTV_BASE}/auth`, {
        method: "POST",
        headers: { ...h, "Content-Type": "application/json" },
        body: JSON.stringify({ key: NTV_KEY }),
      }), 4000, "ntv-auth");
      if (!r.ok) throw new Error(`ntv-auth ${r.status}`);
      const j = await r.json();
      const m3u8 = j.m3u8 || j.url || j.playlist;
      if (!m3u8) throw new Error("ntv-auth: nessun url in risposta");
      const tok = { m3u8, exp: Date.now() + TOKEN_TTL, ref };
      await kvPutJson(env, k, tok, KV_TTL);
      return tok;
    } finally { _ntvInflight = null; }
  })();
  return _ntvInflight;
}
async function ntvTokenRefresh(env, ref = PREFERRED_REF) {
  let lastErr = null;
  for (let i = 0; i < 3; i++) {
    try { return await ntvToken(env, ref, true); }
    catch (e) {
      lastErr = e;
      if (!/503|timeout/.test(e?.message || "")) break;
      await new Promise(r => setTimeout(r, (NTV_REFRESH_BACKOFF / 10) * (i + 1)));
    }
  }
  throw lastErr;
}
async function ntvPlaylist(env, ref = PREFERRED_REF) {
  const tok = await ntvToken(env, ref);
  const h = getNavHeaders(ref);
  let r = await withTimeout(fetch(tok.m3u8, { headers: h }), NTV_PLAYLIST_TIMEOUT, "ntv-pl");
  if (r.status === 401 || r.status === 403) {
    const t2 = await ntvTokenRefresh(env, ref);
    r = await withTimeout(fetch(t2.m3u8, { headers: h }), NTV_PLAYLIST_TIMEOUT, "ntv-pl2");
  }
  if (!r.ok) throw new Error(`ntv-pl ${r.status}`);
  return await r.text();
}
async function resolveNtv(slug, env) {
  const ch = findCh(slug);
  if (!ch?.ntv?.length) return null;
  const pl = await ntvPlaylist(env, PREFERRED_REF);
  const lines = pl.split("\n");
  const ids = ch.ntv.map(String);
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const next = (lines[i + 1] || "").trim();
    if (ids.some(id => l.includes(id) || next.includes(id)) && /^https?:\/\//.test(next)) {
      return { m3u8: next, headers: getNavHeaders(PREFERRED_REF), ok: true, prov: "ntv", method: "api" };
    }
  }
  return null;
}

/* ───────── 17. FETCH CON TIMEOUT ───────── */
async function fetchT(url, opts = {}, timeout = 3000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeout);
  try { return await fetch(url, { ...opts, signal: ctl.signal }); }
  finally { clearTimeout(t); }
}

/* ═══ FINE PARTE 1 di 2 — ora copia il BLOCCO 2 e incollalo sotto ═══ */
```

**BLOCCO 2 di 2** — incollalo subito sotto il Blocco 1, nello stesso file.

```javascript

/* ═══════════════ 18. DADDY / DLHD ═══════════════ */
const DADDY_BUDGET = { used: 0, max: 10 };
async function fetchD(url, opts = {}) {
  if (DADDY_BUDGET.used >= DADDY_BUDGET.max) throw new Error("daddy-budget-exhausted");
  DADDY_BUDGET.used++;
  return withTimeout(fetch(url, opts), 2500, "fetchD");
}
function dlhdCleanHtml(html) {
  return String(html || "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .trim();
}
function dlhdAbsUrl(base, ref) { try { return new URL(ref, base).href; } catch { return null; } }
function dlhdIframes(html, base) {
  const out = [];
  const re = /<iframe[^>]+src=["']([^"']+)["']/gi;
  let m;
  while ((m = re.exec(html))) {
    const u = dlhdAbsUrl(base, m[1]);
    if (u && !out.includes(u)) out.push(u);
    if (out.length >= MAX_PLAYERS) break;
  }
  return out;
}
function econfigDecode(s) {
  try { return atob(String(s).replace(/-/g, "+").replace(/_/g, "/")); } catch { return null; }
}
function xorDecodeScript(js, key) {
  try {
    const re = /['"]([A-Za-z0-9+/=_-]{20,})['"]/g;
    let m;
    while ((m = re.exec(js))) {
      try {
        const raw = atob(m[1].replace(/-/g, "+").replace(/_/g, "/"));
        let out = "";
        for (let i = 0; i < raw.length; i++) out += String.fromCharCode(raw.charCodeAt(i) ^ key.charCodeAt(i % key.length));
        if (/^https?:\/\//.test(out)) return out;
      } catch {}
    }
  } catch {}
  return null;
}
function dlhdVerify(html) {
  const m = String(html || "").match(/verify[_-]?token['"]?\s*[:=]\s*['"]([a-zA-Z0-9_-]{8,})['"]/);
  return m ? m[1] : null;
}
function dlhdTokenMint(html) {
  const m = String(html || "").match(/token['"]?\s*[:=]\s*['"]([a-zA-Z0-9_-]{16,})['"]/);
  return m ? m[1] : null;
}
async function dlhdChain(startUrl, ref, key = NTV_KEY, depth = 0, seen = new Set()) {
  if (depth > 5 || seen.has(startUrl) || seen.size >= DADDY_CHAIN_URLS) return null;
  seen.add(startUrl);
  try {
    const r = await fetchD(startUrl, { headers: getBrowserHeaders(ref, key), redirect: "follow" });
    if (!r.ok) return null;
    const html = (await r.text()).slice(0, DADDY_HTML_MAX);
    const hls = html.match(/https?:\/\/[^\s"'<>]+\.m3u8[^\s"'<>]*/);
    if (hls) return hls[0];
    const tok = dlhdTokenMint(html);
    if (tok) {
      const m2 = html.match(/https?:\/\/[^\s"'<>]+token=[^\s"'<>]*/);
      if (m2) return m2[0];
    }
    for (const ifr of dlhdIframes(html, startUrl)) {
      const got = await dlhdChain(ifr, ref, key, depth + 1, seen);
      if (got) return got;
    }
  } catch {}
  return null;
}
function extractMasterFromPlayer(html, base) {
  const m = String(html || "").match(/https?:\/\/[^\s"'<>]+\.m3u8[^\s"'<>]*/);
  return m ? dlhdAbsUrl(base, m[0]) : null;
}
async function daddyResolveWatch(slug, env) {
  const k = `daddy:watch:${slug}`;
  const c = watchCache.get(k);
  if (c && Date.now() - c.ts < WATCH_TTL) return c.v;
  const ch = findCh(slug);
  if (!ch?.daddy?.length) return null;
  const id = ch.daddy[0];
  const url = `https://daddylive.sx/watch/${id}.php`;
  let v = null;
  try {
    const r = await fetchD(url, { headers: getBrowserHeaders(PREFERRED_REF), redirect: "follow" });
    if (r.ok) {
      const html = (await r.text()).slice(0, DADDY_HTML_MAX);
      const master = extractMasterFromPlayer(html, url);
      if (master) v = { m3u8: master, ref: url, method: "watch" };
    }
  } catch {}
  watchCache.set(k, { v, ts: Date.now() });
  return v;
}
async function daddyPlayersResolve(slug) {
  const k = `daddy:players:${slug}`;
  const c = playersCache.get(k);
  if (c && Date.now() - c.ts < PLAYERS_TTL_MS) return c.v;
  const ch = findCh(slug);
  if (!ch?.daddy?.length) return [];
  const out = [];
  for (const id of ch.daddy.slice(0, MAX_PLAYERS)) {
    try {
      const pageUrl = `https://daddylive.sx/stream/${id}.php`;
      const r = await fetchD(pageUrl, { headers: getBrowserHeaders(PREFERRED_REF), redirect: "follow" });
      if (!r.ok) continue;
      const html = (await r.text()).slice(0, DADDY_PLAYER_FETCH);
      const master = extractMasterFromPlayer(html, pageUrl);
      if (master) out.push({ m3u8: master, ref: pageUrl, id });
    } catch {}
    if (out.length >= MIN_PLAYERS) break;
  }
  playersCache.set(k, { v: out, ts: Date.now() });
  return out;
}
function daddyResolveEdge(id) {
  return { m3u8: `${EDGE_RELAY_URL}${id}/master.m3u8`, ref: "https://daddylive.sx/", method: "edge" };
}
async function daddyResolveDirect(ch) {
  for (const edge of DADDY_EDGE_IDS) {
    const url = `${EDGE_RELAY_URL}${ch.daddy[0]}/master.m3u8?edge=${edge}`;
    try {
      const r = await withTimeout(fetch(url, { method: "HEAD", headers: getBrowserHeaders(PREFERRED_REF) }), DIR_RESOLVE_TIMEOUT, "daddy-edge");
      if (r.ok) return { m3u8: url, ref: PREFERRED_REF, method: `edge-${edge}` };
    } catch {}
  }
  return null;
}
async function daddyResolveChain(slug) {
  const ch = findCh(slug);
  if (!ch?.daddy?.length) return null;
  for (const id of ch.daddy) {
    const got = await dlhdChain(`https://daddylive.sx/watch/${id}.php`, PREFERRED_REF);
    if (got) return { m3u8: got, ref: `https://daddylive.sx/watch/${id}.php`, method: "chain" };
  }
  return null;
}
async function daddyResolve(slug, env) {
  const ch = findCh(slug);
  if (!ch?.daddy?.length) return null;
  const cached = preloadMap.get(`daddy:${slug}`);
  if (cached && Date.now() - cached.ts < DADDY_CACHE_EXPIRES_MS) return cached.v;
  const strategies = [
    () => daddyResolveWatch(slug, env),
    async () => { const p = await daddyPlayersResolve(slug); return p[0] ? { ...p[0], method: "players" } : null; },
    () => daddyResolveDirect(ch),
    () => daddyResolveEdge(ch.daddy[0]),
    () => daddyResolveChain(slug),
  ];
  for (const s of strategies) {
    try {
      const got = await withTimeout(Promise.resolve(s()), PLAYERS_TIMEOUT, "daddy-strategy");
      if (got?.m3u8) {
        const v = { ...got, ok: true, prov: "daddy" };
        preloadMap.set(`daddy:${slug}`, { v, ts: Date.now() });
        return v;
      }
    } catch {}
  }
  return null;
}
async function resolveDaddy(slug, env) { return daddyResolve(slug, env); }

/* ═══════════════ 19. VAVOO ═══════════════ */
async function ensureVavooMap() {
  const k = "vavoo:map";
  const cached = vavooMapCache.get(k);
  if (cached && Date.now() - cached.ts < VAVOO_MAP_TTL_MS) return cached.v;
  const r = await withTimeout(fetch(VAVOO_MAP_URL, { headers: getNavHeaders("https://vavoo.to/"), redirect: "follow" }), 5000, "vavoo-map");
  if (!r.ok) throw new Error(`vavoo-map ${r.status}`);
  const j = await r.json();
  if (vavooMapCache.size > VAVOO_RESOLVE_CAP) vavooMapCache.delete(vavooMapCache.keys().next().value);
  vavooMapCache.set(k, { v: j, ts: Date.now() });
  return j;
}
function vavooMapFind(j, name) {
  const n = norm(name);
  if (!n) return null;
  for (const c of j || []) {
    if (norm(c.name || "") === n || norm(c.id || "") === n) return c;
  }
  for (const c of j || []) {
    if (norm(c.name || "").includes(n) || norm(c.group || "").includes(n)) return c;
  }
  return null;
}
async function vavooResolveId(id) {
  const k = `vavoo:id:${id}`;
  const cached = vavooMapCache.get(k);
  if (cached && Date.now() - cached.ts < VAVOO_RESOLVE_TTL) return cached.v;
  const j = await ensureVavooMap();
  const c = vavooMapFind(j, id);
  const v = (c && (c.url || c.link)) ? { url: c.url || c.link, ref: "https://vavoo.to/" } : null;
  vavooMapCache.set(k, { v, ts: Date.now() });
  return v;
}
async function vavooLiveFind(name) {
  const j = await ensureVavooMap();
  return vavooMapFind(j, name);
}
async function vavooResolveDual(id) {
  try {
    const fromId = await vavooResolveId(id);
    if (fromId?.url) return { m3u8: fromId.url, headers: { Referer: fromId.ref }, ok: true, prov: "vavoo", method: "id" };
    const live = await vavooLiveFind(id);
    if (live && (live.url || live.link)) return { m3u8: live.url || live.link, headers: { Referer: "https://vavoo.to/" }, ok: true, prov: "vavoo", method: "live" };
  } catch (e) { console.log("vavooResolveDual", e?.message); }
  return null;
}
async function resolveVavoo(slug, env) {
  const ch = findCh(slug);
  if (!ch?.vavoo?.length) return null;
  return vavooResolveDual(ch.vavoo[0]);
}

/* ═══════════════ 20. HLS PARSE & REWRITE ═══════════════ */
function parseMediaPl(txt) {
  const lines = String(txt || "").split("\n");
  const segs = [];
  let isMaster = false, upSeq = null, upTarget = null;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].trim();
    if (l.startsWith("#EXT-X-STREAM-INF")) isMaster = true;
    else if (l.startsWith("#EXT-X-MEDIA-SEQUENCE:")) upSeq = parseInt(l.split(":")[1]) || 0;
    else if (l.startsWith("#EXT-X-TARGETDURATION:")) upTarget = parseFloat(l.split(":")[1]) || 3;
    else if (l.startsWith("#EXTINF:")) {
      const dur = parseFloat(l.split(":")[1]) || 3;
      const url = (lines[i + 1] || "").trim();
      if (url && !url.startsWith("#")) segs.push({ dur, url });
    }
  }
  return { isMaster, segs, upSeq, upTarget };
}
function absSegUrl(base, u) { try { return new URL(u, base).href; } catch { return u; } }
function proxUrl(u, slug = "") {
  return `/fetch/${encodeURIComponent(u)}${slug ? `?ch=${encodeURIComponent(slug)}` : ""}`;
}
function rewriteMaster(txt, base, slug) {
  const out = [];
  for (const l of String(txt).split("\n")) {
    const t = l.trim();
    if (t && !t.startsWith("#")) out.push(proxUrl(absSegUrl(base, t), slug));
    else out.push(l);
  }
  return out.join("\n");
}
function rewriteMediaPl(txt, base, slug) {
  const out = [];
  for (const l of String(txt).split("\n")) {
    const t = l.trim();
    if (t && !t.startsWith("#")) out.push(proxUrl(absSegUrl(base, t), slug));
    else out.push(l);
  }
  return out.join("\n");
}
function rewriteAny(txt, base, slug) {
  const parsed = parseMediaPl(txt);
  return parsed.isMaster ? rewriteMaster(txt, base, slug) : rewriteMediaPl(txt, base, slug);
}
function trimMediaPl(txt, keep) {
  const lines = String(txt).split("\n");
  const head = [], pairs = [], foot = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.startsWith("#EXTINF:")) { pairs.push(l, lines[i + 1] || ""); i++; }
    else if (!pairs.length) head.push(l);
    else foot.push(l);
  }
  const segLines = pairs.slice(-keep * 2);
  const out = [...head, ...segLines];
  if (foot.some(f => f.includes("#EXT-X-ENDLIST"))) out.push("#EXT-X-ENDLIST");
  return out.join("\n");
}
function predictNextSeg(lastSegUrl) {
  if (!lastSegUrl) return null;
  const m = lastSegUrl.match(/(\d+)\.(ts|mp4|m4s)/);
  if (!m) return null;
  return lastSegUrl.replace(m[0], `${parseInt(m[1]) + 1}.${m[2]}`);
}
async function warmSeg(url, headers) {
  try { return (await withTimeout(fetch(url, { headers, method: "HEAD" }), 2000, "warmseg")).ok; }
  catch { return false; }
}

/* ═══════════════ 21. EMIT PLAYLIST ═══════════════ */
async function emitPlaylist(ck, slug, prov, txt, baseUrl, ctx) {
  const parsed = parseMediaPl(txt);
  if (!parsed.isMaster) {
    if (parsed.upSeq != null) trackSeq(slug, prov, parsed.upSeq);
    if (parsed.segs.length > PROXY_WINDOW) {
      const win = pickWindow(parsed.segs, PROXY_WINDOW);
      txt = trimMediaPl(txt, win.count);
    }
    for (const s of parsed.segs.slice(-3)) noteSegDur(slug, s.dur);
  }
  const out = rewriteAny(txt, baseUrl, slug);
  return new Response(out, {
    headers: {
      "Content-Type": "application/vnd.apple.mpegurl",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "no-cache, no-store, must-revalidate",
      "X-Provider": prov,
      "X-Slug": slug,
      "X-Ver": VER,
    },
  });
}

/* ═══════════════ 22. /live ═══════════════ */
async function live(u, P, env, ctx) {
  const url = new URL(u);
  const rawCh = url.searchParams.get("ch") || "";
  const ch = findCh(rawCh);
  if (!ch) {
    return R(`Canale sconosciuto: ${rawCh}\n\nDisponibili:\n${CHANNELS.map(c => c.slug).join(", ")}`, 404);
  }
  const slug = ch.slug;
  const ck = `live:${slug}`;
  const tried = [];
  for (const prov of ["daddy", "ntv", "vavoo"]) {
    if (cbInPermBlock(prov, slug) || cbInHardBlock(prov, slug)) { tried.push(`${prov}:blocked`); continue; }
    if (cbInCooldown(prov, slug)) { tried.push(`${prov}:cooldown`); continue; }
    if (prov === "vavoo" && !vavooHealthy()) { tried.push("vavoo:unhealthy"); continue; }
    if (subFree() < 3) { tried.push("budget:low"); break; }
    if (!roomEnter(prov)) { tried.push(`${prov}:room-full`); continue; }
    try {
      let resolved = null;
      if (prov === "daddy") resolved = await resolveDaddy(slug, env);
      else if (prov === "ntv") resolved = await resolveNtv(slug, env);
      else resolved = await resolveVavoo(slug, env);
      if (resolved?.m3u8) {
        const txt = await fetchPlaylistSmart(resolved.m3u8, slug, resolved.headers || null);
        if (txt) {
          noteProviderOk(prov, slug);
          bg(() => warmNextSegs(txt, resolved.m3u8, slug), "warm-next");
          return await emitPlaylist(ck, slug, prov, txt, resolved.m3u8, ctx);
        }
        tried.push(`${prov}:pl-fail`);
      } else {
        tried.push(`${prov}:no-resolve`);
      }
      cbRecordFail(prov, slug);
    } catch (e) {
      cbRecordFail(prov, slug);
      tried.push(`${prov}:err:${e?.message || e}`);
    } finally { roomLeave(prov); }
  }
  if (slug !== FALLBACK_STANDBY_CHANNEL && FALLBACK_STANDBY_URL) {
    try {
      const txt = await fetchPlaylistSmart(FALLBACK_STANDBY_URL, slug, FALLBACK_STANDBY_HEADERS);
      if (txt) return await emitPlaylist(ck, slug, FALLBACK_STANDBY_PROVIDER, txt, FALLBACK_STANDBY_URL, ctx);
    } catch {}
  }
  return R(`Nessun provider disponibile per ${slug}\n${tried.join("\n")}`, 502);
}
async function warmNextSegs(txt, baseUrl, slug) {
  const parsed = parseMediaPl(txt);
  if (parsed.isMaster || !parsed.segs.length) return;
  const last = parsed.segs[parsed.segs.length - 1];
  const next = predictNextSeg(last.url);
  if (!next) return;
  const abs = absSegUrl(baseUrl, next);
  if (!hostAllowed(abs)) return;
  await warmSeg(abs, getBrowserHeaders(pickSegRef(new URL(abs).hostname)));
}

/* ═══════════════ 23. /seg + /fetch ═══════════════ */
async function seg(u, P, env, ctx) {
  const url = new URL(u);
  let target = "";
  let slug = url.searchParams.get("ch") || "";
  if (url.pathname.startsWith("/fetch/")) {
    target = decodeURIComponent(url.pathname.slice("/fetch/".length));
  } else {
    target = decodeURIComponent(url.searchParams.get("u") || "");
  }
  if (!target || !/^https?:\/\//.test(target)) return R("Parametro u mancante o invalido", 400);
  if (!hostAllowed(target)) return R(`Host non in whitelist: ${new URL(target).hostname}`, 403);
  const host = new URL(target).hostname;
  const ref = pickSegRef(host);
  const h = getBrowserHeaders(ref);
  const isPl = /\.m3u8(\?|$)/i.test(target);
  if (isPl) {
    const txt = await fetchPlaylistSmart(target, slug, h);
    if (!txt) return R("Playlist upstream non disponibile", 502);
    return new Response(rewriteAny(txt, target, slug), {
      headers: {
        "Content-Type": "application/vnd.apple.mpegurl",
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": "no-cache, no-store, must-revalidate",
      },
    });
  }
  try {
    const t0 = Date.now();
    const { buf, ct, cached, hevc } = await fetchSegmentWithCache(target, h, slug);
    return new Response(buf, {
      headers: {
        "Content-Type": ct,
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": "public, max-age=5",
        "X-Cache": cached ? "HIT" : "MISS",
        "X-Upstream-Ms": String(Date.now() - t0),
        ...(hevc ? { "X-Codec": "hevc" } : {}),
      },
    });
  } catch (e) {
    return R(`Segmento fallito: ${e?.message || e}`, 502);
  }
}

/* ═══════════════ 24. /warm + /heartbeat ═══════════════ */
async function warm(u, P, env, ctx) {
  const slug = new URL(u).searchParams.get("ch");
  if (!slug || !findCh(slug)) return jsonResp({ ok: false, why: "ch mancante o sconosciuto" }, 400);
  const job = (async () => {
    try { await resolveDaddy(slug, env); } catch {}
    try { await resolveNtv(slug, env); } catch {}
    try { await resolveVavoo(slug, env); } catch {}
  })();
  if (ctx?.waitUntil) ctx.waitUntil(job); else await job;
  return jsonResp({ ok: true, warming: slug });
}
async function heartbeat(u, P, env, ctx) {
  return jsonResp({ ok: true, ts: Date.now(), ver: VER, subFree: subFree(), segCacheBytes });
}

/* ═══════════════ 25. DIAGNOSTICHE ═══════════════ */
async function resolveForDiag(slug, env) {
  const out = {};
  for (const prov of ["daddy", "ntv", "vavoo"]) {
    const t0 = Date.now();
    try {
      let r = null;
      if (prov === "daddy") r = await resolveDaddy(slug, env);
      else if (prov === "ntv") r = await resolveNtv(slug, env);
      else r = await resolveVavoo(slug, env);
      out[prov] = r?.m3u8
        ? { ok: true, ms: Date.now() - t0, method: r.method || "-", m3u8: r.m3u8.substring(0, 140) }
        : { ok: false, ms: Date.now() - t0 };
    } catch (e) { out[prov] = { ok: false, ms: Date.now() - t0, err: String(e?.message || e) }; }
  }
  return out;
}
async function why(u, P, env, ctx) {
  const slug = new URL(u).searchParams.get("ch") || FALLBACK_STANDBY_CHANNEL;
  return jsonResp({ slug, resolved: await resolveForDiag(slug, env) });
}
async function diag(u, P, env, ctx) {
  return jsonResp({
    ver: VER, ts: Date.now(),
    daddyBudget: { ...DADDY_BUDGET },
    subFree: subFree(),
    rooms: Object.fromEntries(roomCounters),
    cb: Object.fromEntries(cbCounters),
    cbPerma: Object.fromEntries(cbPerma),
    vavooHealth: Object.fromEntries(vavooHealth),
    adapt: adaptReport(),
  });
}
async function debug(u, P, env, ctx) {
  return jsonResp({
    ver: VER, subFree: subFree(),
    plCache: playlistCache.size, segCache: segCache.size, segCacheBytes,
    segInflight: segInflight.size, preload: preloadMap.size,
    watchCache: watchCache.size, playersCache: playersCache.size,
    vavooMapCache: vavooMapCache.size, trackMap: trackMap.size,
    hevcMap: hevcMap.size, kvMem: kvMem.size,
  });
}
async function healthcheck(u, P, env, ctx) {
  return jsonResp({ ok: true, ver: VER, ts: Date.now() });
}
async function rawu(u, P, env, ctx) {
  const t = new URL(u).searchParams.get("u") || "";
  let info = { url: t, allowed: false };
  try {
    info.allowed = hostAllowed(t);
    if (info.allowed) {
      const h = getBrowserHeaders(pickSegRef(new URL(t).hostname));
      const t0 = Date.now();
      const r = await withTimeout(fetch(t, { method: "HEAD", headers: h }), 2500, "rawu");
      info.status = r.status; info.ms = Date.now() - t0;
      info.ct = r.headers.get("Content-Type");
    }
  } catch (e) { info.err = String(e?.message || e); }
  return jsonResp(info);
}
async function grepEp(u, P, env, ctx) {
  const slug = new URL(u).searchParams.get("ch") || "";
  const ch = findCh(slug);
  return jsonResp({ slug, found: !!ch, ids: ch ? { ntv: ch.ntv, daddy: ch.daddy, vavoo: ch.vavoo } : null });
}
async function probe(u, P, env, ctx) {
  const t = new URL(u).searchParams.get("u") || "";
  if (!hostAllowed(t)) return jsonResp({ ok: false, why: "host non consentito" }, 403);
  const h = getBrowserHeaders(pickSegRef(new URL(t).hostname));
  const codec = await probeH265(t, h);
  return jsonResp({ url: t, codec });
}
async function vmap(u, P, env, ctx) {
  try {
    const j = await ensureVavooMap();
    const sample = (j || []).slice(0, 10).map(c => c.name || c.id);
    return jsonResp({ ok: true, size: (j || []).length, sample });
  } catch (e) { return jsonResp({ ok: false, err: String(e?.message || e) }, 502); }
}
async function byteTest(u, P, env, ctx) {
  const t = new URL(u).searchParams.get("u") || "";
  if (!hostAllowed(t)) return R("host non consentito", 403);
  const h = getBrowserHeaders(pickSegRef(new URL(t).hostname));
  const t0 = Date.now();
  try {
    const r = await withTimeout(fetch(t, { headers: { ...h, Range: "bytes=0-1023" } }), 2500, "bytetest");
    const buf = await r.arrayBuffer();
    return R(`status=${r.status} bytes=${buf.byteLength} ms=${Date.now() - t0}`);
  } catch (e) { return R(`err: ${e?.message || e}`, 502); }
}
async function freezeTest(u, P, env, ctx) {
  return R(`ok ${Date.now()}`);
}
async function codecScan(u, P, env, ctx) {
  const slug = new URL(u).searchParams.get("ch") || "";
  const res = await resolveForDiag(slug, env);
  const verdicts = {};
  for (const [prov, r] of Object.entries(res)) {
    if (!r?.ok) { verdicts[prov] = "n/a"; continue; }
    try {
      const txt = await fetchPlaylistSmart(r.m3u8, slug);
      verdicts[prov] = txt ? (masterCodecVerdict(txt) || (parseMediaPl(txt).isMaster ? "master-no-codecs" : "media")) : "pl-fail";
    } catch { verdicts[prov] = "err"; }
  }
  return jsonResp({ slug, verdicts });
}
async function segtest(u, P, env, ctx) {
  const t = new URL(u).searchParams.get("u") || "";
  if (!hostAllowed(t)) return jsonResp({ ok: false, why: "host non consentito" }, 403);
  const h = getBrowserHeaders(pickSegRef(new URL(t).hostname));
  const t0 = Date.now();
  try {
    const { buf, cached, hevc } = await fetchSegmentWithCache(t, h, "");
    return jsonResp({ ok: true, bytes: buf.byteLength, ms: Date.now() - t0, cached, hevc });
  } catch (e) { return jsonResp({ ok: false, err: String(e?.message || e) }, 502); }
}
async function checkseg(u, P, env, ctx) {
  const t = new URL(u).searchParams.get("u") || "";
  const key = segCacheKey(t);
  const e = segCache.get(key);
  return jsonResp({ cached: !!e, bytes: e?.bytes || 0, age: e ? Date.now() - e.ts : -1, hevc: hevcMap.has(key) });
}

/* ═══════════════ 26. HELPER RESPONSE ═══════════════ */
function jsonResp(obj, status = 200) {
  return new Response(JSON.stringify(obj, null, 2), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*" },
  });
}
function TXT(body, status = 200, extra = {}) {
  return new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Access-Control-Allow-Origin": "*", ...extra } });
}
function HLS_NO_CACHE(txt) {
  return new Response(txt, { headers: { "Content-Type": "application/vnd.apple.mpegurl", "Access-Control-Allow-Origin": "*", "Cache-Control": "no-cache, no-store, must-revalidate" } });
}
function CORS(r) { r.headers.set("Access-Control-Allow-Origin", "*"); return r; }
function R(body, status = 200, extra = {}) {
  return new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Access-Control-Allow-Origin": "*", ...extra } });
}
function uso() {
  return R(`${VER}
GET  /live?ch=sky-sport-24   → playlist HLS proxata
GET  /seg?u=<url>            → proxy segmento/playlist
GET  /fetch/<urlenc>?ch=..   → proxy (usato nelle playlist riscritte)
GET  /why?ch=slug            → test risoluzione per provider
GET  /diag                   → stato interno
GET  /debug                  → stato cache
GET  /healthcheck            → health
GET  /warm?ch=slug           → pre-risoluzione canale
GET  /probe?u=<seg>          → rileva codec segmento
GET  /codecScan?ch=slug      → codec per provider
GET  /segtest?u=<seg>        → test fetch segmento con cache
GET  /byteTest?u=<url>       → fetch primi 1KB
GET  /rawu?u=<url>           → HEAD request test
GET  /vmap                   → stato mappa Vavoo
GET  /grepEp?ch=slug         → ID canale per provider
GET  /checkseg?u=<seg>       → stato cache segmento

Canali: ${CHANNELS.map(c => c.slug).join(", ")}`);
}

/* ═══════════════ 27. CLEANUP STATO ═══════════════ */
function cleanupStaleState() {
  const now = Date.now();
  for (const [k, v] of trackMap) if (now - (v.ts || 0) > 300000) trackMap.delete(k);
  for (const [k, v] of playlistCache) if (now - (v.ts || 0) > PL_TTL) playlistCache.delete(k);
  for (const [k, v] of preloadMap) if (now - (v.ts || 0) > PREFETCH_TTL) preloadMap.delete(k);
  for (const [k, v] of segCache) { if (now - (v.ts || 0) > SEG_CACHE_TTL) { segCacheBytes -= v.bytes || 0; segCache.delete(k); } }
  for (const [k, v] of watchCache) if (now - (v.ts || 0) > WATCH_TTL) watchCache.delete(k);
  for (const [k, v] of playersCache) if (now - (v.ts || 0) > PLAYERS_TTL_MS * 10) playersCache.delete(k);
  for (const [k, v] of probeMap) if (now - (v.ts || 0) > 300000) probeMap.delete(k);
  for (const [k, t] of hevcMap) if (now - t > 300000) hevcMap.delete(k);
  for (const [k, v] of kvMem) if (now > v.exp) kvMem.delete(k);
  DADDY_BUDGET.used = 0;
  MODULE_CTX.gRuntimeSubrequestsLeft = MODULE_CTX.hardBudgetCap;
}

/* ═══════════════ 28. ROUTER PRINCIPALE ═══════════════ */
export default {
  async fetch(req, env, ctx) {
    const u = req.url;
    const url = new URL(u);
    const P = url.origin;
    const path = url.pathname;

    if (req.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
          "Access-Control-Allow-Headers": "*",
          "Access-Control-Max-Age": "86400",
        },
      });
    }
    if (req.method !== "GET" && req.method !== "HEAD") return R("Metodo non supportato", 405);

    const routes = {
      "/live": live,
      "/seg": seg,
      "/warm": warm,
      "/heartbeat": heartbeat,
      "/why": why,
      "/diag": diag,
      "/debug": debug,
      "/healthcheck": healthcheck,
      "/rawu": rawu,
      "/grepEp": grepEp,
      "/probe": probe,
      "/vmap": vmap,
      "/byteTest": byteTest,
      "/freezeTest": freezeTest,
      "/codecScan": codecScan,
      "/segtest": segtest,
      "/checkseg": checkseg,
    };

    let handler = routes[path];
    if (!handler && path.startsWith("/fetch/")) handler = seg;
    if (!handler && (path === "/" || path === "")) handler = null;

    try {
      if (handler) return await handler(u, P, env, ctx);
      return uso();
    } catch (e) {
      console.log(`[router] ${path}`, e?.message || e);
      return R(`Errore interno: ${e?.message || e}`, 500);
    }
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil((async () => {
      try { cleanupStaleState(); } catch (e) { console.log("[cron]", e?.message || e); }
    })());
  },
};

/* ═══ FINE FILE ═══ */
