// ============================================================================
// TVNOW-CF v18.0 - FINE SCHERMATE DI CARICAMENTO + ANTI-FREEZE (20/12/2026)
//   DIAGNOSI (censimento live 20/12/2026, 83 canali utente): 29 su 83 = schermo
//   di caricamento. Cause trovate e misurate:
//     1) SCOREZONE MORTO: testscore.pxxl.pro risponde 403 'Site access
//        required' da ogni IP (ScoreZone e' passato a un servizio livescore:
//        new.scorezone.workers.dev = /fixtures /live /schedule). 18 canali
//        utente su scz, 12 salvabili via vavoo (id catalogo Italy nuovi).
//     2) SPORTS4U BANNA L'IP DEL PONTE: '/api/streams' risponde 403
//        dall'IP Hostless ma 200 da altri IP. 3 canali s4u a terra. Fix:
//        quando il ponte riporta 'feed Sports4U HTTP 403' il worker passa
//        alla catena DIRETTA (gate+watch+playlist+seg con biglietto per
//        richiesta, come v14.6) invece di restituire 503.
//     3) NTV: la fonte dichiara 'channel temporarily unavailable' su 18 dei
//        26 canali utente. Tutti hanno un ID daddy VIVO e sano (daddy 26/26
//        nel censimento). Fix: remap prov -> daddy + fallback fonte-morta.
//     4) VAVOO LENTO: 5.2s di mediana (fino a 21.6s) per ogni refresh della
//        playlist: con finestra a 2 segmenti il player muore di fame.
//        Fix: race parallelo sui 2 host CDN sunshine, cache fresca 4.5s con
//        refresh in background ogni 3.5s (il carico upstream resta quello di
//        uno spettatore vero), timeout segmento 15s (era 7s: il CDN sunshine
//        a volte supera i 7s sul primo byte).
//   ANTI-FREEZE:
//     - finestra playlist 3 segmenti (daddy/ntv/vavoo: era 2): +50% runway a
//       costo ZERO di delay (EXT-X-START resta -2s dal live edge)
//     - FALLBACK FONTE-MORTA: se la fonte DICHIARA la morte del canale
//       (NTV 'channel temporarily unavailable', SCZ 'Site access required',
//       VAVOO 'nessun backend italiano', DADDY 'player 2 non trovato') il
//       canale viene servito da un ALTRO provider mappato (memo 5 min) invece
//       dello schermo di caricamento. I guasti transitori (timeout, 429, 502)
//       NON fanno fallback: la dottrina v13 (provider indipendenti, nessuna
//       cascata) resta intatta.
//     - fix BUG v17: plCache.delete(ckOf(prov)) in /seg referenziava ckOf
//       fuori dallo scope di live() -> ReferenceError inghiottito -> la cache
//       con segmenti morti non veniva MAI invalidata. Ora invalidazione
//       corretta via invalidatePlCacheForLoop.
//     - retry breve sui 429/503 dei segmenti (blip CDN), graceful-retry 6->3,
//       vavooDeadMap 45s->20s (i backend flappano, riprova prima).
// ============================================================================
// TVNOW-CF v17.0 - LIVE EDGE VERO + SEGMENTI IN STREAMING (fix delay + blocchi)
//   - DELAY (due bug trovati e risolti):
//     1) #EXT-X-START:TIME-OFFSET=0 NON e' il live edge: per RFC 8216 lo 0 =
//        INIZIO della playlist = segmento piu' VECCHIO della finestra. I player
//        che onorano il tag partivano fino a N segmenti dietro il live e ci
//        restavano per tutta la visione. Ora TIME-OFFSET NEGATIVO (-1.5/-3s
//        dalla fine = live edge) e le playlist del ponte (daddy/ntv) vengono
//        TRIMMATE a 2 segmenti (s4u 4) senza toccare le URL dei segmenti.
//     2) playlist STANTIE servite per velocita': FAST-ZAP cache 30s + SWR
//        ponte 8s (+5s lato ponte NTV) = ingresso anche 30s dietro il live e
//        finestre che avanzano a balzi: il player resta indietro e muore di
//        fame. Ora la cache serve solo se appena riscritta (<=1.2s, s4u 6s),
//        altrimenti si rivalida IN LINEA con single-flight: N spettatori =
//        1 sola fetch upstream per ciclo, passo identico a uno spettatore
//        vero, il cambio canale resta istantaneo dal secondo giro.
//   - BLOCCHI (quattro cause trovate e risolte):
//     1) il worker bufferava TUTTO il segmento (fino a 24MB) prima di servire
//        il primo byte: consegna SERIALE = doppio del tempo reale -> underrun
//        sistematico sui segmenti freschi (network-caching 1500ms). Ora i
//        segmenti >2MB SCORRONO in streaming (primo byte subito, download
//        origine->player in parallelo); i piccoli restano buffer+valida+cache.
//     2) timeout primo-byte 20s (fino a 40-60s con i retry in serie) -> 7s
//        (scz resta 20s: primo byte osservato a 10-12s): un pezzo appeso non
//        tiene piu' il player fermo mezzo minuto, il refresh e' chirurgico.
//     3) graceful-retry e fallback prevTxt SENZA limite di eta': playlist con
//        segmenti gia' morti = 404 a raffica = freeze. Ora grazia 45s (scz
//        120s: i suoi token vivono 7-10 min) e prevTxt solo se <=30s.
//     4) ponte KO: prima cadeva tutto; ora serve l'ultima playlist buona
//        entro 45s mentre il pool riprova (BRIDGE_GRACE_MS).
//   - v16.0 resta alla base: guardia lingua vavoo (PMT ISO 639), resolve play3
//     del catalogo ufficiale, ponte per daddy/ntv/s4u, provider fisso per
//     canale, anti-block, cron keepalive ogni 5 minuti.
// ============================================================================
// TVNOW-CF v16.0 - GUARDIA LINGUA ITALIANA VAVOO + FAST-ZAP + ANTI-BLOCK:
//   - GUARDIA LINGUA (diagnosi 19/12/2026): i backend vavoo servono la STESSA
//     ID con audio diverso minuto per minuto (RSI La 1 = turco, F1 = tedesco,
//     Eurosport = francese, DAZN = inglese). Il resolve legge ora il PMT del
//     segmento (descriptor ISO 639): audio dichiaratamente STRANIERO o video
//     H265 = backend RESPINTO, si riparte con un 302 play3 nuovo (altro
//     backend) fino a 2 flip. 'und' (nessun metadato) accettato. Se nessun
//     backend e' italiano: 503 pulito (il player ha l'entrata Daddy/NTV).
//     Esito per canale visibile su /vlang. Parser TS validato 1:1 con ffprobe.
//   - CATALOGO: priorita' alle voci del gruppo Italy (prima il match per nome
//     beccava la versione tedesca/francese del canale).
//   - FAST-ZAP: cambio canale veloce MAI in attesa del resolve: playlist
//     recente (<=30s) servita ALL'ISTANTE dalla cache (7-45ms) mentre in
//     background si rinfresca dal provider. Testato: gap 3-20s tutti <50ms.
//   - ANTI-BLOCK: blacklist backend respinti (chiave stabile host+hash-flusso,
//     TTL 90s), fail-fast 45s su fonte vavoo tutta morta, refresh chirurgico
//     del segmento vavoo (token nuovo, stessa URL), playlist da ponte in
//     plCache (graceful-retry anche per daddy/ntv/s4u: il ponte vacilla ma lo
//     stream non muore), EXT-X-START al live edge su TUTTE le playlist.
//   - v15.0 resta alla base: vavoo via play3 (catalogo ufficiale), NTV
//     fallback diretto se il ponte e' in ban, nessun cambio provider.
// ============================================================================
// TVNOW-CF v15.0 - VAVOO VIA PLAY3 (CATALOGO UFFICIALE) + NTV FALLBACK DIRETTO:
//   - DIAGNOSTICA 19/12/2026 (repo vavoo-channels 10/15 OK, 5 KO su 503):
//     i canali KO risolvevano su token sunshine NASCITI MORTI ('Unavailable 1'
//     su http://IP:8008 e su entrambi gli host CDN). La via GIUSTA e' il
//     percorso del catalogo ufficiale: GET vavoo.to/live2/play3/<id>.m3u8 ->
//     302 -> URL sunshine con token VIVO (i segmenti .ts relativi funzionano).
//     L'indirizzo del catalogo e' www2.vavoo.to/live2/index?countries=all&
//     output=json (fonte degli index_Italy.m3u della community, ma PIU' FRESCO:
//     da qui il nuovo id SKY SPORTS GOLF 2717740015 mentre il vecchio 3897711086
//     e' morto). Cloudflare non raggiunge http://IP:8008: il Location viene
//     convertito sugli host CDN (stesso path /sunshine, token valido: testato).
//   - vavooResolveDual riscritta: catena candidati = [URL in cache che
//     funziona, play3(catalogo), play3(vid7), play3(vid6), legacy full-id,
//     legacy numerico] e OGNI candidato viene VALIDATO (playlist #EXTM3U)
//     prima di essere accettato. Bug v14: il resolve full-id tornava un URL
//     (anche morto) e quello VINCEVA, i numerici non venivano mai provati.
//   - sky-sport-golf: vid7 2717740015 (nuova generazione catalogo). F1 e RSI
//     La 1 si riprendono via play3 (2289038972 / 2290395046).
//   - NTV: se il ponte e' in pausa ban ('too many channel switches', ban
//     cumulativi sull'IP Hostless) si prova la catena DIRETTA dal worker: NTV
//     resta NTV (stessa API, stessa fonte), cambia solo l'IP di uscita.
//     Daddy resta via ponte, vavoo resta worker-direct.
//   - Nessun cambio provider: un canale vavoo morto resta vavoo (503 pulito
//     se la fonte non ha proprio il canale: SKY SPORT MAX rimosso dal
//     catalogo vavoo, DAZN 1 solo id (6) morto).
// ============================================================================
// TVNOW-CF v14.23 - FIX AVVELENAMENTO PONTE + SCZ FUORI CATALOGO:
//   - il ponte risponde 200 + 'ponte <p> ERRORE: ...' quando e' VIVO ma il
//     canale e' KO alla fonte (410 provider ended, 503 loro, ban NTV): prima
//     contava come KO del ponte e 3 canali morti mettevano il pool in cooldown
//     90s bloccando ANCHE i canali vivi. Ora: bridgeNote(base,true), niente
//     retry a freddo inutile, cache negativa 30s (BRIDGE_SRCERR_MS)
//   - SCOREZONE ha eliminato i canali italiani dal catalogo (test 19/12/2026:
//     i 38 ID mappati sono spariti, playback 404; catalogo attuale = soli
//     canali esteri). I canali scz con alternative valide sono passati a
//     vavoo (worker-direct, zero banda ponte) o daddy (via ponte). Gli ID scz
//     restano mappati per un eventuale ritorno della fonte.
//   - sky-calcio-254 RIMOSSO (prov ntv fisso ma ntv mai mappato: config morta)
// ============================================================================
// TVNOW-CF v14.22 - DADDY SOLO PLAYER 2 + NTV VIA PONTE:
//   - rimosso OGNI residuo hdm1 (fastpath wideiptv) e DamitV: i player
//     1/3/7 (dembed) hanno Turnstile + edge morto, il player 5 (ksohls.ru)
//     ha il dominio morto e il 4 (livelive24) e' 404: l'unica via e' il
//     player 2 (cast -> reportswop _econfig -> CDN 7odxv0l067ka:8443).
//     Il token ?s= della playlist e' legato all'IP che ha aperto l'embed:
//     la via stabile e' il ponte Hostless a IP fisso (v. test 19/12/2026)
//   - eliminato il fallback incrociato daddy->ntv: daddy e' daddy, un
//     provider KO dà 503 pulito (niente sostituzioni)
//   - NTV: se configurato NTV_BRIDGE la playlist arriva dal ponte (IP fisso,
//     niente ban 'too many channel switches'); i segmenti restano diretti
//     (chunk.tvnow247.today non richiede referer ne' IP fisso)
//   - VAVOO: alla caduta playlist (token sunshine scaduto, 'Unavailable')
//     si ri-risolve UNA volta a cache bypassata prima di arrendersi
//   - S4U_BRIDGE / DADDY_BRIDGE / NTV_BRIDGE: piu' URL separati da virgola,
//     cooldown 90s dopo 3 KO, retry a freddo, SWR 8s, ping keep-warm cron
// ============================================================================
let MODULE_CTX = null; let SUB_BUDGET = 45; let DADDY_FETCHES = 0;  // v10.59: 45 sotto il limite reale CF di 50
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
      if (path === '/live' || path === '/ntv' || path === '/vavoo' || path === '/daddy' || path === '/scz' || path === '/s4u')
        return new Response(null, { status: 200, headers: { 'content-type': 'application/vnd.apple.mpegurl', 'cache-control': 'no-cache', ...CORS() }});
      return new Response(null, { status: 200, headers: CORS() });
    }
    try { switch (path) {
        case '/live':  return await live(u, P, env, null);
        case '/ntv':   return await live(u, P, env, 'ntv');
        case '/vavoo': return await live(u, P, env, 'vavoo');
        case '/daddy': return await live(u, P, env, 'daddy');
        case '/scz': return await live(u, P, env, 'scz');
        case '/sz':  return await live(u, P, env, 'scz');  // v12.2: alias playlist repo /sz?ch=<nome>
        case '/s4u': return await live(u, P, env, 's4u');
        case '/s4ufeeds': return R(await s4uFeedsReport(u), 200, TXT());
        case '/sczfeeds': return R(await sczFeedsReport(u), 200, TXT());  // v12.2: era citata in uso() ma mai cablata
        case '/m3u': return R(m3uGen(u, P), 200, { 'content-type':'application/x-mpegurl; charset=utf-8', ...CORS() });
        case '/seg':   return await seg(u, req, env);
        case '/grep':  return await grepEp(u, env);
        case '/player': return await player(u, P);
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
        case '/debug': return R(debug(), 200, TXT());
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
  // v14.0: cron trigger ogni 5 minuti -> keepalive di tutti i canali di tutti i provider
  async scheduled(event, env, ctx) {
    MODULE_CTX = ctx || null;
    SUB_BUDGET = 45; DADDY_FETCHES = 0;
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
const SEG_TIMEOUT = 7000;   // v17.0: era 20s. Deadline del PRIMO BYTE (il
// corpo poi scorre in streaming). Prima, con il buffer integrale, 20s
// sembravano necessari; con lo streaming un pezzo appeso va tagliato presto:
// refresh dell'URL e retry veloci, il player non aspetta mezzo minuto.
const SEG_TIMEOUT_SCZ = 20000;  // v17.0: scz resta largo: primo byte osservato a 10-12s (pezzi 6-13MB)
// v18.0: timeout primo byte PER PROVIDER. Il CDN sunshine di vavoo serve il
// primo byte a volte oltre i 7s (osservato 8-12s): a 7s v17 lo tagliava ->
// retry inutile -> 504 al player = freeze. vavoo 15s, scz 20s, altri 7s.
const SEG_TIMEOUT_VAVOO = 15000;
const segTimeoutFor = prov => prov==='scz'?SEG_TIMEOUT_SCZ:(prov==='vavoo'?SEG_TIMEOUT_VAVOO:SEG_TIMEOUT);
const STREAM_SEGS_MIN = 2*1024*1024;  // v17.0: sotto i 2MB buffer+validazione+cache; sopra: STREAMING
// v13.1: deadline per provider. s4u a freddo: feeds 18s + gate 22s + watch
// 20s + playlist 12s > 22s del v13.0 (che uccideva la stanza a meta' con
// 'The operation was aborted' - log del 14/12). Altri provider: 30s.
const PROV_TIMEOUT_MS = 28000;    // v13.2: scz ha un budget suo (vedi sotto)
const PROV_TIMEOUT_S4U = 65000;    // v13.1: solo s4u
const LIVE_DEADLINE_MS = 30000;   // v10.46: era 30s. v13.1: 30s per tutti
const LIVE_DEADLINE_S4U = 70000;   // v13.1: solo s4u
// v13.2: scorezone e' il provider piu' lento (playback 6-13s + playlist fino a
// 14s + retry token). A 28s la stanza moriva mentre la CDN rispondeva.
const PROV_TIMEOUT_SCZ = 45000;    // v13.2: solo scz
const LIVE_DEADLINE_SCZ = 50000;   // v13.2: solo scz
const SEG_BUFFER_MAX = 24 * 1024 * 1024;  // v13.8: era 8 MB. I pezzi scz
// pesano 10-13 MB: sopra 8 MB il worker li passava al player SENZA controllarli
// e senza metterli in cache -> un pezzo tagliato arrivava al player
// (fragParsingError, schermo nero) e ogni richiesta riscaricava 12 MB.
const WARM_RESERVE = 14;
const PREFETCH_SEGS = 3;
const STALE_FACTOR = 4;  // v10.46: era 6. Freeze detection piu' veloce, meno stalli
const MAX_BUFFER_SECS = 30;
const SEG_CACHE_TTL = 120;
const SEG_API_TTL = 120;
const SEGFAIL_TTL = 60*1000, SEGFAIL_MAX = 3, SEGFAIL_EARLY = 1;
const PL_CACHE_TTL = 500;
const PL_STALE_MS = 2000;
// --- v16.0: FAST-ZAP + GUARDIA LINGUA VAVOO --------------------------------
// v17.0: FAST-ZAP RIMOSSO. La playlist stantia (fino a 30s) veniva servita
// subito per risparmiare il resolve, ma ogni secondo di playlist vecchia e'
// un secondo di dietro dal live che il player si porta per tutto il
// collegamento (e la finestra che avanza a balzi = fame = blocchi). Ora la
// cache serve SOLO se appena riscritta (<=1.2s): cambio canale istantaneo
// dal secondo accesso (single-flight upstream) e playlist sempre fresca.
const PL_FRESH_SERVE_MS = 1200;
// v16: il resolve vavoo verifica AUDIO (descriptor ISO 639 nel PMT) e codec:
// backend con audio sicuramente STRANIERO o H265 = respinto, si riparte con
// un 302 play3 nuovo (altro backend). 'und' (nessun metadato) accettato.
const VAVOO_LANG_TTL = 10*60*1000;   // memo esito guardia per URL playlist
const VAVOO_LANG_FLIPS = 2;          // max flip backend per lingua/codec
const LANG_TARGET = 'ita';
const LANG_FOREIGN = new Set(['deu','ger','eng','fra','fre','tur','spa','por','rus','pol','nld','cze','svk','swe','dan','nor','fin','hun','ron','rum','ara','hin','ell','gre','bul','ukr','srp','hrv','slv','lit','lav','est','cat','gal','eus','que']);
const vavooLangMemo = new Map();     // hash(url playlist) -> {langs,codec,bad,reason,t}
const vavooLangLast = new Map();     // slug -> {langs,codec,t} (report /vlang)
const vavooBadUrls = new Map();      // hash(url playlist) -> {t} backend respinti dalla guardia (lingua/H265)
const VAVOO_BAD_TTL = 90*1000;        // v16: blacklist backend breve: la lingua flappa, riprova presto
const vavooDeadMap = new Map();       // v16: slug -> until (fonte TUTTA morta: fail-fast, non si rifà la catena)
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
const PLAYLIST_FRESH_MS = 1200;
// v18.0: vavoo ha una finestra fresca PIU' AMPIA (4.5s): il suo CDN sunshine
// impiega 2-6s a servire la playlist (mediana /live v17: 5.2s, picchi 21s).
// Con il refresh proattivo in background (scheduleVavooRefresh, ogni 3.5s per
// canale attivo) la cache resta giovane e il poll del player e' un hit
// immediato. Il carico upstream NON cambia: una fetch per ciclo, identica a
// uno spettatore vero, solo spostata fuori dal cammino critico del player.
const VAVOO_PL_FRESH_MS = 4500;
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
const VER = 'TVNOW-CF v18.0';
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
const DADDY_WATCH_TTL = 3 * 60 * 1000;  // v10.49: URL catena watch expire rapidi
// v18.0: BUG v14.22 RISOLTO. DADDY_PROBE_TTL era referenziato in daddyResolve
// ma MAI definito: al secondo giro (cache piena) la catena diretta daddy
// moriva con ReferenceError. La via era codice morto con il ponte configurato
// e il bug non si vedeva; ora che la catena diretta e' il fallback del ponte
// va definito: re-probe del player 2 ogni 90s (cache 3').
const DADDY_PROBE_TTL = 90 * 1000;
const DADDY_FETCH_MAX = 8;  // v10.59: era 30. Daddy semplificato: max 8 fetch totali
const daddyCastHosts = new Set();     // v14.16: host CDN del player 2 Daddy (con e senza porta)
function daddyNoteCastHost(u) {
  try { const x=new URL(u); daddyCastHosts.add(x.host.toLowerCase()); daddyCastHosts.add(x.hostname.toLowerCase()); } catch (e) {}
}
const FREEZE_TTL = 20 * 1000;  // v10.46: era 30s. Riprende piu' in fretta dopo freeze
// PATCH B: segsMin 2 -> delay minimo, runway 0 per live edge
const PROV_CFG = {
  scz:   { runwayBase: 0, runwayMin: 1, segsMin: 4, plFresh: 300,  plStale: 2000 },
  s4u:   { runwayBase: 0, runwayMin: 1, segsMin: 4, plFresh: 300,  plStale: 2000 },
  ntv:   { runwayBase: 0, runwayMin: 1, segsMin: 3, plFresh: 300,  plStale: 2000 },
  vavoo: { runwayBase: 0, runwayMin: 1, segsMin: 3, plFresh: 300,  plStale: 2000 },
  daddy: { runwayBase: 0, runwayMin: 1, segsMin: 3, plFresh: 300,  plStale: 2000 }
  // v18.0: segsMin 2->3 (daddy/ntv/vavoo): +50% runway per il player a costo
  // ZERO di delay (EXT-X-START resta -2s dal live edge: la finestra dice solo
  // quanto INDIETRO il player puo' restare, non dove parte). Con 2 segmenti
  // (~8-12s) ogni singhiozzo della catena = fame = schermo di caricamento.
};
// v12.0: whitelist dei nuovi provider scorezone (testscore.pxxl.pro = API+
// CDN HLS di scorezonetv.cv) e sports4u (API + edge*.sports4u.st CDN)
const HOST_WHITELIST = [
  'cfbu247.sbs','tvnow247.today',
  'testscore.pxxl.pro','scorezonetv.cv','scorezone.workers.dev',  // v12.0: provider scz (ScoreZone/CNCverse)
  'sports4u.st',  // v12.0: provider s4u (API + edge3/edge5.sports4u.st via suffisso)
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
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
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
// v12.0: campi provider -> scz: ID ScoreZone FHD (o primario), sczb: ID ScoreZone
// HD/secondario, s4u: channelId sports4u.st (gate PoW; basket e fallback Sky).
// kz (kaizu) RIMOSSO: provider abbandonato.
// ScoreZone: varianti FHD/HD sono canali CNCverse con ID diversi
// (es. SKY SPORT 24 FHD a115fe814981b4169e20953a / HD 140dbd2160e3e93377d95491).
const CHANNELS = [
  // v14.1: prov scz come da lista canali (ScoreZone FHD/HD)
  { slug:'sky-sport-24', name:'Sky Sport 24', prov:'vavoo', scz:'a115fe814981b4169e20953a', sczb:'140dbd2160e3e93377d95491', s4u:'SkySport24.it', ntv:'869', vavoo:'sky sport 24', vv:'344556251909fe0b312736', daddy:'869', dl:'SkySport24IT', tvnow:'', vid6:'2775802255', vid7:'3445562519' },
  { slug:'sky-sport-uno', name:'Sky Sport Uno', prov:'vavoo', scz:'3318ccae17a433a1dfe66b4e', sczb:'f8d2a5ce7433ff6f81a14840', s4u:'SkySportUno.it', ntv:'461', vavoo:'sky sport uno', vv:'3192996672d2c923be0346', daddy:'461', dl:'SkySportUnoIT', tvnow:'', vid6:'210669162', vid7:'3192996672' },
  { slug:'sky-sport-calcio', name:'Sky Sport Calcio', prov:'vavoo', scz:'ba3b43da1963bae183ba627e', sczb:'b9e0ba918fd2b112fe0e7d7c', s4u:'SkySportCalcio.it', ntv:'870', vavoo:'sky sport calcio', vv:'449990998077a7691828f', daddy:'870', dl:'SkySportCalcioIT', tvnow:'', vid6:'1665920101', vid7:'449990998' },
  // v18.0: prov s4u->daddy (sports4u banna l'IP del ponte: feeds 403; Tennis/Basket/Max
  // hanno ID daddy vivi 26/26. s4u resta mappato come riserva + fallback diretto).
  { slug:'sky-sport-tennis', name:'Sky Sport Tennis', prov:'daddy', scz:'', sczb:'', s4u:'SkySportTennis.it', ntv:'576', vavoo:'sky sport tennis', vv:'78546677680f40b76841', daddy:'576', dl:'SkySportTennisIT', tvnow:'', vid6:'2100771782', vid7:'78546677' },
  { slug:'sky-sport-arena', name:'Sky Sport Arena', prov:'vavoo', scz:'de7f5d5344a3cc6285fc23b9', sczb:'3b9a9ff1e7a7431cafa206fc', s4u:'SkySportArena.it', ntv:'462', vavoo:'sky sport arena', vv:'25559607139e6fd9b93dd6', daddy:'462', dl:'SkySportArenaIT', tvnow:'', vid6:'3007400791', vid7:'2555960713' },
  { slug:'sky-sport-basket', name:'Sky Sport Basket', prov:'daddy', scz:'', sczb:'', s4u:'SkySportBasket.it', ntv:'875', vavoo:'sky sport nba', vv:'3268253262aec282eb346', daddy:'875', dl:'', tvnow:'', vid6:'2711959620', vid7:'326825326' },
  // v13.4: prov era 'vavoo' (KO nel player); il repo usa ScoreZone FHD
  // v14.8: prov scz -> s4u (passa dal ponte a IP fisso, come Tennis e Basket).
  // L'ID ScoreZone 1a658b... resta mappato ma non si usa piu' (nessun fallback).
  { slug:'sky-sport-max', name:'Sky Sport Max', prov:'daddy', scz:'1a658b391e310ae94b33658c', sczb:'', s4u:'SkySportMax.it', ntv:'460', vavoo:'sky sport max', vv:'206632691678b853b73adb', daddy:'460', dl:'', tvnow:'', vid6:'2066326916', vid7:'' },
  // v14.1: prov scz come da lista canali (ScoreZone FHD/HD)
  { slug:'sky-sport-f1', name:'Sky Sport F1', prov:'daddy', scz:'43ad75f705d5551721a7a403', sczb:'e7108e8ca3f5b88d4d22eec7', s4u:'SkySportF1.it', ntv:'577', vavoo:'sky sport f1', vv:'42467740561588897497f2', daddy:'577', dl:'SkySportF1IT', tvnow:'', vid6:'4246774056', vid7:'2289038972' },
  { slug:'sky-sport-motogp', name:'Sky Sport MotoGP', prov:'vavoo', scz:'e38f414d9a46b6fce2848106', sczb:'26edd30f6c5f72059401d5ba', s4u:'SkySportMotoGP.it', ntv:'575', vavoo:'sky sport motogp', vv:'2090703806f47d7eb551ce', daddy:'575', dl:'SkySportMotoGPIT', tvnow:'', vid6:'3036316886', vid7:'2090703806' },
  // v15.0: golf vid7 = generazione attuale del catalogo (SKY SPORTS GOLF (7) 2717740015; il vecchio 3897711086 e' morto, vid6 729945219 resta riserva)
  { slug:'sky-sport-golf', name:'Sky Sport Golf', prov:'daddy', scz:'7ebc7fa415844deff8bfd073', sczb:'5bd79c8588df14e84cb60f8f', s4u:'SkySportGolf.it', ntv:'574', vavoo:'sky sport golf', vv:'729945219d6146597896a', daddy:'574', dl:'SkySportGolfIT', tvnow:'', vid6:'729945219', vid7:'2717740015' },
  { slug:'sky-sport-football', name:'Sky Sport Football', prov:'scz', scz:'d750104f30f99d092a2b1e72', sczb:'0c3d511ad365874625b698d9', s4u:'', ntv:'', vavoo:'', vv:'', daddy:'', dl:'', tvnow:'', vid6:'', vid7:'' },
  // v13.5: s4u era 'SkySportMix.it' (inesistente) -> nessun feed. ID vero dalla guida.
  // v13.7: SKY SPORT MIX e SKY SPORT LEGEND TOLTI (sports4u a intermittenza).
  { slug:'dazn-1', name:'DAZN 1', prov:'daddy', scz:'9ac57fc51b661ed26bd33a88', sczb:'', s4u:'dazn.dazn.it', ntv:'877', vavoo:'dazn 1', vv:'1376440573d46b3d689e20', daddy:'877', dl:'', tvnow:'', vid6:'1376440573', vid7:'' },  // v16: vid7 era l'id TEDESCO 2745635299 (audio eng): rimosso, resta l'italiano (6)
  { slug:'dazn-2', name:'DAZN 2', prov:'scz', scz:'7df2c98d1ad804c50377c306', sczb:'', s4u:'', ntv:'', vavoo:'', vv:'', daddy:'', dl:'', tvnow:'', vid6:'', vid7:'' },
  { slug:'dazn-3', name:'DAZN 3', prov:'scz', scz:'4691b5819dce0b2c92fd53ee', sczb:'', s4u:'', ntv:'', vavoo:'', vv:'', daddy:'', dl:'', tvnow:'', vid6:'', vid7:'' },
  { slug:'dazn-4', name:'DAZN 4', prov:'scz', scz:'a4068c9c5d7eaaa383b48605', sczb:'', s4u:'', ntv:'', vavoo:'', vv:'', daddy:'', dl:'', tvnow:'', vid6:'', vid7:'' },
  { slug:'dazn-10', name:'DAZN 10', prov:'scz', scz:'35b17b07fe8ffc17d0af9c1d', sczb:'', s4u:'', ntv:'', vavoo:'', vv:'', daddy:'', dl:'', tvnow:'', vid6:'', vid7:'' },
  { slug:'dazn-11', name:'DAZN 11', prov:'scz', scz:'dca410120232e8fb52f454f9', sczb:'', s4u:'', ntv:'', vavoo:'', vv:'', daddy:'', dl:'', tvnow:'', vid6:'', vid7:'' },
  { slug:'dazn-zona', name:'DAZN Zona', prov:'scz', scz:'5db98a4c068a2cc60223cc9b', sczb:'', s4u:'', ntv:'', vavoo:'', vv:'', daddy:'', dl:'', tvnow:'', vid6:'', vid7:'' },
  { slug:'dazn-zona-serie-a', name:'Zona DAZN Serie A', prov:'scz', scz:'dfc66efa384282b363233bff', sczb:'', s4u:'', ntv:'', vavoo:'', vv:'', daddy:'', dl:'', tvnow:'', vid6:'', vid7:'' },
  // v18.0: prov vavoo->daddy (eurosport 1/2: i backend vavoo sono in morte
  // linguistica o flapping; daddy 878/879 vivi. vavoo resta mappato come riserva).
  { slug:'eurosport-1', name:'Eurosport 1', prov:'daddy', scz:'acb5ccd5e0748d8302502d1c', sczb:'76308f4f5d7837a887b7c48c', s4u:'', ntv:'878', vavoo:'eurosport 1', vv:'34480753177564a146da63', daddy:'878', dl:'euro1it', tvnow:'', vid6:'3481346857', vid7:'3448075317' },
  // v14.2: prov scz come richiesto (prima ntv). ID dal catalogo ScoreZone 16/12/2026.
  { slug:'eurosport-2', name:'Eurosport 2', prov:'daddy', scz:'e22aa453a72488fe88052ee4', sczb:'b7b60feb24f24f0c2a47dcdb', s4u:'', ntv:'879', vavoo:'eurosport 2', vv:'23176844530f9ee58ada3e', daddy:'879', dl:'euro2it', tvnow:'', vid6:'', vid7:'2317684453' },  // v16: vid6 2287388097 era la generazione (6) TEDESCA: rimossa, resta l'italiana (7)
  { slug:'sky-sport-serie-a', name:'Sky Sport Serie A', prov:'daddy', scz:'', sczb:'', s4u:'', ntv:'', vavoo:'sky sport serie a', vv:'2077387085cfe0f64122dc', daddy:'880', dl:'', tvnow:'', vid6:'2077387085', vid7:'' },
  // v18.0: prov ntv->daddy (la fonte NTV dichiara 'channel temporarily unavailable'
  // su questi id; gli ID daddy sono vivi 26/26. ntv resta mappato: se la fonte
  // torna, ?p=ntv e il fallback inverso continuano a funzionare).
  { slug:'sky-calcio-251', name:'Sky Calcio 251', prov:'daddy', scz:'', sczb:'', s4u:'', ntv:'871', vavoo:'', vv:'', daddy:'871', dl:'', tvnow:'', vid6:'', vid7:'' },
  { slug:'sky-calcio-252', name:'Sky Calcio 252', prov:'daddy', scz:'', sczb:'', s4u:'', ntv:'872', vavoo:'', vv:'', daddy:'872', dl:'', tvnow:'', vid6:'', vid7:'' },
  { slug:'sky-calcio-253', name:'Sky Calcio 253', prov:'daddy', scz:'', sczb:'', s4u:'', ntv:'873', vavoo:'', vv:'', daddy:'873', dl:'', tvnow:'', vid6:'', vid7:'' },
  // v14.23: sky-calcio-254 RIMOSSO (prov ntv fisso ma ntv non mappato dal repo
  // d'origine: canale irraggiungibile su qualunque provider, 503 'non mappato').
  { slug:'sky-cinema-uno', name:'Sky Cinema Uno', prov:'vavoo', scz:'', sczb:'', s4u:'', ntv:'860', vavoo:'', vv:'17596257388e83c18bb676', daddy:'860', dl:'', tvnow:'', vid6:'2872151911', vid7:'1759625738' },
  { slug:'sky-cinema-action', name:'Sky Cinema Action', prov:'vavoo', scz:'', sczb:'', s4u:'', ntv:'861', vavoo:'', vv:'2242741766a460e21385e6', daddy:'861', dl:'', tvnow:'', vid6:'3812796171', vid7:'1144128726' },
  { slug:'sky-cinema-comedy', name:'Sky Cinema Comedy', prov:'vavoo', scz:'', sczb:'', s4u:'', ntv:'862', vavoo:'', vv:'3131104474771735b548ce', daddy:'862', dl:'', tvnow:'', vid6:'500203271', vid7:'3131104474' },
  { slug:'sky-cinema-collection', name:'Sky Cinema Collection', prov:'vavoo', scz:'', sczb:'', s4u:'', ntv:'859', vavoo:'', vv:'352583705711c4cbe44bbb', daddy:'859', dl:'', tvnow:'', vid6:'', vid7:'3525837057' },
  { slug:'sky-cinema-romance', name:'Sky Cinema Romance', prov:'vavoo', scz:'', sczb:'', s4u:'', ntv:'864', vavoo:'', vv:'128126488561be9a87267f', daddy:'864', dl:'', tvnow:'', vid6:'2890008905', vid7:'1281264885' },
  { slug:'sky-cinema-family', name:'Sky Cinema Family', prov:'daddy', scz:'', sczb:'', s4u:'', ntv:'865', vavoo:'', vv:'32165161175e13c1d3f56a', daddy:'865', dl:'', tvnow:'', vid6:'415795144', vid7:'3216516117' },
  { slug:'sky-cinema-drama', name:'Sky Cinema Drama', prov:'daddy', scz:'', sczb:'', s4u:'', ntv:'867', vavoo:'', vv:'123553017707540030adf9', daddy:'867', dl:'', tvnow:'', vid6:'', vid7:'' },
  { slug:'sky-cinema-suspense', name:'Sky Cinema Suspense', prov:'vavoo', scz:'', sczb:'', s4u:'', ntv:'868', vavoo:'', vv:'3060043751014db62f5b06', daddy:'868', dl:'', tvnow:'', vid6:'1820997555', vid7:'3060043751' },
  { slug:'sky-crime', name:'Sky Crime', prov:'daddy', scz:'', sczb:'', s4u:'', ntv:'863', vavoo:'', vv:'354961873760dbb54cfa7', daddy:'863', dl:'', tvnow:'', vid6:'', vid7:'' },
  { slug:'sky-serie', name:'Sky Serie', prov:'daddy', scz:'', sczb:'', s4u:'', ntv:'880', vavoo:'', vv:'83668011205f936fa3b65', daddy:'880', dl:'', tvnow:'', vid6:'836680112', vid7:'' },
  { slug:'sky-atlantic', name:'Sky Atlantic', prov:'vavoo', scz:'', sczb:'', s4u:'', ntv:'', vavoo:'', vv:'1482866609814ff0b05ac7', daddy:'', dl:'', tvnow:'', vid6:'', vid7:'' },
  { slug:'sky-uno', name:'Sky Uno', prov:'vavoo', scz:'', sczb:'', s4u:'', ntv:'', vavoo:'', vv:'32202484989ac14421915', daddy:'', dl:'', tvnow:'', vid6:'', vid7:'' },
  { slug:'sky-arte', name:'Sky Arte', prov:'vavoo', scz:'', sczb:'', s4u:'', ntv:'', vavoo:'', vv:'1902695925283bcfc576b0', daddy:'', dl:'', tvnow:'', vid6:'', vid7:'' },
  { slug:'rai-1', name:'RAI 1', prov:'vavoo', scz:'864b1c63f30545be5dff7405', sczb:'1fe366e7b89dac481d043a3f', s4u:'', ntv:'', vavoo:'', vv:'122565375973a967da4f03', daddy:'', dl:'', tvnow:'', vid6:'', vid7:'' },
  { slug:'rai-2', name:'RAI 2', prov:'vavoo', q:'&sq=hd', scz:'fd70df49b530433765b5e3b6', sczb:'8be64746b46324e120158568', s4u:'', ntv:'', vavoo:'', vv:'246253359a81d94887441', daddy:'', dl:'', tvnow:'', vid6:'', vid7:'' },
  { slug:'rai-3', name:'RAI 3', prov:'vavoo', scz:'9539227a02933dde6778d1c9', sczb:'d58c3c5627177f83d752a93a', s4u:'', ntv:'', vavoo:'', vv:'869117599e36bb7de752c', daddy:'', dl:'', tvnow:'', vid6:'', vid7:'' },
  { slug:'rai-4', name:'RAI 4', prov:'vavoo', scz:'46f5932eb02426e855af12e7', sczb:'ba162e85af067d841b8fa450', s4u:'', ntv:'', vavoo:'rai 4', vv:'', daddy:'', dl:'', tvnow:'', vid6:'', vid7:'2179822223' },
  { slug:'rai-5', name:'RAI 5', prov:'vavoo', scz:'dd8cbc709f844b712e8abe5', sczb:'f863250daa9cd80164aa8ded', s4u:'', ntv:'', vavoo:'rai 5', vv:'', daddy:'', dl:'', tvnow:'', vid6:'', vid7:'3163380543' },
  { slug:'rai-4k', name:'RAI 4K', prov:'vavoo', scz:'6999867a861a43492f72b71a', sczb:'', s4u:'', ntv:'', vavoo:'rai 4k', vv:'2049087681c31592c6b362', daddy:'', dl:'', tvnow:'', vid6:'2049087681', vid7:'' },
  { slug:'rai-sport', name:'RAI Sport', prov:'vavoo', scz:'', sczb:'', s4u:'', ntv:'', vavoo:'', vv:'843891896d79f7a764c19', daddy:'882', dl:'RAISportIT', tvnow:'', vid6:'', vid7:'' },
  { slug:'rai-news-24', name:'RAI News 24', prov:'vavoo', scz:'466333ca458b1ec479ac5583', sczb:'6eb3a4a8a7a94336c4f4328b', s4u:'', ntv:'', vavoo:'rai news 24', vv:'', daddy:'', dl:'', tvnow:'', vid6:'', vid7:'2239645272' },
  { slug:'la7', name:'LA7', prov:'vavoo', scz:'e020e2f08cf3a34a37901816', sczb:'', s4u:'', ntv:'', vavoo:'', vv:'7755300630832713e7adb', daddy:'855', dl:'LA7', tvnow:'', vid6:'', vid7:'' },
  { slug:'la7d', name:'LA7d', prov:'scz', scz:'0410a4404c91077ee4d1b7cb', sczb:'', s4u:'', ntv:'', vavoo:'', vv:'881846038948178d71a68', daddy:'', dl:'', tvnow:'', vid6:'', vid7:'' },
  { slug:'italia-1', name:'Italia 1', prov:'vavoo', scz:'c58b846332de1c06a1b73659', sczb:'fca0fae117ad7103e450dc23', s4u:'', ntv:'', vavoo:'italia 1', vv:'663536394520458805ef6', daddy:'', dl:'', tvnow:'', vid6:'663536394', vid7:'' },
  { slug:'canale-5', name:'Canale 5', prov:'vavoo', scz:'a0c6e4c02d1326739d2e64a6', sczb:'29f4369bcd3c73088b9b38b8', s4u:'', ntv:'', vavoo:'', vv:'110155966670807e698f7d', daddy:'', dl:'', tvnow:'', vid6:'', vid7:'' },
  { slug:'20-mediaset', name:'20 Mediaset', prov:'vavoo', scz:'6909bf205cbb41e6cb89b287', sczb:'', s4u:'', ntv:'', vavoo:'', vv:'313448120145a6443975e1', daddy:'', dl:'', tvnow:'', vid6:'', vid7:'' },
  { slug:'rete-4', name:'Rete 4', prov:'vavoo', scz:'c8488a21837685c5e150e411', sczb:'f8deed36b03d19f4e5bbd43f', s4u:'', ntv:'', vavoo:'rete 4', vv:'', daddy:'', dl:'', tvnow:'', vid6:'', vid7:'2235732004' },
  { slug:'mediaset-extra', name:'Mediaset Extra', prov:'vavoo', scz:'654b8608aa04191857e1761b', sczb:'', s4u:'', ntv:'', vavoo:'mediaset extra', vv:'', daddy:'', dl:'', tvnow:'', vid6:'', vid7:'3752182478' },
  { slug:'tv8', name:'TV8', prov:'vavoo', scz:'dabf7787f2b05496c19ae7b9', sczb:'', s4u:'', ntv:'', vavoo:'tv 8', vv:'', daddy:'', dl:'', tvnow:'', vid6:'', vid7:'2706291008' },
  { slug:'nove', name:'NOVE', prov:'vavoo', scz:'dd607911cfb6509c7810deb4', sczb:'50e89c4a53eec19e80855896', s4u:'', ntv:'', vavoo:'nove', vv:'', daddy:'', dl:'', tvnow:'', vid6:'867216452', vid7:'' },
  { slug:'rsi-la-1', name:'RSI La 1', prov:'vavoo', scz:'6f0ed3328dc4b46cbee80551', sczb:'', s4u:'', ntv:'', vavoo:'rsi la 1', vv:'22903950460d6b257bf610', daddy:'', dl:'', tvnow:'', vid6:'2455610203', vid7:'2290395046' },
  { slug:'rsi-la-2', name:'RSI La 2', prov:'vavoo', scz:'10335f4c78cbddf6524a9970', sczb:'', s4u:'', ntv:'', vavoo:'rsi la 2', vv:'3475299702c52e31a7073f', daddy:'', dl:'', tvnow:'', vid6:'3590183307', vid7:'3475299702' },
  { slug:'sportitalia', name:'Sportitalia', prov:'vavoo', scz:'', sczb:'', s4u:'', ntv:'', vavoo:'sport italia', vv:'33428493134b007f2ed197', daddy:'', dl:'', tvnow:'', vid6:'', vid7:'2881739927' },
  { slug:'super-tennis', name:'Super Tennis', prov:'vavoo', scz:'', sczb:'', s4u:'', ntv:'', vavoo:'super tennis', vv:'300937751365646200d097', daddy:'', dl:'', tvnow:'', vid6:'3009377513', vid7:'558282118' },
  { slug:'caccia-e-pesca', name:'Caccia e Pesca', prov:'vavoo', scz:'d4332ae9040e7ffff36ce364', sczb:'', s4u:'', ntv:'', vavoo:'pesca e caccia', vv:'', daddy:'', dl:'', tvnow:'', vid6:'', vid7:'3124512993' }
];
const ALIASES = {
  'dazn':'dazn-1','dazn-zona-mia':'dazn-zona','dazn-tre':'dazn-3','dazn-due':'dazn-2','zona-dazn':'dazn-zona','serie-a':'sky-sport-serie-a',
  'sky-calcio-1':'sky-calcio-251','sky-calcio-2':'sky-calcio-252','sky-calcio-3':'sky-calcio-253',  // v14.23: alias sky-calcio-4 rimosso con il canale
  'sky-sport-24-ntv':'sky-sport-24','sky-sport-uno-italy':'sky-sport-uno',
  // v13: rimosso alias 'rai-4'->'rai-3': oscurava il canale rai-4 REALE
  // (slug esistente con proprio ID scz 46f5932e...): /live?ch=rai-4 apriva RAI 3.
  'italia1':'italia-1','canale5':'canale-5','la-7':'la7','rai4k':'rai-4k',
  'sky-atlantic-italy':'sky-atlantic','sky-arte-italy':'sky-arte','sportitalia-plus':'sportitalia',
  'sky-sport-nba':'sky-sport-basket', 'zona-dazn-serie-a':'dazn-zona-serie-a',
  'dazn-zona-dazn-serie-a':'dazn-zona-serie-a', 'sky-caccia':'caccia-e-pesca'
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
  const L = ['CANALI ('+CHANNELS.length+') - /live?ch=<slug>   [s]=scz [4]=s4u [n]=ntv [v]=vavoo [d]=daddy',
    '  scz: ?sq=fhd|hd forza variante    s4u: ?sf=N feed specifico'];
  for (const c of CHANNELS) {
    const flags=(c.scz||c.sczb?'s':'-')+(c.s4u?'4':'-')+(c.ntv?'n':'-')+((c.vv||c.vavoo||c.vid6||c.vid7)?'v':'-')+(c.daddy?'d':'-');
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
    'segsMin 6 | freeze time-based '+STALE_FACTOR+'x target | CB '+CB_FAIL_TH+'/'+(CB_FAIL_WIN/1000)+'s cool '+(CB_COOLDOWN/1000)+'s',''];
  if (reset && q) {
    const c=findCh(q); const slug=c?c.slug:q;
    const pv=u.searchParams.get('p');
    const keys = pv?[adaptKey(slug,pv)]:['scz','s4u','ntv','vavoo','daddy'].map(p=>adaptKey(slug,p));
    for (const k of keys) { const a=chAdapt.get(k); if (a) { a.extraSegs=0; a.lastBad=0; a.retries=0; a.fails=0; a.segLat=0; a.latN=0; } }
    L.push('reset: '+keys.join(', '));
    return L.join('\n');
  }
  const keys = q ? ['scz','s4u','ntv','vavoo','daddy'].map(p=>adaptKey(findCh(q)?findCh(q).slug:q,p))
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
  gracefulReset:0, buffered:0, bigStream:0, discont:0, clamped:0, freshServe:0, langFlip:0, srcFallback:0 };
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

// v13.4: giudica il CONTENUTO, non solo il numero di sequenza.
// fingerprint = seq + URL dell'ultimo segmento. Se la fonte ruota i segmenti
// senza cambiare MEDIA-SEQUENCE (visto su scz) NON e' un freeze.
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
  const maxAge = Math.max(60,(upTarget||4)*STALE_FACTOR)*1000;  // v13.4: era 20s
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
// v16.0: lingue audio dal PMT (descriptor ISO 639, tag 0x0A). Ritorna []
// quando il PMT non dichiara lingue (caso comune sui ripetitori DVB italiani:
// per il player e' 'und' e la guardia lo ACCETTA).
function tsParseAudioLangs(b) {
  const out=new Set();
  try {
    const nPkts=Math.min(Math.floor(b.length/188),400);
    const pmtPids=new Set();
    const sections=[];
    for (let i=0;i<nPkts;i++) {
      const o=i*188;
      if (b[o]!==0x47) continue;
      if ((b[o+1]&0x40)!==0x40) continue;   // serve il PUSI (inizio sezione)
      const afc=(b[o+3]>>4)&0x3;
      if (afc===0||afc===2) continue;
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
        const esLen=((b[c+3]&0x0f)<<8)|b[c+4];
        let d=c+5, dEnd=Math.min(c+5+esLen,sec.end);
        while (d+2<=dEnd) {
          const tag=b[d], dl=b[d+1];
          if (tag===0x0A) {   // ISO_639_language_descriptor
            for (let q=d+2;q+3<=Math.min(d+2+dl,dEnd);q+=4) {
              const code=String.fromCharCode(b[q],b[q+1],b[q+2]).toLowerCase();
              if (/^[a-z]{3}$/.test(code)) out.add(code);
            }
          }
          d+=2+dl;
        }
        c+=5+esLen;
      }
    }
  } catch (e) {}
  return [...out];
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
  // v18.0: finestra fresca per chiave: vavoo 4.5s (CDN lento + refresh bg),
  // gli altri 1.2s (freschezza assoluta v17).
  const FRESHWIN=/^vavoo/.test(key)?VAVOO_PL_FRESH_MS:PLAYLIST_FRESH_MS;
  const e=plFetchCache.get(key);
  if (e&&e.txt&&now-e.t<FRESHWIN) return Promise.resolve(e.txt);
  // v13.3: una fetch lasciata a meta' (il player chiude la playlist, il browser
  // abortisce) NON deve bloccare le richieste dopo: l'inflight vale solo per il
  // tempo del suo timeout, poi si riparte con una fetch nuova.
  const tmo=Math.max(5000,(timeoutMs||8000)+2500);
  if (e&&e.inflight&&now-(e.it||0)<tmo) return e.inflight;
  const prevTxt = e&&e.txt ? e.txt : null;
  const p=withTimeout((async () => {
    const r=await fetchPlaylistSmart(url,headers,timeoutMs);
    const txt=r.ok?await r.text():'';
    if (!txt.includes('#EXTM3U')) throw new Error('upstream '+r.status);
    return txt; })(),tmo,'playlist timeout');
  plFetchCache.set(key,{t:now,inflight:p,it:now});
  return p.then(txt => { plStaleAt.delete(key); plFetchCache.set(key,{t:Date.now(),txt,inflight:null}); return txt; })
    .catch(err => {
      plFetchCache.delete(key);
      // v13.4: questa playlist NON e' fresca. Segnala i 2s dopo il ritorno del
      // fallback, cosi' checkFreshOrThrow non la scambia per un freeze.
      // v13.2: per s4u la vecchia playlist e' VELENO: contiene /p/<ticket>/
      // scaduto (visto 173s) -> player con segmenti 404. Meglio errore pulito.
      // v18.0: la vecchia playlist torna SOLO se giovane: vavoo 12s (i token
      // sunshine muoiono in fretta: oltre, sono segmenti 404 = freeze), gli
      // altri 30s. v17: era 30s per tutti.
      if (prevTxt && Date.now()-e.t<(/^vavoo/.test(key)?12000:30000) && !/^s4u\|/.test(key)) { plStaleAt.set(key,Date.now()); return prevTxt; }
      throw err;
    }); }
function withSegSingleFlight(key,fn) {
  const e=segInflight.get(key);
  if (e&&e.p&&!e.done&&Date.now()-e.t<15000) {  // v17: era 25s: con timeout 7s il join non puo' durare un quarto d'ora
    segStat.joined++;
    // v17.0: JOIN CON CADUTA A 1.2s. Il join serve quando il primo e' un warm
    // che sta riempiendo la cache (val la pena aspettarlo). Ma da v17 i segmenti
    // del player SCORRONO: aspettare un warm da 3-5MB per intero (=vecchio
    // comportamento) ritardava il primo byte al player. Se il volo in corso non
    // finisce entro 1.2s, il joiner parte per conto suo (streaming, primo byte
    // subito). Il warm finisce comunque e lascia la copia in cache.
    return withTimeout(e.p,1200,'join-warm').then(()=>fn(),()=>fn());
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
    // v17.0 STREAMING: il player riceve il PRIMO BYTE appena l'origine lo manda,
    // con il download origine->worker->player in PARALLELO. Prima il worker
    // scaricava TUTTO il pezzo (fino a 24MB) e solo dopo lo serviva: consegna
    // SERIALE = doppio del tempo reale -> underrun sistematico sui segmenti
    // freschi (che per definizione non sono mai in cache). Buffer (con
    // validazione + copia in cache) solo per i pezzi piccoli o per il warm in
    // background; il grosso scorre.
    const wantBuffer = (opts&&opts.mustBuffer) || (clh && clh<=STREAM_SEGS_MIN);
    if (!wantBuffer) {
      segStat.bigStream++;
      return { resp:r, fromCache:'stream' };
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
    // v13.4: la fetch usa chiavi 'prov|slug' (per ntv 'ntv|id'), quindi guarda
    // entrambi gli ordini: una playlist dal fallback non fa scattare il freeze.
    const staleNow=[prov+'|'+slug,slug+'|'+prov].some(k=>{const t=plStaleAt.get(k); return !!t&&Date.now()-t<2000;});
    checkFreshOrThrow(slug+'|'+prov,p.upSeq,p.upTarget,prov,slug,(p.segs[p.segs.length-1]||{}).url,staleNow);
    const durs=p.segs.map(s=>s.dur||p.upTarget);
    noteSegDur(slug,prov,durs);
    const plan=pickWindow(durs,prov,slug,ctx&&ctx.forceSegs,ctx&&ctx.wide);
    published = p.segs.slice(-plan.count);
  }
  if (!p.isMaster) noteSrcLag(slug+'|'+prov,srcLagOf(p));
  const out=rewriteAny(txt,baseUrl,Object.assign({},ctx,{stateKey:slug+'|'+prov}));
  // v12.3: niente warm/prefetch/probe bg per s4u: ogni playlist generava 3-4
  // richieste segmento verso sports4u che alimentavano il blocco anti-burst.
  // Il player passa da /seg (cache 120s + single-flight), il warm e' spreco.
  if (published.length && prov!=='s4u') {
    // v14.1: per scz si preparano SOLO gli ultimi 2 pezzi pubblicati (quelli che
    // il player chiede per partire: sta 2 pezzi dietro il live). Prima si
    // scaricavano in parallelo anche i 2 pezzi vecchi da 4-13 MB: il primo
    // pezzo utile arrivava piu' tardi.
    const toWarm = (prov==='scz' && published.length>2) ? published.slice(-2) : published;
    const first=toWarm[0];
    const rest=toWarm.slice(1);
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
      // v13.7: il worker PREVEDE i segmenti successivi e li mette in cache
      // prima che il player li chieda (scz: +1, +2, +3 = ~30s di vantaggio).
      const chainN = prov==='scz' ? 0 : 1;   // v14.1: URL scz a token casuale, la previsione non puo' funzionare
      let cur = published[published.length-1].url;
      for (let k=0;k<chainN;k++) {
        const nx=predictNextSeg(cur,baseUrl);
        if (!nx) break;
        bg(() => warmSeg(nx,ctx));
        cur=nx;
      }
    } catch (e) {}
    try { bg(() => probeH265(slug,prov,absSegUrl(published[published.length-1].url,baseUrl),ctx)); } catch (e) {}
  }
  // v13.5: SPORTS4U - il biglietto e' legato a chi lo chiede. Se il segmento
  // lo chiede un'altra richiesta (altro IP in uscita) l'edge risponde
  // 'fuck off dont scrape me'. Qui scarico l'ULTIMO segmento dentro la STESSA
  // richiesta della playlist (stesso IP) e lo lascio in cache 120s: il player
  // lo trova in cache. Attesa massima 3.5s, poi la playlist parte lo stesso.
  // v13.7: per s4u il primo segmento si prepara in BACKGROUND, non in linea:
  // attendere qui rallentava ogni aggiornamento della playlist (scatti).
  if (published.length && prov==='s4u') {
    try {
      const wctx=Object.assign({},ctx,{ch:slug,prov:'s4u'});
      const last=published[published.length-1];
      bg(() => warmSeg(absSegUrl(last.url,baseUrl),wctx,true));
    } catch (e) {}
  }
  // v13.2: la playlist s4u contiene /p/<ticket>/... (ttl 150s). In plCache
  // restava buona 500s -> il player riceveva segmenti 404. Non la cache-iamo.
  if (prov!=='s4u') plCacheSet(ck,out);
  if (ctx&&ctx.winKey) lastWin.set(ctx.winKey,{prov,t:Date.now()});
  return R(out,200,HLS_NO_CACHE());
}
function predictNextSeg(lastUrl,baseUrl) {
  const abs = absSegUrl(lastUrl,baseUrl);
  // v13.7: \d{1,9} non prendeva i timestamp a 13 cifre (sports4u
  // seg/1797269105079.ts): la previsione del segmento successivo falliva sempre.
  const m = abs.match(/^(.*[\/\-_.])(\d{1,16})(\.[a-zA-Z][a-zA-Z0-9]*)(\?.*)?$/);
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
  try {
    // v17: il warm e' l'unico posto dove conviene BUFFERARE (riempie la Cache
    // API): i pezzi serviti al player invece scorrono in streaming.
    const opt={ch,prov,timeoutMs:segTimeoutFor(prov),mustBuffer:true};
    if (prov==='s4u') opt.skipCfCache=true;  // v13.6: stessa strada della playlist
    await withSegSingleFlight(segCacheKey(abs)+'|r1',
      () => fetchSegmentWithCache(abs,h,null,opt));
  } catch (e) {}
}

// --- HEARTBEAT / WARM ------------------------------------------------------
const HEARTBEAT_MS=5*60*1000;
let lastHeartbeat=0;
function heartbeat() {
  const now = Date.now();
  if (now-lastHeartbeat<HEARTBEAT_MS) return;
  lastHeartbeat=now;
  // v14.1: niente warmNext qui: la raffica ntv/daddy/vavoo in background
  // rallentava l'avvio dei canali scz nella stessa invocazione.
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
      try { if (c.vv||c.vavoo||c.vid6||c.vid7) await vavooResolveDual(c.slug,c.vavoo,c.vid6,c.vid7,c.vv); } catch (e) {}
    })()); }
  warmCursor=(warmCursor+n2)%CHANNELS.length;
  const p=Promise.all(jobs).catch(() => {});
  if (MODULE_CTX) { try { MODULE_CTX.waitUntil(p); } catch (e) {} }
  return p; }
