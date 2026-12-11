// ============================================================================
// TVNOW-CF v10.87 - TRE PROVIDER: NTV, VAVOO, DADDY
//
// v10.87 - DADDY VERO nel browser: /daddy con Accept text/html (o /dp) apre
//    un solo iframe sulla pagina ufficiale del player (thedaddy.li). Il
//    Turnstile gira nel browser dell'utente (misurato l'11 dic 2026: passa da
//    solo, nessun clic) e il player carica. L'iframe diretto su dembed.st NON
//    va: dice "Not allowed to stream". La playlist del worker non basta perche'
//    l'edge chiede un gettone Turnstile che nessun Worker puo' ottenere. I
//    player IPTV (Accept */*) ricevono la playlist come prima.
//
// v10.86 - VAVOO (il fix che conta): il resolve da' http://IP:8008, porta
//    chiusa; lo stesso percorso esiste in HTTPS su
//    <random>.fu8oefd4v2dvlmaarur6crfp.com, che serve tutti i canali. Il
//    sottodominio si impara da un resolve HTTPS (id sonda 3445562519) e da
//    11 canali su 16 si passa a 16 su 16 nei test locali. In piu' l'elenco
//    host accetta tutto il dominio (prima un solo sottodominio, segmenti 403).
//
// v10.85 - VAVOO: se un id risolve ma la playlist non risponde, il provider
//    prova il candidato successivo (vid6 -> vid7 -> mapId) invece di tornare
//    null. Un URL http://IP:porta resta di riserva e si usa solo per ultimo.
//    Misurato l'11 dic 2026: vid6 di Sky Sport 24 dava ECONNREFUSED, vid7
//    rispondeva 200. /debug deve dire: TVNOW-CF v10.85.
//
// v10.84 - Fix mirati ai tre provider dopo la lettura del codice:
//    1) NTV: una sola richiesta di token per canale alla volta (ntvInflight).
//       Prima N player aperti sullo stesso canale facevano N fetch identiche
//       e consumavano il budget subrequest. In piu' 401/403/429 ora passano
//       dal circuit breaker, come gli altri errori.
//    2) VAVOO: i mirror che hanno appena fallito vanno in fondo alla lista
//       (vavooHostDown, 60s). Prima si spendevano 2 fetch per ogni canale su
//       un mirror morto, sempre nello stesso ordine.
//    3) DADDY: tolto il return null per gli id fuori da DADDY_EDGE_IDS; ora
//       si salta solo l'edge e la catena players/JWT si prova lo stesso. Il
//       link candyshop accetta DADY e DADDY. La verifica dell'edge guarda il
//       corpo (#EXTM3U) e non il content-type. La cache scaduta si cancella.
//    /debug deve dire: TVNOW-CF v10.84.
//
// v10.83 - DADDY: IL PLAYER SI APRE IN UNA SCHEDA NUOVA
// Deploy: https://resolvers.simone-scorrano-2011.workers.dev
//
// v10.83 - Perche' il player di Daddy moriva appena aperto (misurato in un
//    browser vero l'11 dic 2026): /dd caricava il player dentro DUE iframe
//    annidati (nostra pagina -> thedaddy.li -> dembed.st). Il player chiedeva
//    https://edge.wedd48c.top/api/playlist-token e riceveva 403 senza
//    intestazione CORS; quel gettone contiene l'IP di chi guarda, e dentro
//    due iframe il browser blocca anche i cookie di terze parti. Cosi' il
//    player si spegneva subito. Ora /dd non usa piu' iframe: il nome del
//    canale apre la pagina ufficiale del player in una scheda nuova (dove il
//    player sta come per un visitatore normale), e i numeri 1-6 aprono gli
//    altri 6 player. /debug deve dire: TVNOW-CF v10.83.
//
// v10.82 - La v10.81 (hls.js sul flusso del worker) restava a 0:00: i
//    segmenti NTV sono corrotti (fotogrammi grigi, H.264 rotto). Torno al
//    player ufficiale in un solo iframe (dembed.st), senza
//    referrerpolicy=no-referrer, con Ricarica e i 6 player.
//
// v10.81 - Il player nell'iframe partiva e si fermava. Ora /dd suona il
//    flusso del worker (/live?ch=slug) in un <video> con hls.js, che
//    ricarica da solo. I 6 player ufficiali sono link in una nuova scheda.
//
// v10.80 - Pagina /dd (11 dic 2026):
//    Daddy blocca il worker (403 su ogni hop che serve video), ma non il
//    browser dell'utente. Quindi /dd elenca i 27 canali Daddy e carica il
//    player ufficiale (thedaddy.li) dentro un iframe, con 6 player di
//    riserva e il link "nuova scheda". La playlist /daddy resta com'e'.
//    /debug deve dire: TVNOW-CF v10.80. Cambiata solo questa pagina.
//
// v10.78 - Test live della v10.77 (10 dic 2026):
//    1) I 4 relay della v10.77 sono MORTI: codetabs 521, allorigins 403,
//       corsproxy.org ora e' hide.mn (landing page), jina 429 dall'IP del
//       worker. Sostituiti da una lista nuova, testata oggi.
//       UNICO che restituisce il contenuto vero: proxy.cors.dev (senza
//       chiave, 600 req/min, risposte fino a 6 MiB). Formato: si mette
//       https://proxy.cors.dev/ davanti all'URL.
//    2) Budget relay: max 1 relay per richiesta, max 3 per invocazione e
//       solo con SUB_BUDGET >= 15. Cosi' NTV non esaurisce piu' le
//       subrequest (errore visto in v10.77).
//    3) Verificato che Daddy non e' bloccato per IP: la pagina xstream.st
//       si scarica (668 KB, anche via cors.dev) e il link candyshop da'
//       404 da ogni IP (diretto, cors.dev, jina). File assente sul server.
//       Quindi ?p=daddy ora ripiega su NTV invece di dare errore, e mette
//       il header x-tvnow-fallback: ntv.
//    4) Verificato che NTV serve TUTTI i canali, anche quelli con solo
//       daddy (sky-cinema-*, sky-calcio-25x, sky-serie): playlist 200 e
//       segmento 200 video/mp2t.
//
// v10.77 - Relay gratuiti (IP alternativo) + Daddy candy + finestra 6 segmenti
//
// v10.66 - Rive rimosso completamente su richiesta (test, helper crypto,
//    whitelist). Nuovo obiettivo: ondemand.st/livetv (famiglia DamiTV,
//    mirror OnDemand) con molti canali Italy. La pagina e' un unico HTML
//    da ~845KB con JS offuscato inline (solo hls.min.js e mpegts.min.js
//    esterni), anti-devtools lato client; la griglia Italy e' nell'SSR e
//    gli endpoint sono nella string table offuscata. /test?name=ondemand
//    auto: pagina -> grepping locale (papi/api/m3u8/token/Italy/href/url/
//    string table) -> probe GET; POST /papi/hls-token ritorna 404 (il path
//    esatto va trovato nella string table). NTV/Vavoo/Daddy/Famelack
//    invariati (v10.63/64).
//
// v10.64 - Test live v10.63: NTV OK e NIENTE piu' DISCONTINUITY (dump pulito),
//    famelack OK (master 4 varianti tutte avc). /test matchora: search e
//    schedule OK ma play API 403 {"ready":false,"reason":"pass"} su tutte le
//    origini e matchora.to morta (DNS 1016). Causa trovata nell'estrattore
//    EasyProxy: la play API vuole il parametro pp (il "pass") che si estrae
//    dalla pagina embed /embed/channel/<id> (referer https://htsport.me/),
//    e il primo tentativo va su /api/cast (token 6 ore). L'host dello stream
//    va poi sostituito con il RELAY letto dall'embed (default
//    edge.matchora.pro) per bypassare i 451. Fix: catena completa nel /test
//    (embed -> CH/FX/PP/RELAY -> cast -> play -> relay) e whitelist
//    + edge.matchora.pro.
//
// v10.63 - Diagnosi live 7 dic (why/dump/debug su dazn-1, sky-sport-24,
//    tennis):
//    1) NTV FUNZIONA (playlist 200, seg h264 fluido) MA ogni rinnovo token
//       cambia l'URL base (token nella query) -> rewriteMediaPl vedeva
//       "base cambiata" e messa #EXT-X-DISCONTINUITY IN TESTA ad ogni poll:
//       il player resettava il decoder in continuazione (canale che non
//       "si vede"). Fix: il confronto base ignora la query (origin+path):
//       niente piu' DISCONT sui soli rinnovi token; resta quella vera
//       dell'upstream (s.disc) e quella da cambio path reale.
//    2) Vavoo: il resolve torna http://IP:8008 dietro Cloudflare che risponde
//       "error code: 1003" (direct IP access not allowed, 403 in 1ms). Non
//       fixabile da Worker (Host header non impostabile). Provider tenuto a
//       costo minimo (1 resolve + 1 tentativo playlist).
//    3) Daddy: catena players OK meccanicamente ma TUTTI i provider
//       upstream 403ano il worker (romponalis 403, edge.wedd48c 403, JWT
//       newkso storicamente 403) e DADDY_FETCH_MAX=12 si esauriva nella
//       catena players PRIMA del JWT. Fix: MAX=18 e riserva 5 fetch per il
//       JWT (salta players se budget < 5).
//    4) FAMELACK promosso a PROVIDER REALE per Eurosport 1/2 IT (URL diretti
//       r.eu.cdn-redge.media verificati ripetutamente: H264, senza referer).
//    5) /test matchora: play API sulle 3 origini (matchora.st/to/pro) con
//       polling 2s sul warming, pairing canale+evento dalla schedule.
//
// v10.60 - Daddy: catena REINTEGRATA (edge relay + daddyResolveDirect con
//    players + JWT). La v10.59 semplificata non trovava nulla.
// v10.61 - Vavoo: pattern player piu' larghi, ref del mirror salvato in
//    cache, UA browser sulle playlist vavoo.
// v10.62 - Daddy: log espliciti in fetchD; niente blocco per fail recente;
//    hostAllowed accetta IP numerici (Vavoo IP dinamici).
// v10.59 - Daddy semplificato; rimosso vavooGoodHost (proxy HTTPS morto);
//    IP Vavoo diretti; piu' budget per NTV.
//
// EREDITA DA v10.46: ProviderRoom (stanza esclusiva), awaitFirst RIMOSSO,
//    STALE_FACTOR 4, runway 0, SWR 2s, CB cooldown 3s, FREEZE_TTL 20s.
// EREDITA DA v10.41: no DISCONTINUITY su poll normali, buffer unico, no clamp.
// ============================================================================
let MODULE_CTX = null; let SUB_BUDGET = 45; let DADDY_FETCHES = 0;  // 45 sotto il limite reale CF di 50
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
    SUB_BUDGET = 45; DADDY_FETCHES = 0; relayStat.calls = 0; relayStat.ok = 0; relayStat.ko = 0;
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
        case '/daddy': {
          // v10.87: nel BROWSER il player di Daddy gioca davvero (iframe singolo).
          // I player IPTV (Accept: */*) ricevono la playlist come prima.
          const acc = String(req.headers.get('accept') || '');
          if (!u.searchParams.get('raw') && acc.indexOf('text/html') >= 0) return await daddyEmbed(u);
          return await live(u, P, env, 'daddy'); }
        case '/dp': return await daddyEmbed(u);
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
        case '/test':  return await testEp(u, env);
        case '/debug': return R(debug(), 200, TXT());
        case '/px':    return R(await pxEp(u), 200, TXT());
        case '/damitv': return await damitvEp(u);
        case '/dd':    return await daddyPageEp(u);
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
const VER = 'TVNOW-CF v10.87';
const DADDY_EDGE_BASE = 'https://edge.wedd48c.top';
const DADDY_EDGE_BASES = [
  'https://edge.wedd48c.top',
  'https://dembed.st',
  'https://thedaddy.li',
  'https://thedaddy.pk',
  'https://daddylive.app'
];
const DADDY_WATCH_BASES = [
  'https://thedaddy.pk',
  'https://thedaddy.li',
  'https://daddylive.app',
  'https://dembed.st'
];
const DADDY_EDGE_IDS = ['869','461','870','576','462','875','460','577','575','574','877','878','879','871','872','873','860','861','862','859','864','865','867','868','863','880'];
const DADDY_EDGE_FAIL_TTL = 15 * 1000;
const DADDY_WATCH_TTL = 3 * 60 * 1000;
const IOSPLAYER_REF = 'https://ilovetoplay.xyz/';
const DADDY_FETCH_MAX = 18;  // v10.63: era 12, la catena players lo esauriva PRIMA del JWT (log 7 dic); riserva 5 per il JWT
const DADDY_JWT_URL = 'https://www.newkso.ru/premiumtv/daddyhd.php';
const DADDY_JWT_REF = 'https://dlstreams.top/';
const DADDY_LOOKUP_URL = 'https://chevy.newkso.ru/server_lookup';
const DADDY_STREAM_REF = 'https://www.newkso.ru/';
const DADDY_STREAM_DOMAINS = ['newkso.ru', 'enviromentalanimal.horse', 'soyspace.cyou'];
const DADDY_KNOWN_SERVERS = ['ddy6', 'zeko', 'wind', 'dokko1', 'nfs', 'wiki', 'x4'];
const daddyEdgeWorking = new Map();
const FREEZE_TTL = 20 * 1000;
const PROV_CFG = {
  // v10.76: segsMin 2 -> 6. Con 2 segmenti (8s) i player non riempiono il
  // buffer: playlist 200 ma schermo nero (verificato live su NTV).
  ntv:      { runwayBase: 0, runwayMin: 1, segsMin: 6, plFresh: 300, plStale: 2000 },
  vavoo:    { runwayBase: 0, runwayMin: 1, segsMin: 6, plFresh: 300, plStale: 2000 },
  daddy:    { runwayBase: 0, runwayMin: 1, segsMin: 6, plFresh: 300, plStale: 2000 },
  famelack: { runwayBase: 0, runwayMin: 1, segsMin: 6, plFresh: 300, plStale: 2000 }
};
const HOST_WHITELIST = [
  'cfbu247.sbs','tvnow247.today',
  'vavoo.to','geil.to','geil.app','geil.win','kool.to','kool.ws','vavoo.net',
  'huhu.to','oha.to','voltop.net',
  // v10.85: Vavoo cambia sottodominio a ogni sessione (per es. ysahwcw3awufuoc,
  // 7jep2q6xee5pjrv). Prima era in lista un solo sottodominio, quindi i
  // segmenti finivano in 403 "host non consentito". Ora vale tutto il dominio.
  'fu8oefd4v2dvlmaarur6crfp.com',
  'dembed.st','thedaddy.li','thedaddy.pk','dlive.sx','daddylive.app','wedd48c.top','edge.wedd48c.top',
  'xstream.st','candyshop.st',  // v10.76: catena Daddy senza Turnstile
  'r.jina.ai','api.allorigins.win','api.codetabs.com','api.cors.lol','corx.envx.cn',  // relay v10.78
  'proxy.cors.dev',  // v10.78: relay che funziona davvero (senza chiave)
  'iosplayer.ru','ilovetoplay.xyz',
  'newkso.ru','hitsplay.fun','dvalna.ru','enviromentalanimal.horse','soyspace.cyou','dlstreams.top','codepcplay.fun','ksohls.ru','romponalis.st','waterera.net','livelive24.com','assetrage.net','tiestep.top','icelanders.st','epiembeds.online',
  '102.129.186.182','team-tv.co',
  'r.eu.cdn-redge.media','n-2-2.eu.cdn-redge.media',
  'matchora.st','matchora.pro','matchora.to','edge.matchora.pro',  // v10.64: relay matchora
  'screenistream.xyz','popcdn.day','thisnot.business','tim-streams.com','tims-001.servehttp.com',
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
  { slug:'rsi-la-1', name:'RSI La 1', ntv:'', vavoo:'rsi la 1', daddy:'', tvnow:'', vid6:'2455610203', vid7:'2290395046' },
  { slug:'rsi-la-2', name:'RSI La 2', ntv:'', vavoo:'rsi la 2', daddy:'', tvnow:'', vid6:'3590183307', vid7:'3475299702' },
  { slug:'sky-sport-serie-a', name:'Sky Sport Serie A', ntv:'', vavoo:'sky sport serie a', daddy:'880', tvnow:'', vid6:'2077387085', vid7:'' },
  { slug:'sky-sport-24', name:'Sky Sport 24', ntv:'869', vavoo:'sky sport 24', daddy:'869', tvnow:'', vid6:'2775802255', vid7:'3445562519' },
  { slug:'sky-sport-uno', name:'Sky Sport Uno', ntv:'461', vavoo:'sky sport uno', daddy:'461', tvnow:'', vid6:'210669162', vid7:'3192996672' },
  { slug:'sky-sport-calcio', name:'Sky Sport Calcio', ntv:'870', vavoo:'sky sport calcio', daddy:'870', tvnow:'', vid6:'1665920101', vid7:'449990998' },
  { slug:'sky-sport-tennis', name:'Sky Sport Tennis', ntv:'576', vavoo:'sky sport tennis', daddy:'576', tvnow:'', vid6:'2100771782', vid7:'78546677' },
  { slug:'sky-sport-arena', name:'Sky Sport Arena', ntv:'462', vavoo:'sky sport arena', daddy:'462', tvnow:'', vid6:'3007400791', vid7:'2555960713' },
  { slug:'sky-sport-basket', name:'Sky Sport Basket', ntv:'875', vavoo:'sky sport basket', daddy:'875', tvnow:'', vid6:'2711959620', vid7:'326825326' },
  { slug:'sky-sport-max', name:'Sky Sport Max', ntv:'460', vavoo:'sky sport max', daddy:'460', tvnow:'', vid6:'2066326916', vid7:'' },
  { slug:'sky-sport-f1', name:'Sky Sport F1', ntv:'577', vavoo:'sky sport f1', daddy:'577', tvnow:'', vid6:'4246774056', vid7:'2289038972' },
  { slug:'sky-sport-motogp', name:'Sky Sport MotoGP', ntv:'575', vavoo:'sky sport motogp', daddy:'575', tvnow:'', vid6:'3036316886', vid7:'2090703806' },
  { slug:'sky-sport-golf', name:'Sky Sport Golf', ntv:'574', vavoo:'sky sport golf', daddy:'574', tvnow:'', vid6:'729945219', vid7:'3897711086' },
  { slug:'dazn-1', name:'DAZN 1', ntv:'877', vavoo:'dazn 1', daddy:'877', tvnow:'', vid6:'1376440573', vid7:'2745635299' },
  { slug:'eurosport-1', name:'Eurosport 1', ntv:'878', vavoo:'eurosport 1', daddy:'878', tvnow:'', fame:'eurosport 1', vid6:'3481346857', vid7:'3448075317' },
  { slug:'eurosport-2', name:'Eurosport 2', ntv:'879', vavoo:'eurosport 2', daddy:'879', tvnow:'', fame:'eurosport 2', vid6:'2283887097', vid7:'2317684453' },
  { slug:'sky-calcio-251', name:'Sky Calcio 251', ntv:'871', vavoo:'', daddy:'871', tvnow:'', vid6:'', vid7:'' },
  { slug:'sky-calcio-252', name:'Sky Calcio 252', ntv:'872', vavoo:'', daddy:'872', tvnow:'', vid6:'', vid7:'' },
  { slug:'sky-calcio-253', name:'Sky Calcio 253', ntv:'873', vavoo:'', daddy:'873', tvnow:'', vid6:'', vid7:'' },
  { slug:'sky-cinema-uno', name:'Sky Cinema Uno', ntv:'860', vavoo:'', daddy:'860', tvnow:'', vid6:'2872151911', vid7:'1759625738' },
  { slug:'sky-cinema-action', name:'Sky Cinema Action', ntv:'861', vavoo:'', daddy:'861', tvnow:'', vid6:'3812796171', vid7:'1144128726' },
  { slug:'sky-cinema-comedy', name:'Sky Cinema Comedy', ntv:'862', vavoo:'', daddy:'862', tvnow:'', vid6:'500203271', vid7:'3131104474' },
  { slug:'sky-cinema-collection', name:'Sky Cinema Collection', ntv:'859', vavoo:'', daddy:'859', tvnow:'', vid6:'', vid7:'3525837057' },
  { slug:'sky-cinema-romance', name:'Sky Cinema Romance', ntv:'864', vavoo:'', daddy:'864', tvnow:'', vid6:'2890008905', vid7:'1281264885' },
  { slug:'sky-cinema-family', name:'Sky Cinema Family', ntv:'865', vavoo:'', daddy:'865', tvnow:'', vid6:'415795144', vid7:'3216516117' },
  { slug:'sky-cinema-drama', name:'Sky Cinema Drama', ntv:'867', vavoo:'', daddy:'867', tvnow:'', vid6:'', vid7:'' },
  { slug:'sky-cinema-suspense', name:'Sky Cinema Suspense', ntv:'868', vavoo:'', daddy:'868', tvnow:'', vid6:'1820997555', vid7:'3060043751' },
  { slug:'sky-crime', name:'Sky Crime', ntv:'863', vavoo:'', daddy:'863', tvnow:'', vid6:'', vid7:'' },
  { slug:'sky-serie', name:'Sky Serie', ntv:'880', vavoo:'', daddy:'880', tvnow:'', vid6:'836680112', vid7:'' }
];
const ALIASES = {
  'dazn':'dazn-1','dazn-zona':'dazn-1','zona-dazn':'dazn-1','serie-a':'sky-sport-serie-a',
  'sky-calcio-1':'sky-calcio-251','sky-calcio-2':'sky-calcio-252','sky-calcio-3':'sky-calcio-253',
  'sky-sport-24-ntv':'sky-sport-24','sky-sport-uno-italy':'sky-sport-uno'
};
// v10.63: URL diretti Eurosport IT (verificati ripetutamente, H264, no referer)
const FAMELACK_URLS = {
  'eurosport 1': 'https://r.eu.cdn-redge.media/livehls/oeu/mt/live/eurosport_1_it/live.livx/playlist.m3u8',
  'eurosport 2': 'https://r.eu.cdn-redge.media/livehls/oeu/mt/live/eurosport_2_it/live.livx/playlist.m3u8'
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
    L.push('  '+c.slug.padEnd(24)+' ntv='+String(c.ntv||'-').padEnd(4)+' vavoo='+(c.vavoo||'-').padEnd(18)+' daddy='+(c.daddy||'-').padEnd(4)+(c.fame?' fame=SI':''));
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
    // v10.62: IP numerici (Vavoo li risolve dinamicamente; la Map si perde
    // tra isolate CF -> i /seg fallivano con 403). Solo HTTP plain-IP.
    if (/^\d{1,3}(\.\d{1,3}){3}(:\d+)?$/.test(h)) return true;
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
    const keys = pv?[adaptKey(slug,pv)]:['ntv','vavoo','daddy','famelack'].map(p=>adaptKey(slug,p));
    for (const k of keys) { const a=chAdapt.get(k); if (a) { a.extraSegs=0; a.lastBad=0; a.retries=0; a.fails=0; a.segLat=0; a.latN=0; } }
    L.push('reset: '+keys.join(', '));
    return L.join('\n');
  }
  const keys = q ? ['ntv','vavoo','daddy','famelack'].map(p=>adaptKey(findCh(q)?findCh(q).slug:q,p))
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
// Ogni provider esplicito ha la sua "stanza" isolata. Quando l'utente attiva
// una stanza (es. /daddy), le altre stanze per lo stesso canale vengono
// disattivate. Niente piu' cascade vavoo che ruba il posto a daddy/ntv.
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
  for (const [k,t] of vavooHostDown) if (now-t>VAVOO_HOST_DOWN_MS) vavooHostDown.delete(k);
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
    // v10.42: invalida anche lastWin per questo provider, cosi' il SWR non serve cache stale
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
    // v10.77: se il fetch diretto e' bloccato, la playlist si chiede a un relay
    // pubblico (IP diverso), cosi' il blocco per IP non ferma il canale.
    let r=null;
    try { r=await fetchPlaylistSmart(url,headers,timeoutMs); }
    catch (e) {
      const t=await relayText(url, timeoutMs||7000, 1, /#EXTM3U/);
      if (t && t.includes('#EXTM3U')) { log('relay playlist OK (errore diretto)'); return t; }
      throw e;
    }
    const txt=r.ok?await r.text():'';
    if (!txt.includes('#EXTM3U') && RELAY_RETRY.has(r.status)) {
      const t=await relayText(url, timeoutMs||7000, 1, /#EXTM3U/);
      if (t && t.includes('#EXTM3U')) { log('relay playlist OK (diretto '+r.status+')'); return t; }
    }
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
// PATCH D: buffer unico, cache dal buffer, nessun clone/tee.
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
    // v10.46: awaitFirst sync RIMOSSO. Era la causa degli scatti iniziali
    // (worker attendeva 2.5s il primo segmento prima di rispondere).
    // Ora solo bg warm: la playlist torna subito al player, il primo segmento
    // viene cachato in background. Player fa la prima richiesta /seg e nel
    // frattempo la cache si sta riempiendo.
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
  else if (/cdn-redge\.media/i.test(abs)) { delete h['Referer']; delete h['Origin']; }  // v10.63: famelack senza referer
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
// v10.84: single-flight. Con N giocatori aperti sullo stesso canale partivano
// N fetch identiche verso NTV_API; ora la seconda aspetta la prima.
const ntvInflight=new Map();
async function ntvTokenRefresh(id,slug) {
  const now=Date.now()/1000;
  const c=tokenCache.get(id);
  if (c&&c.exp-now>NTV_REFRESH_MARGIN) return c;
  const run=ntvInflight.get(id);
  if (run) return run;
  const p=ntvRefreshOnce(id,slug).finally(() => { if (ntvInflight.get(id)===p) ntvInflight.delete(id); });
  ntvInflight.set(id,p);
  return p;
}
async function ntvRefreshOnce(id,slug) {
  const now=Date.now()/1000;
  if (tokenCache.size>MAX_TOKEN_CACHE) {
    const ks=Array.from(tokenCache.keys());
    for (let i=0;i<ks.length-MAX_TOKEN_CACHE;i++) tokenCache.delete(ks[i]);
  }
  ntvStats.resolve++;
  const r=await fetchT(NTV_API+id,{headers:getBrowserHeaders('https://tvnow247.today/',(slug||'')+'|ntv')},10000);  // v10.45: 10s
  if (r.status===401 || r.status===403 || r.status===429) {
    ntvStats.err++; cbRecordFail(slug,'ntv'); throw new Error('ntv transient '+r.status);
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
}
async function ntvPlaylist(id,slug) {
  let tk=await ntvToken(id,slug);
  const H=() => getBrowserHeaders(tk.ref,(slug||'')+'|ntv');
  let txt;
  try { txt=await fetchUpstreamPl('ntv|'+id,tk.m3u8,H(),8000); }
  catch (e) {
    tokenCache.delete(id); ntvStats.refresh++;
    tk=await ntvToken(id,slug);
    txt=await fetchUpstreamPl('ntv|'+id+'|r',tk.m3u8,H(),8000);  // v10.45: 8s
  }
  return { txt, ref:tk.ref, base:tk.m3u8 };
}

// --- PROVIDER DADDY --------------------------------------------------------
// v10.49: catena DLHD completa. Strategie in ordine:
//  1) Catena pagina: {base}/embed/stream-<id>.php (poi watch.php) -> iframe
//     thatframe -> estrattori: data-config JSON, const SRC/EDGE/CHANNEL con
//     playlist-token, window._econfig, script XOR con loadStreamUrl/ticketUrl,
//     atob /three/secure/, m3u8 in chiaro verificata, flusso
//     premiumtv -> server_lookup.php -> iosplayer mono.m3u8 (referer
//     ilovetoplay.xyz), iframe annidati (max 2 hop). Ogni URL candidata viene
//     VERIFICATA (risponde #EXTM3U) prima di essere usata.
//  2) Edge relay edge.wedd48c.top/premium<id>/index.m3u8 (fallback storico).
const DADDY_WORKING_TTL = 5 * 60 * 1000;
// v10.50: budget subrequest esplicito (Cloudflare: max 50 fetch/invocazione).
// La catena v10.49 bruciava il budget con pagine shell e iframe pubblicitari.
function fetchD(url,opt,ms) {
  // v10.62: log esplicito per capire perché si ferma
  if (DADDY_FETCHES >= DADDY_FETCH_MAX) {
    log('daddy fetchD: STOP DADDY_FETCH_MAX ('+DADDY_FETCHES+'/'+DADDY_FETCH_MAX+')');
    throw new Error('daddy: budget DADDY_FETCH_MAX esaurito');
  }
  if (SUB_BUDGET < 10) {
    log('daddy fetchD: STOP SUB_BUDGET ('+SUB_BUDGET+')');
    throw new Error('daddy: budget SUB_BUDGET esaurito');
  }
  DADDY_FETCHES++; SUB_BUDGET = Math.max(0, SUB_BUDGET - 1);
  log('daddy fetchD: OK ('+DADDY_FETCHES+'/'+DADDY_FETCH_MAX+', sub='+SUB_BUDGET+') -> '+url.slice(0,80));
  return fetchDRelay(url,opt,ms); }

// --- v10.78: RELAY PUBBLICI (nessun account, nessuna chiave) ----------------
// Il relay chiede la stessa URL da un IP diverso. Serve SOLO per testi:
// pagina HTML, playlist m3u8, JSON. Non per i segmenti video (limite 6 MiB
// e banda). Lista testata il 10 dic 2026 da IP diversi:
//   corsdev   OK (contenuto vero, 600 req/min, 6 MiB)  <-- il principale
//   allorigins KO 403/000   codetabs KO 521   jina 429 (a volte 200)
//   corslol 401 (serve chiave)   corx 401 (serve chiave)
// Restano in lista: se uno torna su, il worker lo usa da solo.
const RELAYS = [
  { n:'corsdev',    t:u=>'https://proxy.cors.dev/'+u, h:{}, max:6*1024*1024 },
  { n:'allorigins', t:u=>'https://api.allorigins.win/raw?url='+encodeURIComponent(u), h:{} },
  { n:'codetabs',   t:u=>'https://api.codetabs.com/v1/proxy/?quest='+encodeURIComponent(u), h:{} },
  { n:'jina',       t:u=>'https://r.jina.ai/'+u, h:{ 'x-respond-with':'text' } },
  { n:'corslol',    t:u=>'https://api.cors.lol/?url='+encodeURIComponent(u), h:{} },
  { n:'corx',       t:u=>'https://corx.envx.cn/fetch?url='+encodeURIComponent(u), h:{} }
];
const relayHealth = new Map();
const RELAY_DOWN_MS = 10*60*1000;
const RELAY_MAX_CALLS = 3;   // per invocazione: non rubare subrequest a NTV
const relayStat = { calls:0, ok:0, ko:0 };
const relayUsable = () => relayStat.calls < RELAY_MAX_CALLS && SUB_BUDGET >= 15;
function relayOk(n) { relayHealth.set(n, { ok:((relayHealth.get(n)||{}).ok||0)+1, ko:0, down:0 }); }
function relayKo(n) {
  const h = relayHealth.get(n) || { ok:0, ko:0, down:0 };
  h.ko = (h.ko||0)+1;
  if (h.ko >= 3) { h.down = Date.now() + RELAY_DOWN_MS; h.ko = 0; }
  relayHealth.set(n, h); }
function relayOrder(max) {
  const now = Date.now();
  const live = RELAYS.filter(r => ((relayHealth.get(r.n)||{}).down||0) < now);
  const list = (live.length ? live : RELAYS).slice().sort((a,b) =>
    ((relayHealth.get(b.n)||{}).ok||0) - ((relayHealth.get(a.n)||{}).ok||0));
  return list.slice(0, max || 2); }
// stati per cui vale la pena riprovare da un altro IP
const RELAY_RETRY = new Set([0, 401, 403, 404, 429, 500, 502, 503, 521, 522, 525, 526]);
// Prova la stessa URL su piu' relay. Ritorna il testo del primo che risponde.
// must: regex che il corpo deve contenere (es. /#EXTM3U/ per le playlist).
async function relayText(url, ms, maxN, must) {
  for (const rl of relayOrder(maxN || 1)) {
    if (!relayUsable()) break;
    relayStat.calls++; SUB_BUDGET = Math.max(0, SUB_BUDGET - 1);
    try {
      const rr = await fetchT(rl.t(url), {
        headers: Object.assign({ 'Accept':'*/*','Accept-Language':'it-IT,it;q=0.9' }, rl.h || {}),
        cf: { cacheTtl:0, cacheEverything:false } }, ms || 7000);
      const raw = rr.ok ? await rr.text() : '';
      const body = raw && rl.max && raw.length > rl.max ? '' : raw;
      const ok = body && body.length > 20 && (!must || must.test(body));
      if (ok) { relayOk(rl.n); relayStat.ok++; log('relay '+rl.n+' OK -> '+url.slice(0,60)); return body; }
      relayKo(rl.n); relayStat.ko++;
      log('relay '+rl.n+' KO '+(rr && rr.status)+' len '+(raw?raw.length:0)+' -> '+url.slice(0,50));
    } catch (e) { relayKo(rl.n); relayStat.ko++; log('relay '+rl.n+' err '+(e && e.message)); }
  }
  return null;
}
async function fetchDRelay(url, opt, ms) {
  let r = null, err = null;
  try { r = await fetchT(url, opt, ms); } catch (e) { err = e; }
  if (r && !RELAY_RETRY.has(r.status)) return r;
  const st = r ? r.status : 0;
  const body = await relayText(url, ms || 8000, 2, null);
  if (body) return new Response(body, { status:200, headers:{ 'content-type':'text/plain; charset=utf-8' } });
  if (r) return r;
  throw err || new Error('fetchD: rete KO (stato '+st+')');
}
// /px: prova tutti i relay dall'IP del worker e dice quali rispondono DAVVERO.
async function pxEp(u) {
  const target = u.searchParams.get('u') || 'https://example.com/';
  const must = u.searchParams.get('m') || '';
  const out = ['PX test v10.78', 'target: ' + target, ''];
  let good = 0;
  for (const rl of RELAYS) {
    const t0 = Date.now();
    try {
      const r = await fetchT(rl.t(target), {
        headers: Object.assign({ 'Accept':'*/*' }, rl.h || {}),
        cf: { cacheTtl:0, cacheEverything:false } }, 12000);
      let body = '';
      if (r.ok) { try { body = await r.text(); } catch (e) { body = ''; } }
      const hit = !!body && (!must || body.indexOf(must) >= 0) && !(rl.max && body.length > rl.max);
      const snip = body ? body.slice(0,40).replace(/\s+/g,' ') : '';
      out.push(rl.n.padEnd(11) + 'HTTP ' + r.status + '  ' + body.length + 'B  ' +
        (Date.now()-t0) + 'ms  ' + (hit ? 'BUONO ' + snip : 'no ' + snip));
      if (hit) good++;
    } catch (e) {
      out.push(rl.n.padEnd(11) + 'ERR ' + (e && e.message) + '  ' + (Date.now()-t0) + 'ms');
    }
  }
  out.push('', 'relay buoni: ' + good + '/' + RELAYS.length);
  out.push('prova un URL tuo: /px?u=<url>  (+ &m=#EXTM3U per le playlist)');
  return out.join('\n');
}
// v10.50: rimuove i blob pubblicitari (Adcash ~660KB) prima del parsing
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
    // v10.50: filtra gli iframe pubblicitari (bruciano subrequest)
    if (/google|facebook|twitter|histats|doubleclick|adcash|aclib|googlesyndication|amazon-adsystem|criteo|outbrain|taboola|scorecard|adnxs|rubicon|pubmatic|openx|smartadserver|adservice|propellerads|adsterra|popads|zedo|recaptcha|\/ads\/|\bad\b/i.test(src)) continue;
    const fid=(tag.match(/id=["']([^"']+)["']/i)||[])[1]||'';
    const fcls=(tag.match(/class=["']([^"']+)["']/i)||[])[1]||'';
    out.push({src,fid,fcls});
  }
  return out.filter(f=>f.fid==='thatframe')
    .concat(out.filter(f=>f.fid!=='thatframe'&&/video/i.test(f.fcls)),
            out.filter(f=>f.fid!=='thatframe'&&!/video/i.test(f.fcls)));
}
// econfig DLHD: base64 -> 4 parti, riordino [2,0,3,1], tolgo il 4o char di
// ogni parte, di nuovo base64 -> JSON con stream_url / stream_url_nop2p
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
// script offuscato: var _gr<N>=[num,...],_mzN=X,_mzN=Y -> chr(((n^X)-Y)&255)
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
  html=dlhdCleanHtml(html);  // v10.50: via il blob ads prima di tutto
  const embOrigin=dlhdOriginOf(pageUrl);
  const hp=() => getBrowserHeaders(pageUrl,(id||'')+'|daddy');
  const wref={ref:pageUrl,origin:embOrigin};
  // 1) data-config JSON (sorgenti dichiarate)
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
  // 2) famiglia dembed: const SRC/EDGE/CHANNEL + token playlist-token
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
  // 3) window._econfig (base64 4 parti)
  const ec=String(html).match(/window\._econfig\s*=\s*["']([^"']+)["']/);
  if (ec) {
    const u=econfigDecode(ec[1]);
    if (u&&await dlhdVerify(u,hp())) return Object.assign({url:u},wref);
  }
  // 4) script XOR -> loadStreamUrl/ticketUrl -> token nel path -> XOR bytes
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
  // 5) daddy3: atob('...') -> m3u8 (three/secure)
  const ab=String(html).match(/atob\(["']([A-Za-z0-9+/=]+)["']\)/);
  if (ab) {
    try {
      const u=atob(ab[1]);
      if (/^https?:\/\//.test(u)&&u.includes('.m3u8')&&await dlhdVerify(u,hp()))
        return Object.assign({url:u},wref);
    } catch (e) {}
  }
  // 6) m3u8 in chiaro nell'HTML (max 2 candidate, sempre verificate)
  let tried=0;
  for (const m of String(html).matchAll(/https?:\/\/[^"'\s\\]+\.m3u8[^"'\s\\]*/g)) {
    if (tried>=2) break;
    tried++;
    if (await dlhdVerify(m[0],hp())) return Object.assign({url:m[0]},wref);
  }
  // 7) flusso premiumtv -> server_lookup.php -> iosplayer mono.m3u8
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
  // 8) iframe annidati (max 2 hop)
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
async function daddyResolveWatch(id, slug) {
  for (const base of DADDY_WATCH_BASES) {
    const pages=[base+'/embed/stream-'+id+'.php', base+'/watch.php?id='+id];
    for (const pageUrl of pages) {
      try {
        const r=await fetchD(pageUrl,{headers:getNavHeaders(base+'/',(slug||id||'')+'|daddy'),cf:{cacheTtl:0,cacheEverything:false}},7000);
        if (!r.ok) { log('daddy pagina '+base+' HTTP '+r.status); continue; }
        const html=await r.text();
        const w=await dlhdChain(html,pageUrl,id,2);
        if (w) return w;
      } catch (e) { log('daddy '+base+' err: '+(e&&e.message)); }
    }
  }
  return null; }

// v10.51: blob base64 lungo che decodifica in m3u8 firmato (?md5=...&expires=...)
function extractMasterFromPlayer(html) {
  // v10.53: prima il chiaro (dembed.st: const SRC = "https://...m3u8"), poi base64
  const s0 = String(html);
  const srcM = s0.match(/(?:const|var|let)\s+SRC\s*=\s*["']([^"']+\.m3u8[^"']*)["']/i)
           || s0.match(/["'](https?:\/\/[^"'\s]+\.m3u8[^"'\s]*)["']/i);
  if (srcM && /^https?:\/\//i.test(srcM[1])) return srcM[1].trim();
  for (const m of s0.matchAll(/[A-Za-z0-9+/]{40,}={0,2}/g)) {
    let d = null; try { d = atob(m[0]); } catch (e) { continue; }
    if (/^https?:\/\/\S+\.m3u8/i.test(d)) return d.trim();
  }
  const ab = String(html).match(/atob\(["']([A-Za-z0-9+/=]+)["']\)/);
  if (ab) { try { const u = atob(ab[1]); if (/^https?:\/\/\S+\.m3u8/i.test(u)) return u.trim(); } catch (e) {} }
  return null;
}
// v10.52: i 7 "PLAYER" di watch.php sono provider DIVERSI che ruotano entro
// ore (verificato live 1 dic 2026: P1/P3/P7=dembed.st, P2=waterera.net,
// P4=livelive24, P6=wideiptv, P5=morto). Enumerazione dai data-url reali,
// poi per ognuno l'estrattore giusto: premiumtv (romponalis/dembed) -> 3-hop
// atob; gli altri -> dlhdChain. Header da navigazione per le pagine.
async function daddyPlayersResolve(id, slug) {
  const sk2 = (slug || '') + '|daddy';
  const navRef = b => getNavHeaders(b + '/', sk2);
  const deadProv = new Set();  // v10.54: provider gia' falliti in questo resolve, non bruciare budget
  for (const base of DADDY_WATCH_BASES.slice(0, 2)) {
    let players = [];
    try {
      const wr = await fetchD(base + '/watch.php?id=' + id, { headers: navRef(base), cf: { cacheTtl: 0, cacheEverything: false } }, 7000);
            if (wr.ok) {
        const html = await wr.text();
        const seen = new Set();
        // v10.61: pattern piu' larghi (data-url, href, src) + fallback numerico
        for (const m of html.matchAll(/(?:data-url|href|src)=["']([^"']*\/(?:embed|stream|watch|player)\/[^"']*stream-?\d+\.php[^"']*)["']/gi)) {
          let p = m[1];
          if (p.startsWith('http')) {
            try { const u = new URL(p); if (u.host === new URL(base).host) p = u.pathname; else continue; } catch(e) { continue; }
          }
          p = p.toLowerCase();
          if (!seen.has(p)) { seen.add(p); players.push(base.replace(/\/$/,'') + p); }
        }
        if (!players.length) {
          for (const m of html.matchAll(/stream-(\d+)\.php/gi)) {
            const p = '/embed/stream-' + m[1] + '.php';
            if (!seen.has(p)) { seen.add(p); players.push(base + p); }
          }
        }
        log('daddy-players '+base+': trovati '+players.length+' player');
      } else log('daddy-players watch HTTP ' + wr.status + ' su ' + base);
    } catch (e) { log('daddy-players watch err: ' + (e && e.message)); }
    if (!players.length) players = [base + '/embed/stream-' + id + '.php', base + '/stream/stream-' + id + '.php'];
    for (const pageUrl of players.slice(0, 4)) {
      try {
        const r1 = await fetchD(pageUrl, { headers: navRef(base), cf: { cacheTtl: 0, cacheEverything: false } }, 8000);
        if (!r1.ok) { log('daddy-players pagina HTTP ' + r1.status); continue; }
        const h1 = dlhdCleanHtml(await r1.text());
        let pm = (h1.match(/https?:\/\/[^"'\s)]+\/premiumtv\/daddy\d*\.php\?id=\d+/i) || [])[0] || null;
        if (!pm) { for (const f of dlhdIframes(h1)) { const a = dlhdAbsUrl(f.src, pageUrl); if (/premiumtv/i.test(a) && /[?&]id=\d+/.test(a)) { pm = a; break; } } }
        if (pm) {
          const po = dlhdOriginOf(pm) + '/';
          if (deadProv.has(po)) continue;  // v10.54: stesso provider gia' morto poco fa
          deadProv.add(po);
          let r2 = await fetchD(pm, { headers: navRef(base), cf: { cacheTtl: 0, cacheEverything: false } }, 8000);
          if (!r2.ok && r2.status === 403) {
            // v10.53: dembed.st accetta il profilo fetch ma 403 col profilo navigate
            r2 = await fetchD(pm, { headers: getBrowserHeaders(po, sk2), cf: { cacheTtl: 0, cacheEverything: false } }, 8000);
          }
          if (!r2.ok) { log('daddy-players player HTTP ' + r2.status + ' ' + dlhdOriginOf(pm)); continue; }
          const h2 = dlhdCleanHtml(await r2.text());
          const mu = extractMasterFromPlayer(h2);
          if (mu) {
            const r3 = await fetchD(mu, { headers: getBrowserHeaders(po, sk2), cf: { cacheTtl: 0, cacheEverything: false } }, 8000);
            const mt = r3.ok ? await r3.text() : '';
            if (mt.includes('#EXTM3U')) {
              const eS = (mu.match(/[?&]expires=(\d+)/) || [])[1];
              const exp = eS ? Math.max(Date.now() + 30000, Math.min(+eS * 1000 - 45000, Date.now() + DADDY_WATCH_TTL)) : Date.now() + DADDY_WATCH_TTL;
              log('daddy-players ' + id + ' OK ' + dlhdOriginOf(mu));
              return { url: mu, ref: po, origin: dlhdOriginOf(pm), exp };
            }
            log('daddy-players master HTTP ' + r3.status + ' su ' + dlhdOriginOf(mu));
          }
          // v10.54: catena completa solo con marker reali di catena (su dembed
          // l'unica via e' l'edge, morto: non bruciare 8+ fetch a vuoto)
          if (/data-config|_econfig|loadStreamUrl|window\._/.test(h2)) {
            const w2 = await dlhdChain(h2, pm, id, 1);
            if (w2) { log('daddy-players ' + id + ' OK chain ' + dlhdOriginOf(w2.url)); return w2; }
          }
          if (!mu) log('daddy-players: nessun master in ' + dlhdOriginOf(pm));
          continue;
        }
        // player non-premiumtv (waterera/wideiptv/livelive24/ecc.): catena completa
        const w = await dlhdChain(h1, pageUrl, id, 1);
        if (w) return w;
      } catch (e) { log('daddy-players err: ' + (e && e.message)); }
    }
  }
  return null;
}
// v10.50: flusso JWT newkso (ora 3o tentativo: newkso e' dietro Cloudflare e
// blocca i Worker con 403 "Attention Required"; costo 1 fetch quando morto).
async function daddyResolveDirect(id, slug) {
  if (!id || !/^\d+$/.test(String(id))) return null;
  const sk2 = (slug || '') + '|daddy';
  log('daddy-direct '+id+': inizio (fetches='+DADDY_FETCHES+')');
  // v10.63: riserva 5 fetch per il JWT. La catena players esauriva il budget
  // PRIMA del JWT (log 7 dic: STOP a 12/12 senza mai arrivare al JWT).
  if (DADDY_FETCHES >= DADDY_FETCH_MAX - 5) {
    log('daddy-direct '+id+': salto players, budget riservato al JWT (fetches='+DADDY_FETCHES+')');
  } else {
    const mp = await daddyPlayersResolve(id, slug);
    if (mp) { log('daddy-direct '+id+': OK da players'); return mp; }
    log('daddy-direct '+id+': players KO, provo JWT (fetches='+DADDY_FETCHES+')');
  }
  const jr = await fetchD(DADDY_JWT_URL + '?id=' + id, { headers: getBrowserHeaders(DADDY_JWT_REF, sk2) }, 7000);
  if (!jr.ok) { log('daddy-direct jwt HTTP ' + jr.status); return null; }
  const jh = await jr.text();
  const jm = jh.match(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/);
  if (!jm) { log('daddy-direct: JWT non trovato'); return null; }
  const jwt = jm[0];
  let exp = Date.now() + 30 * 60 * 1000;
  try {
    const pb = jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const pj = JSON.parse(atob(pb + '='.repeat((4 - pb.length % 4) % 4)));
    if (pj && pj.exp) exp = Math.max(Date.now() + 60000, Math.min(pj.exp * 1000 - 45000, Date.now() + 6 * 3600 * 1000));
  } catch (e) {}
  let sk = null;
  try {
    const lr = await fetchD(DADDY_LOOKUP_URL + '?channel_id=premium' + id, { headers: getBrowserHeaders(DADDY_STREAM_REF, sk2) }, 7000);
    if (lr.ok) { const lj = await lr.json().catch(() => null); sk = lj && (lj.server_key || lj.key); }
  } catch (e) {}
  const servers = (sk ? [sk] : []).concat(DADDY_KNOWN_SERVERS.filter(s => !sk || s !== sk)).slice(0, 3);
  const dom0 = DADDY_STREAM_DOMAINS[0];
  const hh = getBrowserHeaders(DADDY_STREAM_REF, sk2);
  for (const sv of servers) {
    for (const bu of ['https://chevy.' + dom0 + '/proxy/' + sv + '/premium' + id + '/mono.css',
                      'https://' + sv + '.' + dom0 + '/hls/premium' + id + '/mono.m3u8']) {
      const t1 = await dlhdVerify(bu, hh);
      if (t1) {
        log('daddy-direct ' + id + ' OK ' + sv + ' (' + (t1.includes('#EXT-X-KEY') ? 'con KEY' : 'plain') + ')');
        return { url: bu, ref: DADDY_STREAM_REF, origin: DADDY_STREAM_REF.replace(/\/$/, ''), exp };
      }
    }
  }
    log('daddy-direct ' + id + ': nessun server valido (sk=' + (sk || '-') + ', fetches=' + DADDY_FETCHES + ')');
  return null; }

// v10.76: Daddy via candyshop. La pagina xstream.st/dady.php?stream=DADY<id>
// contiene gia' il link firmato https://(edge2.)candyshop.st/live3/DADY<id>/
// index.m3u8?st=...&e=... (nel sorgente con \u0026). Nessun Turnstile, 2 fetch.
// Verificato live il 10 dic 2026: playlist 200 e segmenti TS validi.
const DADDY_CANDY_TTL = 3 * 60 * 1000;
async function daddyCandyResolve(id, slug) {
  if (!id || !/^\d+$/.test(String(id))) return null;
  const page = 'https://xstream.st/dady.php?stream=DADY' + id;
  const href = 'https://xstream.st/';
  let html;
  try {
    const r = await fetchD(page, { headers: getBrowserHeaders(href, (slug||id)+'|daddy'), cf: { cacheTtl: 0, cacheEverything: false } }, 6000);
    if (!r.ok) { log('daddy-candy '+id+': pagina HTTP '+r.status); return null; }
    html = await r.text();
  } catch (e) { log('daddy-candy '+id+' err: '+(e&&e.message)); return null; }
  const txt = String(html).replace(/\\u0026/gi,'&').replace(/\\\//g,'/');
  // v10.84: DAD[YD] case cambia (DADY o DADDY) e il sottodominio puo' essere
  // edge, edge2, edge3...
  const m = txt.match(/https:\/\/(?:edge\d*\.)?candyshop\.st\/live3\/DADD?Y\d+\/index\.m3u8\?[^"'\s\\<>]+/);
  if (!m) { log('daddy-candy '+id+': nessun link candyshop'); return null; }
  const url = m[0];
  try {
    const vr = await fetchD(url, { headers: getBrowserHeaders(href, (slug||id)+'|daddy') }, 6000);
    if (!vr.ok) { log('daddy-candy '+id+': master HTTP '+vr.status); return null; }
    const vt = await vr.text();
    if (!vt.includes('#EXTM3U')) { log('daddy-candy '+id+': master non HLS'); return null; }
  } catch (e) { log('daddy-candy '+id+' verify err: '+(e&&e.message)); return null; }
  let ttl = DADDY_CANDY_TTL;
  const eRaw = +(String(url).match(/[?&]e=(\d+)/) || [])[1];
  if (eRaw) {
    const expMs = eRaw > 1e11 ? eRaw : eRaw * 1000;
    const left = expMs - Date.now();
    if (left > 90000) ttl = Math.min(ttl, left - 60000);
  }
  log('daddy-candy '+id+' OK '+String(url).slice(0,70));
  return { url, ref: href, origin: 'https://xstream.st', exp: Date.now() + Math.max(45000, ttl) };
}

// v10.60: Daddy con catena REINTEGRATA. La v10.59 aveva rimosso la catena ma
// edge relay + regex semplice non trovano nulla (stream offuscati).
// Strategia 0 (v10.76): candyshop via xstream.st (2 fetch, niente Turnstile).
// Strategia 1: edge relay (2 fetch, veloce). Strategia 2: daddyResolveDirect
// (che include gia' daddyPlayersResolve + fallback JWT newkso).
async function daddyResolve(id,slug,noWatch) {
  if (!id) return null; const now=Date.now();
  const cached=daddyCache.get(id);
  if (cached&&cached.exp>now) return cached.url;
  if (cached) daddyCache.delete(id);  // v10.84: non lasciare in cache un link scaduto
  if (daddyCache.size>MAX_DADDY_CACHE) {
    const ks=Array.from(daddyCache.keys());
    for (let i=0;i<ks.length-MAX_DADDY_CACHE;i++) daddyCache.delete(ks[i]);
  }

  // --- Strategia 0: candyshop (v10.76) ---
  try {
    const cd = await daddyCandyResolve(id, slug);
    if (cd && cd.url) {
      daddyCache.set(id, { url: cd.url, ref: cd.ref, origin: cd.origin, exp: cd.exp });
      return cd.url;
    }
  } catch (e) { log('daddy-candy '+id+' err: '+(e&&e.message)); }
  // v10.84: prima qui c'era un return null per gli id fuori da DADDY_EDGE_IDS
  // e la catena players/JWT (che non usa l'edge) non partiva mai. Ora si salta
  // solo l'edge.
  const canEdge=DADDY_EDGE_IDS.indexOf(String(id))>=0;
  // v10.62: NON bloccare per fail recente. La catena players/JWT e' indipendente
  // dall'edge. Se l'edge e' morto, proviamo comunque le altre strategie.

    // --- Strategia 1: edge relay (max 2 fetch, ma solo se budget OK) ---
  const h=getBrowserHeaders('https://dembed.st/',(slug||'')+'|daddy');
  for (const base of (canEdge?DADDY_EDGE_BASES.slice(0,2):[])) {
    if (DADDY_FETCHES>=DADDY_FETCH_MAX-4) break;  // riserva budget alla catena
    const eu=base+'/premium'+id+'/index.m3u8';
    try {
      const r=await fetchD(eu,{headers:h,cf:{cacheTtl:0,cacheEverything:false}},4000);
      if (r.status===200) {
        // v10.84: decide il corpo, non il content-type. Il relay risponde
        // text/plain e la playlist vera veniva scartata.
        const et=await r.text().catch(()=> '');
        if (et.indexOf('#EXTM3U')>=0) {
          daddyEdgeWorking.set(base,now);
          daddyCache.set(id,{url:eu,ref:'https://dembed.st/',origin:'https://dembed.st',exp:now+DADDY_TTL});
          log('daddy edge '+id+' OK: '+base);
          return eu;
        }
      }
    } catch (e) {}
  }

      // --- Strategia 2: catena completa (players -> JWT) ---
  log('daddy '+id+': edge KO, provo catena (fetches='+DADDY_FETCHES+'/'+DADDY_FETCH_MAX+')');
  // v10.62: la catena DEVE partire anche se l'edge e' morto. Il budget check
  // e' dentro fetchD, che logga e lancia se esaurito.
  if (!noWatch) { // v10.61: il controllo budget e' dentro fetchD, non qui
    try {
      const dr=await daddyResolveDirect(id,slug);
      if (dr&&dr.url) {
        daddyCache.set(id,{url:dr.url,ref:dr.ref||'https://dembed.st/',origin:dr.origin||'',
          exp:dr.exp||now+DADDY_WATCH_TTL});
        log('daddy chain '+id+' OK: '+String(dr.url).slice(0,80));
        return dr.url;
      }
      log('daddy chain '+id+': nessun risultato (fetches='+DADDY_FETCHES+')');
    } catch (e) { log('daddy chain '+id+' err: '+(e&&e.message)); }
  }

  daddyEdgeFail.set(String(id),now);
  return null; }
// v10.49: referer/origin per famiglia dalla cache (iosplayer -> ilovetoplay.xyz)
function daddyRefOf(id) {
  const e=daddyCache.get(id);
  return (e&&e.ref)?{ref:e.ref,origin:e.origin||''}:{ref:'https://dembed.st/',origin:'https://dembed.st'}; }
function getBrowserHeaders(referer,uaKey) {
  return {
    'User-Agent':uaFor(uaKey||referer),'Accept':'*/*',
    'Accept-Language':'it-IT,it;q=0.9,en-US;q=0.8,en;q=0.7',
    'Referer':referer,'Origin':referer.replace(/\/$/,''),
    'Sec-Fetch-Dest':'empty','Sec-Fetch-Mode':'cors','Sec-Fetch-Site':'cross-site',
    'Upgrade-Insecure-Requests':'1'
  }; }
// v10.52: profilo NAVIGAZIONE per le pagine HTML (iframe in pagina DLHD): un
// browser reale manda Accept html, Sec-Fetch-Dest iframe, Sec-Fetch-Mode
// navigate e NESSUN Origin; il profilo fetch() (cors/empty + Origin) viene
// riconosciuto e bloccato dai WAF e dai gate "not available on your domain".
function getNavHeaders(referer,uaKey) {
  return {
    'User-Agent':uaFor(uaKey||referer),
    'Accept':'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
    'Accept-Language':'it-IT,it;q=0.9,en-US;q=0.8,en;q=0.7',
    'Referer':referer,
    'Sec-Fetch-Dest':'iframe','Sec-Fetch-Mode':'navigate','Sec-Fetch-Site':'cross-site',
    'Upgrade-Insecure-Requests':'1'
  }; }

// --- PROVIDER VAVOO --------------------------------------------------------
const VAVOO_MIRRORS=['https://geil.to','https://geil.app','https://geil.win','https://vavoo.to','https://kool.to','https://vavoo.net','https://kool.ws','https://huhu.to','https://oha.to','https://voltop.net'];
const VAVOO_SOURCES=['https://raw.githubusercontent.com/aphrodite747/VvOo/main/index_Italy.m3u','https://raw.githubusercontent.com/BontAce/VVOOITV/main/index_Italy.m3u'];
let vavooMap={map:null,t:0,src:''};
const vavooMapGet = () => (vavooMap.map&&Date.now()-vavooMap.t<VAVOO_MAP_TTL)?vavooMap.map:null;
async function ensureVavooMap(force) {
  const cached=vavooMapGet();
  if (cached&&!force) return cached;
  for (const src of VAVOO_SOURCES) {
    try {
      const r=await fetchT(src,{headers:{'User-Agent':'VAVOO/1.0'}},8000);
      if (!r.ok) continue;
      const t=await r.text(); const m=new Map();
      for (const b of t.split('#EXTINF')) {
        const nm=(b.match(/tvg-name="([^"]+)"/)||[])[1];
        const id=(b.match(/vavoo\/(\d+)\.m3u8/)||[])[1];
        if (nm&&id) { const k=norm(nm.replace(/\s*\(\d+\)\s*$/,'')); if (k&&!m.has(k)) m.set(k,id); }
      }
      if (m.size>50) { vavooMap={map:m,t:Date.now(),src}; return m; }
    } catch (e) {}
  }
  return cached; }
function vavooMapFind(query,m) {
  if (!m||!query) return null;
  const q=norm(query);
  if (m.has(q)) return m.get(q);
  const qTok=q.split('-').filter(Boolean);
  let best=null,bestScore=-1;
  for (const [k,id] of m) {
    const kTok=k.split('-').filter(Boolean);
    if (qTok.every(w=>kTok.includes(w))) {
      const score=qTok.length-(kTok.length-qTok.length);
      if (score>bestScore) { bestScore=score; best=id; }
    }
  }
  return best; }
const vavooHeaders = extra => Object.assign({
  'User-Agent':'MediaHubMX/2','Accept':'application/json',
  'Origin':'https://vavoo.to','Referer':'https://vavoo.to/' },extra||{});
async function vavooResolveId(base,id) {
  const play=base+'/live/play/'+id;
  // Metodo 1: /live/resolve (GET)
  try {
    const r=await fetchT(base+'/live/resolve?url='+encodeURIComponent(play),{headers:getBrowserHeaders(base+'/',base)},3000);
    if (r.ok) { const j=await r.json().catch(()=>null); if (j&&j.url) return j.url; }
  } catch (e) {}
  // Metodo 2: /mediahubmx-resolve.json (POST) — prova IT poi DE
  for (const lr of [{language:'it',region:'IT'},{language:'de',region:'DE'}]) {
    try {
      const r=await fetchT(base+'/mediahubmx-resolve.json',{method:'POST',
        headers:vavooHeaders({'Content-Type':'application/json','Origin':base,'Referer':base+'/'}),
        body:JSON.stringify({language:lr.language,region:lr.region,url:play,clientVersion:'3.0.2'})},3000);
      if (r.ok) { const j=await r.json().catch(()=>null); if (j&&j.url) return j.url; }
    } catch (e) {}
  }
  return null; }
async function vavooLiveFind(base,query) {
  try {
    const rl=await fetchT(base+'/mediahubmx-list.json',{method:'POST',
      headers:vavooHeaders({'Content-Type':'application/json','Origin':base,'Referer':base+'/'}),
      body:JSON.stringify({language:'it',region:'IT',clientVersion:'3.0.2',url:base+'/live'})},3000);
    if (!rl.ok) return null;
    const j=await rl.json().catch(()=>null);
    const items=(j&&(j.items||j.channels||j.entries))||[];
    const tmp=new Map();
    for (const it of items) {
      const nm=it.name||it.title||'';
      const iid=it.id||((it.url||'').match(/play\/(\d+)/)||[])[1];
      if (nm&&iid) { const k=norm(nm.replace(/\s*\(\d+\)\s*$/,'')); if (k&&!tmp.has(k)) tmp.set(k,String(iid)); }
    }
    return vavooMapFind(query,tmp);
  } catch (e) { return null; }
}
// v10.59: vavooGoodHost è morto. Non convertiamo più gli IP HTTP in proxy HTTPS.
// Il Worker può fetchare HTTP direttamente. Gli IP Vavoo vengono aggiunti
// dinamicamente alla whitelist.
const vavooKnownIps = new Set();  // IP dinamici risolti da Vavoo
function vavooFixIpUrl(u) { const s=String(u||'');
  // v10.59: non convertire più in vavooGoodHost (morto). Ritorna l'URL originale.
  // Ma estrai l'IP per aggiungerlo alla whitelist dinamica.
  const m = s.match(/^http:\/\/(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}):(\d+)\//);
  if (m) {
    vavooKnownIps.add(m[1]+':'+m[2]);
  }
  return s;
}
// v10.59: noteVavooGoodHost e noteVavooHostResult non più necessari
// (vavooGoodHost rimosso, usiamo IP diretti)
function noteVavooGoodHost(u) {}
function noteVavooHostResult(ok) {}
// v10.84: un mirror che ha appena fallito va in fondo. Prima l'ordine era
// fisso e si spendevano 2 fetch per ogni canale su un mirror morto.
const vavooHostDown=new Map();
const VAVOO_HOST_DOWN_MS=60*1000;
function vavooMirrorOrder() {
  const now=Date.now(); const up=[], down=[];
  for (const b of VAVOO_MIRRORS) {
    const t=vavooHostDown.get(b)||0;
    if (t&&now-t<VAVOO_HOST_DOWN_MS) down.push(b); else up.push(b);
  }
  return up.concat(down);
}
async function tryVavooId(id) {
  // v10.61: restituisce {url, base} per usare il Referer giusto dopo
  for (const base of vavooMirrorOrder().slice(0,5)) {
    if (!subFree(3)) break;
    subSpend(2);
    try {
      const u = await vavooResolveId(base, id);
      if (u) { vavooHostDown.delete(base); return { url: u, base }; }
      vavooHostDown.set(base, Date.now());
    } catch (e) { vavooHostDown.set(base, Date.now()); }
  }
  return null;
}
async function vavooResolveDual(slug,query,vid6,vid7,skip) {
  const t0=Date.now();
  const cacheKey=slug||('q:'+norm(query));
  const cachedUrl=vavooURLCache.get(cacheKey);
  // v10.85: torna un oggetto con l'id. Cosi' il chiamante puo' scartare un
  // candidato che non serve la playlist e provare il successivo.
  if (cachedUrl&&cachedUrl.exp>t0&&!(skip&&skip.has(String(cachedUrl.id||''))))
    return { url:cachedUrl.url, id:cachedUrl.id||'', num:cachedUrl.num||0, base:cachedUrl.base||'' };
  const healthKey=slug||norm(query);
  const health=getVavooHealth(healthKey);
  const m=(vid6||vid7)?null:await ensureVavooMap();
  const mapId=m?vavooMapFind(query||'',m):null;
  const cands=[];
  if (mapId) cands.push({id:mapId,num:0});
  const rest=[];
  if (vid6&&vid6!==mapId) rest.push({id:vid6,num:6});
  if (vid7&&vid7!==mapId) rest.push({id:vid7,num:7});
  if (health.prefer7) rest.reverse();
  cands.push(...rest);
  if (!cands.length&&query) {
    for (const base of VAVOO_MIRRORS.slice(0,2)) {
      if (Date.now()-t0>RESOLVE_BUDGET) break;
      try { const id2=await vavooLiveFind(base,query); if (id2) { cands.push({id:id2,num:0}); break; } } catch (e) {}
    }
  }
  // v10.85: salta i candidati che il chiamante ha gia' provato e scartato
  const list=cands.filter(c=>!skip||!skip.has(String(c.id))).slice(0,4);
  for (const cand of list) {
    if (Date.now()-t0>RESOLVE_BUDGET) break;
    const res = await tryVavooId(cand.id);
    if (!res) { if (cand.num) recordVavooFail(healthKey, cand.num); continue; }
    const url = vavooFixIpUrl(res.url);
    noteVavooGoodHost(url);
    // v10.61: salva il mirror (base) come ref per gli header successivi
    updateVavooHealth(healthKey, cand.num);
    vavooURLCache.set(cacheKey, { url, ref: res.base + '/', exp: Date.now() + VAVOO_URL_TTL, id:cand.id, num:cand.num, base:res.base });
    cbClear(slug, 'vavoo');
    return { url, id:cand.id, num:cand.num, base:res.base };
  }
  cbRecordFail(slug,'vavoo'); return null;
}
// v10.86: IL VERO FIX DI VAVOO. Il resolve di Vavoo restituisce quasi sempre
// http://IP:8008/sunshine/<token>: la porta 8008 e' chiusa (ECONNREFUSED).
// Lo stesso percorso esiste in HTTPS su un dominio di appoggio
// <random>.fu8oefd4v2dvlmaarur6crfp.com, e quel dominio serve TUTTI i canali
// (verificato l'11 dic 2026 su sky-sport-tennis, arena, dazn-1, eurosport-1).
// Il sottodominio si impara da un resolve che torna gia' HTTPS e si tiene qui.
const vavooIsRawIpUrl = u => /^http:\/\/\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}(:\d+)?\//i.test(String(u||''));
let vavooCdnOrigin = '';
function noteVavooCdn(u) {
  const m = String(u||'').match(/^(https:\/\/[a-z0-9-]+\.fu8oefd4v2dvlmaarur6crfp\.com)\//i);
  if (m) { vavooCdnOrigin = m[1]; return true; }
  return false; }
// id che risolvono in HTTPS: servono solo a scoprire il dominio di appoggio
const VAVOO_CDN_PROBE_IDS = ['3445562519','3192996672','449990998','2289038972'];
async function vavooLearnCdn() {
  if (vavooCdnOrigin) return vavooCdnOrigin;
  // v10.86: un solo mirror per sonda e timeout corto. Prima si provavano fino
  // a 5 mirror per id (fino a 15s) e la richiesta scadeva.
  const base = vavooMirrorOrder()[0];
  for (const id of VAVOO_CDN_PROBE_IDS) {
    if (!subFree(2)) break;
    subSpend(1);
    try { const u = await vavooResolveId(base, id); if (u && noteVavooCdn(u)) return vavooCdnOrigin; } catch (e) {}
  }
  return ''; }
async function vavooCdnUrl(u) {
  const su = String(u||'');
  if (noteVavooCdn(su)) return su;                 // gia' HTTPS
  const m = su.match(/^http:\/\/[\d.]+:\d+(\/.*)$/);  // http://IP:porta/percorso
  if (!m) return su;
  const o = await vavooLearnCdn();
  return o ? o + m[1] : su; }
async function vavooResolve(query,vid) {
  const c=findCh(query);
  if (c) return await vavooResolveDual(c.slug,c.vavoo||query,c.vid6,c.vid7);
  return await vavooResolveDual(null,query,vid,null);
}

// --- ROTTA /live -----------------------------------------------------------
async function live(u,P,env,legacy) {
  countReq('live');
  // v10.42: auto-warm ogni 3 min
  const _nowAw=Date.now();
  if (_nowAw-lastAutoWarm>AUTO_WARM_INTERVAL_MS) { lastAutoWarm=_nowAw; bg(()=>warm().catch(()=>{})); }
  const t0Live=Date.now();
  const nowMs=Date.now();
  if (nowMs-lastCleanupLive>CLEANUP_THROTTLE_LIVE_MS && SUB_BUDGET>10) {
    lastCleanupLive=nowMs;
    cleanupStaleState(true);
  }
  const q=u.searchParams.get('ch')||u.searchParams.get('c')||'';
  if (!q) return R('uso: /live?ch=<slug>\n\n'+elencoCanali(),200,TXT());
  const c=findCh(q);
  if (!c) return R('canale non mappato: "'+q+'"\n\n'+elencoCanali(),200,TXT());
  const wide=u.searchParams.get('w')==='1';
  const strict264=u.searchParams.get("strict264")==="1";
  const dParam=parseInt(u.searchParams.get('d')||'0',10);
  const forceSegs=(dParam>=1&&dParam<=8)?dParam:0;
  const prefParam=legacy||u.searchParams.get('p')||'';
  const prefList=prefParam?prefParam.split(',').map(s=>s.trim().toLowerCase()).filter(Boolean):[];
  const allProvs=['ntv','vavoo','daddy','famelack'];
  const available=allProvs.filter(p => {
    if (p==='ntv') return !!c.ntv;
    if (p==='vavoo') return !!(c.vavoo||c.vid6||c.vid7);
    if (p==='daddy') return !!c.daddy;
    if (p==='famelack') return !!c.fame;
    return false; });
  if (!available.length) return R('NESSUN provider mappato per '+c.name,200,TXT());

  // v10.46: PROVIDER ROOM - stanza esclusiva per provider.
  // Se l'utente ha esplicitato 1 provider (/daddy, /ntv, /vavoo, ?p=daddy),
  // quello e' l'UNICO provider provato. Niente cascade. Gli altri provider
  // per lo stesso canale vengono disattivati. Se fallisce, errore (cosi'
  // l'utente vede che daddy davvero non parte, non viene "salvato" da vavoo).
  const exclusiveMode = prefList.length === 1 && available.includes(prefList[0]);
  const winKey=c.slug+'|'+(prefParam||'auto')+'|'+forceSegs+'|'+(wide?1:0)+'|'+(strict264?1:0);
  const ckOf=prov=>c.slug+':'+prov+':'+forceSegs+':'+(wide?1:0)+':'+(strict264?1:0);
  const lw=lastWin.get(winKey);

  if (exclusiveMode) {
    const prov = prefList[0];
    // Attiva stanza: disattiva altre stanze per questo slug, reset CB/freeze
    activateRoom(c.slug, prov);
  }

  let tryOrder;
  if (exclusiveMode) {
    // Stanza esclusiva: SOLO il provider scelto. Nessun fallback.
    tryOrder = [prefList[0]];
  } else {
    // Modalita' auto (/live senza ?p=): cascade come prima, ma con preferiti primi
    const ordered=[];
    for (const p of prefList) if (available.includes(p)&&!ordered.includes(p)) ordered.push(p);
    const fallback=[];
    for (const p of available) if (!ordered.includes(p)) fallback.push(p);
    fallback.sort((a,b)=>provRank(c.slug,b)-provRank(c.slug,a));
    for (const p of fallback) ordered.push(p);
    const good=ordered.filter(p=>segFailCount(c.slug,p)<SEGFAIL_MAX);
    const bad=ordered.filter(p=>segFailCount(c.slug,p)>=SEGFAIL_MAX);
    const finalOrder=good.concat(bad);
    const cbLive=finalOrder.filter(p=>!cbInCooldown(c.slug,p) && !cbInHardBlock(c.slug,p) && !cbInPermBlock(c.slug,p) && !isSkipped(c.slug,p));
    const cbFrozen=finalOrder.filter(p=>cbInCooldown(c.slug,p) && !cbInHardBlock(c.slug,p) && !cbInPermBlock(c.slug,p));
    const hurt=k=>lagBad(k)||h265Bad(k);
    tryOrder=cbLive.filter(p=>!hurt(c.slug+'|'+p))
      .concat(cbLive.filter(p=>hurt(c.slug+'|'+p)),cbFrozen);
    if (!tryOrder.length) tryOrder=finalOrder;
  }

  const baseCtx={ P, ch:c.slug, wide, forceSegs, strict264, winKey };

  const provs={
    vavoo: async (ctxIn) => {
      if (!c.vavoo&&!c.vid6&&!c.vid7) return null;
      if (segFailCount(c.slug,'vavoo')>=SEGFAIL_MAX) {
        vavooFlip(c.slug); clearSegFails(c.slug,'vavoo');
      } else if (segFailCount(c.slug,'vavoo')>=SEGFAIL_EARLY) {
        const ent=vavooURLCache.get(c.slug);
        if (ent&&ent.exp-Date.now()<40000) vavooURLCache.delete(c.slug);
      }
      // v10.85: prova tutti i candidati. Prima il primo URL che risolveva
      // (per es. http://IP:8008 che rifiuta la connessione) fermava tutto,
      // anche se il secondo id (vid7) funzionava.
      const vhKey = c.slug || norm(c.vavoo || '');
      const tried = new Set();
      let vtxt = null, vref = 'https://vavoo.to/', vurl = null, backup = null;
      const grab = async (got) => {
        const cacheEnt = vavooURLCache.get(c.slug);
        const ref = (cacheEnt && cacheEnt.ref) ? cacheEnt.ref
          : ((got && got.base) ? got.base + '/' : 'https://vavoo.to/');
        try {
          const t = await fetchUpstreamPl('vavoo|' + c.slug, got.url,
            getBrowserHeaders(ref, c.slug + '|vavoo'), 8000);
          if (t && t.trimStart().startsWith('#EXTM3U')) return { txt: t, ref };
        } catch (e) {}
        return null;
      };
      for (let att = 0; att < 4; att++) {
        const got = await vavooResolveDual(c.slug, c.vavoo, c.vid6, c.vid7, tried);
        if (!got || !got.url) break;
        if (!/\.m3u8(\?|$)/i.test(got.url)) return R('redirect vavoo', 302, { Location: got.url, ...CORS() });
        // v10.86: http://IP:8008 e' morto; prova lo stesso percorso sul CDN HTTPS
        const fixed = vavooIsRawIpUrl(got.url) ? await vavooCdnUrl(got.url) : got.url;
        const urls = [];
        if (fixed && fixed !== got.url) urls.push(fixed);
        urls.push(got.url);
        for (const cu of urls) {
          const g = await grab({ url: cu, base: got.base });
          if (!g) continue;
          vtxt = g.txt; vref = g.ref; vurl = cu;
          // salva l'URL che funziona, cosi' i prossimi giri non rifanno la prova
          const ce = vavooURLCache.get(c.slug) || {};
          vavooURLCache.set(c.slug, { url: cu, ref: g.ref, exp: Date.now() + VAVOO_URL_TTL, id: got.id, num: got.num, base: got.base || ce.base || '' });
          break;
        }
        if (vtxt) break;
        // playlist KO per questo id: scarta il candidato e passa al prossimo
        tried.add(String(got.id));
        vavooURLCache.delete(c.slug);
        if (got.num) recordVavooFail(vhKey, got.num);
      }
      if (!vtxt) { cbRecordFail(c.slug, 'vavoo'); return null; }
      return await emitPlaylist(ckOf('vavoo'), c.slug, 'vavoo', vtxt, vurl,
        Object.assign({}, baseCtx, ctxIn || {}, { prov: 'vavoo', ref: vref, origin: vref.replace(/\/$/, '') }));
    },
    ntv: async (ctxIn) => {
      if (!c.ntv) return null;
      const pl=await ntvPlaylist(c.ntv,c.slug);
      return await emitPlaylist(ckOf('ntv'),c.slug,'ntv',pl.txt,pl.base,
        Object.assign({},baseCtx,ctxIn||{},{prov:'ntv',ref:pl.ref,origin:''}));
    },
    famelack: async (ctxIn) => {
      if (!c.fame) return null;
      const fu=FAMELACK_URLS[c.fame];
      if (!fu) return null;
      // v10.63: famelack NON vuole referer (verificato con /test?name=famelack)
      const fh={'User-Agent':uaFor(c.slug+'|famelack'),'Accept':'*/*'};
      let txt;
      try { txt=await fetchUpstreamPl('famelack|'+c.slug,fu,fh,8000); }
      catch (e) { cbRecordFail(c.slug,'famelack'); return null; }
      return await emitPlaylist(ckOf('famelack'),c.slug,'famelack',txt,fu,
        Object.assign({},baseCtx,ctxIn||{},{prov:'famelack',ref:'',origin:''}));
    },
    daddy: async (ctxIn) => {
      if (!c.daddy) return null;
      // v10.49: referer/origin per famiglia dalla cache del resolve
      const du=await daddyResolve(c.daddy,c.slug);
      const dr=daddyRefOf(c.daddy);
      const dh=getBrowserHeaders(dr.ref,c.slug+'|daddy');
      let txt=null;
      if (du&&/\.m3u8/i.test(du)) {
        try { txt=await fetchUpstreamPl('daddy|'+c.daddy,du,dh,8000); }
        catch (e) {
          if (/wedd48c|edge\./i.test(du)) {
            daddyEdgeFail.set(String(c.daddy),Date.now()); daddyCache.delete(c.daddy);
          }
          cbRecordFail(c.slug,'daddy'); return null;
        }
      }
      if (!du||!txt) { cbRecordFail(c.slug,'daddy'); return null; }
      const pchk=parseMediaPl(txt);
      if (!pchk.isMaster&&pchk.segs.length) {
        checkFreshOrThrow(c.slug+'|daddy',pchk.upSeq,pchk.upTarget,'daddy',c.slug);
        noteSegDur(c.slug,'daddy',pchk.segs.map(s=>s.dur||pchk.upTarget));
        noteServedSeq(c.slug,'daddy',pchk.upSeq);
      }
      if (pchk.isMaster) {
        const v=masterCodecVerdict(txt);
        if (v.onlyHevc) { noteH265(c.slug+'|daddy',true); segStat.hevcBlock++; }
      }
      const cc=Object.assign({},baseCtx,ctxIn||{},{prov:'daddy',ref:dr.ref,origin:dr.origin});
      let published=[];
      if (!pchk.isMaster&&pchk.segs.length) {
        const plan=pickWindow(pchk.segs.map(s=>s.dur||pchk.upTarget),'daddy',c.slug,forceSegs,wide);
        published=pchk.segs.slice(-plan.count);
        // v10.46: awaitFirst sync RIMOSSO (causa scatti). Solo bg warm.
        if (published.length) {
          try { bg(() => warmSeg(absSegUrl(published[0].url,du),cc)); } catch (e) {}
        }
        for (const s of published.slice(1)) {
          try { bg(() => warmSeg(absSegUrl(s.url,du),cc)); } catch (e) {}
        }
        try {
          const last=published[published.length-1];
          const next1=predictNextSeg(last.url,du);
          if (next1) bg(() => warmSeg(next1,cc));
        } catch (e) {}
        try { bg(() => probeH265(c.slug,'daddy',absSegUrl(published[published.length-1].url,du),{ref:dr.ref,origin:dr.origin})); } catch (e) {}
      }
      const body=rewriteAny(txt,du,Object.assign({},cc,{stateKey:c.slug+'|daddy'}));
      const lines=body.split('\n');
      if (lines[0]==='#EXTM3U')
        lines.splice(1,0,'#EXTVLCOPT:http-referrer='+dr.ref,'#EXTVLCOPT:http-user-agent='+uaFor(c.slug+'|daddy'));
      const out=lines.join('\n');
      plCacheSet(ckOf('daddy'),out);
      lastWin.set(winKey,{prov:'daddy',t:Date.now()});
      cbClear(c.slug,'daddy');
      return R(out,200,HLS_NO_CACHE());
    }
  };
  if (lw && Date.now()-lw.t<PL_STALE_MS) {
    for (const prov of allProvs) {
      const ck=ckOf(prov);
      const ent=plCache.get(ck);
      if (ent) { segStat.swr++; return R(ent.txt,200,HLS_NO_CACHE()); }
    }
  }

  // v10.41: prewarm SOLO se non c'e' vincitore recente (mai durante il play)
  if (!lw) {
    for (const prov of tryOrder) {
      const k=cbKey(c.slug,prov);
      const st=plState.get(k);
      const needsWarm=!st||Date.now()-st.t>1500;
      if (needsWarm&&SUB_BUDGET>5) {
        bg(async()=>{ try { const fn=provs[prov]; if (fn) await fn({warm:true}); } catch (e) {} });
      }
    }
  }

  // v10.46: stanza esclusiva non ha bisogno di awaitFirst (nessun fallback che aspetta)
  const awaitFirst=false;

  let lastErr='nessun provider provato';
  let firstErrObj=null;
  for (const prov of tryOrder) {
    const remaining=LIVE_DEADLINE_MS-(Date.now()-t0Live);
    if (remaining<3000) break;
    try {
      const res=await withTimeout(provs[prov]({}),Math.min(PROV_TIMEOUT_MS,remaining),prov+' timeout');
      if (res) return res;
      lastErr=prov+': null';
      roomRecordFail(c.slug,prov);
    } catch (e) {
      const msg=e&&e.message?e.message:String(e);
      lastErr=prov+': '+msg;
      roomRecordFail(c.slug,prov);
      if (!firstErrObj&&/FREEZE/i.test(msg)) firstErrObj=msg;
      if (msg.indexOf('timeout')>=0) cbRecordFail(c.slug,prov);
    }
  }

  // v10.42: graceful retry - se tutti KO ma c'era un vincitore recente, servi
  // l'ultima playlist buona invece di un errore (playback continua)
  for (const prov of allProvs) {
    const ck=ckOf(prov);
    const ent=plCache.get(ck);
    if (ent&&Date.now()-ent.t<CLAMP_RELEASE_MS) {
      const gk='gr:'+winKey;
      if (!gracefulRetriedMap.has(gk)) {
        gracefulRetriedMap.set(gk,Date.now());
        segStat.gracefulReset++;
        log('graceful '+ck+' (eta '+Math.round((Date.now()-ent.t)/1000)+'s)');
        const gr=R(ent.txt,200,HLS_NO_CACHE());
        if (exclusiveMode && prov!==prefList[0]) gr.headers.set('x-tvnow-fallback',prov);  // v10.78
        return gr;
      }
    }
  }

  if (exclusiveMode) {
    // v10.78: Daddy e' rotto lato fonte (candyshop 404 da ogni IP). Invece di
    // dare errore si prova un altro provider e lo si segnala nel header.
    if (prefList[0] === 'daddy') {
      for (const prov of ['ntv','famelack','vavoo']) {
        if (!available.includes(prov)) continue;
        try {
          const res = await withTimeout(provs[prov]({}), PROV_TIMEOUT_MS, prov+' timeout');
          if (res) {
            const h = new Headers(res.headers);
            h.set('x-tvnow-fallback', prov);
            log('daddy KO -> fallback '+prov+' ('+c.slug+')');
            return new Response(res.body, { status: res.status, headers: h });
          }
        } catch (e) { lastErr += ' | fb '+prov+': '+(e&&e.message?e.message:e); }
      }
    }
    return R('ERRORE: provider '+prefList[0].toUpperCase()+' KO per '+c.name+
      ' (stanza esclusiva: nessun fallback). Ultimo: '+lastErr+
      '\nRiprova tra qualche secondo o togli ?p='+prefList[0]+' per la modalita\' auto.'+
      '\n/why?ch='+c.slug,200,TXT());
  }
  return R('ERRORE: provider KO ('+tryOrder.join(' -> ')+') per '+c.name+'. Ultimo: '+lastErr+
    '\n/why?ch='+c.slug,200,TXT());
}

// --- RISCRITTURA -----------------------------------------------------------
function rewriteAny(txt,baseUrl,ctx) {
  txt=String(txt);
  if (!txt.includes('#EXTM3U')) throw new Error('non-HLS');
  return /#EXT-X-STREAM-INF/.test(txt)?rewriteMaster(txt,baseUrl,ctx):rewriteMediaPl(txt,baseUrl,ctx);
}
function parseMediaPl(txt) {
  let upSeq=0,upTarget=4,upVersion=1,map=null,isMaster=false,endlist=false;
  const segs=[];
  let pending=null,disc=false,brange=null,pdt=null;
  for (const raw of String(txt).split(/\r?\n/)) {
    const line=raw.trim(); if (!line) continue;
    if (line.startsWith('#EXT-X-STREAM-INF')) { isMaster=true; break; }
    if (line.startsWith('#EXTM3U')) continue;
    if (line.startsWith('#EXT-X-VERSION:')) { upVersion=parseInt(line.split(':')[1])||1; continue; }
    if (line.startsWith('#EXT-X-TARGETDURATION:')) { upTarget=parseInt(line.split(':')[1])||4; continue; }
    if (line.startsWith('#EXT-X-MEDIA-SEQUENCE:')) { upSeq=parseInt(line.split(':')[1])||0; continue; }
    if (line.startsWith('#EXT-X-MAP')) { map=line; continue; }
    if (line.startsWith('#EXT-X-PROGRAM-DATE-TIME')) { pdt=line; if (pending) pending.pdt=line; continue; }
    if (line.startsWith('#EXT-X-ENDLIST')) { endlist=true; continue; }
    if (line.startsWith('#EXT-X-DISCONTINUITY')) { disc=true; continue; }
    if (line.startsWith('#EXT-X-BYTERANGE')) { brange=line; if (pending) pending.brange=line; continue; }
    if (line.startsWith('#EXTINF')) {
      pending={extinf:line,dur:parseFloat((line.match(/#EXTINF:([\d.]+)/)||[])[1])||0,disc,brange,pdt};
      disc=false; brange=null; pdt=null; continue; }
    if (line.startsWith('#')) continue;
    if (pending) { pending.url=line; segs.push(pending); pending=null; }
  }
  return { upSeq,upTarget,upVersion,map,segs,isMaster,endlist };
}
function pickWindow(durs,prov,slug,forceSegs,wide) {
  const n=durs.length;
  if (!n) return {count:0,sum:0,segDur:0,runway:0,extra:0};
  const cfg=PROV_CFG[prov]||PROV_CFG.ntv;
  const a=(slug&&prov)?getAdapt(slug,prov):null;
  const valid=durs.filter(d=>d>0.2&&d<60);
  const localAvg=valid.length?valid.reduce((x,y)=>x+y,0)/valid.length:(durs[n-1]||4);
  const segDur=(a&&a.segDur)?a.segDur:localAvg;
  const runway=wide?12:(a?a.runway:cfg.runwayBase);
  const extra=(a?a.extraSegs:0)+(latRisk(a)?1:0);
  let want;
  if (forceSegs) want=forceSegs;
  else want=Math.max(cfg.segsMin,Math.ceil(runway/Math.max(segDur,0.5)))+extra;
  const count=Math.max(1,Math.min(want,n));
  const kept=durs.slice(-count);
  const sum=kept.reduce((x,y)=>x+y,0);
  if (a) { a.lastCount=count; a.t=Date.now(); }
  return {count,sum,segDur,runway,extra};
}
function absSegUrl(url,baseUrl) {
  if (/^https?:\/\//i.test(url)) return url;
  let abs;
  if (url.startsWith('/')) abs=new URL(baseUrl).origin+url;
  else abs=baseUrl.replace(/[^/]*$/,'')+url.replace(/^\.\//,'');
  return abs.replace(/([^:])\/{2,}/g,'$1/');
}
function proxUrl(abs,ctx) {
  let u=ctx.P+'/seg?u='+encodeURIComponent(abs);
  if (ctx.ref) u+='&ref='+encodeURIComponent(ctx.ref);
  if (ctx.origin) u+='&o='+encodeURIComponent(ctx.origin);
  if (ctx.ch) u+='&ch='+encodeURIComponent(ctx.ch);
  if (ctx.prov) u+='&p='+encodeURIComponent(ctx.prov);
  if (ctx.strict264) u+='&strict264=1';
  return u; }
function isAudioOnlyStreamInf(line) {
  if (/RESOLUTION=/.test(line)) return false;
  const codecs=(line.match(/CODECS="([^"]+)"/)||[])[1]||'';
  return !/(avc|hevc|hvc|vp09|av01)/i.test(codecs);
}
function rewriteMaster(txt,baseUrl,ctx) {
  const lines=String(txt).split(/\r?\n/);
  const media=[],iframes=[],variants=[];
  let pending=null,maxBw=0,maxRes='';
  for (const raw of lines) { const line=raw.trim();
    if (!line||line.startsWith('#EXTM3U')) continue;
    if (line.startsWith('#EXT-X-MEDIA')) {
      const mu=line.match(/URI="([^"]+)"/);
      media.push(mu?line.replace(/URI="[^"]+"/,'URI="'+proxUrl(absSegUrl(mu[1],baseUrl),ctx)+'"'):line);
      continue; }
    if (line.startsWith('#EXT-X-I-FRAME-STREAM-INF')) {
      const mu=line.match(/URI="([^"]+)"/);
      iframes.push(mu?line.replace(/URI="[^"]+"/,'URI="'+proxUrl(absSegUrl(mu[1],baseUrl),ctx)+'"'):line);
      continue; }
    if (line.startsWith('#EXT-X-STREAM-INF')) { pending=line; continue; }
    if (line.startsWith('#')) { media.push(line); continue; }
    if (pending) {
      const bw=parseInt((pending.match(/BANDWIDTH=(\d+)/)||[])[1]||'0');
      const rm=pending.match(/RESOLUTION=(\d+)x(\d+)/);
      if (!isAudioOnlyStreamInf(pending)&&bw>maxBw) { maxBw=bw; maxRes=rm?rm[1]+'x'+rm[2]:'?'; }
      variants.push({line:pending,url:line,audioOnly:isAudioOnlyStreamInf(pending),bw});
      pending=null; }
  }
  if (maxBw&&ctx&&ctx.ch) log('quality '+ctx.ch+': max '+maxRes+' @ '+Math.round(maxBw/1000)+'kbps');
  const allVideo=variants.filter(v=>!v.audioOnly).sort((a,b)=>b.bw-a.bw);
  const isHevc=v=>/CODECS="/.test(v.line)&&/(hevc|hvc1|hev1|h265|dvh)/i.test(v.line);
  const hasExplicit=allVideo.some(v=>/CODECS="/.test(v.line));
  const hasAvc=allVideo.some(v=>!isHevc(v));
  let video=allVideo;
  if (hasExplicit&&hasAvc) {
    const filtered=allVideo.filter(v=>!isHevc(v));
    if (filtered.length>0) video=filtered;
  }
  if (video.length!==allVideo.length)
    log('h264 '+((ctx&&ctx.ch)||'?')+': tenute '+video.length+'/'+allVideo.length);
  const audio=variants.filter(v=>v.audioOnly);
  const out=['#EXTM3U']; out.push(...media);
  for (const v of video) out.push(v.line,proxUrl(absSegUrl(v.url,baseUrl),ctx));
  for (const v of audio) out.push(v.line,proxUrl(absSegUrl(v.url,baseUrl),ctx));
  out.push(...iframes);
  return out.join('\n');
}

// --- LAG FONTE -------------------------------------------------------------
function srcLagOf(p) {
  const last=p.segs[p.segs.length-1];
  if (!last||!last.pdt) return null;
  const t=Date.parse(String(last.pdt).replace(/^#EXT-X-PROGRAM-DATE-TIME:(\s*)/,''));
  if (!isFinite(t)) return null;
  return Math.max(0,(Date.now()-(t+(last.dur||0)*1000))/1000);
}
function noteSrcLag(key,lagS) {
  if (lagS==null||!isFinite(lagS)) return;
  const now=Date.now(); let e=lagMemo.get(key);
  if (!e||now-e.t>LAG_TTL_MS) e={lag:lagS,t:now,n:1};
  else { e.lag=e.lag*0.7+lagS*0.3; e.t=now; e.n++; }
  lagMemo.set(key,e); }
const lagBad = key => { const e=lagMemo.get(key); return !!(e&&Date.now()-e.t<LAG_TTL_MS&&e.lag>=LAG_BAD_S); };

function rewriteMediaPl(txt,baseUrl,ctx) {
  const p=parseMediaPl(txt);
  if (p.isMaster||!p.segs.length) return rewriteMaster(txt,baseUrl,ctx);
  const durs=p.segs.map(s=>s.dur||p.upTarget);
  const plan=pickWindow(durs,ctx&&ctx.prov,ctx&&ctx.ch,ctx&&ctx.forceSegs,ctx&&ctx.wide);
  const kept=p.segs.slice(-plan.count);
  const dropped=p.segs.length-kept.length;
  let seq=p.upSeq+dropped; let discontTop=false;
  const st=ctx&&ctx.stateKey?getPlState(ctx.stateKey):null;
  if (st) {
    // v10.63: confronto base SENZA query (origin+path). I rinnovi token NTV
    // cambiano solo la querystring: prima ogni poll emetteva DISCONTINUITY
    // in testa e il player resettava il decoder di continuo.
    const baseKey=String(baseUrl).replace(/[?#].*$/,'');
    if (st.base&&st.base!==baseKey) { st.base=baseKey; st.discont=true; }
    else if (!st.base) st.base=baseKey;
    // v10.43: RIMOSSO clamp. Se la fonte restart con seq piu' bassa,
    // serviamo la nuova seq. Il clamp bloccava la playlist indietro -> delay crescente.
    st.clampAt=0;
    st.lastSeq=seq; st.lastUpSeq=p.upSeq; st.t=Date.now();
    if (st.discont&&kept.length) { discontTop=true; st.discont=false; segStat.discont++; }
  }
  noteServedSeq(ctx&&ctx.ch,ctx&&ctx.prov,seq);
  let version=p.upVersion||1;
  if (p.map&&version<6) version=6;
  const out=['#EXTM3U','#EXT-X-VERSION:'+version,'#EXT-X-TARGETDURATION:'+p.upTarget,'#EXT-X-MEDIA-SEQUENCE:'+seq];
  out.push('#EXT-X-START:TIME-OFFSET=0,PRECISE=YES');  // v10.44: forza player al live edge
  if (p.endlist&&ctx&&ctx.ch) log('ENDLIST rimosso '+ctx.ch+'/'+ctx.prov);
  if (p.map) {
    const mu=(p.map.match(/URI="([^"]+)"/)||[])[1];
    if (mu) out.push('#EXT-X-MAP:URI="'+proxUrl(absSegUrl(mu,baseUrl),ctx)+'"');
  }
  if (discontTop) out.push('#EXT-X-DISCONTINUITY');
  kept.forEach((s,idx) => {
    if (s.disc&&idx>0) out.push('#EXT-X-DISCONTINUITY');
    out.push(s.extinf);
    if (s.pdt) out.push(s.pdt);
    if (s.brange) out.push(s.brange);
    out.push(proxUrl(absSegUrl(s.url,baseUrl),ctx));
  });
  return out.join('\n'); }

// --- ROTTA /seg ------------------------------------------------------------
async function seg(u,req,env) { countReq('seg');
  const target=u.searchParams.get('u');
  if (!target) return R('uso: /seg?u=<url>',200,TXT());
  if (!hostAllowed(target)) return R('host non consentito',403,TXT());
  const ref=u.searchParams.get('ref')||'https://thedaddy.li/';
  const ch=u.searchParams.get('ch')||'';
  const prov=u.searchParams.get('p')||'';
  const strict264=u.searchParams.get("strict264")==="1";
  const effTarget = strict264 ? stripHevc(target) : target;
  const h=getBrowserHeaders(ref,(ch&&prov)?(ch+'|'+prov):ref);
  const o=u.searchParams.get('o'); if (o) h['Origin']=o;
  const rangeParam=u.searchParams.get('range');
  const playerRange=req&&req.headers?req.headers.get('Range'):null;
  if (rangeParam) h['Range']=rangeParam;
  else if (playerRange) h['Range']=playerRange;
  const range=h['Range']||null;
  if (/newkso|ksohls/i.test(effTarget)) { h['Referer']='https://www.newkso.ru/'; h['Origin']='https://www.newkso.ru'; }
  else if (ref.includes('thedaddy')||ref.includes('dembed')) { h['Referer']='https://dembed.st/'; h['Origin']='https://dembed.st'; }
  else if (/cdn-redge\.media/i.test(effTarget)) { delete h['Referer']; delete h['Origin']; }  // v10.63: famelack senza referer
  if (/\.m3u8(\?|$)/i.test(effTarget)) {
    const clean=stripBust(effTarget);
    let txt;
    try { txt=await fetchUpstreamPl('m|'+prov+'|'+clean,effTarget,h,8000); }
    catch (e) { return R('upstream playlist',502,TXT()); }
    const baseDir=effTarget.substring(0,effTarget.lastIndexOf('/')+1)||effTarget;
    const out=rewriteAny(txt,baseUrl_of(baseDir),
      {P:u.origin,ref,origin:o||'',ch,prov,strict264,stateKey:'m|'+prov+'|'+clean});
    return R(out,200,HLS_NO_CACHE());
  }
  if (strict264 && ch && prov && !h265Bad(ch+'|'+prov)) {
    bg(() => probeH265(ch,prov,effTarget,{ref,origin:o||''}));
  }
  let r=null, attempts=0, validatedBuf=null, signed=null;
  const maxAttempts=2;
  while (attempts<maxAttempts) {
    attempts++;
    validatedBuf=null;
    const o2={ch,prov,timeoutMs:SEG_TIMEOUT};
    if (attempts>=2) { o2.skipApiCache=true; o2.skipCfCache=true; }
    try {
      if (range) {
        signed=await fetchSegmentWithCache(effTarget,h,range,o2);
      } else {
        signed=await withSegSingleFlight(segCacheKey(effTarget)+'|r'+attempts,() =>
          fetchSegmentWithCache(effTarget,h,range,o2));
      }
    } catch (e) {
      noteRetry(ch,prov);
      if (attempts<maxAttempts) continue;
      return R('upstream timeout',504,TXT());
    }
    r=signed.resp;
    const ct=r.headers.get('content-type')||'';
    const isHtmlBody=r.ok&&/^(text\/html|application\/json|text\/xml)/i.test(ct);
    if (r.status===429 || r.status===503) {
      segStat.cdnBlip++;
      return R('upstream '+r.status,r.status,TXT());
    }
    // validazione solo sul retry, riusa il buffer gia' letto
    if (attempts>=2 && r.ok && !range && isVideoCt(ct)) {
      try {
        const ab = signed.buf || await r.arrayBuffer();
        const v = validateSegment(new Uint8Array(ab));
        if (!v.ok) {
          segStat.segCorrupt++;
          log('seg-corrupt '+(ch||'?')+'/'+(prov||'?')+': '+v.reason);
          recordSegFail(ch,prov);
          if (attempts<maxAttempts) continue;
          return R('upstream corrotto: '+v.reason,502,TXT());
        }
        validatedBuf = ab;
      } catch (e) {}
    }
    if (!r.ok&&!range) { recordSegFail(ch,prov);
      if (attempts<maxAttempts) continue;
      return R('upstream '+r.status,r.status,TXT());
    } else if (isHtmlBody&&!range) { recordSegFail(ch,prov);
      if (attempts<maxAttempts) continue;
      return R('upstream corrotto',502,TXT());
    } else if (!r.ok) { recordSegFail(ch,prov);
      return R('upstream '+r.status,r.status,TXT());
    }
    break; }
  const hh={
    'content-type':r.headers.get('content-type')||'video/mp2t',
    'access-control-allow-origin':'*','access-control-allow-methods':'GET, HEAD, OPTIONS',
    'access-control-allow-headers':'Range, User-Agent, Referer, Origin, Accept',
    'access-control-expose-headers':'Content-Length, Content-Range, Accept-Ranges',
    'accept-ranges':'bytes',
    'cache-control':'no-cache, no-store, must-revalidate','pragma':'no-cache','expires':'0'
  };
  const cr=r.headers.get('content-range');
  if (cr) hh['content-range']=cr;
  const outBuf = validatedBuf || (signed && signed.buf);
  if (outBuf) {
    hh['content-length']=String(outBuf.byteLength);
    return new Response(outBuf,{status:200,headers:hh});
  }
  return new Response(r.body,{status:r.status,headers:hh});
}

// --- DIAGNOSTICA -----------------------------------------------------------
async function resolveForDiag(prov,c) {
  if (prov==='ntv') {
    if (!c.ntv) return null;
    const tk=await ntvToken(c.ntv,c.slug);
    return {url:tk.m3u8,headers:getBrowserHeaders(tk.ref,c.slug+'|ntv'),label:'NTV'};
  }
    if (prov==='vavoo') {
    const vu=await vavooResolveDual(c.slug,c.vavoo,c.vid6,c.vid7);
    if (!vu) return null;
    const cacheEnt = vavooURLCache.get(c.slug);
    const vref = (cacheEnt && cacheEnt.ref) ? cacheEnt.ref : 'https://vavoo.to/';
    return {url:vu, headers: getBrowserHeaders(vref, c.slug+'|vavoo'), label:'VAVOO'};
  }
  if (prov==='daddy') {
    if (!c.daddy) return null;
    const du=await daddyResolve(c.daddy,c.slug);
    if (!du) return null;
    // v10.49: referer dalla famiglia del resolve (iosplayer -> ilovetoplay.xyz)
    const dr=daddyRefOf(c.daddy);
    return {url:du,headers:getBrowserHeaders(dr.ref,c.slug+'|daddy'),label:'DADDY'};
  }
  if (prov==='famelack') {
    if (!c.fame) return null;
    const fu=FAMELACK_URLS[c.fame];
    if (!fu) return null;
    return {url:fu,headers:{'User-Agent':uaFor(c.slug+'|famelack'),'Accept':'*/*'},label:'FAMELACK'};
  }
  return null;
}
async function why(u,env) {
  if (!diagOk(u,env)) return 'token richiesto';
  const q=u.searchParams.get('ch')||'sky-sport-24';
  const c=findCh(q);
  if (!c) return 'canale non mappato: '+q;
  const L=['=== PERCHE\' '+c.name+' ===',''];
  for (const prov of ['ntv','vavoo','daddy','famelack']) {
    const mapped=prov==='ntv'?!!c.ntv:prov==='daddy'?!!c.daddy:prov==='famelack'?!!c.fame:!!(c.vavoo||c.vid6||c.vid7);
    L.push('--- '+prov.toUpperCase()+' ---');
    if (!mapped) { L.push('  non mappato',''); continue; }
    L.push('  CB: '+(cbInCooldown(c.slug,prov)?'COOL':'ok')+' | HARD: '+(cbInHardBlock(c.slug,prov)?'SI':'no')+
      ' | segFail '+segFailCount(c.slug,prov)+
      ' | H265 '+(h265Bad(c.slug+'|'+prov)?'SI':'no')+' | freeze '+(freezeDetected.has(c.slug+'|'+prov)?'SI':'no'));
    L.push('  adapt: '+adaptLine(c.slug,prov));
    if (!subFree(3)) { L.push('  budget',''); continue; }
    subSpend(2);
    try {
      const R0=await resolveForDiag(prov,c);
      if (!R0) { L.push('  >>> NON PARTE (resolve)',''); continue; }
      const tPl=Date.now();
      const r=await fetchPlaylistSmart(R0.url,R0.headers,8000);
      L.push('  playlist HTTP '+r.status+' in '+(Date.now()-tPl)+'ms');
      if (!r.ok) { L.push('  >>> NON PARTE QUI',''); continue; }
      const txt=await r.text();
      if (!txt.includes('#EXTM3U')) { L.push('  >>> non-HLS',''); continue; }
      const p=parseMediaPl(txt);
      if (p.isMaster) {
        const v=masterCodecVerdict(txt);
        L.push('  master video '+v.video+' avc '+v.avc+' hevc '+v.hevc+(v.onlyHevc?' [HEVC-ONLY]':''));
      } else {
        if (!p.segs.length) { L.push('  >>> zero segmenti',''); continue; }
        const plan=pickWindow(p.segs.map(s=>s.dur||p.upTarget),prov,c.slug,0,false);
        L.push('  media '+p.segs.length+' seg | target '+p.upTarget+'s | servirei '+plan.count+' = '+plan.sum.toFixed(1)+'s');
        const su=absSegUrl(p.segs[p.segs.length-1].url,R0.url);
        const t0=Date.now();
        try {
          const rs=await fetchT(su,{headers:R0.headers},SEG_TIMEOUT);
          const ms=Date.now()-t0;
          L.push('  seg HTTP '+rs.status+' in '+ms+'ms');
          if (rs.ok) {
            const b=new Uint8Array(await rs.arrayBuffer());
            const vv=validateSegment(b);
            L.push('  size '+b.length+' valid '+(vv.ok?'SI':'NO ('+vv.reason+')')+
              (b[0]===0x47?' codec '+tsParseVideoCodec(b.slice(0,131072)):''));
            L.push('  >>> '+(ms>3000?'LENTO':'fluido'));
          } else L.push('  >>> seg '+rs.status);
        } catch (e) { L.push('  >>> seg timeout'); }
      }
    } catch (e) { L.push('  >>> ERR '+(e&&e.message)); }
    L.push('');
  }
  return L.join('\n');
}
async function byteTest(u,env) {
  if (!diagOk(u,env)) return 'token richiesto';
  const q=u.searchParams.get('ch')||'sky-sport-24';
  const prov=(u.searchParams.get('p')||'ntv').toLowerCase();
  const c=findCh(q); if (!c) return 'canale non mappato';
  const R0=await resolveForDiag(prov,c); if (!R0) return prov+' non risolto';
  const r=await fetchT(plBust(R0.url),{headers:R0.headers,cf:{cacheTtl:0,cacheEverything:false}},10000);
  if (!r.ok) return R0.label+' HTTP '+r.status;
  const p=parseMediaPl(await r.text());
  if (p.isMaster||p.segs.length<2) return R0.label+': master o <2 seg';
  const urlA=absSegUrl(p.segs[0].url,R0.url), urlB=absSegUrl(p.segs[p.segs.length-1].url,R0.url);
  const bust=Date.now();
  const rA=await fetchT(urlA+(urlA.includes('?')?'&':'?')+'_bt='+bust,{headers:Object.assign({},R0.headers),cf:{cacheTtl:0,cacheEverything:false}},SEG_TIMEOUT);
  const rB=await fetchT(urlB+(urlB.includes('?')?'&':'?')+'_bt='+bust,{headers:Object.assign({},R0.headers),cf:{cacheTtl:0,cacheEverything:false}},SEG_TIMEOUT);
  if (!rA.ok||!rB.ok) return 'fetch fallito';
  const bA=new Uint8Array(await rA.arrayBuffer()), bB=new Uint8Array(await rB.arrayBuffer());
  const fA=contentFingerprint(bA), fB=contentFingerprint(bB);
  return ['=== BYTETEST '+R0.label+' ===','A '+bA.length+'B fp '+fA,'B '+bB.length+'B fp '+fB,'',
    fA===fB?'BYTE IDENTICI: congelato':'BYTE DIVERSI: sano'].join('\n');
}
async function freezeTest(u,env) {
  if (!diagOk(u,env)) return 'token richiesto';
  const q=u.searchParams.get('ch')||'sky-sport-24';
  const prov=(u.searchParams.get('p')||'ntv').toLowerCase();
  const c=findCh(q); if (!c) return 'canale non mappato';
  const R0=await resolveForDiag(prov,c); if (!R0) return prov+' non risolto';
  const r=await fetchT(plBust(R0.url),{headers:R0.headers,cf:{cacheTtl:0,cacheEverything:false}},10000);
  if (!r.ok) return R0.label+' HTTP '+r.status;
  const p=parseMediaPl(await r.text());
  if (p.isMaster) return R0.label+': master';
  const nowSeq=p.upSeq;
  const key=c.slug+'|'+prov, prev=freezeSamples.get(key);
  if (!prev||Date.now()-prev.t>5*60*1000) {
    freezeSamples.set(key,{seq:nowSeq,t:Date.now()});
    return 'PRIMO CAMPIONE seq '+nowSeq+'\n>>> richiama tra 30-60s';
  }
  const d=nowSeq-prev.seq;
  freezeSamples.set(key,{seq:nowSeq,t:Date.now()});
  return 'seq '+prev.seq+' -> '+nowSeq+' (delta '+d+')\n'+(d===0?'CONGELATA':'AVANZA');
}
async function codecOne(c,prov) {
  const out=[prov.toUpperCase()+': '];
  try {
    const R0=await resolveForDiag(prov,c);
    if (!R0) { out.push('N/A'); return out.join(''); }
    if (!subFree(2)) { out.push('budget'); return out.join(''); }
    subSpend(2);
    const r=await fetchT(plBust(R0.url),{headers:R0.headers,cf:{cacheTtl:0,cacheEverything:false}},8000);
    if (!r.ok) { out.push('HTTP '+r.status); return out.join(''); }
    const txt=await r.text(); const p=parseMediaPl(txt);
    if (p.isMaster) { const v=masterCodecVerdict(txt);
      out.push('master avc '+v.avc+' hevc '+v.hevc); return out.join(''); }
    if (!p.segs.length) { out.push('vuota'); return out.join(''); }
    const su=absSegUrl(p.segs[p.segs.length-1].url,R0.url);
    const hh=Object.assign({},R0.headers); hh['Range']='bytes=0-32767';
    const rs=await fetchT(su+(su.includes('?')?'&':'?')+'_p265=1',{headers:hh},7000);
    if (!rs.ok) { out.push('seg HTTP '+rs.status); return out.join(''); }
    const b=new Uint8Array(await rs.arrayBuffer());
    out.push('codec '+(b[0]===0x47?tsParseVideoCodec(b.slice(0,131072)):'non-TS'));
    return out.join('');
  } catch (e) { out.push('ERR'); return out.join(''); }
}
async function codecScan(u) {
  const one=u.searchParams.get('ch');
  const all=u.searchParams.get('all')==='1';
  const page=Math.max(1,parseInt(u.searchParams.get('page')||'1',10));
  const L=['=== CODEC SCAN ===',''];
  if (one) {
    const c=findCh(one); if (!c) return 'canale non mappato';
    L.push('--- '+c.name+' ---');
    for (const prov of ['ntv','vavoo','daddy','famelack']) {
      const has=prov==='ntv'?!!c.ntv:prov==='daddy'?!!c.daddy:prov==='famelack'?!!c.fame:!!(c.vavoo||c.vid6||c.vid7);
      if (has) L.push(await codecOne(c,prov));
    }
    return L.join('\n');
  }
  if (!all) return L.concat(['/codec?ch=<slug> | /codec?all=1&page=N']).join('\n');
  const per=2, start=(page-1)*per, slice=CHANNELS.slice(start,start+per);
  L.push('pagina '+page+'/'+Math.ceil(CHANNELS.length/per),'');
  for (const c of slice) {
    L.push('--- '+c.name+' ---');
    for (const prov of ['ntv','vavoo','daddy','famelack']) {
      const has=prov==='ntv'?!!c.ntv:prov==='daddy'?!!c.daddy:prov==='famelack'?!!c.fame:!!(c.vavoo||c.vid6||c.vid7);
      if (has) L.push(await codecOne(c,prov));
    }
    L.push('');
  }
  if (start+per<CHANNELS.length) L.push('>>> /codec?all=1&page='+(page+1));
  return L.join('\n');
}
async function player(u,P) {
  const ch=u.searchParams.get('ch')||'sky-sport-f1';
  const c=findCh(ch);
  if (!c) return R('Canale non trovato: '+ch,404,TXT());
  const wide=u.searchParams.get('w')==='1';
  const strict264=u.searchParams.get("strict264")==="1";
  const d=parseInt(u.searchParams.get('d')||'0',10);
  const qs=c.slug+(wide?'&w=1':'')+((d>=1&&d<=8)?'&d='+d:'')+(strict264?'&strict264=1':'');
  const a=chAdapt.get(adaptKey(c.slug,'ntv'))||chAdapt.get(adaptKey(c.slug,'vavoo'));
  const sd=(a&&a.segDur)?a.segDur:6;
  const sync=Math.max(1,Math.round(sd-5));  // v10.44: sync 1s
  const maxLat=sync+6;  // v10.44: era sync+9
  const html=`<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${c.name}</title><script src="https://cdn.jsdelivr.net/npm/hls.js@latest"><\/script>
<style>*{box-sizing:border-box}body{margin:0;background:#000;display:flex;flex-direction:column;justify-content:center;align-items:center;min-height:100vh;font-family:monospace}
video{width:100%;max-width:1200px;background:#000}
.c{position:fixed;top:10px;left:10px;color:#fff;background:rgba(0,0,0,.85);padding:14px;border-radius:8px;font-size:12px;line-height:1.7;z-index:999}
.ok{color:#4CAF50}.err{color:#f44336}.load{color:#FFC107}</style></head><body>
<div class="c"><div><b>${c.name}</b></div>
<div>${VER} | sync ${sync}s | buffer 20s | cache ${SEG_CACHE_TTL}s</div>
<div id="st" class="load">Caricamento...</div><div id="q"></div><div id="bf"></div><div id="sn"></div><div id="pt"></div><div id="ur"></div><div id="dc"></div></div>
<video id="v" controls autoplay muted playsinline></video>
<script>
var v=document.getElementById('v'),st=document.getElementById('st'),q=document.getElementById('q'),
bf=document.getElementById('bf'),sn=document.getElementById('sn'),pt=document.getElementById('pt'),
ur=document.getElementById('ur'),dc=document.getElementById('dc');
var src='${P}/live?ch=${qs}';
var lastSN=-1,stalls=0,lastTime=-1,tStalls=0,underruns=0,tFirst=-1,disc=0,frags=0,bytes=0;
if(Hls.isSupported()){
  var h=new Hls({debug:false,enableWorker:true,lowLatencyMode:false,backBufferLength:30,
    liveSyncDuration:${sync},liveMaxLatencyDuration:${maxLat},maxLiveSyncPlaybackRate:1.2,
    maxBufferLength:3,
    maxMaxBufferLength:${MAX_BUFFER_SECS},
    maxBufferSize:60000000,maxBufferHole:0.5,capLevelToPlayerSize:false,autoStartLoad:true,
    manifestLoadingTimeOut:12000,manifestLoadingMaxRetry:4,manifestLoadingRetryDelay:500,
    levelLoadingTimeOut:12000,levelLoadingMaxRetry:4,levelLoadingRetryDelay:500,
    fragLoadingTimeOut:15000,fragLoadingMaxRetry:6,fragLoadingRetryDelay:500,
    nudgeMaxRetry:15,nudgeOffset:0.5});
  var t0=performance.now();
  h.loadSource(src);h.attachMedia(v);
  h.on(Hls.Events.MANIFEST_PARSED,function(e,dd){st.textContent='Caricato';st.className='ok';v.play().catch(function(){});
    if(dd.levels&&dd.levels.length){var bi=0;dd.levels.forEach(function(l,i){if((l.bitrate||0)>(dd.levels[bi].bitrate||0))bi=i});
    h.currentLevel=bi;var l=dd.levels[bi];q.textContent=l.width+'x'+l.height+' @'+Math.round((l.bitrate||0)/1000)+'kbps';}});
  h.on(Hls.Events.FRAG_CHANGED,function(){ if(tFirst<0){tFirst=Math.round(performance.now()-t0);
    st.textContent='Primo frame in '+tFirst+'ms';st.className=tFirst>5000?'load':'ok';} });
  h.on(Hls.Events.FRAG_LOADED,function(e,dd){ frags++;
    if(dd&&dd.frag&&dd.frag.stats){ bytes+=(dd.frag.stats.loaded||0); }
    dc.textContent='frag '+frags+' | '+(bytes/1048576).toFixed(1)+'MB | disc '+disc;
    dc.className=frags>0?'ok':'load'; });
  h.on(Hls.Events.LEVEL_LOADED,function(e,dd){var s=dd.details?dd.details.startSN:-1;
    if(s>=0){if(s===lastSN)stalls++;else{stalls=0;lastSN=s}
    sn.textContent='SN: '+s+(stalls>3?' FERMO x'+stalls:' avanza');sn.className=stalls>3?'err':'ok';}});
  h.on(Hls.Events.BUFFER_EMPTY,function(){underruns++;ur.textContent='Underrun: '+underruns;ur.className=underruns>2?'err':'load';});
  h.on(Hls.Events.ERROR,function(e,dd){
    if(dd&&dd.details&&String(dd.details).indexOf('iscont')>=0){disc++;}
    if(dd.fatal){
    if(dd.type===Hls.ErrorTypes.NETWORK_ERROR){st.textContent='Rete retry';st.className='load';setTimeout(function(){h.startLoad()},800);}
    else if(dd.type===Hls.ErrorTypes.MEDIA_ERROR){st.textContent='Media recovery '+dd.details;st.className='load';h.recoverMediaError();}
    else{st.textContent='Errore '+dd.type+' '+dd.details;st.className='err';h.destroy();}}});
  setInterval(function(){var b=0;
    if(v.buffered.length){b=v.buffered.end(v.buffered.length-1)-v.currentTime;bf.textContent='Buffer: '+b.toFixed(1)+'s';}
    var t=v.currentTime;
    if(t===lastTime&&t>0)tStalls++;else{tStalls=0;lastTime=t}
    pt.textContent='Playhead: '+t.toFixed(1)+'s'+(tStalls>3?' BLOCCATO x'+tStalls:' avanza');
    pt.className=tStalls>3?'err':'ok';},1000);
}else if(v.canPlayType('application/vnd.apple.mpegurl')){st.textContent='Safari';st.className='ok';v.src=src;}
else{st.textContent='Non supportato';st.className='err';}
<\/script></body></html>`;
  return R(html,200,{'content-type':'text/html; charset=utf-8',...CORS()});
}
async function segtest(u,env) {
  const t=u.searchParams.get('u');
  if (!t) return R('uso: /segtest?u=<url>',200,TXT());
  if (!diagOk(u,env)) return R('token richiesto',200,TXT());
  if (!hostAllowed(t)) return R('host non consentito',403,TXT());
  const ref=u.searchParams.get('ref')||'https://tvnow247.today/';
  const L=['=== SEGTEST ===',''];
  try {
    const t0=Date.now();
    const r=await fetchT(t+(t.includes('?')?'&':'?')+'_bt='+Date.now(),{headers:getBrowserHeaders(ref,'segtest'),cf:{cacheTtl:0,cacheEverything:false}},SEG_TIMEOUT);
    L.push('HTTP '+r.status+' in '+(Date.now()-t0)+'ms');
    if (!r.ok) return R(L.join('\n'),200,TXT());
    const b=new Uint8Array(await r.arrayBuffer());
    const vv=validateSegment(b);
    L.push('size '+b.length,'valid '+(vv.ok?'SI':'NO ('+vv.reason+')'),'fp '+contentFingerprint(b));
    if (b[0]===0x47) L.push('codec '+tsParseVideoCodec(b.slice(0,131072)));
    return R(L.join('\n'),200,TXT());
  } catch (e) { return R(L.concat(['ERR '+e.message]).join('\n'),200,TXT()); }
}
const baseUrl_of = d => d.startsWith('http')?d:'https://'+d.replace(/^\/{2,}/,'');
async function checksegOne(source,ch) {
  const cc=findCh(ch); const slug=cc?cc.slug:'';
  const L=['--- '+source.toUpperCase()+' ---'];
  try {
    if (!cc) return L.concat(['canale non trovato']);
    const R0=await resolveForDiag(source,cc);
    if (!R0) return L.concat(['non risolto']);
    const r=await fetchPlaylistSmart(R0.url,R0.headers,8000);
    if (!r.ok) return L.concat(['HTTP '+r.status]);
    const txt=await r.text(); const p=parseMediaPl(txt);
    L.push('seq '+p.upSeq+' | segs '+p.segs.length+' | target '+p.upTarget);
    if (p.isMaster) { const v=masterCodecVerdict(txt); L.push('master avc '+v.avc+' hevc '+v.hevc); return L; }
    if (!p.segs.length) return L.concat(['nessun segmento']);
    const su=absSegUrl(p.segs[p.segs.length-1].url,R0.url);
    const t0=Date.now();
    const rs=await fetchT(su,{headers:R0.headers},SEG_TIMEOUT);
    const b=new Uint8Array(await rs.arrayBuffer());
    const vv=validateSegment(b);
    L.push('seg HTTP '+rs.status+' in '+(Date.now()-t0)+'ms size '+b.length+' valid '+(vv.ok?'SI':'NO'));
    if (b[0]===0x47) L.push('codec '+tsParseVideoCodec(b.slice(0,131072)));
    L.push('adapt: '+adaptLine(slug,source));
    return L;
  } catch (e) { return L.concat(['ERR '+(e&&e.message)]); }
}
async function checkseg(u) {
  const all=u.searchParams.get('all')==='1';
  const source=u.searchParams.get('s')||'ntv';
  const ch=u.searchParams.get('ch')||'869';
  const L=['=== CHECK SEG ===',''];
  if (all) {
    const res=await Promise.all(['ntv','vavoo','daddy','famelack'].map(async s => {
      try { return await checksegOne(s,ch); } catch(e){ return ['--- '+s+' ---','ERR']; } }));
    for (const part of res) L.push(...part,'');
    return R(L.join('\n'),200,TXT());
  }
  L.push(...(await checksegOne(source,ch)),'');
  return R(L.join('\n'),200,TXT());
}
async function warm() { const t0=Date.now();
  SUB_BUDGET=45; DADDY_FETCHES=0;  // v10.60: reset (in scheduled() non lo fa il fetch handler)
  let ok=0,err=0;
  for (let i=0;i<DADDY_EDGE_IDS.length;i+=8)
    await Promise.all(DADDY_EDGE_IDS.slice(i,i+8).map(async id => { try{await daddyResolve(id,null);ok++}catch(e){err++} }));
  const ntvList=CHANNELS.filter(c=>c.ntv);
  for (let i=0;i<ntvList.length;i+=8)
    await Promise.all(ntvList.slice(i,i+8).map(async c => { try{await ntvToken(c.ntv,c.slug);ok++}catch(e){err++} }));
  const vvList=CHANNELS.filter(c=>c.vavoo||c.vid6||c.vid7);
  for (let i=0;i<vvList.length;i+=4)
    await Promise.all(vvList.slice(i,i+4).map(async c => { try{await vavooResolveDual(c.slug,c.vavoo,c.vid6,c.vid7);ok++}catch(e){err++} }));
  try{await ensureVavooMap()}catch(e){}
  const msg='WARM ok='+ok+' err='+err+' ('+(Date.now()-t0)+'ms)';
  log(msg); return R(msg,200,TXT());
}
async function probe(u) {
  const q=u.searchParams.get('ch')||'';
  const c=findCh(q);
  if (!c) return 'canale non mappato\n\n'+elencoCanali();
  const L=['PROBE '+c.name,''];
  for (const pv of ['ntv','vavoo','daddy','famelack']) {
    L.push(pv+': '+adaptLine(c.slug,pv));
    const s=servedSeq.get(c.slug+'|'+pv);
    if (s) L.push('   seq '+s.seq+' ('+Math.round((Date.now()-s.t)/1000)+'s fa)');
    const st=plState.get(c.slug+'|'+pv);
    if (st) L.push('   plState lastSeq '+st.lastSeq+' clampAt '+(st.clampAt?Math.round((Date.now()-st.clampAt)/1000)+'s fa':'no'));
  }
  L.push('');
  for (const pv of ['ntv','vavoo','daddy','famelack']) {
    const has=pv==='ntv'?!!c.ntv:pv==='daddy'?!!c.daddy:pv==='famelack'?!!c.fame:!!(c.vavoo||c.vid6||c.vid7);
    if (!has) continue;
    try { const R0=await resolveForDiag(pv,c);
      L.push(pv.toUpperCase()+': '+(R0?'OK':'null'));
      if (R0) L.push('   '+R0.url);
    } catch(e){ L.push(pv.toUpperCase()+': ERR '+e.message); }
  }
  L.push('','/why?ch='+c.slug);
  return L.join('\n'); }
const vmap = async () => { const m=await ensureVavooMap(true);
  return m?'VMAP: '+m.size+' ('+vavooMap.src+')':'VMAP: nessuna'; };
async function diag(u) {
  const q=u.searchParams.get('ch')||'sky-sport-24';
  const c=findCh(q);
  if (!c) return 'Canale non trovato';
  const L=['=== DIAG '+VER+' ===','Canale: '+c.name,'',
    'segsMin 6 | freeze time-based '+STALE_FACTOR+'x target | CB cool '+(CB_COOLDOWN/1000)+'s | cache '+SEG_CACHE_TTL+'s',
    'prov '+(PROV_TIMEOUT_MS/1000)+'s | seg '+(SEG_TIMEOUT/1000)+'s x2 | deadline '+(LIVE_DEADLINE_MS/1000)+'s',
    'DISCONTINUITY emesse: '+segStat.discont+' | clamp: '+segStat.clamped,''];
  const tryP=async(label,prov) => {
    try {
      const R0=await resolveForDiag(prov,c);
      if (!R0) throw new Error('non risolto');
      const r=await fetchPlaylistSmart(R0.url,R0.headers,8000);
      if (!r.ok) throw new Error('HTTP '+r.status);
      const txt=await r.text();
      const p=parseMediaPl(txt);
      L.push('-- '+label+' --');
      if (p.isMaster) {
        const v=masterCodecVerdict(txt);
        L.push('   master avc '+v.avc+' hevc '+v.hevc);
      } else {
        const durs=p.segs.map(s=>s.dur||p.upTarget);
        noteSegDur(c.slug,prov,durs);
        const plan=pickWindow(durs,prov,c.slug,0,false);
        L.push('   '+p.segs.length+' seg | target '+p.upTarget+'s | PUBBLICO '+plan.count+' = '+plan.sum.toFixed(1)+'s');
        const out=rewriteMediaPl(txt,R0.url,{P:'https://x',ch:c.slug,prov,stateKey:c.slug+'|'+prov});
        L.push('   DISCONT in output: '+(out.indexOf('#EXT-X-DISCONTINUITY')>=0?'SI':'no'));
      }
      L.push('   adapt: '+adaptLine(c.slug,prov));
    } catch(e){ L.push('-- '+label+' --','   ERR '+(e&&e.message)); }
    L.push('');
  };
  if (c.vavoo||c.vid6||c.vid7) await tryP('VAVOO','vavoo');
  if (c.ntv) await tryP('NTV','ntv');
  if (c.daddy) await tryP('DADDY','daddy');
  L.push('/why?ch='+c.slug+' | /probe?ch='+c.slug);
  return L.join('\n'); }
function debug() {
  const now=Date.now();
  const sf=[];
  for (const [k,arr] of segFails) { const l=arr.filter(t=>now-t<SEGFAIL_TTL); if (l.length) sf.push(k+'='+l.length); }
  const cds=[]; for (const [k,u] of cbCooldown) if (u>now) cds.push(k);
  const h265=Array.from(h265Memo.entries()).filter(([,e])=>e.bad&&now-e.t<H265_TTL).map(([k])=>k);
  const fz=Array.from(freezeDetected.entries()).filter(([,t])=>now-t<FREEZE_TTL).map(([k])=>k);
  const est=[];
  for (const [k,a] of chAdapt) {
    if (now-a.t>15*60*1000) continue;
    const d=(a.segDur&&a.lastCount)?(a.segDur*a.lastCount).toFixed(1)+'s':'n/d';
    est.push(k+' ~'+d+' ('+a.lastCount+'seg lat '+(a.segLat?Math.round(a.segLat)+'ms':'?')+')');
  }
  const dch=Array.from(daddyCache.entries()).filter(([,e])=>Date.now()<e.exp).map(([k,e])=>k);
  return [VER,
    'prov '+(PROV_TIMEOUT_MS/1000)+'s | seg '+(SEG_TIMEOUT/1000)+'s x2 | deadline '+(LIVE_DEADLINE_MS/1000)+'s | cache '+SEG_CACHE_TTL+'s',
    'segsMin 6 | freeze '+STALE_FACTOR+'x target | CB '+CB_FAIL_TH+'/'+(CB_FAIL_WIN/1000)+'s cool '+(CB_COOLDOWN/1000)+'s',
    'Cache API hit='+segStat.apiHits+' origine='+segStat.origin+' buffered='+segStat.buffered+' big='+segStat.bigStream+' join='+segStat.joined+' timeout='+segStat.timeouts,
    'DISCONT emesse='+segStat.discont+' | clamp='+segStat.clamped+' | SWR='+segStat.swr,
    'FREEZE='+segStat.loopDetect+' | recover='+segStat.freezeRecover+' | HEVC='+segStat.hevcBlock,
    'corrupt='+segStat.segCorrupt+' | blip='+segStat.cdnBlip+' | HARD='+segStat.hardBlock+' | ZOMBIE='+segStat.zombieReset+' | GRACEFUL='+segStat.gracefulReset,
    'DELAY: '+(est.sort().join(' | ')||'nessuna'),
    'Cache: NTV='+tokenCache.size+' Daddy='+daddyCache.size+' ['+(dch.slice(0,8).join(',')||'-')+'] VavooURL='+vavooURLCache.size+' plCache='+plCache.size+'/'+MAX_PLCACHE,
    'H265: '+(h265.join(', ')||'nessuno')+' | FREEZE: '+(fz.join(', ')||'nessuno'),
    'SEQ: '+servedSeqManual(),
    'CB: '+(cds.join(', ')||'nessuno')+' | segFails: '+(sf.join(', ')||'nessuno'),
    'live='+reqStats.live+' seg='+reqStats.seg,
    'Log:','  '+(logs.slice(-20).join('\n  ')||'(vuoti)')
  ].join('\n'); }
function uso(P) { return [VER,'',
    '  /live?ch=<slug>            segsMin 6 | cache '+SEG_CACHE_TTL+'s',
    '  /live?ch=<slug>&strict264=1  forza H264',
    '  /player?ch=<slug>          player: frag/MB/disc in tempo reale',
    '  /why?ch=<slug>             tempi playlist e segmento + validazione',
    '  /diag?ch=<slug>            mostra se emette DISCONTINUITY',
    '  /probe?ch=<slug>           stato plState (lastSeq, clamp)',
    '  /debug                     contatori completi',
    '  /test?name=<p>&ch=<c>      catena completa di risoluzione dei candidati',
    '                             nuovi (matchora, mediahosting, freeshot,',
    '                             timstreams, famelack, damitv, ondemand);',
    '                             ondemand = discovery /livetv; k= se token',
    '',
    'v10.67: provider ntv/vavoo/daddy/famelack; /test candidati; ondemand discovery + catena /c/ (hls-token GET).',
    '  /dd                        canali Daddy con player ufficiale in pagina',
    '                             (se non parte: apri nel player o cambia Player)',
    'v10.79: /damitv = canali e partite live di ondemand.st (DAMITV), apertura nel browser.',
    'v10.80: /dd = canali Daddy (thedaddy.li) con i 6 player ufficiali;',
    '        il video si apre nel browser perche\' il sito blocca i server.',
    'v10.83: /dd apre il player ufficiale in una scheda nuova (niente iframe):',
    '        dentro l\'iframe il gettone del player veniva bloccato dal browser.',''].join('\n'); }

// ============================================================================
// v10.79: /damitv - ponte verso ondemand.st (DAMITV).
// Loro proteggono il video (token + controllo browser "IRON DOME"): un worker
// non puo' scaricare i segmenti. Il loro player ufficiale invece funziona, ed
// e' l'uso che la loro API pubblica permette. Quindi qui elenchiamo i canali e
// gli eventi live e apriamo il player ufficiale (nuova scheda / iframe).
// ============================================================================
const OD_BASE = 'https://ondemand.st';
function odEsc(s) { return String(s==null?'':s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
const OD_PAESI = { it:'Italia', us:'USA', uk:'Regno Unito', de:'Germania', fr:'Francia', es:'Spagna', ca:'Canada', pl:'Polonia', gr:'Grecia', cz:'Cechia', rs:'Serbia', za:'Sudafrica', br:'Brasile', pt:'Portogallo', nl:'Olanda', tr:'Turchia', ar:'Argentina', mx:'Messico', au:'Australia', ie:'Irlanda', ch:'Svizzera', at:'Austria', se:'Svezia', no:'Norvegia', dk:'Danimarca', fi:'Finlandia', ro:'Romania', hu:'Ungheria', bg:'Bulgaria', hr:'Croazia', si:'Slovenia', sk:'Slovacchia', be:'Belgio', in:'India', jp:'Giappone', kr:'Corea', cn:'Cina', ru:'Russia', ua:'Ucraina', il:'Israele', sa:'Arabia', ae:'Emirati', eg:'Egitto', ma:'Marocco', ng:'Nigeria', ke:'Kenya', cl:'Cile', co:'Colombia', pe:'Peru', uy:'Uruguay', ec:'Ecuador', ve:'Venezuela', py:'Paraguay', bo:'Bolivia', nz:'Nuova Zelanda' };
const odPaese = c => OD_PAESI[String(c||'').toLowerCase()] || (c ? String(c).toUpperCase() : 'Altri');
async function damitvEp(u) {
  const h = getBrowserHeaders(OD_BASE + '/', 'damitv');
  h['accept'] = 'application/json, text/html;q=0.9, */*;q=0.8';
  let canali = [], eventi = [];
  try {
    const r = await fetchT(OD_BASE + '/papi/tv-list', { headers: h, cf: { cacheTtl: 300, cacheEverything: false } }, 9000);
    if (r.ok) { const j = await r.json(); canali = Array.isArray(j.channels) ? j.channels : []; }
  } catch (e) {}
  try {
    const r = await fetchT(OD_BASE + '/papi/matches/live', { headers: h, cf: { cacheTtl: 60, cacheEverything: false } }, 9000);
    if (r.ok) { const j = await r.json(); eventi = Array.isArray(j) ? j : []; }
  } catch (e) {}
  const solo = String(u.searchParams.get('c') || '').toLowerCase();
  const q = String(u.searchParams.get('q') || '').toLowerCase();
  let lista = canali;
  if (solo) lista = lista.filter(c => String(c.country || '').toLowerCase() === solo);
  if (q) lista = lista.filter(c => String(c.name || '').toLowerCase().includes(q));
  const gruppi = new Map();
  for (const c of lista) { const k = odPaese(c.country); if (!gruppi.has(k)) gruppi.set(k, []); gruppi.get(k).push(c); }
  const nomi = [...gruppi.keys()].sort((a, b) => a.localeCompare(b));
  const card = (id, nome, sotto) => '<a class="c" target="_blank" rel="noopener" href="' + OD_BASE + '/embed/?id=' + encodeURIComponent(id) + '">' +
    '<b>' + odEsc(nome) + '</b><span>' + odEsc(sotto || '') + '</span></a>';
  const evHtml = eventi.slice(0, 60).map(e => card(e.id, e.name || e.title || e.id, [e.league, e.status, (e.teams && e.teams.home && e.teams.home.name) ? e.teams.home.name + ' - ' + e.teams.away.name : ''].filter(Boolean).join(' | '))).join('');
  const canHtml = nomi.map(k => '<h2>' + odEsc(k) + ' <i>' + gruppi.get(k).length + '</i></h2><div class="g">' + gruppi.get(k).map(c => card(c.id, c.name, c.id)).join('') + '</div>').join('');
  const html = '<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>' + odEsc(VER) + ' - ondemand</title><style>' +
    'body{margin:0;font:15px/1.4 system-ui,sans-serif;background:#0d1117;color:#e6edf3}' +
    'header{padding:14px 16px;background:#161b22;border-bottom:1px solid #30363d;position:sticky;top:0}' +
    'h1{font-size:18px;margin:0 0 8px} .m{color:#8b949e;font-size:12px;margin:0 0 10px}' +
    'input{width:100%;box-sizing:border-box;padding:9px 12px;border-radius:8px;border:1px solid #30363d;background:#0d1117;color:#e6edf3;font-size:15px}' +
    'main{padding:12px 16px 40px} h2{font-size:14px;text-transform:uppercase;letter-spacing:.06em;color:#8b949e;margin:22px 0 8px}' +
    'h2 i{font-style:normal;opacity:.6} .g{display:grid;gap:8px;grid-template-columns:repeat(auto-fill,minmax(210px,1fr))}' +
    '.c{display:flex;flex-direction:column;gap:3px;padding:10px 12px;border:1px solid #30363d;border-radius:10px;background:#161b22;color:#e6edf3;text-decoration:none}' +
    '.c:hover{border-color:#3b82f6} .c b{font-weight:600;font-size:14px} .c span{color:#8b949e;font-size:11px}' +
    'a.c:active{background:#1f6feb}' +
    '</style></head><body><header><h1>ondemand.st - canali e dirette</h1>' +
    '<p class="m">' + canali.length + ' canali | ' + eventi.length + ' eventi live | il video si apre nel player ufficiale (nuova scheda)</p>' +
    '<input id="q" placeholder="Cerca un canale... (es. Sky, DAZN, Rai)" oninput="f(this.value)"></header><main>' +
    '<div id="ev"><h2>Dirette adesso <i>' + eventi.length + '</i></h2><div class="g">' + evHtml + '</div></div>' +
    '<div id="ch">' + canHtml + '</div></main><script>' +
    'function f(v){v=v.toLowerCase();document.querySelectorAll("#ch .c").forEach(function(a){a.style.display=a.textContent.toLowerCase().indexOf(v)>=0?"":"none"});}' +
    '</script></body></html>';
  return R(html, 200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=120', ...CORS() });
}

// ============================================================================
// v10.80: /dd - ponte verso Daddy (thedaddy.li).
// Misurato l'11 dic 2026: la playlist finale risponde 403 a qualunque IP da
// datacenter (4 provati), con 8 Referer/Origin diversi e anche con i cookie
// della pagina del player. La pagina del player invece risponde 200 e mostra
// 6 player (stream, cast, watch, plus, casting, player), ognuno con un suo
// provider. Quindi qui elenchiamo i canali e carichiamo il player ufficiale in
// un iframe: il browser dell'utente supera il controllo al posto del worker.
// ============================================================================
const DD_BASE = 'https://thedaddy.li';
const DD_PLAYERS = [
  ['stream', 'Player 1'], ['cast', 'Player 2'], ['watch', 'Player 3'],
  ['plus', 'Player 4'], ['casting', 'Player 5'], ['player', 'Player 6']
];
const ddUrl = (folder, id) => DD_BASE + '/' + folder + '/stream-' + encodeURIComponent(String(id)) + '.php';
// v10.83 - Il player dentro il nostro iframe muore subito. Misurato in un
// browser vero l'11 dic 2026: la catena era nostra pagina -> thedaddy.li ->
// dembed.st, e il player chiedeva https://edge.wedd48c.top/api/playlist-token,
// che ha risposto 403 senza intestazione CORS (il token "tk" contiene l'IP del
// client). Dentro due iframe annidati il browser blocca anche i cookie di
// terze parti, quindi il gettone non arriva. Su thedaddy.li, aperto come
// pagina principale, il player e' nella sua condizione normale. Quindi niente
// iframe: ogni canale apre la pagina ufficiale del player in una scheda nuova.
// 6 link per canale (stream, cast, watch, plus, casting, player).
// v10.87: DADDY VERO, senza Turnstile lato server.
// La playlist di Daddy chiede un gettone Turnstile che solo un browser umano
// ottiene, quindi il Worker non puo' prenderla. La pagina del player
// (dembed.st) pero' si puo' incorniciare: ho controllato l'11 dic 2026 la
// risposta e non ha X-Frame-Options ne' frame-ancestors. Mettendola in UN solo
// iframe, Turnstile gira nel browser dell'utente e il canale parte. Prima
// c'erano due iframe annidati (thedaddy.li -> dembed.st) e il player moriva.
async function daddyEmbed(u) {
  const q = u.searchParams.get('ch') || u.searchParams.get('c') || '';
  const c = q ? findCh(q) : null;
  const id = String(u.searchParams.get('id') || (c && c.daddy) || '869').replace(/[^0-9]/g, '') || '869';
  // v10.87: iframe sulla pagina ufficiale. dembed.st diretto risponde
  // "Not allowed to stream" (controlla chi lo incornicia).
  const src = 'https://thedaddy.li/stream/stream-' + id + '.php';
  const nome = c ? c.name : ('Daddy ' + id);
  const html = `<!doctype html><html lang="it"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${odEsc(VER)} - ${odEsc(nome)}</title><style>
html,body{margin:0;height:100%;background:#0d1117;color:#e6edf3;font:14px/1.4 system-ui,sans-serif}
.bar{display:flex;gap:8px;align-items:center;padding:8px 12px;background:#161b22;border-bottom:1px solid #30363d;flex-wrap:wrap}
.bar b{font-size:14px} .bar a{color:#58a6ff;text-decoration:none;font-size:12px}
.bar a:hover{text-decoration:underline}
.wrap{height:calc(100% - 41px);background:#000}
iframe{width:100%;height:100%;border:0;display:block}
</style></head><body>
<div class="bar"><b>${odEsc(nome)}</b><span style="color:#8b949e">Daddy ${odEsc(id)}</span>
<a href="https://dembed.st/premiumtv/daddy.php?id=${odEsc(id)}" target="_blank" rel="noopener">player diretto</a>
<a href="/daddy?raw=1&ch=${encodeURIComponent(c ? c.slug : '')}">playlist</a>
<a href="/dd">altri canali</a></div>
<div class="wrap"><iframe src="${src}" allowfullscreen allow="autoplay; fullscreen; encrypted-media; picture-in-picture" referrerpolicy="no-referrer-when-downgrade"></iframe></div>
</body></html>`;
  return R(html, 200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', ...CORS() });
}

async function daddyPageEp(u) {
  const q = String(u.searchParams.get('q') || '').toLowerCase();
  let lista = CHANNELS.filter(c => c.daddy);
  if (q) lista = lista.filter(c => (c.name + ' ' + c.slug).toLowerCase().indexOf(q) >= 0);
  const card = c => {
    const alt = DD_PLAYERS.map((p, i) =>
      '<a href="' + ddUrl(p[0], c.daddy) + '" target="_blank" rel="noopener" title="' + p[1] + '">' + (i + 1) + '</a>').join('');
    return '<div class="c" data-t="' + odEsc((c.name + ' ' + c.slug + ' ' + c.daddy).toLowerCase()) + '">' +
      '<a class="t" href="' + ddUrl('stream', c.daddy) + '" target="_blank" rel="noopener">' +
      '<b>' + odEsc(c.name) + '</b><span>Daddy ' + odEsc(c.daddy) + ' - apri il player</span></a>' +
      '<div class="ps">' + alt + '</div></div>';
  };
  const html = `<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${odEsc(VER)} - Daddy</title><style>
body{margin:0;font:15px/1.4 system-ui,sans-serif;background:#0d1117;color:#e6edf3}
header{padding:14px 16px;background:#161b22;border-bottom:1px solid #30363d}
h1{font-size:18px;margin:0 0 6px} .m{color:#8b949e;font-size:12px;margin:0 0 10px}
main{padding:12px 16px 40px} .g{display:grid;gap:8px;grid-template-columns:repeat(auto-fill,minmax(230px,1fr))}
.c{border:1px solid #30363d;border-radius:10px;background:#161b22;padding:10px 12px}
.c:hover{border-color:#3b82f6}
.c a.t{display:flex;flex-direction:column;gap:3px;text-decoration:none;color:#e6edf3}
.c b{font-weight:600;font-size:14px} .c span{color:#8b949e;font-size:11px}
.ps{display:flex;gap:5px;margin-top:8px;flex-wrap:wrap}
.ps a{font-size:11px;line-height:1;padding:4px 7px;border:1px solid #30363d;border-radius:6px;color:#8b949e;text-decoration:none}
.ps a:hover{border-color:#3b82f6;color:#e6edf3}
input{width:100%;box-sizing:border-box;padding:9px 12px;border-radius:8px;border:1px solid #30363d;background:#0d1117;color:#e6edf3;font-size:15px}
code{color:#8b949e;font-size:11px;word-break:break-all}
</style></head><body><header><h1>Daddy - canali live</h1>
<p class="m">${lista.length} canali. Tocca il nome di un canale: il player ufficiale si apre in una scheda nuova. Se un player non parte, tocca un numero sotto il canale (1-6) per provare un altro player.</p>
<input id="q" placeholder="Cerca un canale... (es. Sky, DAZN)"${q ? ' value="' + odEsc(q) + '"' : ''}></header>
<main><div class="g" id="g">${lista.map(card).join('')}</div>
<p class="m" style="margin-top:18px">Eventi live: <a href="${DD_BASE}/" target="_blank" rel="noopener" style="color:#58a6ff">thedaddy.li</a>.
Se il player ufficiale non parte, usa <code>/live?ch=&lt;slug&gt;</code>.</p></main><script>
document.getElementById("q").addEventListener("input",function(){var v=this.value.toLowerCase();
document.querySelectorAll("#g .c").forEach(function(a){a.style.display=a.dataset.t.indexOf(v)>=0?"":"none";});});
</script></body></html>`;
  return R(html, 200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300', ...CORS() });
}

// --- HELPERS ---------------------------------------------------------------
function TXT() { return { 'content-type':'text/plain; charset=utf-8', ...CORS() }; }
function HLS_NO_CACHE() {
  return { 'content-type':'application/vnd.apple.mpegurl',
    'cache-control':'no-cache, no-store, must-revalidate','pragma':'no-cache','expires':'0',...CORS() };
}
function CORS() { return {
  'access-control-allow-origin':'*',
  'access-control-allow-methods':'GET, HEAD, OPTIONS',
  'access-control-allow-headers':'Range, User-Agent, Referer, Origin, Accept, Accept-Language',
  'access-control-expose-headers':'Content-Length, Content-Range, Accept-Ranges'
}; }
function R(body,status,headers) {
  const h=Object.assign({'content-type':'text/plain; charset=utf-8'},headers||{});
  if (status===302) delete h['content-type'];
  return new Response(body,{status:status||200,headers:h});
}
async function rawu(u,env) {
  const t=u.searchParams.get('u');
  if (!t) return R('uso: /rawu?u=<url>',200,TXT());
  if (!diagOk(u,env)) return R('token richiesto',200,TXT());
  if (!hostAllowed(t)) return R('host non consentito',403,TXT());
  const h=getBrowserHeaders(u.searchParams.get('ref')||'https://thedaddy.li/','rawu');
  if (u.searchParams.get('o')) h['Origin']=u.searchParams.get('o');
  let r; try {
    r=/\.m3u8(\?|$)/i.test(t)?await fetchPlaylistSmart(t,h,12000)
      :await fetchT(t,{headers:h,cf:{cacheTtl:0,cacheEverything:false},redirect:'follow'},12000);
  } catch(e){ return R('ERR: '+(e&&e.message),200,TXT()); }
  let body=''; try{body=await r.text()}catch(e){body='(no body)'}
  const p=/\.m3u8(\?|$)/i.test(t)?parseMediaPl(body):null;
  const head=p?('SEQ '+p.upSeq+' | segs '+p.segs.length+'\n\n'):'';
  const off=Math.max(0,parseInt(u.searchParams.get('off')||'0',10)||0);
  const lim=Math.min(20000,Math.max(100,parseInt(u.searchParams.get('l')||'3000',10)||3000));
  return R('status '+r.status+' | len '+body.length+' | offset '+off+'\n'+head+body.slice(off,off+lim),200,TXT());
}
// v10.50: /grep?u=<url>&pat=<regex>&ref=&o=&n= : cerca pattern nel corpo della
// pagina e restituisce i match con contesto (indispensabile per le pagine DLHD)
async function grepEp(u,env) {
  if (!diagOk(u,env)) return R('token richiesto',200,TXT());
  const t=u.searchParams.get('u');
  const pat=u.searchParams.get('pat')||'';
  if (!t||!pat) return R('uso: /grep?u=<url>&pat=<regex>&ref=<referer>',200,TXT());
  if (!hostAllowed(t)) return R('host non consentito',403,TXT());
  const h=getBrowserHeaders(u.searchParams.get('ref')||'https://thedaddy.pk/','grep');
  if (u.searchParams.get('o')) h['Origin']=u.searchParams.get('o');
  let body; try {
    const r=await fetchT(t,{headers:h,cf:{cacheTtl:0,cacheEverything:false},redirect:'follow'},15000);
    if (!r.ok) return R('status '+r.status,200,TXT());
    body=await r.text();
  } catch(e){ return R('ERR: '+(e&&e.message),200,TXT()); }
  if (u.searchParams.get('strip')!=='0') body=dlhdCleanHtml(body);
  let re; try { re=new RegExp(pat,'gi'); } catch(e){ return R('regex non valida',200,TXT()); }
  const nMax=Math.min(60,Math.max(1,parseInt(u.searchParams.get('n')||'20',10)||20));
  const outL=[]; let m; let n=0;
  while ((m=re.exec(body))!==null && n<nMax) {
    const at=m.index;
    outL.push('@'+at+': '+body.slice(Math.max(0,at-50),at+180).replace(/\s+/g,' '));
    n++; if (!m[0].length) re.lastIndex++;
  }
  return R('len '+body.length+' | match '+outL.length+'\n\n'+outL.join('\n\n'),200,TXT());
}
async function fetchT(url,opt,ms) {
  const o=Object.assign({},opt||{});
  if (ms&&typeof AbortController!=='undefined') {
    const ac=new AbortController();
    const t=setTimeout(()=>{try{ac.abort()}catch(e){}},ms);
    o.signal=ac.signal;
    try { return await fetch(url,o); } finally { clearTimeout(t); }
  }
  return fetch(url,o); }

// ============================================================================
// v10.55: /test?name=<provider>&ch=<canale>
// Catena completa di risoluzione dei candidati nuovi (solo diagnostica: non
// tocca plCache ne /live). Output testo, una riga per step, VERDETTO finale.
// Provider: matchora, mediahosting, freeshot, timstreams, famelack, damitv.
// ============================================================================
const UA_TEST = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const TEST_CF = { cacheTtl: 0, cacheEverything: false };
const MH_TOKEN = 'T4Nz6WCt2Uwlqma4';
const MH_HOSTS = { cc3: 'https://cc3.screenistream.xyz:8080', cc1: 'https://cc1.screenistream.xyz:8080' };
const MH_ID_BY_NAME = {
  'dazn 1': 325, 'sky sport uno': 326, 'sky sport f1': 327, 'sky sport calcio': 328,
  'sky sport tennis': 329, 'sky sport motogp': 330, 'sky sport arena': 331,
  'sky sport max': 332, 'sky sport golf': 333, 'sky sport 24': 334,
  'sky sport basket': 335, 'sky sport nba': 335, 'sky sport legend': 336, 'sky sport mix': 337
};
// v10.63: FAMELACK_URLS e' definita in testa al file (globale, usata anche da live()).
async function testEp(u, env) {
  if (!diagOk(u, env)) return R('token richiesto: aggiungi &k=<ADMIN_TOKEN>', 200, TXT());
  const name = (u.searchParams.get('name') || '').toLowerCase();
  const chRaw = u.searchParams.get('ch') || '';
  const ch = chRaw.toLowerCase();
  const fx = u.searchParams.get('fx') || '';
  if (!name) return R('uso: /test?name=<matchora|mediahosting|freeshot|timstreams|famelack|damitv|ondemand|daddy7>&ch=<canale>', 200, TXT());
  const L = ['TVNOW-CF v10.74 /test ' + name + (ch ? ' :: ' + ch : ''), ''];
  try {
    if (name === 'matchora') await testMatchora(ch || 'sky sport calcio', L, fx);
    else if (name === 'mediahosting') await testMediahosting(ch || 'sky sport 24', L);
    else if (name === 'freeshot') await testFreeshot(chRaw || 'SkySport24IT', L);
    else if (name === 'timstreams') await testTimstreams(ch || 'dazn-1-italia', L);
    else if (name === 'famelack') await testFamelack(ch || 'eurosport 1', L);
    else if (name === 'damitv') await testDamitv(ch || 'sky sport 24', L);
    else if (name === 'ondemand') await testOndemand(ch || 'italy', L, u.searchParams.get('mode') || '');
    else if (name === 'daddy7') await testDaddy7(ch || 'sky-sport-24', L, u);
    else return R('provider sconosciuto: ' + name, 200, TXT());
  } catch (e) { L.push('FATAL: ' + (e && e.message ? e.message : String(e))); }
  L.push('', 'VERDETTO: ' + (L.some(function (x) { return x.indexOf('OK m3u8') >= 0; }) ? 'POSITIVO (playlist valida raggiunta)' : 'VEDI STEP SOPRA (nessuna playlist valida)'));
  return R(L.join('\n'), 200, TXT());
}
async function testGet(url, headers, ms) {
  return fetchT(url, { headers: headers, cf: TEST_CF, redirect: 'follow' }, ms || 12000);
}
async function probePl(url, ref, L, label) {
  const h = { 'user-agent': UA_TEST };
  if (ref) { h['referer'] = ref; h['origin'] = ref.replace(/\/+$/, ''); }
  let r; try { r = await testGet(url, h); }
  catch (e) { L.push(label + ': ERR fetch ' + (e && e.message ? e.message : String(e))); return null; }
  let b = ''; try { b = await r.text(); } catch (e) { b = ''; }
  const ok = r.status < 300 && b.indexOf('#EXTM3U') === 0;
  if (ok) L.push(label + ': HTTP ' + r.status + ' | len ' + b.length + ' | OK m3u8: ' + b.split('\n').slice(0, 3).join(' / ').slice(0, 160));
  else L.push(label + ': HTTP ' + r.status + ' | len ' + b.length + ' | head: ' + b.slice(0, 140).replace(/\s+/g, ' '));
  return ok ? url : null;
}
// v10.64: catena reale matchora (da EasyProxy extractors/matchora.py):
// 1) embed /embed/channel/<id> con referer https://htsport.me/ -> estrai
//    CH/FX/PP/RELAY (pp = il "pass": senza, la play API risponde 403);
// 2) /api/cast/<ch>?fx&pp (token 6 ore) poi fallback /api/play;
// 3) l'host dello stream va sostituito col RELAY (default edge.matchora.pro)
//    per bypassare i 451. Origin st e pro vive, to morta (DNS 1016).
const MATCHORA_ORIGINS = ['https://matchora.st', 'https://matchora.pro', 'https://matchora.to'];
const MATCHORA_RELAY_DEFAULT = 'https://edge.matchora.pro';
async function testMatchora(ch, L, fxIn) {
  let pick = null;
  for (const og of MATCHORA_ORIGINS) {
    try {
      const r0 = await testGet(og + '/api/v1/channels/search?q=' + encodeURIComponent(ch), { 'user-agent': UA_TEST });
      const sb = await r0.text();
      L.push('search ' + og.replace('https://', '') + ': HTTP ' + r0.status + ' | len ' + sb.length);
      if (r0.status >= 400 || sb.length < 20) continue;
      const re = /\{"name":"([^"]+)","cc":"([A-Z]{2})"[\s\S]{0,300}?"id":"(\d+)"/g; let m;
      while ((m = re.exec(sb)) !== null) { if (m[2] === 'IT') { pick = { name: m[1], cc: m[2], id: m[3] }; break; } if (!pick) pick = { name: m[1], cc: m[2], id: m[3] }; }
      if (!pick) { const f = sb.match(/\{"id":"(\d{3,})"/); if (f) pick = { name: '?', cc: '?', id: f[1] }; }
      if (pick) { L.push('canale: ' + pick.name + ' [' + pick.cc + '] id=' + pick.id); break; }
    } catch (e) { L.push('search ' + og + ': ERR ' + (e && e.message ? e.message : String(e))); }
  }
  if (!pick) { L.push('nessun canale trovato per ' + ch); return; }
  for (const og of MATCHORA_ORIGINS) {
    const url = await matchoraPlay(og, pick.id, fxIn || null, L);
    if (url) { await probePl(url, og + '/', L, 'playlist'); return; }
  }
  L.push('play KO su tutte le origini');
}
async function matchoraPlay(og, chId, fxIn, L) {
  try {
    // 1) pagina embed: da qui vengono CH, FX, PP (il pass) e RELAY
    const embed = og + '/embed/channel/' + chId + (fxIn ? '?fx=' + encodeURIComponent(fxIn) : '');
    const rE = await testGet(embed, { 'user-agent': UA_TEST, 'referer': 'https://htsport.me/' });
    const bE = await rE.text();
    L.push('embed ' + og.replace('https://', '') + ': HTTP ' + rE.status + ' | len ' + bE.length);
    if (rE.status >= 400 || bE.length < 50) return null;
    const CH = (bE.match(/var\s+CH\s*=\s*["']([^"']+)["']/) || bE.match(/CH\s*=\s*["']([^"']+)["']/) || [])[1] || String(chId);
    const FX = (bE.match(/FX\s*=\s*["']([^"']*)["']/) || [])[1] || fxIn || '';
    const PPM = bE.match(/(?:var\s+)?PP\s*=\s*["']([^"']+)["']/);
    const PP = PPM ? PPM[1] : '';
    let RELAY = (bE.match(/var\s+RELAY\s*=\s*["']([^"']+)["']/) || [])[1] || MATCHORA_RELAY_DEFAULT;
    if (!RELAY || RELAY.charAt(0) === '_') RELAY = MATCHORA_RELAY_DEFAULT;
    RELAY = RELAY.replace(/\/+$/, '');
    L.push('CH=' + CH + (FX ? ' | FX=' + FX : '') + (PP ? ' | PP=' + PP.slice(0, 24) + (PP.length > 24 ? '...' : '') : ' | PP: nessuno') + ' | RELAY=' + RELAY);
    const qs = [];
    if (FX) qs.push('fx=' + encodeURIComponent(FX));
    if (PP && PP.charAt(0) !== '_') qs.push('pp=' + encodeURIComponent(PP));
    const q = qs.length ? '?' + qs.join('&') : '';
    // 2) cast prima (token 6h), poi play. Polling 2s fino a 20s sul warming.
    for (const kind of ['cast', 'play']) {
      const t0 = Date.now(); let attempt = 0;
      while (Date.now() - t0 < 20000) {
        attempt++;
        let r;
        try { r = await testGet(og + '/api/' + kind + '/' + encodeURIComponent(CH) + q, { 'user-agent': UA_TEST, 'referer': embed, 'accept': 'application/json, text/plain, */*' }); }
        catch (e) { L.push(kind + ' ' + og.replace('https://', '') + ': ERR ' + (e && e.message ? e.message : String(e))); break; }
        const b = await r.text();
        if (attempt === 1 || r.status >= 400) L.push(kind + ' ' + og.replace('https://', '') + ' #' + attempt + ': HTTP ' + r.status + ' | ' + b.slice(0, 160).replace(/\s+/g, ' '));
        if (r.status >= 400) break;
        let j = null; try { j = JSON.parse(b); } catch (e) { break; }
        if (j && j.url) {
          const fin = String(j.url).replace(/^https?:\/\/[^/]+/, RELAY);  // 3) relay anti-451
          L.push(kind + ' OK: ' + fin.slice(0, 140));
          return fin;
        }
        const reason = j && j.reason ? String(j.reason) : '';
        if (reason && !/warm|pend|start|queue/i.test(reason)) break;  // 'pass' o altro gate: inutile insistere
        await new Promise(res => setTimeout(res, 2000));  // warming: retry 2s
      }
    }
    return null;
  } catch (e) { L.push('matchoraPlay ' + og + ': ERR ' + (e && e.message ? e.message : String(e))); return null; }
}
async function testMediahosting(ch, L) {
  let id = MH_ID_BY_NAME[ch];
  if (!id && /^\d+$/.test(ch)) id = parseInt(ch, 10);
  if (!id) { L.push('canale non in mappa: ' + ch + ' | mappa: ' + Object.keys(MH_ID_BY_NAME).join(', ')); return; }
  const hosts = ['cc3', 'cc1'];
  for (let i = 0; i < hosts.length; i++) {
    const hid = hosts[i] === 'cc1' ? (id - 96) : id;
    const base = MH_HOSTS[hosts[i]];
    const ok = await probePl(base + '/stream/' + hid + '/index.m3u8?token=' + MH_TOKEN, base + '/', L, hosts[i] + ':' + hid);
    if (ok) return;
  }
}
async function testFreeshot(code, L) {
  const go = 'https://popcdn.day/go.php?stream=' + encodeURIComponent(code);
  const r0 = await testGet(go, { 'user-agent': UA_TEST, 'referer': 'https://thisnot.business/' });
  const b0 = await r0.text();
  L.push('go.php (' + code + '): HTTP ' + r0.status + ' | len ' + b0.length);
  const m = b0.match(/frameborder="0"\s+src="([^"]+)"/i) || b0.match(/<iframe[^>]+src="([^"]+)"/i);
  if (!m) { L.push('iframe non trovato | head: ' + b0.slice(0, 200).replace(/\s+/g, ' ')); return; }
  L.push('iframe: ' + m[1].slice(0, 120));
  await probePl(m[1].replace('embed.html', 'index.fmp4.m3u8'), 'https://thisnot.business/', L, 'playlist');
}
async function testTimstreams(ch, L) {
  const r0 = await testGet('https://tim-streams.com/api/channels', { 'user-agent': UA_TEST }, 15000);
  const b0 = await r0.text();
  L.push('catalogo: HTTP ' + r0.status + ' | len ' + b0.length);
  const q = ch.replace(/[-_]+/g, ' ').trim();
  const parts = b0.split('},{');
  let embed = null, nome = '';
  for (let i = 0; i < parts.length; i++) {
    const nm = (parts[i].match(/"name":"([^"]+)"/) || [])[1];
    if (!nm) continue;
    const nml = nm.toLowerCase();
    if (nml.indexOf(q) >= 0 || q.indexOf(nml) >= 0 || nml.replace(/\s+/g, '-').indexOf(ch) >= 0) {
      const us = parts[i].match(/"url":"(https?:\/\/[^"]+)"/g);
      if (us && us.length) { embed = us[us.length - 1].slice(9, -1); nome = nm; break; }
    }
  }
  if (!embed) { L.push('canale non trovato nel catalogo (API troncata?): cerca ' + ch); return; }
  L.push('canale: ' + nome + ' | embed: ' + embed.slice(0, 100));
  const org = embed.split('/').slice(0, 3).join('/');
  const r1 = await testGet(embed, { 'user-agent': UA_TEST, 'referer': 'https://tim-streams.com/' });
  const b1 = await r1.text();
  L.push('embed: HTTP ' + r1.status + ' | len ' + b1.length);
  let m3u8 = null;
  const xm = b1.match(/var\s+\w+\s*=\s*\[([\d,]+)\]\s*,\s*\w+\s*=\s*(\d+)\s*,\s*\w+\s*=\s*(\d+)/);
  if (xm) {
    let dec = '';
    const arr = xm[1].split(','), xo = parseInt(xm[2], 10), su = parseInt(xm[3], 10);
    for (let i = 0; i < arr.length; i++) dec += String.fromCharCode(((parseInt(arr[i], 10) ^ xo) - su) % 256);
    const um = dec.match(/https?:\/\/[^\s"'<>]+\.m3u8[^\s"'<>]*/);
    if (um) { m3u8 = um[0]; L.push('XOR: decodificato'); }
    else L.push('XOR: decodificato ma nessun m3u8 | head: ' + dec.slice(0, 120).replace(/\s+/g, ' '));
  }
  if (!m3u8) {
    const tu = (b1.match(/name="tu"\s+content="([^"]+)"/i) || b1.match(/content="([^"]+)"\s+name="tu"/i) || [])[1];
    const tk = (b1.match(/name="tk"\s+content="([^"]+)"/i) || b1.match(/content="([^"]+)"\s+name="tk"/i) || [])[1];
    const tok = tu || (tk ? 'https://tims-001.servehttp.com/p/' + tk : null);
    if (tok) {
      L.push('ticket: ' + tok.slice(0, 90));
      const r2 = await testGet(tok, { 'user-agent': UA_TEST, 'referer': embed, 'origin': org });
      const buf = new Uint8Array(await r2.arrayBuffer());
      L.push('ticket: HTTP ' + r2.status + ' | bytes ' + buf.length);
      if (buf.length > 8) {
        const tk2 = tok.slice(tok.lastIndexOf('/') + 1);
        const s0 = buf[0]; let dec = '';
        for (let i = 1; i < buf.length; i++) dec += String.fromCharCode(buf[i] ^ tk2.charCodeAt((i - 1) % tk2.length) ^ ((s0 + i - 1) & 255));
        const um = dec.match(/https?:\/\/[^\s"'<>]+\.m3u8[^\s"'<>]*/);
        if (um) m3u8 = um[0];
      }
    } else L.push('ne XOR ne meta tu/tk | head: ' + b1.slice(0, 200).replace(/\s+/g, ' '));
  }
  if (m3u8) await probePl(m3u8, org + '/', L, 'playlist');
  else L.push('m3u8 non estratto');
}
async function testFamelack(ch, L) {
  const url = FAMELACK_URLS[ch];
  if (!url) { L.push('canali disponibili: ' + Object.keys(FAMELACK_URLS).join(', ')); return; }
  await probePl(url, null, L, 'playlist ' + ch);
}
async function testDamitv(ch, L) {
  const r0 = await testGet('https://ondemand.st/papi/matches/all', { 'user-agent': UA_TEST, 'referer': 'https://ondemand.st/' }, 15000);
  const b0 = await r0.text();
  L.push('matches/all: HTTP ' + r0.status + ' | len ' + b0.length);
  const re = /\{"id":"([^"]+)","title":"([^"]+)"/g; let m; const hits = [];
  while ((m = re.exec(b0)) !== null) { if (m[2].toLowerCase().indexOf(ch) >= 0) hits.push(m[1] + ' :: ' + m[2].trim()); }
  L.push('canali trovati (' + hits.length + '): ' + (hits.length ? hits.slice(0, 6).join(' | ') : 'nessuno'));
  L.push('NOTA: i canali /c/ di DamitV sono rest TikTok (segmenti PNG zlib decodificati dal browser): non servibili direttamente dal worker.');
}
// v10.65: discovery ondemand.st/livetv (famiglia DamiTV, mirror OnDemand).
// Modalita' auto unica: O1 pagina /livetv (SSR/anti-devtools), O2 chunk JS
// in parallelo con contesti hls-token/mint/italy/channel//c/, O3 probe GET
// degli endpoint /papi/ trovati, O4 catena DamiTV nota (POST /papi/hls-token
// + GET /c/<n>.m3u8 referer ondemand.st). /papi/api/streams e /papi/matches/
// all sono eventi; la griglia fissa sta altrove.
const OND_ORIGIN = 'https://ondemand.st';
const OND_REF = 'https://ondemand.st/';
async function ondNav(url, extra, ms) {
  return testGet(url, Object.assign({
    'user-agent': UA_TEST,
    'accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'accept-language': 'it-IT,it;q=0.9,en;q=0.8',
    'sec-fetch-dest': 'document', 'sec-fetch-mode': 'navigate', 'sec-fetch-site': 'none',
    'referer': OND_REF
  }, extra || {}), ms || 12000);
}
async function ondPost(url, body, ms) {
  return fetchT(url, { method: 'POST', headers: { 'user-agent': UA_TEST, 'accept': 'application/json,text/plain,*/*', 'content-type': 'application/json', 'origin': OND_ORIGIN, 'referer': OND_REF }, body: body || '{}', cf: TEST_CF }, ms || 12000);
}
async function testOndemand(ch, L, mode) {
  let m;
  let page = '';
  try { const r = await ondNav(OND_ORIGIN + '/livetv'); page = await r.text(); L.push('O1 /livetv: HTTP ' + r.status + ' | len ' + page.length + ' | head: ' + page.slice(0, 120).replace(/\s+/g, ' ')); }
  catch (e) { L.push('O1: ERR ' + (e && e.message ? e.message : String(e))); }
  if (page) {
    const eps = []; const reE = /["'`](\/papi\/[a-zA-Z0-9_\-\/\?=&%\.]+)["'`]/g; let n = 0;
    while ((m = reE.exec(page)) !== null && n < 15) { if (eps.indexOf(m[1]) < 0) eps.push(m[1]); n++; }
    L.push('O1 papi inline (' + eps.length + '): ' + (eps.join(' | ') || 'NESSUNO'));
    const chunks = []; const reS = /<script[^>]+src="([^"]+\.js)"/gi; n = 0;
    while ((m = reS.exec(page)) !== null && n < 12) { chunks.push(m[1]); n++; }
    L.push('O1 chunk: ' + chunks.length + (chunks.length ? ' | primi: ' + chunks.slice(0, 3).join(' | ') : ''));
    L.push('O1 Italy nel SSR? ' + (page.toLowerCase().indexOf('italy') >= 0 || page.indexOf('Italia') >= 0 ? 'SI' : 'NO'));
    const bodies = await Promise.all(chunks.slice(0, 6).map(async function (c) {
      try { const r = await ondNav(c.indexOf('http') === 0 ? c : OND_ORIGIN + c, { 'accept': '*/*' }, 10000); const b = await r.text(); return { c: c, b: (r.status < 400 ? b : '') }; }
      catch (e) { return { c: c, b: '' }; }
    }));
    const epsAll = eps.slice();
    for (const one of bodies) {
      if (!one.b) { L.push('O2 ' + one.c.split('/').pop() + ': vuoto/bloccato'); continue; }
      const reE2 = /["'`](\/papi\/[a-zA-Z0-9_\-\/\?=&%\.]+)["'`]/g;
      while ((m = reE2.exec(one.b)) !== null) { if (epsAll.indexOf(m[1]) < 0) epsAll.push(m[1]); }
      const pats = [
        ['hls-token', /.{80}hls-token.{100}/g, 4],
        ['mint', /.{60}mint.{80}/gi, 4],
        ['italy', /.{80}[Ii]taly.{100}/g, 5],
        ['channel', /.{60}"channels?".{120}/g, 6],
        ['slc', /.{60}["'`]\/c\/.{80}/g, 5]
      ];
      for (const p of pats) {
        const re = p[1]; re.lastIndex = 0; const seen = []; let cnt = 0, mm;
        while ((mm = re.exec(one.b)) !== null && cnt < p[2]) { const s = mm[0].replace(/\s+/g, ' '); if (seen.indexOf(s) < 0) { seen.push(s); cnt++; } if (!mm[0].length) re.lastIndex++; }
        if (seen.length) L.push('O2 ' + one.c.split('/').pop() + ' [' + p[0] + '] x' + seen.length + ': ' + seen.join('  ||  ').slice(0, 1200));
      }
    }
    L.push('O2 papi totali (' + epsAll.length + '): ' + epsAll.slice(0, 20).join(' | '));
    for (const e2 of epsAll.slice(0, 8)) {
      try {
        const r = await ondNav(OND_ORIGIN + e2, { 'accept': 'application/json,text/plain,*/*' }, 12000);
        const b = await r.text();
        const iIt = b.indexOf('Italy');
        L.push('O3 ' + e2 + ': HTTP ' + r.status + ' | len ' + b.length + ' | head: ' + b.slice(0, 110).replace(/\s+/g, ' ') + (iIt >= 0 ? ' | ITALY @' + iIt + ': ' + b.slice(Math.max(0, iIt - 120), iIt + 300).replace(/\s+/g, ' ') : ''));
      } catch (e) { L.push('O3 ' + e2 + ': ERR'); }
    }
  }
  try {
    const r = await ondPost(OND_ORIGIN + '/papi/hls-token', '{}');
    const b = await r.text();
    L.push('O4 POST /papi/hls-token {}: HTTP ' + r.status + ' | head: ' + b.slice(0, 200).replace(/\s+/g, ' '));
  } catch (e) { L.push('O4: ERR ' + (e && e.message ? e.message : String(e))); }
  L.push('OND AUTOMATICO FATTO.');
  if (mode === '2' && page.length > 100000) {
    // O5 (v10.66b): scansione indexOf a costo lineare (la versione con regex
    // annidate esauriva la CPU del worker su 845KB). Contesti +-120 attorno
    // alle keyword, max 5 occorrenze per keyword, dedup.
    const keys = ['papi', 'm3u8', '.php', 'token', 'Italy', 'iframe', '/play', 'live.php', 'stream'];
    for (const k of keys) {
      const seen = []; let cnt = 0, pos = 0;
      while (cnt < 5) {
        const i = page.indexOf(k, pos);
        if (i < 0) break;
        pos = i + k.length;
        const s = page.slice(Math.max(0, i - 100), i + 140).replace(/\s+/g, ' ');
        if (seen.indexOf(s) < 0) { seen.push('@' + i + ': ' + s); cnt++; }
      }
      if (seen.length) L.push('O5 [' + k + '] x' + cnt + ': ' + seen.join('  ||  ').slice(0, 1500));
    }
    const hosts = []; const reH = /https?:\/\/[a-zA-Z0-9.\-]+\.[a-z]{2,}/g; let m2; let n = 0;
    while ((m2 = reH.exec(page)) !== null && n < 400) { const h = m2[0]; if (hosts.indexOf(h) < 0 && hosts.length < 25) hosts.push(h); n++; }
    L.push('O5 host (' + hosts.length + '): ' + hosts.join(' | ').slice(0, 1200));
    const hrefs = []; const reA = /<a[^>]{0,150}href="([^"]{1,120})"/g; n = 0;
    while ((m2 = reA.exec(page)) !== null && n < 40) { const h = m2[1]; if (hrefs.indexOf(h) < 0 && hrefs.length < 15) hrefs.push(h); n++; }
    L.push('O5 href (' + hrefs.length + '): ' + hrefs.join(' | ').slice(0, 900));
    const dats = []; const reD = /data-[a-z-]+="[^"]{1,80}"/g; n = 0;
    while ((m2 = reD.exec(page)) !== null && n < 60) { const d = m2[0]; if (dats.indexOf(d) < 0 && dats.length < 15) dats.push(d); n++; }
    L.push('O5 data-attr (' + dats.length + '): ' + dats.join(' | ').slice(0, 900));
    const ifx = page.indexOf('function _0x');
    L.push('O5 decodificatore @' + ifx + ': ' + (ifx >= 0 ? page.slice(ifx, ifx + 300).replace(/\s+/g, ' ') : 'NO'));
    const iarr = page.indexOf("=['", ifx >= 0 ? ifx : 0);
    const iarr2 = iarr >= 0 ? iarr : page.indexOf('=["');
    L.push('O5 array @' + iarr + ': ' + (iarr >= 0 ? page.slice(iarr, iarr + 400).replace(/\s+/g, ' ') : (iarr2 >= 0 ? page.slice(iarr2, iarr2 + 400).replace(/\s+/g, ' ') : 'NO (tabelle con nomi diversi)')));
    L.push('O5 DEEP FATTO.');
  } else if (mode === '2') { L.push('O5 saltato: pagina non grande (probabile blocco); rilanciare.'); }
  if (mode === '3' && page.length > 100000) {
    // I1: tutti gli embed del JSON canali (dedup per nome)
    let m3;
    const embs = []; const names = []; const reEmb = /"name":\s*"([^"]{1,80})",\s*"sd":\s*\d,\s*"hd":\s*\d,\s*"embed":\s*"([^"]{1,220})"/g; let n3 = 0;
    while ((m3 = reEmb.exec(page)) !== null && n3 < 60) {
      if (names.indexOf(m3[1]) < 0) { names.push(m3[1]); embs.push(m3[1] + ' => ' + m3[2]); }
      n3++;
    }
    L.push('I1 canali nel JSON (' + names.length + '): ' + embs.slice(0, 20).join('  ||  ').slice(0, 2400));
    // I4: contesti Italy
    const ital = []; let p4 = 0, c4 = 0;
    while (c4 < 4) { const i4 = page.indexOf('Italy', p4); if (i4 < 0) break; p4 = i4 + 5; const s4 = page.slice(Math.max(0, i4 - 150), i4 + 260).replace(/\s+/g, ' '); if (ital.indexOf(s4) < 0) { ital.push('@' + i4 + ': ' + s4); c4++; } }
    L.push('I4 Italy (' + ital.length + '): ' + ital.join('  ||  ').slice(0, 1800));
    // I2: catena /c/<hash>.m3u8 su damitv.st (3 varianti referer, 1 canale)
    const hashes = []; const reH2 = /url=%2Fc%2F([a-f0-9]{8,24})\.m3u8/g; let h2 = 0;
    while ((m3 = reH2.exec(page)) !== null && h2 < 4) { if (hashes.indexOf(m3[1]) < 0) hashes.push(m3[1]); h2++; }
    L.push('I2 hash /c/ trovati (' + hashes.length + '): ' + hashes.join(' | ').slice(0, 200));
    if (hashes.length) {
      const refs = [null, 'https://damitv.st/', 'https://ondemand.st/'];
      for (const rf of refs) {
        try {
          const hh = { 'user-agent': UA_TEST, 'accept': '*/*' };
          if (rf) { hh['referer'] = rf; hh['origin'] = rf.replace(/\/+$/, ''); }
          const r = await testGet('https://damitv.st/c/' + hashes[0] + '.m3u8', hh, 12000);
          const b = await r.text();
          L.push('I2 GET /c/' + hashes[0] + '.m3u8 ref=' + (rf || 'NESSUNO') + ': HTTP ' + r.status + ' | len ' + b.length + ' | head: ' + b.slice(0, 120).replace(/\s+/g, ' ') + (b.indexOf('#EXTM3U') === 0 ? ' | OK m3u8' : ''));
        } catch (e) { L.push('I2 ref=' + rf + ': ERR ' + (e && e.message ? e.message : String(e))); }
      }
    }
    // I3: player embed
    const eid = (page.match(/embed\/\?id=([a-zA-Z0-9\-_]{2,60})/) || [])[1];
    if (eid) {
      try {
        const r = await ondNav('https://ondemand.st/embed/?id=' + eid, null, 12000);
        const b = await r.text();
        L.push('I3 embed /?id=' + eid + ': HTTP ' + r.status + ' | len ' + b.length + ' | head: ' + b.slice(0, 150).replace(/\s+/g, ' '));
      } catch (e) { L.push('I3: ERR ' + (e && e.message ? e.message : String(e))); }
    }
    L.push('MODE3 OND FATTO.');
  }
  if (mode === '4' && page.length > 100000) {
    // I5: dump del blocco JSON canali (dal primo "source": "hls")
    const iSrc = page.indexOf('"source": "hls"');
    L.push('I5 JSON canali @' + iSrc + ': ' + (iSrc >= 0 ? page.slice(iSrc, iSrc + 3600).replace(/\s+/g, ' ') : 'NO'));
    // I6: player embed: dtk + contesti chiave
    const eid = (page.match(/embed\/\?id=([a-zA-Z0-9\-_]{2,60})/) || [])[1];
    if (eid) {
      try {
        const r = await ondNav('https://ondemand.st/embed/?id=' + eid, null, 12000);
        const pb = await r.text();
        const dtk = (pb.match(/name="dtk" content="([^"]+)"/) || [])[1];
        L.push('I6 embed ' + eid + ': HTTP ' + r.status + ' | len ' + pb.length + ' | dtk: ' + (dtk || 'NO'));
        const ks = ['dmc_token', 'dmc_sup', '?st=', '&st=', '/c/', 'm3u8', 'papi', '.php', 'sup='];
        for (const k of ks) {
          const seen = []; let cnt = 0, pos = 0;
          while (cnt < 3) { const i = pb.indexOf(k, pos); if (i < 0) break; pos = i + k.length; const s = pb.slice(Math.max(0, i - 100), i + 140).replace(/\s+/g, ' '); if (seen.indexOf(s) < 0) { seen.push('@' + i + ': ' + s); cnt++; } }
          if (seen.length) L.push('I6 [' + k + ']: ' + seen.join('  ||  ').slice(0, 1100));
        }
        // I7: /c/<hash>.m3u8 con ?st=<dtk> e ?dmc_token=<dtk>
        const hash = (page.match(/url=%2Fc%2F([a-f0-9]{8,24})\.m3u8/) || [])[1];
        if (hash && dtk) {
          for (const qs of ['?st=' + dtk, '?dmc_token=' + dtk, '?token=' + dtk]) {
            try {
              const r2 = await testGet('https://damitv.st/c/' + hash + '.m3u8' + qs, { 'user-agent': UA_TEST, 'accept': '*/*', 'referer': 'https://damitv.st/' }, 12000);
              const b2 = await r2.text();
              L.push('I7 GET /c/' + hash + '.m3u8' + qs.slice(0, 12) + '...: HTTP ' + r2.status + ' | len ' + b2.length + ' | head: ' + b2.slice(0, 110).replace(/\s+/g, ' ') + (b2.indexOf('#EXTM3U') === 0 ? ' | OK m3u8' : ''));
            } catch (e) { L.push('I7 ' + qs.slice(0, 10) + ': ERR'); }
          }
        } else L.push('I7: hash o dtk mancanti');
      } catch (e) { L.push('I6: ERR ' + (e && e.message ? e.message : String(e))); }
    }
    L.push('MODE4 OND FATTO.');
  }
  if (mode === '5' && page.length > 100000) {
    // I8 (catena reale /c/, fonte: extractor DamiTv pubblici su GitHub):
    // GET (non POST) https://damitv.st/papi/hls-token con Referer+Origin
    // damitv.st -> {"tk","e"} (~12h, stesso token per ogni canale), poi
    // GET /c/<n>.m3u8?tk=<tk>&e=<e> con Referer https://damitv.st/.
    let tok = null;
    try {
      const r = await testGet('https://damitv.st/papi/hls-token', {
        'user-agent': UA_TEST, 'accept': 'application/json',
        'referer': 'https://damitv.st/', 'origin': 'https://damitv.st'
      }, 12000);
      const b = await r.text();
      L.push('I8 GET damitv.st/papi/hls-token: HTTP ' + r.status + ' | head: ' + b.slice(0, 220).replace(/\s+/g, ' '));
      try { const j = JSON.parse(b); if (j && j.tk) tok = j; } catch (e) { }
    } catch (e) { L.push('I8: ERR ' + (e && e.message ? e.message : String(e))); }
    const hash = (page.match(/url=%2Fc%2F([a-f0-9]{8,24})\.m3u8/) || [])[1] || '1ac9bf5091';
    const paths = ['/c/' + hash + '.m3u8', '/c/379.m3u8'];
    if (tok) {
      for (const p of paths) {
        try {
          const sep = p.indexOf('?') >= 0 ? '&' : '?';
          const r2 = await testGet('https://damitv.st' + p + sep + 'tk=' + encodeURIComponent(tok.tk) + '&e=' + tok.e, {
            'user-agent': UA_TEST, 'accept': '*/*', 'referer': 'https://damitv.st/'
          }, 12000);
          const b2 = await r2.text();
          L.push('I9 GET ' + p + '?tk=..: HTTP ' + r2.status + ' | len ' + b2.length + ' | head: ' + b2.slice(0, 300).replace(/\s+/g, ' ') + (b2.indexOf('#EXTM3U') === 0 ? ' | OK m3u8' : ''));
          for (const k of ['.image', 'tiktokcdn', 'byteoversea', '.php', 'EXT-X-KEY', 'URL:']) {
            const i = b2.indexOf(k);
            if (i >= 0) L.push('I9 [' + k + '] @' + i + ': ' + b2.slice(Math.max(0, i - 90), i + 150).replace(/\s+/g, ' '));
          }
        } catch (e) { L.push('I9 ' + p + ': ERR ' + (e && e.message ? e.message : String(e))); }
      }
    } else L.push('I9: token assente');
    // I10: griglia completa canali dal SSR (parse lineare, dedup per nome).
    const names = []; const pairs = [];
    const reN = /"name":\s*"([^"]{1,80})",\s*"sd":\s*\d,\s*"hd":\s*\d,\s*"embed":\s*"([^"]{1,220})"/g; let n5 = 0, m5;
    while ((m5 = reN.exec(page)) !== null && n5 < 500) {
      n5++;
      if (names.indexOf(m5[1]) < 0) { names.push(m5[1]); pairs.push(m5[1] + ' => ' + m5[2]); }
    }
    L.push('I10 canali SSR (' + names.length + ' su ' + n5 + '): ' + names.slice(0, 45).join(' | ').slice(0, 2400));
    const itPat = /ital|sky|dazn|eurosport|rai\b|mediaset|la7|sportitalia/i;
    const itCh = names.filter(function (x) { return itPat.test(x); });
    L.push('I10 IT-like (' + itCh.length + '): ' + itCh.slice(0, 30).join(' | ').slice(0, 1800));
    const itPairs = pairs.filter(function (x) { return itPat.test(x); });
    L.push('I10 IT embed: ' + itPairs.slice(0, 14).join('  ||  ').slice(0, 2200));
    L.push('MODE5 OND FATTO.');
  }
  if (mode === '6') {
    // M1 (v10.68): canali fissi 24/7 da /papi/matches/all (cat 24/7-streams,
    // id 247-...) su entrambi gli host; Italy-like nei titoli.
    const itPat = /ital|sky|dazn|eurosport|\brai\b|mediaset|la7|sportitalia/i;
    for (const h of ['https://ondemand.st', 'https://damitv.st']) {
      try {
        const r = await testGet(h + '/papi/matches/all', { 'user-agent': UA_TEST, 'accept': 'application/json', 'referer': h + '/' }, 15000);
        const b = await r.text();
        L.push('M1 ' + h + '/papi/matches/all: HTTP ' + r.status + ' | len ' + b.length);
        let cnt = 0, pos = 0; const ex = [];
        while (cnt < 200) { const i = b.indexOf('247-', pos); if (i < 0) break; pos = i + 4; cnt++; if (ex.length < 2) ex.push(b.slice(Math.max(0, i - 170), i + 70).replace(/\s+/g, ' ')); }
        L.push('M1 247- hits: ' + cnt + (ex.length ? ' | es: ' + ex.join('  ||  ').slice(0, 1100) : ''));
        const itT = []; const reT = /"title":\s*"([^"]{1,80})"/g; let mT, nT = 0;
        while ((mT = reT.exec(b)) !== null && nT < 900) { nT++; if (itPat.test(mT[1]) && itT.indexOf(mT[1]) < 0 && itT.length < 25) itT.push(mT[1]); }
        L.push('M1 titoli IT-like (' + itT.length + ' su ' + nT + '): ' + itT.join(' | ').slice(0, 1300));
        if (r.status === 200 && b.charAt(0) === '[') {
          try {
            const j = JSON.parse(b);
            const c247 = j.filter(function (x) { return x && (String(x.category || '') === '24/7-streams' || /^247-/.test(String(x.id || ''))); });
            const itC = c247.filter(function (x) { return itPat.test(String(x.title || '')); });
            L.push('M1 24/7 item: ' + c247.length + ' | IT: ' + itC.length + ' | es: ' + itC.slice(0, 10).map(function (x) { return x.id + '::' + x.title; }).join(' | ').slice(0, 1200));
          } catch (e) { }
        }
      } catch (e) { L.push('M1 ' + h + ': ERR ' + (e && e.message ? e.message : String(e))); }
    }
    // M2: extract-url per un id 247
    try {
      const r = await testGet('https://damitv.st/papi/extract-url/247-nfl-network', {
        'user-agent': UA_TEST, 'accept': 'application/json', 'referer': 'https://damitv.st/embed/?id=247-nfl-network'
      }, 12000);
      const b = await r.text();
      L.push('M2 extract-url/247-nfl-network: HTTP ' + r.status + ' | head: ' + b.slice(0, 220).replace(/\s+/g, ' '));
    } catch (e) { L.push('M2: ERR ' + (e && e.message ? e.message : String(e))); }
    // M3: /c/379.m3u8 con token: varianti referer + info redirect
    let tok = null;
    try {
      const r0 = await testGet('https://damitv.st/papi/hls-token', {
        'user-agent': UA_TEST, 'accept': 'application/json', 'referer': 'https://damitv.st/', 'origin': 'https://damitv.st'
      }, 12000);
      const b0 = await r0.text();
      try { const j = JSON.parse(b0); if (j && j.tk) tok = j; } catch (e) { }
      L.push('M3 token: ' + (tok ? 'tk=' + tok.tk + ' e=' + tok.e : 'NO (' + b0.slice(0, 100) + ')'));
    } catch (e) { L.push('M3 token: ERR ' + (e && e.message ? e.message : String(e))); }
    if (tok) {
      const vars = [
        ['ref player/jw', 'https://damitv.st/player/jw/?url=%2Fc%2F379.m3u8'],
        ['ref player/hls', 'https://damitv.st/player/hls/?url=%2Fc%2F379.m3u8'],
        ['ref embed', 'https://damitv.st/embed/?id=247-nfl-network']
      ];
      for (const v of vars) {
        try {
          const r2 = await testGet('https://damitv.st/c/379.m3u8?tk=' + encodeURIComponent(tok.tk) + '&e=' + tok.e, {
            'user-agent': UA_TEST, 'accept': '*/*', 'referer': v[1]
          }, 12000);
          const b2 = await r2.text();
          const ct = r2.headers && r2.headers.get ? r2.headers.get('content-type') : '';
          L.push('M3 [' + v[0] + ']: HTTP ' + r2.status + ' | url ' + (r2.url || '?') + ' | ct ' + ct + ' | len ' + b2.length + ' | head: ' + b2.slice(0, 120).replace(/\s+/g, ' ') + (b2.indexOf('#EXTM3U') === 0 ? ' | OK m3u8' : ''));
        } catch (e) { L.push('M3 [' + v[0] + ']: ERR ' + (e && e.message ? e.message : String(e))); }
      }
    }
    // M4: player reale damitv.st/player/hls/?v=542 (dtk + contesti)
    try {
      const r = await testGet('https://damitv.st/player/hls/?v=542&url=%2Fc%2F1ac9bf5091.m3u8&name=NFL%20RedZone', {
        'user-agent': UA_TEST, 'accept': 'text/html,*/*',
        'referer': 'https://ondemand.st/livetv'
      }, 12000);
      const pb = await r.text();
      const dtk = (pb.match(/name="dtk" content="([^"]+)"/) || [])[1];
      L.push('M4 player/hls v=542: HTTP ' + r.status + ' | len ' + pb.length + ' | dtk: ' + (dtk || 'NO') + ' | head: ' + pb.slice(0, 140).replace(/\s+/g, ' '));
      const scr = []; const reS6 = /<script[^>]+src="([^"]+)"/g; let mS6, nS6 = 0;
      while ((mS6 = reS6.exec(pb)) !== null && nS6 < 8) { scr.push(mS6[1]); nS6++; }
      L.push('M4 script: ' + (scr.join(' | ') || 'NESSUNO'));
      for (const k of ['dmc_token', 'dmc_sup', '?st=', '&st=', '/c/', 'papi', 'token', '.php', 'sup']) {
        const seen = []; let c6 = 0, p6 = 0;
        while (c6 < 2) { const i = pb.indexOf(k, p6); if (i < 0) break; p6 = i + k.length; const s = pb.slice(Math.max(0, i - 100), i + 140).replace(/\s+/g, ' '); if (seen.indexOf(s) < 0) { seen.push('@' + i + ': ' + s); c6++; } }
        if (seen.length) L.push('M4 [' + k + ']: ' + seen.join('  ||  ').slice(0, 900));
      }
    } catch (e) { L.push('M4: ERR ' + (e && e.message ? e.message : String(e))); }
    // M5: probe endpoint griglia canali su ondemand.st
    for (const ep of ['/papi/channels', '/papi/livetv', '/papi/tv', '/papi/channels/all', '/papi/api/channels', '/papi/api/livetv', '/papi/tv-channels']) {
      try {
        const r = await testGet('https://ondemand.st' + ep, { 'user-agent': UA_TEST, 'accept': 'application/json', 'referer': 'https://ondemand.st/livetv' }, 9000);
        const b = await r.text();
        L.push('M5 ' + ep + ': HTTP ' + r.status + ' | len ' + b.length + ' | head: ' + b.slice(0, 100).replace(/\s+/g, ' '));
      } catch (e) { L.push('M5 ' + ep + ': ERR'); }
    }
    L.push('MODE6 OND FATTO.');
  }
  if (mode === '7') {
    // N1 (v10.69): catena pulita extract-url -> hlsUrl (messi.damitv.st,
    // /live-hls/channel/<slug>/playlist.m3u8?tk&e): verificare playlist reale.
    for (const id of ['247-nfl-network', '247-dl-70']) {
      try {
        const r = await testGet('https://damitv.st/papi/extract-url/' + id, {
          'user-agent': UA_TEST, 'accept': 'application/json', 'referer': 'https://damitv.st/embed/?id=' + id
        }, 12000);
        const b = await r.text();
        L.push('N1 ' + id + ': HTTP ' + r.status + ' | ' + b.slice(0, 260).replace(/\s+/g, ' '));
        let hu = (b.match(/"hlsUrl":"([^"]+)"/) || [])[1];
        if (hu) {
          const u = hu.replace(/\\u002F/g, '/').replace(/\\\//g, '/');
          const r2 = await testGet(u, { 'user-agent': UA_TEST, 'accept': '*/*', 'referer': 'https://damitv.st/' }, 12000);
          const b2 = await r2.text();
          L.push('N1 ' + id + ' playlist: HTTP ' + r2.status + ' | len ' + b2.length + ' | head: ' + b2.slice(0, 400).replace(/\s+/g, ' ') + (b2.indexOf('#EXTM3U') === 0 ? ' | OK m3u8' : ''));
        }
      } catch (e) { L.push('N1 ' + id + ': ERR ' + (e && e.message ? e.message : String(e))); }
    }
    // N2: tutti i 24/7 di matches/all + IT-like in /papi/api/streams
    try {
      const r = await testGet('https://damitv.st/papi/matches/all', { 'user-agent': UA_TEST, 'accept': 'application/json', 'referer': 'https://damitv.st/' }, 15000);
      const j = JSON.parse(await r.text());
      const c247 = (Array.isArray(j) ? j : []).filter(function (x) { return x && (String(x.category || '') === '24/7-streams' || /^247-/.test(String(x.id || ''))); });
      L.push('N2 24/7 (' + c247.length + '): ' + c247.slice(0, 20).map(function (x) { return x.id + '::' + x.title; }).join(' | ').slice(0, 2000));
    } catch (e) { L.push('N2: ERR ' + (e && e.message ? e.message : String(e))); }
    try {
      const r = await testGet('https://damitv.st/papi/api/streams', { 'user-agent': UA_TEST, 'accept': 'application/json', 'referer': 'https://damitv.st/' }, 15000);
      const b = await r.text();
      const itT = []; const reS7 = /"name":\s*"([^"]{1,80})"/g; let mS7, nS7 = 0;
      const itPat7 = /ital|sky|dazn|eurosport|\brai\b|mediaset|la7|sportitalia/i;
      while ((mS7 = reS7.exec(b)) !== null && nS7 < 900) { nS7++; if (itPat7.test(mS7[1]) && itT.indexOf(mS7[1]) < 0 && itT.length < 25) itT.push(mS7[1]); }
      L.push('N2 api/streams: HTTP ' + r.status + ' | len ' + b.length + ' | IT-like (' + itT.length + ' su ' + nS7 + '): ' + itT.join(' | ').slice(0, 1200));
    } catch (e) { L.push('N2 streams: ERR ' + (e && e.message ? e.message : String(e))); }
    // N3: probe /papi/tv/ (route esiste: player usa /papi/tv/ come classe URL)
    for (const p of ['all', 'list', 'channels', 'index', '1', '542', 'ita', 'italia', '247-nfl-network']) {
      try {
        const r = await testGet('https://ondemand.st/papi/tv/' + p, { 'user-agent': UA_TEST, 'accept': 'application/json', 'referer': 'https://ondemand.st/livetv' }, 9000);
        const b = await r.text();
        L.push('N3 /papi/tv/' + p + ': HTTP ' + r.status + ' | len ' + b.length + ' | head: ' + b.slice(0, 120).replace(/\s+/g, ' '));
      } catch (e) { L.push('N3 /papi/tv/' + p + ': ERR'); }
    }
    // N4: cosa contiene davvero la pagina /livetv (conteggi + contesti italy)
    const cnts = [['"embed"', /"embed"/g], ['embed/?id=', /embed\/\?id=/g], ['247-', /247-/g], ['"source": "hls"', /"source": "hls"/g], ['/c/', /\/c\//g], ['live-hls', /live-hls/g], ['papi/tv', /papi\/tv/g]];
    for (const c of cnts) L.push('N4 count ' + c[0] + ': ' + (page.match(c[1]) || []).length);
    const itCtx = []; let p7 = 0, c7 = 0;
    while (c7 < 4) { const i = page.toLowerCase().indexOf('italy', p7); if (i < 0) break; p7 = i + 5; itCtx.push('@' + i + ': ' + page.slice(Math.max(0, i - 130), i + 170).replace(/\s+/g, ' ')); c7++; }
    L.push('N4 italy (' + itCtx.length + '): ' + itCtx.join('  ||  ').slice(0, 1600));
    L.push('MODE7 OND FATTO.');
  }
  if (mode === '8') {
    // P1 (v10.70): item Italy-like in /papi/api/streams con id + embed.
    const itPat8 = /ital|dazn|sky sport|eurosport|\brai\b|mediaset|la7|sportitalia|premium sport|twentyseven/i;
    let firstIt = null;
    try {
      const r = await testGet('https://damitv.st/papi/api/streams', { 'user-agent': UA_TEST, 'accept': 'application/json', 'referer': 'https://damitv.st/' }, 15000);
      const j = JSON.parse(await r.text());
      const groups = (j && j.success && Array.isArray(j.streams)) ? j.streams : [];
      const its = [];
      for (const g of groups) {
        if (!g || !Array.isArray(g.streams)) continue;
        for (const s of g.streams) {
          if (!s || !s.name || !itPat8.test(String(s.name))) continue;
          const srcs = (Array.isArray(s.sources) ? s.sources : []).map(function (x) { return (x && x.embed) ? x.embed : (x ? (x.source || '?') + ':' + (x.id || '?') : '?'); });
          its.push({ id: s.id, name: s.name, cat: g.category, st: s.status, starts: s.starts_at, srcs: srcs });
        }
      }
      L.push('P1 IT-like (' + its.length + '):');
      for (const it of its.slice(0, 10)) {
        L.push('P1 - ' + it.id + ' :: ' + it.name + ' | cat ' + it.cat + ' | st ' + it.st + ' | ' + (it.srcs.join(' ; ') || 'no src').slice(0, 300));
      }
      firstIt = its.find(function (x) { return Array.isArray(x.srcs) && x.srcs.some(function (u) { return String(u).indexOf('embed/?id=') >= 0 || String(u).indexOf('/c/') >= 0; }); }) || its[0] || null;
    } catch (e) { L.push('P1: ERR ' + (e && e.message ? e.message : String(e))); }
    // P2: extract-url su un item Italy
    if (firstIt) {
      const id8 = firstIt.id;
      try {
        const r = await testGet('https://damitv.st/papi/extract-url/' + id8, {
          'user-agent': UA_TEST, 'accept': 'application/json', 'referer': 'https://damitv.st/embed/?id=' + id8
        }, 12000);
        const b = await r.text();
        L.push('P2 extract-url/' + id8 + ' (' + firstIt.name + '): HTTP ' + r.status + ' | ' + b.slice(0, 300).replace(/\s+/g, ' '));
        let hu = (b.match(/"hlsUrl":"([^"]+)"/) || [])[1];
        if (hu) {
          const u = hu.replace(/\\u002F/g, '/').replace(/\\\//g, '/');
          const r2 = await testGet(u, { 'user-agent': UA_TEST, 'accept': '*/*', 'referer': 'https://damitv.st/' }, 12000);
          const b2 = await r2.text();
          L.push('P2 playlist: HTTP ' + r2.status + ' | len ' + b2.length + ' | head: ' + b2.slice(0, 380).replace(/\s+/g, ' ') + (b2.indexOf('#EXTM3U') === 0 ? ' | OK m3u8' : ''));
        }
      } catch (e) { L.push('P2: ERR ' + (e && e.message ? e.message : String(e))); }
    } else L.push('P2: nessun item Italy con embed');
    L.push('MODE8 OND FATTO.');
  }
  if (mode === '9') {
    // Q1 (v10.71): item Italy in api/streams: contesti grezzi con inizio item.
    try {
      const r = await testGet('https://damitv.st/papi/api/streams', { 'user-agent': UA_TEST, 'accept': 'application/json', 'referer': 'https://damitv.st/' }, 15000);
      const b = await r.text();
      L.push('Q1 api/streams: HTTP ' + r.status + ' | len ' + b.length);
      for (const k of ['"DAZN Italia"', 'Calcio Italy', '"DAZN ZONA', 'Sky Sport B', 'Eurosport']) {
        let pos = 0, c9 = 0;
        while (c9 < 2) {
          const i = b.indexOf(k, pos); if (i < 0) break; pos = i + k.length; c9++;
          let st = b.lastIndexOf('{"id"', i);
          L.push('Q1 [' + k + '] @' + i + ': ' + b.slice(st < 0 ? Math.max(0, i - 200) : st, i + 500).replace(/\s+/g, ' ').slice(0, 700));
        }
      }
    } catch (e) { L.push('Q1: ERR ' + (e && e.message ? e.message : String(e))); }
    // Q2: /c/<hex> su messi.damitv.st (host della griglia) con token fresco.
    let tok9 = null;
    try {
      const r0 = await testGet('https://damitv.st/papi/hls-token', { 'user-agent': UA_TEST, 'accept': 'application/json', 'referer': 'https://damitv.st/', 'origin': 'https://damitv.st' }, 12000);
      const b0 = await r0.text();
      try { const j = JSON.parse(b0); if (j && j.tk) tok9 = j; } catch (e) { }
    } catch (e) { }
    L.push('Q2 token: ' + (tok9 ? 'ok' : 'NO'));
    if (tok9) {
      for (const qs of ['?tk=' + encodeURIComponent(tok9.tk) + '&e=' + tok9.e, '']) {
        try {
          const r2 = await testGet('https://messi.damitv.st/c/9f5dca47df.m3u8' + qs, { 'user-agent': UA_TEST, 'accept': '*/*', 'referer': 'https://damitv.st/' }, 12000);
          const b2 = await r2.text();
          L.push('Q2 GET /c/9f5dca47df.m3u8' + (qs ? ' tk&e' : ' plain') + ': HTTP ' + r2.status + ' | len ' + b2.length + ' | head: ' + b2.slice(0, 220).replace(/\s+/g, ' ') + (b2.indexOf('#EXTM3U') === 0 ? ' | OK m3u8' : ''));
        } catch (e) { L.push('Q2: ERR ' + (e && e.message ? e.message : String(e))); }
      }
    }
    L.push('MODE9 OND FATTO.');
  }
  if (mode === '10') {
    // R1 (v10.72): eventi LIVE in api/streams -> extract-url -> playlist.
    let live = [];
    try {
      const r = await testGet('https://damitv.st/papi/api/streams', { 'user-agent': UA_TEST, 'accept': 'application/json', 'referer': 'https://damitv.st/' }, 15000);
      const j = JSON.parse(await r.text());
      const groups = (j && j.success && Array.isArray(j.streams)) ? j.streams : [];
      for (const g of groups) {
        if (!g || !Array.isArray(g.streams)) continue;
        for (const s of g.streams) {
          if (!s || s.status !== 'live' || !s.id) continue;
          live.push({ id: s.id, name: s.name, lg: g.category || s.league || '' });
          if (live.length >= 6) break;
        }
        if (live.length >= 6) break;
      }
      L.push('R1 live (' + live.length + '): ' + live.map(function (x) { return x.id + '::' + x.name; }).join(' | ').slice(0, 1000));
    } catch (e) { L.push('R1: ERR ' + (e && e.message ? e.message : String(e))); }
    for (const it of live.slice(0, 3)) {
      try {
        const r = await testGet('https://damitv.st/papi/extract-url/' + it.id, {
          'user-agent': UA_TEST, 'accept': 'application/json', 'referer': 'https://damitv.st/embed/?id=' + encodeURIComponent(it.id)
        }, 12000);
        const b = await r.text();
        let hu = (b.match(/"hlsUrl":"([^"]+)"/) || [])[1];
        L.push('R2 extract-url/' + it.id + ' (' + it.name + '): HTTP ' + r.status + ' | ' + (hu ? 'hlsUrl OK' : b.slice(0, 120).replace(/\s+/g, ' ')));
        if (hu) {
          const u = hu.replace(/\\u002F/g, '/').replace(/\\\//g, '/');
          const r2 = await testGet(u, { 'user-agent': UA_TEST, 'accept': '*/*', 'referer': 'https://damitv.st/' }, 12000);
          const b2 = await r2.text();
          L.push('R2 playlist: HTTP ' + r2.status + ' | len ' + b2.length + ' | head: ' + b2.slice(0, 260).replace(/\s+/g, ' ') + (b2.indexOf('#EXTM3U') === 0 ? ' | OK m3u8' : ''));
          break;
        }
      } catch (e) { L.push('R2 ' + it.id + ': ERR ' + (e && e.message ? e.message : String(e))); }
    }
    // R3: /papi/tv/<id> su damitv (classe URL del player)
    for (const tv of ['247-nfl-network', 'mm-own-b1d5bf3d09']) {
      try {
        const r = await testGet('https://damitv.st/papi/tv/' + tv, { 'user-agent': UA_TEST, 'accept': '*/*', 'referer': 'https://damitv.st/' }, 10000);
        const b = await r.text();
        L.push('R3 damitv /papi/tv/' + tv + ': HTTP ' + r.status + ' | ct ' + (r.headers && r.headers.get ? r.headers.get('content-type') : '?') + ' | head: ' + b.slice(0, 130).replace(/\s+/g, ' '));
      } catch (e) { L.push('R3 ' + tv + ': ERR'); }
    }
    L.push('MODE10 OND FATTO.');
  }
}
// v10.71: i 7 PLAYER di watch.php (provider che ruotano entro ore, il 7mo
// segnalato funzionante dall'utente). Enumerazione data-url su thedaddy.li
// (poi .pk), P7 PRIMO, per ognuno: pagina player, premiumtv 2-hop, SRC chiaro.
async function testDaddy7(ch, L, u) {
  const modeJ = u ? (u.searchParams.get('mode') || '') : '';
  if (modeJ.indexOf('js') === 0) {
    // dump raw di daddy.min.js per reverse offline: &mode=js<offset>
    const off = parseInt(modeJ.slice(2), 10) || 0;
    try {
      const rj = await testGet('https://dembed.st/premiumtv/daddy.min.js?v=1796719647', { 'user-agent': UA_TEST, 'accept': '*/*', 'referer': 'https://dembed.st/premiumtv/daddy.php' }, 12000);
      const bj = await rj.text();
      L.push('DUMP len ' + bj.length + ' | slice ' + off + '-' + (off + 18000));
      L.push(bj.slice(off, off + 18000));
    } catch (e) { L.push('DUMP ERR ' + (e && e.message)); }
    return R(L.join('\n'), 200, TXT());
  }
  const c = CHANNELS.find(function (x) { return x.slug === ch; }) || CHANNELS.find(function (x) { return x.daddy; });
  const id = c && c.daddy;
  L.push('D0 ' + ch + ' -> daddy id ' + id + (c ? ' (' + c.slug + ')' : ''));
  if (!id) { L.push('D0: canale senza id daddy'); return; }
  for (const base of ['https://thedaddy.li', 'https://thedaddy.pk']) {
    const nav = getNavHeaders(base + '/', ch + '|daddy');
    let html = '';
    try {
      const r = await testGet(base + '/watch.php?id=' + id, nav, 10000);
      html = r.status < 400 ? await r.text() : '';
      L.push('D1 watch ' + base.replace('https://', '') + ': HTTP ' + r.status + ' | len ' + html.length);
    } catch (e) { L.push('D1 ' + base + ': ERR ' + (e && e.message)); continue; }
    if (!html) continue;
    const urls = []; const seen = new Set();
    for (const m of html.matchAll(/data-url=["']([^"']+)["']/gi)) {
      let p = m[1];
      if (!/^https?:/i.test(p)) p = base + (p.charAt(0) === '/' ? '' : '/') + p;
      if (!seen.has(p)) { seen.add(p); urls.push(p); }
    }
    L.push('D2 player (' + urls.length + '): ' + urls.map(function (u) { return u.replace('https://', ''); }).join(' | ').slice(0, 1100));
    const order = urls.slice(6).concat(urls.slice(0, 6));
    let found = null;
    for (let i = 0; i < order.length && !found; i++) {
      const u = order[i];
      const lab = (i === 0 && urls.length > 6 ? 'P7' : 'P' + (urls.indexOf(u) + 1));
      try {
        const r1 = await testGet(u, nav, 10000);
        if (r1.status >= 400) { L.push('D3 ' + lab + ' ' + u.replace('https://', '').slice(0, 80) + ': HTTP ' + r1.status); continue; }
        const h1 = await r1.text();
        const pm = (h1.match(/https?:\/\/[^"'\s)]+\/premiumtv\/daddy\d*\.php\?id=\d+/i) || [])[0] || null;
        const srcM = (h1.match(/(?:const|var|let)\s+SRC\s*=\s*["']([^"']+\.m3u8[^"']*)["']/i) || [])[1] || null;
        const mk = /data-config|_econfig|loadStreamUrl|atob\(/.test(h1) ? 'SI' : 'no';
        L.push('D3 ' + lab + ' ' + u.replace('https://', '').slice(0, 80) + ': len ' + h1.length + ' | premTV ' + (pm ? pm.replace('https://', '') : '-') + ' | SRC ' + (srcM || '-') + ' | marker ' + mk);
        if (pm) {
          const po = dlhdOriginOf(pm) + '/';
          const r2 = await testGet(pm, nav, 10000);
          if (r2.status < 400) {
            const mu = extractMasterFromPlayer(await r2.text());
            if (mu) {
              const r3 = await testGet(mu, getBrowserHeaders(po, ch + '|daddy'), 10000);
              const mt = r3.status < 400 ? await r3.text() : '';
              L.push('D4 ' + lab + ' master ' + mu.replace('https://', '').slice(0, 90) + ': HTTP ' + r3.status + (mt.indexOf('#EXTM3U') === 0 ? ' | OK m3u8' : ''));
              if (mt.indexOf('#EXTM3U') === 0) found = { u: mu, ref: po };
              else if (r3.status === 403 && mu.indexOf('.m3u8') > 0) {
                // D6: ultimo reto dembed: token /api/playlist-token?slug= (Origin embed)
                const eOrig = new URL(mu).origin;
                const slug6 = (mu.match(/premium\d+/i) || ['premium' + id])[0];
                try {
                  const r5 = await testGet(eOrig + '/api/playlist-token?slug=' + slug6, { 'user-agent': UA_TEST, 'accept': 'application/json', 'referer': pm, 'origin': po.replace(/\/$/, '') }, 10000);
                  const tb = await r5.text();
                  L.push('D6 token ' + eOrig + '/api/playlist-token?slug=' + slug6 + ': HTTP ' + r5.status + ' | ' + tb.slice(0, 150).replace(/\s+/g, ' '));
                  const tk6 = (tb.match(/"token":\s*"([^"]+)"/) || (tb.match(/"([A-Za-z0-9_\-\.]{16,})"/) || [null, null]))[1];
                  if (tk6) {
                    for (const v6 of ['?token=' + tk6, '?tk=' + tk6]) {
                      const r6 = await testGet(mu + v6, getBrowserHeaders(po, ch + '|daddy'), 10000);
                      const t6 = r6.status < 400 ? await r6.text() : '';
                      L.push('D6 master' + v6.slice(0, 7) + ': HTTP ' + r6.status + (t6.indexOf('#EXTM3U') === 0 ? ' | OK m3u8' : ''));
                      if (t6.indexOf('#EXTM3U') === 0) { found = { u: mu + v6, ref: po }; break; }
                    }
                  }
                } catch (e) { L.push('D6: ERR ' + (e && e.message)); }
              }
            } else L.push('D4 ' + lab + ': nessun master');
          } else L.push('D4 ' + lab + ' premTV HTTP ' + r2.status);
        }
        if (!found && srcM) {
          const r4 = await testGet(srcM, getBrowserHeaders(dlhdOriginOf(srcM) + '/', ch + '|daddy'), 10000);
          const t4 = r4.status < 400 ? await r4.text() : '';
          L.push('D5 ' + lab + ' SRC ' + srcM.replace('https://', '').slice(0, 90) + ': HTTP ' + r4.status + (t4.indexOf('#EXTM3U') === 0 ? ' | OK m3u8' : ''));
          if (t4.indexOf('#EXTM3U') === 0) found = { u: srcM, ref: dlhdOriginOf(srcM) + '/' };
        }
      } catch (e) { L.push('D3 ' + lab + ': ERR ' + (e && e.message)); }
    }
    if (found) { L.push('RISULTATO: player OK su ' + base.replace('https://', '')); return; }
  }
  // D7 (v10.73): catena tk da devtools utente: la pagina dembed fornisce
  // tk=<exp>.<b64(ip)>.<md5> -> /api/playlist-token?slug=premium<id>&tk=<tk>
  // -> JSON token -> master index.m3u8?t=<token>&_=<ms> (Origin dembed.st).
  {
    const pm7 = 'https://dembed.st/premiumtv/daddy.php?id=' + id;
    try {
      const r7 = await testGet(pm7, getBrowserHeaders('https://dembed.st/', ch + '|daddy'), 10000);
      const h7 = r7.status < 400 ? await r7.text() : '';
      L.push('D7 dembed page: HTTP ' + r7.status + ' | len ' + h7.length);
      const tks = []; const reTk = /[0-9]{10}\.[A-Za-z0-9+/=]{12,30}\.[a-f0-9]{32}/g; let m7;
      while ((m7 = reTk.exec(h7)) !== null && tks.length < 4) if (tks.indexOf(m7[0]) < 0) tks.push(m7[0]);
      for (const k of ['tk', 'CHAL', 'playlist-token', 'challenge']) {
        const seen = []; let c7 = 0, p7 = 0;
        while (c7 < 2) { const i = h7.indexOf(k, p7); if (i < 0) break; p7 = i + k.length; const s = h7.slice(Math.max(0, i - 90), i + 130).replace(/\s+/g, ' '); if (seen.indexOf(s) < 0) { seen.push('@' + i + ': ' + s); c7++; } }
        if (seen.length) L.push('D7 [' + k + ']: ' + seen.join('  ||  ').slice(0, 900));
      }
      L.push('D7 tk trovati (' + tks.length + '): ' + tks.join(' | ').slice(0, 420));
      for (const tk of tks.slice(0, 2)) {
        try {
          const r8 = await testGet('https://edge.wedd48c.top/api/playlist-token?slug=premium' + id + '&tk=' + encodeURIComponent(tk), { 'user-agent': UA_TEST, 'accept': '*/*', 'referer': 'https://dembed.st/', 'origin': 'https://dembed.st' }, 10000);
          const tb = await r8.text();
          L.push('D7 playlist-token con tk: HTTP ' + r8.status + ' | ' + tb.slice(0, 170).replace(/\s+/g, ' '));
          const tok8 = (tb.match(/"token":\s*"([^"]+)"/) || [])[1] || (/^[0-9]{10}\.[A-Za-z0-9+/=]+\.[a-f0-9]{32}$/.test(tb.trim()) ? tb.trim() : null);
          if (tok8) {
            const mu8 = 'https://edge.wedd48c.top/premium' + id + '/index.m3u8?t=' + encodeURIComponent(tok8) + '&_=' + Date.now();
            const r9 = await testGet(mu8, { 'user-agent': UA_TEST, 'accept': '*/*', 'referer': 'https://dembed.st/', 'origin': 'https://dembed.st' }, 10000);
            const t9 = r9.status < 400 ? await r9.text() : '';
            L.push('D7 master t=: HTTP ' + r9.status + (t9.indexOf('#EXTM3U') === 0 ? ' | OK m3u8' : ' | head: ' + t9.slice(0, 110).replace(/\s+/g, ' ')));
            if (t9.indexOf('#EXTM3U') === 0) break;
          }
        } catch (e) { L.push('D7 token: ERR ' + (e && e.message)); }
      }
    } catch (e) { L.push('D7: ERR ' + (e && e.message)); }
  }
  // D8 (v10.74): daddy.min.js e' il generatore del tk (CHAL n/e/m + Turnstile
  // TSITE nel page). Contesti dei punti chiave per ricostruire la formula.
  let bj = '';
  for (const ju of ['https://dembed.st/premiumtv/daddy.min.js?v=1796719647', 'https://dembed.st/premiumtv/daddy.min.js', 'https://dembed.st/js/daddy.min.js']) {
    try {
      const rj = await testGet(ju, { 'user-agent': UA_TEST, 'accept': '*/*', 'referer': 'https://dembed.st/premiumtv/daddy.php?id=' + id }, 10000);
      bj = rj.status < 400 ? await rj.text() : '';
      L.push('D8 ' + ju.replace('https://dembed.st', '') + ': HTTP ' + rj.status + ' | len ' + bj.length);
      if (bj) break;
    } catch (e) { L.push('D8 ' + ju + ': ERR ' + (e && e.message)); }
  }
  if (bj) {
    for (const k of ['tk', 'playlist-token', 'md5', 'MD5', 'turnstile', 'CHAL', 'btoa', 'index.m3u8', 'sha', 'digest']) {
      const seen = []; let c8 = 0, p8 = 0;
      while (c8 < 3) { const i = bj.indexOf(k, p8); if (i < 0) break; p8 = i + k.length; const s = bj.slice(Math.max(0, i - 110), i + 160).replace(/\s+/g, ' '); if (seen.indexOf(s) < 0) { seen.push('@' + i + ': ' + s); c8++; } }
      if (seen.length) L.push('D8 [' + k + ']: ' + seen.join('  ||  ').slice(0, 1500));
    }
  }
  // D9 (v10.75): tk fornito dall'utente (devtools). Il tk e' mintato dal
  // server dembed dopo validazione Turnstile + HMAC(proofKey, CHANNEL|n|e),
  // quindi non forgiabile dal worker: si riusa quello del browser finche'
  // valido (exp = primo campo, unix sec). &tk=<tk> [&slug=premium577]
  // Oppure &mu=<master url> per provare direttamente il master.
  const uTk = u ? (u.searchParams.get('tk') || '') : '';
  const uMu = u ? (u.searchParams.get('mu') || '') : '';
  const uSlug = u ? (u.searchParams.get('slug') || '') : '';
  if (uMu) {
    try {
      const rm = await testGet(uMu, { 'user-agent': UA_TEST, 'accept': '*/*', 'referer': 'https://dembed.st/', 'origin': 'https://dembed.st' }, 10000);
      const tm = rm.status < 400 ? await rm.text() : '';
      L.push('D9 master diretto: HTTP ' + rm.status + (tm.indexOf('#EXTM3U') === 0 ? ' | OK m3u8 | ' + tm.slice(0, 200).replace(/\s+/g, ' ') : ' | head: ' + tm.slice(0, 140).replace(/\s+/g, ' ')));
    } catch (e) { L.push('D9 master: ERR ' + (e && e.message)); }
  }
  if (uTk) {
    const slugs = [];
    if (uSlug) slugs.push(uSlug);
    const defSlug = 'premium' + id;
    if (slugs.indexOf(defSlug) < 0) slugs.push(defSlug);
    if (slugs.indexOf('premium577') < 0) slugs.push('premium577');
    const expTk = parseInt(uTk.split('.')[0], 10) || 0;
    const secLeft = expTk - Math.floor(Date.now() / 1000);
    L.push('D9 tk exp ' + expTk + ' | residuo ' + (secLeft > 0 ? secLeft + 's' : 'SCADUTO'));
    for (const sl of slugs) {
      try {
        const r8 = await testGet('https://edge.wedd48c.top/api/playlist-token?slug=' + sl + '&tk=' + encodeURIComponent(uTk), { 'user-agent': UA_TEST, 'accept': '*/*', 'referer': 'https://dembed.st/', 'origin': 'https://dembed.st' }, 10000);
        const tb = await r8.text();
        L.push('D9 ' + sl + ' playlist-token: HTTP ' + r8.status + ' | ' + tb.slice(0, 180).replace(/\s+/g, ' '));
        const tok8 = (tb.match(/"token":\s*"([^"]+)"/) || [])[1] || (/^[0-9]{10}\.[A-Za-z0-9+/=]+\.[a-f0-9]{32}$/.test(tb.trim()) ? tb.trim() : null);
        if (tok8) {
          const mu8 = 'https://edge.wedd48c.top/' + sl + '/index.m3u8?t=' + encodeURIComponent(tok8) + '&_=' + Date.now();
          const r9 = await testGet(mu8, { 'user-agent': UA_TEST, 'accept': '*/*', 'referer': 'https://dembed.st/', 'origin': 'https://dembed.st' }, 10000);
          const t9 = r9.status < 400 ? await r9.text() : '';
          L.push('D9 ' + sl + ' master: HTTP ' + r9.status + (t9.indexOf('#EXTM3U') === 0 ? ' | OK m3u8 | ' + t9.slice(0, 220).replace(/\s+/g, ' ') : ' | head: ' + t9.slice(0, 140).replace(/\s+/g, ' ')));
        }
      } catch (e) { L.push('D9 ' + sl + ': ERR ' + (e && e.message)); }
    }
  }
  // D10 (v10.75): i player P2-P6 non hanno il marker dembed: cerco backend
  // alternativi senza tk (host esterni, .m3u8, iframe, stamat) nelle pagine.
  const SKIP_H = ['thedaddy.li', 'dembed.st', 'challenges.cloudflare.com', 'www.google.com', 'fonts.googleapis.com', 'fonts.gstatic.com', 'www.w3.org', 'ajax.googleapis.com'];
  for (const pl of ['cast', 'watch', 'plus', 'casting', 'player']) {
    try {
      const rp = await testGet('https://thedaddy.li/' + pl + '/stream-' + id + '.php', { 'user-agent': UA_TEST, 'accept': 'text/html,*/*', 'referer': 'https://thedaddy.li/watch.php?id=' + id }, 12000);
      const hp = rp.status < 400 ? await rp.text() : '';
      if (!hp) { L.push('D10 ' + pl + ': HTTP ' + rp.status); continue; }
      const urls = {}; let mp;
      const reU = /https?:\/\/[a-zA-Z0-9.-]+[^\s'"<>\\]*/g;
      while ((mp = reU.exec(hp)) !== null) {
        try { const d = new URL(mp[0]).hostname; if (SKIP_H.indexOf(d) >= 0) continue; urls[d] = (urls[d] || 0) + 1; } catch (e) {}
      }
      const doms = Object.keys(urls).sort((a, b) => urls[b] - urls[a]).slice(0, 6).map(d => d + 'x' + urls[d]);
      const marks = [];
      for (const k of ['.m3u8', 'stamat', 'cvltjacdboidu', 'wo=1', 'premTV', 'premiumtv', 'video.src', 'jwplayer', 'hls.loadSource', 'file:']) {
        const i10 = hp.indexOf(k);
        if (i10 >= 0) marks.push(k + '@' + i10 + ': ' + hp.slice(i10, i10 + 130).replace(/\s+/g, ' '));
      }
      L.push('D10 ' + pl + ': HTTP ' + rp.status + ' | host [' + doms.join(', ') + ']');
      if (marks.length) L.push('D10 ' + pl + ' marks: ' + marks.join('  ||  ').slice(0, 1100));
    } catch (e) { L.push('D10 ' + pl + ': ERR ' + (e && e.message)); }
  }
  L.push('DADDY7 FATTO.');
}
