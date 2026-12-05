// ============================================================================
// TVNOW-CF v10.55 - FIX CRITICI: BUDGET WARM + NTV RETRY + DADDY PLAYERS
// Deploy: https://resolvers.simone-scorrano-2011.workers.dev
//
// v10.55 - FIX CRITICI da debug live: (1) warm() faceva 76 fetch e bruciava
//    tutto il budget subrequest CF di 50/invocazione: SUB_BUDGET arrivava a 0
//    PRIMA della richiesta reale dell'utente, tutto falliva con "daddy: budget
//    subrequest esaurito". Fix: warm() ridotto a max 6 fetch (solo NTV tokens
//    + mappa Vavoo), daddy NON warmato (risoluzione on-demand con budget pieno);
//    (2) NTV risponde 503 temporaneo: aggiunto retry con 800ms delay;
//    (3) daddyPlayersResolve provava 4 player -> max 2 (risparmia ~8 fetch
//    per resolve); (4) conflitto ID 880 risolto (sky-sport-serie-a non ha piu'
//    daddy:880 duplicato con sky-serie); (5) nuovo /healthcheck per diagnosi
//    rapida degli upstream (NTV API, Vavoo mirrors, Daddy pages, edge relay).
//
// v10.54 - Test live v10.53: i 3 fix funzionano (player raggiunto col
//    profilo fetch, master "const SRC" estratto), ma la catena di fallback
//    su 3 player che puntano allo stesso edge morto (dembed.st ->
//    edge.wedd48c.top 403) ha esaurito i subrequest VERI di Cloudflare
//    ("Too many subrequests", limite 50/invocazione): SUB_BUDGET partiva a
//    60 (sopra il limite), fetchD contava solo i fetch daddy (38) e il warm
//    concorrente aggiunge fetch fuori dal contatore. Fix: SUB_BUDGET 45,
//    DADDY_FETCH_MAX 30, fetchD blocca anche con SUB_BUDGET basso; i player
//    dello stesso provider morto vengono saltati (memo per resolve); la
//    catena di fallback sui player premiumtv parte solo se la pagina
//    contiene marker di catena (data-config/_econfig/loadStreamUrl).
//
// v10.53 - Test live v10.52 (1 dic): l'enumerazione dei player funziona
//    (watch.php 200, 7 data-url, iframe estratti), ma: (1) dembed.st/
//    premiumtv/daddy.php risponde 403 col profilo NAVIGAZIONE e 200 col
//    profilo fetch() (verificato via /rawu con e senza Referer: il gate non
//    e' il referer); (2) la pagina player dembed contiene const SRC =
//    "https://...m3u8" IN CHIARO che extractMasterFromPlayer (solo base64)
//    non vedeva; (3) se il master trovato e' morto (edge.wedd48c.top 403
//    anche oggi, con e senza token) si proseguiva senza provare la catena.
//    Fix: retry col profilo fetch() quando il player da' 403; SRC/quoted
//    m3u8 in chiaro in extractMasterFromPlayer; se il master non verifica
//    -> dlhdChain sulla pagina player prima di passare oltre.
//
// v10.52 - Test live v10.51: la catena 3-hop trova l'iframe del player
//    (romponalis.st) ma il player risponde 403 "This content is not available
//    on your domain" (gate sul dominio, non aggirabile da solo il Referer);
//    newkso 403 (Cloudflare); ksohls 530; edge.wedd48c 403; waterera giu'
//    (502 anche dal proxy NTV); wideiptv/livelive24 irraggiungibili dal
//    Worker. I 7 "PLAYER" di watch.php sono provider DIVERSI che ruotano.
//    Fix: daddyPlayersResolve: watch.php -> data-url (7 player) -> per ognuno
//    l'estrattore giusto (3-hop atob per premiumtv/romponalis, catena
//    completa per gli altri), header da NAVIGAZIONE browser per le pagine
//    (Sec-Fetch-Dest iframe, Sec-Fetch-Mode navigate, Accept html, no Origin)
//    invece del profilo fetch() (che i WAF riconoscono e bloccano).
//
// v10.51 - Test live v10.50: il flusso JWT newkso riceve 403 "Attention
//    Required" (newkso.ru e' dietro Cloudflare e blocca l'uscita dei Worker).
//    Fix: nuovo flusso 3-hop da masqueradarr/d-combine (nov 2026): pagina
//    stream sul mirror -> iframe premiumtv/daddy<n>.php su player che ruota
//    (romponalis.st, 403 senza Referer del mirror) -> blob base64 che
//    decodifica in m3u8 firmato (?md5=...&expires=...) -> master col
//    Referer dell'origine del player. 4-7 fetch; newkso resta come 2o
//    tentativo; whitelist + romponalis.st.
//
// v10.50 - Test live 30 nov: la catena v10.49 moriva per "Too many
//    subrequests" (limite Cloudflare 50/invocazione: 3 basi x 2 pagine x 8
//    strategie x iframe annidati). Inoltre le pagine embed/player sono
//    ingombrate dal blob pubblicitario Adcash (~660KB,
//    window['ZpQw9XkLmN8c3vR3']: solo ads, NON contiene lo stream).
//    Fix: (1) budget fetch esplicito per la catena daddy; (2) nuovo flusso
//    DIRETTO senza parsing delle pagine: JWT da newkso.ru/premiumtv/
//    daddyhd.php?id= -> server_lookup -> playlist mono (server_key +
//    pattern proxy/hls su domini noti); (3) blob ads rimosso prima del
//    parsing; (4) /rawu con offset e nuovo /grep (regex con contesto) per
//    la diagnostica delle pagine; (5) whitelist estesa ai domini stream
//    DLHD attuali (newkso.ru, hitsplay.fun, dvalna.ru, ecc).
//
// v10.49 - Daddy: catena DLHD completa su thedaddy.pk (embed/stream-<id>.php ->
//    iframe thatframe -> estrattori multipli: m3u8 diretta, data-config JSON,
//    window._econfig (base64 4 parti riordino [2,0,3,1]), script XOR con
//    token loadStreamUrl, const SRC/EDGE/CHANNEL con playlist-token, atob
//    /three/secure/, flusso server_lookup -> iosplayer mono.m3u8 con referer
//    ilovetoplay.xyz). Il vecchio watch.php con regex semplice non poteva
//    funzionare: le pagine embed DLHD non contengono l'm3u8 in chiaro.
//    Edge relay edge.wedd48c.top/premium<id> resta come fallback (403 oggi).
//    Header referer/origin per famiglia memorizzati in daddyCache.
//
// v10.48 - Daddy usa watch.php?id=<id> su thedaddy.li/thedaddy.pk/dlive.sx.
//    L'edge relay edge.wedd48c.top/premium<id>/index.m3u8 e' 403, ma il sito
//    sorgente thedaddy.li funziona con pattern watch.php -> iframe -> m3u8.
//    daddyResolveWatch() parsa l'HTML, estrae iframe, cerca m3u8 nel JS.
//    Fix errore "stanza DADDY KO: daddy: null" del 403 di edge.wedd48c.top.
//
// EREDITA DA v10.47: multi-sorgente edge relay.
// EREDITA DA v10.46: ProviderRoom (stanza esclusiva), awaitFirst RIMOSSO,
//    STALE_FACTOR 4, runway 0, SWR 2s, CB cooldown 3s, FREEZE_TTL 20s.
// EREDITA DA v10.41: no DISCONTINUITY su poll normali, buffer unico, no clamp.
// ============================================================================
let MODULE_CTX = null; let SUB_BUDGET = 45; let DADDY_FETCHES = 0;
const subFree = n => SUB_BUDGET >= n;
const subSpend = n => { SUB_BUDGET = Math.max(0, SUB_BUDGET - n); };
const bg = fn => { try { if (MODULE_CTX && MODULE_CTX.waitUntil) MODULE_CTX.waitUntil(Promise.resolve().then(fn).catch(() => {})); } catch (e) {} };
function withTimeout(p, ms, label) {
  let t;
  const to = new Promise((_, rej) => { t = setTimeout(() => rej(new Error(label || 'timeout')), ms); });
  return Promise.race([p, to]).finally(() => clearTimeout(t));
}
export default { async fetch(req, env, ctx) {
    MODULE_CTX = ctx || null;
    SUB_BUDGET = 45; DADDY_FETCHES = 0;
    const u = new URL(req.url);
    const P = u.origin; const path = u.pathname;
    if (path === '/' || path === '/player') heartbeat();
    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-methods': 'GET, HEAD, OPTIONS',
        'access-control-allow-headers': 'Range, User-Agent, Referer, Origin, Accept, Accept-Language',
        'access-control-expose-headers': 'Content-Length, Content-Range, Accept-Ranges',
        'access-control-max-age': '86400'
      }});
    }
    if (req.method === 'HEAD') {
      if (path === '/seg') return new Response(null, { status: 200, headers: { 'content-type': 'video/mp2t', 'accept-ranges': 'bytes', ...CORS() }});
      if (path === '/live' || path === '/ntv' || path === '/vavoo' || path === '/daddy')
        return new Response(null, { status: 200, headers: { 'content-type': 'application/vnd.apple.mpegurl', 'cache-control': 'no-cache', ...CORS() }});
      return new Response(null, { status: 200, headers: CORS() });
    }
    try { switch (path) {
        case '/live':  return await live(u, P, env, null);
        case '/ntv':   return await live(u, P, env, 'ntv');
        case '/vavoo': return await live(u, P, env, 'vavoo');
        case '/daddy': return await live(u, P, env, 'daddy');
        case '/seg':   return await seg(u, req, env);
        case '/grep':  return await grepEp(u, env);
        case '/player': return await player(u, P);
        case '/warm':  return await warm();
        case '/rawu':  return await rawu(u, env);
        case '/vmap':  return R(await vmap(), 200, TXT());
        case '/ch':    return R(elencoCanali(), 200, TXT());
        case '/probe': return R(await probe(u), 200, TXT());
        case '/why':   return R(await why(u, env), 200, TXT());
        case '/dump':  { const rr = await live(u, P, env, u.searchParams.get('p')); const bb = await rr.text(); return R(bb, 200, TXT()); }
        case '/bytetest':   return R(await byteTest(u, env), 200, TXT());
        case '/freezetest': return R(await freezeTest(u, env), 200, TXT());
        case '/codec':      return R(await codecScan(u), 200, TXT());
        case '/adapt':      return R(adaptReport(u), 200, TXT());
        case '/diag':  return R(await diag(u), 200, TXT());
        case '/debug': return R(debug(), 200, TXT());
        case '/healthcheck': return R(await healthcheck(u, env), 200, TXT());
        case '/checkseg': return await checkseg(u);
        case '/segtest':  return await segtest(u, env);
        case '/ip': {
          const ip = req.headers.get('cf-connecting-ip') || '';
          const r = await fetchT('https://www.cloudflare.com/cdn-cgi/trace', {}, 8000);
          return R('client: ' + ip + '\negress:\n' + (r.ok ? await r.text() : 'err'), 200, TXT());
        }
        case '/': return R(uso(P), 200, TXT());
        default:  return R('404\n\n' + uso(P), 200, TXT());
      }
    } catch (e) {
      const msg = e && e.message ? e.message : String(e);
      log('FATAL ' + path + ': ' + msg);
      if (path === '/seg') return R('ERRORE seg: ' + msg, 502, TXT());
      return R('ERRORE: ' + msg, 200, TXT());
    }
  },
  async scheduled(event, env, ctx) { ctx.waitUntil(warm()); }
};
// --- CONFIGURAZIONE --------------------------------------------------------
const MIN_SEGS = 2;
const EXTRA_SEGS_MAX = 1;
const BACKOFF_FAIL_MIN = 1;
const CLEAN_DECAY_MS = 3 * 60 * 1000;
const LAT_RISK_RATIO = 0.25;
const SEG_TIMEOUT = 10000;
const SEG_BUFFER_MAX = 8 * 1024 * 1024;
const WARM_RESERVE = 14;
const PREFETCH_SEGS = 3;
const STALE_FACTOR = 4;
const MAX_BUFFER_SECS = 30;
const SEG_CACHE_TTL = 120;
const SEG_API_TTL = 120;
const SEGFAIL_TTL = 60*1000, SEGFAIL_MAX = 3, SEGFAIL_EARLY = 1;
const PL_CACHE_TTL = 500;
const PL_STALE_MS = 2000;
const PLAYLIST_FRESH_MS = 1200;
const PL_BUST_MS = 1000;
const RESOLVE_BUDGET = 8000, STATE_STALE_TTL = 8*60*1000;
const CB_FAIL_WIN = 60*1000, CB_FAIL_TH = 4, CB_COOLDOWN = 3*1000;
const CB_HARD_THRESHOLD = 3;
const CB_HARD_BLOCK_MS = 5*60*1000;
const CB_HARD_WIN_MS = 5*60*1000;
const CB_PERM_THRESHOLD = 99;
const CB_PERM_BLOCK_MS = 30*60*1000;
const CB_PERM_WIN_MS = 30*60*1000;
const NTV_REFRESH_MARGIN = 900, VAVOO_URL_TTL = 120*1000;
const DADDY_TTL = 10*60*1000, VAVOO_HEALTH_TTL = 15*60*1000, VAVOO_MAP_TTL = 8*3600*1000;
const MAX_TOKEN_CACHE = 80, MAX_DADDY_CACHE = 150;
const MAX_PLFETCH = 200;
const MAX_PLCACHE = 100;
const MAX_CHADAPT = 60;
const ADAPT_TTL_NEW = 10*60*1000;
const CLEANUP_INTERVAL_MS = 20*1000;
const CLEANUP_THROTTLE_LIVE_MS = 60*1000;
const ZOMBIE_TIMEOUT_MS = 90*1000;
const GRACEFUL_RETRY_COOLDOWN_MS = 60*1000;
const AUTO_WARM_INTERVAL_MS = 3*60*1000;
let lastAutoWarm = 0;
const PROV_TIMEOUT_MS = 20000;
const LIVE_DEADLINE_MS = 22000;
const CLAMP_RELEASE_MS = 30000;
const VER = 'TVNOW-CF v10.55';
const DADDY_EDGE_BASE = 'https://edge.wedd48c.top';
const DADDY_EDGE_BASES = [
  'https://edge.wedd48c.top',
  'https://dembed.st',
  'https://thedaddy.li',
  'https://thedaddy.pk'
];
const DADDY_WATCH_BASES = [
  'https://thedaddy.pk',
  'https://thedaddy.li'
];
const DADDY_EDGE_IDS = ['869','461','870','576','462','875','460','577','575','574','877','878','879','871','872','873','860','861','862','859','864','865','867','868','863','880'];
const DADDY_EDGE_FAIL_TTL = 15 * 1000;
const DADDY_WATCH_TTL = 3 * 60 * 1000;
const IOSPLAYER_REF = 'https://ilovetoplay.xyz/';
const DADDY_FETCH_MAX = 30;
const DADDY_JWT_URL = 'https://www.newkso.ru/premiumtv/daddyhd.php';
const DADDY_JWT_REF = 'https://dlstreams.top/';
const DADDY_LOOKUP_URL = 'https://chevy.newkso.ru/server_lookup';
const DADDY_STREAM_REF = 'https://www.newkso.ru/';
const DADDY_STREAM_DOMAINS = ['newkso.ru', 'enviromentalanimal.horse', 'soyspace.cyou'];
const DADDY_KNOWN_SERVERS = ['ddy6', 'zeko', 'wind', 'dokko1', 'nfs', 'wiki', 'x4'];
const daddyEdgeWorking = new Map();
const FREEZE_TTL = 20 * 1000;
const PROV_CFG = {
  ntv:   { runwayBase: 0, runwayMin: 1, segsMin: 2, plFresh: 300,  plStale: 2000 },
  vavoo: { runwayBase: 0, runwayMin: 1, segsMin: 2, plFresh: 300,  plStale: 2000 },
  daddy: { runwayBase: 0, runwayMin: 1, segsMin: 2, plFresh: 300,  plStale: 2000 }
};
const HOST_WHITELIST = [
  'cfbu247.sbs','tvnow247.today',
  'vavoo.to','geil.to','geil.app','geil.win','kool.to','kool.ws','vavoo.net',
  'huhu.to','oha.to','voltop.net',
  '7jep2q6xee5pjrv.fu8oefd4v2dvlmaarur6crfp.com',
  'dembed.st','thedaddy.li','thedaddy.pk','dlive.sx','daddylive.app','wedd48c.top','edge.wedd48c.top',
  'iosplayer.ru','ilovetoplay.xyz',
  'newkso.ru','hitsplay.fun','dvalna.ru','enviromentalanimal.horse','soyspace.cyou','dlstreams.top','codepcplay.fun','ksohls.ru','romponalis.st','waterera.net','wideiptv.top','livelive24.com','assetrage.net','tiestep.top','icelanders.st','epiembeds.online',
  'raw.githubusercontent.com',
  'www.cloudflare.com'
];
const UA_LIST = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:125.0) Gecko/20100101 Firefox/125.0',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
];
function uaFor(key) {
  const s = String(key || 'default');
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return UA_LIST[h % UA_LIST.length];
}
function diagOk(u, env) {
  const tok = env && env.ADMIN_TOKEN;
  if (!tok) return true;
  return u.searchParams.get('k') === tok;
}
// --- CANALI ----------------------------------------------------------------
const CHANNELS = [
  { slug:'rsi-la-1', name:'RSI La 1', ntv:'', vavoo:'rsi la 1', daddy:'', vid6:'2455610203', vid7:'2290395046' },
  { slug:'rsi-la-2', name:'RSI La 2', ntv:'', vavoo:'rsi la 2', daddy:'', vid6:'3590183307', vid7:'3475299702' },
  { slug:'sky-sport-serie-a', name:'Sky Sport Serie A', ntv:'', vavoo:'sky sport serie a', daddy:'', vid6:'2077387085', vid7:'' },
  { slug:'sky-sport-24', name:'Sky Sport 24', ntv:'869', vavoo:'sky sport 24', daddy:'869', vid6:'2775802255', vid7:'3445562519' },
  { slug:'sky-sport-uno', name:'Sky Sport Uno', ntv:'461', vavoo:'sky sport uno', daddy:'461', vid6:'210669162', vid7:'3192996672' },
  { slug:'sky-sport-calcio', name:'Sky Sport Calcio', ntv:'870', vavoo:'sky sport calcio', daddy:'870', vid6:'1665920101', vid7:'449990998' },
  { slug:'sky-sport-tennis', name:'Sky Sport Tennis', ntv:'576', vavoo:'sky sport tennis', daddy:'576', vid6:'2100771782', vid7:'78546677' },
  { slug:'sky-sport-arena', name:'Sky Sport Arena', ntv:'462', vavoo:'sky sport arena', daddy:'462', vid6:'3007400791', vid7:'2555960713' },
  { slug:'sky-sport-basket', name:'Sky Sport Basket', ntv:'875', vavoo:'sky sport basket', daddy:'875', vid6:'2711959620', vid7:'326825326' },
  { slug:'sky-sport-max', name:'Sky Sport Max', ntv:'460', vavoo:'sky sport max', daddy:'460', vid6:'2066326916', vid7:'' },
  { slug:'sky-sport-f1', name:'Sky Sport F1', ntv:'577', vavoo:'sky sport f1', daddy:'577', vid6:'4246774056', vid7:'2289038972' },
  { slug:'sky-sport-motogp', name:'Sky Sport MotoGP', ntv:'575', vavoo:'sky sport motogp', daddy:'575', vid6:'3036316886', vid7:'2090703806' },
  { slug:'sky-sport-golf', name:'Sky Sport Golf', ntv:'574', vavoo:'sky sport golf', daddy:'574', vid6:'729945219', vid7:'3897711086' },
  { slug:'dazn-1', name:'DAZN 1', ntv:'877', vavoo:'dazn 1', daddy:'877', vid6:'1376440573', vid7:'2745635299' },
  { slug:'eurosport-1', name:'Eurosport 1', ntv:'878', vavoo:'eurosport 1', daddy:'878', vid6:'3481346857', vid7:'3448075317' },
  { slug:'eurosport-2', name:'Eurosport 2', ntv:'879', vavoo:'eurosport 2', daddy:'879', vid6:'2283887097', vid7:'2317684453' },
  { slug:'sky-calcio-251', name:'Sky Calcio 251', ntv:'871', vavoo:'', daddy:'871', vid6:'', vid7:'' },
  { slug:'sky-calcio-252', name:'Sky Calcio 252', ntv:'872', vavoo:'', daddy:'872', vid6:'', vid7:'' },
  { slug:'sky-calcio-253', name:'Sky Calcio 253', ntv:'873', vavoo:'', daddy:'873', vid6:'', vid7:'' },
  { slug:'sky-cinema-uno', name:'Sky Cinema Uno', ntv:'860', vavoo:'', daddy:'860', vid6:'2872151911', vid7:'1759625738' },
  { slug:'sky-cinema-action', name:'Sky Cinema Action', ntv:'861', vavoo:'', daddy:'861', vid6:'3812796171', vid7:'1144128726' },
  { slug:'sky-cinema-comedy', name:'Sky Cinema Comedy', ntv:'862', vavoo:'', daddy:'862', vid6:'500203271', vid7:'3131104474' },
  { slug:'sky-cinema-collection', name:'Sky Cinema Collection', ntv:'859', vavoo:'', daddy:'859', vid6:'', vid7:'3525837057' },
  { slug:'sky-cinema-romance', name:'Sky Cinema Romance', ntv:'864', vavoo:'', daddy:'864', vid6:'2890008905', vid7:'1281264885' },
  { slug:'sky-cinema-family', name:'Sky Cinema Family', ntv:'865', vavoo:'', daddy:'865', vid6:'415795144', vid7:'3216516117' },
  { slug:'sky-cinema-drama', name:'Sky Cinema Drama', ntv:'867', vavoo:'', daddy:'867', vid6:'', vid7:'' },
  { slug:'sky-cinema-suspense', name:'Sky Cinema Suspense', ntv:'868', vavoo:'', daddy:'868', vid6:'1820997555', vid7:'3060043751' },
  { slug:'sky-crime', name:'Sky Crime', ntv:'863', vavoo:'', daddy:'863', vid6:'', vid7:'' },
  { slug:'sky-serie', name:'Sky Serie', ntv:'880', vavoo:'', daddy:'880', vid6:'836680112', vid7:'' }
];
const ALIASES = {
  'dazn':'dazn-1','dazn-zona':'dazn-1','zona-dazn':'dazn-1','serie-a':'sky-sport-serie-a',
  'sky-calcio-1':'sky-calcio-251','sky-calcio-2':'sky-calcio-252','sky-calcio-3':'sky-calcio-253',
  'sky-sport-24-ntv':'sky-sport-24','sky-sport-uno-italy':'sky-sport-uno'
};
// --- UTILITIES -------------------------------------------------------------
const norm = s => String(s||'').toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
const BY_KEY = (() => { const m = new Map();
  for (const c of CHANNELS) { m.set(c.slug,c); m.set(norm(c.name),c);
    if (c.ntv) m.set(c.ntv,c); if (c.daddy) m.set('d'+c.daddy,c); }
  for (const [a,s] of Object.entries(ALIASES)) { const c=m.get(s); if (c) m.set(a,c); }
  return m; })();