async function preWarmProv(p,c) {
  if (!subFree(6)) return;
  subSpend(4); try {
    if (p==='ntv'&&c.ntv) await ntvToken(c.ntv,c.slug);
    else if (p==='vavoo'&&(c.vv||c.vavoo||c.vid6||c.vid7)) await vavooResolveDual(c.slug,c.vavoo,c.vid6,c.vid7,c.vv);
    else if (p==='daddy'&&c.daddy) await daddyResolve(c.daddy,c.slug);
  } catch (e) {}
}

// --- PROVIDER NTV ----------------------------------------------------------
const NTV_API='https://chat.cfbu247.sbs/api/resolve-dlstream/';
const ntvApiFlight = new Map();   // v14.14: id -> promessa in corso (niente doppie chiamate)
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
async function ntvTokenRefresh(id,slug) {
  const now=Date.now()/1000;
  if (tokenCache.size>MAX_TOKEN_CACHE) {
    const ks=Array.from(tokenCache.keys());
    for (let i=0;i<ks.length-MAX_TOKEN_CACHE;i++) tokenCache.delete(ks[i]);
  }
  if (ntvApiFlight.has(id)) { try { return await ntvApiFlight.get(id); } catch (e) {} }
  const p = ntvApiCall(id, slug, now);
  ntvApiFlight.set(id, p);
  try { return await p; } finally { ntvApiFlight.delete(id); }
}
// v14.14: l'API NTV risponde spesso 429/502/503 (rate limit e "stream resolve
// failed"). Prima si arrendeva al primo errore. Ora riprova fino a 3 volte con
// pausa (900ms, 1800ms) e messaggio chiaro nel 503.
async function ntvApiCall(id,slug,now) {
  let lastErr = null;
  for (let a = 0; a < 3; a++) {
    if (a) await new Promise(r => setTimeout(r, a === 1 ? 900 : 1800));
    ntvStats.resolve++;
    let r = null;
    try {
      r = await fetchT(NTV_API+id,{headers:getBrowserHeaders('https://tvnow247.today/',(slug||'')+'|ntv')},10000);  // v10.45: 10s
    } catch (e) { lastErr = e; continue; }
    if (!r.ok) {
      const body = await r.text().catch(() => '');
      let msg = ''; try { msg = (JSON.parse(body)||{}).error || ''; } catch (e) {}
      if (r.status===401 || r.status===403) { ntvStats.err++; throw new Error('ntv transient '+r.status); }
      lastErr = new Error('ntv api '+r.status+(msg?' ('+msg+')':''));
      if (r.status===429 || r.status>=500) { ntvStats.err++; continue; }
      ntvStats.err++; cbRecordFail(slug,'ntv'); throw lastErr;
    }
    const j=await r.json().catch(() => null);
    const m3u8=j&&(j.m3u8||j.proxyPlaylistUrl||j.proxyPlayerUrl);
    if (!m3u8) { lastErr = new Error('ntv senza m3u8'); continue; }
    let exp=+(String(m3u8).match(/[?&]e=(\d+)/)||[])[1]||(now+3600);
    if (exp-now < 120) exp = now + 120;
    const entry={m3u8,exp,ref:(j&&j.referer)||'https://tvnow247.today/'};
    tokenCache.set(id,entry); cbClear(slug,'ntv');
    return entry;
  }
  ntvStats.err++;
  if (lastErr) throw lastErr;
  throw new Error('ntv api errore');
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
// v14.22: budget subrequest esplicito (Cloudflare: max 50 fetch/invocazione).
// La catena storica bruciava il budget con pagine shell e iframe pubblicitari.
function fetchD(url,opt,ms) {
  // v10.54: blocca anche se il budget TOTALE dell'invocazione e' quasi esaurito
  if (DADDY_FETCHES >= DADDY_FETCH_MAX || SUB_BUDGET < 10) throw new Error('daddy: budget subrequest esaurito');
  DADDY_FETCHES++; SUB_BUDGET = Math.max(0, SUB_BUDGET - 1);
  return fetchT(url,opt,ms); }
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
    let bytes=new Uint8Array(bin.length);
    for (let i=0;i<bin.length;i++) bytes[i]=bin.charCodeAt(i)&255;
    let cfg=null;
    try { cfg=JSON.parse(new TextDecoder().decode(bytes)); }
    catch (e1) {
      // v14.16: il player 2 attuale fa un base64 in piu' sul blocco unito.
      const raw2=atob(bin);
      bytes=new Uint8Array(raw2.length);
      for (let i=0;i<raw2.length;i++) bytes[i]=raw2.charCodeAt(i)&255;
      cfg=JSON.parse(new TextDecoder().decode(bytes));
    }
    if (cfg&&(cfg.stream_url||cfg.stream_url_nop2p))
      return (cfg.p2p===false||cfg.url_nop2p)?(cfg.stream_url_nop2p||cfg.stream_url):(cfg.stream_url||cfg.stream_url_nop2p);
    return null;
  } catch (e) { return null; }
}
// v14.22: catene player 1/3 (dembed Turnstile), XOR/ticket, premiumtv
// e flusso JWT newkso RIMOSSE: test 19/12/2026 = edge morto (403) e
// Cloudflare Turnstile non superabile da worker/ponte Node.
function daddyCf() { return { cacheTtl: 0, cacheEverything: false }; }

