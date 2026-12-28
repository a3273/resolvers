// ============================================================================
// TVNOW-CF v2.14 - ADDIO CASCATA TRA I CANALI (29/12/2026)
//   VERIFICA RICHIESTA ("controlla il codice per verificare la sua presenza"):
//   la cascata C'ERA, in 3 punti. Evidenza dal codice v2.13 + fixer v2.8:
//   (1) FIXER, CODA UNICA (local-fixer.mjs v2.8, probeRun -> acquire()):
//       probe e transcode usavano le STESSE 2 corsie (conc=2 dal .bat). Un
//       canale corrotto scatena 1 probe d'ingresso + fino a 3 probe degli
//       altri provider (v2.13 probeAlternatesOf): le corsie si riempiono di
//       probe, i transcode degli ALTRI canali (H265 che DEVE passare dal PC)
//       aspettano in coda fino a 9s -> 'PC occupato' 503 -> il worker mette
//       quel canale in pausa-fixer 45s -> H265 grezzo al player -> canale
//       che prima funzionava ora e' bloccato = cascata.
//   (2) WORKER, RAFFICA SUI PROVIDER (probeAlternatesOf, Promise.all su
//       vavoo+daddy+ntv+s4u): per OGNI nokey il worker apre 3-4 catene
//       CONTEMPORANEE di resolve+playlist+segmento(2MB) verso i provider,
//       tutte dallo stesso IP egress condiviso. I provider piu' fragili
//       (vavoo per primo) rispondono al rate-limit bloccando l'IP: a quel
//       punto TUTTI i canali che usano quel provider degradano = cascata.
//   (3) WORKER, RAFFICA DI PROBE AL PC: le 3-4 catene di cui sopra sparano
//       3-4 probe insieme alla stessa coda unica del punto (1).
//   FIX v2.14 (+ local-fixer.mjs v2.9, che completa il probe concealment-aware
//   la cui consegna era rimasta a meta': l'header diceva v2.9 ma il codice
//   probeRun era ancora v2.8, e 2 byte null corrompevano il file):
//   (a) fixer v2.9: il probe ha la SUA corsia (FIXER_PROBE_CONCURRENCY=2,
//       attesa max 3s): probe e transcode non si mettono MAI in coda l'uno
//       con l'altro. Verdetto concealment-aware: i frame GRIGI di ffmpeg
//       (mean Y/U/V in [126,130], stdev Y<6) non valgono piu' come buoni;
//       ok = un frame REALE type I nei primi 25 decodificati (con almeno un
//       altro frame dopo) oppure decodifica pulita. E' il verdetto che manca
//       perche' Dazn 1 / Sky Sport 24 1080p restavano neri: la v2.8 diceva
//       'ok' su teste interamente grigie (misurato: 71-100 errori, 0 frame
//       reali) e il worker non cambiava mai provider.
//   (b) worker: probeAlternatesOf cammina UN provider alla volta (niente
//       Promise.all) e si ferma al primo 'ok'; gate globale: max 1 catena di
//       sondaggi ogni 5s per isolate (PROBE_ALT_COOLDOWN_MS).
//   (c) /stats riga PROBE: mostra anche gli ULTIMI verdetti con frame reali
//       e risoluzione (x-fixer-real / x-fixer-vres del fixer v2.9).
//   TEST (laboratorio, 29/12): verdetti 6/6 (pulito/nero/grigio/HEVC/corrotto/
//   meta'-GOP); corsia separata: probe 474ms mentre un transcode da 2972ms
//   occupava l'unica corsia transcode (conc=1); worker: massimo 1 alternato
//   per nokey, mai piu' di una catena insieme, gate 5s verificato.
//   COMPAGNO: local-fixer.mjs v2.9 (da scaricare sul PC). Con fixer v2.8 il
//   worker v2.14 funziona lo stesso (perde solo i frame reali in /stats e i
//   verdetti restano quelli v2.8).
// ============================================================================
let MODULE_CTX = null; let SUB_BUDGET = 45;  // v10.59: 45 sotto il limite reale CF di 50 (v2.3: DADDY_FETCHES globale RIMOSSO: budget per catena, v. fetchD)
const subFree = n => SUB_BUDGET >= n;
const subSpend = n => { SUB_BUDGET = Math.max(0, SUB_BUDGET - n); };
const bg = fn => { try { if (MODULE_CTX && MODULE_CTX.waitUntil) { MODULE_CTX.waitUntil(Promise.resolve().then(fn).catch(() => {})); return; } } catch (e) {}
  try { Promise.resolve().then(fn).catch(() => {}); } catch (e2) {} };   // v1.4: evento chiuso -> detached best effort