function findCh(q) {
  let k = norm(q);
  if (BY_KEY.has(k)) return BY_KEY.get(k);
  k = k.replace(/-ntv$/,'').replace(/-daddy$/,'');
  return BY_KEY.get(k) || null;
}
function elencoCanali() {
  const L = ['CANALI ('+CHANNELS.length+') - /live?ch=<slug>'];
  for (const c of CHANNELS)
    L.push('  '+c.slug.padEnd(24)+' ntv='+String(c.ntv||'-').padEnd(4)+' vavoo='+(c.vavoo||'-').padEnd(18)+' daddy='+(c.daddy||'-').padEnd(4));
  return L.join('\n'); }
function stripBust(url) {
  const s = String(url); const qi = s.indexOf('?');
  if (qi<0) return s;
  const base = s.slice(0,qi); const keep = [];
  for (const kv of s.slice(qi+1).split('&')) {
    const name = (kv.split('=')[0]||'').toLowerCase();
    if (name==='_t'||name==='_b'||name==='_p265'||name==='_bt'||name==='_codec') continue;
    keep.push(kv);
  }
  return keep.length ? base+'?'+keep.join('&') : base;
}
function hashRange(b,from,to) {
  let x=0x811c9dc5; const end=Math.min(to,b.length);
  for (let i=from;i<end;i++) { x^=b[i]; x=(x*0x01000193)>>>0; }
  return x.toString(16).padStart(8,'0');
}
function contentFingerprint(b) {
  return [hashRange(b,0,65536),hashRange(b,32768,98304),hashRange(b,131072,196608)].join('-');
}
function strHash(s) { let h=5381; for (let i=0;i<s.length;i++) h=((h<<5)+h+s.charCodeAt(i))>>>0; return h; }
function hostAllowed(urlStr) {
  try {
    const h = String(urlStr||'').split('/')[2] || '';
    if (!h) return false;
    for (const w of HOST_WHITELIST) if (h===w || h.endsWith('.'+w)) return true;
    return false;
  } catch (e) { return false; }
}
// --- STATO ADATTIVO --------------------------------------------------------
const chAdapt = new Map();
const ADAPT_TTL = 30*60*1000;
function adaptKey(slug,prov) { return (slug||'_')+'|'+(prov||'_'); }
function getAdapt(slug,prov) {
  const k = adaptKey(slug,prov);
  let a = chAdapt.get(k);
  if (!a) { a = { segDur:0, samples:0, runway:(PROV_CFG[prov]||PROV_CFG.ntv).runwayBase,
    extraSegs:0, lastBad:0, lastCount:0, retries:0, fails:0, segLat:0, latN:0, t:Date.now() }; chAdapt.set(k,a); }
  return a;
}
function noteSegDur(slug,prov,durs) {
  if (!slug||!prov||!durs||!durs.length) return;
  const valid = durs.filter(d => d>0.2 && d<60);
  if (!valid.length) return;
  const avg = valid.reduce((x,y)=>x+y,0)/valid.length;
  const a = getAdapt(slug,prov);
  a.segDur = a.segDur ? (a.segDur*0.7+avg*0.3) : avg;
  a.samples++; a.t = Date.now();
}
function noteSegLatency(slug,prov,ms) {
  if (!slug||!prov||!(ms>=0)) return;
  const a = getAdapt(slug,prov);
  if (a.latN>=3 && a.segLat>0 && ms > a.segLat*3) { return; }
  a.segLat = a.segLat ? (a.segLat*0.6+ms*0.4) : ms;
  a.latN++; a.t = Date.now();
}
function latRisk(a) {
  if (!a || !a.segLat || !a.segDur || a.latN < 3) return false;
  return a.segLat > a.segDur*1000*LAT_RISK_RATIO;
}
function noteRetry(slug,prov) {
  if (!slug||!prov) return;
  const a = getAdapt(slug,prov); a.retries++; a.t = Date.now();
}
function maybeBackoff(slug,prov) {
  if (!slug||!prov) return;
  if (segFailCount(slug,prov) < BACKOFF_FAIL_MIN) return;
  const a = getAdapt(slug,prov);
  const now = Date.now();
  if (a.extraSegs>=EXTRA_SEGS_MAX) return;
  if (now-a.lastBad<30000) return;
  a.extraSegs++; a.lastBad=now; a.t=now;
  log('adapt '+adaptKey(slug,prov)+': +1 seg');
}
function decayAdapt() {
  const now = Date.now();
  for (const [k,a] of chAdapt) {
    if (now-a.t>ADAPT_TTL) { chAdapt.delete(k); continue; }
    if (a.extraSegs>0 && a.lastBad && now-a.lastBad>CLEAN_DECAY_MS) {
      a.extraSegs--; a.lastBad=now;
    }
  }
}
function adaptLine(slug,prov) {
  const a = chAdapt.get(adaptKey(slug,prov));
  if (!a) return 'nessuna misura';
  const cfg = PROV_CFG[prov] || PROV_CFG.ntv;
  const sd = a.segDur ? a.segDur.toFixed(2)+'s' : 'n/d';
  const cnt = a.lastCount || '-';
  const delay = (a.segDur&&a.lastCount) ? (a.segDur*a.lastCount).toFixed(1)+'s' : 'n/d';
  const lat = a.segLat ? Math.round(a.segLat)+'ms' : 'n/d';
  return 'segDur '+sd+' | seg '+cnt+' | delay ~'+delay+' | lat '+lat+
    (latRisk(a)?' RISCHIO':'')+' | +'+a.extraSegs+'seg | fail '+a.fails+
    ' | runway '+cfg.runwayBase+'s';
}
function adaptReport(u) {
  const q = u.searchParams.get('ch');
  const reset = u.searchParams.get('reset')==='1';
  const L = ['=== ADATTAMENTO ('+VER+') ===',
    'segsMin 6 | freeze time-based '+STALE_FACTOR+'x target | CB '+CB_FAIL_TH+'/'+(CB_FAIL_WIN/1000)+'s cool '+(CB_COOLDOWN/1000)+'s',''];
  if (reset && q) {
    const c=findCh(q); const slug=c?c.slug:q;
    const pv=u.searchParams.get('p');
    const keys = pv?[adaptKey(slug,pv)]:['ntv','vavoo','daddy'].map(p=>adaptKey(slug,p));
    for (const k of keys) { const a=chAdapt.get(k); if (a) { a.extraSegs=0; a.lastBad=0; a.retries=0; a.fails=0; a.segLat=0; a.latN=0; } }
    L.push('reset: '+keys.join(', '));
    return L.join('\n');
  }
  const keys = q ? ['ntv','vavoo','daddy'].map(p=>adaptKey(findCh(q)?findCh(q).slug:q,p))
                 : Array.from(chAdapt.keys()).sort();
  if (!keys.length) return L.concat(['nessuna misura: guarda un canale, poi /adapt']).join('\n');
  for (const k of keys) {
    if (!chAdapt.get(k)) { L.push(k+': nessuna misura'); continue; }
    const [slug,prov]=k.split('|');
    L.push(k+': '+adaptLine(slug,prov));
  }
  L.push('','Reset: /adapt?reset=1&ch=<slug>[&p=<prov>]');
  return L.join('\n');
}
// --- STATO GLOBALE ---------------------------------------------------------
const tokenCache=new Map(), daddyCache=new Map(), vavooURLCache=new Map();
const vavooHealth=new Map(), segFails=new Map();
const cbFails=new Map(), cbCooldown=new Map();
const plCache=new Map(), plState=new Map(), upFresh=new Map();
const daddyEdgeFail=new Map(), plFetchCache=new Map();
const lastWin=new Map(), freezeDetected=new Map();
const byteSamples=new Map(), freezeSamples=new Map();
const SEGCACHE = (typeof caches !== 'undefined') ? caches.default : null;
let segStat = { apiHits:0, origin:0, joined:0, timeouts:0, swr:0, loopDetect:0, freezeRecover:0,
  hevcBlock:0, segCorrupt:0, cdnBlip:0, loopInvalidate:0, hardBlock:0, zombieReset:0,
  gracefulReset:0, buffered:0, bigStream:0, discont:0, clamped:0 };