// v14.16: PLAYER 2 (cast) di Daddy -> _econfig -> HLS diretto su CDN.
// Catena: watch.php -> data-url cast/stream-ID.php -> iframe embed
// (reportswop.net) -> window._econfig -> stream_url. I segmenti vogliono il
// Referer dell'embed (es. https://reportswop.net/).
async function daddyCastResolve(id, slug) {
  const sk2 = (slug || id || '') + '|daddy';
  const cf = daddyCf();
  const t0 = Date.now();
  for (const base of DADDY_WATCH_BASES) {
    try {
      if (DADDY_FETCHES >= DADDY_FETCH_MAX - 3) break;
      const wr = await fetchD(base + '/watch.php?id=' + id, { headers: getNavHeaders(base + '/', sk2), cf }, 8000);
      if (!wr.ok) { log('daddy cast watch HTTP ' + wr.status + ' su ' + base); continue; }
      const origin = dlhdOriginOf(wr.url || (base + '/')) || base;
      const wh = dlhdCleanHtml(await wr.text());
      let castUrl = null;
      for (const m of wh.matchAll(/data-url=["']([^"']+)["']/gi)) {
        if (/\/cast\/stream-\d+\.php/i.test(m[1])) { castUrl = dlhdAbsUrl(m[1], origin + '/'); break; }
      }
      if (!castUrl) castUrl = origin + '/cast/stream-' + id + '.php';
      const cr = await fetchD(castUrl, { headers: getNavHeaders(base + '/', sk2), cf }, 8000);
      if (!cr.ok) { log('daddy cast pagina HTTP ' + cr.status); continue; }
      const ch = await cr.text();
      const frames = dlhdIframes(ch);
      let iu = frames.length ? dlhdAbsUrl(frames[0].src, cr.url || castUrl) : '';
      if (!iu) { const im = ch.match(/<iframe[^>]+src=["']([^"']+)["']/i); if (im) iu = dlhdAbsUrl(im[1], cr.url || castUrl); }
      if (!/^https?:/i.test(iu)) { log('daddy cast: nessun iframe player 2'); continue; }
      if (DADDY_FETCHES >= DADDY_FETCH_MAX - 1) break;
      const fr = await fetchD(iu, { headers: getNavHeaders(cr.url || castUrl, sk2), cf }, 8000);
      if (!fr.ok) { log('daddy cast embed HTTP ' + fr.status + ' su ' + dlhdOriginOf(iu)); continue; }
      const fh = await fr.text();
      const em = fh.match(/window\._econfig\s*=\s*["']([^"']+)["']/);
      if (!em) { log('daddy cast: _econfig assente su ' + dlhdOriginOf(iu)); continue; }
      const u = econfigDecode(em[1]);
      if (!u || !/^https?:\/\//i.test(u)) { log('daddy cast: stream_url non decodificato'); continue; }
      const refOrigin = dlhdOriginOf(iu);
      const ref = refOrigin + '/';
      daddyNoteCastHost(u);
      const vr = await fetchD(u, { headers: getBrowserHeaders(ref, sk2), cf }, 8000);
      const vt = vr.ok ? await vr.text() : '';
      if (!vt.includes('#EXTM3U')) { log('daddy cast playlist HTTP ' + vr.status + ' su ' + dlhdOriginOf(u)); continue; }
      log('daddy cast ' + id + ' OK (player 2, ' + refOrigin + ')');
      return { url: u, ref, origin: refOrigin, idx: 1, ms: Date.now() - t0 };
    } catch (e) { log('daddy cast err: ' + (e && e.message)); }
  }
  return null;
}

async function daddyProbe(id, slug) {
  // v14.22: solo PLAYER 2 (cast/_econfig). I player 1/3 (dembed) hanno
  // Turnstile e il player 5 (ksohls) e' dominio morto: nessun'altra via.
  const cast = await daddyCastResolve(id, slug);
  return cast ? [cast] : [];
}
function daddyEntry(cands) {
  const now = Date.now();
  const a = cands[0];
  let alt = null;
  for (const c of cands.slice(1)) {
    if (c.url !== a.url) { alt = { idx: c.idx, url: c.url, ref: c.ref, origin: c.origin, ms: c.ms }; break; }
  }
  return { url: a.url, ref: a.ref, origin: a.origin, idx: a.idx, ms: a.ms, alt, exp: now + DADDY_WATCH_TTL, probeAt: now };
}
// v14.22: Daddy = SOLO PLAYER 2 via daddyCastResolve. La cache tiene l'URL
// del cast per DADDY_WATCH_TTL (3': il token ?s= vive ~6h ma ruota l'edge);
// il re-probe in background rinnova embed/token cosi' le richieste restano
// veloci e il token non fa in tempo a sporcarsi.
async function daddyResolve(id,slug,noWatch) {
  if (!id) return null; const now=Date.now();
  const cached=daddyCache.get(id);
  if (cached&&cached.exp>now) {
    // v14.22: re-probe in background = rinnovo embed/token del player 2.
    if (!cached.probing && now-(cached.probeAt||0)>DADDY_PROBE_TTL) {
      cached.probing=true;
      try {
        bg(async()=>{
          const keep=DADDY_FETCHES; DADDY_FETCHES=0;
          try {
            const cands=await daddyProbe(id,slug);
            if (cands&&cands.length) {
              const ent=daddyEntry(cands);
              daddyCache.set(id,ent);
              log('daddy '+id+' rinnovato player 2 ('+ent.ms+'ms, '+dlhdOriginOf(ent.url)+')');
            }
          } catch(e){} finally { DADDY_FETCHES=keep; }
        });
      } catch(e){}
    }
    return cached.url;
  }
  if (DADDY_FETCHES > DADDY_FETCH_MAX - 7) return null;
  const cands=await daddyProbe(id,slug);
  if (!cands||!cands.length) return null;
  const ent=daddyEntry(cands);
  if (daddyCache.size>MAX_DADDY_CACHE) {
    const ks=Array.from(daddyCache.keys());
    for (let i=0;i<ks.length-MAX_DADDY_CACHE;i++) daddyCache.delete(ks[i]);
  }
  daddyCache.set(id,ent);
  log('daddy '+id+' risolto player 2 ('+ent.ms+'ms, '+dlhdOriginOf(ent.url)+')');
  return ent.url;
}
// referer/origin dell'embed player 2 dalla cache (default dembed)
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

// --- PROVIDER SCOREZONE "scz" (v12.0) --------------------------------------
// ScoreZone TV (scorezonetv.cv) - feed CNCverse via https://testscore.pxxl.pro.
// Verificato in diretta il 13/12/2026:
//   1. POST /api/tv/channels/<id>/playback (Origin/Referer scorezonetv.cv)
//      -> {"url":"https://testscore.pxxl.pro/hls/<token>/index.m3u8","expiresAt":ms}
//      Token ~7-10 minuti. Cache fino a expiresAt-60s.
//   2. La playlist HLS ha segmenti con path assoluti /hls/<tok>/media.ts:
//      RICHIEDONO Origin: https://scorezonetv.cv + Referer https://scorezonetv.cv/
//      (senza header -> 403). Il proxy /seg li aggiunge via ?ref= + ?o=.
//   3. Ogni canale IT: ha varianti FHD e HD come ID separati (campi scz/sczb).
//      Selezione ?sq=fhd|hd, rotazione automatica scz->sczb su errore.
//   4. Rate limit upstream transitorio (burst di POST playback -> 403):
//      retry interno 2 volte con pausa 800ms, poi rotazione variante.
const SCZ_API = 'https://testscore.pxxl.pro';
const SCZ_REF = 'https://scorezonetv.cv/';
const SCZ_ORIGIN = 'https://scorezonetv.cv';
const SCZ_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const SCZ_NO_CF = { cacheTtl: 0, cacheEverything: false };
const SCZ_MAX_RETRY = 2;               // v13.3: era 3. Il player aspetta: max ~2 tentativi
const sczPlCache = new Map();            // channelId -> {url, exp}
const sczRefreshBusy = new Set();        // v13.2: rinnovo token in corso
const sczStat = { playback: 0, ok: 0, fail: 0, rotate: 0, retry: 0 };
// v18.0: ScoreZone ha chiuso l'API dei canali (403 'Site access required' da
// ogni IP, test 20/12/2026: il servizio ora e' livescore su un altro worker).
// Finche' l'API risponde cosi': niente retry inutili, fail immediato e onesto.
let sczDeadUntil = 0;
const SCZ_DEAD_TTL = 10 * 60 * 1000;
// v14.1: cache del token playback CONDIVISA tra isolate (Cache API, stesso
// datacenter). Il cron keepalive e le altre richieste la riempiono: un isolate
// nuovo trova il token pronto e non rifa' il POST playback.
const SCZ_TOK_KEY = 'https://scz-token.internal/tok/';
async function sczTokRead(id) {
  try {
    if (typeof caches === 'undefined' || !caches.default) return null;
    const r = await caches.default.match(new Request(SCZ_TOK_KEY + id));
    if (!r) return null;
    const j = await r.json().catch(() => null);
    return (j && j.url && j.exp - 60000 > Date.now()) ? { url: j.url, exp: j.exp } : null;
  } catch (e) { return null; }
}
async function sczTokWrite(id, ent) {
  try {
    if (typeof caches === 'undefined' || !caches.default) return;
    const ttl = Math.max(60, Math.floor((ent.exp - Date.now() - 60000) / 1000));
    await caches.default.put(new Request(SCZ_TOK_KEY + id), new Response(JSON.stringify(ent), {
      headers: { 'content-type': 'application/json', 'cache-control': 'max-age=' + ttl } }));
  } catch (e) {}
}
function sczHeaders(extra) { return Object.assign({
  'User-Agent': SCZ_UA, 'Accept': 'application/json',
  'Referer': SCZ_REF, 'Origin': SCZ_ORIGIN }, extra || {}); }
function sczInvalidate(id) {
  sczPlCache.delete(id);
  try { if (typeof caches !== 'undefined' && caches.default) caches.default.delete(new Request(SCZ_TOK_KEY + id)); } catch (e) {}
}
// POST playback con cache + retry sui 403/429 (rate limit transitorio)
// v13.2: RINNOVO IN ANTICIPO del token playback (nessuna attesa del player).
// Quando al token restano meno di 2 minuti, si chiede quello nuovo in
// background e si sostituisce in cache: il player non vede mai la scadenza.
async function sczRefreshBg(id) {
  if (sczRefreshBusy.has(id)) return;
  sczRefreshBusy.add(id);
  try {
    bg(async () => {
      try {
        const r = await fetchT(SCZ_API + '/api/tv/channels/' + encodeURIComponent(id) + '/playback',
          { method: 'POST', headers: sczHeaders(), cf: SCZ_NO_CF }, 9000);
        if (!r.ok) return;
        const j = await r.json().catch(() => null);
        if (!j || !j.url) return;
        const exp = (j.expiresAt && j.expiresAt > Date.now() + 60000) ? j.expiresAt : Date.now() + 5 * 60 * 1000;
        const ent = { url: j.url, exp };
        sczPlCache.set(id, ent);
        sczTokWrite(id, ent);
        log('scz ' + id.slice(0, 8) + ' token rinnovato in anticipo');
      } catch (e) {} finally { sczRefreshBusy.delete(id); }
    });
  } catch (e) { sczRefreshBusy.delete(id); }
}
async function sczPlayback(id) {
  const now = Date.now();
  const e = sczPlCache.get(id);
  if (e && e.exp - 60000 > now) {
    if (e.exp - now < 120000) sczRefreshBg(id);   // v13.2: scade tra poco
    return e;
  }
  // v14.1: token condiviso tra isolate (lasciato dal cron o da un'altra richiesta)
  const ce = await sczTokRead(id);
  if (ce) {
    sczPlCache.set(id, ce);
    if (ce.exp - Date.now() < 120000) sczRefreshBg(id);
    return ce;
  }
  for (let i = 0; i < SCZ_MAX_RETRY; i++) {
    if (i) { sczStat.retry++; await new Promise(r => setTimeout(r, 700 + 400 * i)); }  // v12.2: backoff 700/1100/1500
    let r;
    try {
      r = await fetchT(SCZ_API + '/api/tv/channels/' + encodeURIComponent(id) + '/playback',
        { method: 'POST', headers: sczHeaders(), cf: SCZ_NO_CF }, 9000);
    } catch (err) { sczStat.fail++; throw new Error('scz playback fetch: ' + (err && err.message)); }
    if (r.ok) {
      const j = await r.json().catch(() => null);
      const url = j && j.url;
      if (!url) { sczStat.fail++; throw new Error('scz playback senza url'); }
      const exp = (j.expiresAt && j.expiresAt > now + 60000) ? j.expiresAt : now + 5 * 60 * 1000;
      const ent = { url, exp };
      sczPlCache.set(id, ent);
      await sczTokWrite(id, ent);   // v14.1: condiviso con gli altri isolate
      sczStat.playback++;
      return ent;
    }
    if (r.status === 403) {
      // v18.0: 'Site access required' = l'API dei canali non esiste piu'
      // (provider chiuso). Non e' un rate limit: NON si riprova, si memoizza
      // la morte per 10 minuti e si fallisce subito.
      const tb = await r.text().catch(() => '');
      if (/site access required/i.test(tb)) {
        sczDeadUntil = Date.now() + SCZ_DEAD_TTL;
        sczStat.fail++;
        throw new Error('scz Site access required (fonte morta)');
      }
    }
    if (r.status === 403 || r.status === 429 || r.status === 502 || r.status === 503) {
      sczStat.retry++;
      continue;  // rate limit transitorio: riprova
    }
    sczStat.fail++;
    throw new Error('scz playback HTTP ' + r.status);
  }
  sczStat.fail++;
  throw new Error('scz playback rate-limitato');
}
function sczSelFrom(u) {
  const sp = (u && u.searchParams) || new URLSearchParams();
  return { q: (sp.get('sq') || '').toLowerCase() };  // fhd (default) | hd
}
// /sczfeeds?ch=<slug> : report diagnostico varianti ScoreZone del canale
async function sczFeedsReport(u) {
  const q = u.searchParams.get('ch') || u.searchParams.get('c') || '';
  const c = findCh(q);
  if (!c) return 'canale non mappato\n\n' + elencoCanali();
  if (!c.scz && !c.sczb) return 'canale senza mappatura scorezone: ' + c.name;
  const L = ['VARIANTI SCOREZONE ' + c.name,
    '  primario (FHD): ' + (c.scz || '-'), '  secondario (HD) : ' + (c.sczb || '-'), '',
    'manifest: /scz?ch=' + c.slug + '   (?sq=fhd|hd per forzare la variante)',
    'stat: playback=' + sczStat.playback + ' ok=' + sczStat.ok + ' fail=' + sczStat.fail +
      ' retry=' + sczStat.retry + ' rotate=' + sczStat.rotate];
  for (const id of [c.scz, c.sczb]) {
    if (!id) continue;
    const e = sczPlCache.get(id);
    L.push('  cache ' + id.slice(0, 12) + '..: ' + (e ? 'url fino a ' + Math.max(0, Math.round((e.exp - Date.now()) / 1000)) + 's' : 'nessuna (prossima richiesta: POST playback)'));
  }
  return L.join('\n');
}

// --- PROVIDER SPORTS4U "s4u" (v12.0, BASKET) -------------------------------
// sports4u.st: guida verificata (https://sports4u.st/guide) + streaming con
// gate proof-of-work. Verificato END-TO-END il 13/12/2026 con HTTP 200 su
// playlist e segmenti (Sky Sport Basket: NBA HD 720p, 3.6MB TS validi).
//   1. GET  /api/streams/channels/<channelId>          -> feed {ref,streamId,
//      name,quality,health}. Nessun gate. Cache 120s.
//   2. POST /api/gate/challenge {}  (Referer = pagina play!) -> {salt,cost,
//      max,prefix,probe{lay{w,p,b},sty,calc{seed,ops}},token,ttl}
//   3. PoW: PBKDF2-SHA256(password=base64url(salt), salt=uint32BE(c), iter=
//      cost, 256bit) per c in 0..max; hex(derivati[0:16]) == prefix.
//      probe risposto da "browser pulito": lay = w+2p+2b, sty = probe.sty,
//      calc = ops su seed (x=xor a=add m=mul32 r=rotl32), sig = 0.
//      proof = HMAC-SHA256(key=PoWkey, msg="lay|s0,s1,s2|calc|sig") b64url.
//   4. POST /api/gate/verify {token,c,key,lay,sty,calc,sig,ms,proof}
//      -> {data:{clearance, ttl:1800}}. IL CLEARANCE E' VINCOLATO AL REFERER
//      DELLA PAGINA PLAY: challenge+verify+watch DEVONO portare tutti
//      Referer https://sports4u.st/play/channel/<id>?copy=<streamId>.
//   5. POST /api/watch {"ref":<ref>,"gate":<clearance>} -> {streamUrl
//      https://edge<N>.sports4u.st/p/<ticket>/<ref>/live.m3u8, ticket ttl 150s}.
//   6. GET streamUrl (Referer pagina play, Origin sports4u.st) -> HLS live,
//      segmenti seg/<ms>.ts relativi al path /p/<ticket>/<ref>/.
// Rate limit: il gate rifiuta burst (403 gate_failed dopo ~4-10 solve):
// max 3 tentativi earn con backoff 3s; clearance cachata 25 min (rinnovo a
// 1500s) riduce il costo a 1 PoW ogni ~25 minuti per isolate.
const S4U_BASE = 'https://sports4u.st';
// v14.7: indirizzo del PONTE Sports4U a IP fisso (ponte-s4u.php o ponte-s4u.js).
// Esempio: 'https://tuo-sito.epizy.com/ponte-s4u.php' oppure 'https://tuo-ponte.deno.dev/'.
// Vuoto = nessun ponte (comportamento v14.6).
const S4U_BRIDGE = 'https://channels-bridge.hostless.app/';
// v18.0: sports4u ha bannato l'IP del ponte (feed API 403, 20/12/2026).
// Quando succede il worker salta il ponte per questo intervallo e usa la
// catena DIRETTA (gate+watch+playlist+/seg con biglietti propri per IP).
let s4uBridgeDeadUntil = 0;
const S4U_BRIDGE_DEAD_TTL = 10 * 60 * 1000;
const S4U_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const S4U_NO_CF = { cacheTtl: 0, cacheEverything: false };
// v14.9: il ponte si puo' cambiare da Cloudflare senza toccare il codice.
// env.S4U_BRIDGE assente -> resta S4U_BRIDGE; stringa vuota -> nessun ponte.
// v14.21: S4U_BRIDGE/DADDY_BRIDGE accettano PIU' URL separati da virgola:
// il worker li prova in ordine e passa al successivo quando uno fallisce.
// Con un solo URL il comportamento e' identico a v14.20.
function bridgePool(env,key,def) {
  const v=env&&env[key];
  const s=(typeof v==='string')?v:(def||'');
  return s.split(',').map(x=>x.trim()).filter(Boolean);
}
function s4uBridgePool(env) { return bridgePool(env,'S4U_BRIDGE',S4U_BRIDGE); }
function daddyBridgePool(env) { return bridgePool(env,'DADDY_BRIDGE',''); }
function ntvBridgePool(env) { return bridgePool(env,'NTV_BRIDGE',''); }  // v14.22: NTV via ponte a IP fisso
// v14.21: STATO PONTI. Dopo BRIDGE_KO_MAX KO consecutivi il ponte entra in
// pausa BRIDGE_COOLDOWN_MS: /live lo salta (errore rapido invece di 25s di
// timeout sprecati) finché il ping del cron non lo conferma tornato.
const BRIDGE_KO_MAX=3;
const BRIDGE_COOLDOWN_MS=90*1000;
const BRIDGE_FASTFAIL_MS=6000;   // fallito sotto i 6s = wake/crash: vale un retry
const BRIDGE_RETRY_MS=1200;
// v17.0: il serve-stale del ponte (8s di playlist IDENTICHE) era delay +
// fame al player (la finestra avanzava a balzi ogni 8s). Ora la cache serve
// solo se <=1.2s e oltre si rivalida in linea (single-flight). s4u conserva
// un passo di 6s: e' il provider fragile anti-burst, non si martella.
const BRIDGE_FRESH_MS=1200;
const BRIDGE_S4U_FRESH_MS=6000;
const BRIDGE_GRACE_MS=45000;    // v17.0: ponte KO -> ultima playlist buona (segmenti ancora vivi)
// v14.23: il ponte risponde 200 + 'ponte <p> ERRORE: ...' quando e' VIVO ma
// il canale/fonte e' KO (410 provider ended, 503 loro, ban NTV...). Quello NON
// e' un KO del ponte: non avvelena il pool, non si ritenta a freddo e resta in
// cache negativa 30s (i player che riprovano non martellano ponte e fonte).
const BRIDGE_SRCERR_MS=30000;
const bridgeSrcErr=new Map();     // ckKey -> {t,e} (fonte KO, scade da solo)
const bridgeState=new Map();     // base -> {ok,ko,consec,until}
const bridgePlFlight=new Map();  // chiave SWR -> promessa in corso (single-flight)
function isPonteSrcErr(txt) { return /^ponte\s+\S+\s+ERRORE:/i.test(String(txt||'').trim()); }
const bridgeHostOf=b => { try { return new URL(b).host; } catch (e) { return String(b).slice(0,40); } };
function bridgeNote(base,ok) {
  const k=String(base||'');
  let st=bridgeState.get(k);
  if (!st) { st={ok:0,ko:0,consec:0,until:0}; bridgeState.set(k,st); }
  if (ok) { st.ok=Date.now(); st.consec=0; st.until=0; }
  else { st.ko=Date.now(); st.consec++;
    if (st.consec>=BRIDGE_KO_MAX) { st.until=Date.now()+BRIDGE_COOLDOWN_MS;
      log('PONTE '+bridgeHostOf(k)+' in cooldown '+(BRIDGE_COOLDOWN_MS/1000)+'s dopo '+st.consec+' KO'); } }
}
function bridgeCooling(base) {
  const st=bridgeState.get(String(base||''));
  return !!(st&&Date.now()<st.until);
}
// fetch playlist dal ponte: 1 tentativo pieno + retry SOLO se il primo e'
// fallito in fretta (Hostless svegliato a meta' risponde con una pagina di
// errore). Un fallimento lento (timeout dopo 25s) NON si ritenta.
async function bridgePlaylist(base,qs,ua,msTot) {
  const url=base+(base.indexOf('?')>=0?'&':'?')+qs;
  const h={'User-Agent':ua,'Accept':'*/*'};
  const cf={cacheTtl:0,cacheEverything:false};
  const t0=Date.now();
  let err='';
  try {
    const r=await fetchT(url,{headers:h,cf},msTot);
    const txt=await r.text();
    if (r.ok&&txt.indexOf('#EXTM3U')>=0) return txt;
    // v14.23: 200 + 'ponte X ERRORE: ...' = ponte VIVO, canale KO alla fonte:
    // ritento non serve (la fonte l'ha gia' detto), si propaga marcato.
    if (r.ok&&isPonteSrcErr(txt)) {
      const e=new Error(String(txt).replace(/\s+/g,' ').slice(0,140));
      e.ponteAlive=true; throw e;
    }
    err='HTTP '+r.status+' '+String(txt||'').replace(/\s+/g,' ').slice(0,120);
  } catch (e) { if (e&&e.ponteAlive) throw e; err=(e&&e.message)||String(e); }
  const spent=Date.now()-t0;
  const retryMs=Math.min(12000,msTot-spent-BRIDGE_RETRY_MS);
  if (spent>=BRIDGE_FASTFAIL_MS||retryMs<8000) throw new Error('ponte: '+err);
  await new Promise(r=>setTimeout(r,BRIDGE_RETRY_MS));
  try {
    const r2=await fetchT(url,{headers:h,cf},retryMs);
    const txt2=await r2.text();
    if (r2.ok&&txt2.indexOf('#EXTM3U')>=0) return txt2;
    throw new Error('ponte: '+err+' | retry HTTP '+r2.status);
  } catch (e2) { throw new Error('ponte: '+err+' | retry '+((e2&&e2.message)||e2)); }
}
// v17.0: single-flight per la playlist del ponte: N spettatori sullo stesso
// canale generano UNA chiamata al ponte per ciclo di playlist (passo da
// spettatore vero). La cache serve SOLO se appena riscritta (<=BRIDGE_FRESH_MS;
// s4u <=6s: anti-burst) e se il ponte vacilla subentra l'ultima playlist
// buona entro 45s (BRIDGE_GRACE_MS) mentre il retry va avanti: lo stream non
// muore per un singhiozzo del ponte. Le entry viaggiano in plCache (LRU).
function bridgePlaylistSwr(base,qs,ua,msTot,ckKey) {
  if (!ckKey) return bridgePlaylist(base,qs,ua,msTot);
  const isS4U=/^ponte\|s4u\|/.test(ckKey);
  const FRESH=isS4U?BRIDGE_S4U_FRESH_MS:BRIDGE_FRESH_MS;
  const ent=plCache.get(ckKey);
  if (ent&&Date.now()-ent.t<FRESH) { segStat.swr++; return Promise.resolve(ent.txt); }
  // v14.23: fonte KO ricordata 30s -> il canale morto non martella il ponte
  const se=bridgeSrcErr.get(ckKey);
  if (se&&Date.now()-se.t<BRIDGE_SRCERR_MS) return Promise.reject(se.e);
  if (bridgePlFlight.has(ckKey)) return bridgePlFlight.get(ckKey);
  const p=bridgePlaylist(base,qs,ua,msTot)
    .then(txt=>{ plCacheSet(ckKey,txt); bridgeSrcErr.delete(ckKey); return txt; })
    .catch(e=>{
      if (e&&e.ponteAlive) {
        if (bridgeSrcErr.size>200) { const cut=Date.now()-BRIDGE_SRCERR_MS;
          for (const [k,v] of bridgeSrcErr) if (v.t<cut) bridgeSrcErr.delete(k); }
        bridgeSrcErr.set(ckKey,{t:Date.now(),e});
        throw e;
      }
      // v17.0: ponte KO (rete/wake/crash) ma playlist recente: servila, i suoi
      // segmenti sono ancora vivi e il player non si accorge di niente.
      if (ent&&Date.now()-ent.t<BRIDGE_GRACE_MS) {
        segStat.gracefulReset++;
        log('ponte KO: playlist in grazia '+ckKey+' ('+Math.round((Date.now()-ent.t)/1000)+'s)');
        return ent.txt;
      }
      throw e;
    })
    .finally(()=>{ bridgePlFlight.delete(ckKey); });
  bridgePlFlight.set(ckKey,p);
  return p;
}
function bridgeStateText() {
  const now=Date.now(); const out=[];
  for (const [base,st] of bridgeState) {
    const h=bridgeHostOf(base);
    if (st.until>now) out.push(h+' COOLDOWN '+Math.round((st.until-now)/1000)+'s (ko x'+st.consec+')');
    else out.push(h+' ok '+(st.ok?Math.round((now-st.ok)/1000)+'s fa':'mai')+
      (st.consec?' | ko x'+st.consec:'')+(st.ko?' (ult '+Math.round((now-st.ko)/1000)+'s fa)':''));
  }
  return out.join(' | ');
}
// v17.0: TRIM della playlist del ponte. Solo testo: le URL dei segmenti NON si
// toccano (daddy/s4u devono restare puntati al ponte perche' il token e'
// legato all'IP del ponte). Il ponte passa la finestra COMPLETA della CDN
// (spesso 4-8 segmenti): un player che non onora EXT-X-START partiva fino a
// N-1 segmenti dietro il live. Qui si tengono gli ultimi K, MEDIA-SEQUENCE
// scalata del numero di pezzi tolti e START negativo (live edge).
function bridgeTrimPl(txt, keepN) {
  try {
    txt=String(txt);
    if (/#EXT-X-STREAM-INF/.test(txt)) return txt;   // master: intoccabile
    const lines=txt.split(/\r?\n/);
    const headerRe=/^#(EXTM3U|EXT-X-(VERSION|MEDIA-SEQUENCE|TARGETDURATION|PLAYLIST-TYPE|INDEPENDENT-SEGMENTS|ALLOW-CACHE|START|DISCONTINUITY-SEQUENCE|MAP|DEFINE|SERVER-CONTROL|PART-INF|SKIP))/i;
    const head=[], groups=[];
    let pre=[], cur=null, seenUri=false;
    for (const raw of lines) {
      const t=raw.trim(); if (!t) continue;
      if (t.startsWith('#')) {
        if (!cur) {
          if (!groups.length && !seenUri && headerRe.test(t)) head.push(t);
          else if (!/^#EXTINF/i.test(t)) pre.push(t);
          else cur={pre, tags:[t], uri:null};
        } else cur.tags.push(t);
      } else {
        if (!cur) cur={pre, tags:[], uri:null};
        cur.uri=t; groups.push(cur); pre=[]; cur=null; seenUri=true;
      }
    }
    if (!groups.length) return txt;
    const want=Math.max(1,Math.min(keepN,groups.length));
    const dropped=groups.length-want;
    const kept=groups.slice(-want);
    // scala MEDIA-SEQUENCE dei pezzi tolti in testa (il player continua da dove era)
    const seqI=head.findIndex(h=>/^#EXT-X-MEDIA-SEQUENCE:/i.test(h));
    if (seqI>=0&&dropped>0) {
      const n=parseInt(head[seqI].split(':')[1],10);
      if (Number.isFinite(n)) head[seqI]='#EXT-X-MEDIA-SEQUENCE:'+(n+dropped);
    }
    // START negativo = live edge (target/2, tra 1.5 e 3s dalla fine)
    const tm=txt.match(/#EXT-X-TARGETDURATION:\s*(\d+)/i);
    const target=tm?Math.max(1,parseInt(tm[1],10)||4):4;
    const off=Math.round(Math.min(3,Math.max(1.5,target/2))*10)/10;
    const out=[];
    for (const h of head) if (!/^#EXT-X-START/i.test(h)) out.push(h);
    out.push('#EXT-X-START:TIME-OFFSET=-'+off+',PRECISE=YES');
    let first=true;
    for (const g of kept) {
      for (const p of g.pre) { if (first && /^#EXT-X-DISCONTINUITY$/i.test(p.trim())) continue; out.push(p); }
      for (const t of g.tags) out.push(t);
      out.push(g.uri);
      first=false;
    }
    return out.join('\n')+'\n';
  } catch (e) { return String(txt); }
}
const S4U_FEEDS_TTL = 120 * 1000;      // feed-list
const S4U_GATE_TTL = 1500 * 1000;      // rinnovo clearance a 25' (ttl server 1800s)
const S4U_GATE_MAX_TRIES = 3;          // tentativi PoW per earn
const S4U_GATE_BACKOFF = 3000;
const S4U_TICKET_TTL = 50 * 1000;      // ticket server ttl 150s, refresh 60s
// v13.1: timeout allineati ai tempi REALI di sports4u (oggi 8-20s a freddo)
const S4U_T_FEEDS = 18000;             // era 9000 -> abort
const S4U_T_GATE = 22000;               // era 12000 -> abort
const S4U_T_WATCH = 20000;              // era 12000 -> abort
const S4U_T_PL = 12000;                  // playlist edge per base
const S4U_PL_MAX_BASES = 10;            // v14.4: era 6; edge validi edge1..edge10
const s4uFeedsCache = new Map();        // channelId -> {feeds, t}
const s4uTicketCache = new Map();       // ref -> {url, until}
// v13.1: GATE GLOBALE (il browser usa UNA clearance per sessione:
// sessionStorage['floodlit:gate'] - NON per canale). Un earn ogni ~25 min.
const s4uGateGlobal = { clearance: '', until: 0 };
function s4uGateDrop() { s4uGateGlobal.clearance = ''; s4uGateGlobal.until = 0; s4uStat.gateDrop = (s4uStat.gateDrop || 0) + 1; }
const s4uStat = { feeds: 0, gate: 0, verify: 0, watch: 0, fail: 0, rel: 0, relOk: 0 };
// v12.2: base per streamUrl RELATIVI ("/p/<ticket>/<ref>/live.m3u8"): l'ultima
// base che ha servito una playlist valida resta in memoria 10 minuti.
const s4uRelBase = { host: '', t: 0 };
// header stile browser per le chiamate gate/watch/play (Referer = playRef)
function s4uHeaders(playRef, extra) { return Object.assign({
  'User-Agent': S4U_UA, 'Accept': 'application/json',
  'Accept-Language': 'it-IT,it;q=0.9,en-US;q=0.8,en;q=0.7',
  'Referer': playRef, 'Origin': S4U_BASE,
  'Sec-Fetch-Dest': 'empty', 'Sec-Fetch-Mode': 'cors', 'Sec-Fetch-Site': 'same-origin',
  'sec-ch-ua': '"Chromium";v="124", "Not_A Brand";v="24", "Google Chrome";v="124"',
  'sec-ch-ua-mobile': '?0', 'sec-ch-ua-platform': '"Windows"'
}, extra || {}); }
// header per il GET della playlist edge (Referer pagina play, Origin sports4u)
function s4uEdgeHeaders(playRef) { return {
  'User-Agent': S4U_UA, 'Accept': '*/*',
  'Accept-Language': 'it-IT,it;q=0.9,en-US;q=0.8,en;q=0.7',
  'Referer': playRef, 'Origin': S4U_BASE,
  'Sec-Fetch-Dest': 'empty', 'Sec-Fetch-Mode': 'cors', 'Sec-Fetch-Site': 'same-site'
}; }
// v12.3: ANTI-BURST sports4u. Gate e edge applicano una blocklist per-IP
// ('fuck off dont scrape me', 23B) dopo raffiche di richieste; ogni
// richiesta durante il blocco lo ESTENDE. Cooldown globale 90s: durante il
// blocco le stanze s4u falliscono subito senza traffico e la cascade auto
// serve un altro provider.
let s4uBlockedUntil = 0;
function s4uBlocked() { return Date.now() < s4uBlockedUntil; }
function s4uNoteBlock(ms) {
  const until = Date.now() + (ms || 45 * 1000);
  if (until > s4uBlockedUntil) s4uBlockedUntil = until;
  s4uStat.blocked = (s4uStat.blocked || 0) + 1;
}
function s4uIsFuckOff(txt) { return /fuck off|dont scrape/i.test(String(txt || '')); }
// v12.3: MUTEX PoW - il gate e' per-referer: canali diversi richiesti in
// parallelo = N challenge in raffica = blocco. Un PoW per volta.
let s4uGateChain = Promise.resolve();
function s4uGateLock(fn) {
  const run = s4uGateChain.then(fn, fn);
  s4uGateChain = run.catch(() => {});
  return run;
}
function b64uToBytes(s) {
  s = String(s || '').replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function bytesToB64u(b) {
  let bin = '';
  for (const x of b) bin += String.fromCharCode(x);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function bytesToHex(b) { let s = ''; for (const x of b) s += x.toString(16).padStart(2, '0'); return s; }
// PoW: PBKDF2(salt=uint32BE(c), iter=cost, 256bit) con password = salt-challenge
async function s4uSolvePow(salt, cost, max, prefix) {
  const pw = b64uToBytes(salt);
  const target = String(prefix || '').toLowerCase();
  const key = await crypto.subtle.importKey('raw', pw, 'PBKDF2', false, ['deriveBits']);
  for (let c = 0; c < max; c++) {
    const s4 = new Uint8Array(4);
    new DataView(s4.buffer).setUint32(0, c);
    const bits = new Uint8Array(await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt: s4, iterations: cost }, key, 256));
    if (bytesToHex(bits.subarray(0, 16)) === target) return { c, key: bits };
  }
  return null;
}
// probe calc: x=xor, a=add, m=Math.imul(n, r|1), r=rotl32 — tutti uint32
function s4uCalc(seed, ops) {
  let n = seed >>> 0;
  for (const [op, r] of ops) {
    const rr = Number(r) >>> 0;
    if (op === 'x') n = (n ^ rr) >>> 0;
    else if (op === 'a') n = (n + rr) >>> 0;
    else if (op === 'm') n = Math.imul(n, rr | 1) >>> 0;
    else if (op === 'r') { const sh = rr & 31; if (sh) n = ((n << sh) | (n >>> (32 - sh))) >>> 0; }
  }
  return n;
}
// earn clearance GLOBALE (v13.1: una per isolate, ttl server; il referer usato
// per challenge/verify e' la pagina play del canale corrente - il server NON
// lega la clearance al referer, come dimostra il riuso cross-channel del
// browser). Mutex PoW globale anti-raffica.
async function s4uEarn(playRef, force) {
  const now = Date.now();
  if (!force && s4uGateGlobal.clearance && s4uGateGlobal.until > now + 60 * 1000) {
    // v13.2: clearance in scadenza -> la riguadagno in background (il player
    // continua a usare quella valida nel frattempo).
    if (s4uGateGlobal.until - now < 180000) { try { bg(() => s4uEarn(playRef, true).catch(() => {})); } catch (e) {} }
    return s4uGateGlobal.clearance;
  }
  if (s4uBlocked()) throw new Error('s4u gate in cooldown anti-burst (90s)');
  // v12.3: PoW serializzato (un challenge/verify per volta su tutto il worker)
  return s4uGateLock(async () => {
    if (!force && s4uGateGlobal.clearance && s4uGateGlobal.until > Date.now() + 60 * 1000) return s4uGateGlobal.clearance;
  for (let t = 0; t < S4U_GATE_MAX_TRIES; t++) {
    if (s4uBlocked()) throw new Error('s4u gate in cooldown anti-burst (90s)');
    if (t) await new Promise(r => setTimeout(r, S4U_GATE_BACKOFF));
    try {
      const rc = await fetchT(S4U_BASE + '/api/gate/challenge',
        { method: 'POST', headers: s4uHeaders(playRef, { 'Content-Type': 'application/json' }), body: '{}', cf: S4U_NO_CF }, S4U_T_GATE);
      if (!rc.ok) {
        const tb = await rc.text().catch(() => '');
        if (s4uIsFuckOff(tb)) { s4uNoteBlock(); throw new Error('s4u gate: blocco anti-burst IP (pausa 90s)'); }
        s4uStat.fail++; continue;
      }
      const ch = await rc.json().catch(() => null);
      const d = ch && ch.data;
      if (!d || !d.salt || !d.prefix || !d.token) { s4uStat.fail++; continue; }
      const t0 = Date.now();
      const sol = await s4uSolvePow(d.salt, d.cost || 1000, d.max || 400, d.prefix);
      if (!sol) { s4uStat.fail++; continue; }
      const lay = (d.probe && d.probe.lay) ?
        (d.probe.lay.w || 0) + 2 * (d.probe.lay.p || 0) + 2 * (d.probe.lay.b || 0) : 0;
      const sty = (d.probe && Array.isArray(d.probe.sty)) ? d.probe.sty.slice(0, 3) : [0, 0, 0];
      const calc = (d.probe && d.probe.calc) ? s4uCalc(d.probe.calc.seed || 0, d.probe.calc.ops || []) : 0;
      const msg = lay + '|' + sty[0] + ',' + sty[1] + ',' + sty[2] + '|' + calc + '|0';
      const hk = await crypto.subtle.importKey('raw', sol.key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
      const proof = new Uint8Array(await crypto.subtle.sign('HMAC', hk, new TextEncoder().encode(msg)));
      const ms = Math.max(120, (Date.now() - t0) + 60 + (sol.c % 200));
      const body = JSON.stringify({ token: d.token, c: sol.c, key: bytesToB64u(sol.key),
        lay, sty, calc, sig: 0, ms, proof: bytesToB64u(proof) });
      const rv = await fetchT(S4U_BASE + '/api/gate/verify',
        { method: 'POST', headers: s4uHeaders(playRef, { 'Content-Type': 'application/json' }), body, cf: S4U_NO_CF }, S4U_T_GATE);
      if (!rv.ok) {
        const tb = await rv.text().catch(() => '');
        if (s4uIsFuckOff(tb)) { s4uNoteBlock(); throw new Error('s4u verify: blocco anti-burst IP (pausa 90s)'); }
        s4uStat.fail++; continue;
      }
      const vj = await rv.json().catch(() => null);
      const clearance = vj && vj.data && vj.data.clearance;
      if (!clearance) { s4uStat.fail++; continue; }
      s4uStat.verify++;
      const ttl = (vj.data.ttl && vj.data.ttl > 60) ? vj.data.ttl : 1800;
      // v13.1: clearance GLOBALE (non per playRef) - riusata da ogni canale
      s4uGateGlobal.clearance = clearance;
      s4uGateGlobal.until = now + ttl * 1000;
      s4uStat.gate++;
      return clearance;
    } catch (e) { s4uStat.fail++; }
  }
  throw new Error('s4u gate non superato (rate limit): riprova tra ~1 minuto');
  });
}
// feed-list del canale (nessun gate). Cache 120s. Ordine: healthy prima.
// v12.2: retry singolo (1.2s) su risposta non-ok / errore di rete quando non
// c'e' cache buona: i vuoti momentanei non devono affondare la stanza.
async function s4uStreamsOnce(channelId) {
  let r;
  try {
    r = await fetchT(S4U_BASE + '/api/streams/channels/' + encodeURIComponent(channelId),
      { headers: { 'User-Agent': S4U_UA, 'Accept': 'application/json', 'Referer': S4U_BASE + '/', 'Origin': S4U_BASE }, cf: S4U_NO_CF }, S4U_T_FEEDS);
  } catch (err) { return null; }
  if (!r.ok) return null;
  const j = await r.json().catch(() => null);
  const data = (j && Array.isArray(j.data)) ? j.data : [];
  const feeds = data.map(s => ({
    ref: String(s.ref || ''), streamId: String(s.streamId || ''),
    name: String(s.name || ''), quality: s.quality || '',
    hevc: !!s.hevc, health: (s.health && s.health.status) || 'unknown'
  })).filter(f => f.ref);
  // ordina: health good prima, poi hd > fhd > sd > unknown, hevc penalizzato
  const rank = f => (f.health === 'good' ? 100 : 0)
    + (/uhd|2160/.test(String(f.quality)) ? 60 : /1080|fhd/.test(String(f.quality)) ? 50 :
       /720/.test(String(f.quality)) ? 40 : /\bhd\b/.test(String(f.quality)) ? 35 : /raw/.test(String(f.quality)) ? 30 : 20)
    + (f.hevc ? -12 : 0);
  feeds.sort((a, b) => rank(b) - rank(a));
  return feeds.length ? feeds : null;
}
async function s4uStreams(channelId) {
  const now = Date.now();
  const e = s4uFeedsCache.get(channelId);
  if (e && now - e.t < S4U_FEEDS_TTL && e.feeds.length) return e.feeds;
  let feeds = await s4uStreamsOnce(channelId);
  if (!feeds || !feeds.length) {
    await new Promise(r => setTimeout(r, 1200));
    feeds = await s4uStreamsOnce(channelId);
  }
  if (feeds && feeds.length) { s4uFeedsCache.set(channelId, { feeds, t: Date.now() }); s4uStat.feeds++; return feeds; }
  return (e && e.feeds.length) ? e.feeds : null;
}
// watch: ticket edge per un ref (cache S4U_TICKET_TTL). Rende {url}
async function s4uWatch(refId, playRef, clearance) {
  if (s4uBlocked()) throw new Error('s4u watch in cooldown anti-burst (90s)');
  const now = Date.now();
  const e = s4uTicketCache.get(refId);
  if (e && e.until > now) return e;
  const r = await fetchT(S4U_BASE + '/api/watch',
    { method: 'POST', headers: s4uHeaders(playRef, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ ref: refId, gate: clearance }), cf: S4U_NO_CF }, S4U_T_WATCH);
  if (r.status === 401) { s4uStat.fail++; throw new Error('s4u watch gate_required'); }
  if (r.status === 403) {
    const tb = await r.text().catch(() => '');
    if (s4uIsFuckOff(tb)) s4uNoteBlock(30000);
    s4uStat.fail++; throw new Error('s4u watch 403' + (s4uIsFuckOff(tb) ? ' (anti-burst)' : ''));
  }
  if (!r.ok) { s4uStat.fail++; throw new Error('s4u watch ' + r.status); }
  const j = await r.json().catch(() => null);
  const url = j && j.data && j.data.streamUrl;
  if (!url) { s4uStat.fail++; throw new Error('s4u watch senza streamUrl'); }
  const ent = { url, until: now + S4U_TICKET_TTL };
  s4uTicketCache.set(refId, ent);
  s4uStat.watch++;
  return ent;
}
// v13.1: watch con retry su 401 gate_required IDENTICO al browser
// (He(): drop gate -> re-earn -> retry UNA volta). Il 401 arriva quando la
// clearance cached e' stata rifiutata/scaduta lato server: scartarla e
// riguadagnarla e' l'unica cura (testato dal vivo 14/12).
async function s4uWatchGate(refId, playRef) {
  const clearance = await s4uEarn(playRef);
  try {
    const tk = await s4uWatch(refId, playRef, clearance);
    // v13.2: ticket in scadenza -> ne prendo uno nuovo in background, cosi' il
    // player non trova mai segmenti 404 a meta' visione.
    if (tk.until - Date.now() < 20000) { try { bg(() => s4uWatch(refId, playRef, clearance).catch(() => {})); } catch (e) {} }
    return tk;
  } catch (e) {
    if (/gate_required/.test(String(e && e.message))) {
      s4uGateDrop();
      log('s4u watch 401: gate scartato e riguadagnato (browser drop/earn/retry)');
      const fresh = await s4uEarn(playRef);
      return await s4uWatch(refId, playRef, fresh);
    }
    throw e;
  }
}
// v12.2: /api/watch a volte risponde streamUrl RELATIVO (/p/<ticket>/<ref>/live.m3u8?_b=..,
// visto sui feed RAW tipo Sky Sport Tennis). Restituisce la lista di URL
// assoluti da provare in ordine: [assoluto tale e quale] oppure
// [base-OK-cachata, edgeN.. (round-robin), sports4u.st per ULTIMA].
// v13.1: sports4u.st/p/ risponde 410 'the provider ended this channel' in
// ~18s (trappola lenta, visto dal vivo): mai provarla per prima.
// Il pattern assoluto visto in produzione e' https://edgeN.sports4u.st/p/...
let s4uEdgeRR = 0;  // round-robin: ogni ticket fallito riparte dall'edge successivo
const S4U_EDGES = 10;  // v14.4: edge esistenti edge1..edge10 (edge11+ non esistono)
function s4uAbsUrls(raw) {
  const s = String(raw || '');
  if (/^https?:\/\//i.test(s)) return [s];
  const path = s.startsWith('/') ? s : ('/' + s);
  const cands = [];
  const cached = (Date.now() - s4uRelBase.t < 10 * 60 * 1000) ? s4uRelBase.host : '';
  if (cached) cands.push(cached + path);
  for (let k = 0; k < S4U_EDGES; k++) {
    const i = ((s4uEdgeRR + k) % S4U_EDGES) + 1;
    const b = 'https://edge' + i + '.sports4u.st' + path;
    if (!cands.includes(b)) cands.push(b);
  }
  if (!cands.includes(S4U_BASE + path)) cands.push(S4U_BASE + path);
  s4uEdgeRR = (s4uEdgeRR + 1) % S4U_EDGES;
  return cands;
}
// v14.4: percorsi Sports4U: playlist /p/<biglietto>/<ref>/live.m3u8,
// segmenti /p/<biglietto>/<ref>/seg/<file>.ts. Il vecchio refresh usava
// baseOf(segmento) (che include 'seg/') + baseOf(playlist) -> URL senza
// 'seg/' -> 404. Qui si tiene tutto quello che viene DOPO <ref>/.
function s4uPathAfterRef(u) {
  const m = String(u || '').match(/\/p\/[^/]+\/[^/]+\/(.+)$/);
  return m ? m[1] : null;
}
function s4uSegUrlWithTicket(target, tkUrl) {
  const tail = s4uPathAfterRef(target);
  if (!tail) return null;
  const base = s4uAbsUrls(tkUrl)[0];
  const nb = base.substring(0, base.lastIndexOf('/') + 1);
  return nb + tail;
}
// v14.4: un solo watch per ref alla volta (il player chiede piu' segmenti in
// parallelo: senza questo sarebbero N /api/watch in raffica).
const s4uTicketInflight = new Map();
function s4uFreshTicket(refId, playRef, force) {
  const e = s4uTicketCache.get(refId);
  if (!force && e && e.until - Date.now() >= 15000) return Promise.resolve(e);
  const cur = s4uTicketInflight.get(refId);
  if (cur) return cur;
  const p = (async () => {
    s4uTicketCache.delete(refId);
    try { return await s4uWatchGate(refId, playRef); }
    finally { s4uTicketInflight.delete(refId); }
  })();
  s4uTicketInflight.set(refId, p);
  return p;
}
// /s4ufeeds?ch=<slug> : report diagnostico feed sports4u (senza gate)
async function s4uFeedsReport(u) {
  const q = u.searchParams.get('ch') || u.searchParams.get('c') || '';
  const c = findCh(q);
  if (!c) return 'canale non mappato\n\n' + elencoCanali();
  if (!c.s4u) return 'canale senza mappatura sports4u: ' + c.name;
  const feeds = await s4uStreams(c.s4u);
  if (!feeds || !feeds.length) return 'NESSUN feed sports4u per ' + c.name;
  const L = ['FEED SPORTS4U ' + c.name + ' (' + feeds.length + ' totali)',
    '  channelId: ' + c.s4u, '',
    'manifest: /s4u?ch=' + c.slug + '   (?sf=N per feed specifico)', ''];
  feeds.forEach((f, i) => {
    L.push(String(i + 1).padStart(3) + '  [' + (f.health || '--') + '] ' +
      String(f.quality || '--').padEnd(6) + (f.hevc ? 'HEVC ' : '     ') + f.name.slice(0, 55) +
      '  streamId=' + f.streamId);
  });
  L.push('', 'stat: feeds=' + s4uStat.feeds + ' gate=' + s4uStat.gate + ' gateDrop=' + (s4uStat.gateDrop || 0) +
    ' verify=' + s4uStat.verify + ' watch=' + s4uStat.watch + ' fail=' + s4uStat.fail);
  return L.join('\n');
}

// --- PROVIDER VAVOO (v11.0: sistemato, pattern addon VavooProvider) ----------
// v11.0: mirror in ordine addon (vavoo.to primo). geil.* degradati in coda:
// erano provati PER PRIMI in v10.5x e fallivano DNS/500 facendo fallire tutto.
const VAVOO_MIRRORS=['https://vavoo.to','https://kool.to','https://vavoo.net','https://kool.ws','https://voltop.net','https://huhu.to','https://oha.to','https://geil.to','https://geil.app','https://geil.win'];
// v11.0: basi per il resolve full-id (pattern addon: rotazione su 451/5xx)
const VAVOO_BASE_SITES=['https://vavoo.to','https://kool.to','https://vavoo.net','https://kool.ws','https://voltop.net'];
const VAVOO_SOURCES=['https://raw.githubusercontent.com/aphrodite747/VvOo/main/index_Italy.m3u','https://raw.githubusercontent.com/BontAce/VVOOITV/main/index_Italy.m3u'];
let vavooMap={map:null,t:0,src:''};
const vavooMapGet = () => (vavooMap.map&&Date.now()-vavooMap.t<VAVOO_MAP_TTL)?vavooMap.map:null;
// v15.0: CATALOGO UFFICIALE vavoo (e' la fonte da cui nascono gli index_Italy.m3u
// della community, ma e' live). items: {group, name, logo, tvg_id, url:
// https://vavoo.to/live2/play3/<id>.m3u8}. Da qui gli id della generazione
// attuale (il vecchio 3897711086 di golf e' morto, qui c'e' il 2717740015).
const VAVOO_CAT_URL='https://www2.vavoo.to/live2/index?countries=all&output=json';
async function ensureVavooMap(force) {
  const cached=vavooMapGet();
  if (cached&&!force) return cached;
  // 1) catalogo ufficiale (JSON, ~350 voci Italy + storie estere)
  try {
    const r=await fetchT(VAVOO_CAT_URL,{headers:{'User-Agent':'VAVOO/1.0'}},10000);
    if (r.ok) {
      const j=await r.json().catch(()=>null);
      const items=(Array.isArray(j)?j:(j&&j.items)||[]);
      if (items.length>200) {
        const m=new Map(), mapIT=new Map();
        for (const it of items) {
          const nm=it&&(it.name||it.title);
          const id=(String((it&&it.url)||'').match(/play3\/(\d+)\.m3u8/)||[])[1];
          if (nm&&id) {
            const k=norm(nm.replace(/\s*\(\d+\)\s*$/,''));
            if (k&&!m.has(k)) m.set(k,id);
            // v16.0: mappa separata per le voci del gruppo Italy (priorita'
            // nel resolve: evita di beccare la versione tedesca/francese)
            if (k&&!mapIT.has(k)&&String(it&&it.group||'').toLowerCase()==='italy') mapIT.set(k,id);
          }
        }
        if (m.size>200) { vavooMap={map:m,mIT:mapIT,t:Date.now(),src:'catalogo-ufficiale'}; return m; }
      }
    }
  } catch (e) {}
  // 2) liste community (fallback: il catalogo e' giu' o cambiato formato)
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
  // v15.0: match tollerante sui plurali (il catalogo scrive 'SKY SPORTS GOLF',
  // la query e' 'sky sport golf': sport/sports, channel/channels...).
  const tokEq=(a,b)=>a===b||(a+'s')===b||a===(b+'s');
  let best=null,bestScore=-1;
  for (const [k,id] of m) {
    const kTok=k.split('-').filter(Boolean);
    if (qTok.every(w=>kTok.some(x=>tokEq(w,x)))) {
      const score=qTok.length-(kTok.length-qTok.length);
      if (score>bestScore) { bestScore=score; best=id; }
    }
  }
  return best; }
const vavooHeaders = extra => Object.assign({
  'User-Agent':'MediaHubMX/2','Accept':'application/json',
  'Origin':'https://vavoo.to','Referer':'https://vavoo.to/' },extra||{});

// v11.0: DUAL-PING TOKEN MANAGER (pattern addon VavooTokenManager).
// POST api/app/ping su vypn.net (fallback lokke.app) con fingerprint app
// Android -> addonSig. Sig allegata come header mediahubmx-signature al
// resolve; refresh proattivo quando mancano <3min, refresh forzato su 401/403.
const vavooSigState = { sig: null, validUntil: 0, src: '', inflight: null };
const VAVOO_SIG_DEFAULT_TTL = 20 * 60 * 1000;
function vavooPingBody() {
  const nowMs = Date.now();
  let hex = '';
  try { hex = Math.random().toString(16).slice(2, 10) + Math.random().toString(16).slice(2, 10); } catch (e) { hex = String(nowMs); }
  return {
    token: '', reason: 'app-focus', locale: 'de', theme: 'dark',
    metadata: {
      device: { type: 'phone', uniqueId: hex },
      os: { name: 'android', version: '14', abis: ['arm64-v8a'], host: 'android' },
      app: { platform: 'android' },
      version: { package: 'net.vypn.app', binary: '1.4.1', js: '1.4.1' }
    },
    appFocusTime: 0, playerActive: false, playDuration: 0, devMode: false,
    hasAddon: true, castConnected: false, package: 'net.vypn.app',
    version: '1.4.1', process: 'app', firstAppStart: nowMs - 86400000,
    lastAppStart: nowMs, ipLocation: null, adblockEnabled: true,
    migrationApplied: false, migrationTargetInstalled: false,
    proxy: { supported: ['ss'], engine: 'Mu', ssVersion: '2022', enabled: false, autoServer: true, id: '' },
    iap: { supported: false, error: '' }
  };
}
function vavooParseValidUntil(sig) {
  try {
    const b64 = String(sig).split('.')[0].replace(/-/g, '+').replace(/_/g, '/');
    const dec = JSON.parse(atob(b64 + '='.repeat((4 - b64.length % 4) % 4)));
    const d = typeof dec.data === 'string' ? JSON.parse(dec.data) : dec.data;
    if (d && typeof d.validUntil === 'number') return d.validUntil;
  } catch (e) {}
  return 0;
}
async function vavooPingHost(host) {
  const r = await fetchT(host + '/api/app/ping', {
    method: 'POST',
    headers: { 'user-agent': 'okhttp/4.12.0', 'accept': 'application/json',
      'content-type': 'application/json; charset=utf-8', 'Accept-Language': 'de' },
    body: JSON.stringify(vavooPingBody()), cf: { cacheTtl: 0, cacheEverything: false }
  }, 8000);
  if (!r.ok) throw new Error('ping ' + host + ' HTTP ' + r.status);
  const j = await r.json().catch(() => null);
  const sig = j && j.addonSig;
  if (!sig) throw new Error('ping ' + host + ': niente addonSig');
  const vu = vavooParseValidUntil(sig);
  return { sig: String(sig), validUntil: vu > Date.now() ? vu : Date.now() + VAVOO_SIG_DEFAULT_TTL, src: host };
}
async function vavooGetSig(force) {
  const now = Date.now();
  if (!force && vavooSigState.sig && now < vavooSigState.validUntil - 3 * 60 * 1000)
    return vavooSigState.sig;
  if (vavooSigState.inflight) return vavooSigState.inflight;
  vavooSigState.inflight = (async () => {
    for (const host of ['https://www.vypn.net', 'https://www.lokke.app']) {
      try {
        const o = await vavooPingHost(host);
        vavooSigState.sig = o.sig; vavooSigState.validUntil = o.validUntil; vavooSigState.src = o.src;
        return o.sig;
      } catch (e) { log('vavoo sig ' + host + ': ' + e.message); }
    }
    vavooSigState.sig = null;  // nessuna firma: il resolve funziona comunque senza (verificato)
    return null;
  })().then(s => { vavooSigState.inflight = null; return s; });
  return vavooSigState.inflight;
}
// v11.0: RESOLVE FULL-ID (pattern addon): POST mediahubmx-resolve.json con
// url /vavoo-iptv/play/<id-completo-con-hex> + header firma. Rotazione mirror
// su 451/5xx; refresh firma su 401/403 con un secondo tentativo.
async function vavooResolveFull(fullId, playBase) {
  if (!fullId) return null;
  const play = (playBase || 'https://vavoo.to') + '/vavoo-iptv/play/' + fullId;
  let sig = null; try { sig = await vavooGetSig(); } catch (e) {}
  let lastErr = null;
  for (let i = 0; i < VAVOO_BASE_SITES.length; i++) {
    const base = VAVOO_BASE_SITES[i];
    const tryOnce = async (sigHdr) => {
      const hdr = { 'Content-Type': 'application/json', 'Origin': base, 'Referer': base + '/' };
      if (sigHdr) hdr['mediahubmx-signature'] = sigHdr;
      const r = await fetchT(base + '/mediahubmx-resolve.json', {
        method: 'POST', headers: vavooHeaders(hdr),
        body: JSON.stringify({ language: 'de', region: 'AT', url: play, clientVersion: '3.1.0' }),
        cf: { cacheTtl: 0, cacheEverything: false }
      }, 8000);
      if (!r.ok) return { status: r.status, url: null };
      const j = await r.json().catch(() => null);
      const u = (Array.isArray(j) && j[0] && j[0].url) || (j && j.url)
        || (j && j.data && j.data.url) || null;
      return { status: r.status, url: u ? String(u) : null, j };
    };
    let out;
    try { out = await tryOnce(sig); }
    catch (e) { lastErr = e; continue; }
    if (out.status === 401 || out.status === 403) {
      try {
        const refreshed = await vavooGetSig(true);
        if (refreshed) { sig = refreshed; out = await tryOnce(sig); }
      } catch (e) {}
    }
    if (out.url) { return vavooFixIpUrl(out.url); }
    if (out.status && [451, 500, 502, 503, 504].indexOf(out.status) >= 0) { lastErr = new Error('HTTP ' + out.status + ' ' + base); continue; }
    if (out.j && out.j.error && /not found|no resolver/i.test(String(out.j.error))) return null;  // id non esiste: inutile ruotare
    lastErr = new Error('HTTP ' + out.status + ' ' + base + (out.j && out.j.error ? ' ' + out.j.error : ''));
  }
  if (lastErr) log('vavoo full-id fallito: ' + lastErr.message);
  return null;
}
async function vavooResolveId(base,id) {
  const play=base+'/live/play/'+id;
  try {
    const r=await fetchT(base+'/live/resolve?url='+encodeURIComponent(play),{headers:getBrowserHeaders(base+'/',base)},3000);
    if (r.ok) { const j=await r.json().catch(()=>null); if (j&&j.url) return j.url; }
  } catch (e) {}
  try {
    const r=await fetchT(base+'/mediahubmx-resolve.json',{method:'POST',
      headers:vavooHeaders({'Content-Type':'application/json','Origin':base,'Referer':base+'/'}),
      body:JSON.stringify({language:'de',region:'AT',url:play,clientVersion:'3.1.0'})},3000);
    if (r.ok) { const j=await r.json().catch(()=>null); if (j&&j.url) return j.url; }
  } catch (e) {}
  return null; }
async function vavooLiveFind(base,query) {
  try {
    const rl=await fetchT(base+'/mediahubmx-list.json',{method:'POST',
      headers:vavooHeaders({'Content-Type':'application/json','Origin':base,'Referer':base+'/'}),
      body:JSON.stringify({language:'it',region:'IT',clientVersion:'3.1.0',url:base+'/live'})},3000);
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
// v14.15: Cloudflare non raggiunge http://IP:8008 (403 in 1ms). Lo stesso
// percorso /sunshine/... funziona sul CDN https *.fu8oefd4v2dvlmaarur6crfp.com.
const VAVOO_CDN_SUFFIX = 'fu8oefd4v2dvlmaarur6crfp.com';
const vavooCdnHosts = ['dh1d0x4vhplnwwy.'+VAVOO_CDN_SUFFIX, 'ysahwcw3awufuoc.'+VAVOO_CDN_SUFFIX];
function vavooLearnCdnHost(u) {
  try {
    const h = new URL(u).hostname;
    if (!h.endsWith('.'+VAVOO_CDN_SUFFIX)) return;
    const i = vavooCdnHosts.indexOf(h);
    if (i === 0) return;
    if (i > 0) vavooCdnHosts.splice(i,1);
    vavooCdnHosts.unshift(h);
    if (vavooCdnHosts.length > 6) vavooCdnHosts.length = 6;
  } catch (e) {}
}
function vavooFixIpUrl(u) { const s=String(u||'');
  const m = s.match(/^http:\/\/(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}):(\d+)\//);
  if (m) {
    vavooKnownIps.add(m[1]+':'+m[2]);
    return 'https://'+vavooCdnHosts[0]+s.replace(/^http:\/\/[^/]+/,'');
  }
  vavooLearnCdnHost(s);
  return s;
}
function vavooCdnVariants(u) { const s=String(u||'');
  let path = null;
  if (/^http:\/\/\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}:\d+\//.test(s)) path = s.replace(/^http:\/\/[^/]+/,'');
  else { try { if (new URL(s).hostname.endsWith('.'+VAVOO_CDN_SUFFIX)) path = s.replace(/^https?:\/\/[^/]+/,''); } catch (e) {} }
  if (!path) return [s];
  return vavooCdnHosts.map(h=>'https://'+h+path);
}
// v10.59: noteVavooGoodHost e noteVavooHostResult non più necessari
// (vavooGoodHost rimosso, usiamo IP diretti)
function noteVavooGoodHost(u) {}
function noteVavooHostResult(ok) {}
async function tryVavooId(id) {
  for (const base of VAVOO_MIRRORS.slice(0,2)) {
    try { const u=await vavooResolveId(base,id); if (u) return u; } catch (e) {}
  }
  return null; }
// v15.0: PERCORSO PLAY3 (catalogo ufficiale). GET /live2/play3/<id>.m3u8 ->
// 302 -> URL sunshine con token VIVO (verificato 19/12/2026: i token del
// mediahubmx-resolve.json nascono morti su alcuni canali, 'Unavailable 1';
// quelli del 302 play3 funzionano, playlist + segmenti .ts relativi OK).
// Cloudflare non raggiunge http://IP:8008: il Location viene convertito sugli
// host CDN (vavooFixIpUrl, stesso path /sunshine, token valido su tutti gli
// host: testato). redirect:'manual' per leggere il Location senza seguire
// l'IP: se il runtime segue comunque, si usa l'URL finale della risposta.
async function vavooPlay3Url(id) {
  if (!id) return null;
  const src='https://vavoo.to/live2/play3/'+encodeURIComponent(id)+'.m3u8';
  try {
    const r=await fetchT(src,{headers:vavooHeaders({'User-Agent':'VAVOO/1.0'}),redirect:'manual'},7000);
    if (r&&r.status>=300&&r.status<400) {
      const loc=r.headers&&r.headers.get&&r.headers.get('location');
      if (loc) return vavooFixIpUrl(loc);
    }
    if (r&&r.status===200&&r.url&&/\/sunshine\//.test(r.url)) return vavooFixIpUrl(r.url);
  } catch (e) {}
  return null;
}
// v15.0: firma estesa (slug, query, vid6, vid7, vvFull). Catena candidati:
//   1) URL in cache che FUNZIONA (TTL 120s, ri-validato al volo)
//   2) play3 con l'id del CATALOGO UFFICIALE (ruota da solo: golf 2717740015)
//   3) play3 con vid7 / vid6 (generazione (7) attuale / (6) riserva)
//   4) legacy full-id c.vv (mediahubmx-resolve.json, rotazione mirror)
//   5) legacy numerico /live/resolve (mapId/vid6/vid7)
// OGNI candidato viene VALIDATO (fetch playlist, #EXTM3U) prima di essere
// accettato. Bug v14: il full-id morto tornava come 'successo' e bloccava
// tutta la catena (503 anche con vid7 vivo: F1, RSI La 1).
// I backend vavoo FLAPPANO minuto per minuto (stesso id: 302 su backend
// vivo o morto): dopo un candidato invalido si chiede un redirect PLAY3
// NUOVO (token fresco, spesso un altro backend) prima di passare oltre.
async function vavooResolveDual(slug,query,vid6,vid7,vvFull) {
  const t0=Date.now();
  const overBudget=()=>Date.now()-t0>RESOLVE_BUDGET*2;
  const cacheKey=slug||('q:'+norm(query));
  const plKey='vavoo|'+(slug||norm(query));
  const vH=vavooHeaders({'User-Agent':'VAVOO/1.0'});
  const tryAndValidate=async u=>{
    if (!u) return null;
    // v16.0: backend gia' respinto dalla guardia lingua (audio straniero / H265):
    // salta QUESTO backend (chiave stabile host+hash-flusso, il token cambia
    // a ogni 302) e passa al candidato successivo della catena.
    const bk=vavooBadKey(u);
    const be=vavooBadUrls.get(bk);
    if (be&&Date.now()-be.t<VAVOO_BAD_TTL) return null;
    for (const cand of vavooCdnVariants(u)) {
      try {
        const t=await fetchUpstreamPl(plKey,cand,vH,6000);
        if (t&&t.indexOf('#EXTM3U')>=0) { vavooLearnCdnHost(cand); return cand; }
      } catch (e) {}
      if (overBudget()) return null;
    }
    return null;
  };
  // 1) cache: l'URL che funzionava, ri-validato (i token sunshine muoiono)
  const cachedUrl=vavooURLCache.get(cacheKey);
  if (cachedUrl&&cachedUrl.exp>t0) {
    const ok=await tryAndValidate(cachedUrl.url);
    if (ok) { vavooURLCache.set(cacheKey,{url:ok,exp:Date.now()+VAVOO_URL_TTL}); cbClear(slug,'vavoo'); return ok; }
    vavooURLCache.delete(cacheKey);
  }
  // 2-3) play3: catalogo ufficiale + id noti; fino a 2 redirect FRESCHI per id
  const m=await ensureVavooMap();
  // v16.0: prima la MAPPA ITALIA (voci del catalogo con group=Italy), poi
  // la mappa completa. Prima il match per nome prendeva la PRIMA voce del
  // catalogo che spesso e' la versione tedesca/francese/inglese del canale
  // (visto dal vivo: dazn 1 -> Germania audio eng, euro1 -> Francia fra,
  // f1 -> Germania deu). Con l'Italia prima il resolve parte dal canale giusto.
  const mIT=(vavooMap&&vavooMap.mIT)||null;
  const catId=(mIT&&vavooMapFind(query||'',mIT))||(m?vavooMapFind(query||'',m):null);
  const play3Ids=[];
  if (catId) play3Ids.push(String(catId));
  if (vid7&&String(vid7)!==String(catId)) play3Ids.push(String(vid7));
  if (vid6&&String(vid6)!==String(catId)) play3Ids.push(String(vid6));
  for (const id of play3Ids.slice(0,3)) {
    for (let att=0; att<2; att++) {
      if (overBudget()) break;
      let u=null;
      try { u=vavooFixIpUrl(await vavooPlay3Url(id)); } catch (e) {}
      if (!u) break;                       // id senza redirect: inutile riprovare
      const ok=await tryAndValidate(u);
      if (ok) { vavooURLCache.set(cacheKey,{url:ok,exp:Date.now()+VAVOO_URL_TTL}); cbClear(slug,'vavoo'); return ok; }
    }
  }
  // 4) legacy full-id (utile per i canali senza id play3 noti)
  if (vvFull&&!overBudget()) {
    try {
      const u=vavooFixIpUrl(await vavooResolveFull(vvFull));
      const ok=await tryAndValidate(u);
      if (ok) { vavooURLCache.set(cacheKey,{url:ok,exp:Date.now()+VAVOO_URL_TTL}); cbClear(slug,'vavoo'); return ok; }
    } catch (e) {}
  }
  // 5) legacy numerico: mappa catalogo + vid6/vid7
  const numIds=[catId,vid7,vid6].filter(Boolean);
  for (const id of numIds.slice(0,3)) {
    if (overBudget()) break;
    try {
      const u=vavooFixIpUrl(await tryVavooId(id));
      const ok=await tryAndValidate(u);
      if (ok) { vavooURLCache.set(cacheKey,{url:ok,exp:Date.now()+VAVOO_URL_TTL}); cbClear(slug,'vavoo'); return ok; }
    } catch (e) {}
  }
  cbRecordFail(slug,'vavoo'); return null;
}
// wrapper per channel object: passa anche il full-id v11.0
async function vavooResolveCh(c,query) {
  if (!c) return null;
  return await vavooResolveDual(c.slug,query||c.vavoo||'',c.vid6,c.vid7,c.vv);
}
async function vavooResolve(query,vid) {
  const c=findCh(query);
  if (c) return await vavooResolveDual(c.slug,c.vavoo||query,c.vid6,c.vid7,c.vv);
  return await vavooResolveDual(null,query,vid,null);
}

// v16.0: GUARDIA LINGUA/CODEC VAVOO. Sull'ultimo segmento della playlist
// appena risolta (Range 128KB, costo minimo) legge PMT: audio dichiaratamente
// STRANIERO (senza traccia ita) o video H265 -> backend respinto, il chiamante
// riparte con un 302 play3 nuovo (backend diverso). 'und' = accettato.
async function vavooLangGuard(slug,txt,used) {
  try {
    const p=parseMediaPl(txt);
    if (p.isMaster||!p.segs.length) return null;
    const ck=slug+'|'+strHash(stripBust(String(used)));
    const m=vavooLangMemo.get(ck);
    if (m&&Date.now()-m.t<VAVOO_LANG_TTL) {
      vavooLangLast.set(slug,{langs:m.langs.join(',')||'und',codec:m.codec,t:Date.now()});
      return m.bad?m:null;
    }
    const last=absSegUrl(p.segs[p.segs.length-1].url,used);
    const r=await fetchT(last+(last.includes('?')?'&':'?')+'_lg=1',
      {headers:vavooHeaders({'User-Agent':'VAVOO/1.0','Range':'bytes=0-131071'})},7000);
    if (!r.ok) return null;   // segmento non leggibile: playlist valida, lascia passare
    const b=new Uint8Array((await r.arrayBuffer()).slice(0,131072));
    const langs=tsParseAudioLangs(b);
    const codec=tsParseVideoCodec(b);
    const bad = codec==='h265' || (langs.length>0 && !langs.includes(LANG_TARGET) && langs.every(l=>LANG_FOREIGN.has(l)));
    const ent={langs,codec,bad,reason:bad?(codec==='h265'?'H265':'audio '+langs.join('+')):'',t:Date.now()};
    if (vavooLangMemo.size>300) vavooLangMemo.delete(vavooLangMemo.keys().next().value);
    vavooLangMemo.set(ck,ent);
    vavooLangLast.set(slug,{langs:langs.join(',')||'und',codec,t:Date.now()});
    if (codec==='h265') { noteH265(slug+'|vavoo',true); segStat.hevcBlock++; }
    if (bad) segStat.langFlip++;
    return bad?ent:null;
  } catch (e) { return null; }
}
function vlangReport() {
  const L=['VAVOO LINGUA/CODEC (guardia v16.0) - ultima verifica per canale','',
    'flip backend totali: '+segStat.langFlip,''];
  if (!vavooLangLast.size) L.push('  (nessuna verifica ancora)');
  for (const [slug,e] of vavooLangLast) {
    const ago=Math.round((Date.now()-e.t)/1000);
    L.push('  '+slug.padEnd(22)+' audio='+String(e.langs).padEnd(14)+' codec='+String(e.codec).padEnd(6)+' verificato '+ago+'s fa');
  }
  return L.join('\n');
}

// --- v18.0: FONTE MORTA + FALLBACK ------------------------------------------
// Un provider puo' NON SERVIRE il canale per motivi suoi (non di rete nostra).
// Verdetto per provider (il messaggio d'errore da solo non basta: lo stesso
// 'upstream 503' e' un blip per una CDN e la morte per un'altra):
//   NTV   'channel temporarily unavailable' (fonte), playlist upstream 5xx
//         (token/proxy morto), 'temporarily banned'/'coda switch' (IP ponte)
//   SCZ   'Site access required' (API chiusa), 'rate-limitato' (dopo retry)
//   VAVOO 'nessun backend italiano' (guardia lingua)
//   DADDY 'player 2 daddy non trovato' (canale rimosso), 'playlist KO dopo'
//   S4U   'nessun feed'/'nessuna base ha servito' (fonte spenta per quell'ID)
// In questi casi il canale NON deve restare sullo schermo di caricamento: si
// memoizza (5 min, poi si ritenta) e /live serve il canale da un ALTRO
// provider mappato. I guasti TRANSITORI (timeout di rete, ponte che si
// sveglia) NON fanno fallback: la dottrina v13 resta.
const SRC_DEAD_TTL = 5 * 60 * 1000;
const srcDeadMap = new Map();      // slug|prov -> until
const SRC_DEAD_PATTERNS = {
  ntv:   /channel temporarily unavailable|upstream 5\d\d|ntv api 5\d\d|temporarily banned|coda switch|pausa ban/i,
  scz:   /site access required|rate-limitato|scz playback HTTP 40[013]/i,
  vavoo: /nessun backend italiano/i,
  daddy: /player 2 daddy non trovato|playlist KO dopo/i,
  s4u:   /nessun feed|nessuna base ha servito|feed Sports4U HTTP 403|ponte s4u ERRORE/i
};
function srcDeadVerdict(prov,msg) {
  const re=SRC_DEAD_PATTERNS[prov];
  return !!re && re.test(String(msg||''));
}
function markSrcDead(slug,prov) {
  if (!slug||!prov) return;
  srcDeadMap.set(slug+'|'+prov,Date.now()+SRC_DEAD_TTL);
  segStat.srcFallback=(segStat.srcFallback||0);
  log('FONTE MORTA '+slug+'|'+prov+' (pausa '+(SRC_DEAD_TTL/60000)+'min: fallback su provider alternativo)');
  if (srcDeadMap.size>300) srcDeadMap.delete(srcDeadMap.keys().next().value);
}
function srcDeadHit(slug,prov) {
  if (!slug||!prov) return false;
  const u=srcDeadMap.get(slug+'|'+prov);
  if (!u) return false;
  if (Date.now()>=u) { srcDeadMap.delete(slug+'|'+prov); return false; }
  return true;
}
function srcDeadReport() {
  const now=Date.now(); const out=[];
  for (const [k,u] of srcDeadMap) if (u>now) out.push(k+' ('+Math.ceil((u-now)/1000)+'s)');
  return out.join(', ');
}

// v18.0: REFRESH PROATTIVO playlist vavoo in background. Il CDN sunshine
// impiega 2-6s (picchi 21s) a servire la playlist: se il player aspetta in
// linea ad ogni poll, con finestra a 3 segmenti muore di fame. Qui, dopo ogni
// serve, si lancia in background un refresh ogni 3.5s per canale attivo: la
// cache resta giovane (<=4.5s), il poll del player e' un hit immediato e il
// carico upstream resta quello di uno spettatore vero (una fetch per ciclo).
const vavooBgAt = new Map();   // slug -> ultimo refresh bg
function scheduleVavooRefresh(c, url) {
  try {
    const now=Date.now();
    const last=vavooBgAt.get(c.slug)||0;
    if (now-last<3500) return;
    vavooBgAt.set(c.slug,now);
    if (vavooBgAt.size>200) vavooBgAt.delete(vavooBgAt.keys().next().value);
    const key='vavoo|'+c.slug;
    bg(async()=>{
      try {
        const r=await fetchPlaylistSmart(url,vavooHeaders({'User-Agent':'VAVOO/1.0'}),8000);
        const txt=r.ok?await r.text():'';
        if (txt.indexOf('#EXTM3U')>=0) plFetchCache.set(key,{t:Date.now(),txt,inflight:null});
      } catch (e) {}
    });
  } catch (e) {}
}

// --- ROTTA /live -----------------------------------------------------------
async function live(u,P,env,legacy) {
  countReq('live');
  // v14.1: AUTO-WARM RIMOSSO da /live. Era partito a ogni nuovo isolate e
  // teneva occupate connessioni e subrequest per 30-45s (ntv in timeout a 10s
  // per canale) proprio mentre il player aspettava la playlist scz: l'avvio
  // passava da 0,3-2,5s a 10-12s. Restano il cron /cron e il /warm manuale.
  const t0Live=Date.now();
  const nowMs=Date.now();
  if (nowMs-lastCleanupLive>CLEANUP_THROTTLE_LIVE_MS && SUB_BUDGET>10) {
    lastCleanupLive=nowMs;
    cleanupStaleState(true);
  }
  const q=u.searchParams.get('ch')||u.searchParams.get('c')||'';
  if (!q) return R('uso: /live?ch=<slug>\n\n'+elencoCanali(),200,TXT());
  const c=findCh(q);
  if (!c) return R('ERRORE 404: canale non mappato: "'+q+'"\n\n'+elencoCanali(),404,TXT());
  const wide=u.searchParams.get('w')==='1';
  const strict264=u.searchParams.get("strict264")==="1";
  const dParam=parseInt(u.searchParams.get('d')||'0',10);
  const forceSegs=(dParam>=1&&dParam<=8)?dParam:0;
  const prefParam=legacy||u.searchParams.get('p')||'';
  const prefList=prefParam?prefParam.split(',').map(s=>s.trim().toLowerCase()).filter(Boolean):[];
  const allProvs=['scz','s4u','ntv','vavoo','daddy'];
  const hasId=p => (p==='scz'?!!(c.scz||c.sczb):p==='s4u'?!!c.s4u:p==='ntv'?!!c.ntv:p==='daddy'?!!c.daddy:!!(c.vv||c.vavoo||c.vid6||c.vid7));
  // v13.0: NESSUNA CASCATA. Ogni canale ha UN provider fisso (c.prov).
  // ?p= puo' solo scegliere UN provider gia' mappato del canale; se non e'
  // mappato -> errore 503. Mai fallback silenzioso su altri provider.
  let chosen='';
  if (prefList.length) {
    if (prefList.length>1) return R('ERRORE 503: v13 = un solo provider per canale (?p= singolo). Specificati: '+prefList.join(','),503,TXT());
    if (!hasId(prefList[0])) return R('ERRORE 503: provider '+prefList[0].toUpperCase()+' non mappato per '+c.name+' (indipendenza canale-provider: nessun fallback)',503,TXT());
    chosen=prefList[0];
  } else {
    chosen=c.prov||'';
    if (!chosen) return R('ERRORE 503: canale '+c.name+' senza provider fisso (campo prov assente) - usa ?p=<provider mappato>',503,TXT());
    if (!hasId(chosen)) return R('ERRORE 503: provider fisso '+chosen.toUpperCase()+' non mappato per '+c.name,503,TXT());
  }

  // v13.0: stanza SEMPRE esclusiva (cascata rimossa: "i provider e i canali
  // devono essere indipendenti"). v18: provider scelto + fallback SOLO su
  // morte dichiarata della fonte (v. tryList nel loop).
  const winKey=c.slug+'|'+chosen+'|'+forceSegs+'|'+(wide?1:0)+'|'+(strict264?1:0);
  const ckOf=prov=>c.slug+':'+prov+':'+forceSegs+':'+(wide?1:0)+':'+(strict264?1:0);
  const lw=lastWin.get(winKey);
  // Attiva stanza: disattiva altre stanze per questo slug, reset CB/freeze
  activateRoom(c.slug, chosen);
  // v18.0: tryOrder rimosso (assorbito da tryList nel loop qui sotto, che si
  // estende SOLO su morte dichiarata della fonte: v. commento al loop).

  const baseCtx={ P, ch:c.slug, wide, forceSegs, strict264, winKey };

  // v17.0: playlist servita dal PONTE: (a) TRIM della finestra (daddy/ntv 3
  // segmenti, s4u 4: il ponte passa la finestra intera della CDN e il player
  // partiva fino a 6+ segmenti dietro il live) e EXT-X-START NEGATIVO = live
  // edge (RFC 8216: offset 0/positivo = inizio playlist = segmento PIU' VECCHIO),
  // (b) copia in plCache con chiave del canale -> serve-fresco (<=1.2s) e
  // graceful-retry funzionano anche per i provider via ponte.
  // v18.0: 2->3 segmenti: +50% runway (EXT-X-START resta sul live edge, il
  // delay NON cambia; il player ha solo piu' margine sui singhiozzi).
  function bridgeServe(ck,txt) {
    const out=bridgeTrimPl(txt, chosen==='s4u'?4:3);
    plCacheSet(ck,out);
    lastWin.set(winKey,{prov:chosen,t:Date.now()});
    return R(out,200,HLS_NO_CACHE());
  }

  const provs={
    // v12.1: PROVIDER SCZ (ScoreZone / CNCverse). Variante ?sq=fhd|hd,
    // rotazione scz->sczb su errore. Segmenti richiedono Origin/Referer
    // scorezonetv.cv (aggiunti dal proxy /seg via ctx ref+origin).
    scz: async (ctxIn) => {
      if (!c.scz && !c.sczb) return null;
      // v18.0: fonte chiusa (403 'Site access required'): fail immediato,
      // niente 2-8s di retry inutili ad ogni poll. Il fallback fonte-morta
      // (se il canale ha alternative) serve quelle.
      if (Date.now()<sczDeadUntil) { whyMsg='scz Site access required (fonte morta)'; return null; }
      const selq=((u.searchParams.get('sq')||'').toLowerCase());
      const ids=[];
      if (selq==='hd') { if (c.sczb) ids.push(c.sczb); if (c.scz) ids.push(c.scz); }
      else {
        if (c.scz) ids.push(c.scz); if (c.sczb) ids.push(c.sczb);
        // v12.3: playlist OK ma segmenti KO (seg-fail accumulati): la variante
        // HD sopravvive spesso quando il FHD muore (visto su Zona DAZN: seg 504
        // con playlist valida). Rotazione su SEG-FAIL, non solo su fetch-fail.
        if (c.sczb && segFailCount(c.slug,'scz')>=SEGFAIL_EARLY) {
          ids.length=0; ids.push(c.sczb); if (c.scz) ids.push(c.scz);
          log('scz '+c.slug+' seg-fail: variante HD provata prima');
        }
      }
      const idsAll=ids.slice();
      for (const id of ids) {
        try {
          const e=await sczPlayback(id);
          const txt=await fetchUpstreamPl('scz|'+c.slug,e.url,sczHeaders({'Accept':'*/*'}),14000);
          sczStat.ok++;
          log('scz '+c.slug+' variante '+(id===c.scz?'fhd':'hd')+' OK');
          return await emitPlaylist(ckOf('scz'),c.slug,'scz',txt,e.url,
            Object.assign({},baseCtx,ctxIn||{},{prov:'scz',ref:SCZ_REF,origin:SCZ_ORIGIN}));
        } catch (e) {
          sczInvalidate(id);
          sczStat.rotate++;
          whyMsg='scz '+(id===c.scz?'fhd':'hd')+': '+(e&&e.message);
          log('scz '+c.slug+' variante '+(id===c.scz?'fhd':'hd')+' fallita ('+(e&&e.message)+'), ruoto');
          cbRecordFail(c.slug,'scz');
        }
      }
      // v13.1: ULTIMO tentativo stesso provider: token playback RINNOVATO e
      // nuova fetch. I 502/403/abort della CDN scz sono spesso transitori e il
      // token rinnovato atterra su un backend diverso (visto dal vivo: rsi-la-1,
      // mediaset-extra falliti a nord e OK al secondo giro). NON e' cascata:
      // resta il provider fisso scz del canale.
      if (idsAll.length) {
        const id=idsAll[0];
        try {
          sczInvalidate(id);
          const e=await sczPlayback(id);
          const txt=await fetchUpstreamPl('scz|'+c.slug,e.url,sczHeaders({'Accept':'*/*'}),14000);
          sczStat.ok++;
          log('scz '+c.slug+' retry token nuovo OK (stesso provider)');
          return await emitPlaylist(ckOf('scz'),c.slug,'scz',txt,e.url,
            Object.assign({},baseCtx,ctxIn||{},{prov:'scz',ref:SCZ_REF,origin:SCZ_ORIGIN}));
        } catch (e2) {
          sczInvalidate(id);
          whyMsg='scz retry: '+(e2&&e2.message);
          log('scz '+c.slug+' retry token nuovo fallito ('+(e2&&e2.message)+')');
          cbRecordFail(c.slug,'scz');
        }
      }
      return null;
    },
    // v12.1: PROVIDER S4U (Sports4U). Feed ?sf=N, gate PoW via s4uEarn
    // (v13.1: clearance GLOBALE per isolate), ticket watch ttl 150s.
    // Referer = pagina play.
    s4u: async (ctxIn) => {
      if (!c.s4u) return null;
      // v14.7: PONTE a IP fisso. Se configurato, il ponte fa gate + watch +
      // playlist + segmenti sempre dallo stesso IP; la playlist che torna ha
      // gia' i segmenti puntati al ponte (nessun /seg del worker per s4u).
      // v14.21: pool di ponti (virgola), SWR 8s, retry a freddo e cooldown.
      const s4uBridges=s4uBridgePool(env);
      if (s4uBridges.length) {
        // v18.0: se sports4u ha bannato l'IP del ponte ('feed Sports4U HTTP
        // 403', verificato 20/12/2026: l'API risponde 403 da Hostless e 200 da
        // altre IP) il ponte viene saltato per 10 minuti e si va DIRETTI.
        const s4uPonteBannato=Date.now()<s4uBridgeDeadUntil;
        if (!s4uPonteBannato) {
        const sfN=parseInt(u.searchParams.get('sf')||'0',10)||0;
        const bridgeTok=(env&&env.BRIDGE_TOKEN)?('&k='+encodeURIComponent(env.BRIDGE_TOKEN)):'';
        const qs='p=s4u&ch='+encodeURIComponent(c.s4u)+(sfN?'&sf='+sfN:'')+bridgeTok;
        for (const base of s4uBridges) {
          if (bridgeCooling(base)) { log('s4u '+c.slug+' ponte '+bridgeHostOf(base)+' in cooldown, salto'); continue; }
          try {
            const txt=await bridgePlaylistSwr(base,qs,S4U_UA,25000,'ponte|s4u|'+c.slug+'|'+sfN);
            bridgeNote(base,true);
            log('s4u '+c.slug+' playlist dal ponte '+bridgeHostOf(base));
            return bridgeServe(ckOf('s4u'),txt);
          } catch (e) {
            if (e&&e.ponteAlive) {
              // v14.23: ponte VIVO, canale KO alla fonte: NON avvelenare il pool
              bridgeNote(base,true);
              // v18.0: sports4u irraggiungibile dal ponte (feed 403 = IP
              // bannato, 'aborted due to timeout' = bannato con hang): memo
              // 10min sul ponte s4u + firma fonte-morta per il fallback.
              if (/feed .*HTTP 403|aborted due to timeout/i.test(String(e&&e.message))) {
                s4uBridgeDeadUntil=Date.now()+S4U_BRIDGE_DEAD_TTL;
                whyMsg='s4u ponte: sports4u irraggiungibile dal ponte ('+String(e&&e.message).slice(0,70)+')';
                log('s4u '+c.slug+': IP del ponte bannato da sports4u, pausa ponte '+(S4U_BRIDGE_DEAD_TTL/60000)+'min');
                break;
              }
              whyMsg='s4u '+c.slug+' fonte KO: '+(e&&e.message);
              log('s4u '+c.slug+' canale KO alla fonte via ponte ('+(e&&e.message)+')');
            } else {
              bridgeNote(base,false);
              whyMsg='s4u ponte '+bridgeHostOf(base)+': '+(e&&e.message);
              log('s4u '+c.slug+' ponte '+bridgeHostOf(base)+' fallito ('+(e&&e.message)+')');
            }
          }
        }
        if (!whyMsg) whyMsg='s4u ponte: tutti in cooldown o falliti';
        cbRecordFail(c.slug,'s4u');
        }
        // v18.0: il ponte non ha servito (IP bannato, in cooldown o giu').
        // Se il canale ha ALTRI provider mappati NON si bruciano 30-60s nella
        // catena diretta (il gate PoW di sports4u e' lento e a rischio
        // anti-burst): si torna null e il fallback di live() serve il canale
        // dall'alternativa in pochi secondi. La catena DIRETTA resta per i
        // canali senza alternative (nessuno oggi: ogni canale s4u ha daddy).
        const s4uHasAlts=!!(c.daddy||c.ntv||c.vv||c.vavoo||c.vid6||c.vid7||c.scz||c.sczb);
        if (s4uHasAlts) {
          log('s4u '+c.slug+' ponte KO e canale con alternative: passo al fallback di /live');
          return null;
        }
        log('s4u '+c.slug+' ponte non disponibile: provo DIRETTO dal worker');
      }
      if (s4uBlocked()) { log('s4u '+c.slug+' saltato: blocco anti-burst attivo'); return null; }
      try {
        const feeds=await s4uStreams(c.s4u);
        if (!feeds||!feeds.length) { cbRecordFail(c.slug,'s4u'); return null; }
        const sfN=parseInt(u.searchParams.get('sf')||'0',10)||0;
        let feed=(sfN>=1&&sfN<=feeds.length)?feeds[sfN-1]:feeds[0];
        // v12.3: senza ?sf= preferisci il feed H264 sano: feeds[0] puo' essere
        // HEVC e su TV senza supporto HEVC = schermo nero senza errore.
        if (!sfN) {
          const h264=feeds.find(f=>!f.hevc&&(!f.health||!/bad/i.test(f.health)));
          if (h264&&h264!==feed) { log('s4u '+c.slug+' feed h264 preferito: '+h264.streamId); feed=h264; }
        }
        const playRef=S4U_BASE+'/play/channel/'+encodeURIComponent(c.s4u)+'?copy='+encodeURIComponent(feed.streamId);
        // v12.2: streamUrl a volte RELATIVO (/p/<ticket>/<ref>/live.m3u8):
        // prova le basi candidate; la prima che serve #EXTM3U vince e viene
        // ricordata (s4uRelBase) per le chiamate successive.
        // v13.1: max S4U_PL_MAX_BASES tentativi, timeout 12s per base,
        // ordine [cached, edge round-robin, sports4u.st per ultima].
        // v14.5: se l'edge risponde 410 'the provider ended this channel' si
        // prende un biglietto nuovo (altro edge) e si riprova, fino a 3 volte.
        let lastE=null;
        for (let t=0;t<2;t++) {
          // v13.1: watch con retry 401 (drop+re-earn+retry, come il browser)
          const tk = t===0 ? await s4uWatchGate(feed.ref,playRef) : await s4uFreshTicket(feed.ref,playRef,true);
          const absList=s4uAbsUrls(tk.url);
          if (absList[0]!==tk.url) s4uStat.rel++;
          const maxTry=Math.min(absList.length,S4U_PL_MAX_BASES);
          let retryTicket=false;
          for (let i=0;i<maxTry;i++) {
            try {
              const txt=await fetchUpstreamPl('s4u|'+c.slug,absList[i],s4uEdgeHeaders(playRef),S4U_T_PL);
              if (absList[i]!==tk.url) {
                s4uStat.relOk++;
                s4uRelBase.host=absList[i].replace(/^(https?:\/\/[^\/]+).*$/i,'$1');
                s4uRelBase.t=Date.now();
              }
              log('s4u '+c.slug+' feed '+feed.streamId+' '+(feed.quality||'')+' OK'+(absList[i]!==tk.url?' (rel->'+absList[i].slice(0,44)+')':''));
              return await emitPlaylist(ckOf('s4u'),c.slug,'s4u',txt,absList[i],
                Object.assign({},baseCtx,ctxIn||{},{prov:'s4u',ref:playRef,origin:S4U_BASE}));
            } catch (e) {
              lastE=e;
              const msg=String(e && e.message);
              // v14.4: 403 = base/biglietto sbagliato (edge diverso da quello
              // del watch): si prova la base successiva, NIENTE pausa 90s.
              if (/upstream 429/.test(msg)) {
                s4uNoteBlock();
                log('s4u '+c.slug+' base '+absList[i].slice(0,40)+' 429: pausa 90s');
                break;
              }
              if (/upstream 403/.test(msg)) {
                log('s4u '+c.slug+' base '+absList[i].slice(0,40)+' 403 (base sbagliata), provo prossima');
              }
              if (/upstream 410/.test(msg)) {
                retryTicket=true;
                log('s4u '+c.slug+' 410 provider ended su '+absList[i].slice(0,40)+': nuovo biglietto');
                break;
              }
              if (i<maxTry-1) log('s4u '+c.slug+' base '+absList[i].slice(0,44)+' KO ('+msg+'), provo prossima');
            }
          }
          if (!retryTicket) break;
        }
        throw (lastE||new Error('s4u nessuna base ha servito la playlist'));
      } catch (e) {
        whyMsg='s4u: '+(e&&e.message);
        log('s4u '+c.slug+' fallito ('+(e&&e.message)+')');
        cbRecordFail(c.slug,'s4u');
        return null;
      }
    },
    vavoo: async (ctxIn) => {
      if (!c.vv&&!c.vavoo&&!c.vid6&&!c.vid7) return null;
      if (segFailCount(c.slug,'vavoo')>=SEGFAIL_MAX) {
        vavooFlip(c.slug); clearSegFails(c.slug,'vavoo');
      } else if (segFailCount(c.slug,'vavoo')>=SEGFAIL_EARLY) {
        const ent=vavooURLCache.get(c.slug);
        if (ent&&ent.exp-Date.now()<40000) vavooURLCache.delete(c.slug);
      }
      // v16.0: fail-fast. Fonte vavoo TUTTA morta (nessun backend risponde):
      // le richieste successive falliscono subito (503 in millisecondi)
      // invece di rifare la catena da 15-20s. Pausa breve: i backend flappano.
      const dUntil=vavooDeadMap.get(c.slug);
      if (dUntil&&Date.now()<dUntil) { log('vavoo '+c.slug+' fonte morta (pausa '+Math.ceil((dUntil-Date.now())/1000)+'s)'); return null; }
      // v16.0: catena a tentativi con GUARDIA LINGUA/CODEC. Ogni round =
      // resolve (cache o 302 play3 nuovo) + fetch playlist + prova segmento.
      // Backend con audio sicuramente STRANIERO o H265 -> respinto, si riparte
      // con un token nuovo (altro backend). Se TUTTI i backend sono stranieri
      // -> 503 pulito (meglio l'entrata Daddy del canale che l'audio tedesco):
      // /vlang mostra l'esito delle verifiche per ogni canale.
      const fetchPl=async (kPre) => {
        const vu=await vavooResolveCh(c);
        if (!vu) return null;
        if (!/\.m3u8(\?|$)/i.test(vu)) return {redir:vu};
        const key=kPre+'|'+c.slug;
        const cands=vavooCdnVariants(vu);
        // v18.0: cache fresca servita SUBITO (vavoo 4.5s: il refresh in
        // background la tiene giovane, il poll del player diventa istantaneo).
        const e0=plFetchCache.get(key);
        if (e0&&e0.txt&&Date.now()-e0.t<VAVOO_PL_FRESH_MS) return {txt:e0.txt,used:cands[0]};
        // v18.0: RACE parallelo sugli host CDN sunshine: il primo #EXTM3U
        // vince (il CDN singolo risponde in 2-6s, spesso 8-21s: mediana /live
        // v17 = 5.2s). Il vincitore va in plFetchCache per i poll successivi.
        const tryOne=async(cand)=>{
          const r=await fetchPlaylistSmart(cand,vavooHeaders({'User-Agent':'VAVOO/1.0'}),8000);
          const txt=r.ok?await r.text():'';
          if (txt.indexOf('#EXTM3U')>=0) { vavooLearnCdnHost(cand); return {txt,used:cand}; }
          throw new Error('vavoo CDN HTTP '+r.status);
        };
        try {
          const got=await (cands.length>1?Promise.any(cands.map(tryOne)):tryOne(cands[0]));
          plFetchCache.set(key,{t:Date.now(),txt:got.txt,inflight:null});
          plStaleAt.delete(key);
          return got;
        } catch (e2) { return null; }
      };
      const t0v=Date.now();
      for (let round=0; round<=VAVOO_LANG_FLIPS; round++) {
        if (round>0 && Date.now()-t0v>12000) break;   // v16: budget flip
        let got=null;
        try { got=await fetchPl(round===0?'vavoo':('vavoo'+round)); } catch (e) {}
        if (got&&got.redir) return R('redirect vavoo',302,{Location:got.redir,...CORS()});
        if (!got) { vavooURLCache.delete(c.slug); continue; }  // backend morto: token nuovo al round dopo
        const g=await vavooLangGuard(c.slug,got.txt,got.used);
        if (!g) {
          noteVavooHostResult(true);
          scheduleVavooRefresh(c,got.used);
          return await emitPlaylist(ckOf('vavoo'),c.slug,'vavoo',got.txt,got.used,
            Object.assign({},baseCtx,ctxIn||{},{prov:'vavoo',ref:'https://vavoo.to/',origin:'https://vavoo.to'}));
        }
        // backend respinto (audio straniero / H265): il prossimo round prende
        // un 302 play3 NUOVO (spesso un backend diverso con audio italiano)
        log('vavoo '+c.slug+' backend respinto ('+g.reason+'), flip '+(round+1)+'/'+VAVOO_LANG_FLIPS);
        vavooURLCache.delete(c.slug);
        // v16.0: blacklista QUESTO backend (chiave stabile host+hash-flusso):
        // la catena di resolve saltera' questo backend e passera' al candidato
        // successivo (altro id / altro backend, lingua diversa)
        const bk2=vavooBadKey(String(got.used));
        if (vavooBadUrls.size>200) vavooBadUrls.delete(vavooBadUrls.keys().next().value);
        vavooBadUrls.set(bk2,{t:Date.now()});
        if (Date.now()-t0v>12000) break;   // v16: budget flip (non oltremeta' deadline /live)
      }
      // v16.0: nessun backend italiano (o tutti morti): 503 pulito + fail-fast.
      // Il player ha le entrate Daddy/NTV del canale: l'audio straniero NON si serve.
      const vl=vavooLangLast.get(c.slug);
      whyMsg='vavoo '+c.slug+': nessun backend italiano (audio '+(vl?vl.langs:'?')+')';
      log('vavoo '+c.slug+' nessun backend italiano (audio '+(vl?vl.langs:'?')+')');
      noteVavooHostResult(false);
      vavooURLCache.delete(c.slug); cbRecordFail(c.slug,'vavoo');
      vavooDeadMap.set(c.slug,Date.now()+20000);   // v18: fail-fast 20s (era 45s: i backend flappano, si riprova prima)
      return null;
    },
    ntv: async (ctxIn) => {
      if (!c.ntv) return null;
      // v14.22: NTV via ponte a IP fisso se configurato (NTV_BRIDGE). L'API NTV
      // conta gli switch canale per IP e banna ('too many channel switches'):
      // dal ponte gli switch sono pochissimi (cache 30' + single-flight) e
      // l'IP e' sempre lo stesso. La playlist che torna ha i segmenti gia'
      // DIRETTI su chunk.tvnow247.today (il token nell'URL li autorizza: niente
      // referer, niente IP fisso), quindi zero carico extra sul ponte.
      const ntvBridges=ntvBridgePool(env);
      if (ntvBridges.length) {
        const bridgeTok=(env&&env.BRIDGE_TOKEN)?('&k='+encodeURIComponent(env.BRIDGE_TOKEN)):'';
        const qs='p=ntv&ch='+encodeURIComponent(c.ntv)+bridgeTok;
        for (const base of ntvBridges) {
          if (bridgeCooling(base)) { log('ntv '+c.slug+' ponte '+bridgeHostOf(base)+' in cooldown, salto'); continue; }
          try {
            const txt=await bridgePlaylistSwr(base,qs,uaFor(c.slug+'|ntv'),22000,'ponte|ntv|'+c.ntv);
            bridgeNote(base,true);
            log('ntv '+c.slug+' playlist dal ponte '+bridgeHostOf(base));
            return bridgeServe(ckOf('ntv'),txt);
          } catch (e) {
            if (e&&e.ponteAlive) {
              // v14.23: ponte VIVO, canale KO alla fonte (o ban NTV lato API):
              // NON avvelenare il pool
              bridgeNote(base,true);
              whyMsg='ntv '+c.slug+' fonte KO: '+(e&&e.message);
              log('ntv '+c.slug+' canale KO alla fonte via ponte ('+(e&&e.message)+')');
              // v15.0: PONTE IN BAN NTV ('too many channel switches' cumulativi
              // sull'IP Hostless, ban ripetuti in loop). NTV resta NTV: si prova
              // la catena DIRETTA dal worker (IP di uscita Cloudflare, contatore
              // switch separato, cache token Worker 15 min). Niente cambio provider.
              if (/pausa ban|temporarily banned|coda switch/.test(String(e&&e.message))) {
                try {
                  const pl=await ntvPlaylist(c.ntv,c.slug);
                  bridgeNote(base,true);
                  log('ntv '+c.slug+' ponte in ban: risolto DIRETTO dal worker');
                  return await emitPlaylist(ckOf('ntv'),c.slug,'ntv',pl.txt,pl.base,
                    Object.assign({},baseCtx,ctxIn||{},{prov:'ntv',ref:pl.ref,origin:''}));
                } catch (e2) {
                  whyMsg='ntv '+c.slug+' diretto (ponte in ban): '+(e2&&e2.message);
                  log('ntv '+c.slug+' diretto fallito ('+(e2&&e2.message)+')');
                }
              }
            } else {
              bridgeNote(base,false);
              whyMsg='ntv ponte '+bridgeHostOf(base)+': '+(e&&e.message);
              log('ntv '+c.slug+' ponte '+bridgeHostOf(base)+' fallito ('+(e&&e.message)+')');
            }
          }
        }
        if (!whyMsg) whyMsg='ntv ponte: tutti in cooldown o falliti';
        cbRecordFail(c.slug,'ntv');
        return null;
      }
      const pl=await ntvPlaylist(c.ntv,c.slug);
      return await emitPlaylist(ckOf('ntv'),c.slug,'ntv',pl.txt,pl.base,
        Object.assign({},baseCtx,ctxIn||{},{prov:'ntv',ref:pl.ref,origin:''}));
    },
    daddy: async (ctxIn) => {
      if (!c.daddy) return null;
      // v14.22: DADDY E' DADDY. Via il fallback incrociato ntv e il fastpath
      // hdm1: solo player 2 (ponte a IP fisso se configurato, catena diretta
      // altrimenti). Provider KO -> 503 pulito, mai cambio provider.
      // v14.21: pool di ponti (virgola), SWR 8s, retry a freddo e cooldown.
      const daddBridges = daddyBridgePool(env);
      if (daddBridges.length) {
        const bridgeTok=(env&&env.BRIDGE_TOKEN)?('&k='+encodeURIComponent(env.BRIDGE_TOKEN)):'';
        const qs='p=daddy&ch='+encodeURIComponent(c.daddy)+bridgeTok;
        for (const base of daddBridges) {
          if (bridgeCooling(base)) { log('daddy '+c.slug+' ponte '+bridgeHostOf(base)+' in cooldown, salto'); continue; }
          try {
            const txt=await bridgePlaylistSwr(base,qs,uaFor(c.slug+'|daddy'),25000,'ponte|daddy|'+c.daddy);
            bridgeNote(base,true);
            log('daddy '+c.slug+' playlist dal ponte '+bridgeHostOf(base));
            return bridgeServe(ckOf('daddy'),txt);
          } catch (e) {
            if (e&&e.ponteAlive) {
              // v14.23: ponte VIVO, canale KO alla fonte: NON avvelenare il pool
              bridgeNote(base,true);
              whyMsg='daddy '+c.slug+' fonte KO: '+(e&&e.message);
              log('daddy '+c.slug+' canale KO alla fonte via ponte ('+(e&&e.message)+')');
            } else {
              bridgeNote(base,false);
              whyMsg='daddy ponte '+bridgeHostOf(base)+': '+(e&&e.message);
              log('daddy '+c.slug+' ponte '+bridgeHostOf(base)+' fallito ('+(e&&e.message)+')');
            }
          }
        }
        if (!whyMsg) whyMsg='daddy ponte: tutti in cooldown o falliti';
        cbRecordFail(c.slug,'daddy');
        // v18.0: il ponte NON ha servito (giu', in cooldown o canale KO):
        // si prova la catena DIRETTA player 2 qui sotto invece di restituire
        // subito 503 (best-effort: il token ?s= e' IP-affine, ma un canale
        // che parte e' meglio di uno schermo di caricamento).
        log('daddy '+c.slug+' ponte non disponibile: provo catena diretta');
      }
      // senza ponte: catena diretta player 2 (nota: l'IP di uscita Cloudflare
      // ruota tra le colocation e il token ?s= e' IP-affine, quindi questa via
      // e' best-effort; il ponte e' la configurazione consigliata)
      let du=await daddyResolve(c.daddy,c.slug);
      let dr=daddyRefOf(c.daddy);
      let txt=null;
      if (du&&/\.m3u8/i.test(du)) {
        try { txt=await fetchUpstreamPl('daddy|'+c.daddy,du,getBrowserHeaders(dr.ref,c.slug+'|daddy'),8000); }
        catch (e) { log('daddy '+c.slug+' playlist err: '+(e&&e.message)); }
        if (!txt||txt.indexOf('#EXTM3U')<0) {
          const ent=daddyCache.get(c.daddy);
          if (ent&&ent.alt&&ent.alt.url&&ent.alt.url!==du) {
            const a=ent.alt;
            daddyCache.set(c.daddy,{url:a.url,ref:a.ref,origin:a.origin,idx:a.idx,ms:a.ms,alt:null,exp:Date.now()+DADDY_WATCH_TTL,probeAt:0});
            try {
              const t2=await fetchUpstreamPl('daddy|'+c.daddy+'|alt',a.url,getBrowserHeaders(a.ref,c.slug+'|daddy'),8000);
              if (t2&&t2.indexOf('#EXTM3U')>=0) {
                txt=t2; du=a.url; dr=daddyRefOf(c.daddy);
                log('daddy '+c.slug+' passato al player '+(a.idx+1));
              }
            } catch (e) { log('daddy '+c.slug+' riserva err: '+(e&&e.message)); }
          }
        }
      }
      if (!du||!txt||txt.indexOf('#EXTM3U')<0) {
        daddyCache.delete(c.daddy);
        // v18.0: whyMsg con firma 'playlist KO dopo' = la catena diretta non ha
        // servito: se il canale ha alternative (vavoo/ntv), il fallback le usa
        // invece di lasciare lo schermo di caricamento.
        whyMsg='daddy '+c.slug+' playlist KO dopo (catena diretta)';
        cbRecordFail(c.slug,'daddy'); return null;
      }
      const pchk=parseMediaPl(txt);
      if (!pchk.isMaster&&pchk.segs.length) {
        checkFreshOrThrow(c.slug+'|daddy',pchk.upSeq,pchk.upTarget,'daddy',c.slug,(pchk.segs[pchk.segs.length-1]||{}).url,
          plStaleAt.has('daddy|'+c.daddy)&&Date.now()-plStaleAt.get('daddy|'+c.daddy)<2000);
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
  // v17.0: FRESHEZZA ASSOLUTA. La cache serve SOLO una playlist appena riscritta
  // (<=1.2s): ogni secondo di playlist stantia e' un secondo di delay che il
  // player si porta dietro per tutto il collegamento (il FAST-ZAP v16 serviva
  // fino a 30s di eta' = ingresso fino a 30s dietro il live). Oltre la finestra
  // la richiesta rivalida IN LINEA il provider: con il single-flight (playlist
  // upstream e ponte) N player generano UNA sola fetch per ciclo, identico a
  // uno spettatore vero. Il cambio canale resta istantaneo dal secondo accesso.
  // ?nf=1 salta la cache fresca (diagnostica).
  if (!u.searchParams.get('nf')) {
    const ent0=plCache.get(ckOf(chosen));
    if (ent0&&Date.now()-ent0.t<PL_FRESH_SERVE_MS) {
      segStat.freshServe++;
      return R(ent0.txt,200,HLS_NO_CACHE());
    }
  }

  // v10.41: prewarm SOLO se non c'e' vincitore recente (mai durante il play)
  // v13.0: solo il provider FISSO del canale; MAI su scz/s4u (rate limit /
  // anti-burst: il prefetch bg alimenta i blocchi upstream).
  if (!lw && chosen!=='scz' && chosen!=='s4u' && chosen!=='daddy') {
    const k=cbKey(c.slug,chosen);
    const st=plState.get(k);
    const needsWarm=!st||Date.now()-st.t>1500;
    if (needsWarm&&SUB_BUDGET>5) {
      bg(async()=>{ try { const fn=provs[chosen]; if (fn) await fn({warm:true}); } catch (e) {} });
    }
  }

  // v10.46: stanza esclusiva non ha bisogno di awaitFirst (nessun fallback che aspetta)
  const awaitFirst=false;

  let lastErr='nessun provider provato';
  let firstErrObj=null;
  let whyMsg='';   // v13.2: ultima causa reale di KO (esce nel 503)
  // v18.0: FALLBACK SOLO SU MORTE DICHIARATA DELLA FONTE. tryList parte col
  // provider scelto (?p= o c.prov). Se la FONTE dichiara il canale morto
  // ('channel temporarily unavailable' NTV, 'Site access required' SCZ,
  // 'nessun backend italiano' VAVOO, 'player 2 non trovato' DADDY) la si
  // memoizza 5 min e si aggiungono in coda gli ALTRI provider mappati del
  // canale, dal piu' sano (daddy 26/26 nel censimento 20/12/2026, poi
  // vavoo, ntv, s4u, scz). I guasti transitori (timeout, 429, 502, ponte
  // addormentato) NON estendono la lista: v13 resta.
  const ALT_ORDER=['daddy','vavoo','ntv','s4u','scz'];
  const extendTryList=(prov)=>{
    for (const ap of ALT_ORDER)
      if (ap!==prov && !tryList.includes(ap) && hasId(ap)) tryList.push(ap);
  };
  const tryList=[chosen];
  for (let ti=0; ti<tryList.length; ti++) {
    const prov=tryList[ti];
    if (ti>0) {
      segStat.srcFallback=(segStat.srcFallback||0)+1;
      log('FALLBACK '+c.slug+': '+prov+' (fonte '+tryList[0]+' morta)');
    }
    // v18.0: fonte gia' dichiarata morta in un poll precedente (memo 5 min):
    // salto immediato, si va dritti al provider alternativo.
    if (srcDeadHit(c.slug,prov)) {
      lastErr=prov+' fonte morta (memo)';
      roomRecordFail(c.slug,prov);
      extendTryList(prov);
      continue;
    }
    // v13.1: budget/deadline per provider (s4u: 65/70s, altri: 28/30s)
    // v13.2: scz 45/50s (CDN lenta ma viva)
    const isS4U=(prov==='s4u');
    const isScz=(prov==='scz');
    const provDeadline=isS4U?LIVE_DEADLINE_S4U:(isScz?LIVE_DEADLINE_SCZ:LIVE_DEADLINE_MS);
    const provTimeout=isS4U?PROV_TIMEOUT_S4U:(isScz?PROV_TIMEOUT_SCZ:PROV_TIMEOUT_MS);
    const remaining=provDeadline-(Date.now()-t0Live);
    if (remaining<3000) break;
    try {
      const res=await withTimeout(provs[prov]({}),Math.min(provTimeout,remaining),prov+' timeout');
      if (res) { srcDeadMap.delete(c.slug+'|'+prov); return res; }
      lastErr=whyMsg||(prov+': null');
      roomRecordFail(c.slug,prov);
      if (srcDeadVerdict(prov,lastErr)) { markSrcDead(c.slug,prov); extendTryList(prov); }
    } catch (e) {
      const msg=e&&e.message?e.message:String(e);
      lastErr=prov+': '+msg;
      roomRecordFail(c.slug,prov);
      if (!firstErrObj&&/FREEZE/i.test(msg)) firstErrObj=msg;
      if (msg.indexOf('timeout')>=0) cbRecordFail(c.slug,prov);
      if (srcDeadVerdict(prov,msg)) { markSrcDead(c.slug,prov); extendTryList(prov); }
    }
  }

  // v10.42: graceful retry (v13: solo il provider FISSO del canale) - se il
  // provider e' KO ma ha servito di recente, ri-servi la SUA ultima playlist
  // buona invece di un errore. Mai playlist di altri provider.
  // v13.7: lo stream NON deve morire per un errore passeggero. La playlist
  // buona resta servibile finche' i suoi segmenti sono ancora validi
  // (scz: token 7-10 min -> 120s; s4u: biglietto 150s -> 45s) e per piu'
  // richieste di fila (max 6), non una sola volta.
  for (const prov of [chosen]) {
    const ck=ckOf(prov);
    const ent=plCache.get(ck);
    if (ent) {
      const age=Date.now()-ent.t;
      // v17.0: grazia 45s per TUTTI tranne scz (120s: i suoi token playback
      // vivono 7-10 min). Prima 120s anche su daddy/vavoo/ntv: playlist con
      // segmenti gia' morti (token ruotato) = 404 a raffica = freeze.
      const graceMs = chosen==='scz' ? 120000 : 45000;
      if (age<graceMs) {
        const gk='gr:'+winKey;
        const n=gracefulRetriedMap.get(gk)||0;
        // v18.0: 6->3 serve-stale: oltre, i segmenti della playlist vecchia
        // iniziano a morire (token ruotati) e i 404 che ne seguono sono peggio
        // dell'errore pulito (il player lo mostra per un attimo e riprova).
        if (n<3) {
          gracefulRetriedMap.set(gk,n+1);
          segStat.gracefulReset++;
          log('graceful '+ck+' (eta '+Math.round(age/1000)+'s, '+(n+1)+'/3)');
          return R(ent.txt,200,HLS_NO_CACHE());
        }
      }
    }
  }

  // v13.0: errore PULITO HTTP 503 (prima: 200 + testo = il player apriva la
  // "playlist" di testo e restava NERO senza dire niente).
  return R('ERRORE 503: provider '+chosen.toUpperCase()+' KO per '+c.name+
    ' (v13: provider fisso, nessun fallback). Ultimo: '+lastErr+
    '\nRiprova tra qualche secondo. Dettagli: /why?ch='+c.slug,503,TXT());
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

// v14.3: STABILIZZATORE PLAYLIST CORTE (Eurosport 2 ScoreZone)
const shortPlHist = new Map();
const SHORT_PL_HIST_MAX = 8, SHORT_PL_HIST_TTL = 90000, SHORT_PL_MIN = 4;
function sczStableWindow(key, p, baseUrl, plan) {
  const now = Date.now();
  let h = shortPlHist.get(key);
  if (!h || h.base !== baseUrl) h = { base: baseUrl, items: [], nextSeq: p.upSeq };
  h.items = h.items.filter(it => now - it.t < SHORT_PL_HIST_TTL).slice(-SHORT_PL_HIST_MAX);
  if (h.nextSeq == null) h.nextSeq = p.upSeq;
  for (const s of p.segs) {
    const u = absSegUrl(s.url, baseUrl);
    let it = h.items.find(x => x.urlAbs === u);
    if (!it) {
      it = { urlAbs: u, extinf: s.extinf, dur: s.dur || p.upTarget, disc: !!s.disc, pdt: s.pdt || null, brange: s.brange || null, seq: h.nextSeq, t: now };
      h.nextSeq++;
      h.items.push(it);
    } else {
      it.extinf = s.extinf; it.dur = s.dur || p.upTarget; it.disc = !!s.disc;
      it.pdt = s.pdt || null; it.brange = s.brange || null; it.t = now;
    }
  }
  h.items = h.items.slice(-SHORT_PL_HIST_MAX);
  shortPlHist.set(key, h);
  const want = Math.max(SHORT_PL_MIN, plan.count || 0);
  const kept = h.items.slice(-want).map(it => Object.assign({}, it, { url: it.urlAbs }));
  const pre = [];
  const firstSeq = kept.length ? kept[0].seq : p.upSeq;
  while (kept.length + pre.length < want) {
    pre.unshift(Object.assign({}, kept[0], { seq: firstSeq - pre.length - 1, disc: false }));
  }
  const all = pre.concat(kept);
  return { kept: all, seq: all[0].seq };
}
function rewriteMediaPl(txt,baseUrl,ctx) {
  const p=parseMediaPl(txt);
  if (p.isMaster||!p.segs.length) return rewriteMaster(txt,baseUrl,ctx);
  const durs=p.segs.map(s=>s.dur||p.upTarget);
  const plan=pickWindow(durs,ctx&&ctx.prov,ctx&&ctx.ch,ctx&&ctx.forceSegs,ctx&&ctx.wide);
  let kept=p.segs.slice(-plan.count);
  const dropped=p.segs.length-kept.length;
  let seq=p.upSeq+dropped; let discontTop=false;
  const st=ctx&&ctx.stateKey?getPlState(ctx.stateKey):null;
  if (st) {
    if (st.base&&st.base!==baseUrl) { st.base=baseUrl; st.discont=true; }
    else if (!st.base) st.base=baseUrl;
    // v10.43: RIMOSSO clamp. Se la fonte restart con seq piu' bassa,
    // serviamo la nuova seq. Il clamp bloccava la playlist indietro -> delay crescente.
    st.clampAt=0;
    st.lastSeq=seq; st.lastUpSeq=p.upSeq; st.t=Date.now();
    if (st.discont&&kept.length) { discontTop=true; st.discont=false; segStat.discont++; }
  }
  // v14.3: playlist corta (scz): almeno 4 pezzi e sequenza che avanza
  if (ctx&&ctx.prov==='scz'&&ctx.ch&&!String(ctx.stateKey||'').startsWith('m|')) {
    try { const sw=sczStableWindow(ctx.ch+'|'+ctx.prov,p,baseUrl,plan); kept=sw.kept; seq=sw.seq; } catch (e) {}
  }
  noteServedSeq(ctx&&ctx.ch,ctx&&ctx.prov,seq);
  let version=p.upVersion||1;
  if (p.map&&version<6) version=6;
  const out=['#EXTM3U','#EXT-X-VERSION:'+version,'#EXT-X-TARGETDURATION:'+p.upTarget,'#EXT-X-MEDIA-SEQUENCE:'+seq];
  // v17.0: START NEGATIVO = LIVE EDGE. RFC 8216: TIME-OFFSET positivo/0 =
  // dall'INIZIO della playlist (= segmento piu' VECCHIO della finestra!),
  // NEGATIVO = dalla FINE dell'ultimo segmento (= live edge). Il v16 serviva
  // TIME-OFFSET=0 credendolo il live edge: era il principale responsabile
  // del delay (i player che onorano il tag partivano a inizio finestra).
  {
    const off=Math.round(Math.min(3,Math.max(1.5,(p.upTarget||4)/2))*10)/10;
    out.push('#EXT-X-START:TIME-OFFSET=-'+off+',PRECISE=YES');
  }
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
// v13.2: RINNOVO CHIRURGICO DEL SEGMENTO. Se un segmento torna 401/403/404/410
// il token (scz), il ticket (s4u) o il token ntv sono scaduti. Qui si prende il
// nuovo e si ricostruisce la STESSA URL del segmento: il player non si accorge
// di niente e non riparte da capo.
async function refreshSegUrl(ch, prov, target, ref) {
  const c = findCh(ch);
  if (!c) return null;
  const baseOf = s => s.substring(0, s.lastIndexOf('/') + 1);
  const oldBase = baseOf(target);
  const tail = target.slice(oldBase.length);
  try {
    if (prov === 'scz') {
      for (const id of [c.scz, c.sczb].filter(Boolean)) {
        sczInvalidate(id);
        const e = await sczPlayback(id);
        const nb = baseOf(e.url);
        if (nb !== oldBase) { log('refresh scz ' + ch + ': token nuovo, segmento riprovato'); return nb + tail; }
      }
      return null;
    }
    if (prov === 's4u') {
      const m = target.match(/\/p\/([^/]+)\/([^/]+)\//);
      if (!m) return null;
      const refId = m[2];
      if (!c.s4u) return null;
      const feeds = await s4uStreams(c.s4u);
      const feed = (feeds && (feeds.find(f => f.ref === refId) || feeds[0])) || null;
      if (!feed) return null;
      const playRef = S4U_BASE + '/play/channel/' + encodeURIComponent(c.s4u) + '?copy=' + encodeURIComponent(feed.streamId);
      const tk = await s4uFreshTicket(feed.ref, playRef, true);
      // v14.4: si tiene 'seg/<file>.ts' (prima veniva tolto -> 404 garantito).
      const nu = s4uSegUrlWithTicket(target, tk.url);
      if (nu && nu !== target) { log('refresh s4u ' + ch + ': ticket nuovo, segmento riprovato'); return nu; }
      return null;
    }
    if (prov === 'ntv') {
      if (!c.ntv) return null;
      const tk = await ntvToken(c.ntv, c.slug);
      const nb = baseOf(tk.m3u8);
      if (nb !== oldBase) { log('refresh ntv ' + ch + ': token nuovo, segmento riprovato'); return nb + tail; }
      return null;
    }
    // v16.0: VAVOO - il token sunshine e' nell'URL (/sunshine/<token>/hls/).
    // Se il segmento muore (404/410, backend cambiato) si ri-risolve il canale
    // e si ricompone la STESSA URL del segmento sul nuovo token: il player non
    // si accorge di niente e non riparte da capo.
    if (prov === 'vavoo') {
      const vu = await vavooResolveCh(c);
      if (vu && /\.m3u8(\?|$)/i.test(vu)) {
        const nb = baseOf(vu);
        if (nb !== oldBase) { log('refresh vavoo ' + ch + ': backend nuovo, segmento riprovato'); return nb + tail; }
      }
      return null;
    }
  } catch (e) { log('refresh ' + prov + ' ' + ch + ' fallito: ' + (e && e.message)); }
  return null;
}
async function seg(u,req,env) { countReq('seg');
  const target=u.searchParams.get('u');
  if (!target) return R('uso: /seg?u=<url>',200,TXT());
  if (!hostAllowed(target)) return R('host non consentito',403,TXT());
  const ref=u.searchParams.get('ref')||'https://thedaddy.li/';
  const ch=u.searchParams.get('ch')||'';
  const prov=u.searchParams.get('p')||'';
  const strict264=u.searchParams.get("strict264")==="1";
  let effTarget = strict264 ? stripHevc(target) : target;
  const h=getBrowserHeaders(ref,(ch&&prov)?(ch+'|'+prov):ref);
  // v13.6: per s4u lo stesso profilo della playlist (prima Legend usciva con
  // un Firefox mentre la playlist usava Chrome: l'edge puo' rifiutare).
  if (prov==='s4u') h['User-Agent']=S4U_UA;
  const o=u.searchParams.get('o'); if (o) h['Origin']=o;
  const rangeParam=u.searchParams.get('range');
  const playerRange=req&&req.headers?req.headers.get('Range'):null;
  if (rangeParam) h['Range']=rangeParam;
  else if (playerRange) h['Range']=playerRange;
  const range=h['Range']||null;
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
  // v14.4: SPORTS4U - il biglietto vale solo per l'IP/edge che l'hanno chiesto.
  // Il /seg e' una richiesta diversa dalla playlist: qui si prende un biglietto
  // NUOVO dentro QUESTA richiesta e si ricostruisce la stessa URL del
  // segmento (stesso IP per watch e segmento, come il player ufficiale).
  if (prov==='s4u' && ch && !/\.m3u8(\?|$)/i.test(effTarget)) {
    try {
      const m = effTarget.match(/\/p\/([^/]+)\/([^/]+)\//);
      const c0 = m ? findCh(ch) : null;
      if (m && c0 && c0.s4u) {
        const refId = m[2];
        const feeds0 = await s4uStreams(c0.s4u);
        const feed0 = feeds0 && (feeds0.find(f=>f.ref===refId) || feeds0[0]);
        if (feed0) {
          const playRef0 = S4U_BASE + '/play/channel/' + encodeURIComponent(c0.s4u) + '?copy=' + encodeURIComponent(feed0.streamId);
          // v14.6: si riusa il biglietto in cache dell'isolate (valido 50s, >15s)
          // per non fare un watch a ogni segmento; se l'edge risponde 403 il
          // refreshSegUrl prende un biglietto nuovo (force=true) e riprova.
          const tk0 = await s4uFreshTicket(feed0.ref, playRef0, false);
          const nu0 = s4uSegUrlWithTicket(effTarget, tk0.url);
          if (nu0 && nu0 !== effTarget) {
            log('seg s4u biglietto fresco in linea ' + ch);
            effTarget = nu0;
          }
        }
      }
    } catch (e) { log('seg s4u pre-biglietto fallito ' + ch + ': ' + (e && e.message)); }
  }
  if (strict264 && ch && prov && !h265Bad(ch+'|'+prov)) {
    bg(() => probeH265(ch,prov,effTarget,{ref,origin:o||''}));
  }
  let r=null, attempts=0, validatedBuf=null, signed=null;
  const maxAttempts = prov==='s4u' ? 3 : 2;  // v13.7: s4u 3 tentativi
  while (attempts<maxAttempts) {
    attempts++;
    validatedBuf=null;
    const o2={ch,prov,timeoutMs:segTimeoutFor(prov)};
    // v13.6: per s4u niente tier cache CF (esce da un altro indirizzo del
    // biglietto -> 'fuck off'). Il cache API (caches.default) resta attivo.
    if (prov==='s4u') o2.skipCfCache=true;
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
    // v12.3/v13.5: 403 sports4u. Solo il corpo 'fuck off / dont scrape' e' il
    // blocco anti-burst vero: li' pausa 90s e nessun retry (un retry lo
    // allunga). Un altro 403 e' un biglietto scaduto o un percorso vecchio:
    // rinnovo il biglietto e riprovo UNA volta, senza fermare il provider.
    if (r.status===403 && /sports4u/i.test(effTarget)) {
      const tb=await r.clone().text().catch(()=>'');
      if (s4uIsFuckOff(tb) || !ch || !prov) {
        // v14.4: 'fuck off' dall'edge = biglietto di un altro IP/host, NON
        // blocco del provider. Si rinnova il biglietto in questa richiesta e
        // si riprova la stessa URL (senza pausa anti-burst).
        if (attempts<maxAttempts) {
          const nu=await refreshSegUrl(ch,prov,effTarget,ref).catch(()=>null);
          if (nu && nu!==effTarget) { effTarget=nu; log('seg s4u 403: biglietto rinnovato, riprovo '+(ch||'?')+'/'+(prov||'?')); continue; }
          log('seg s4u 403: biglietto non rinnovato '+(ch||'?')+'/'+(prov||'?'));
          continue;
        }
        recordSegFail(ch,prov);
        log('seg s4u 403 biglietto rifiutato '+(ch||'?')+'/'+(prov||'?'));
        return R('upstream 403 (s4u biglietto rifiutato)',403,TXT());
      }
      if (attempts<maxAttempts) {
        const nu=await refreshSegUrl(ch,prov,effTarget,ref).catch(()=>null);
        if (nu && nu!==effTarget) {
          log('seg s4u 403 biglietto scaduto: rinnovo e riprovo '+(ch||'?')+'/'+(prov||'?'));
          effTarget=nu; continue;
        }
      }
      recordSegFail(ch,prov);
      return R('upstream 403 (biglietto non valido) '+(tb||'').replace(/\s+/g,' ').slice(0,80),403,TXT());
    }
    // v13.2: token/ticket scaduto -> prendo il nuovo e riprovo lo STESSO
    // segmento (una volta sola). 404/410 = percorso vecchio, 401 = token.
    if (attempts===1 && ch && prov && (r.status===401||r.status===404||r.status===410||
        (r.status===403 && !/sports4u/i.test(effTarget)))) {
      const nu = await refreshSegUrl(ch, prov, effTarget, ref);
      if (nu && nu !== effTarget) {
        log('seg '+(ch||'?')+'/'+(prov||'?')+' '+r.status+': scaduto, rinnovo e riprovo');
        effTarget = nu;
        continue;
      }
      // v13.7: pezzo perso (404/410) e niente rinnovo -> butta la playlist in
      // cache: il prossimo aggiornamento del player prende URL nuovi, cosi' il
      // buco non si ripete.
      // v18.0: BUG v17 RISOLTO: qui c'era plCache.delete(ckOf(prov)), ma ckOf
      // esiste solo dentro live() -> ReferenceError inghiottito dal try: la
      // invalidazione NON funzionava MAI e il player restava su segmenti
      // morti = 404 a raffica = freeze. Ora invalidazione corretta per
      // prefisso slug:prov (tutte le finestre forceSegs).
      try { invalidatePlCacheForLoop(ch,prov); } catch (e) {}
      log('seg '+(ch||'?')+'/'+(prov||'?')+' '+r.status+': playlist in cache scartata');
    }
    const ct=r.headers.get('content-type')||'';
    const isHtmlBody=r.ok&&/^(text\/html|application\/json|text\/xml)/i.test(ct);
    if (r.status===429 || r.status===503) {
      segStat.cdnBlip++;
      // v18.0: un blip del CDN (429/503) NON passa subito al player: un retry
      // breve (400ms) recupera quasi sempre. s4u no: il suo 429 e' un vero
      // blocco anti-burst, ritentarlo lo allunga.
      if (prov!=='s4u' && attempts<maxAttempts) {
        await new Promise(rs=>setTimeout(rs,400));
        continue;
      }
      return R('upstream '+r.status,r.status,TXT());
    }
    // v13.8: validazione su OGNI tentativo se il corpo e' gia' in memoria
    // (prima solo al secondo tentativo: il primo pezzo guasto passava).
    if (r.ok && !range && isVideoCt(ct) && (attempts>=2 || signed.buf)) {
      try {
        // v17.0: buffer di controllo solo se piccolo (<=STREAM_SEGS_MIN) o gia'
        // in memoria; i grandi restano in streaming (valutarli tutti = di nuovo
        // il buffer integrale che gelava il player).
        let ab = signed.buf || null;
        if (!ab && parseInt(r.headers.get('content-length')||'0',10)<=STREAM_SEGS_MIN)
          ab=await r.arrayBuffer();
        if (ab) {
          const v = validateSegment(new Uint8Array(ab));
          if (!v.ok) {
            segStat.segCorrupt++;
            log('seg-corrupt '+(ch||'?')+'/'+(prov||'?')+': '+v.reason);
            recordSegFail(ch,prov);
            if (attempts<maxAttempts) continue;
            return R('upstream corrotto: '+v.reason,502,TXT());
          }
          validatedBuf = ab;
        }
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
  // v17.0: streaming con lunghezza dichiarata (il player dimensiona il buffer)
  if (!validatedBuf && !(signed && signed.buf)) {
    const clH=r.headers.get('content-length');
    if (clH) hh['content-length']=clH;
  }
  const outBuf = validatedBuf || (signed && signed.buf);
  if (outBuf) {
    hh['content-length']=String(outBuf.byteLength);
    return new Response(outBuf,{status:200,headers:hh});
  }
  return new Response(r.body,{status:r.status,headers:hh});
}

// --- DIAGNOSTICA -----------------------------------------------------------
async function resolveForDiag(prov,c) {
  if (prov==='scz') {
    if (!c.scz && !c.sczb) return null;
    try {
      const e=await sczPlayback(c.scz||c.sczb);
      return {url:e.url,headers:sczHeaders({'Accept':'*/*'}),label:'SCZ'};
    } catch (err) { return null; }
  }
  if (prov==='s4u') {
    if (!c.s4u) return null;
    try {
      const feeds=await s4uStreams(c.s4u);
      if (!feeds||!feeds.length) return null;
      const playRef=S4U_BASE+'/play/channel/'+encodeURIComponent(c.s4u)+'?copy='+encodeURIComponent(feeds[0].streamId);
      const tk=await s4uWatchGate(feeds[0].ref,playRef);
      return {url:tk.url,headers:s4uEdgeHeaders(playRef),label:'S4U'};
    } catch (err) { return null; }
  }
  if (prov==='ntv') {
    if (!c.ntv) return null;
    const tk=await ntvToken(c.ntv,c.slug);
    return {url:tk.m3u8,headers:getBrowserHeaders(tk.ref,c.slug+'|ntv'),label:'NTV'};
  }
  if (prov==='vavoo') {
    const vu=await vavooResolveDual(c.slug,c.vavoo,c.vid6,c.vid7,c.vv);
    if (!vu) return null;
    return {url:vu,headers:vavooHeaders({'User-Agent':'VAVOO/1.0'}),label:'VAVOO'};
  }
  if (prov==='daddy') {
    if (!c.daddy) return null;
    const du=await daddyResolve(c.daddy,c.slug);
    if (!du) return null;
    // referer dalla famiglia del resolve (player 2: origine embed)
    const dr=daddyRefOf(c.daddy);
    return {url:du,headers:getBrowserHeaders(dr.ref,c.slug+'|daddy'),label:'DADDY'};
  }
  return null;
}
async function why(u,env) {
  if (!diagOk(u,env)) return 'token richiesto';
  const q=u.searchParams.get('ch')||'sky-sport-24';
  const c=findCh(q);
  if (!c) return 'canale non mappato: '+q;
  const L=['=== PERCHE\' '+c.name+' ===',''];
  for (const prov of ['scz','s4u','ntv','vavoo','daddy']) {
    const mapped=prov==='scz'?!!(c.scz||c.sczb):prov==='s4u'?!!c.s4u:prov==='ntv'?!!c.ntv:prov==='daddy'?!!c.daddy:!!(c.vv||c.vavoo||c.vid6||c.vid7);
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
    for (const prov of ['kaizu','ntv','vavoo','daddy']) {
      const has=prov==='kaizu'?!!c.kz:prov==='ntv'?!!c.ntv:prov==='daddy'?!!c.daddy:!!(c.vv||c.vavoo||c.vid6||c.vid7);
      if (has) L.push(await codecOne(c,prov));
    }
    return L.join('\n');
  }
  if (!all) return L.concat(['/codec?ch=<slug> | /codec?all=1&page=N']).join('\n');
  const per=2, start=(page-1)*per, slice=CHANNELS.slice(start,start+per);
  L.push('pagina '+page+'/'+Math.ceil(CHANNELS.length/per),'');
  for (const c of slice) {
    L.push('--- '+c.name+' ---');
    for (const prov of ['kaizu','ntv','vavoo','daddy']) {
      const has=prov==='kaizu'?!!c.kz:prov==='ntv'?!!c.ntv:prov==='daddy'?!!c.daddy:!!(c.vv||c.vavoo||c.vid6||c.vid7);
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
  // v13.8: la durata vera del pezzo puo' essere nota per QUALSIASI provider
  // fisso del canale (prima si guardavano solo ntv e vavoo).
  const a=chAdapt.get(adaptKey(c.slug,'scz'))||chAdapt.get(adaptKey(c.slug,'s4u'))||
          chAdapt.get(adaptKey(c.slug,'ntv'))||chAdapt.get(adaptKey(c.slug,'vavoo'))||
          chAdapt.get(adaptKey(c.slug,'daddy'));
  const sd=(a&&a.segDur)?a.segDur:9;
  // v13.8: il player sta ~2 pezzi DIETRO il bordo del live (era 1s).
  // Prima chiedeva subito l'ultimo pezzo, appena pubblicato e ancora freddo:
  // 12 MB da scaricare mentre il pezzo dura 10s -> buffer a zero -> BLOCCATO.
  // Con 2 pezzi di margine i pezzi che chiede sono gia' in cache nel worker.
  const sync=Math.max(8,Math.min(24,Math.round(sd*2)));
  const maxLat=sync+40;
  const html=`<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${c.name}</title><script src="https://cdn.jsdelivr.net/npm/hls.js@latest"><\/script>
<style>*{box-sizing:border-box}body{margin:0;background:#000;display:flex;flex-direction:column;justify-content:center;align-items:center;min-height:100vh;font-family:monospace}
video{width:100%;max-width:1200px;background:#000}
.c{position:fixed;top:10px;left:10px;color:#fff;background:rgba(0,0,0,.85);padding:14px;border-radius:8px;font-size:12px;line-height:1.7;z-index:999}
.ok{color:#4CAF50}.err{color:#f44336}.load{color:#FFC107}</style></head><body>
<div class="c"><div><b>${c.name}</b></div>
<div>${VER} | sync ${sync}s (2 pezzi dietro il live) | buffer 45s | cache ${SEG_CACHE_TTL}s</div>
<div id="st" class="load">Caricamento...</div><div id="q"></div><div id="bf"></div><div id="sn"></div><div id="pt"></div><div id="ur"></div><div id="dc"></div></div>
<video id="v" controls autoplay muted playsinline></video>
<script>
var v=document.getElementById('v'),st=document.getElementById('st'),q=document.getElementById('q'),
bf=document.getElementById('bf'),sn=document.getElementById('sn'),pt=document.getElementById('pt'),
ur=document.getElementById('ur'),dc=document.getElementById('dc');
var src='${P}/live?ch=${qs}';
var lastSN=-1,stalls=0,lastTime=-1,tStalls=0,underruns=0,tFirst=-1,disc=0,frags=0,bytes=0;
if(Hls.isSupported()){
  var h=new Hls({debug:false,enableWorker:true,lowLatencyMode:false,backBufferLength:60,
    liveSyncDuration:${sync},liveMaxLatencyDuration:${maxLat},maxLiveSyncPlaybackRate:1.2,
    maxBufferLength:20,  // v13.8: era 10. Venti secondi coprono 2 pezzi
    maxMaxBufferLength:45,
    maxBufferSize:200000000,maxBufferHole:0.3,capLevelToPlayerSize:false,autoStartLoad:true,
    manifestLoadingTimeOut:40000,manifestLoadingMaxRetry:6,manifestLoadingRetryDelay:800,
    levelLoadingTimeOut:40000,levelLoadingMaxRetry:6,levelLoadingRetryDelay:800,
    fragLoadingTimeOut:45000,fragLoadingMaxRetry:8,fragLoadingRetryDelay:800,
    nudgeMaxRetry:15,nudgeOffset:0.5});
  var t0=performance.now();
  h.loadSource(src);h.attachMedia(v);
  h.on(Hls.Events.MANIFEST_PARSED,function(e,dd){st.textContent='Caricato';st.className='ok';tryPlay();
    // v13.8: NON si forza piu' il livello piu' alto. Era la causa degli
    // stalli: il player poteva prendere solo il pezzo da 12 MB. Ora sceglie
    // hls.js in base alla banda disponibile.
    if(dd.levels&&dd.levels.length){var l=dd.levels[dd.levels.length-1];
      q.textContent=l.width+'x'+l.height+(l.bitrate?' @'+Math.round(l.bitrate/1000)+'kbps':'');}});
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
  var fixed=0,lastFix=0,playTries=0,lastPlayTry=0,be0=0;
  // v13.9: se il browser rifiuta play() il playhead resta a 0 per sempre.
  // Questa funzione lo riprova da sola (max 1 volta ogni 1,5s).
  function tryPlay(){
    if(Date.now()-lastPlayTry<1500)return;
    lastPlayTry=Date.now();playTries=(playTries||0)+1;
    if(!v.paused&&v.currentTime>0.05)return;
    var pr=v.play();
    if(pr&&pr.then){pr.then(function(){playTries=0;if(st.className==='err'){st.textContent='In riproduzione';st.className='ok';}})
      .catch(function(e){st.textContent='Avvio rifiutato ('+((e&&e.name)||'errore')+'): tocca il video';st.className='err';});}
  }
  setInterval(function(){var b=0;
    if(v.buffered.length){b=Math.max(0,v.buffered.end(v.buffered.length-1)-v.currentTime);bf.textContent='Buffer: '+b.toFixed(1)+'s';}
    be0=v.buffered.length?v.buffered.end(v.buffered.length-1):0;
    var t=v.currentTime;
    if(t===lastTime&&t>0)tStalls++;else{tStalls=0;lastTime=t}
    var stall=(tStalls>3&&b<0.5);
    pt.textContent='Playhead: '+t.toFixed(1)+'s'+(stall?' BLOCCATO x'+tStalls:' avanza');
    pt.className=stall?'err':'ok';
    // v13.9: buffer pronto e playhead a 0 -> il play e' stato rifiutato:
    // riprova, poi salta nel buffer, poi ricarica la pagina.
    if(t<0.05&&be0>0.5){
      if(playTries<10){tryPlay();}
      else if(playTries<20){if(Date.now()-lastPlayTry>3000){lastPlayTry=Date.now();playTries++;
        v.currentTime=Math.max(0,be0-1.5);st.textContent='Salto al buffer e riavvio';st.className='load';tryPlay();}}
      else{location.reload();return;}
    }
    // v13.8: se il video resta fermo 8s il player si riprende da solo
    // (prima restava fermo per sempre). Ordine: salta nel buffer che c'e',
    // poi ricarica i pezzi, poi ricarica la pagina.
    if(!isFinite(t)){location.reload();return;}
    // v13.9: playhead OLTRE il buffer (timestamp fuori scala, visto su dazn-1:
    // currentTime 3271156s e buffer negativo -> video fermo). Si riporta il
    // playhead dentro il buffer invece di restare fermi o ricaricare a vuoto.
    if(tStalls>2&&be0>1&&t>be0+1){v.currentTime=Math.max(0,be0-1.5);
      st.textContent='Playhead fuori buffer: salto al live';st.className='load';tryPlay();}
    if(tStalls>8&&Date.now()-lastFix>20000){
      lastFix=Date.now();fixed++;
      var be=v.buffered.length?v.buffered.end(v.buffered.length-1):0;
      if(be>t+2){v.currentTime=be-1.5;st.textContent='Salto al buffer';st.className='load';}
      else if(fixed>2){location.reload();return;}
      else{st.textContent='Recupero automatico '+fixed;st.className='load';
        try{h.stopLoad();h.startLoad();}catch(e){location.reload();}}
      v.play().catch(function(){});
    }},1000);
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
    const res=await Promise.all(['kaizu','ntv','vavoo','daddy'].map(async s => {
      try { return await checksegOne(s,ch); } catch(e){ return ['--- '+s+' ---','ERR']; } }));
    for (const part of res) L.push(...part,'');
    return R(L.join('\n'),200,TXT());
  }
  L.push(...(await checksegOne(source,ch)),'');
  return R(L.join('\n'),200,TXT());
}
// --- KEEPALIVE CRON (v14.0) --------------------------------------------------
// Cron trigger ogni 5 minuti: tiene vivi, funzionanti e veloci tutti i canali
// di ogni provider. Per ogni coppia canale+provider:
//   1) rinnova il materiale di accesso (token ntv/scz, biglietto s4u, URL
//      vavoo/daddy) sfruttando le cache gia' presenti nel worker;
//   2) scarica la playlist dalla sorgente e verifica #EXTM3U (canale vivo);
//   3) misura i millisecondi (canale veloce/lento).
// Il lavoro e' limitato da un budget di fetch per invocazione e da una
// scadenza; un cursore fa ripartire il giro dopo dal punto in cui si e'
// fermato, cosi' in pochi giri (5 minuti l'uno) passano tutti.
const KA_CRON = '*/5 * * * *';
const KA_DEFAULT_BUDGET = 40;          // piano Free: 50 subrequest per invocazione
const KA_CRON_DEADLINE_MS = 240000;     // 4 minuti (il cron ha 15 minuti)
const KA_MANUAL_DEADLINE_MS = 80000;    // giro manuale via /cron?run=1
const KA_PROV_ORDER = ['scz', 's4u', 'ntv', 'vavoo', 'daddy'];
const KA_PACE_MS = { scz: 350, s4u: 1200, ntv: 120, vavoo: 120, daddy: 120 };
const KA_REPORT_URL = 'https://keepalive.internal/last-report';
const KA = { runs: 0, cursor: 0, last: null, byProv: new Map() };
function kaHas(c, p) {
  return p === 'scz' ? !!(c.scz || c.sczb) : p === 's4u' ? !!c.s4u : p === 'ntv' ? !!c.ntv :
    p === 'daddy' ? !!c.daddy : !!(c.vv || c.vavoo || c.vid6 || c.vid7);
}
// Elenco delle coppie canale+provider: prima quelle col provider FISSO del
// canale (sono quelle che il player usa davvero), poi tutte le altre.
function kaPairs() {
  const fixed = [], other = [];
  for (const c of CHANNELS) for (const p of KA_PROV_ORDER) {
    if (!kaHas(c, p)) continue;
    // v14.14: NTV FUORI dal keepalive. L'API NTV conta i cambi canale
    // ("too many channel switches" 429) e il cron ne cambiava decine ogni
    // 5 minuti, bloccando anche chi stava guardando. NTV si risolve al volo
    // alla prima richiesta e il token resta in cache.
    if (p === 'ntv') continue;
    (c.prov === p ? fixed : other).push({ p, slug: c.slug });
  }
  return fixed.concat(other);
}
async function kaSaveReport(rep) {
  try { await caches.default.put(new Request(KA_REPORT_URL), new Response(JSON.stringify(rep), {
    headers: { 'content-type': 'application/json', 'cache-control': 'max-age=3600' } })); } catch (e) {}
}
async function kaLoadReport() {
  try { const r = await caches.default.match(new Request(KA_REPORT_URL)); return r ? await r.json() : null; } catch (e) { return null; }
}
// v14.21: PING PONTI (keep-warm). Sveglia Hostless prima che serva a un
// player, e un ponte in cooldown torna attivo appena risponde: /health non
// fa chiamate upstream, costa solo il round trip. 404 = ponte vecchio senza
// /health ma comunque sveglio e vivo (lo stesso vale per 403 col token).
let kaBridgeLast = null;
async function kaPingBridges(env, ctx) {
  const out = {};
  const pools = [['s4u', s4uBridgePool(env)], ['daddy', daddyBridgePool(env)], ['ntv', ntvBridgePool(env)]];
  for (const [name, bases] of pools) {
    for (const base of bases) {
      const key = name + '|' + bridgeHostOf(base);
      const t0 = Date.now();
      const tok = (env && env.BRIDGE_TOKEN) ? ('?k=' + encodeURIComponent(env.BRIDGE_TOKEN)) : '';
      try {
        ctx.spent++;
        const r = await fetchT(base.replace(/\/+$/, '') + '/health' + tok, { headers: { 'User-Agent': 'TVNOW-CF ' + VER }, cf: { cacheTtl: 0, cacheEverything: false } }, 9000);
        const alive = r.status < 500;
        out[key] = { ok: alive, status: r.status, ms: Date.now() - t0 };
        bridgeNote(base, alive);
      } catch (e) {
        out[key] = { ok: false, err: String((e && e.message) || e).slice(0, 80), ms: Date.now() - t0 };
        bridgeNote(base, false);
      }
    }
  }
  kaBridgeLast = out;
  return out;
}
// Controlla una coppia canale+provider: rinnova l'accesso e verifica la playlist.
async function kaCheckPair(c, prov, ctx) {
  const t0 = Date.now();
  const out = { p: prov, ch: c.slug, ok: false, ms: 0, segs: 0, err: '' };
  try {
    let url = '', headers = null, txt = '';
    if (prov === 'scz') {
      const id = c.scz || c.sczb;
      if (!id) throw new Error('nessun id scz');
      const e = await sczPlayback(id);
      ctx.spent++;                       // POST playback (0 se il token e' in cache)
      url = e.url; headers = sczHeaders({ 'Accept': '*/*' });
    } else if (prov === 's4u') {
      if (s4uBlocked()) throw new Error('s4u in pausa anti-burst');
      ctx.spent++;                       // feed (spesso in cache) + watch
      const feeds = await s4uStreams(c.s4u);
      if (!feeds || !feeds.length) throw new Error('s4u nessun feed');
      const feed = feeds.find(f => !f.hevc && (!f.health || !/bad/i.test(f.health))) || feeds[0];
      const playRef = S4U_BASE + '/play/channel/' + encodeURIComponent(c.s4u) + '?copy=' + encodeURIComponent(feed.streamId);
      const tk = await s4uWatchGate(feed.ref, playRef);
      const abs = s4uAbsUrls(tk.url);
      const maxTry = Math.min(abs.length, 2);
      let lastE = null;
      for (let i = 0; i < maxTry; i++) {
        try {
          ctx.spent++;
          const r0 = await fetchT(abs[i], { headers: s4uEdgeHeaders(playRef), cf: S4U_NO_CF, redirect: 'follow' }, S4U_T_PL);
          if (!r0.ok) throw new Error('s4u playlist HTTP ' + r0.status);
          txt = await r0.text(); lastE = null; break;
        } catch (e) {
          lastE = e;
          // v14.4: 403 su una base = edge/biglietto sbagliato, non blocco.
          if (/HTTP 429/.test(String(e && e.message))) { s4uNoteBlock(); break; }
        }
      }
      if (lastE) throw lastE;
      if (txt.indexOf('#EXTM3U') < 0) throw new Error('s4u playlist non valida');
      out.ok = true; out.ms = Date.now() - t0; out.segs = (txt.match(/#EXTINF/g) || []).length;
      return out;
    } else if (prov === 'ntv') {
      ctx.spent++;
      const tk = await ntvToken(c.ntv, c.slug);
      url = tk.m3u8; headers = getBrowserHeaders(tk.ref, c.slug + '|ntv');
    } else if (prov === 'vavoo') {
      ctx.spent++;
      const vu = await vavooResolveCh(c, c.vavoo || '');
      if (!vu) throw new Error('vavoo non risolto');
      url = vu; headers = vavooHeaders({ 'User-Agent': 'VAVOO/1.0' });
    } else if (prov === 'daddy') {
      ctx.spent++;
      DADDY_FETCHES = 0;                 // nel cron il budget vero e' quello del keepalive
      const du = await daddyResolve(c.daddy, c.slug, true);
      if (!du) throw new Error('daddy non risolto');
      const dr = daddyRefOf(c.daddy);
      url = du; headers = getBrowserHeaders(dr.ref, c.slug + '|daddy');
    }
    if (!txt) {
      ctx.spent++;
      const r0 = await fetchT(url, { headers, cf: { cacheTtl: 0, cacheEverything: false }, redirect: 'follow' }, prov === 'scz' ? 12000 : 8000);
      if (!r0.ok) throw new Error(prov + ' playlist HTTP ' + r0.status);
      txt = await r0.text();
      if (txt.indexOf('#EXTM3U') < 0) throw new Error(prov + ' playlist non valida');
      out.segs = (txt.match(/#EXTINF/g) || []).length;
    }
    out.ok = true; out.ms = Date.now() - t0;
  } catch (e) {
    out.ms = Date.now() - t0;
    out.err = String((e && e.message) || e).slice(0, 120);
    if (prov === 'scz') { try { const id = c.scz || c.sczb; if (id) sczInvalidate(id); } catch (e2) {} }
  }
  return out;
}
async function keepAlive(opts) {
  opts = opts || {};
  const env = opts.env || {};
  const trigger = opts.trigger || 'cron';
  const envBudget = parseInt(env.KA_FETCH_BUDGET || '', 10);
  const budget = Math.max(2, parseInt(opts.budget || '', 10) || envBudget || KA_DEFAULT_BUDGET);
  const deadline = Date.now() + (opts.deadlineMs || (trigger === 'cron' ? KA_CRON_DEADLINE_MS : KA_MANUAL_DEADLINE_MS));
  const t0 = Date.now();
  const onlyP = String(opts.prov || '').toLowerCase();
  let pairs = kaPairs();
  if (onlyP) pairs = pairs.filter(x => x.p === onlyP);
  const total = pairs.length;
  const ctx = { spent: 0, budget, deadline };
  // v14.21: ping dei ponti configurati (keep-warm anti-sleep Hostless + sblocco
  // del cooldown appena il ponte torna a rispondere). 1 fetch per ponte.
  try { await kaPingBridges(env, ctx); } catch (e) {}
  const rows = [];
  let cursor = onlyP ? 0 : (total ? KA.cursor % total : 0);
  let i = 0;
  while (i < total) {
    if (Date.now() >= deadline) break;
    if (ctx.spent + 2 > budget) break;
    const pair = pairs[(cursor + i) % total];
    const c = findCh(pair.slug);
    if (!c) { i++; continue; }
    const gap = KA_PACE_MS[pair.p] || 0;
    if (gap) await new Promise(r => setTimeout(r, gap));
    const out = await kaCheckPair(c, pair.p, ctx);
    rows.push(out);
    KA.byProv.set(pair.p + '|' + pair.slug, { ok: out.ok, ms: out.ms, t: Date.now(), segs: out.segs, err: out.err });
    i++;
  }
  if (!onlyP && total) KA.cursor = (cursor + i) % total;
  const durMs = Date.now() - t0;
  const prov = {};
  for (const r of rows) {
    const s = prov[r.p] || (prov[r.p] = { ok: 0, ko: 0, ms: [] });
    if (r.ok) { s.ok++; s.ms.push(r.ms); } else s.ko++;
  }
  KA.runs++;
  const report = { v: VER, t: Date.now(), trigger, durMs, budget, spent: ctx.spent, runs: KA.runs,
    cursor: onlyP ? ((cursor + i) % Math.max(1, total)) : KA.cursor, total: total, deadlineHit: Date.now() >= deadline, prov, rows, known: KA.byProv.size,
    bridges: (kaBridgeLast ? Object.assign({}, kaBridgeLast) : undefined) };
  KA.last = report;
  await kaSaveReport(report);
  log('KEEPALIVE ' + trigger + ' ok=' + rows.filter(x => x.ok).length + ' ko=' + rows.filter(x => !x.ok).length + ' fetch=' + ctx.spent + '/' + budget + ' (' + durMs + 'ms)');
  return report;
}
function kaReportText(rep) {
  if (!rep) return 'Nessun giro del cron registrato in questa isolate.\nCron trigger: ogni 5 minuti (' + KA_CRON + ').\nProva subito: /cron?run=1 (aggiungi &p=scz per un solo provider).';
  const L = ['=== KEEPALIVE CRON (' + KA_CRON + ') ===',
    'versione: ' + rep.v + ' | giri registrati: ' + rep.runs + ' | coppie canale/provider: ' + rep.total,
    'ultimo giro: ' + new Date(rep.t).toISOString() + ' (' + rep.trigger + ') in ' + rep.durMs + 'ms',
    'fetch usati: ' + rep.spent + '/' + rep.budget + ' | cursore: ' + rep.cursor + '/' + rep.total +
      (rep.deadlineHit ? ' | TEMPO SCADUTO: il resto al prossimo giro' : ''),
    '', 'per provider:'];
  let any = false;
  for (const p of KA_PROV_ORDER) {
    const s = rep.prov && rep.prov[p];
    if (!s) continue;
    any = true;
    const avg = s.ms.length ? Math.round(s.ms.reduce((a, b) => a + b, 0) / s.ms.length) + 'ms' : '-';
    const max = s.ms.length ? Math.max.apply(null, s.ms) + 'ms' : '-';
    L.push('  ' + p.padEnd(6) + ' ok=' + s.ok + ' ko=' + s.ko + ' | media ' + avg + ' | max ' + max);
  }
  if (!any) L.push('  (nessun controllo in questo giro)');
  const br = rep.bridges;
  if (br && Object.keys(br).length) {
    L.push('', 'ponti (ping keep-warm):');
    for (const k of Object.keys(br)) {
      const v = br[k];
      L.push('  ' + (v.ok ? 'OK' : 'KO') + ' ' + k.padEnd(34) + String(v.ms).padStart(6) + 'ms' + (v.status ? ' HTTP ' + v.status : '') + (v.err ? ' ' + v.err : ''));
    }
  }
  L.push('', 'canali controllati in questo giro (' + rep.rows.length + '):');
  for (const r of rep.rows) L.push('  ' + (r.ok ? 'OK' : 'KO') + ' ' + r.p.padEnd(6) + ' ' + r.ch.padEnd(22) + ' ' + String(r.ms).padStart(5) + 'ms ' + (r.ok ? (r.segs + ' seg') : r.err));
  const known = Array.from(KA.byProv.entries());
  if (known.length) {
    const bad = known.filter(([, e]) => !e.ok);
    const now = Date.now();
    L.push('', 'stato noto in questa isolate: ' + known.length + ' coppie | KO: ' + bad.length);
    for (const [k, e] of bad.slice(0, 25)) L.push('  KO ' + k + ' (' + Math.round((now - e.t) / 1000) + 's fa) ' + e.err);
  }
  return L.join('\n');
}
async function cronEp(u, env) {
  const run = u.searchParams.get('run') === '1';
  if (run) {
    if (!diagOk(u, env)) return 'token richiesto: aggiungi &k=<ADMIN_TOKEN>';
    const rep = await keepAlive({ env: env || {}, trigger: 'manuale', prov: u.searchParams.get('p') || '', budget: u.searchParams.get('b') || '' });
    return kaReportText(rep);
  }
  let rep = null;
  try { rep = await kaLoadReport(); } catch (e) {}
  if (!rep) rep = KA.last;
  return kaReportText(rep);
}
async function warm() { const t0=Date.now();
  let ok=0,err=0;
  // v13.0: warm solo dei canali il cui provider FISSO e' daddy/ntv/vavoo
  // (niente traffico upstream verso provider non usati da nessun canale).
  const daddyList=CHANNELS.filter(c=>c.daddy&&c.prov==='daddy');
  for (let i=0;i<daddyList.length;i+=8)
    await Promise.all(daddyList.slice(i,i+8).map(async c => { try{await daddyResolve(c.daddy,c.slug);ok++}catch(e){err++} }));
  const ntvList=CHANNELS.filter(c=>c.ntv&&c.prov==='ntv');
  for (let i=0;i<ntvList.length;i+=8)
    await Promise.all(ntvList.slice(i,i+8).map(async c => { try{await ntvToken(c.ntv,c.slug);ok++}catch(e){err++} }));
  // v12.1: kaizu warm rimosso (provider abbandonato, helper assenti).
  //   scz/s4u NON vengono warmati: i loro upstream hanno rate limit
  //   aggressivi (403 a raffica su playback, gate PoW) e il warm serve poco
  //   (il token si ottiene alla prima richiesta del player, ~300ms).
  const vvList=CHANNELS.filter(c=>(c.vv||c.vavoo||c.vid6||c.vid7)&&c.prov==='vavoo');
  for (let i=0;i<vvList.length;i+=4)
    await Promise.all(vvList.slice(i,i+4).map(async c => { try{await vavooResolveDual(c.slug,c.vavoo,c.vid6,c.vid7,c.vv);ok++}catch(e){err++} }));
  try{await ensureVavooMap()}catch(e){}
  const msg='WARM ok='+ok+' err='+err+' ('+(Date.now()-t0)+'ms)';
  log(msg); return R(msg,200,TXT());
}
async function probe(u) {
  const q=u.searchParams.get('ch')||'';
  const c=findCh(q);
  if (!c) return 'canale non mappato\n\n'+elencoCanali();
  const L=['PROBE '+c.name,''];
  for (const pv of ['scz','s4u','ntv','vavoo','daddy']) {
    L.push(pv+': '+adaptLine(c.slug,pv));
    const s=servedSeq.get(c.slug+'|'+pv);
    if (s) L.push('   seq '+s.seq+' ('+Math.round((Date.now()-s.t)/1000)+'s fa)');
    const st=plState.get(c.slug+'|'+pv);
    if (st) L.push('   plState lastSeq '+st.lastSeq+' clampAt '+(st.clampAt?Math.round((Date.now()-st.clampAt)/1000)+'s fa':'no'));
  }
  L.push('');
  for (const pv of ['scz','s4u','ntv','vavoo','daddy']) {
    const has=pv==='scz'?!!(c.scz||c.sczb):pv==='s4u'?!!c.s4u:pv==='ntv'?!!c.ntv:pv==='daddy'?!!c.daddy:!!(c.vv||c.vavoo||c.vid6||c.vid7);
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
    'prov '+(PROV_TIMEOUT_MS/1000)+'s (s4u '+(PROV_TIMEOUT_S4U/1000)+'s) | seg '+(SEG_TIMEOUT/1000)+'s x2 | deadline '+(LIVE_DEADLINE_MS/1000)+'s (s4u '+(LIVE_DEADLINE_S4U/1000)+'s)',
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
  if (c.kz) await tryP('KAIZU','kaizu');
  if (c.vv||c.vavoo||c.vid6||c.vid7) await tryP('VAVOO','vavoo');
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
    'prov '+(PROV_TIMEOUT_MS/1000)+'s (s4u '+(PROV_TIMEOUT_S4U/1000)+'s) | seg '+(SEG_TIMEOUT/1000)+'s x2 | deadline '+(LIVE_DEADLINE_MS/1000)+'s (s4u '+(LIVE_DEADLINE_S4U/1000)+'s) | cache '+SEG_CACHE_TTL+'s',
                   'segsMin 6 | freeze max(60s, '+STALE_FACTOR+'x target) | CB '+CB_FAIL_TH+'/'+(CB_FAIL_WIN/1000)+'s cool '+(CB_COOLDOWN/1000)+'s',
    'Cache API hit='+segStat.apiHits+' origine='+segStat.origin+' buffered='+segStat.buffered+' big='+segStat.bigStream+' join='+segStat.joined+' timeout='+segStat.timeouts,
    'DISCONT emesse='+segStat.discont+' | clamp='+segStat.clamped+' | SWR='+segStat.swr,
    'v17 LIVE-EDGE: serve-fresco='+segStat.freshServe+' (<=1.2s) | segmenti STREAM='+segStat.bigStream+' buffer='+segStat.buffered+' | flip lingua vavoo='+segStat.langFlip,
    'v16 GUARDIA LINGUA: '+vavooLangLast.size+' canali verificati (dettagli /vlang)',
    'v18 FONTI MORTE: '+((srcDeadReport())||'nessuna')+' | fallback serviti: '+(segStat.srcFallback||0)+' | s4u ponte bannato: '+(Date.now()<s4uBridgeDeadUntil?Math.ceil((s4uBridgeDeadUntil-Date.now())/1000)+'s (vado diretto)':'no')+' | scz chiusa: '+(Date.now()<sczDeadUntil?Math.ceil((sczDeadUntil-Date.now())/1000)+'s':'no'),
    'FREEZE='+segStat.loopDetect+' | recover='+segStat.freezeRecover+' | HEVC='+segStat.hevcBlock,
    'corrupt='+segStat.segCorrupt+' | blip='+segStat.cdnBlip+' | HARD='+segStat.hardBlock+' | ZOMBIE='+segStat.zombieReset+' | GRACEFUL='+segStat.gracefulReset,
    'DELAY: '+(est.sort().join(' | ')||'nessuna'),
    'Cache: NTV='+tokenCache.size+' Daddy='+daddyCache.size+' ['+(dch.slice(0,8).join(',')||'-')+'] VavooURL='+vavooURLCache.size+' plCache='+plCache.size+'/'+MAX_PLCACHE,
    'SCZ: playback='+sczStat.playback+' ok='+sczStat.ok+' fail='+sczStat.fail+' retry='+sczStat.retry+' rotate='+sczStat.rotate+' plCache='+sczPlCache.size,
    'S4U: feeds='+s4uStat.feeds+' gate='+s4uStat.gate+' gateDrop='+(s4uStat.gateDrop||0)+' verify='+s4uStat.verify+' watch='+s4uStat.watch+' fail='+s4uStat.fail+' rel='+s4uStat.rel+' relOk='+s4uStat.relOk+(s4uRelBase.t?' base='+s4uRelBase.host+' ('+Math.round((Date.now()-s4uRelBase.t)/1000)+'s)':' base=-'),
    'PONTI: '+(bridgeStateText()||'nessuno configurato/mai contattato'),
    'H265: '+(h265.join(', ')||'nessuno')+' | FREEZE: '+(fz.join(', ')||'nessuno'),
    'SEQ: '+servedSeqManual(),
    'CB: '+(cds.join(', ')||'nessuno')+' | segFails: '+(sf.join(', ')||'nessuno'),
    'live='+reqStats.live+' seg='+reqStats.seg,
    'KEEPALIVE cron: giri='+KA.runs+' | ultimo='+(KA.last?('('+KA.last.trigger+') '+KA.last.rows.filter(x=>x.ok).length+' ok / '+KA.last.rows.filter(x=>!x.ok).length+' ko, fetch '+KA.last.spent+'/'+KA.last.budget+', '+new Date(KA.last.t).toISOString()):'nessuno ancora')+' | cursore '+KA.cursor+' | noti '+KA.byProv.size,
    'Log:','  '+(logs.slice(-20).join('\n  ')||'(vuoti)')
  ].join('\n'); }
// --- ROTTA /m3u (v12.1) ------------------------------------------------------
// Playlist M3U generata al volo dalla mappa CHANNELS. Base per i file del Repo.
//   /m3u                  tutti i canali servibili, URL /live?ch=<slug>
//   /m3u?g=sky            filtro gruppo (match parziale, case-insensitive)
//   /m3u?p=scz            URL con provider fissato: /live?ch=<slug>&p=scz
//   /m3u?scz=1            solo canali scz/s4u con URL stanza /scz?ch= o /s4u?ch=
//   /m3u?fmt=two          alias di scz=1 (i "due provider" del repo)
// Loghi verificati HTTP 200 il 13/12/2026 (tv-logo / wikimedia).
const TL='https://raw.githubusercontent.com/tv-logo/tv-logos/main/countries/italy/';
const TLSP='https://raw.githubusercontent.com/tv-logo/tv-logos/main/countries/spain/';
const WM='https://upload.wikimedia.org/wikipedia/commons/';
const M3U_META={
 'sky-sport-24':['Sky Sport IT','SkySport24.it',TL+'sky-sport-24-it.png'],
 'sky-sport-uno':['Sky Sport IT','SkySportUno.it',TL+'sky-sport-uno-it.png'],
 'sky-sport-calcio':['Sky Sport IT','SkySportCalcio.it',TL+'sky-sport-calcio-it.png'],
 'sky-sport-arena':['Sky Sport IT','SkySportArena.it',TL+'sky-sport-arena-it.png'],
 'sky-sport-max':['Sky Sport IT','SkySportMax.it',TL+'sky-sport-max-it.png'],
 'sky-sport-f1':['Sky Sport IT','SkySportF1.it',TL+'sky-sport-f1-it.png'],
 'sky-sport-motogp':['Sky Sport IT','SkySportMotoGP.it',TL+'sky-sport-motogp-it.png'],
 'sky-sport-golf':['Sky Sport IT','SkySportGolf.it',TL+'sky-sport-golf-it.png'],
 'sky-sport-football':['Sky Sport IT','',TL+'sky-sport-football-it.png'],
 'sky-sport-basket':['Sky Sport IT','SkySportBasket.it',TL+'sky-sport-nba-it.png'],
 'sky-sport-tennis':['Sky Sport IT','SkySportTennis.it',TL+'sky-sport-tennis-it.png'],
 'sky-sport-serie-a':['Sky Sport IT','',TL+'sky-sport-serie-a-it.png'],
 'sky-calcio-251':['Sky Calcio','SkySport251.it',WM+'thumb/c/c7/Sky_Sport_-_Logo_2026.svg/960px-Sky_Sport_-_Logo_2026.svg.png'],
 'sky-calcio-252':['Sky Calcio','SkySport252.it',WM+'thumb/c/c7/Sky_Sport_-_Logo_2026.svg/960px-Sky_Sport_-_Logo_2026.svg.png'],
 'sky-calcio-253':['Sky Calcio','SkySport253.it',WM+'thumb/c/c7/Sky_Sport_-_Logo_2026.svg/960px-Sky_Sport_-_Logo_2026.svg.png'],
 'sky-calcio-254':['Sky Calcio','',WM+'thumb/c/c7/Sky_Sport_-_Logo_2026.svg/960px-Sky_Sport_-_Logo_2026.svg.png'],
 'dazn-1':['DAZN IT','dazn.dazn.it',WM+'7/7c/DAZN_1_logo.png'],
 'dazn-2':['DAZN IT','',WM+'7/7c/DAZN_1_logo.png'],
 'dazn-3':['DAZN IT','',WM+'7/7c/DAZN_1_logo.png'],
 'dazn-4':['DAZN IT','',WM+'7/7c/DAZN_1_logo.png'],
 'dazn-10':['DAZN IT','',WM+'7/7c/DAZN_1_logo.png'],
 'dazn-11':['DAZN IT','',WM+'7/7c/DAZN_1_logo.png'],
 'dazn-zona':['DAZN IT','',WM+'7/7c/DAZN_1_logo.png'],
 'dazn-zona-serie-a':['DAZN IT','',WM+'7/7c/DAZN_1_logo.png'],
 'eurosport-1':['Eurosport IT','',TLSP+'eurosport-1-es.png'],
 'eurosport-2':['Eurosport IT','',TLSP+'eurosport-2-es.png'],
 'sky-cinema-uno':['Sky Cinema IT','',TL+'sky-cinema-uno-it.png'],
 'sky-cinema-action':['Sky Cinema IT','',TL+'sky-cinema-action-it.png'],
 'sky-cinema-comedy':['Sky Cinema IT','',TL+'sky-cinema-comedy-it.png'],
 'sky-cinema-collection':['Sky Cinema IT','',TL+'sky-cinema-collection-it.png'],
 'sky-cinema-romance':['Sky Cinema IT','',TL+'sky-cinema-romance-it.png'],
 'sky-cinema-family':['Sky Cinema IT','',TL+'sky-cinema-family-it.png'],
 'sky-cinema-drama':['Sky Cinema IT','',TL+'sky-cinema-drama-it.png'],
 'sky-cinema-suspense':['Sky Cinema IT','',TL+'sky-cinema-suspense-it.png'],
 'sky-uno':['Sky Intrattenimento','',TL+'sky-uno-it.png'],
 'sky-atlantic':['Sky Intrattenimento','',TL+'sky-atlantic-it.png'],
 'sky-arte':['Sky Intrattenimento','',TL+'sky-arte-it.png'],
 'sky-serie':['Sky Intrattenimento','',TL+'sky-serie-it.png'],
 'sky-crime':['Sky Intrattenimento','',TL+'sky-crime-it.png'],
 'rai-1':['Italy FTA','',TL+'rai-1-it.png'],
 'rai-2':['Italy FTA','',TL+'rai-2-it.png'],
 'rai-3':['Italy FTA','',TL+'rai-3-it.png'],
 'rai-4':['Italy FTA','',TL+'rai-4-it.png'],
 'rai-5':['Italy FTA','',TL+'rai-5-it.png'],
 'rai-4k':['Italy FTA',''],
 'rai-sport':['Sport IT','',TL+'rai-sport-it.png'],
 'rai-news-24':['Italy FTA','',TL+'rai-news-24-it.png'],
 'la7':['Italy FTA','',TL+'la7-it.png'],
 'la7d':['Italy FTA','',TL+'la7d-it.png'],
 'italia-1':['Italy FTA','',TL+'italia1-it.png'],
 'canale-5':['Italy FTA','',TL+'canale5-it.png'],
 '20-mediaset':['Italy FTA',''],
 'rete-4':['Italy FTA','',TL+'rete4-it.png'],
 'tv8':['Italy FTA','',TL+'tv8-it.png'],
 'nove':['Italy FTA','',TL+'nove-it.png'],
 'rsi-la-1':['Italy FTA',''],
 'rsi-la-2':['Italy FTA',''],
 'mediaset-extra':['Italy FTA','',TL+'mediaset-extra-it.png'],
 'caccia-e-pesca':['Italy FTA','',TL+'caccia-pesca-it.png'],
 'sportitalia':['Sport IT',''],
 'super-tennis':['Sport IT','',TL+'super-tennis-it.png']
};
function m3uGen(u,P) {
  const g=(u.searchParams.get('g')||'').toLowerCase();
  const p=(u.searchParams.get('p')||'').toLowerCase();
  const twoMode=u.searchParams.get('scz')==='1'||u.searchParams.get('fmt')==='two';
  const lines=['#EXTM3U'];
  let n=0;
  for (const c of CHANNELS) {
    const m=M3U_META[c.slug]||[];
    const group=m[0]||'Vari', tvg=m[1]||'', logo=m[2]||'';
    const hasScz=!!(c.scz||c.sczb), hasS4u=!!c.s4u;
    const hasOld=!!(c.ntv||c.vv||c.vavoo||c.vid6||c.vid7||c.daddy);
    if (!hasScz&&!hasS4u&&!hasOld) continue;
    if (twoMode&&!hasScz&&!hasS4u) continue;
    if (g&&group.toLowerCase().indexOf(g)<0) continue;
    // v13.0: URL con provider FISSO (?p=<prov>) + extra per canale (&sq=hd)
    const pin=c.prov||'';
    const extra=c.q||'';
    let url;
    if (twoMode) url=hasScz?('/scz?ch='+c.slug):('/s4u?ch='+c.slug);
    else url='/live?ch='+c.slug+((p||pin)?'&p='+(p||pin):'')+extra;
    lines.push('#EXTINF:-1 tvg-id="'+tvg+'" tvg-logo="'+logo+'" group-title="'+group+'",'+c.name);
    lines.push(P+url);
    n++;
  }
  return lines.join('\n')+'\n';
}
function uso(P) { return [VER,'',
    'PROVIDERS: scz (ScoreZone FHD/HD) | s4u (Sports4U) | ntv | vavoo | daddy','',
    'v13.0:    NESSUNA CASCATA: ogni canale ha un provider FISSO (campo',
    '          prov). ?p=<provider> singolo opzionale (solo se mappato).',
    '          Provider KO -> HTTP 503 pulito (niente schermo nero),',
    '          canale non mappato -> 404. Sky Sport Bar rimosso.','',
    '  /live?ch=<slug>                provider FISSO del canale (nessun fallback)',
    '  /live?ch=<slug>&nf=1           v17: forza il resolve (salta la cache fresca 1.2s)',
    '  /vlang                         v16.0: lingua audio + codec rilevati per canale vavoo',
    '  /scz?ch=<slug>                 solo provider ScoreZone (FHD primo)',
    '  /sz?ch=<slug o nome>           v12.2: ALIAS di /scz (playlist repo)',
    '  /scz?ch=<slug>&sq=hd           forza variante HD (sczb)',
    '  /s4u?ch=<slug>                 solo provider Sports4U (feed migliore)',
    '  /s4u?ch=<slug>&sf=2            feed sports4u N specifico',
    '  /sczfeeds?ch=<slug>            varianti ScoreZone del canale (FHD/HD)',
    '  /s4ufeeds?ch=<slug>            feed sports4u con health/qualita',
    '  /m3u                           playlist M3U completa (?g= gruppo, ?p= provider, ?scz=1 due provider)',
    '  /ntv?ch=<slug> /vavoo?ch=<slug> /daddy?ch=<slug>   stanza provider singola',
    '  /live?ch=<slug>&strict264=1    forza H264',
    '  /player?ch=<slug>              player: frag/MB/disc in tempo reale',
    '  /why?ch=<slug>                 tempi playlist e segmento + validazione (5 provider)',
    '  /diag?ch=<slug>                mostra se emette DISCONTINUITY',
    '  /probe?ch=<slug>               stato plState (lastSeq, clamp)',
    '  /cron                          v14.0: ultimo esito del cron keepalive (tutti i canali, tutti i provider)',
    '  /cron?run=1                    v14.0: giro keepalive manuale subito (?p=<provider> per uno solo)',
    '  /debug                         contatori completi',
    '  /test?name=<p>&ch=<c>          catena completa di risoluzione dei candidati',
    '',
    'v12.1: scz+s4u CABLATI nella cascade (la v12.0 li aveva solo come',
    '       librerie), m3uGen implementata, kaizu rimosso del tutto, mappa',
    '       canali +Football/Legend/DAZN 1/10/11/MediasetExtra/CacciaEPesca.',
    'v11.0: VAVOO full-id + firma vypn.',
    'v14.22: DADDY solo player 2 (catene Turnstile e hdm1 rimosse), NTV via',
    '       ponte NTV_BRIDGE (IP fisso: niente ban switch), VAVOO re-resolve su',
    "       caduta playlist, fallback incrociati eliminati (daddy e' daddy).",
    'v16.0:   guardia LINGUA VAVOO (backend non-italiani/H265 scartati in',
    '       automatico, catalogo: priorita gruppo Italy), refresh segmento vavoo',
    '       (token nuovo, stessa URL).',
    'v17.0:   LIVE EDGE VERO: EXT-X-START NEGATIVO (0 = inizio playlist, non',
    '       il live edge!), TRIM playlist ponte a 2 segmenti, playlist sempre',
    '       fresche (mai stantie: FAST-ZAP/SWR eliminati, rivalida in linea),',
    '       segmenti in STREAMING (niente buffer integrale), timeout seg 7s,',
    '       grazia 45s e ponte KO con playlist buona.',''].join('\n'); }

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
// Provider: matchora, mediahosting, freeshot, timstreams, famelack.
// (v14.22: damitv rimosso: canali TikTok-PNG non servibili dal worker)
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
const FAMELACK_URLS = {
  'eurosport 1': 'https://r.eu.cdn-redge.media/livehls/oeu/mt/live/eurosport_1_it/live.livx/playlist.m3u8',
  'eurosport 2': 'https://r.eu.cdn-redge.media/livehls/oeu/mt/live/eurosport_2_it/live.livx/playlist.m3u8'
};
async function testEp(u, env) {
  if (!diagOk(u, env)) return R('token richiesto: aggiungi &k=<ADMIN_TOKEN>', 200, TXT());
  const name = (u.searchParams.get('name') || '').toLowerCase();
  const chRaw = u.searchParams.get('ch') || '';
  const ch = chRaw.toLowerCase();
  if (!name) return R('uso: /test?name=<matchora|mediahosting|freeshot|timstreams|famelack>&ch=<canale>', 200, TXT());
  const L = ['TVNOW-CF v10.55 /test ' + name + (ch ? ' :: ' + ch : ''), ''];
  try {
    if (name === 'matchora') await testMatchora(ch || 'sky sport calcio', L);
    else if (name === 'mediahosting') await testMediahosting(ch || 'sky sport 24', L);
    else if (name === 'freeshot') await testFreeshot(chRaw || 'SkySport24IT', L);
    else if (name === 'timstreams') await testTimstreams(ch || 'dazn-1-italia', L);
    else if (name === 'famelack') await testFamelack(ch || 'eurosport 1', L);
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
async function testMatchora(ch, L) {
  const r0 = await testGet('https://matchora.pro/api/v1/channels/search?q=' + encodeURIComponent(ch), { 'user-agent': UA_TEST });
  const sb = await r0.text();
  L.push('search: HTTP ' + r0.status + ' | len ' + sb.length);
  let pick = null;
  const re = /\{"name":"([^"]+)","cc":"([A-Z]{2})"[\s\S]{0,300}?"id":"(\d+)"/g; let m;
  while ((m = re.exec(sb)) !== null) { if (m[2] === 'IT') { pick = { name: m[1], cc: m[2], id: m[3] }; break; } if (!pick) pick = { name: m[1], cc: m[2], id: m[3] }; }
  if (!pick) { const f = sb.match(/\{"id":"(\d{3,})"/); if (f) pick = { name: '?', cc: '?', id: f[1] }; }
  if (!pick) { L.push('nessun canale trovato per ' + ch + ' | head: ' + sb.slice(0, 160).replace(/\s+/g, ' ')); return; }
  L.push('canale: ' + pick.name + ' [' + pick.cc + '] id=' + pick.id);
  let url = await matchoraPlay(pick.id, null, L);
  if (!url) {
    const ev = await testGet('https://matchora.pro/api/v1/schedule?live=1', { 'user-agent': UA_TEST });
    const eb = await ev.text();
    const eid = (eb.match(/"id":"([\w-]+)"/) || [])[1];
    L.push('schedule live: HTTP ' + ev.status + ' | evento: ' + (eid || 'nessuno'));
    if (eid) url = await matchoraPlay(pick.id, eid, L);
  }
  if (url) await probePl(url, 'https://matchora.st/', L, 'playlist');
}
async function matchoraPlay(chId, fx, L) {
  const r = await testGet('https://matchora.pro/api/play/' + chId + (fx ? '?fx=' + fx : ''), { 'user-agent': UA_TEST });
  const b = await r.text();
  L.push('play(' + chId + (fx ? ', fx=' + fx : '') + '): HTTP ' + r.status + ' | ' + b.slice(0, 200).replace(/\s+/g, ' '));
  if (r.status >= 400) return null;
  let j = null; try { j = JSON.parse(b); } catch (e) { return null; }
  return (j && j.ready && j.url) ? j.url : null;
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