function withTimeout(p, ms, label) {
  let t;
  const to = new Promise((_, rej) => { t = setTimeout(() => rej(new Error(label || 'timeout')), ms); });
  return Promise.race([p, to]).finally(() => clearTimeout(t));
}
export default { async fetch(req, env, ctx) {
    MODULE_CTX = ctx || null;
    SUB_BUDGET = 45;
    const u = new URL(req.url);
    const P = u.origin; const path = u.pathname;
    if (path === '/' || path === '/player') heartbeat();
    // v1.1: AUTO-KEEPALIVE SUL TRAFFICO. Il cron keepalive in produzione non
    // e' mai partito (report vuoto, giri=0: trigger non configurato sul
    // deploy attuale) e i canali partivano tutti FREDDI (vavoo 3-19s =
    // 'partono gia' bloccati'). Ora ogni poll del player porta con se' una
    // piccola fetta di keepalive in background (budget proprio, mai inline,
    // mai NTV = zero switch): anche SENZA cron trigger il parco canali resta
    // caldo. Il cron vero (se configurato) continua a fare i passaggi pieni.
    // v1.4: SOLO su /live. Dentro /seg il keepalive rubava subrequest
    // all'evento che sta servendo il segmento = 'Too many subrequests' = freeze.
    // v2.3: AUTO-KA RIMOSSO da qui. Partiva ALL'INIZIO di OGNI /live e la
    // catena daddy del keepalive (ALTRI canali, in bg) faceva saltare il gate
    // del contatore daddy del resolve INLINE del canale richiesto = daddy che
    // non parte mai. Ora la fetta parte SOLO sui serve da CACHE dentro live()
    // (v. segStat.freshServe / emergency): li' il canale guardato e' gia' su e
    // non c'e' nessuna catena inline in gara.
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
      if (path === '/live' || path === '/ntv' || path === '/vavoo' || path === '/daddy' || path === '/s4u')
        return new Response(null, { status: 200, headers: { 'content-type': 'application/vnd.apple.mpegurl', 'cache-control': 'no-cache', ...CORS() }});
      return new Response(null, { status: 200, headers: CORS() });
    }
    try { switch (path) {
        case '/live':  return await live(u, P, env, null);
        case '/ntv':   return await live(u, P, env, 'ntv');
        case '/vavoo': return await live(u, P, env, 'vavoo');
        case '/daddy': return await live(u, P, env, 'daddy');
        case '/s4u': return await live(u, P, env, 's4u');
        case '/s4ufeeds': return R(await s4uFeedsReport(u), 200, TXT());
        case '/m3u': return R(m3uGen(u, P), 200, { 'content-type':'application/x-mpegurl; charset=utf-8', ...CORS() });
        case '/seg':   return await seg(u, req, env);
        case '/grep':  return await grepEp(u, env);
        case '/player': return await player(u, P, env);
        case '/warm':  return await warm();
        case '/cron':  return R(await cronEp(u, env), 200, TXT());
        case '/rawu':  return await rawu(u, env);
        case '/vmap':  return R(await vmap(), 200, TXT());
        case '/vlang': return R(vlangReport(), 200, TXT());  // v16.0: lingua/codec per canale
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
        case '/debug': return R(await debug(u,env), 200, TXT());
        case '/stats': return R(await debug(u,env), 200, TXT());  // v2.12: alias dei contatori (la riga SANITIZE in pagina cita /stats)
        case '/checkseg': return await checkseg(u);
        case '/segtest':  return await segtest(u, env);
        case '/ip': {
          const ip = req.headers.get('cf-connecting-ip') || '';
          const r = await fetchT('https://www.cloudflare.com/cdn-cgi/trace', {}, 8000);
          return R('client: ' + ip + '\negress:\n' + (r.ok ? await r.text() : 'err'), 200, TXT());
        }
        case '/uso': return R(uso(P), 200, TXT());  // v2.12: la pagina pulita anche su /uso (prima finiva nel 404)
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
  // v14.0: cron trigger ogni 5 minuti -> keepalive di tutti i canali di tutti i provider
  async scheduled(event, env, ctx) {
    MODULE_CTX = ctx || null;
    SUB_BUDGET = 45;
    const p = keepAlive({ env: env || {}, trigger: 'cron' })
      .catch(e => { try { log('KEEPALIVE FATAL ' + (e && e.message ? e.message : String(e))); } catch (e2) {} return null; });
    if (ctx && ctx.waitUntil) ctx.waitUntil(p);
    return p;
  }
};

// --- CONFIGURAZIONE --------------------------------------------------------
const MIN_SEGS = 2;
const EXTRA_SEGS_MAX = 1;
const BACKOFF_FAIL_MIN = 1;
const CLEAN_DECAY_MS = 3 * 60 * 1000;
const LAT_RISK_RATIO = 0.25;
const SEG_TIMEOUT = 7000;   // deadline del PRIMO BYTE (il corpo poi scorre in
// streaming): un pezzo appeso va tagliato presto, refresh e retry veloci.
const SEG_TIMEOUT_VAVOO = 25000;  // v2.0: era 20s ma sunshine arriva fino a 21s sul primo byte (il commento stesso lo diceva): +5s di margine
const segTimeoutFor = prov => prov==='vavoo'?SEG_TIMEOUT_VAVOO:SEG_TIMEOUT;
const STREAM_SEGS_MIN = 2*1024*1024;  // v17.0: sotto i 2MB buffer+validazione+cache; sopra: STREAMING
// v13.1: deadline per provider. s4u a freddo: feeds 18s + gate 22s + watch
// 20s + playlist 12s > 22s del v13.0 (che uccideva la stanza a meta' con
// 'The operation was aborted' - log del 14/12). Altri provider: 30s.
const PROV_TIMEOUT_MS = 28000;    // budget per provider (s4u ha il suo, vedi sotto)
const PROV_TIMEOUT_S4U = 65000;    // v13.1: solo s4u
const LIVE_DEADLINE_MS = 30000;   // v10.46: era 30s. v13.1: 30s per tutti
const LIVE_DEADLINE_S4U = 70000;   // v13.1: solo s4u
const SEG_BUFFER_MAX = 24 * 1024 * 1024;
const WARM_RESERVE = 14;
const PREFETCH_SEGS = 3;
const STALE_FACTOR = 2.8;  // v1.2: era 4. Freeze detection piu' rapida (maxAge min 30s, vedi sotto)
const MAX_BUFFER_SECS = 30;
const SEG_CACHE_TTL = 120;
const SEG_API_TTL = 120;
const SEGFAIL_TTL = 60*1000, SEGFAIL_MAX = 3, SEGFAIL_EARLY = 1;
const PL_CACHE_TTL = 500;
const PL_STALE_MS = 2000;
// --- v16.0: FAST-ZAP + GUARDIA LINGUA VAVOO --------------------------------
// v1.0: MOTORE SWR UNIFICATO (fine schermate di caricamento). Il poll del
// player NON aspetta MAI il provider in linea: serve SEMPRE la playlist in
// cache (istantaneo) mentre un refresh in background (pump) tiene la cache
// giovane al ritmo di UNO spettatore vero. Finestre per provider:
//   PL_CADENCE: intervallo del pump (una fetch upstream ogni tanto)
//   PL_FRESH:   eta' per servire senza toccare il pump (gia' in corsa)
//   PL_GRACE:   eta' massima per servere comunque (il pump sta arrivando);
//               oltre si rivalida in linea (cold start o guasto vero)
const PL_CADENCE = { vavoo:2500, daddy:2500, ntv:2500, s4u:5000 };  // v1.4: delay minimo (single-flight sul ponte)
const PL_FRESH   = { vavoo:2500, daddy:2500, ntv:2500, s4u:5000 };
// v1.1: grace per provider quando l'upstream e' lento. Il WARM-KEEP estende
// tutto a 45s: finche' c'e' una playlist buona <=45s il poll NON va in linea,
// NON cambia provider e NON risponde 503 (niente piu' salti vavoo->daddy).
const PL_GRACE   = { vavoo:12000, daddy:20000, ntv:20000, s4u:25000 };  // v1.4: eta' VERA servibile (vavoo 12s: vita del token)
// v1.1: eta' massima per servire comunque una playlist buona mentre il
// mini-pump rinfresca in background (era = PL_GRACE: troppo corto).
const WARM_KEEP_MS = 20000;   // v1.4: era 45s. Oltre, i segmenti della finestra sono morti (404 = freeze)
// v1.2: EMERGENCY STALE SERVE. Oltre la grazia (45s) ma entro 75s il poll
// NON va in linea (28s di schermo di caricamento = il blocco percepito):
// prova un quick refresh da 2.5s e se non torna serve comunque l'ultima
// finestra buona (i segmenti restano validi: /seg rinnova i token).
const EMERGENCY_STALE_MS = 30000;   // v1.4: era 75s. Oltre, si serve in linea o 503 pulito
const QUICK_REFRESH_MS = 2500;
// v1.2: auto-keepalive sul traffico PIU' PRUDENTE (consiglio consulente):
// durante la visione NON deve rubare budget/CPU al pump del canale guardato.
// false = OFF del tutto; true = fetta leggera (budget 6, 15s, 2 coppie).
const AUTO_KA_ON_TRAFFIC = true;
// v16: il resolve vavoo verifica AUDIO (descriptor ISO 639 nel PMT) e codec:
// backend con audio sicuramente STRANIERO o H265 = respinto, si riparte con
// un 302 play3 nuovo (altro backend). 'und' (nessun metadato) accettato.
const VAVOO_LANG_TTL = 10*60*1000;   // memo esito guardia per URL playlist
const VAVOO_LANG_FLIPS = 3;          // v1.9: era 2. Piu' chance di backend vivo/italiano/H264 quando flappano
const LANG_TARGET = 'ita';
const LANG_FOREIGN = new Set(['deu','ger','eng','fra','fre','tur','spa','por','rus','pol','nld','cze','svk','swe','dan','nor','fin','hun','ron','rum','ara','hin','ell','gre','bul','ukr','srp','hrv','slv','lit','lav','est','cat','gal','eus','que']);
const vavooLangMemo = new Map();     // hash(url playlist) -> {langs,codec,bad,reason,t}
const vavooLangLast = new Map();     // slug -> {langs,codec,t} (report /vlang)
const vavooBadUrls = new Map();      // hash(url playlist) -> {t} backend respinti dalla guardia (lingua/H265)
// v1.6: GUARDIA LAG. Le playlist vavoo hanno MEDIA-SEQUENCE = epoch unix del
// primo segmento della finestra (i nomi dei segmenti sono <hash>_<epoch>.ts)
// => lag reale del backend = adesso - (seq + durata finestra). Misurato sul
// campo 21/12: stesso canale, backend da 7s a 1369s dietro il live. La soglia
// OK e' 22s (v1.7, era 45: obiettivo delay 20-30s = lag fonte + sync 4-8s);
// il flip usa il giro della guardia lingua. Il marker vavooLagBad
// vale SOLO 3s (salto morbido dentro lo stesso giro di resolve): cosi' se un
// canale ha UN solo backend (anche in ritardo) l'ultimo round lo serve comunque
// = il canale NON muore mai per colpa della guardia lag.
const VAVOO_LAG_OK = 20;              // v1.9: target delay 20-30s (era 22) — oltre si prova un backend piu' fresco
const VAVOO_LAG_SKIP_MS = 3000;      // salto del backend nel resolve: solo richiesta corrente
const VAVOO_LAG_FLIP_COOLDOWN = 60*1000;  // v1.9: era 5min. Ogni minuto si riprova un backend piu' fresco (target 20-30s)
const vavooLagBad = new Map();        // vavooBadKey -> {t,lag} backend appena scartato per lag
const vavooLagFlipAt = new Map();     // slug -> t ultimo flip per lag
const vavooLagFlipFrom = new Map();   // v2.2: slug -> backend da cui e' partito l'ultimo flip (per rilevare il flip inutile)
const vavooLagFlipUseless = new Map(); // v2.2: slug -> until (flip inutile: stesso backend, riprova tra 5')
const VAVOO_BAD_TTL = 90*1000;        // v16: blacklist backend breve: la lingua flappa, riprova presto
const vavooDeadMap = new Map();       // v16: slug -> until (fonte TUTTA morta: fail-fast, non si rifà la catena)
const VAVOO_RESOLVE_MAXFETCH = 30;    // v2.0: era 20. Il budget e' condiviso in una finestra 15s da pump+poll+keepalive della stessa isolate: a 20 il resolve moriva a meta' catena ('backend morto' a raffica). 30 = catena intera + spazio per il player (resta sotto i 50/invocazione del piano Free).
const vavooFetchBudget = new Map();   // v1.9: cacheKey -> {n,t} fetch contati in finestre di 15s (i round di flip e i tick del pump condividono il budget dell'invocazione)
function vFetchTake(key, n) {
  const now = Date.now();
  let e = vavooFetchBudget.get(key);
  if (!e || now - e.t > 15000) { e = { n: 0, t: now }; vavooFetchBudget.set(key, e); }
  e.t = now;
  if (vavooFetchBudget.size > 80) { for (const [k, x] of vavooFetchBudget) { if (now - x.t > 15000) vavooFetchBudget.delete(k); } }
  if (e.n >= VAVOO_RESOLVE_MAXFETCH) return false;
  e.n += n;
  return true;
}
// v16.0: chiave STABILE del backend vavoo. L'URL sunshine contiene un token
// nuovo a ogni 302, quindi si keya su host+hash-flusso (prefisso del primo
// segmento prima di '_'): stesso backend = stessa chiave anche a token nuovo.
function vavooBadKey(u) {
  try {
    const p=new URL(u);
    const tail=decodeURIComponent(p.pathname.split('/').pop()||'');
    const hash=(tail.match(/^([^_]{4,})_/)||[])[1]||tail;
    return p.hostname+'|'+hash;
  } catch (e) { return String(u); }
}
const PLAYLIST_FRESH_MS = 2500;  // v1.0: allineato alla cadence del pump (era 1.2s: ogni poll rifaceva la fetch)
// v1.0: vavoo = cadence del pump (2.5s, era 4.5s con refresh 3.5s): il CDN
// sunshine e' lento (2-6s, picchi 21s) ma il poll del player non se ne accorge
// perche' e' sempre un hit di cache.
const VAVOO_PL_FRESH_MS = 2500;
const PL_BUST_MS = 1000;
const RESOLVE_BUDGET = 8000, STATE_STALE_TTL = 8*60*1000;  // v10.45: 8s
const CB_FAIL_WIN = 60*1000, CB_FAIL_TH = 4, CB_COOLDOWN = 3*1000;  // v10.46: era 5s. Riprende piu' in fretta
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
const CLEANUP_INTERVAL_MS = 20*1000;  // v10.42: era 30s
const CLEANUP_THROTTLE_LIVE_MS = 60*1000;  // v10.42: era 90s
const ZOMBIE_TIMEOUT_MS = 90*1000;
const GRACEFUL_RETRY_COOLDOWN_MS = 60*1000;
const AUTO_WARM_INTERVAL_MS = 3*60*1000;  // v10.42: auto-warm
let lastAutoWarm = 0;
// v13.0: provider fisso, stanza esclusiva (budget v13.1 in testa al file)
// v13.1: budget e deadline PER PROVIDER (s4u piu' lunga: catena gate+watch)
const CLAMP_RELEASE_MS = 30000;
const VER = 'TVNOW-CF v2.14';
// v14.22: DADDY = SOLO PLAYER 2 (test 19/12/2026 su dlstreams.pk):
//   P1/P3/P7 = dembed.st Turnstile (irriproducibile senza browser),
//   P4 = livelive24 404, P5 = ksohls.ru dominio morto, P6 = wideiptv (hdm1,
//   rimosso). Player 2: watch.php -> /cast/stream-<id>.php -> iframe embed
//   (reportswop.net) -> window._econfig -> m3u8 su CDN *:8443 con token ?s=
//   legato all'IP della sessione (il ponte a IP fisso e' la via stabile).
const DADDY_WATCH_BASES = [
  'https://dlstreams.pk',
  'https://thedaddy.pk',
  'https://thedaddy.li'
];
const DADDY_WATCH_TTL = 6 * 60 * 1000;  // v2.3: era 3'. Il token ?s= vive ~6h e la playlist fallita self-heala (alt + cache delete): 6' = riapertura canale senza rifare la catena
// v18.0: BUG v14.22 RISOLTO. DADDY_PROBE_TTL era referenziato in daddyResolve
// ma MAI definito: al secondo giro (cache piena) la catena diretta daddy
// moriva con ReferenceError. La via era codice morto con il ponte configurato
// e il bug non si vedeva; ora che la catena diretta e' il fallback del ponte
// va definito: re-probe del player 2 ogni 90s (cache 3').
const DADDY_PROBE_TTL = 150 * 1000;  // v2.3: 90s->150s (rinnovo bg meno frequente sui canali guardati)
const DADDY_CHAIN_MAX = 12;  // v2.4: 6->12. Con 6 la catena provava UNA sola base watch (4 fetch per base, gate a n>=3): regressione v2.3, la v2.2 con budget 8 ne provava due. 12 = 2 basi + draw edge extra (v. daddyCastResolve)
const DADDY_EDGE_BAD_TTL = 10 * 60 * 1000;  // v2.4: un edge CDN che risponde 403 viene saltato per 10 minuti
const daddyEdgeBadMap = new Map();   // v2.4: host edge daddy che rifiutano sempre -> t
function daddyEdgeBad(u) { try { const h = new URL(u).host.toLowerCase(); const t = daddyEdgeBadMap.get(h); return !!t && Date.now() - t < DADDY_EDGE_BAD_TTL; } catch (e) { return false; } }
function daddyNoteEdgeBad(u) { try { const h = new URL(u).host.toLowerCase(); daddyEdgeBadMap.set(h, Date.now()); if (daddyEdgeBadMap.size > 40) daddyEdgeBadMap.delete(daddyEdgeBadMap.keys().next().value); } catch (e) {} }
// v2.5: MEMO 'catena diretta daddy morta' (per-isolate). L'embed del player 2
// rifiuta gli IP datacenter con 403 LENTO (5-8s): una catena completa morta
// costa 16-24s PER OGNI POLL. Con la memo si salta tutto (0ms) finche' la
// sonda bg (max 1/min) non ritrova l'embed raggiungibile. Il ponte DADDY
// (v2.5, default) non passa da qui: questa memo vale solo per l'ultima
// spiaggia (ponte in cooldown/spento).
const DADDY_CHAIN_DEAD_TTL = 3 * 60 * 1000;
let daddyChainDeadUntil = 0;
let daddyChainProbeAt = 0;
function daddyChainDead() { return Date.now() < daddyChainDeadUntil; }
const daddyCastHosts = new Set();     // v14.16: host CDN del player 2 Daddy (con e senza porta)
function daddyNoteCastHost(u) {
  try { const x=new URL(u); daddyCastHosts.add(x.host.toLowerCase()); daddyCastHosts.add(x.hostname.toLowerCase()); } catch (e) {}
}
const FREEZE_TTL = 20 * 1000;  // v10.46: era 30s. Riprende piu' in fretta dopo freeze
// PATCH B: segsMin 2 -> delay minimo, runway 0 per live edge
const PROV_CFG = {
  s4u:   { runwayBase: 0, runwayMin: 1, segsMin: 4, plFresh: 300,  plStale: 2000 },
  ntv:   { runwayBase: 0, runwayMin: 1, segsMin: 4, plFresh: 300,  plStale: 2000 },
  vavoo: { runwayBase: 0, runwayMin: 1, segsMin: 4, plFresh: 300,  plStale: 2000 },
  daddy: { runwayBase: 0, runwayMin: 1, segsMin: 4, plFresh: 300,  plStale: 2000 }
  // v18.0: segsMin 2->3 (daddy/ntv/vavoo): +50% runway per il player a costo
  // ZERO di delay (EXT-X-START resta sul live edge: la finestra dice solo
  // quanto INDIETRO il player puo' restare, non dove parte). Con 2 segmenti
  // (~8-12s) ogni singhiozzo della catena = fame = schermo di caricamento.
  // v1.6: 3->4 per TUTTI: le pause upstream documentate sono 20-35s, con 3
  // pezzi da 10s il buffer si svuotava comunque. 4 pezzi = runway in grado
  // di attraversare una pausa intera senza mai mostrare la rotella.
};
// v1.0: il vecchio provider chiuso e' uscito anche dalla whitelist
const HOST_WHITELIST = [
  'cfbu247.sbs','tvnow247.today',
  'sports4u.st',  // provider s4u (API + edge*.sports4u.st via suffisso)
  'vavoo.to','geil.to','geil.app','geil.win','kool.to','kool.ws','vavoo.net',
  'huhu.to','oha.to','voltop.net',
  'fu8oefd4v2dvlmaarur6crfp.com','vypn.net','lokke.app',  // v11.0: CDN sunshine Vavoo (qualsiasi sottodominio) + ping firma
  'dembed.st','thedaddy.li','thedaddy.pk','daddylive.app',  // v14.22: via dlive.sx (DNS morto) e wedd48c (edge morto)
  'dlstreams.pk','reportswop.net','7odxv0l067ka.net',  // v14.16: Daddy player 2 (cast/_econfig)
  // v14.22: rimossi wideiptv.top/hdm1.net (fastpath hdm1 eliminato), ksohls.ru
  // (dominio morto), livelive24.com (404), iosplayer/ilovetoplay/newkso/
  // hitsplay/dvalna/enviromentalanimal/soyspace/dlstreams.top/codepcplay/
  // romponalis/waterera/assetrage/tiestep/icelanders/epiembeds (catene player
  // 1/3/5 e JWT defunte: Turnstile o DNS morto), nuviosports (kaizu rimosso)
  '102.129.186.182','team-tv.co',  // v10.57: IPTV panels IT
  'r.eu.cdn-redge.media','n-2-2.eu.cdn-redge.media',  // v10.57: Eurosport IT
  'raw.githubusercontent.com',
  'www.cloudflare.com'
];
const UA_LIST = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15;7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:125.0) Gecko/20100101 Firefox/125.0',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
];
function uaFor(key) {
  const s = String(key || 'default');
  // v14.16: Daddy player 2 (embed reportswop) rifiuta con 403 lo UA Chrome/124
  // Windows: usa Chrome 138 solo per Daddy.
  if (s.endsWith('|daddy')) return 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36';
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
// v1.0: ELIMINATO il vecchio provider FHD (fonte chiusa). Campi provider:
// s4u (channelId sports4u.st, gate PoW; solo via ponte), ntv, vavoo (nome
// catalogo + vv full-id + vid6/vid7 id play3 generazione), daddy (id player 2).
// I canali che vivevano SOLO su quella fonte e non esistono in NESSUN altro
// provider (test 20/12/2026: catalogo vavoo senza DAZN 2/3/4/10/11/Zona e
// LA7d, vecchi id generazione (6) morti, DAZN tedesco scartato dalla guardia
// lingua) sono STATI RIMOSSI: un canale che non puo' mai partire e' uno
// schermo di caricamento eterno.
// sky-sport-football: rimappato su vavoo id 1989309231 (catalogo Italy,
// verificato VIVO con test play3 -> CDN sunshine, 20/12/2026).
const CHANNELS = [
  { slug:'sky-sport-24', name:'Sky Sport 24', prov:'vavoo', s4u:'SkySport24.it', ntv:'869', vavoo:'sky sport 24', vv:'344556251909fe0b312736', daddy:'869', dl:'SkySport24IT', tvnow:'', vid6:'2775802255', vid7:'3445562519' },
  { slug:'sky-sport-uno', name:'Sky Sport Uno', prov:'vavoo', s4u:'SkySportUno.it', ntv:'461', vavoo:'sky sport uno', vv:'3192996672d2c923be0346', daddy:'461', dl:'SkySportUnoIT', tvnow:'', vid6:'210669162', vid7:'3192996672' },
  { slug:'sky-sport-calcio', name:'Sky Sport Calcio', prov:'vavoo', s4u:'SkySportCalcio.it', ntv:'870', vavoo:'sky sport calcio', vv:'449990998077a7691828f', daddy:'870', dl:'SkySportCalcioIT', tvnow:'', vid6:'1665920101', vid7:'449990998' },
  // v18.0: prov s4u->daddy (sports4u va SOLO via ponte, v1.0; Tennis/Basket/Max
  // hanno ID daddy vivi. s4u resta mappato come riserva via ponte).
  { slug:'sky-sport-tennis', name:'Sky Sport Tennis', prov:'daddy', s4u:'SkySportTennis.it', ntv:'576', vavoo:'sky sport tennis', vv:'78546677680f40b76841', daddy:'576', dl:'SkySportTennisIT', tvnow:'', vid6:'2100771782', vid7:'78546677' },
  { slug:'sky-sport-arena', name:'Sky Sport Arena', prov:'vavoo', s4u:'SkySportArena.it', ntv:'462', vavoo:'sky sport arena', vv:'25559607139e6fd7b93dd6', daddy:'462', dl:'SkySportArenaIT', tvnow:'', vid6:'3007400791', vid7:'2555960713' },
  { slug:'sky-sport-basket', name:'Sky Sport Basket', prov:'daddy', s4u:'SkySportBasket.it', ntv:'875', vavoo:'sky sport nba', vv:'3268253262aec282eb346', daddy:'875', dl:'', tvnow:'', vid6:'2711959620', vid7:'326825326' },
  { slug:'sky-sport-max', name:'Sky Sport Max', prov:'daddy', s4u:'SkySportMax.it', ntv:'460', vavoo:'sky sport max', vv:'206632691678b85b73adb', daddy:'460', dl:'', tvnow:'', vid6:'2066326916', vid7:'' },
  { slug:'sky-sport-f1', name:'Sky Sport F1', prov:'daddy', s4u:'SkySportF1.it', ntv:'577', vavoo:'sky sport f1', vv:'42467740561588897497f2', daddy:'577', dl:'SkySportF1IT', tvnow:'', vid6:'4246774056', vid7:'2289038972' },
  { slug:'sky-sport-motogp', name:'Sky Sport MotoGP', prov:'vavoo', s4u:'SkySportMotoGP.it', ntv:'575', vavoo:'sky sport motogp', vv:'2090703806f47d7eb551ce', daddy:'575', dl:'SkySportMotoGPIT', tvnow:'', vid6:'3036316886', vid7:'2090703806' },
  { slug:'sky-sport-golf', name:'Sky Sport Golf', prov:'daddy', s4u:'SkySportGolf.it', ntv:'574', vavoo:'sky sport golf', vv:'729945219d6146597896a', daddy:'574', dl:'SkySportGolfIT', tvnow:'', vid6:'729945219', vid7:'2717740015' },
  // v1.0: ora via vavoo (era sul provider defunto); il catalogo vavoo Italy
  // ha il canale (LIVE DURING EVENTS ONLY), testato vivo.
  { slug:'sky-sport-football', name:'Sky Sport Football', prov:'vavoo', s4u:'', ntv:'', vavoo:'sky sport football', vv:'', daddy:'', dl:'', tvnow:'', vid6:'', vid7:'1989309231' },
  // v1.0: RIMOSSI dazn-2/3/4/10/11, dazn-zona, dazn-zona-serie-a, la7d
  // (v2.9: la7d TORNATA con il nuovo id vavoo (6); dazn-2 morto e dazn-4
  //  audio eng nei test 28/12: restano fuori)
  // (vivevano solo sul provider defunto: nessuna alternativa in nessun provider).
  { slug:'dazn-1', name:'DAZN 1', prov:'daddy', s4u:'dazn.dazn.it', ntv:'877', vavoo:'dazn 1', vv:'1376440573d46b3d689e20', daddy:'877', dl:'', tvnow:'', vid6:'1376440573', vid7:'' },
  { slug:'eurosport-1', name:'Eurosport 1', prov:'daddy', s4u:'', ntv:'878', vavoo:'eurosport 1', vv:'34480753177564a146da63', daddy:'878', dl:'euro1it', tvnow:'', vid6:'3481346857', vid7:'3448075317' },
  { slug:'eurosport-2', name:'Eurosport 2', prov:'daddy', s4u:'', ntv:'879', vavoo:'eurosport 2', vv:'23176844530f9ee58ada3', daddy:'879', dl:'euro2it', tvnow:'', vid6:'2283887097', vid7:'2317684453' },
  { slug:'sky-sport-serie-a', name:'Sky Sport Serie A', prov:'daddy', s4u:'', ntv:'', vavoo:'sky sport serie a', vv:'2077387085cfe0f64122dc', daddy:'880', dl:'', tvnow:'', vid6:'2077387085', vid7:'' },
  { slug:'sky-calcio-251', name:'Sky Calcio 251', prov:'daddy', s4u:'', ntv:'871', vavoo:'', vv:'', daddy:'871', dl:'', tvnow:'', vid6:'', vid7:'' },
  { slug:'sky-calcio-252', name:'Sky Calcio 252', prov:'daddy', s4u:'', ntv:'872', vavoo:'', vv:'', daddy:'872', dl:'', tvnow:'', vid6:'', vid7:'' },
  { slug:'sky-calcio-253', name:'Sky Calcio 253', prov:'daddy', s4u:'', ntv:'873', vavoo:'', vv:'', daddy:'873', dl:'', tvnow:'', vid6:'', vid7:'' },
  { slug:'sky-cinema-uno', name:'Sky Cinema Uno', prov:'vavoo', s4u:'', ntv:'860', vavoo:'', vv:'17596257388e83c18bb676', daddy:'860', dl:'', tvnow:'', vid6:'2872151911', vid7:'1759625738' },
  { slug:'sky-cinema-action', name:'Sky Cinema Action', prov:'vavoo', s4u:'', ntv:'861', vavoo:'', vv:'2242741766a460e21385e6', daddy:'861', dl:'', tvnow:'', vid6:'3812796171', vid7:'1144128726' },
  { slug:'sky-cinema-comedy', name:'Sky Cinema Comedy', prov:'vavoo', s4u:'', ntv:'862', vavoo:'', vv:'3131104474771735b548ce', daddy:'862', dl:'', tvnow:'', vid6:'500203271', vid7:'3131104474' },
  { slug:'sky-cinema-collection', name:'Sky Cinema Collection', prov:'vavoo', s4u:'', ntv:'859', vavoo:'', vv:'352583705711c4cbe44bbb', daddy:'859', dl:'', tvnow:'', vid6:'1759653413', vid7:'3525837057' },
  { slug:'sky-cinema-romance', name:'Sky Cinema Romance', prov:'vavoo', s4u:'', ntv:'864', vavoo:'', vv:'128126488561bea9a87267f', daddy:'864', dl:'', tvnow:'', vid6:'2890008905', vid7:'1281264885' },
  { slug:'sky-cinema-family', name:'Sky Cinema Family', prov:'daddy', s4u:'', ntv:'865', vavoo:'', vv:'32165161175e13c1d3f56a', daddy:'865', dl:'', tvnow:'', vid6:'415795144', vid7:'3216516117' },
  { slug:'sky-cinema-drama', name:'Sky Cinema Drama', prov:'daddy', s4u:'', ntv:'867', vavoo:'', vv:'123553017707540030adf9', daddy:'867', dl:'', tvnow:'', vid6:'', vid7:'' },
  { slug:'sky-cinema-suspense', name:'Sky Cinema Suspense', prov:'vavoo', s4u:'', ntv:'868', vavoo:'', vv:'3060043751014db62f5b06', daddy:'868', dl:'', tvnow:'', vid6:'1820997555', vid7:'3060043751' },
  { slug:'sky-crime', name:'Sky Crime', prov:'daddy', s4u:'', ntv:'863', vavoo:'', vv:'354961873760dbb54cfa7', daddy:'863', dl:'', tvnow:'', vid6:'354961873', vid7:'' },
  { slug:'sky-serie', name:'Sky Serie', prov:'daddy', s4u:'', ntv:'880', vavoo:'', vv:'83668011205f936fa3b65', daddy:'880', dl:'', tvnow:'', vid6:'836680112', vid7:'' },
  { slug:'sky-atlantic', name:'Sky Atlantic', prov:'vavoo', s4u:'', ntv:'', vavoo:'', vv:'1482866609814ff0b05ac7', daddy:'', dl:'', tvnow:'', vid6:'1421393119', vid7:'1482866609' },
  { slug:'sky-uno', name:'Sky Uno', prov:'vavoo', s4u:'', ntv:'', vavoo:'', vv:'32202484989ac14421915', daddy:'', dl:'', tvnow:'', vid6:'2130523218', vid7:'322024849' },
  { slug:'sky-arte', name:'Sky Arte', prov:'vavoo', s4u:'', ntv:'', vavoo:'', vv:'1902695925283bcfc576b0', daddy:'', dl:'', tvnow:'', vid6:'1806815496', vid7:'1902695925' },
  { slug:'rai-1', name:'RAI 1', prov:'vavoo', s4u:'', ntv:'', vavoo:'', vv:'122565375973a967da4f03', daddy:'', dl:'', tvnow:'', vid6:'875922788', vid7:'1225653759' },
  { slug:'rai-2', name:'RAI 2', prov:'vavoo', s4u:'', ntv:'', vavoo:'', vv:'246253359a81d94887441', daddy:'', dl:'', tvnow:'', vid6:'1939210164', vid7:'246253359' },
  { slug:'rai-3', name:'RAI 3', prov:'vavoo', s4u:'', ntv:'', vavoo:'', vv:'869117599e36bb7de752c', daddy:'', dl:'', tvnow:'', vid6:'1324733956', vid7:'869117599' },
  { slug:'rai-4', name:'RAI 4', prov:'vavoo', s4u:'', ntv:'', vavoo:'rai 4', vv:'', daddy:'', dl:'', tvnow:'', vid6:'4241820180', vid7:'2179822223' },
  { slug:'rai-5', name:'RAI 5', prov:'vavoo', s4u:'', ntv:'', vavoo:'rai 5', vv:'', daddy:'', dl:'', tvnow:'', vid6:'3249873828', vid7:'3163380543' },
  { slug:'rai-4k', name:'RAI 4K', prov:'vavoo', s4u:'', ntv:'', vavoo:'rai 4k', vv:'2049087681c31592c8b362', daddy:'', dl:'', tvnow:'', vid6:'2049087681', vid7:'' },
  { slug:'rai-sport', name:'RAI Sport', prov:'vavoo', s4u:'', ntv:'', vavoo:'', vv:'843891896d79f7a764c19', daddy:'882', dl:'RAISportIT', tvnow:'', vid6:'2924135092', vid7:'551730224' },
  { slug:'rai-news-24', name:'RAI News 24', prov:'vavoo', s4u:'', ntv:'', vavoo:'rai news 24', vv:'', daddy:'', dl:'', tvnow:'', vid6:'2272923972', vid7:'2239645272' },
  { slug:'la7', name:'LA7', prov:'vavoo', s4u:'', ntv:'', vavoo:'', vv:'7755300630832713e7adb', daddy:'855', dl:'LA7', tvnow:'', vid6:'2143522071', vid7:'775530063' },  // v2.10: nuovo id (7) dal catalogo 28/12 sera,
  // v2.9: LA7d Torna (rimossa v1.0: viveva solo sul provider defunto). Catalogo
  // 28/12: id generazione (6) vivo, test H264 1920x1080 audio ita.
  { slug:'la7d', name:'LA7d', prov:'vavoo', s4u:'', ntv:'', vavoo:'la 7 d', vv:'', daddy:'', dl:'', tvnow:'', vid6:'881846038', vid7:'' },
  { slug:'italia-1', name:'Italia 1', prov:'vavoo', s4u:'', ntv:'', vavoo:'italia 1', vv:'663536394520458805ef6', daddy:'', dl:'', tvnow:'', vid6:'663536394', vid7:'' },
  { slug:'canale-5', name:'Canale 5', prov:'vavoo', s4u:'', ntv:'', vavoo:'', vv:'110155966670807e698f7d', daddy:'', dl:'', tvnow:'', vid6:'1534161807', vid7:'1101559666' },
  { slug:'20-mediaset', name:'20 Mediaset', prov:'vavoo', s4u:'', ntv:'', vavoo:'', vv:'313448120145a6443975e1', daddy:'', dl:'', tvnow:'', vid6:'1230338185', vid7:'' },
  { slug:'rete-4', name:'Rete 4', prov:'vavoo', s4u:'', ntv:'', vavoo:'rete 4', vv:'', daddy:'', dl:'', tvnow:'', vid6:'4198218214', vid7:'2235732004' },
  { slug:'mediaset-extra', name:'Mediaset Extra', prov:'vavoo', s4u:'', ntv:'', vavoo:'mediaset extra', vv:'', daddy:'', dl:'', tvnow:'', vid6:'477466531', vid7:'3752182478' },
  { slug:'tv8', name:'TV8', prov:'vavoo', s4u:'', ntv:'', vavoo:'tv 8', vv:'', daddy:'', dl:'', tvnow:'', vid6:'4038365720', vid7:'2706291008' },
  { slug:'nove', name:'NOVE', prov:'vavoo', s4u:'', ntv:'', vavoo:'nove', vv:'', daddy:'', dl:'', tvnow:'', vid6:'867216452', vid7:'1574591400' },
  { slug:'rsi-la-1', name:'RSI La 1', prov:'vavoo', s4u:'', ntv:'', vavoo:'rsi la 1', vv:'22903950460d6b257bf610', daddy:'', dl:'', tvnow:'', vid6:'', vid7:'2290395046' },
  { slug:'rsi-la-2', name:'RSI La 2', prov:'vavoo', s4u:'', ntv:'', vavoo:'rsi la 2', vv:'3475299702c52e31a7073f', daddy:'', dl:'', tvnow:'', vid6:'3590183307', vid7:'3475299702' },
  { slug:'sportitalia', name:'Sportitalia', prov:'vavoo', s4u:'', ntv:'', vavoo:'sport italia', vv:'33428493134b007f2ed197', daddy:'', dl:'', tvnow:'', vid6:'', vid7:'2881739927' },
  { slug:'super-tennis', name:'Super Tennis', prov:'vavoo', s4u:'', ntv:'', vavoo:'super tennis', vv:'300937751365646200d097', daddy:'', dl:'', tvnow:'', vid6:'3213195143', vid7:'558282118' },
  { slug:'caccia-e-pesca', name:'Caccia e Pesca', prov:'vavoo', s4u:'', ntv:'', vavoo:'pesca e caccia', vv:'', daddy:'', dl:'', tvnow:'', vid6:'3639213638', vid7:'3124512993' }
];
const ALIASES = {
  'dazn':'dazn-1','serie-a':'sky-sport-serie-a',
  'sky-calcio-1':'sky-calcio-251','sky-calcio-2':'sky-calcio-252','sky-calcio-3':'sky-calcio-253',
  'sky-sport-24-ntv':'sky-sport-24','sky-sport-uno-italy':'sky-sport-uno',
  'italia1':'italia-1','canale5':'canale-5','la-7':'la7','rai4k':'rai-4k',
  'sky-atlantic-italy':'sky-atlantic','sky-arte-italy':'sky-arte','sportitalia-plus':'sportitalia',
  'sky-sport-nba':'sky-sport-basket', 'sky-caccia':'caccia-e-pesca'
  // v1.0: alias dei canali rimossi (dazn-2/3, zona, la7d) eliminati con i canali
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
  const L = ['CANALI ('+CHANNELS.length+') - /live?ch=<slug>   [4]=s4u [n]=ntv [v]=vavoo [d]=daddy',
    '  s4u: ?sf=N feed specifico'];
  for (const c of CHANNELS) {
    const flags=(c.s4u?'4':'-')+(c.ntv?'n':'-')+((c.vv||c.vavoo||c.vid6||c.vid7)?'v':'-')+(c.daddy?'d':'-');
    L.push('  '+c.slug.padEnd(22)+'['+flags+'] '+c.name);
  }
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
    const raw = String(urlStr||'').split('/')[2] || '';
    if (!raw) return false;
    const h = raw.toLowerCase();
    const hn = h.replace(/:\d+$/, '');
    for (const w of HOST_WHITELIST) if (h===w || hn===w || hn.endsWith('.'+w)) return true;
    // v10.59: permetti IP Vavoo risolti dinamicamente
    if (typeof vavooKnownIps !== 'undefined' && vavooKnownIps.has(h)) return true;
    // v14.16: host CDN Daddy appresi dal player 2 (porta 8443 inclusa)
    if (typeof daddyCastHosts !== 'undefined' && (daddyCastHosts.has(h) || daddyCastHosts.has(hn))) return true;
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
    'finestra min '+PROV_CFG.daddy.segsMin+' seg | freeze time-based '+STALE_FACTOR+'x target | CB '+CB_FAIL_TH+'/'+(CB_FAIL_WIN/1000)+'s cool '+(CB_COOLDOWN/1000)+'s',''];
  if (reset && q) {
    const c=findCh(q); const slug=c?c.slug:q;
    const pv=u.searchParams.get('p');
    const keys = pv?[adaptKey(slug,pv)]:['s4u','ntv','vavoo','daddy'].map(p=>adaptKey(slug,p));
    for (const k of keys) { const a=chAdapt.get(k); if (a) { a.extraSegs=0; a.lastBad=0; a.retries=0; a.fails=0; a.segLat=0; a.latN=0; } }
    L.push('reset: '+keys.join(', '));
    return L.join('\n');
  }
  const keys = q ? ['s4u','ntv','vavoo','daddy'].map(p=>adaptKey(findCh(q)?findCh(q).slug:q,p))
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
const plFetchCache=new Map();
const plStaleAt=new Map();  // v13.4: quando fetchUpstreamPl torna il 'prevTxt' (fetch fallita)
const lastWin=new Map(), freezeDetected=new Map();
const byteSamples=new Map(), freezeSamples=new Map();
const SEGCACHE = (typeof caches !== 'undefined') ? caches.default : null;
let segStat = { apiHits:0, origin:0, joined:0, timeouts:0, swr:0, loopDetect:0, freezeRecover:0,
  hevcBlock:0, segCorrupt:0, cdnBlip:0, loopInvalidate:0, hardBlock:0, zombieReset:0,
  gracefulReset:0, buffered:0, bigStream:0, discont:0, clamped:0, freshServe:0, langFlip:0, srcFallback:0,
  swrServe:0, bgRefresh:0, bridgeLoop:0, lagFlip:0, hevcServe:0 };  // v1.0: contatori motore SWR (+v1.6 lag, +v1.8 hevc)
const cbHardBlock=new Map(), cbHardTrips=new Map();
const cbPermBlock=new Map(), cbPermTrips=new Map();
const skipUntil=new Map();
const gracefulRetriedMap=new Map();
// v1.0: impronta (seq+ultimo segmento) delle playlist servite dal ponte, per
// il rilevamento di finestre congelate (i provider via ponte non passano da
// checkFreshOrThrow). Chiave: prov|slug.
const bridgeFp=new Map();
// v1.0: pump SWR per canale attivo (chiave slug|prov|sf). Vedi swrPump*.
const SWR_PUMP=new Map();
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
const PROVIDER_ROOM_TTL = 10 * 60 * 1000;  // stanza vive 10 min dopo ultimo uso
const providerRooms = new Map();  // key: slug|prov -> { t, active, fails }

function roomKey(slug, prov) { return (slug||'_')+'|'+(prov||'_'); }
function getRoom(slug, prov) {
  if (!slug || !prov) return null;
  const k = roomKey(slug, prov);
  let r = providerRooms.get(k);
  if (!r) { r = { t: Date.now(), active: false, fails: 0 }; providerRooms.set(k, r); }
  return r;
}
function activateRoom(slug, prov) {
  // Attiva stanza per questo provider, disattiva altre per stesso slug.
  // Reset CB/freeze/segFails per il provider attivo (cosi' parte pulito).
  const now = Date.now();
  const prefix = slug + '|';
  // Crea la stanza se non esiste (getRoom la crea)
  getRoom(slug, prov);
  for (const [k, r] of providerRooms) {
    if (k.indexOf(prefix) === 0) {
      if (k === roomKey(slug, prov)) {
        r.active = true; r.t = now; r.fails = 0;
      } else {
        r.active = false;  // disattiva altre stanze per questo slug
      }
    }
  }
  // Pulisci stato del provider attivo
  const k = cbKey(slug, prov);
  cbCooldown.delete(k); cbFails.delete(k);
  cbHardBlock.delete(k); cbHardTrips.delete(k);
  cbPermBlock.delete(k); cbPermTrips.delete(k);
  skipUntil.delete(k); clearSegFails(slug, prov);
  freezeDetected.delete(slug + '|' + prov);
  // Invalida lastWin per altri provider stesso slug (cosi' non serve cache cross)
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
const LAG_BAD_S=25, LAG_TTL_MS=5*60*1000;   // v1.7: 25 (era 45): lag 'cattivo' = oltre il target delay 20-30s
const h265Memo=new Map();
const H265_TTL = 30*60*1000;
const h265Probing=new Map();   // v2.6: sonde probeH265 in volo (dedup 8s)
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
  for (const [k,t] of plStaleAt) if (now-t>60000) plStaleAt.delete(k);  // v13.4
  for (const [k,h] of vavooHealth) if (h.t<cutoff) vavooHealth.delete(k);
  for (const [k,s] of provScore) if (s.t<cutoff) provScore.delete(k);
  for (const [k,e] of plFetchCache) if (!e.inflight && (!e.txt||now-e.t>10000)) plFetchCache.delete(k);
  for (const [k,arr] of cbFails) if (!arr.length) cbFails.delete(k);
  for (const [k,e] of plCache) if (!k||now-e.t>60000) plCache.delete(k);
  for (const [k,e] of vavooURLCache) if (now>e.exp) vavooURLCache.delete(k);
  for (const [k,e] of vavooLangMemo) if (now-e.t>2*VAVOO_LANG_TTL) vavooLangMemo.delete(k);  // v16
  for (const [k,e] of vavooLangLast) if (now-e.t>30*60*1000) vavooLangLast.delete(k);        // v16
  for (const [k,e] of vavooBadUrls) if (now-e.t>VAVOO_BAD_TTL) vavooBadUrls.delete(k);       // v16
  for (const [k,t] of vavooDeadMap) if (now>t) vavooDeadMap.delete(k);                        // v16
  for (const [k,arr] of segFails) {
    const near=arr.filter(t=>now-t<SEGFAIL_TTL);
    if (near.length) segFails.set(k,near); else segFails.delete(k);
  }
  for (const [k,t] of noBustHosts) if (now-t>NO_BUST_TTL) noBustHosts.delete(k);
  for (const [k,e] of lagMemo) if (now-e.t>2*LAG_TTL_MS) lagMemo.delete(k);
  for (const [k,e] of h265Memo) if (now-e.t>2*H265_TTL) h265Memo.delete(k);
  for (const [k,s] of playSessions) if (now-s.t>SESS_IDLE_MS) playSessions.delete(k);   // v2.7: istanze temporanee chiuse
  for (const [k,t] of fixerDeadMap) if (now>t) fixerDeadMap.delete(k);                  // v2.7: pause fixer per canale scadute
  for (const [k,e] of probeMemo) if (now-e.t>PROBE_TTL_MS) probeMemo.delete(k);             // v2.13: sondaggio testa canale (background)
  for (const [k,t] of suspectMemo) if (now-t>SUSPECT_TTL_MS) suspectMemo.delete(k);     // v2.11: canali h264 corrotti
  for (const [k,e] of segInflight) if (e.done || now-e.t>8000) segInflight.delete(k);  // v10.44: 8s  // v10.42: 10s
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
  // v13.7: le voci nuove sono contatori ({n,t}); accetta entrambe le forme.
  for (const [k,t] of gracefulRetriedMap) { const tt=(typeof t==='number')?t:(t&&t.t)||0; if (now-tt>GRACEFUL_RETRY_COOLDOWN_MS) gracefulRetriedMap.delete(k); }
  for (const [k,a] of chAdapt) if (now-a.t>ADAPT_TTL_NEW) chAdapt.delete(k);
  // v10.46: cleanup providerRooms
  for (const [k,r] of providerRooms) if (now-r.t>PROVIDER_ROOM_TTL) providerRooms.delete(k);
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
  // v1.0: pulizia mappe del motore SWR
  for (const [k,e] of bridgeFp) if (now-e.since>10*60*1000) bridgeFp.delete(k);
  for (const [k,st] of SWR_PUMP) { if (!st.running && now-(st.lastServe||0)>60000) SWR_PUMP.delete(k); }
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
  plApiInvalidate(slug,prov);   // v1.1: anche la copia condivisa (Cache API) e'
  // morta: senza questo, le altre isolate continuavano a servirla per 2 min.
  try { for (const wk of servedWin.keys()) if (wk.indexOf(slug+'|'+prov+'|')===0) servedWin.delete(wk); } catch (e) {}  // niente anti-rewind su finestra morta
  segStat.loopInvalidate++;
}

// --- VAVOO HEALTH ----------------------------------------------------------
// v2.9: default prefer7 TRUE = generazione (7) attuale provata prima quando
// non c'e' ancora storia (il catalogo 28/12 porta (6) e (7) per quasi tutti:
// la preferenza si aggiorna poi da sola con l'esperienza, vedi sotto).
function getVavooHealth(slug) {
  const h=vavooHealth.get(slug);
  if (!h) return {prefer7:true,t:0,fails6:0,fails7:0};
  if (Date.now()-h.t>VAVOO_HEALTH_TTL) { vavooHealth.delete(slug); return {prefer7:true,t:0,fails6:0,fails7:0}; }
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

// v2.9: SONGA COMPARATIVA IN BACKGROUND (il 'worker sceglie il piu' veloce').
// Dopo un resolve riuscito, UNA volta ogni VAVOO_HEALTH_TTL per canale, si
// prova in background L'ALTRA generazione (redirect play3 + playlist): se
// valida ed e' almeno il 25% piu' veloce della generazione che ha appena
// servito, la preferenza si sposta da sola. Zero attesa per l'utente (bg =
// waitUntil), costo 2-3 fetch. La playlist della sonda usa una chiave
// SEPARATA ('vavooProbe|') per non toccare la cache del flusso servito.
const vavooGenProbeAt = new Map();   // cacheKey -> t ultima sonda comparativa
function vavooGenSpeedProbe(cacheKey,cands,winnerGen,winMs) {
  try {
    if (!cacheKey||!winnerGen) return;
    const other=cands.find(x=>x.gen&&x.gen!==winnerGen);
    if (!other) return;
    const last=vavooGenProbeAt.get(cacheKey)||0;
    if (Date.now()-last<VAVOO_HEALTH_TTL) return;   // max 1 sonda ogni 15' per canale
    vavooGenProbeAt.set(cacheKey,Date.now());
    bg(async()=>{
      try {
        const t0=Date.now();
        const u=vavooFixIpUrl(await vavooPlay3Url(other.id));
        if (!u) return;
        const t=await fetchUpstreamPl('vavooProbe|'+cacheKey,u,vavooHeaders({'User-Agent':'VAVOO/1.0'}),10000);
        const ms=Date.now()-t0;
        if (t&&String(t).indexOf('#EXTM3U')>=0&&ms<Math.max(1500,Math.round(winMs*0.75))) {
          const h=getVavooHealth(cacheKey);
          h.t=Date.now(); h.prefer7=(other.gen===7); h.fails6=0; h.fails7=0;
          vavooHealth.set(cacheKey,h);
          vavooURLCache.delete(cacheKey);   // il prossimo resolve riparte dalla gen piu' veloce
          log('vavoo '+cacheKey+': gen ('+other.gen+') piu\' veloce ('+ms+'ms vs '+winMs+'ms): preferenza spostata');
        }
      } catch (e) {}
    });
  } catch (e) {}
}

// v1.1: CACHE PLAYLIST CROSS-ISOLATE via Cache API. Il problema misurato:
// plCache vive SOLO nella memoria di una isolate, ma i poll del player
// rimbalzano tra isolate diverse -> ognuna con la SUA playlist (backend
// vavoo diverso, o addirittura provider di fallback diverso) = MEDIA-SEQUENCE
// che salta avanti/indietro tra due flussi = freeze. La Cache API
// (caches.default) e' CONDIVISA da tutte le isolate dello stesso colo: qui la
// playlist servibile vive UNA volta per colo. Il timestamp e' DENTRO il body
// (il TTL minimo della Cache API e' 2 minuti: la freschezza la giudichiamo
// noi). L'invalidatePlCacheForLoop marca anche qui (apiPlDead) per non
// riservire una finestra morta appena invalidata.
const PLAPI_BASE = 'https://plcache.internal/pl?key=';
const apiPlDead = new Map();       // slug|prov -> until (invalidata, non servire)
let plApiStat = { put: 0, hit: 0, miss: 0, dead: 0 };
function plApiCkParts(ck) {
  const p = String(ck || '').split(':');
  return (p.length >= 2) ? p[0] + '|' + p[1] : null;
}
async function plApiGet(ck) {
  try {
    const parts = plApiCkParts(ck);
    if (parts) {
      const dead = apiPlDead.get(parts);
      if (dead && Date.now() < dead) { plApiStat.dead++; return null; }
    }
    if (!SEGCACHE) return null;
    const r = await SEGCACHE.match(new Request(PLAPI_BASE + encodeURIComponent(String(ck))));
    if (!r) { plApiStat.miss++; return null; }
    const j = await r.json().catch(() => null);
    if (!j || !j.txt || !j.t) { plApiStat.miss++; return null; }
    plApiStat.hit++;
    return { txt: String(j.txt), t: Number(j.t) || 0 };
  } catch (e) { return null; }
}
// v1.4: FINGERPRINT DELLA FINESTRA. Serve a plCacheSet per capire se il
// contenuto e' CAMBIATO davvero: seq + numero di URI + ultimo URI senza
// query (i token in query cambiano a ogni fetch: NON sono 'contenuto').
function plWinFp(txt) {
  try {
    const lines = String(txt || '').split(/\r?\n/);
    let seq = '', n = 0, last = '';
    for (const raw of lines) {
      const ln = raw.trim();
      if (!ln) continue;
      if (ln.charAt(0) === '#') {
        if (!seq) { const m = ln.match(/^#EXT-X-MEDIA-SEQUENCE:(\d+)/i); if (m) seq = m[1]; }
      } else { n++; last = ln.split('?')[0]; }
    }
    return seq + '|' + n + '|' + last;
  } catch (e) { return null; }
}
const plStamp = new Map();   // v1.4: ck -> {t,fp} dell'ultima finestra NUOVA (sopravvive all'evizione LRU)
async function plApiPut(ck, txt) {
  try {
    if (!SEGCACHE || !ck) return;
    const st0 = plStamp.get(String(ck)) || null;
    await SEGCACHE.put(new Request(PLAPI_BASE + encodeURIComponent(String(ck))),
      new Response(JSON.stringify({ txt: String(txt), t: (st0 && st0.t) ? st0.t : Date.now(), fp: (st0 && st0.fp) || undefined }),
        { headers: { 'content-type': 'application/json', 'cache-control': 'max-age=120' } }));
    plApiStat.put++;
  } catch (e) {}
}
function plApiInvalidate(slug, prov) {
  if (slug && prov) apiPlDead.set(slug + '|' + prov, Date.now() + 45000);
}
// v1.4: TIMESTAMP ONESTO (il fix dei blocchi). Se la finestra e' IDENTICA a
// quella gia' in cache (stesso fingerprint), l'eta' NON si azzera: un
// fallback di riserva o un ponte congelato non puo' sembrare 'fresco' per
// sempre. In v1.2 il t=now su ogni set teneva la finestra morta 'fresca'
// all'infinito e /live la serviva finche' il player non finiva la runway.
const plCacheSet = (ck, txt) => {
  if (!ck) return;
  const prev = plCache.get(ck);
  const st0 = plStamp.get(String(ck)) || null;
  const fp = plWinFp(txt);
  const prevFp = (prev && (prev.fp || plWinFp(prev.txt))) || (st0 && st0.fp) || null;
  const prevT = (prev && prev.t) || (st0 && st0.t) || 0;
  const t = (fp && prevFp && fp === prevFp && prevT) ? prevT : Date.now();
  plCache.set(ck, { txt, t, fp: fp || undefined });
  plStamp.set(String(ck), { t, fp: fp || null });
  try { bg(() => plApiPut(ck, txt)); } catch (e) {}   // v1.1: waitUntil, muore col loop mai
};

// v1.1: GUARDIA ANTI-REWIND. Non servire MAI una finestra piu' VECCHIA di
// quella appena data al player (misurato: seq 1797704552 -> 1797704548 ->
// 1797704552 tra isolate diverse = il player riceve indietro segmenti che
// aveva gia' scaricato = stutter). Se la entry in cache e' un rewind della
// STESSA stream (seq vicino), servo l'ultima finestra servita (viva <=grace).
// Se il seq e' di un ALTRO flusso (backend cambiato), accetto la nuova (un
// cambio pulito al bordo del poll e' meglio di una finestra che torna indietro).
const servedWin = new Map();        // winKey -> {seq, txt, t}
function plSeqOf(txt) {
  const m = String(txt || '').match(/#EXT-X-MEDIA-SEQUENCE:(\d+)/i);
  return m ? (parseInt(m[1], 10) || 0) : 0;
}
function antiRewindServe(winKey, ent, graceMs) {
  try {
    const seq = plSeqOf(ent.txt);
    const st = servedWin.get(winKey);
    if (st && st.txt && Date.now() - st.t <= graceMs) {
      const rewound = seq > 0 && st.seq > 0 &&
        seq < st.seq && seq > st.seq * 0.85;   // stesso flusso, finestra piu' vecchia
      if (rewound) { segStat.antiRewind = (segStat.antiRewind || 0) + 1; return st.txt; }
      if (seq === st.seq && ent.txt !== st.txt) { /* stessa finestra: ok */ }
    }
    servedWin.set(winKey, { seq, txt: ent.txt, t: Date.now() });
    if (servedWin.size > 200) servedWin.delete(servedWin.keys().next().value);
  } catch (e) {}
  return ent.txt;
}

// v13.4: giudica il CONTENUTO, non solo il numero di sequenza.
// fingerprint = seq + URL dell'ultimo segmento. Se la fonte ruota i segmenti
// senza cambiare MEDIA-SEQUENCE NON e' un freeze.
// Una playlist arrivata dal fallback 'prevTxt' (fetch fallita) non fa scattare
// il freeze: non e' una prova che la fonte sia ferma.
function checkFreshOrThrow(key,upSeq,upTarget,prov,slug,lastSeg,stale) {
  const now=Date.now(); const st=upFresh.get(key);
  if (stale) { upFresh.set(key,{fp:st?st.fp:null,seq:upSeq,t:now}); return; }
  const fp=String(upSeq)+'|'+(lastSeg||'');
  if (!st || fp!==st.fp) {
    upFresh.set(key,{fp,seq:upSeq,t:now});
    if (freezeDetected.has(key)) {
      freezeDetected.delete(key);
      segStat.freezeRecover++;
    }
    return;
  }
  const maxAge = Math.max(60,(upTarget||4)*STALE_FACTOR)*1000;  // v2.0: min 30->60s. Con segmenti da 12-18s (vavoo) la finestra avanza ogni 12-18s e le pause upstream documentate durano 20-50s: a 30s di minimo ogni pausa normale era un falso FREEZE = srcDead = 503 durante la riproduzione (visto dal vivo su rai-1). 60s = solo i congelamenti VERI.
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
const h265Known = key => { const e=h265Memo.get(key); return !!(e&&Date.now()-e.t<H265_TTL); };   // v2.6: verdetto fresco (vero o falso che sia)
const h265MemoAge = key => { const e=h265Memo.get(key); return e?Date.now()-e.t:Infinity; };     // v2.6: eta' del verdetto (per la re-sonda)

// --- v2.7: ISTANZA TEMPORANEA PER CANALE (sessione di riproduzione) ---------
//   Ogni canale aperto ha la SUA istanza: id STABILE (hash di
//   canale|provider|flags) generato da /live e propagato a TUTTI gli URL /seg
//   (&s=). L'istanza traccia cio' che serve per l'isolamento: quando e' stata
//   aperta, l'ultimo pezzo servito, quanti pezzi/convertiti dal PC. Muore da
//   sola 90s dopo l'ultimo pezzo (cleanupStaleState): chiuso il canale,
//   l'istanza sparisce e non trascina niente con se'. Il cron keepalive NON
//   tocca i provider con un'istanza attiva (anti-cascata: niente switch-ban
//   NTV per IP o cooldown ponti innescati dal background mentre guardi).
const playSessions = new Map();   // sess -> {slug,prov,t,t0,segs,fixed,strict}
const SESS_IDLE_MS = 90*1000;     // niente pezzi per 90s = canale chiuso
function sessIdOf(winKey) { try { return 'k'+strHash(winKey).toString(36); } catch (e) { return ''; } }
function sessNote(id,slug,prov,strict) {
  if (!id||!slug||!prov) return;
  const e=playSessions.get(id);
  if (e) { e.t=Date.now(); return; }
  playSessions.set(id,{slug,prov,t:Date.now(),t0:Date.now(),segs:0,fixed:0,strict:!!strict});
}
function sessTouchSeg(id) {
  const e=playSessions.get(id);
  if (e) { e.t=Date.now(); e.segs++; return e; }
  return null;
}
function sessFixed(id) { const e=playSessions.get(id); if (e) e.fixed++; }
// v2.11: sessione 'AVVELENATA': il pezzo d'ingresso E quello dopo sono entrambi
// senza keyframe decodificabili = il flusso di QUESTO provider e' tutto marcio.
// live() puo' cambiare provider anche a meta' visione (il player riceve la
// finestra nuova al poll dopo, ~2.5s: stessa meccanica del fallback v2.4).
function sessPoison(id) { const e=playSessions.get(id); if (e) e.poisoned=true; }
// provider con almeno un'istanza attiva (per il cron e per /debug)
function sessActiveProvs() {
  const now=Date.now(), out=new Set();
  for (const [,s] of playSessions) if (now-s.t<SESS_IDLE_MS) out.add(s.prov);
  return out;
}
function sessReport() {
  const now=Date.now(), out=[];
  for (const [id,s] of playSessions) {
    if (now-s.t>=SESS_IDLE_MS) continue;
    out.push(s.slug+'/'+s.prov+(s.strict?' [strict264]':'')+' aperta '+Math.round((now-s.t0)/1000)+'s fa, '+
      s.segs+' pezzi'+(s.fixed?(' ('+s.fixed+' dal PC)'):'')+', ultimo '+Math.round((now-s.t)/1000)+'s fa');
  }
  return out.length?out:['nessuna: apri un canale per creare la sua istanza'];
}
// --- v2.13: PROBE IN BACKGROUND + CANALI SOSPETTI -----------------------------
// Il decoder hardware del player parte solo da un keyframe VERO. I pezzi H264
// di alcuni provider (misurato 28/12 su Sky Sport 24 daddy) arrivano con la
// testa corrotta (struttura NAL e flag K a posto, slice illeggibili): il
// watchdog del player (4s) uccide il canale.
// v2.13: il pezzo H264 si serve STREAMING subito (come v2.10) e la TESTA (2MB)
// va al PC in BACKGROUND (bg/waitUntil): il fixer v2.8 decodifica soltanto e
// risponde ok (keyframe vero raggiungibile: tutto regolare) | nokey (ingresso
// irrecuperabile: il canale e' sospetto). Il verdetto NON cambia il pezzo in
// corso: cambia il provider al poll dopo (live(), meccanica v2.11).
// probeMemo: 'ch|prov' -> {t, v} con v = 'pending' | 'ok' | 'nokey' | 'off'.
//   'off' = fixer senza probe (v2.7 risponde 200+corpo) o errore di rete:
//   tutto tace e si riprova tra PROBE_OFF_MS (comportamento v2.10).
const probeMemo=new Map();
const PROBE_TTL_MS=10*60*1000;
const PROBE_OFF_MS=10*60*1000;
const PROBE_HEAD=2*1024*1024;
const probeStat={sent:0,ok:0,nokey:0,off:0,err:0,switch:0};
// v2.14: gate dei sondaggi alternati (max 1 catena ogni 5s per isolate) e
// ring degli ultimi verdetti (max 8) da mostrare in /stats.
const PROBE_ALT_COOLDOWN_MS=5000;
let PROBE_ALT_GATE=0;
const probeLastArr=[];
function probeLastPush(fk,pv){
  try {
    probeLastArr.push({t:Date.now(),k:fk,v:pv?pv.v:'ko',real:(pv&&pv.real!=null)?pv.real:null,vres:(pv&&pv.vres)||''});
    if (probeLastArr.length>8) probeLastArr.shift();
  } catch (e) {}
}
const probeLastList=()=>{ const out=[]; for(const e of probeLastArr) out.push(e.k+'='+e.v+(e.real!=null?(' reali:'+e.real):'')+(e.vres?(' '+e.vres):'')); return out.length?out.join(' | '):'nessuno'; };
function probeStateOf(fk){
  const e=probeMemo.get(fk);
  if (!e) return null;
  const ttl=e.v==='off'?PROBE_OFF_MS:PROBE_TTL_MS;
  return (Date.now()-e.t<ttl)?e:null;
}
// manda la testa al PC e aggiorna le memo in base al verdetto (bg).
// head = Uint8Array (gia' tagliata a PROBE_HEAD dal chiamante).
function fireProbe(fk,ch,prov,sess,fc,head){
  try {
    if (!fk||!fc||!head||head.length<150*1024) return;          // testa troppo corta: verdetto inaffidabile
    if (fixerDeadFor(fk)) return;                               // il fixer e' in pausa per questo canale
    if (suspectHit(fk)) return;                                 // gia' condannato (nokey fresco): niente da scoprire, si aspetta la scadenza
    const st=probeStateOf(fk);
    if (st) { if (st.v==='pending'&&Date.now()-st.t<30000) return; if (st.v!=='nokey') return; }
    // nokey scaduto (suspect pure scaduto): si puo' ri-sondare
    probeMemo.set(fk,{t:Date.now(),v:'pending'});
    probeStat.sent++;
    bg(async()=>{
      const pv=await fixerProbe(fc,head);
      probeLastPush(fk,pv);                                      // v2.14: ultimi verdetti in /stats
      if (pv&&pv.v==='ok') {
        probeMemo.set(fk,{t:Date.now(),v:'ok'}); probeStat.ok++;
        return;
      }
      if (pv&&pv.v==='nokey') {
        probeMemo.set(fk,{t:Date.now(),v:'nokey'}); probeStat.nokey++;
        suspectSet(fk);
        if (sess) sessPoison(sess);
        log('probe '+ch+'/'+prov+': testa non decodificabile (nokey'+(pv.real!=null?', frame reali='+pv.real:'')+(pv.vres?' '+pv.vres:'')+'): canale sospetto, cambio provider al prossimo poll');
        // v2.14: sondaggio degli altri provider UNO ALLA VOLTA e con GATE
        // globale (max 1 catena ogni PROBE_ALT_COOLDOWN_MS per isolate): la
        // v2.13 partiva con 3-4 catene insieme a ogni nokey = cascata.
        const now=Date.now();
        if (now-PROBE_ALT_GATE>PROBE_ALT_COOLDOWN_MS) { PROBE_ALT_GATE=now; bg(probeAlternatesOf(ch,fc)); }
        return;
      }
      probeMemo.set(fk,{t:Date.now(),v:'off'});
      if (!pv) probeStat.off++; else probeStat.err++;
    });
  } catch (e) {}
}
// v2.14: HEAD del canale verso il fixer v2.8+: 204 + x-fixer-action, NESSUN
// corpo. Con il fixer v2.9 arrivano anche x-fixer-real (frame REALI, non grigi)
// e x-fixer-vres (risoluzione del primo frame), mostrati in /stats.
// Ritorna {v:'ok'|'nokey'|'error', real, vres} | null (fixer senza probe / KO).
async function fixerProbe(cfg,head){
  try {
    const r=await fetchT(cfg.url+'/fix?mode=probe',
      {method:'POST',headers:{'x-fixer-token':cfg.tok,'content-type':'video/mp2t'},body:head},9000);
    if (r.status===204 && r.headers.get('x-fixer-probe')==='1') {
      const rr=r.headers.get('x-fixer-real');
      return {v:(r.headers.get('x-fixer-action')||'error'),
              real:(rr==null?null:parseInt(rr,10)),
              vres:(r.headers.get('x-fixer-vres')||'')};
    }
    return null;   // fixer v2.7 (risponde 200+corpo) o KO: probe non supportato
  } catch (e) { return {v:'error'}; }
}
// v2.14: dopo un nokey si sondano in BACKGROUND anche gli ALTRI provider del
// canale (resolveForDiag: nessuna stanza/sessione toccata), cosi' il cambio
// provider del poll dopo atterra DIRETTAMENTE su una fonte pulita invece di
// scavalcare un provider corrotto alla volta (Sky Sport 24: daddy+vavoo+ntv
// proxyano lo stesso flusso marcio, s4u e' pulito: 3 errori -> 1).
// v2.14: UN provider ALLA VOLTA (for..of, la v2.13 li apriva TUTTI insieme
// con Promise.all: 3-4 catene di resolve+playlist+segmento contemporanee per
// ogni nokey = raffica sui provider dall'IP egress condiviso, rischio
// rate-limit = cascata sugli ALTRI canali che usano quei provider, e raffica
// di probe al PC). La camminata si FERMA al primo 'ok' (fonte pulita trovata:
// il reorder del fallback la mettera' davanti) e azzera i sondaggi inutili.
async function probeAlternatesOf(slug,fcIn){
  try {
    const c=findCh(slug); if (!c) return;
    const hasId=p=>(p==='s4u'?!!c.s4u:p==='ntv'?!!c.ntv:p==='daddy'?!!c.daddy:!!(c.vv||c.vavoo||c.vid6||c.vid7));
    const provs=['vavoo','daddy','ntv','s4u'].filter(p=>hasId(p)&&!suspectHit(slug+'|'+p));
    if (!provs.length) return;
    const fc=fcIn||fixerCfgLast();
    if (!fc) return;
    for (const p of provs) {                                    // v2.14: SEQUENZIALE, uno alla volta
      try {
        const fk=slug+'|'+p;
        const st=probeStateOf(fk);
        if (st&&st.v!=='nokey') return;                        // gia' sondato di recente: la catena finisce qui
        probeMemo.set(fk,{t:Date.now(),v:'pending'});
        probeStat.sent++;
        const rs=await resolveForDiag(p,c);                    // playlist del provider (catena vera, zero side-effect su stanze)
        if (!rs||!rs.url) { probeMemo.set(fk,{t:Date.now(),v:'off'}); return; }
        const r=await fetchT(rs.url,{headers:rs.headers},20000);
        if (!r||!r.ok) { probeMemo.set(fk,{t:Date.now(),v:'off'}); return; }
        const txt=await r.text();
        const segs=String(txt).split(/\r?\n/).map(s=>s.trim()).filter(s=>/\.ts(\?|$)/i.test(s));
        if (!segs.length) { probeMemo.set(fk,{t:Date.now(),v:'off'}); return; }
        const segU=segs[segs.length-1].startsWith('http')?segs[segs.length-1]:(new URL(segs[segs.length-1],rs.url)).href;
        const r2=await fetchT(segU,{headers:rs.headers},15000);
        if (!r2||!r2.ok||!r2.body) { probeMemo.set(fk,{t:Date.now(),v:'off'}); return; }
        const rd=r2.body.getReader(); const parts=[]; let n=0;
        while (n<PROBE_HEAD) { const {done,value}=await rd.read(); if (done) break; parts.push(value); n+=value.length; }
        try { rd.cancel(); } catch (e) {}
        const head=new Uint8Array(Math.min(n,PROBE_HEAD)); let wp=0;
        for (const b of parts) { const take=Math.min(b.length,head.length-wp); head.set(take===b.length?b:b.subarray(0,take),wp); wp+=take; if (wp>=head.length) break; }
        const pv=await fixerProbe(fc,head);
        probeLastPush(fk,pv);                                    // v2.14: ultimi verdetti in /stats
        if (pv&&pv.v==='ok') { probeMemo.set(fk,{t:Date.now(),v:'ok'}); probeStat.ok++; return; }   // pulito: la catena finisce
        if (pv&&pv.v==='nokey') {
          probeMemo.set(fk,{t:Date.now(),v:'nokey'}); probeStat.nokey++;
          suspectSet(fk);
          log('probe '+slug+'/'+p+': testa non decodificabile (nokey'+(pv.real!=null?', frame reali='+pv.real:'')+(pv.vres?' '+pv.vres:'')+'): provider sospetto');
          continue;                                             // marcio: si prova il prossimo
        }
        probeMemo.set(fk,{t:Date.now(),v:'off'});
        if (!pv) probeStat.off++; else probeStat.err++;
        return;                                                 // fixer senza probe/KO: la catena finisce
      } catch (e) { try { probeMemo.set(slug+'|'+p,{t:Date.now(),v:'off'}); } catch (e2) {} }
    }
  } catch (e) {}
}
// suspectMemo: 'ch|prov' -> t. Un verdetto probe 'nokey' dal PC = corruzione
// confermata della fonte: live() cambia provider al poll dopo (e all'apertura
// se non c'e' una sessione attiva non avvelenata). Memo 10min.
const suspectMemo=new Map();
const SUSPECT_TTL_MS=10*60*1000;
const suspectSet=k=>{ if(k) suspectMemo.set(k,Date.now()); };
const suspectHit=k=>{ const t=suspectMemo.get(k); return !!(t&&Date.now()-t<SUSPECT_TTL_MS); };
const suspectList=()=>{ const now=Date.now(),o=[]; for(const [k,t] of suspectMemo) if(now-t<SUSPECT_TTL_MS) o.push(k+' '+Math.ceil((SUSPECT_TTL_MS-(now-t))/1000)+'s'); return o; };
const probeList=()=>{ const now=Date.now(),o=[]; for(const [k,e] of probeMemo) { const ttl=e.v==='off'?PROBE_OFF_MS:PROBE_TTL_MS; if(now-e.t<ttl) o.push(k+':'+e.v); } return o.length?o.slice(0,12):['nessuno']; };