const cbHardBlock=new Map(), cbHardTrips=new Map();
const cbPermBlock=new Map(), cbPermTrips=new Map();
const skipUntil=new Map();
const gracefulRetriedMap=new Map();
const provScore=new Map();
const PROV_SCORE_TTL = 30*60*1000;
const noteProv = (slug,prov,ok) => { if (slug&&prov) provScore.set(slug+'|'+prov,{ok:!!ok,t:Date.now()}); };
const provRank = (slug,prov) => {
  const e = provScore.get((slug||'_')+'|'+(prov||'_'));
  if (!e || Date.now()-e.t>PROV_SCORE_TTL) return 1;
  return e.ok?2:0;
};
let ntvStats = { resolve:0, refresh:0, err:0 };
const logs=[];
const log = m => { logs.push(new Date().toISOString().slice(11,19)+' '+m); if (logs.length>120) logs.shift(); };
let reqStats = { day:new Date().toISOString().slice(0,10), live:0, seg:0 };
const countReq = k => {
  const d = new Date().toISOString().slice(0,10);
  if (d!==reqStats.day) reqStats={day:d,live:0,seg:0};
  reqStats[k]++; };
// --- CIRCUIT BREAKER -------------------------------------------------------
const cbKey = (slug,prov) => (slug||'_')+'|'+(prov||'_');
// --- PROVIDER ROOM (v10.46) -----------------------------------------------
const PROVIDER_ROOM_TTL = 10 * 60 * 1000;
const providerRooms = new Map();
function roomKey(slug, prov) { return (slug||'_')+'|'+(prov||'_'); }
function getRoom(slug, prov) {
  if (!slug || !prov) return null;
  const k = roomKey(slug, prov);
  let r = providerRooms.get(k);
  if (!r) { r = { t: Date.now(), active: false, fails: 0 }; providerRooms.set(k, r); }
  return r;
}
function activateRoom(slug, prov) {
  const now = Date.now();
  const prefix = slug + '|';
  getRoom(slug, prov);
  for (const [k, r] of providerRooms) {
    if (k.indexOf(prefix) === 0) {
      if (k === roomKey(slug, prov)) {
        r.active = true; r.t = now; r.fails = 0;
      } else {
        r.active = false;
      }
    }
  }
  const k = cbKey(slug, prov);
  cbCooldown.delete(k); cbFails.delete(k);
  cbHardBlock.delete(k); cbHardTrips.delete(k);
  cbPermBlock.delete(k); cbPermTrips.delete(k);
  skipUntil.delete(k); clearSegFails(slug, prov);
  freezeDetected.delete(slug + '|' + prov);
  for (const [wk, wv] of lastWin) {
    if (wk.indexOf(slug + '|') === 0 && wv.prov !== prov) lastWin.delete(wk);
  }
}
function roomActive(slug, prov) {
  const r = providerRooms.get(roomKey(slug, prov));
  return !!(r && r.active && Date.now() - r.t < PROVIDER_ROOM_TTL);
}
function roomRecordFail(slug, prov) {
  const r = getRoom(slug, prov);
  if (r) { r.fails++; r.t = Date.now(); }
}
function roomClearFail(slug, prov) {
  const r = getRoom(slug, prov);
  if (r) { r.fails = 0; r.t = Date.now(); }
}
function cbRecordFail(slug,prov) {
  if (!prov) return;
  const key=cbKey(slug,prov); const now=Date.now();
  const arr=(cbFails.get(key)||[]).filter(t=>now-t<CB_FAIL_WIN);
  arr.push(now); cbFails.set(key,arr);
  if (arr.length>=CB_FAIL_TH && !cbCooldown.has(key)) {
    cbCooldown.set(key,now+CB_COOLDOWN);
    log('CB '+key+' cool '+(CB_COOLDOWN/1000)+'s');
  }
}
function cbForceCooldown(slug,prov) {
  if (!prov) return;
  const k=cbKey(slug,prov);
  cbCooldown.set(k,Date.now()+CB_COOLDOWN);
  cbFails.delete(k);
  log('CB FORCE '+k);
}
function cbInHardBlock(slug,prov) {
  const k=cbKey(slug,prov); const until=cbHardBlock.get(k);
  if (!until) return false;
  if (Date.now()>=until) { cbHardBlock.delete(k); cbHardTrips.delete(k); return false; }
  return true;
}
function cbInPermBlock(slug,prov) {
  const k=cbKey(slug,prov); const until=cbPermBlock.get(k);
  if (!until) return false;
  if (Date.now()>=until) { cbPermBlock.delete(k); cbPermTrips.delete(k); return false; }
  return true;
}
function isSkipped(slug,prov) {
  const k=cbKey(slug,prov); const until=skipUntil.get(k);
  if (!until) return false;
  if (Date.now()>=until) { skipUntil.delete(k); return false; }
  return true;
}
function cbInCooldown(slug,prov) {
  const key=cbKey(slug,prov); const until=cbCooldown.get(key);
  if (!until) return false;
  if (Date.now()>=until) { cbCooldown.delete(key); cbFails.delete(key); return false; }
  return true; }
const cbClear = (slug,prov) => { const k=cbKey(slug,prov); cbFails.delete(k); cbCooldown.delete(k); };
// --- ANTI-BLOCK SEGMENTI ---------------------------------------------------
const recordSegFail = (ch,prov) => {
  if (!ch||!prov) return;
  const key=ch+'|'+prov, now=Date.now();
  const arr=(segFails.get(key)||[]).filter(t=>now-t<SEGFAIL_TTL);
  arr.push(now); segFails.set(key,arr);
  const a=getAdapt(ch,prov); a.fails++; a.t=now;
  maybeBackoff(ch,prov);
};
const segFailCount = (ch,prov) => {
  if (!ch||!prov) return 0; const now=Date.now();
  return (segFails.get(ch+'|'+prov)||[]).filter(t=>now-t<SEGFAIL_TTL).length;
};
const clearSegFails = (ch,prov) => { if (ch&&prov) segFails.delete(ch+'|'+prov); };
// --- CLEANUP ---------------------------------------------------------------
let lastCleanup = 0;
let lastCleanupLive = 0;
const NO_BUST_TTL=30*60*1000;
const noBustHosts=new Map();
const lagMemo=new Map();
const LAG_BAD_S=45, LAG_TTL_MS=5*60*1000;
const h265Memo=new Map();
const H265_TTL = 30*60*1000;
const segInflight=new Map();
const servedSeq=new Map();
function cleanupStaleState(force) {
  const now=Date.now();
  if (!force && now-lastCleanup<CLEANUP_INTERVAL_MS) return;
  lastCleanup=now;
  const cutoff=now-STATE_STALE_TTL;
  for (const [k,e] of servedSeq) {
    if (now-e.t>ZOMBIE_TIMEOUT_MS) {
      segStat.zombieReset++;
      chAdapt.delete(k); segFails.delete(k); cbFails.delete(k);
      cbHardBlock.delete(k); cbHardTrips.delete(k);
      cbPermBlock.delete(k); cbPermTrips.delete(k);
      freezeDetected.delete(k); skipUntil.delete(k); servedSeq.delete(k);
    }
  }
  for (const [k,v] of plState) if (v.t<cutoff) plState.delete(k);
  for (const [k,v] of upFresh) if (v.t<cutoff) upFresh.delete(k);
  for (const [k,h] of vavooHealth) if (h.t<cutoff) vavooHealth.delete(k);
  for (const [k,s] of provScore) if (s.t<cutoff) provScore.delete(k);
  for (const [k,t] of daddyEdgeFail) if (now-t>2*DADDY_EDGE_FAIL_TTL) daddyEdgeFail.delete(k);
  for (const [k,e] of plFetchCache) if (!e.inflight && (!e.txt||now-e.t>10000)) plFetchCache.delete(k);
  for (const [k,arr] of cbFails) if (!arr.length) cbFails.delete(k);
  for (const [k,e] of plCache) if (!k||now-e.t>60000) plCache.delete(k);
  for (const [k,e] of vavooURLCache) if (now>e.exp) vavooURLCache.delete(k);
  for (const [k,arr] of segFails) {
    const near=arr.filter(t=>now-t<SEGFAIL_TTL);
    if (near.length) segFails.set(k,near); else segFails.delete(k);
  }
  for (const [k,t] of noBustHosts) if (now-t>NO_BUST_TTL) noBustHosts.delete(k);
  for (const [k,e] of lagMemo) if (now-e.t>2*LAG_TTL_MS) lagMemo.delete(k);
  for (const [k,e] of h265Memo) if (now-e.t>2*H265_TTL) h265Memo.delete(k);
  for (const [k,e] of segInflight) if (e.done || now-e.t>8000) segInflight.delete(k);
  for (const [k,e] of servedSeq) if (now-e.t>15*60*1000) servedSeq.delete(k);
  for (const [k,t] of freezeDetected) if (now-t>FREEZE_TTL) freezeDetected.delete(k);
  for (const [k,e] of byteSamples) if (now-e.t>15*60*1000) byteSamples.delete(k);
  for (const [k,e] of freezeSamples) if (now-e.t>15*60*1000) freezeSamples.delete(k);
  for (const [k,e] of lastWin) if (now-e.t>10*60*1000) lastWin.delete(k);
  for (const [k,t] of cbHardBlock) if (now-t>CB_HARD_BLOCK_MS) cbHardBlock.delete(k);
  for (const [k,arr] of cbHardTrips) {
    const near=arr.filter(t=>now-t<CB_HARD_WIN_MS);
    if (near.length) cbHardTrips.set(k,near); else cbHardTrips.delete(k);
  }
  for (const [k,t] of cbPermBlock) if (now-t>CB_PERM_BLOCK_MS) cbPermBlock.delete(k);
  for (const [k,arr] of cbPermTrips) {
    const near=arr.filter(t=>now-t<CB_PERM_WIN_MS);
    if (near.length) cbPermTrips.set(k,near); else cbPermTrips.delete(k);
  }
  for (const [k,t] of skipUntil) if (now>t) skipUntil.delete(k);
  for (const [k,t] of gracefulRetriedMap) if (now-t>GRACEFUL_RETRY_COOLDOWN_MS) gracefulRetriedMap.delete(k);
  for (const [k,a] of chAdapt) if (now-a.t>ADAPT_TTL_NEW) chAdapt.delete(k);
  for (const [k,r] of providerRooms) if (now-r.t>PROVIDER_ROOM_TTL) providerRooms.delete(k);
  for (const [k,t] of daddyEdgeWorking) if (now-t>DADDY_WORKING_TTL) daddyEdgeWorking.delete(k);
  if (plCache.size>MAX_PLCACHE) {
    const ks=Array.from(plCache.keys()).sort((a,b)=>plCache.get(a).t-plCache.get(b).t);
    for (let i=0;i<ks.length-MAX_PLCACHE;i++) plCache.delete(ks[i]);
  }
  if (chAdapt.size>MAX_CHADAPT) {
    const ks=Array.from(chAdapt.keys()).sort((a,b)=>chAdapt.get(a).t-chAdapt.get(b).t);
    for (let i=0;i<ks.length-MAX_CHADAPT;i++) chAdapt.delete(ks[i]);
  }
  if (plFetchCache.size>MAX_PLFETCH) {
    const ks=Array.from(plFetchCache.keys()).sort((a,b)=>{
      const ea=plFetchCache.get(a), eb=plFetchCache.get(b);
      return (ea.t||0)-(eb.t||0);
    });
    for (let i=0;i<ks.length-MAX_PLFETCH;i++) plFetchCache.delete(ks[i]);
  }
  decayAdapt();
}
function getPlState(key) { let st=plState.get(key);
  if (!st) { st={lastSeq:-1,lastUpSeq:-1,base:'',discont:false,clampAt:0,t:Date.now()}; plState.set(key,st); }
  return st; }
// --- TRACKING SEQ ----------------------------------------------------------
function noteServedSeq(slug,prov,seq) { if (slug&&prov) servedSeq.set(slug+'|'+prov,{seq,t:Date.now()}); }
function servedSeqManual() {
  const now=Date.now(); const rows=[];
  for (const [k,e] of servedSeq) {
    if (now-e.t>15*60*1000) { servedSeq.delete(k); continue; }
    rows.push(k+'='+e.seq+' ('+Math.round((now-e.t)/1000)+'s fa)');
  }
  return rows.sort().join(', ')||'nessuno'; }
const FROZEN_S = 90;
function frozenManual() {
  const now=Date.now(); const out=[];
  for (const [k,e] of servedSeq)
    if (now-e.t>FROZEN_S*1000 && now-e.t<15*60*1000)
      out.push(k+': fermo da '+Math.round((now-e.t)/1000)+'s');
  return out.join('; ')||'nessuno'; }
function invalidatePlCacheForLoop(slug,prov) {
  if (!slug||!prov) return;
  const prefix=slug+':'+prov+':';
  let n=0;
  for (const k of plCache.keys()) if (k.startsWith(prefix)) { plCache.delete(k); n++; }
  segStat.loopInvalidate++;
}
// --- VAVOO HEALTH ----------------------------------------------------------
function getVavooHealth(slug) {
  const h=vavooHealth.get(slug);
  if (!h) return {prefer7:false,t:0,fails6:0,fails7:0};
  if (Date.now()-h.t>VAVOO_HEALTH_TTL) { vavooHealth.delete(slug); return {prefer7:false,t:0,fails6:0,fails7:0}; }
  return h; }
function updateVavooHealth(slug,num) {
  const h=getVavooHealth(slug);
  h.t=Date.now(); h.prefer7=(num===7);
  if (num===6||num===0) h.fails6=0;
  if (num===7||num===0) h.fails7=0;
  vavooHealth.set(slug,h); }
function vavooFlip(slug) {
  const h=getVavooHealth(slug);
  h.t=Date.now(); h.prefer7=!h.prefer7; h.fails6=0; h.fails7=0;
  vavooHealth.set(slug,h); vavooURLCache.delete(slug);
  log('vavoo '+slug+': flip'); }
function recordVavooFail(slug,idNum) {
  const h=getVavooHealth(slug); h.t=Date.now();
  if (idNum===6) h.fails6++; else h.fails7++;
  if (h.fails6>=3) h.prefer7=true;
  if (h.fails7>=3) h.prefer7=false;
  vavooHealth.set(slug,h); }
const plCacheSet = (ck,txt) => { if (ck) plCache.set(ck,{txt,t:Date.now()}); };
function checkFreshOrThrow(key,upSeq,upTarget,prov,slug) {
  const now=Date.now(); const st=upFresh.get(key);
  if (!st || upSeq!==st.seq) {
    upFresh.set(key,{seq:upSeq,t:now});
    if (freezeDetected.has(key)) {
      freezeDetected.delete(key);
      segStat.freezeRecover++;
    }
    return;
  }
  const maxAge = Math.max(20,(upTarget||4)*STALE_FACTOR)*1000;
  if (now-st.t>maxAge) {
    freezeDetected.set(key,now);
    cbForceCooldown(slug,prov);
    invalidatePlCacheForLoop(slug,prov);
    for (const [wk,wv] of lastWin) { if (wv.prov===prov && wk.indexOf(slug+'|')===0) lastWin.delete(wk); }
    segStat.loopDetect++;
    throw new Error(prov+' FREEZE '+Math.round((now-st.t)/1000)+'s');
  }
}
// --- H265 ------------------------------------------------------------------
const h265Bad = key => { const e=h265Memo.get(key); return !!(e&&Date.now()-e.t<H265_TTL&&e.bad); };
const noteH265 = (key,bad) => { if (key) h265Memo.set(key,{bad:!!bad,t:Date.now()}); };
function tsParseVideoCodec(b) {
  try {
    const nPkts=Math.min(Math.floor(b.length/188),140);
    const pmtPids=new Set();
    let has={h264:false,h265:false,audio:false};
    const sections=[];
    for (let i=0;i<nPkts;i++) {
      const o=i*188;
      if (b[o]!==0x47) continue;
      const afc=(b[o+3]>>4)&0x3;
      if (afc===0||afc===2) continue;
      if ((b[o+1]&0x40)!==0x40) continue;
      let p=o+4;
      if (afc===3) p+=1+b[p];
      if (p>=o+188) continue;
      p+=1+b[p];
      if (p+8>o+188) continue;
      const pid=((b[o+1]&0x1f)<<8)|b[o+2];
      const secLen=((b[p+1]&0x0f)<<8)|b[p+2];
      if (pid===0) {
        const end=Math.min(p+3+Math.max(0,secLen-4),o+188);
        for (let q=p+8;q+4<=end;q+=4) {
          const prog=(b[q]<<8)|b[q+1];
          const pmt=((b[q+2]&0x1f)<<8)|b[q+3];
          if (prog!==0&&pmt) pmtPids.add(pmt);
        }
      } else sections.push({pid,o:p,end:Math.min(p+3+Math.max(0,secLen-4),o+188)});
    }
    for (const sec of sections) {
      if (!pmtPids.has(sec.pid)) continue;
      let c=sec.o+3+2+1+1+1+2;
      if (c+2>sec.end) continue;
      const pil=((b[c]&0x0f)<<8)|b[c+1];
      c+=2+pil;
      while (c+5<=sec.end) {
        const st=b[c];
        const esLen=((b[c+3]&0x0f)<<8)|b[c+4];
        if (st===0x1b) has.h264=true;
        else if (st===0x24) has.h265=true;
        else if (st===0x0f||st===0x11) has.audio=true;
        c+=5+esLen;
      }
    }
    if (has.h264&&has.h265) return 'both';
    if (has.h264) return 'h264';
    if (has.h265) return 'h265';
    return 'unknown';
  } catch (e) { return 'unknown'; }
}
function masterCodecVerdict(txt) {
  const lines=String(txt).split(/\r?\n/);
  let video=0,avc=0,hevc=0,declared=0,audioGroups=0;
  for (const raw of lines) {
    const line=raw.trim();
    if (line.startsWith('#EXT-X-MEDIA')&&/TYPE=AUDIO/i.test(line)) audioGroups++;
    if (!line.startsWith('#EXT-X-STREAM-INF')) continue;
    const cx=(line.match(/CODECS="([^"]+)"/)||[])[1]||'';
    const isAudioOnly = !/RESOLUTION=/.test(line) && !/(avc|hevc|hvc|vp09|av01)/i.test(cx);
    if (isAudioOnly) continue;
    video++;
    if (cx) declared++;
    if (/(hevc|hvc1|hev1|h265|dvh)/i.test(cx)) hevc++;
    else if (/avc1|avc3/i.test(cx)) avc++;
  }
  return { video,avc,hevc,declared,audioGroups,
    onlyHevc:(declared>0&&video>0&&avc===0&&hevc>0) };
}
async function probeH265(slug,prov,absUrl,ctx) {
  if (!slug||!prov||!absUrl) return;
  const key=slug+'|'+prov;
  const e=h265Memo.get(key);
  if (e&&Date.now()-e.t<H265_TTL) return;
  noteH265(key,false);
  try {
    const ref=(ctx&&ctx.ref)||'https://thedaddy.li/';
    const h=getBrowserHeaders(ref,slug+'|'+prov);
    const o=ctx&&ctx.origin; if (o) h['Origin']=o;
    if (/newkso|ksohls/i.test(absUrl)) { h['Referer']='https://www.newkso.ru/'; h['Origin']='https://www.newkso.ru'; }
    else if (ref.includes('thedaddy')||ref.includes('dembed')) { h['Referer']='https://dembed.st/'; h['Origin']='https://dembed.st'; }
    h['Range']='bytes=0-32767';
    const r=await fetchT(absUrl+(absUrl.includes('?')?'&':'?')+'_p265=1',{headers:h},7000);
    if (!r.ok) return;
    const ab=await r.arrayBuffer();
    const codec=tsParseVideoCodec(new Uint8Array(ab.slice(0,131072)));
    if (codec==='h265'||codec==='both') { noteH265(key,true); segStat.hevcBlock++; }
  } catch (e) {}
}
// --- CACHE -----------------------------------------------------------------
function segCacheKey(abs) {
  const qi=abs.indexOf('?');
  if (qi<0) return abs;
  const base=abs.slice(0,qi); const keep=[];
  for (const kv of abs.slice(qi+1).split('&')) {
    const name=(kv.split('=')[0]||'').toLowerCase();
    if (name==='_t'||name==='_b'||name==='_p265'||name==='_bt'||name==='_codec') continue;
    keep.push(kv); }
  const q=keep.length?'?'+keep.join('&'):'';
  return base+q+'#k'+strHash(base+q).toString(36);
}
function plBust(url) {
  if (/[?&]_b=\d+/.test(url)) return url;
  const b = Math.floor(Date.now()/PL_BUST_MS)*PL_BUST_MS;
  return url+(url.includes('?')?'&':'?')+'_b='+b;
}
const CF_NO_CACHE_PL = () => ({ cf:{cacheTtl:0,cacheEverything:false} });
async function fetchPlaylistSmart(url,headers,timeoutMs) {
  const host=String(url).split('/')[2]||'';
  const banned=noBustHosts.get(host)||0;
  if (Date.now()-banned>NO_BUST_TTL) {
    const r=await fetchT(plBust(url),Object.assign({headers},CF_NO_CACHE_PL()),timeoutMs);
    if (r.status===403||r.status===400) noBustHosts.set(host,Date.now());
    else return r; }
  return await fetchT(url,Object.assign({headers},CF_NO_CACHE_PL()),timeoutMs);
}
function fetchUpstreamPl(key,url,headers,timeoutMs) {
  const now=Date.now();
  const e=plFetchCache.get(key);
  if (e&&e.txt&&now-e.t<PLAYLIST_FRESH_MS) return Promise.resolve(e.txt);
  if (e&&e.inflight) return e.inflight;
  const prevTxt = e&&e.txt ? e.txt : null;
  const p=(async () => {
    const r=await fetchPlaylistSmart(url,headers,timeoutMs);
    const txt=r.ok?await r.text():'';
    if (!txt.includes('#EXTM3U')) throw new Error('upstream '+r.status);
    return txt; })();
  plFetchCache.set(key,{t:now,inflight:p});
  return p.then(txt => { plFetchCache.set(key,{t:Date.now(),txt,inflight:null}); return txt; })
    .catch(err => {
      plFetchCache.delete(key);
      if (prevTxt) return prevTxt;
      throw err;
    }); }
function withSegSingleFlight(key,fn) {
  const e=segInflight.get(key);
  if (e&&e.p&&!e.done&&Date.now()-e.t<25000) {
    segStat.joined++;
    return e.p.then(()=>fn(), ()=>fn());
  }
  const entry={p:null,done:false,t:Date.now()};
  const p=fn();
  entry.p=p;
  segInflight.set(key,entry);
  const fin=()=>{ entry.done=true;
    const cur=segInflight.get(key); if(cur===entry) segInflight.delete(key); };
  p.then(fin,fin);
  return p;
}
function isVideoCt(ct) { ct=String(ct||'').toLowerCase(); return /mpegurl|mp2t|mp4|octet-stream|video\//.test(ct)&&!/html|json|xml/.test(ct); }
function validateSegment(b) {
  if (!b || b.length < 188) return { ok:false, reason:'too small' };
  if (b[0] !== 0x47) return { ok:false, reason:'no sync byte' };
  let syncHits=0, checked=0;
  const max=Math.min(Math.floor(b.length/188), 12);
  for (let i=0;i<max;i++) { checked++; if (b[i*188]===0x47) syncHits++; }
  if (checked>=4 && syncHits < Math.ceil(checked*0.60))
    return { ok:false, reason:'sync misaligned '+syncHits+'/'+checked };
  return { ok:true, reason:'ok' };
}
function stripHevc(url) {
  let s = String(url||'');
  s = s.replace(/\/hevc\//i,'/').replace(/\/h265\//i,'/');
  const collapse = u => u.replace(/([^:])\/{2,}/g,'$1/');
  const qi=s.indexOf('?');
  if (qi<0) return collapse(s);
  const base=collapse(s.slice(0,qi));
  const keep=[];
  for (const kv of s.slice(qi+1).split('&')) {
    const eq=kv.indexOf('=');
    const name=(eq>=0?kv.slice(0,eq):kv).toLowerCase();
    const val=eq>=0?kv.slice(eq+1):'';
    if (name==='codec' && /^(h265|hevc|hvc1|hev1)$/i.test(val)) continue;
    if (name==='hevc') continue;
    keep.push(kv);
  }
  return keep.length ? base+'?'+keep.join('&') : base;
}
async function fetchSegmentWithCache(target,h,range,opts) {
  const skipApi=opts&&opts.skipApiCache;
  const skipCf=opts&&opts.skipCfCache;
  const ch=opts&&opts.ch, prov=opts&&opts.prov;
  const to=(opts&&opts.timeoutMs)||SEG_TIMEOUT;
  const fzKey=(ch||'')+'|'+(prov||'');
  const fz=freezeDetected.get(fzKey);
  const skipForFreeze = fz&&(Date.now()-fz<FREEZE_TTL);
  const key=segCacheKey(target);
  if (SEGCACHE&&!range&&!skipApi&&!skipForFreeze) { try {
      const hit=await SEGCACHE.match(key);
      if (hit) { segStat.apiHits++;
        const hh={ 'content-type':hit.headers.get('content-type')||'video/mp2t',
          'cache-control':'no-cache, no-store, must-revalidate','pragma':'no-cache','expires':'0',
          'access-control-allow-origin':'*' };
        const cl=hit.headers.get('x-content-length'); if (cl) hh['content-length']=cl;
        return { resp:new Response(hit.body,{status:200,headers:hh}), fromCache:'api' };
      }
    } catch (e) {}
  }
  const cfOpt=(skipCf||skipForFreeze)?{cacheTtl:0,cacheEverything:false}
    :(range?{cacheTtl:0}:{cacheTtl:SEG_CACHE_TTL,cacheEverything:true});
  let r; const t0=Date.now();
  try { r=await fetchT(target,{headers:h,cf:cfOpt},to); }
  catch (e) { segStat.timeouts++; throw e; }
  const ms=Date.now()-t0;
  if (r.status===200) { segStat.origin++; noteSegLatency(ch,prov,ms); }
  const ct=r.headers.get('content-type')||'';
  if (r.status===200 && !range && isVideoCt(ct)) {
    const clh=parseInt(r.headers.get('content-length')||'0',10);
    if (clh && clh>SEG_BUFFER_MAX) {
      segStat.bigStream++;
      return { resp:r, fromCache:'origin-big' };
    }
    try {
      const buf=await r.arrayBuffer();
      segStat.buffered++;
      if (SEGCACHE&&!skipCf&&!skipForFreeze) {
        try {
          const stored=new Response(buf,{ headers:{
            'content-type':ct||'video/mp2t',
            'cache-control':'public, max-age='+SEG_API_TTL,
            'x-content-length':String(buf.byteLength) } });
          bg(() => SEGCACHE.put(key,stored));
        } catch (e) {}
      }
      return { resp:new Response(buf,{status:200,headers:{'content-type':ct||'video/mp2t'}}),
               fromCache:'buffered', buf };
    } catch (e) { return { resp:r, fromCache:'origin' }; }
  }
  return { resp:r, fromCache:(skipApi||skipForFreeze)?'origin-fresh':'origin' };
}
async function emitPlaylist(ck,slug,prov,txt,baseUrl,ctx) {
  const p=parseMediaPl(txt);
  if (p.isMaster) {
    const v=masterCodecVerdict(txt);
    if (v.onlyHevc) { noteH265(slug+'|'+prov,true); segStat.hevcBlock++; }
  }
  let published = [];
  if (!p.isMaster && p.segs.length) {
    checkFreshOrThrow(slug+'|'+prov,p.upSeq,p.upTarget,prov,slug);
    const durs=p.segs.map(s=>s.dur||p.upTarget);
    noteSegDur(slug,prov,durs);
    const plan=pickWindow(durs,prov,slug,ctx&&ctx.forceSegs,ctx&&ctx.wide);
    published = p.segs.slice(-plan.count);
  }
  if (!p.isMaster) noteSrcLag(slug+'|'+prov,srcLagOf(p));
  const out=rewriteAny(txt,baseUrl,Object.assign({},ctx,{stateKey:slug+'|'+prov}));
  if (published.length) {
    const first=published[0];
    const rest=published.slice(1);
    try { bg(() => warmSeg(absSegUrl(first.url,baseUrl),ctx)); } catch (e) {}
    for (const s of rest) {
      try { bg(() => warmSeg(absSegUrl(s.url,baseUrl),ctx)); } catch (e) {}
    }
    try {
      const last=published[published.length-1];
      const next1=predictNextSeg(last.url,baseUrl);
      if (next1) bg(() => warmSeg(next1,ctx));
    } catch (e) {}
    try { bg(() => probeH265(slug,prov,absSegUrl(published[published.length-1].url,baseUrl),ctx)); } catch (e) {}
  }
  plCacheSet(ck,out);
  if (ctx&&ctx.winKey) lastWin.set(ctx.winKey,{prov,t:Date.now()});
  return R(out,200,HLS_NO_CACHE());
}
function predictNextSeg(lastUrl,baseUrl) {
  const abs = absSegUrl(lastUrl,baseUrl);
  const m = abs.match(/^(.*[\/\-_.])(\d{1,9})(\.[a-zA-Z][a-zA-Z0-9]*)(\?.*)?$/);
  if (!m) return null;
  const prefix=m[1], numStr=m[2], ext=m[3]||'', qs=m[4]||'';
  const next = (parseInt(numStr,10)+1).toString().padStart(numStr.length,'0');
  return prefix+next+ext+qs;
}
async function warmSeg(abs,ctx,force) {
  if (!force && !subFree(1)) return;
  subSpend(1);
  const ref=(ctx&&ctx.ref)||'https://thedaddy.li/';
  const ch=(ctx&&ctx.ch)||'', prov=(ctx&&ctx.prov)||'';
  const h=getBrowserHeaders(ref,ch+'|'+prov);
  const o=ctx&&ctx.origin; if (o) h['Origin']=o;
  if (/newkso|ksohls/i.test(abs)) { h['Referer']='https://www.newkso.ru/'; h['Origin']='https://www.newkso.ru'; }
  else if (ref.includes('thedaddy')||ref.includes('dembed')) { h['Referer']='https://dembed.st/'; h['Origin']='https://dembed.st'; }
  try {
    await withSegSingleFlight(segCacheKey(abs)+'|r1',
      () => fetchSegmentWithCache(abs,h,null,{ch,prov,timeoutMs:SEG_TIMEOUT}));
  } catch (e) {}
}
// --- HEARTBEAT / WARM ------------------------------------------------------
const HEARTBEAT_MS=5*60*1000;
let lastHeartbeat=0;
function heartbeat() {
  const now=Date.now();
  if (now-lastHeartbeat<HEARTBEAT_MS) return;
  lastHeartbeat=now; warmNext(4,20);
}
const WARM_BATCH=2;
let warmCursor=0, lastWarm=0;
function warmNext(n,reserve) {
  const avail=Math.max(0,SUB_BUDGET-(reserve||0));
  const n2=Math.min(n,Math.floor(avail/6));
  if (!n2) return;
  if (Date.now()-lastWarm<10000) return;
  lastWarm=Date.now(); subSpend(n2*6);
  const jobs=[];
  for (let i=0;i<n2&&i<CHANNELS.length;i++) {
    const c=CHANNELS[(warmCursor+i)%CHANNELS.length];
    jobs.push((async () => {
      try { if (c.ntv) await ntvToken(c.ntv,c.slug); } catch (e) {}
      try { if (c.daddy) await daddyResolve(c.daddy,c.slug); } catch (e) {}
      try { if (c.vavoo||c.vid6||c.vid7) await vavooResolveDual(c.slug,c.vavoo,c.vid6,c.vid7); } catch (e) {}
    })()); }
  warmCursor=(warmCursor+n2)%CHANNELS.length;
  const p=Promise.all(jobs).catch(() => {});
  if (MODULE_CTX) { try { MODULE_CTX.waitUntil(p); } catch (e) {} }
  return p; }
async function preWarmProv(p,c) {
  if (!subFree(6)) return;
  subSpend(4); try {
    if (p==='ntv'&&c.ntv) await ntvToken(c.ntv,c.slug);
    else if (p==='vavoo'&&(c.vavoo||c.vid6||c.vid7)) await vavooResolveDual(c.slug,c.vavoo,c.vid6,c.vid7);
    else if (p==='daddy'&&c.daddy) await daddyResolve(c.daddy,c.slug);
  } catch (e) {}
}
// --- PROVIDER NTV ----------------------------------------------------------
const NTV_API='https://chat.cfbu247.sbs/api/resolve-dlstream/';
async function ntvToken(id,slug) {
  const now=Date.now()/1000;
  const c=tokenCache.get(id);
  if (c&&c.exp-now>NTV_REFRESH_MARGIN) return c;
  if (c && c.exp-now>0 && c.exp-now<60) {
    bg(() => ntvTokenRefresh(id,slug).catch(()=>{}));
    return c;
  }
  return ntvTokenRefresh(id,slug);
}
// v10.55: retry su 503 (server NTV temporaneamente giù)
async function ntvTokenRefresh(id,slug) {
  const now=Date.now()/1000;
  if (tokenCache.size>MAX_TOKEN_CACHE) {
    const ks=Array.from(tokenCache.keys());
    for (let i=0;i<ks.length-MAX_TOKEN_CACHE;i++) tokenCache.delete(ks[i]);
  }
  ntvStats.resolve++;
  let lastErr='';
  for (let attempt=0;attempt<2;attempt++) {
    try {
      const r=await fetchT(NTV_API+id,{headers:getBrowserHeaders('https://tvnow247.today/',(slug||'')+'|ntv')},10000);
      if (r.status===503 && attempt===0) {
        log('ntv 503 retry '+id);
        await new Promise(res=>setTimeout(res,800));
        continue;
      }
      if (r.status===401 || r.status===403 || r.status===429) {
        ntvStats.err++; throw new Error('ntv transient '+r.status);
      }
      if (!r.ok) { ntvStats.err++; cbRecordFail(slug,'ntv'); throw new Error('ntv api '+r.status); }
      const j=await r.json().catch(() => null);
      const m3u8=j&&(j.m3u8||j.proxyPlaylistUrl||j.proxyPlayerUrl);
      if (!m3u8) { ntvStats.err++; cbRecordFail(slug,'ntv'); throw new Error('ntv senza m3u8'); }
      let exp=+(String(m3u8).match(/[?&]e=(\d+)/)||[])[1]||(now+3600);
      if (exp-now < 120) exp = now + 120;
      const entry={m3u8,exp,ref:(j&&j.referer)||'https://tvnow247.today/'};
      tokenCache.set(id,entry); cbClear(slug,'ntv');
      return entry;
    } catch(e) {
      if (attempt===1) throw e;
      lastErr=e.message;
    }
  }
  ntvStats.err++; cbRecordFail(slug,'ntv');
  throw new Error(lastErr||'ntv api KO');
}
async function ntvPlaylist(id,slug) {
  let tk=await ntvToken(id,slug);
  const H=() => getBrowserHeaders(tk.ref,(slug||'')+'|ntv');
  let txt;
  try { txt=await fetchUpstreamPl('ntv|'+id,tk.m3u8,H(),8000); }
  catch (e) {
    tokenCache.delete(id); ntvStats.refresh++;
    tk=await ntvToken(id,slug);
    txt=await fetchUpstreamPl('ntv|'+id+'|r',tk.m3u8,H(),8000);
  }
  return { txt, ref:tk.ref, base:tk.m3u8 };
}
// --- PROVIDER DADDY --------------------------------------------------------
const DADDY_WORKING_TTL = 5 * 60 * 1000;
function fetchD(url,opt,ms) {
  if (DADDY_FETCHES >= DADDY_FETCH_MAX || SUB_BUDGET < 10) throw new Error('daddy: budget subrequest esaurito');
  DADDY_FETCHES++; SUB_BUDGET = Math.max(0, SUB_BUDGET - 1);
  return fetchT(url,opt,ms); }
function dlhdCleanHtml(html) {
  return String(html)
    .replace(/window\[['"][A-Za-z0-9]{8,24}['"]\]\s*=\s*['"][^'"]{500,}['"]/g, '')
    .replace(/<script[^>]*>[^<]*aclib\.run[^<]*<\/script>/gi, ''); }
const dlhdOriginOf = u => { const m=String(u||'').match(/^https?:\/\/[^/]+/); return m?m[0]:''; };
function dlhdAbsUrl(src,base) {
  if (src.startsWith('//')) return 'https:'+src;
  if (/^https?:/i.test(src)) return src;
  if (src.startsWith('/')) return dlhdOriginOf(base)+src;
  return base.replace(/[^/]*$/,'')+src.replace(/^\.\//,'');
}
function dlhdIframes(html) {
  const out=[];
  for (const m of String(html).matchAll(/<iframe[^>]*>/gi)) {
    const tag=m[0];
    const src=(tag.match(/src=["']([^"']+)["']/i)||[])[1];
    if (!src) continue;
    if (/google|facebook|twitter|histats|doubleclick|adcash|aclib|googlesyndication|amazon-adsystem|criteo|outbrain|taboola|scorecard|adnxs|rubicon|pubmatic|openx|smartadserver|adservice|propellerads|adsterra|popads|zedo|recaptcha|\/ads\/|\bad\b/i.test(src)) continue;
    const fid=(tag.match(/id=["']([^"']+)["']/i)||[])[1]||'';
    const fcls=(tag.match(/class=["']([^"']+)["']/i)||[])[1]||'';
    out.push({src,fid,fcls});
  }
  return out.filter(f=>f.fid==='thatframe')
    .concat(out.filter(f=>f.fid!=='thatframe'&&/video/i.test(f.fcls)),
            out.filter(f=>f.fid!=='thatframe'&&!/video/i.test(f.fcls)));
}
function econfigDecode(b64) {
  try {
    let raw; try { raw=atob(b64); } catch(e) { return null; }
    const size=Math.ceil(raw.length/4);
    const parts=['','','','']; const ORDER=[2,0,3,1];
    for (let i=0;i<4;i++) {
      const chunk=raw.slice(i*size,(i+1)*size);
      let dec; try { dec=atob(chunk.slice(0,3)+chunk.slice(4)); } catch(e) { return null; }
      parts[ORDER[i]]=dec;
    }
    const bin=parts.join('');
    const bytes=new Uint8Array(bin.length);
    for (let i=0;i<bin.length;i++) bytes[i]=bin.charCodeAt(i)&255;
    const cfg=JSON.parse(new TextDecoder().decode(bytes));
    if (cfg&&(cfg.stream_url||cfg.stream_url_nop2p))
      return (cfg.p2p===false||cfg.url_nop2p)?(cfg.stream_url_nop2p||cfg.stream_url):(cfg.stream_url||cfg.stream_url_nop2p);
    return null;
  } catch (e) { return null; }
}
function xorDecodeScript(html) {
  const m=String(html).match(/var\s+\w+=\[([0-9,\s]+)\]\s*,\s*\w+=(\d+)\s*,\s*\w+=(\d+)/);
  if (!m) return null;
  const nums=m[1].split(',').map(n=>parseInt(n.trim(),10)).filter(n=>!isNaN(n));
  if (nums.length<200) return null;
  const xor=parseInt(m[2],10), sub=parseInt(m[3],10);
  let s='';
  for (const n of nums) s+=String.fromCharCode((((n^xor)-sub)+256)&255);
  return s;
}
async function dlhdVerify(url,h) {
  try {
    const r=await fetchD(url,{headers:h,cf:{cacheTtl:0,cacheEverything:false}},6000);
    if (!r.ok) return null;
    const t=await r.text();
    return t.includes('#EXTM3U')?t:null;
  } catch (e) { return null; }
}
async function dlhdTokenMint(edge,channelSlug,ticket,embOrigin) {
  try {
    let tu=edge.replace(/\/$/,'')+'/api/playlist-token?slug='+encodeURIComponent(channelSlug);
    if (ticket) tu+='&tk='+encodeURIComponent(ticket);
    const r=await fetchD(tu,{headers:{'User-Agent':uaFor('daddy'),'Accept':'*/*','Origin':embOrigin,'Referer':embOrigin+'/'}},6000);
    if (!r.ok) return null;
    const t=await r.text();
    let tk=null;
    try { const j=JSON.parse(t); tk=j.token||j.tk||j.key||null; } catch(e) { tk=t.trim(); }
    return (tk&&tk.length<600)?tk:null;
  } catch (e) { return null; }
}
async function dlhdChain(html,pageUrl,id,depth) {
  html=dlhdCleanHtml(html);
  const embOrigin=dlhdOriginOf(pageUrl);
  const hp=() => getBrowserHeaders(pageUrl,(id||'')+'|daddy');
  const wref={ref:pageUrl,origin:embOrigin};
  const dc=String(html).match(/data-config=["']([^"']+)["']/);
  if (dc) {
    try {
      const cu=dlhdAbsUrl(dc[1],pageUrl);
      const cr=await fetchD(cu,{headers:hp(),cf:{cacheTtl:0,cacheEverything:false}},6000);
      if (cr.ok) {
        const cj=await cr.json().catch(() => null);
        const srcs=(cj&&Array.isArray(cj.sources))?cj.sources:[];
        for (const s of srcs.slice(0,3)) {
          if (typeof s!=='string'||s.indexOf('.m3u8')<0) continue;
          const u=dlhdAbsUrl(s,pageUrl);
          if (await dlhdVerify(u,hp())) return Object.assign({url:u},wref);
        }
      }
    } catch (e) {}
  }
  const src=String(html).match(/const\s+SRC\s*=\s*["']([^"']+\.m3u8[^"']*)["']/);
  const edge=String(html).match(/const\s+EDGE\s*=\s*["']([^"']+)["']/);
  const chan=String(html).match(/const\s+CHANNEL\s*=\s*["']([^"'\s]+)["']/);
  if (src&&edge&&chan) {
    try {
      if (dlhdOriginOf(src[1])===dlhdOriginOf(edge[1])) {
        const ticket=(String(html).match(/const\s+TICKET\s*=\s*["']([^"']+)["']/)||[])[1];
        const tk=await dlhdTokenMint(edge[1],chan[1],ticket,embOrigin);
        const sep=src[1].includes('?')?'&':'?';
        if (tk) {
          for (const pn of ['token','tk']) {
            const u=src[1]+sep+pn+'='+encodeURIComponent(tk);
            if (await dlhdVerify(u,hp())) return Object.assign({url:u},wref);
          }
        }
        if (await dlhdVerify(src[1],hp())) return Object.assign({url:src[1]},wref);
      }
    } catch (e) {}
  }
  const ec=String(html).match(/window\._econfig\s*=\s*["']([^"']+)["']/);
  if (ec) {
    const u=econfigDecode(ec[1]);
    if (u&&await dlhdVerify(u,hp())) return Object.assign({url:u},wref);
  }
  const dec=xorDecodeScript(html);
  if (dec) {
    const link=dec.match(/loadStreamUrl\(\s*["']([^"']+)/)||dec.match(/"ticketUrl"\s*:\s*"([^"]+)/);
    if (link) {
      try {
        const tu=dlhdAbsUrl(link[1].replace(/\\\//g,'/'),pageUrl);
        const token=tu.split('?')[0].replace(/\/+$/,'').split('/').pop();
        const tr=await fetchD(tu,{headers:hp()},6000);
        if (tr.ok) {
          const b=new Uint8Array(await tr.arrayBuffer());
          if (b.length>2&&token) {
            const seed=b[0]; let su='';
            for (let i=1;i<b.length;i++) su+=String.fromCharCode(b[i]^token.charCodeAt((i-1)%token.length)^((seed+i-1)&255));
            if (/^https?:\/\//.test(su)&&su.includes('.m3u8')&&await dlhdVerify(su,hp()))
              return Object.assign({url:su},wref);
          }
        }
      } catch (e) {}
    }
  }
  const ab=String(html).match(/atob\(["']([A-Za-z0-9+/=]+)["']\)/);
  if (ab) {
    try {
      const u=atob(ab[1]);
      if (/^https?:\/\//.test(u)&&u.includes('.m3u8')&&await dlhdVerify(u,hp()))
        return Object.assign({url:u},wref);
    } catch (e) {}
  }
  let tried=0;
  for (const m of String(html).matchAll(/https?:\/\/[^"'\s\\]+\.m3u8[^"'\s\\]*/g)) {
    if (tried>=2) break;
    tried++;
    if (await dlhdVerify(m[0],hp())) return Object.assign({url:m[0]},wref);
  }
  const frs=dlhdIframes(html);
  for (const f of frs) {
    const abs=dlhdAbsUrl(f.src,pageUrl);
    if (/premiumtv/i.test(abs)) {
      try {
        const parent=abs.split('/premiumtv')[0];
        const lr=await fetchD(parent+'/server_lookup.php?channel_id='+id,{headers:hp()},6000);
        if (lr.ok) {
          const j=await lr.json().catch(() => null);
          const sk=j&&(j.server_key||j.key);
          if (sk) {
            const su='https://'+sk+'new.iosplayer.ru/'+sk+'/'+id+'/mono.m3u8';
            const hi={ 'User-Agent':uaFor((id||'')+'|daddy'),'Accept':'*/*',
              'Referer':IOSPLAYER_REF,'Origin':'https://ilovetoplay.xyz' };
            if (await dlhdVerify(su,hi)) return {url:su,ref:IOSPLAYER_REF,origin:'https://ilovetoplay.xyz'};
          }
        }
      } catch (e) {}
    }
  }
  if (depth>0) {
    for (const f of frs.slice(0,3)) {
      const abs=dlhdAbsUrl(f.src,pageUrl);
      if (!/^https?:/i.test(abs)) continue;
      try {
        const ir=await fetchD(abs,{headers:getNavHeaders(pageUrl,(id||'')+'|daddy'),cf:{cacheTtl:0,cacheEverything:false}},7000);
        if (!ir.ok) continue;
        const ihtml=await ir.text();
        const w=await dlhdChain(ihtml,abs,id,depth-1);
        if (w) return w;
      } catch (e) {}
    }
  }
  return null; }
// ─── Daddy provider (continua) ──────────────────────────────────────────

async function daddyResolveWatch(id, env) {
  const bases = ['https://watch.thedaddy.top', 'https://watch.thedaddy.li', 'https://watch.dembed.st'];
  for (const base of bases) {
    try {
      const r = await fetchT(base + '/channel/' + id + '.php', { headers: getBrowserHeaders() }, 4000);
      if (!r.ok) continue;
      const html = await r.text();
      const m = extractMasterFromPlayer(html);
      if (m) return { url: m, headers: getBrowserHeaders(), via: 'watch:' + base };
    } catch (e) { continue; }
  }
  return null;
}

function extractMasterFromPlayer(html) {
  if (!html) return null;
  // iframe src
  let m = html.match(/<iframe[^>]+src=["']([^"']+)["']/i);
  if (m && m[1].includes('.m3u8')) return m[1];
  // file: "https://...m3u8"
  m = html.match(/file\s*:\s*["']([^"']+\.m3u8[^"']*)["']/i);
  if (m) return m[1];
  // source src
  m = html.match(/<source[^>]+src=["']([^"']+\.m3u8[^"']*)["']/i);
  if (m) return m[1];
  // direct m3u8 in script
  m = html.match(/(https?:\/\/[^"'\s]+\.m3u8[^"'\s]*)/i);
  if (m) return m[1];
  return null;
}

async function daddyPlayersResolve(id, env) {
  const players = [
    'https://v2.sportsonline.pro/channels/it/',
    'https://v1.sportsonline.pro/channels/it/',
    'https://stream.crichd.vip/update/',
    'https://emb.daddylivehd.sx/stream/'
  ];
  for (const p of players.slice(0, 2)) {
    try {
      const u = p + (p.includes('crichd') ? id + '.php' : id + '.html');
      const r = await fetchT(u, { headers: getBrowserHeaders() }, 4000);
      if (!r.ok) continue;
      const html = await r.text();
      const m = extractMasterFromPlayer(html);
      if (m) return { url: m, headers: getBrowserHeaders(), via: 'player:' + p };
    } catch (e) { continue; }
  }
  return null;
}

async function daddyResolveDirect(id, env) {
  const edges = DADDY_EDGE_IDS || {};
  const edgeUrl = edges[id];
  if (edgeUrl) {
    try {
      const r = await fetchT(edgeUrl, { headers: getBrowserHeaders() }, 5000);
      if (r.ok) {
        const txt = await r.text();
        const m = txt.match(/(https?:\/\/[^"'\s]+\.m3u8[^"'\s]*)/);
        if (m) return { url: m[1], headers: getBrowserHeaders(), via: 'edge-direct' };
      }
    } catch (e) {}
  }
  return null;
}

async function daddyResolve(id, env, isWarm) {
  if (DADDY_BUDGET <= 0 && !isWarm) {
    log('daddy: budget esaurito per ' + id);
    return null;
  }
  DADDY_BUDGET--;
  const t0 = Date.now();
  try {
    // 1. watch pages
    let r = await daddyResolveWatch(id, env);
    if (r) { log('daddy: resolved ' + id + ' via ' + r.via + ' in ' + (Date.now() - t0) + 'ms'); return r; }
    // 2. players
    r = await daddyPlayersResolve(id, env);
    if (r) { log('daddy: resolved ' + id + ' via ' + r.via + ' in ' + (Date.now() - t0) + 'ms'); return r; }
    // 3. direct edge
    r = await daddyResolveDirect(id, env);
    if (r) { log('daddy: resolved ' + id + ' via ' + r.via + ' in ' + (Date.now() - t0) + 'ms'); return r; }
    log('daddy: NON RISOLTO ' + id + ' in ' + (Date.now() - t0) + 'ms');
    return null;
  } catch (e) {
    log('daddy: errore resolve ' + id + ': ' + e.message);
    return null;
  }
}

function daddyRefOf(channel) {
  return channel.daddy || '';
}

function getBrowserHeaders() {
  return {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.5',
    'Referer': 'https://watch.thedaddy.top/'
  };
}

function getNavHeaders(referer) {
  return {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
    'Referer': referer || 'https://watch.thedaddy.top/'
  };
}

// ─── VAVOO provider ─────────────────────────────────────────────────────

const VAVOO_MIRRORS = [
  'https://vavoo.to',
  'https://vavoo.tv',
  'https://vavoo.eu'
];

const VAVOO_SOURCES = [
  'https://vavoo.to/iptv',
  'https://vavoo.to/live',
  'https://vavoo.to/channels'
];

let VAVOO_MAP_CACHE = null;
let VAVOO_MAP_TIME = 0;

async function ensureVavooMap() {
  if (VAVOO_MAP_CACHE && Date.now() - VAVOO_MAP_TIME < 3600000) return VAVOO_MAP_CACHE;
  for (const mirror of VAVOO_MIRRORS) {
    try {
      const r = await fetchT(mirror + '/live/vavoo-channels.json', { headers: getBrowserHeaders() }, 5000);
      if (!r.ok) continue;
      const json = await r.json();
      if (Array.isArray(json) && json.length > 0) {
        VAVOO_MAP_CACHE = json;
        VAVOO_MAP_TIME = Date.now();
        log('vavoo: map caricata da ' + mirror + ' (' + json.length + ' canali)');
        return json;
      }
    } catch (e) { continue; }
  }
  log('vavoo: map non caricata');
  return [];
}

function vavooMapFind(query) {
  if (!VAVOO_MAP_CACHE) return null;
  const q = (query || '').toLowerCase().trim();
  return VAVOO_MAP_CACHE.find(c => {
    const n = (c.name || c.Name || '').toLowerCase();
    return n === q || n.includes(q) || q.includes(n);
  }) || null;
}

function vavooHeaders(ref) {
  return {
    'User-Agent': 'VAVOO/2.0 (Android; 13)',
    'Accept': '*/*',
    'Referer': ref || 'https://vavoo.to/'
  };
}

async function vavooResolveId(query) {
  const entry = vavooMapFind(query);
  if (!entry) return null;
  const url = entry.url || entry.Url || entry.link || '';
  if (!url) return null;
  return { url, headers: vavooHeaders(), via: 'vavoo-map' };
}

async function vavooLiveFind(query) {
  for (const mirror of VAVOO_MIRRORS) {
    try {
      const r = await fetchT(mirror + '/live/' + encodeURIComponent(query), { headers: vavooHeaders() }, 5000);
      if (!r.ok) continue;
      const txt = await r.text();
      const m = txt.match(/(https?:\/\/[^"'\s]+\.m3u8[^"'\s]*)/);
      if (m) return { url: m[1], headers: vavooHeaders(), via: 'vavoo-live:' + mirror };
    } catch (e) { continue; }
  }
  return null;
}

const VAVOO_HOST_DEFAULT = 'vavoo.to';

function vavooFixIpUrl(url) {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (!u.hostname || u.hostname === 'localhost') return null;
    return url;
  } catch (e) { return null; }
}

async function tryVavooId(query) {
  return await vavooResolveId(query);
}

async function vavooResolveDual(query) {
  let r = await vavooResolveId(query);
  if (r && r.url) {
    const fixed = vavooFixIpUrl(r.url);
    if (fixed) return { ...r, url: fixed };
    return r;
  }
  r = await vavooLiveFind(query);
  if (r && r.url) {
    const fixed = vavooFixIpUrl(r.url);
    if (fixed) return { ...r, url: fixed };
    return r;
  }
  return null;
}

async function vavooResolve(query) {
  return await vavooResolveDual(query);
}

// ─── Route /live ────────────────────────────────────────────────────────

async function live(u, env, ctx) {
  const slug = u.searchParams.get('id') || '';
  const channel = CHANNELS.find(c => c.slug === slug);
  if (!channel) return R('Canale non trovato: ' + slug, 404, TXT());

  const provider = u.searchParams.get('p') || '';
  log('live: ' + slug + ' provider=' + (provider || 'auto') + ' channel=' + (channel.name || slug));

  // Provider Room: decide qual provider usare
  const providers = [];
  if (channel.daddy) providers.push({ name: 'daddy', id: channel.daddy, prio: 1 });
  if (channel.vavoo) providers.push({ name: 'vavoo', id: channel.vavoo, prio: 2 });
  if (channel.ntv) providers.push({ name: 'ntv', id: channel.ntv, prio: 3 });

  // Se specificato provider
  if (provider && provider !== 'auto') {
    const p = providers.find(x => x.name === provider);
    if (!p) return R('Provider non disponibile: ' + provider, 404, TXT());
    providers.length = 0;
    providers.push(p);
  }

  // Ordina per priorità
  providers.sort((a, b) => a.prio - b.prio);

  const errors = [];
  for (const p of providers) {
    try {
      let resolved = null;
      if (p.name === 'daddy') {
        resolved = await daddyResolve(p.id, env);
      } else if (p.name === 'vavoo') {
        resolved = await vavooResolve(p.id);
      } else if (p.name === 'ntv') {
        resolved = await ntvResolve(p.id, slug);
      }

      if (!resolved || !resolved.url) {
        errors.push(p.name + ': NON RISOLTO');
        continue;
      }

      log('live: ' + slug + ' resolved via ' + resolved.via);
      return await emitPlaylist(resolved.url, resolved.headers, u, env, ctx, slug);
    } catch (e) {
      errors.push(p.name + ': ' + e.message);
      log('live: errore ' + p.name + ' per ' + slug + ': ' + e.message);
    }
  }

  return R('Nessun provider disponibile per ' + slug + '\n\nErrori:\n' + errors.join('\n'), 503, TXT());
}

async function ntvResolve(id, slug) {
  const token = await ntvToken(id, slug);
  if (!token) return null;
  try {
    const r = await fetchT('https://chat.cfbu247.sbs/api/resolve-dlstream/?id=' + id + '&token=' + token, {
      headers: { 'User-Agent': 'TVNOW-CF/1.0', 'Authorization': 'Bearer ' + token }
    }, 5000);
    if (!r.ok) return null;
    const json = await r.json();
    const url = json.url || json.stream || json.m3u8 || '';
    if (!url) return null;
    return { url, headers: { 'User-Agent': 'TVNOW-CF/1.0' }, via: 'ntv' };
  } catch (e) {
    return null;
  }
}

// ─── HLS rewriting ──────────────────────────────────────────────────────

async function rewriteAny(text, url, u, env, ctx, slug) {
  if (text.includes('#EXTINF')) return await rewriteMediaPl(text, url, u, env, ctx, slug);
  if (text.includes('#EXT-X-STREAM-INF')) return await rewriteMaster(text, url, u, env, ctx, slug);
  return text;
}

function parseMediaPl(text) {
  const lines = text.split('\n').map(l => l.trim()).filter(l => l.length > 0);
  const segments = [];
  const header = [];
  let i = 0;
  // header (M3U, TARGETDURATION, VERSION, etc.)
  while (i < lines.length && (lines[i].startsWith('#EXT') && !lines[i].startsWith('#EXTINF'))) {
    header.push(lines[i]);
    i++;
  }
  // segments
  while (i < lines.length) {
    if (lines[i].startsWith('#EXTINF')) {
      const info = lines[i];
      const urlLine = lines[i + 1] || '';
      segments.push({ info, url: urlLine.startsWith('#') ? '' : urlLine });
      i += urlLine.startsWith('#') ? 1 : 2;
    } else {
      i++;
    }
  }
  return { header, segments };
}

function pickWindow(segments, windowSize) {
  if (segments.length <= windowSize) return segments;
  return segments.slice(-windowSize);
}

function absSegUrl(segUrl, baseUrl) {
  if (!segUrl) return '';
  try { return new URL(segUrl, baseUrl).toString(); } catch (e) { return segUrl; }
}

function proxUrl(absoluteUrl, slug) {
  return '/seg?u=' + encodeURIComponent(absoluteUrl) + (slug ? '&id=' + encodeURIComponent(slug) : '');
}

async function rewriteMaster(text, baseUrl, u, env, ctx, slug) {
  const lines = text.split('\n');
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith('#EXT-X-STREAM-INF')) {
      out.push(line);
      const nextLine = lines[i + 1] || '';
      const abs = absSegUrl(nextLine.trim(), baseUrl);
      out.push(proxUrl(abs, slug));
      i++;
    } else {
      out.push(line);
    }
  }
  return out.join('\n');
}

async function rewriteMediaPl(text, baseUrl, u, env, ctx, slug) {
  const { header, segments } = parseMediaPl(text);
  const window = pickWindow(segments, 6);
  const out = ['#EXTM3U'];
  out.push(...header);
  for (const seg of window) {
    out.push(seg.info);
    const abs = absSegUrl(seg.url, baseUrl);
    out.push(proxUrl(abs, slug));
    if (seg.url && !seg.url.includes('.ts') && !seg.url.includes('.m4s')) {
      // warm key segment
      warmSeg(abs);
    }
  }
  return out.join('\n');
}

async function emitPlaylist(url, headers, u, env, ctx, slug) {
  const t0 = Date.now();
  try {
    const r = await fetchT(url, { headers: headers || getBrowserHeaders() }, 8000);
    if (!r.ok) {
      log('emitPlaylist: HTTP ' + r.status + ' per ' + slug);
      return R('Upstream HTTP ' + r.status, 502, TXT());
    }
    const text = await r.text();
    const rewritten = await rewriteAny(text, url, u, env, ctx, slug);
    const elapsed = Date.now() - t0;
    log('emitPlaylist: ' + slug + ' in ' + elapsed + 'ms (' + text.length + ' bytes)');
    return R(rewritten, 200, HLS_NO_CACHE());
  } catch (e) {
    log('emitPlaylist: errore ' + slug + ': ' + e.message);
    return R('Errore upstream: ' + e.message, 502, TXT());
  }
}

// ─── Route /seg ─────────────────────────────────────────────────────────

async function seg(u, env, ctx) {
  const segUrl = u.searchParams.get('u') || '';
  const slug = u.searchParams.get('id') || '';
  if (!segUrl) return R('Parametro u mancante', 400, TXT());

  try {
    const headers = getBrowserHeaders();
    if (slug) {
      const channel = CHANNELS.find(c => c.slug === slug);
      if (channel) headers.Referer = 'https://watch.thedaddy.top/';
    }

    const r = await fetchT(segUrl, { headers }, 10000);
    if (!r.ok) {
      log('seg: HTTP ' + r.status + ' per ' + (slug || segUrl.substring(0, 80)));
      return R('Segment HTTP ' + r.status, r.status, HLS_NO_CACHE());
    }

    const body = await r.arrayBuffer();
    const ct = r.headers.get('Content-Type') || 'video/mp2t';
    log('seg: ' + (slug || 'unknown') + ' ' + body.byteLength + ' bytes in OK');
    return new Response(body, {
      status: 200,
      headers: {
        'Content-Type': ct,
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-store, no-cache, must-revalidate',
        'Pragma': 'no-cache'
      }
    });
  } catch (e) {
    log('seg: errore ' + e.message);
    return R('Errore segment: ' + e.message, 502, TXT());
  }
}

// ─── Diagnostics ────────────────────────────────────────────────────────

async function resolveForDiag(slug) {
  const channel = CHANNELS.find(c => c.slug === slug);
  if (!channel) return { error: 'Canale non trovato: ' + slug };
  const out = { slug, name: channel.name, providers: {} };

  if (channel.daddy) {
    try {
      const r = await daddyResolve(channel.daddy, null);
      out.providers.daddy = r ? { url: r.url, via: r.via } : null;
    } catch (e) { out.providers.daddy = { error: e.message }; }
  }
  if (channel.vavoo) {
    try {
      const r = await vavooResolve(channel.vavoo);
      out.providers.vavoo = r ? { url: r.url, via: r.via } : null;
    } catch (e) { out.providers.vavoo = { error: e.message }; }
  }
  if (channel.ntv) {
    try {
      const r = await ntvResolve(channel.ntv, slug);
      out.providers.ntv = r ? { url: r.url, via: r.via } : null;
    } catch (e) { out.providers.ntv = { error: e.message }; }
  }
  return out;
}

async function why(u, env, ctx) {
  const slug = u.searchParams.get('id') || 'rai-1';
  const diag = await resolveForDiag(slug);
  return R(JSON.stringify(diag, null, 2), 200, TXT());
}

async function byteTest(u, env, ctx) {
  const url = u.searchParams.get('u');
  if (!url) return R('Parametro u mancante', 400, TXT());
  try {
    const t0 = Date.now();
    const r = await fetchT(url, { headers: getBrowserHeaders() }, 8000);
    const elapsed = Date.now() - t0;
    if (!r.ok) return R('HTTP ' + r.status + ' in ' + elapsed + 'ms', 200, TXT());
    const body = await r.arrayBuffer();
    return R('HTTP ' + r.status + ' | ' + body.byteLength + ' bytes | ' + elapsed + 'ms | Content-Type: ' + (r.headers.get('Content-Type') || 'n/a'), 200, TXT());
  } catch (e) {
    return R('Errore: ' + e.message, 200, TXT());
  }
}

async function freezeTest(u, env, ctx) {
  const url = u.searchParams.get('u');
  if (!url) return R('Parametro u mancante', 400, TXT());
  const results = [];
  for (let i = 0; i < 5; i++) {
    try {
      const t0 = Date.now();
      const r = await fetchT(url, { headers: getBrowserHeaders() }, 5000);
      const elapsed = Date.now() - t0;
      const body = await r.arrayBuffer();
      results.push('Try ' + (i + 1) + ': HTTP ' + r.status + ' | ' + body.byteLength + ' bytes | ' + elapsed + 'ms');
    } catch (e) {
      results.push('Try ' + (i + 1) + ': ERRORE ' + e.message);
    }
    await new Promise(r => setTimeout(r, 1000));
  }
  return R(results.join('\n'), 200, TXT());
}

async function codecOne(u, env, ctx) {
  const url = u.searchParams.get('u');
  if (!url) return R('Parametro u mancante', 400, TXT());
  try {
    const r = await fetchT(url, { headers: getBrowserHeaders() }, 5000);
    const text = await r.text();
    const hasH265 = text.includes('hvc1') || text.includes('hev1') || text.includes('HEVC') || text.includes('h265');
    const hasH264 = text.includes('avc1') || text.includes('H264') || text.includes('h264');
    return R('Codec: ' + (hasH265 ? 'H265' : '') + (hasH264 ? ' H264' : '') + (hasH265 || hasH264 ? '' : 'Sconosciuto'), 200, TXT());
  } catch (e) {
    return R('Errore: ' + e.message, 200, TXT());
  }
}

async function codecScan(u, env, ctx) {
  const slug = u.searchParams.get('id') || '';
  const channel = CHANNELS.find(c => c.slug === slug);
  if (!channel) return R('Canale non trovato', 404, TXT());
  const results = [];
  for (const [pname, pid] of [['daddy', channel.daddy], ['vavoo', channel.vavoo], ['ntv', channel.ntv]]) {
    if (!pid) continue;
    try {
      let resolved = null;
      if (pname === 'daddy') resolved = await daddyResolve(pid, null);
      else if (pname === 'vavoo') resolved = await vavooResolve(pid);
      else if (pname === 'ntv') resolved = await ntvResolve(pid, slug);
      if (!resolved) { results.push(pname + ': NON RISOLTO'); continue; }
      const r = await fetchT(resolved.url, { headers: resolved.headers || getBrowserHeaders() }, 5000);
      const text = await r.text();
      const hasH265 = text.includes('hvc1') || text.includes('hev1') || text.includes('HEVC') || text.includes('h265');
      const hasH264 = text.includes('avc1') || text.includes('H264') || text.includes('h264');
      results.push(pname + ': ' + (hasH265 ? 'H265' : '') + (hasH264 ? ' H264' : '') + (hasH265 || hasH264 ? '' : 'Sconosciuto'));
    } catch (e) { results.push(pname + ': ERRORE ' + e.message); }
  }
  return R(results.join('\n'), 200, TXT());
}

async function player(u, env, ctx) {
  return R('TVNOW-CF Player\n\nUsa /live?id=<slug> per guardare un canale.', 200, TXT());
}

async function segtest(u, env, ctx) {
  const url = u.searchParams.get('u');
  if (!url) return R('Parametro u mancante', 400, TXT());
  try {
    const t0 = Date.now();
    const r = await fetchT(url, { headers: getBrowserHeaders() }, 8000);
    const elapsed = Date.now() - t0;
    const body = await r.arrayBuffer();
    const ct = r.headers.get('Content-Type') || 'n/a';
    return R('HTTP ' + r.status + ' | ' + body.byteLength + ' bytes | ' + elapsed + 'ms | ' + ct + ' | ' + (body.byteLength > 1000 ? 'VALID' : 'TOO SMALL'), 200, TXT());
  } catch (e) {
    return R('Errore: ' + e.message, 200, TXT());
  }
}

async function checkseg(u, env, ctx) {
  const slug = u.searchParams.get('id') || '';
  const channel = CHANNELS.find(c => c.slug === slug);
  if (!channel) return R('Canale non trovato', 404, TXT());
  const results = [];
  for (const [pname, pid] of [['daddy', channel.daddy], ['vavoo', channel.vavoo], ['ntv', channel.ntv]]) {
    if (!pid) continue;
    const r = await checksegOne(pname, pid, slug);
    results.push(pname + ': ' + r);
  }
  return R(results.join('\n'), 200, TXT());
}

async function checksegOne(pname, pid, slug) {
  try {
    let resolved = null;
    if (pname === 'daddy') resolved = await daddyResolve(pid, null);
    else if (pname === 'vavoo') resolved = await vavooResolve(pid);
    else if (pname === 'ntv') resolved = await ntvResolve(pid, slug);
    if (!resolved) return 'NON RISOLTO';
    // fetch master
    const master = await fetchT(resolved.url, { headers: resolved.headers || getBrowserHeaders() }, 5000);
    if (!master.ok) return 'Master HTTP ' + master.status;
    const text = await master.text();
    // find first segment
    const segMatch = text.match(/(https?:\/\/[^\s#]+\.ts[^\s]*)/m) || text.match(/^(?!#)([^\s]+)/m);
    if (!segMatch) return 'Nessun segmento trovato';
    const segUrl = absSegUrl(segMatch[1], resolved.url);
    const t0 = Date.now();
    const segR = await fetchT(segUrl, { headers: resolved.headers || getBrowserHeaders() }, 8000);
    const elapsed = Date.now() - t0;
    const body = await segR.arrayBuffer();
    return 'HTTP ' + segR.status + ' | ' + body.byteLength + ' bytes | ' + elapsed + 'ms | ' + (body.byteLength > 1000 ? 'VALID' : 'TOO SMALL');
  } catch (e) {
    return 'ERRORE ' + e.message;
  }
}

// ─── Warm (versione ridotta v10.55) ─────────────────────────────────────

async function warm() {
  const t0 = Date.now();
  let ok = 0, err = 0;
  const MAX_WARM = 12;
  let budget = MAX_WARM;

  // Daddy: solo 2 canali chiave (max 4 fetch: 2 resolve × 2 fetch interni)
  for (const id of ['869', '877']) {
    if (budget <= 2) break;
    budget -= 2;
    try { await daddyResolve(id, null, true); ok++; } catch (e) { err++; }
  }

  // NTV: solo 2 token (max 2 fetch)
  for (const c of CHANNELS.filter(c => c.ntv).slice(0, 2)) {
    if (budget <= 0) break;
    budget--;
    try { await ntvToken(c.ntv, c.slug); ok++; } catch (e) { err++; }
  }

  // Vavoo: map (max 1 fetch)
  try { await ensureVavooMap(); } catch (e) {}

  const msg = 'WARM ok=' + ok + ' err=' + err + ' usato=' + (MAX_WARM - budget) + '/' + MAX_WARM + ' (' + (Date.now() - t0) + 'ms)';
  log(msg);
  return R(msg, 200, TXT());
}

// ─── Probe / vmap / diag / debug / uso ─────────────────────────────────

async function probe(u, env, ctx) {
  const url = u.searchParams.get('u');
  if (!url) return R('Parametro u mancante', 400, TXT());
  try {
    const t0 = Date.now();
    const r = await fetchT(url, { headers: getBrowserHeaders() }, 5000);
    const elapsed = Date.now() - t0;
    const text = await r.text().catch(() => '');
    return R('URL: ' + url + '\nHTTP: ' + r.status + '\nTime: ' + elapsed + 'ms\nContent-Type: ' + (r.headers.get('Content-Type') || 'n/a') + '\nBody length: ' + text.length + '\nPreview: ' + text.substring(0, 500), 200, TXT());
  } catch (e) {
    return R('Errore: ' + e.message, 200, TXT());
  }
}

async function vmap(u, env, ctx) {
  const json = await ensureVavooMap();
  return R(JSON.stringify(json, null, 2), 200, TXT());
}

async function diag(u, env, ctx) {
  const slug = u.searchParams.get('id') || '';
  const diagResult = await resolveForDiag(slug);
  return R(JSON.stringify(diagResult, null, 2), 200, TXT());
}

async function debug(u, env, ctx) {
  const out = {
    version: VER,
    channels: CHANNELS.length,
    daddyBudget: DADDY_BUDGET,
    vavooMap: VAVOO_MAP_CACHE ? VAVOO_MAP_CACHE.length : 0,
    vavooMapAge: VAVOO_MAP_CACHE ? Math.round((Date.now() - VAVOO_MAP_TIME) / 1000) + 's' : 'none',
    adaptive: ADAPTIVE_STATE
  };
  return R(JSON.stringify(out, null, 2), 200, TXT());
}

async function uso(u, env, ctx) {
  return R(
    'TVNOW-CF ' + VER + '\n\n' +
    'Endpoints:\n' +
    '  /live?id=<slug>           - Playlist HLS (auto provider)\n' +
    '  /live?id=<slug>&p=<name>  - Playlist HLS (provider specifico: daddy|vavoo|ntv)\n' +
    '  /seg?u=<url>&id=<slug>    - Segmento video\n' +
    '  /healthcheck              - Stato upstream\n' +
    '  /warm                     - Pre-warm canali\n' +
    '  /why?id=<slug>            - Debug resolve\n' +
    '  /checkseg?id=<slug>       - Test segmenti\n' +
    '  /codecscan?id=<slug>      - Scansione codec\n' +
    '  /debug                    - Stato interno\n' +
    '  /vmap                     - Mappa Vavoo\n' +
    '  /probe?u=<url>            - Probe URL\n' +
    '  /diag?id=<slug>           - Diagnostica completa\n' +
    '  /byteTest?u=<url>         - Test byte\n' +
    '  /freezeTest?u=<url>       - Test freeze\n' +
    '  /segtest?u=<url>          - Test segmento\n' +
    '\nCanali disponibili:\n' +
    CHANNELS.map(c => '  ' + c.slug + ' (' + c.name + ')').join('\n'),
    200, TXT()
  );
}

// ─── Healthcheck (nuovo v10.55) ────────────────────────────────────────

async function healthcheck(u, env) {
  const out = { version: VER, timestamp: new Date().toISOString(), tests: [] };
  const t0 = Date.now();

  // Test NTV API
  try {
    const r = await fetchT('https://chat.cfbu247.sbs/api/resolve-dlstream/?id=869', {
      headers: { 'User-Agent': 'TVNOW-CF/1.0' }
    }, 5000);
    out.tests.push({ name: 'NTV API', status: r.status, ok: r.status !== 503, time: Date.now() - t0 });
  } catch (e) {
    out.tests.push({ name: 'NTV API', error: e.message, ok: false });
  }

  // Test Vavoo mirrors (primi 3)
  for (const mirror of VAVOO_MIRRORS.slice(0, 3)) {
    const t1 = Date.now();
    try {
      const r = await fetchT(mirror + '/live/vavoo-channels.json', { headers: getBrowserHeaders() }, 5000);
      out.tests.push({ name: 'Vavoo ' + mirror, status: r.status, ok: r.ok, time: Date.now() - t1 });
    } catch (e) {
      out.tests.push({ name: 'Vavoo ' + mirror, error: e.message, ok: false });
    }
  }

  // Test Daddy watch bases
  for (const base of ['https://watch.thedaddy.top', 'https://watch.thedaddy.li']) {
    const t1 = Date.now();
    try {
      const r = await fetchT(base + '/channel/869.php', { headers: getBrowserHeaders() }, 5000);
      out.tests.push({ name: 'Daddy ' + base, status: r.status, ok: r.ok, time: Date.now() - t1 });
    } catch (e) {
      out.tests.push({ name: 'Daddy ' + base, error: e.message, ok: false });
    }
  }

  // Test Edge relay
  const edges = DADDY_EDGE_IDS || {};
  const firstEdge = Object.values(edges)[0];
  if (firstEdge) {
    const t1 = Date.now();
    try {
      const r = await fetchT(firstEdge, { headers: getBrowserHeaders() }, 5000);
      out.tests.push({ name: 'Edge relay', status: r.status, ok: r.ok, time: Date.now() - t1 });
    } catch (e) {
      out.tests.push({ name: 'Edge relay', error: e.message, ok: false });
    }
  }

  out.totalTime = Date.now() - t0;
  return R(JSON.stringify(out, null, 2), 200, TXT());
}

// ─── Helpers ────────────────────────────────────────────────────────────

function TXT() {
  return { 'Content-Type': 'text/plain; charset=utf-8' };
}

function HLS_NO_CACHE() {
  return {
    'Content-Type': 'application/vnd.apple.mpegurl',
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    'Pragma': 'no-cache',
    'Access-Control-Allow-Origin': '*'
  };
}

function CORS() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': '*'
  };
}

function R(body, status, headers) {
  return new Response(body, {
    status: status || 200,
    headers: headers || TXT()
  });
}

function rawu(u) {
  return u.searchParams.get('u') || '';
}

function grepEp(text, pattern) {
  const m = text.match(pattern);
  return m ? m[1] : null;
}

async function fetchT(url, opts, timeout) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout || 5000);
  try {
    const r = await fetch(url, { ...opts, signal: controller.signal });
    return r;
  } finally {
    clearTimeout(timer);
  }
}

// ─── Router ─────────────────────────────────────────────────────────────

export default {
  async fetch(request, env, ctx) {
    const u = new URL(request.url);
    const path = u.pathname;

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS() });
    }

    switch (path) {
      case '/live': return await live(u, env, ctx);
      case '/seg': return await seg(u, env, ctx);
      case '/healthcheck': return R(await healthcheck(u, env), 200, TXT());
      case '/warm': return await warm();
      case '/why': return await why(u, env, ctx);
      case '/checkseg': return await checkseg(u, env, ctx);
      case '/codecscan': return await codecScan(u, env, ctx);
      case '/codec': return await codecOne(u, env, ctx);
      case '/debug': return await debug(u, env, ctx);
      case '/vmap': return await vmap(u, env, ctx);
      case '/probe': return await probe(u, env, ctx);
      case '/diag': return await diag(u, env, ctx);
      case '/byteTest': return await byteTest(u, env, ctx);
      case '/freezeTest': return await freezeTest(u, env, ctx);
      case '/segtest': return await segtest(u, env, ctx);
      case '/player': return await player(u, env, ctx);
      case '/uso':
      case '/':
        return await uso(u, env, ctx);
      default:
        return R('Endpoint non trovato: ' + path + '\n\nUsa /uso per la lista completa.', 404, TXT());
    }
  }
};
