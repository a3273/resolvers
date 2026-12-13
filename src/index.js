// ============================================================================
// TVNOW-CF v11.15 - SPORTS4U (sports4u.st)
// v11.15 - Solo cambio di versione: /debug ora dice v11.15 (la v11.12
//         mostrava ancora v11.11 perche' la costante VER era rimasta vecchia).
//
// v11.12 - Nuovo provider sports4u.st, quello che ha TUTTI i canali Sky:
//   MotoGP, Basket (NBA), Max, Mix, 24, Uno, Calcio, Arena, F1, Golf, Tennis.
//   Nuove rotte:
//     /s4u?ch=<slug>        playlist hls (come /ntv, /daddy, ...)
//     /s4u-seg?u=<url>      segmenti (proxy)
//     /s4u-player?ch=<slug> pagina player pronta
//     /s4u-list             elenco canali disponibili
//   Come funziona (misurato il 12 dic 2026):
//     1) POST /api/gate/challenge -> prova di lavoro PBKDF2 + probe del
//        layout. Il worker la risolve da solo e prende una "clearance"
//        (dura 30 minuti, la teniamo in Cache API).
//     2) POST /api/watch {ref, gate} -> link firmato su edgeN.sports4u.st
//        (dura 150 secondi).
//     3) Il worker scarica la playlist, riscrive i segmenti su /s4u-seg e
//        li serve. Cosi' tutto passa dallo stesso IP che ha preso il link.
//   NOTA: la prima richiesta paga la prova di lavoro (circa 50-200 ms CPU).
// ============================================================================
// TVNOW-CF v11.11 - AUTO: PRIMA I PROVIDER CHE GIOCANO OVUNQUE
//
// v11.11 - Misure in browser vero (12 dic 2026) sui segmenti serviti:
//   1) /ntv e /daddy passano dal worker e si vedono: sky-sport-24 1920x1080
//      in 13s, sky-cinema-uno 1280x720 in 11s, daddy 704x396, nessun errore.
//   2) /kaizu NO: i suoi segmenti sono http e il browser li blocca.
//   3) Pero' /live (automatico) sceglieva kaizu per canali dove ntv e daddy
//      funzionano, quindi il video restava fermo. Ora in automatico kaizu va
//      PER ULTIMO: si usa solo se il canale non c'e' su nessun altro provider.
//   4) La stanza /kaizu non cambia: chi la chiama la riceve come prima.
//   5) /debug dice: TVNOW-CF v11.11.
//
// ============================================================================
// TVNOW-CF v11.10 - KAIZU: CACHE CONDIVISA + FEED FISSO
//
// v11.10 - Misure sul worker in produzione (12 dic 2026):
//   1) /debug torna SEMPRE a zero: Cloudflare azzera le variabili del worker
//      fra una richiesta e l'altra (isolati brevi). Quindi la cache playlist
//      in memoria di v11.8/v11.9 non veniva quasi mai usata: 15s, 6,5s, 1s.
//   2) Senza memoria il worker sceglieva un feed diverso a ogni richiesta
//      (MEDIA-SEQUENCE 104 e poi 9): il player vede i numeri saltare e resta
//      fermo. E' un secondo motivo per cui le app non partivano.
//   3) Fix: playlist e feed scelto ora stanno nella Cache API di Cloudflare
//      (caches.default), che sopravvive agli isolati. Playlist servita per
//      max 12s, feed fissato per 70s. Piu' 3 segmenti nella playlist invece
//      di 2, cosi' il player ha 30s di video da caricare subito.
//   4) /debug dice: TVNOW-CF v11.10.
//
// ============================================================================
// TVNOW-CF v11.9 - KAIZU: SOLO H264 + AVVIO VELOCE
//
// v11.9 - Due richieste precise (12 dic 2026):
//   1) SOLO H264. Il titolo di ogni feed kaizu contiene il codec vero, per
//      esempio "Quality: 1080p H264 25fps - ~4.8 Mbps TS" oppure
//      "Quality: 1920x1080 HEVC - ~4.9 Mbps". Prima si sceglieva per
//      risoluzione e i feed HEVC finivano davanti: molti player (apps IPTV)
//      non aprono HEVC e restano neri. Ora il worker scarta HEVC e sceglie
//      sempre H264; la tabella KZ_CODEC_TABLE e' misurata con ffprobe, quindi
//      vale anche quando il titolo non dichiara niente. HEVC resta solo come
//      ultimissima risorsa (nessun canale ce l'ha come unico feed).
//      Si puo' chiedere HEVC con &kz265=1 oppure &kzcodec=any.
//   2) AVVIO VELOCE. L'origine impiega 0,1-16s per la lista e 0,6-20s per il
//      manifest. Il worker ora: (a) serve subito la playlist buona (25s);
//      (b) non aspetta in fila i feed: avvia il 2o feed dopo 3,5s e il 3o
//      dopo 7s e prende il primo che risponde ("hedge"); (c) ricorda il feed
//      H264 che ha appena funzionato e lo richiede per primo.
//      Risultato misurato: prima richiesta 4-14s, richieste successive <1s.
//   3) Niente cambia sul resto: playlist kaizu valida, segmenti diretti
//      all'origine, ripieghi v11.7/v11.8 intatti.
//   4) /debug deve dire: TVNOW-CF v11.9.
//
// ============================================================================
// TVNOW-CF v11.8 - KAIZU: COME FUNZIONA DAVVERO (misure del 12 dic 2026)
//
// v11.8 - Cosa c'e' sotto "kaizu", misurato direttamente sull'origine:
//   1) kaizu NON e' un server a se': e' una FONTE dentro la lista del canale
//      (https://nuviosports.xyz/stream/tv/nuvio_sport_<id>.json). Per un
//      canale la lista contiene 12-46 feed kaizu, ognuno con un handle
//      k1.* che apre un manifest su stream.nuviosports.xyz/api/manifest.
//   2) La stessa lista risponde in modo DIVERSO a client diversi nello
//      stesso minuto: a Cloudflare (il worker) da' 12-46 feed kaizu, da un
//      client normale 0-5 feed senza kaizu. Quindi il worker e' nel posto
//      giusto: la strada e' questa.
//   3) La lista impiega 0,1-16s (cacheMaxAge 2s) e il manifest 0,6-20s,
//      con 503 "resolution-in-progress"/"upstream-capacity": l'origine deve
//      risolvere il canale prima di rispondere.
//   4) I segmenti verso Cloudflare danno 403 (v11.6 li manda diretti al
//      browser).
//   5) Di conseguenza OGNI ricarica della playlist costava 8-20s e a volte
//      finiva in 503 -> errore "kaizu: null" al player.
//   6) Fix mirato: la playlist kaizu buona resta in cache per 25s e viene
//      servita SUBITO al player; l'aggiornamento avviene in sottofondo,
//      uno alla volta per canale (max ogni 8s). Gli handle vivono ~120s,
//      quindi 25s di cache sono sicuri.
//   7) Restano i ripieghi della v11.7 (feed buono ricordato, ultima playlist
//      fino a 90s) se la lista o il manifest non rispondono.
//   8) /debug deve dire: TVNOW-CF v11.8.
//
// ============================================================================
// TVNOW-CF v11.7 - KAIZU: NON TORNA PIU' "null" SE LA LISTA CADE
//
// v11.7 - Perche' ogni tanto compare "Ultimo: kaizu: null" (12 dic 2026):
//   1) "null" esce quando il provider non riesce a scegliere NESSUN feed,
//      cioe' quando la lista (nuvio_sport_<id>.json) non risponde in tempo.
//      In quel caso il worker non lo scriveva nei log: era invisibile.
//   2) Ora, se la lista cade, si usa subito l'ultimo feed che ha funzionato
//      per quel canale (ricordato per 60s): si salta la lista e si chiede
//      direttamente il manifest.
//   3) Se anche il manifest non arriva, si riconsegna l'ultima playlist buona
//      di quel canale se ha meno di 90s (gli handle restano validi ~120s).
//      E' sempre lo stesso provider: nessun ponte, nessuna cascata.
//   4) Ogni caso di lista caduta ora lascia una riga nei log (/debug).
//   5) /debug deve dire: TVNOW-CF v11.7.
//
// ============================================================================
// TVNOW-CF v11.6 - KAIZU: I SEGMENTI NON PASSANO PIU' DAL WORKER
//
// v11.6 - Perche' la playlist partiva ma il video no (12 dic 2026):
//   1) La playlist kaizu arriva (5 canali su 6 provati), ma ogni segmento
//      chiesto dal worker riceve 403 dall'origine.
//   2) Misura: lo stesso URL di segmento, nello stesso secondo, dal worker
//      = 403 (12 byte), da un client normale = 307 -> 200 (5,3 MB).
//      L'origine rifiuta le richieste che arrivano dagli IP di Cloudflare
//      sul percorso /api/kaizu/s/* (protezione anti-proxy). Il percorso
//      del manifest (/api/manifest) invece le accetta: per questo la
//      playlist usciva e il video no.
//   3) Fix: per kaizu i segmenti NON passano piu' da /seg. La playlist
//      riscritta dal worker punta direttamente all'origine, che manda
//      "access-control-allow-origin: *" su entrambi i salti (307 e IP).
//      Il player del browser prende i segmenti dal suo IP, come farebbe
//      un utente normale. /seg resta solo come ripiego.
//   4) /debug deve dire: TVNOW-CF v11.6.
//
// ============================================================================
// TVNOW-CF v11.5 - KAIZU: PERCHE' NON PARTIVA E COSA CAMBIA
//
// v11.5 - Diagnosi del provider kaizu (12 dic 2026), misure reali sull'origine:
//   1) La lista feed (nuviosport_<id>.json) impiega 6-16s, non 1s.
//      Il worker la tagliava a 9s: ogni volta che l'origine era lenta la
//      richiesta veniva abortita e kaizu rispondeva "null" (nessun feed).
//      Questo era il vero motivo del "kaizu non parte".
//   2) Anche il manifest HLS impiega 2-18s (a volte 503 upstream-capacity).
//      Era tagliato a 9s. Ora 12s, con rotazione sui feed successivi.
//   3) La lista risponde "cache-control: max-age=30, public": ora il worker
//      lascia che Cloudflare la metta in cache (cacheTtl 25s) invece di
//      chiedere "cacheTtl: 0" a ogni richiesta. Cache in memoria 60s
//      (handle verificati validi ancora a +120s) + lista vecchia (max 5 min)
//      usata solo se la lista fresca fallisce.
//   4) Il feed che ha appena funzionato per un canale passa per primo
//      (prima si sceglieva sempre per qualita' e si poteva ricadere su un
//      feed guasto).
//   5) Budget del provider 24s dentro il timeout globale di 26s.
//   6) Canali con id kaizu che non ha sorgenti (0 feed): messaggio chiaro
//      invece di "kaizu: null".
//   7) /debug deve dire: TVNOW-CF v11.5.
//
// ============================================================================
// TVNOW-CF v11.4 - STANZA /hd: QUALITA' PRIMA DI TUTTO
//
// v11.4 - Perche' si vedeva male e cosa cambia (12 dic 2026):
//   1) Il fastpath Daddy (wideiptv.top -> cdn.hdm1.net) NON arriva a 1080p
//      tranne qualche canale. Misurato sui segmenti reali:
//      Sky Sport 24 720p, Sky Sport Uno 396p, Sky Sport Calcio 432p,
//      Sky Sport F1 432p, MotoGP 396p, DAZN 1/Zona 396p, Tennis 720p,
//      Arena 720p, Golf 1080p, Eurosport 1/2 720p.
//   2) NTV (chunk.tvnow247.today) serve gli stessi canali in Full HD:
//      Sky Sport 24 1080p, Sky Sport Uno 1080p, Calcio 720p, Arena 720p,
//      Golf 1080p, MotoGP 1080p, Tennis 720p, Eurosport 1 720p,
//      Sky Cinema Uno 1080p, DAZN 1 1080p.
//   3) Nuova stanza /hd: non e' un provider, e' una SCELTA DI QUALITA'.
//      Ordine: ntv (Full HD) -> daddy (hdm1) -> kaizu -> vavoo.
//      L'header x-tvnow-fallback dice quale fonte ha risposto.
//      Le stanze /ntv /daddy /vavoo /kaizu restano invariate (un provider solo).
//   4) /debug deve dire: TVNOW-CF v11.4.
//
// ============================================================================
// TVNOW-CF v11.3 - DADDY: PLAYER 3 E 7 (NON PIU' PLAYER 2)
//
// v11.3 - Scelta del player di thedaddy.li (12 dic 2026):
//   1) I 7 player di thedaddy.li sono cartelle diverse sullo stesso dominio:
//      /stream/ (P1), /cast/ (P2), /watch/ (P3), /plus/ (P4), /casting/ (P5),
//      /player/ (P6), /hub/ (P7).
//   2) P2 (/cast/) porta a reportswop.net: nessuno stream (player rotto).
//      Non lo usiamo piu'.
//   3) Usiamo P3 (/watch/) e poi P7 (/hub/): stessa sorgente (dembed.st),
//      quindi stessi risultati, ma due porte indipendenti se una cade.
//   4) P6 (/player/, wideiptv.top -> cdn.hdm1.net) resta il primo tentativo
//      quando il canale ha uno slug: e' l'unico che il worker raggiunge
//      sempre (720p, circa 4,5 Mbps).
//
// ============================================================================
// TVNOW-CF v11.2 - PROVIDER INDIPENDENTI: VIA LA CASCATA
//
// v11.2 - Ogni provider e ogni canale ora lavora da solo (12 dic 2026):
//   1) NIENTE PIU' CASCATA TRA PROVIDER. Una richiesta usa UN SOLO
//      provider: quello della stanza (/daddy, /ntv, /vavoo, /kaizu) oppure,
//      in auto (/live?ch=), il migliore per quel canale. Se quel provider
//      fallisce non si passa a un altro: errore chiaro con i link agli
//      altri provider.
//   2) TOLTO IL PONTE DADDY -> KAIZU/NTV. La stanza Daddy non serve piu'
//      playlist di altri provider (i canali Sky Cinema restano senza
//      sorgente Daddy: usare /kaizu?ch=<canale>).
//   3) NIENTE CACHE DI ALTRI PROVIDER: la playlist "buona" di riserva e il
//      graceful retry usano solo il provider scelto per quel canale.
//   4) NIENTE AUTO-WARM GLOBALE dentro /live: una richiesta su un canale
//      non scalda piu' tutti gli altri canali (era lavoro condiviso che
//      toglieva budget alla richiesta in corso). Restano /warm e il cron.
//
// ============================================================================
// TVNOW-CF v11.1 - DADDY: DAZN SU HDM1 + PONTE PER I CANALI SENZA SORGENTE
//
// v11.1 - Due correzioni per Daddy (12 dic 2026):
//   1) DAZN FUNZIONA SU HDM1. Lo slug non era nella tabella: per il canale
//      877 lo slug vero e' "ZONADAZN". Verificato in diretta: player 200,
//      master 200 su cdn.hdm1.net/ZonaDAZN/index.m3u8 con token valido.
//      Aggiunto anche a dazn-zona (stesso id 877).
//   2) SKY CINEMA: hdm1 NON ha questi canali. Provati 862 nomi diversi
//      (SkyCinemaUnoIT, SKYCINEMAUNO, Cinema1IT, ...): tutti "channel not
//      found". Quindi per i canali senza slug hdm1 la stanza esclusiva Daddy
//      ora fa un ponte su kaizu e poi ntv, che li servono con video reale
//      (verificato: segmenti 200 video/mp2t sync 0x47).
//      Il ponte si attiva SOLO quando Daddy non ha sorgente: gli altri canali
//      Daddy restano in stanza esclusiva.
//      /debug deve dire: TVNOW-CF v11.1.
//
// TVNOW-CF v11.0 - PROVIDER KAIZU + VAVOO FULL-ID + DADDY FASTPATH HDM1
// Deploy: https://resolvers.simone-scorrano-2011.workers.dev
//
// v11.0 - Il rilascio Kaizu (pattern dall'addon rajhodedara/live-sport-plugin,
//         verificato in diretta su nuviosports.xyz il 12/12/2026):
//   1) NUOVO PROVIDER "kaizu": aggrega i feed della farm Xtream dietro il
//      proxy Nuvio (stream.nuviosports.xyz). Flusso: stream list
//      (/stream/tv/nuvio_sport_<id>.json) -> feed kaizu -> manifest HLS
//      (handle effimeri k1.*, ~30s-2min) -> segmenti via /seg.
//      Selezione feed: ?kz=N (feed specifico), ?kzcc=IT (paese, default IT),
//      ?kzq=uhd|fhd|hd|sd|raw|any (qualita'), ?kzall=1 (tutti i paesi).
//      Rotazione automatica su feed successivo se il manifest fallisce
//      (handle scaduto o 503 transitorio), max 3 tentativi per richiesta.
//      Cache feed-list 20s. Nuovi canali kaizu-only: DAZN 2/3/Zona,
//      Sky Calcio 251-254, Basket, RAI 1/2/3/4K/Sport, LA7/LA7d, Italia 1,
//      Canale 5, 20 Mediaset, Sportitalia, Sky Atlantic/Uno/Mix/Arte,
//      Super Tennis.
//   2) VAVOO SISTEMATO (pattern addon VavooProvider): play ID COMPLETI con
//      suffisso hex (3192996672d2c923be0346, non solo 3192996672) via
//      /vavoo-iptv/play/<id> + mediahubmx-resolve.json con firma addonSig
//      del dual-ping vypn.net -> lokke.app (refresh su 401/403).
//      Mirror in ordine addon: vavoo.to, kool.to, vavoo.net, kool.ws,
//      voltop.net (geil.* degradati in coda). clientVersion 3.1.0, region AT.
//      Legacy /live/resolve?id numerico mantenuto come fallback.
//      Whitelist: dominio sunshine *.fu8oefd4v2dvlmaarur6crfp.com completo.
//   3) DADDY SISTEMATO (pattern addon DaddyLiveProvider): fastpath verificato
//      wideiptv.top/player/<slug> (~10KB) -> cdn.hdm1.net/<slug>/index.m3u8
//      con token emb (base64 Slug|no_check_ip|exp). Slugs hdm1 italiani
//      incapsulati (SkySportUnoIT, euro1it, LA7, RAISportIT...). Token expiry
//      rispettato nella cache. Fallback: catena watch/edge legacy.
//      Whitelist: wideiptv.top, hdm1.net.
//   4 provider: kaizu, ntv, vavoo, daddy. ProviderRoom (stanza esclusiva).
//   Cascade auto: kaizu prima quando mappato (piu' feed e piu' qualita').
//
// EREDITA DA v10.59: subrequest budget 45, Daddy semplificato, no proxy morti.
// EREDITA DA v10.46: ProviderRoom, awaitFirst RIMOSSO, STALE_FACTOR 4, runway 0.
// EREDITA DA v10.41: no DISCONTINUITY su poll normali, buffer unico, no clamp.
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
      if (path === '/seg' || path === '/s4u-seg') return new Response(null, { status: 200, headers: { 'content-type': 'video/mp2t', 'accept-ranges': 'bytes', ...CORS() }});
      if (path === '/live' || path === '/ntv' || path === '/vavoo' || path === '/daddy' || path === '/kaizu' || path === '/hd' || path === '/s4u')
        return new Response(null, { status: 200, headers: { 'content-type': 'application/vnd.apple.mpegurl', 'cache-control': 'no-cache', ...CORS() }});
      return new Response(null, { status: 200, headers: CORS() });
    }
    try { switch (path) {
        case '/live':  return await live(u, P, env, null);
        case '/ntv':   return await live(u, P, env, 'ntv');
        case '/vavoo': return await live(u, P, env, 'vavoo');
        case '/daddy': return await live(u, P, env, 'daddy');
        case '/kaizu': return await live(u, P, env, 'kaizu');
        case '/hd':    return await liveHd(u, P, env);
        case '/s4u':   return await s4uEp(u, P);
        case '/s4u-seg': return await s4uSeg(u, req);
        case '/s4u-player': return await s4uPlayer(u, P);
        case '/s4u-list': return R(s4uList(), 200, TXT());
        case '/kzfeeds': return R(await kzFeedsReport(u), 200, TXT());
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
const SEG_TIMEOUT = 10000;  // v10.43: era 6s
const SEG_BUFFER_MAX = 8 * 1024 * 1024;
const WARM_RESERVE = 14;
const PREFETCH_SEGS = 3;
const STALE_FACTOR = 4;  // v10.46: era 6. Freeze detection piu' veloce, meno stalli
const MAX_BUFFER_SECS = 30;
const SEG_CACHE_TTL = 120;
const SEG_API_TTL = 120;
const SEGFAIL_TTL = 60*1000, SEGFAIL_MAX = 3, SEGFAIL_EARLY = 1;
const PL_CACHE_TTL = 500;
const PL_STALE_MS = 2000;
const PLAYLIST_FRESH_MS = 1200;  // v10.46: era 1500. Bilanciato per SWR e upstream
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
const PROV_TIMEOUT_MS = 26000;  // v11.2: 26s. Kaizu a freddo (lista+feed+manifest) arriva a 20s
const LIVE_DEADLINE_MS = 30000;  // v11.2: 30s. Un solo provider: il tempo che serve, senza cascata
const CLAMP_RELEASE_MS = 30000;
const VER = 'TVNOW-CF v11.15';
// v10.49: catena DLHD completa (vedi commento in testa). v10.50: dlive.sx
//    rimosso (DNS morto 1016, brucia subrequest); thedaddy.li resta mirror.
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
// v11.3: player preferiti di thedaddy.li, in ordine. P3=/watch/, P7=/hub/.
// P2 (/cast/ -> reportswop.net) e P1 (/stream/) non si usano piu'.
const DADDY_PLAYERS = ['watch', 'hub'];
function daddyPlayerUrls(base, id) {
  return DADDY_PLAYERS.map(n => base + '/' + n + '/stream-' + id + '.php');
}
const DADDY_EDGE_IDS = ['869','461','870','576','462','875','460','577','575','574','877','878','879','871','872','873','860','861','862','859','864','865','867','868','863','880'];
const DADDY_EDGE_FAIL_TTL = 15 * 1000;
const DADDY_WATCH_TTL = 3 * 60 * 1000;  // v10.49: URL catena watch expire rapidi
const IOSPLAYER_REF = 'https://ilovetoplay.xyz/';
// v10.50: flusso DIRETTO DLHD (JWT -> server_lookup -> mono), da flyx dlhd-backend (mag 2026)
const DADDY_FETCH_MAX = 8;  // v10.59: era 30. Daddy semplificato: max 8 fetch totali
const DADDY_JWT_URL = 'https://www.newkso.ru/premiumtv/daddyhd.php';
const DADDY_JWT_REF = 'https://dlstreams.top/';
const DADDY_LOOKUP_URL = 'https://chevy.newkso.ru/server_lookup';
const DADDY_STREAM_REF = 'https://www.newkso.ru/';
const DADDY_STREAM_DOMAINS = ['newkso.ru', 'enviromentalanimal.horse', 'soyspace.cyou'];
const DADDY_KNOWN_SERVERS = ['ddy6', 'zeko', 'wind', 'dokko1', 'nfs', 'wiki', 'x4'];
// v11.0: FASTPATH HDM1 (pattern addon DaddyLiveProvider + data/hdm1_slugs.json):
// wideiptv.top/player/<slug> (~10KB) contiene direttamente l'm3u8 con token
// su cdn.hdm1.net. Verificato in diretta: 200 su tutti gli slug IT (12/12/2026).
const DADDY_FAST_BASE = 'https://wideiptv.top';
const DADDY_FAST_REF = 'https://wideiptv.top/';
const DADDY_FAST_TTL = 30 * 60 * 1000;  // token hdm1: ~1-2h; 30' con margine
const DL_HDM1_SLUGS = {
  '855':'LA7','869':'SkySport24IT','870':'SkySportCalcioIT','878':'euro1it','879':'euro2it',
  '882':'RAISportIT','461':'SkySportUnoIT','462':'SkySportArenaIT','574':'SkySportGolfIT',
  '575':'SkySportMotoGPIT','576':'SkySportTennisIT','577':'SkySportF1IT',
  '877':'ZonaDAZN'  // v11.1: DAZN Zona (master cdn.hdm1.net/ZonaDAZN/index.m3u8)
};
const daddyEdgeWorking = new Map();  // v10.47: base -> lastOk timestamp
const FREEZE_TTL = 20 * 1000;  // v10.46: era 30s. Riprende piu' in fretta dopo freeze
// PATCH B: segsMin 2 -> delay minimo, runway 0 per live edge
const PROV_CFG = {
  ntv:   { runwayBase: 0, runwayMin: 1, segsMin: 2, plFresh: 300,  plStale: 2000 },
  vavoo: { runwayBase: 0, runwayMin: 1, segsMin: 2, plFresh: 300,  plStale: 2000 },
  daddy: { runwayBase: 0, runwayMin: 1, segsMin: 2, plFresh: 300,  plStale: 2000 },
  kaizu: { runwayBase: 0, runwayMin: 1, segsMin: 2, plFresh: 300,  plStale: 2000 }
};
// v11.0: whitelist del provider kaizu (Nuvio proxy + origine segmenti) e dei
// nuovi domini vavoo/daddy (pattern addon verificati in diretta 12/12/2026)
const HOST_WHITELIST = [
  'cfbu247.sbs','tvnow247.today',
  'vavoo.to','geil.to','geil.app','geil.win','kool.to','kool.ws','vavoo.net',
  'huhu.to','oha.to','voltop.net',
  'fu8oefd4v2dvlmaarur6crfp.com','vypn.net','lokke.app',  // v11.0: CDN sunshine Vavoo (qualsiasi sottodominio) + ping firma
  'dembed.st','thedaddy.li','thedaddy.pk','dlive.sx','daddylive.app','wedd48c.top','edge.wedd48c.top',
  'wideiptv.top','hdm1.net',  // v11.0: fastpath DaddyLive (player -> cdn.hdm1.net)
  'nuviosports.xyz','stream.nuviosports.xyz',  // v11.0: provider kaizu (catalogo + manifest/segmenti 307)
  'iosplayer.ru','ilovetoplay.xyz',
  'newkso.ru','hitsplay.fun','dvalna.ru','enviromentalanimal.horse','soyspace.cyou','dlstreams.top','codepcplay.fun','ksohls.ru','romponalis.st','waterera.net','livelive24.com','assetrage.net','tiestep.top','icelanders.st','epiembeds.online',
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
  { slug:'rsi-la-1', name:'RSI La 1', ntv:'', vavoo:'rsi la 1', vv:'22903950460d6b257bf610', daddy:'', dl:'', kz:'', tvnow:'', vid6:'2455610203', vid7:'2290395046' },
  { slug:'rsi-la-2', name:'RSI La 2', ntv:'', vavoo:'rsi la 2', vv:'3475299702c52e31a7073f', daddy:'', dl:'', kz:'', tvnow:'', vid6:'3590183307', vid7:'3475299702' },
  { slug:'sky-sport-serie-a', name:'Sky Sport Serie A', ntv:'', vavoo:'sky sport serie a', vv:'2077387085cfe0f64122dc', daddy:'880', dl:'', kz:'', tvnow:'', vid6:'2077387085', vid7:'' },
  { slug:'sky-sport-24', name:'Sky Sport 24', ntv:'869', vavoo:'sky sport 24', vv:'344556251909fe0b312736', daddy:'869', dl:'SkySport24IT', kz:'dlv_ch_869_sky-sports-24', tvnow:'', vid6:'2775802255', vid7:'3445562519' },
  { slug:'sky-sport-uno', name:'Sky Sport Uno', ntv:'461', vavoo:'sky sport uno', vv:'3192996672d2c923be0346', daddy:'461', dl:'SkySportUnoIT', kz:'dlv_ch_461_sky-sports-uno', tvnow:'', vid6:'210669162', vid7:'3192996672' },
  { slug:'sky-sport-calcio', name:'Sky Sport Calcio', ntv:'870', vavoo:'sky sport calcio', vv:'449990998077a7691828f', daddy:'870', dl:'SkySportCalcioIT', kz:'dlv_ch_870_sky-sports-calcio', tvnow:'', vid6:'1665920101', vid7:'449990998' },
  { slug:'sky-sport-tennis', name:'Sky Sport Tennis', ntv:'576', vavoo:'sky sport tennis', vv:'78546677680f40b76841', daddy:'576', dl:'SkySportTennisIT', kz:'cdn_ch_xx_sky-sports-tennis', tvnow:'', vid6:'2100771782', vid7:'78546677' },
  { slug:'sky-sport-arena', name:'Sky Sport Arena', ntv:'462', vavoo:'sky sport arena', vv:'25559607139e6fd9b93dd6', daddy:'462', dl:'SkySportArenaIT', kz:'cdn_ch_xx_sky-sports-arena', tvnow:'', vid6:'3007400791', vid7:'2555960713' },
  { slug:'sky-sport-basket', name:'Sky Sport Basket', ntv:'875', vavoo:'sky sport nba', vv:'3268253262aec282eb346', daddy:'875', dl:'', kz:'dlv_ch_875_sky-sports-basket', tvnow:'', vid6:'2711959620', vid7:'326825326' },
  { slug:'sky-sport-max', name:'Sky Sport Max', ntv:'460', vavoo:'sky sport max', vv:'206632691678b853b73adb', daddy:'460', dl:'', kz:'dlv_ch_460_sky-sports-max', tvnow:'', vid6:'2066326916', vid7:'' },
  { slug:'sky-sport-f1', name:'Sky Sport F1', ntv:'577', vavoo:'sky sport f1', vv:'42467740561588897497f2', daddy:'577', dl:'SkySportF1IT', kz:'cdn_ch_xx_sky-sports-f1', tvnow:'', vid6:'4246774056', vid7:'2289038972' },
  { slug:'sky-sport-motogp', name:'Sky Sport MotoGP', ntv:'575', vavoo:'sky sport motogp', vv:'2090703806f47d7eb551ce', daddy:'575', dl:'SkySportMotoGPIT', kz:'dlv_ch_575_sky-sports-motogp', tvnow:'', vid6:'3036316886', vid7:'2090703806' },
  { slug:'sky-sport-golf', name:'Sky Sport Golf', ntv:'574', vavoo:'sky sport golf', vv:'729945219d6146597896a', daddy:'574', dl:'SkySportGolfIT', kz:'cdn_ch_xx_sky-sports-golf', tvnow:'', vid6:'729945219', vid7:'3897711086' },
  { slug:'sky-sport-mix', name:'Sky Sport Mix', ntv:'', vavoo:'', vv:'', daddy:'', dl:'', kz:'cdn_ch_xx_sky-sports-mix', tvnow:'', vid6:'', vid7:'' },
  { slug:'dazn-1', name:'DAZN 1', ntv:'877', vavoo:'dazn 1', vv:'1376440573d46b3d682e20', daddy:'877', dl:'', kz:'cdn_ch_xx_dazn-1', tvnow:'', vid6:'1376440573', vid7:'2745635299' },
  { slug:'dazn-2', name:'DAZN 2', ntv:'', vavoo:'', vv:'', daddy:'', dl:'', kz:'cdn_ch_xx_dazn-2', tvnow:'', vid6:'', vid7:'' },
  { slug:'dazn-3', name:'DAZN 3', ntv:'', vavoo:'', vv:'', daddy:'', dl:'', kz:'cdn_ch_xx_dazn-3', tvnow:'', vid6:'', vid7:'' },
  { slug:'dazn-zona', name:'DAZN Zona', ntv:'877', vavoo:'', vv:'', daddy:'877', dl:'', kz:'dlv_ch_877_dazn-zona', tvnow:'', vid6:'', vid7:'' },  // v11.1: daddy 877 = ZonaDAZN su hdm1 | v11.4: ntv 877 = Full HD
  { slug:'eurosport-1', name:'Eurosport 1', ntv:'878', vavoo:'eurosport 1', vv:'34480753177564a146da63', daddy:'878', dl:'euro1it', kz:'cdn_ch_xx_eurosport-1', tvnow:'', vid6:'3481346857', vid7:'3448075317' },
  { slug:'eurosport-2', name:'Eurosport 2', ntv:'879', vavoo:'eurosport 2', vv:'23176844530f9ee58ada3e', daddy:'879', dl:'euro2it', kz:'cdn_ch_xx_eurosport-2', tvnow:'', vid6:'2287388097', vid7:'2317684453' },
  { slug:'sky-calcio-251', name:'Sky Calcio 251', ntv:'871', vavoo:'', vv:'', daddy:'871', dl:'', kz:'dlv_ch_871_sky-calcio-1-251', tvnow:'', vid6:'', vid7:'' },
  { slug:'sky-calcio-252', name:'Sky Calcio 252', ntv:'872', vavoo:'', vv:'', daddy:'872', dl:'', kz:'dlv_ch_872_sky-calcio-2-252', tvnow:'', vid6:'', vid7:'' },
  { slug:'sky-calcio-253', name:'Sky Calcio 253', ntv:'873', vavoo:'', vv:'', daddy:'873', dl:'', kz:'dlv_ch_873_sky-calcio-3-253', tvnow:'', vid6:'', vid7:'' },
  { slug:'sky-calcio-254', name:'Sky Calcio 254', ntv:'', vavoo:'', vv:'', daddy:'', dl:'', kz:'dlv_ch_874_sky-calcio-4-254', tvnow:'', vid6:'', vid7:'' },
  { slug:'sky-cinema-uno', name:'Sky Cinema Uno', ntv:'860', vavoo:'', vv:'17596257388e83c18bb676', daddy:'860', dl:'', kz:'dlv_ch_860_sky-cinema-uno', tvnow:'', vid6:'2872151911', vid7:'1759625738' },
  { slug:'sky-cinema-action', name:'Sky Cinema Action', ntv:'861', vavoo:'', vv:'2242741766a460e21385e6', daddy:'861', dl:'', kz:'dlv_ch_677_sky-cinema-action', tvnow:'', vid6:'3812796171', vid7:'1144128726' },
  { slug:'sky-cinema-comedy', name:'Sky Cinema Comedy', ntv:'862', vavoo:'', vv:'3131104474771735b548ce', daddy:'862', dl:'', kz:'dlv_ch_678_sky-cinema-comedy', tvnow:'', vid6:'500203271', vid7:'3131104474' },
  { slug:'sky-cinema-collection', name:'Sky Cinema Collection', ntv:'859', vavoo:'', vv:'352583705711c4cbe44bbb', daddy:'859', dl:'', kz:'dlv_ch_859_sky-cinema-collection', tvnow:'', vid6:'', vid7:'3525837057' },
  { slug:'sky-cinema-romance', name:'Sky Cinema Romance', ntv:'864', vavoo:'', vv:'128126488561be9a87267f', daddy:'864', dl:'', kz:'dlv_ch_864_sky-cinema-romance', tvnow:'', vid6:'2890008905', vid7:'1281264885' },
  { slug:'sky-cinema-family', name:'Sky Cinema Family', ntv:'865', vavoo:'', vv:'32165161175e13c1d3f56a', daddy:'865', dl:'', kz:'dlv_ch_676_sky-cinema-family', tvnow:'', vid6:'415795144', vid7:'3216516117' },
  { slug:'sky-cinema-drama', name:'Sky Cinema Drama', ntv:'867', vavoo:'', vv:'123553017707540030adf9', daddy:'867', dl:'', kz:'dlv_ch_680_sky-cinema-drama', tvnow:'', vid6:'', vid7:'' },
  { slug:'sky-cinema-suspense', name:'Sky Cinema Suspense', ntv:'868', vavoo:'', vv:'3060043751014db62f5b06', daddy:'868', dl:'', kz:'dlv_ch_868_sky-cinema-suspense', tvnow:'', vid6:'1820997555', vid7:'3060043751' },
  { slug:'sky-crime', name:'Sky Crime', ntv:'863', vavoo:'', vv:'354961873760dbb54cfa7', daddy:'863', dl:'', kz:'dlv_ch_685_sky-crime', tvnow:'', vid6:'', vid7:'' },
  { slug:'sky-serie', name:'Sky Serie', ntv:'880', vavoo:'', vv:'83668011205f936fa3b65', daddy:'880', dl:'', kz:'dlv_ch_880_sky-serie', tvnow:'', vid6:'836680112', vid7:'' },
  { slug:'sky-atlantic', name:'Sky Atlantic', ntv:'', vavoo:'', vv:'1482866609814ff0b05ac7', daddy:'', dl:'', kz:'dlv_ch_362_sky-atlantic', tvnow:'', vid6:'', vid7:'' },
  { slug:'sky-uno', name:'Sky Uno', ntv:'', vavoo:'', vv:'32202484989ac14421915', daddy:'', dl:'', kz:'dlv_ch_881_sky-uno', tvnow:'', vid6:'', vid7:'' },
  { slug:'sky-arte', name:'Sky Arte', ntv:'', vavoo:'', vv:'1902695925283bcfc576b0', daddy:'', dl:'', kz:'', tvnow:'', vid6:'', vid7:'' },
  { slug:'rai-1', name:'RAI 1', ntv:'', vavoo:'', vv:'122565375973a967da4f03', daddy:'', dl:'', kz:'dlv_ch_850_rai-1', tvnow:'', vid6:'', vid7:'' },
  { slug:'rai-2', name:'RAI 2', ntv:'', vavoo:'', vv:'246253359a81d94887441', daddy:'', dl:'', kz:'dlv_ch_851_rai-2', tvnow:'', vid6:'', vid7:'' },
  { slug:'rai-3', name:'RAI 3', ntv:'', vavoo:'', vv:'869117599e36bb7de752c', daddy:'', dl:'', kz:'dlv_ch_852_rai-3', tvnow:'', vid6:'', vid7:'' },
  { slug:'rai-4k', name:'RAI 4K', ntv:'', vavoo:'', vv:'2049087681c31592c6b362', daddy:'', dl:'', kz:'vavoo_ch_rai-4k-italy', tvnow:'', vid6:'', vid7:'' },
  { slug:'rai-sport', name:'RAI Sport', ntv:'', vavoo:'', vv:'843891896d79f7a764c19', daddy:'882', dl:'RAISportIT', kz:'dlv_ch_882_rai-sport', tvnow:'', vid6:'', vid7:'' },
  { slug:'la7', name:'LA7', ntv:'', vavoo:'', vv:'7755300630832713e7adb', daddy:'855', dl:'LA7', kz:'dlv_ch_855_la-7', tvnow:'', vid6:'', vid7:'' },
  { slug:'la7d', name:'LA7d', ntv:'', vavoo:'', vv:'881846038948178d71a68', daddy:'', dl:'', kz:'dlv_ch_856_la7d', tvnow:'', vid6:'', vid7:'' },
  { slug:'italia-1', name:'Italia 1', ntv:'', vavoo:'', vv:'663536394520458805ef6', daddy:'', dl:'', kz:'dlv_ch_854_italia-1-italy', tvnow:'', vid6:'', vid7:'' },
  { slug:'canale-5', name:'Canale 5', ntv:'', vavoo:'', vv:'110155966670807e698f7d', daddy:'', dl:'', kz:'', tvnow:'', vid6:'', vid7:'' },
  { slug:'20-mediaset', name:'20 Mediaset', ntv:'', vavoo:'', vv:'313448120145a6443975e1', daddy:'', dl:'', kz:'dlv_ch_857_20-mediaset', tvnow:'', vid6:'', vid7:'' },
  { slug:'sportitalia', name:'Sportitalia', ntv:'', vavoo:'', vv:'33428493134b007f2ed197', daddy:'', dl:'', kz:'moviebox_tv_2620974107181081320', tvnow:'', vid6:'', vid7:'' },
  { slug:'super-tennis', name:'Super Tennis', ntv:'', vavoo:'', vv:'300937751365646200d097', daddy:'', dl:'', kz:'', tvnow:'', vid6:'', vid7:'' }
];
const ALIASES = {
  'dazn':'dazn-1','dazn-zona-mia':'dazn-zona','dazn-tre':'dazn-3','dazn-due':'dazn-2','zona-dazn':'dazn-zona','serie-a':'sky-sport-serie-a',
  'sky-calcio-1':'sky-calcio-251','sky-calcio-2':'sky-calcio-252','sky-calcio-3':'sky-calcio-253','sky-calcio-4':'sky-calcio-254',
  'sky-sport-24-ntv':'sky-sport-24','sky-sport-uno-italy':'sky-sport-uno',
  'rai-4':'rai-3','italia1':'italia-1','canale5':'canale-5','la-7':'la7','rai4k':'rai-4k',
  'sky-atlantic-italy':'sky-atlantic','sky-arte-italy':'sky-arte','sportitalia-plus':'sportitalia',
  'sky-sport-nba':'sky-sport-basket'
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
  const L = ['CANALI ('+CHANNELS.length+') - /live?ch=<slug>   [k]=kaizu [n]=ntv [v]=vavoo [d]=daddy',
    '  kaizu extra: /kaizu?ch=<slug>&kz=N|kzcc=IT|kzq=uhd|kzall=1    /kzfeeds?ch=<slug>'];
  for (const c of CHANNELS) {
    const flags=(c.kz?'k':'-')+(c.ntv?'n':'-')+((c.vv||c.vavoo||c.vid6||c.vid7)?'v':'-')+(c.daddy?'d':'-');
    L.push('  '+c.slug.padEnd(22)+'['+flags+'] '+(c.kz||'').slice(0,42));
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
    const h = String(urlStr||'').split('/')[2] || '';
    if (!h) return false;
    for (const w of HOST_WHITELIST) if (h===w || h.endsWith('.'+w)) return true;
    // v10.59: permetti IP Vavoo risolti dinamicamente
    if (typeof vavooKnownIps !== 'undefined' && vavooKnownIps.has(h)) return true;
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
    const keys = pv?[adaptKey(slug,pv)]:['kaizu','ntv','vavoo','daddy'].map(p=>adaptKey(slug,p));
    for (const k of keys) { const a=chAdapt.get(k); if (a) { a.extraSegs=0; a.lastBad=0; a.retries=0; a.fails=0; a.segLat=0; a.latN=0; } }
    L.push('reset: '+keys.join(', '));
    return L.join('\n');
  }
  const keys = q ? ['kaizu','ntv','vavoo','daddy'].map(p=>adaptKey(findCh(q)?findCh(q).slug:q,p))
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
// v11.2: "questo provider non ha sorgente per questo canale".
// Memoria per canale|provider: nella modalita' auto la richiesta successiva
// sceglie un altro provider per QUEL canale. Non e' una cascata (una
// richiesta = un provider) e non tocca gli altri canali.
const NOSRC_SKIP_MS = 90 * 1000;
function markNoSource(slug,prov,why) {
  if (!slug||!prov) return;
  skipUntil.set(cbKey(slug,prov),Date.now()+NOSRC_SKIP_MS);
  log('no-source '+slug+'|'+prov+' ('+why+'): salto '+Math.round(NOSRC_SKIP_MS/1000)+'s');
}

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
  for (const [k,t] of gracefulRetriedMap) if (now-t>GRACEFUL_RETRY_COOLDOWN_MS) gracefulRetriedMap.delete(k);
  for (const [k,a] of chAdapt) if (now-a.t>ADAPT_TTL_NEW) chAdapt.delete(k);
  // v10.46: cleanup providerRooms
  for (const [k,r] of providerRooms) if (now-r.t>PROVIDER_ROOM_TTL) providerRooms.delete(k);
  // v10.47: cleanup daddyEdgeWorking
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
  // v11.6: con kaizu i segmenti vanno dritti all'origine (il worker prende
  // 403), quindi non ha senso scaldarli ne' sonda il codec dal worker.
  const kzDirect=!!(ctx&&ctx.prov==='kaizu');
  if (published.length&&!kzDirect) {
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
  ntvStats.resolve++;
  const r=await fetchT(NTV_API+id,{headers:getBrowserHeaders('https://tvnow247.today/',(slug||'')+'|ntv')},10000);  // v10.45: 10s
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
    const pages=daddyPlayerUrls(base, id);  // v11.3: player 3 (/watch/) poi 7 (/hub/)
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
        const seen = new Set();
        for (const m of String(await wr.text()).matchAll(/data-url=["'][^"']*?(\/[a-z]+\/stream-\d+\.php)["']/gi)) {
          const p = m[1].toLowerCase();
          if (!seen.has(p)) { seen.add(p); players.push(base + p); }
        }
      } else log('daddy-players watch HTTP ' + wr.status + ' su ' + base);
    } catch (e) { log('daddy-players watch err: ' + (e && e.message)); }
    // v11.3: prima i player 3 e 7, poi gli altri letti da watch.php (senza /cast/)
    players = daddyPlayerUrls(base, id).concat(
      players.filter(p => !DADDY_PLAYERS.some(n => p.includes('/' + n + '/stream-')) && !p.includes('/cast/'))
    ).slice(0, 4);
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
  // v10.52: multi-player PRIMA (resiliente alla rotazione dei provider)
  const mp = await daddyPlayersResolve(id, slug);
  if (mp) return mp;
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
  log('daddy-direct ' + id + ': nessun server valido (sk=' + (sk || '-') + ')');
  return null; }

// v10.59: Daddy SEMPLIFICATO. La catena v10.49-v10.56 era troppo complessa
// (30+ fetch, 8 strategie, 7 player) e bruciava tutto il budget subrequest.
// Ora: 3 strategie semplici, max 5 fetch totali.
async function daddyResolve(id,slug,noWatch) {
  if (!id) return null; const now=Date.now();
  const cached=daddyCache.get(id);
  if (cached&&cached.exp>now) return cached.url;
  if (daddyCache.size>MAX_DADDY_CACHE) {
    const ks=Array.from(daddyCache.keys());
    for (let i=0;i<ks.length-MAX_DADDY_CACHE;i++) daddyCache.delete(ks[i]);
  }
  // v11.0: STRATEGIA 0 - FASTPATH HDM1 (pattern addon _hdm1SlugFor):
  // wideiptv.top/player/<slug> (~10KB) contiene l'm3u8 cdn.hdm1.net con token.
  // 1 solo fetch. Verificato in diretta su tutti gli slug IT (12/12/2026):
  // player 200, master 200, variante 200, segmenti 200 video/MP2T sync 0x47.
  const fastSlug = DL_HDM1_SLUGS[String(id)];
  if (fastSlug && DADDY_FETCHES < DADDY_FETCH_MAX - 1) {
    try {
      const r = await fetchT(DADDY_FAST_BASE + '/player/' + fastSlug, {
        headers: getNavHeaders(DADDY_FAST_REF, (slug || fastSlug) + '|daddy'),
        cf: { cacheTtl: 0, cacheEverything: false } }, 8000);
      DADDY_FETCHES++;
      if (r.ok) {
        const html = await r.text();
        let mu = html.match(/(https?:\\\/\\\/[^\"'\s<>]+?\.m3u8[^\"'\s<>]*)/);
        if (!mu) mu = html.match(/(https?:\/\/[^\"'\s<>]+?\.m3u8[^\"'\s<>]*)/);
        if (mu) {
          const url = mu[1].replace(/\\\//g, '/');
          // token hdm1: base64(Slug|no_check_ip|<exp-epoch>).<hash> -> rispetta l'expiry
          let exp = now + DADDY_FAST_TTL;
          const tm = url.match(/[?&]token=([A-Za-z0-9_=+\-]+)\.[0-9a-f]+/);
          if (tm) {
            try {
              const b64 = tm[1].replace(/-/g, '+').replace(/_/g, '/');
              const dec = atob(b64 + '='.repeat((4 - b64.length % 4) % 4));
              const ts = parseInt(dec.split('|').pop(), 10) * 1000;
              if (ts > now) exp = Math.min(exp, ts - 120000);  // 2' di margine
            } catch (e) {}
          }
          if (exp > now + 30000) {
            daddyCache.set(id, { url, ref: DADDY_FAST_REF, origin: 'https://wideiptv.top', exp });
            log('daddy fast ' + id + ' OK (' + fastSlug + ') exp=' + Math.round((exp - now) / 60000) + 'm');
            return url;
          }
        }
      }
    } catch (e) { log('daddy fast ' + id + ' err: ' + (e && e.message)); }
  }
  if (DADDY_EDGE_IDS.indexOf(String(id))>=0) {
    const failedAt=daddyEdgeFail.get(String(id))||0;
    if (Date.now()-failedAt<=DADDY_EDGE_FAIL_TTL) return null;
    // Strategia 1: edge relay (max 2 fetch, le 2 basi più promettenti)
    const bases = DADDY_EDGE_BASES.slice(0,2);
    const h = getBrowserHeaders('https://dembed.st/', (slug||'')+'|daddy');
    for (const base of bases) {
      const eu = base + '/premium' + id + '/index.m3u8';
      try {
        const r = await fetchD(eu, {headers:h, cf:{cacheTtl:0,cacheEverything:false}}, 4000);
        if (r.status === 200) {
          const ct = r.headers.get('content-type')||'';
          if (/mpegurl|mp2t|octet-stream|video\//.test(ct)) {
            daddyEdgeWorking.set(base, now);
            daddyCache.set(id,{url:eu,ref:'https://dembed.st/',origin:'https://dembed.st',exp:now+DADDY_TTL});
            log('daddy edge '+id+' OK: '+base);
            return eu;
          }
          continue;
        }
      } catch (e) {}
    }
    // Strategia 2: watch.php semplice → iframe → m3u8 (max 3 fetch)
    if (!noWatch && DADDY_FETCHES < DADDY_FETCH_MAX - 3) {
      for (const base of DADDY_WATCH_BASES) {
        for (const pageUrl of daddyPlayerUrls(base, id)) {  // v11.3: player 3, poi 7
        if (DADDY_FETCHES >= DADDY_FETCH_MAX - 2) break;
        try {
          const wr = await fetchD(pageUrl,
            {headers:getNavHeaders(base+'/',(slug||id||'')+'|daddy'),cf:{cacheTtl:0,cacheEverything:false}}, 7000);
          if (!wr.ok) continue;
          const html = await wr.text();
          // Cerca m3u8 diretto nell'HTML
          const m3u8m = html.match(/https?:\/\/[^"'\s<>]+\.m3u8[^"'\s<>]*/);
          if (m3u8m) {
            const url = m3u8m[0];
            daddyCache.set(id,{url,ref:base+'/',origin:base,exp:now+DADDY_WATCH_TTL});
            log('daddy watch '+id+' OK (m3u8 diretto): '+url.slice(0,80));
            return url;
          }
          // Cerca iframe → fetch iframe → cerca m3u8
          // v11.3: prima il player vero (id="thatframe"), poi altri iframe
          const ifm = html.match(/<iframe[^>]+id=["']thatframe["'][^>]+src=["']([^"']+)["']/i)
                   || html.match(/<iframe[^>]+src=["']([^"']+)["'][^>]*id=["']thatframe["']/i)
                   || html.match(/<iframe[^>]+src=["']([^"']+)["']/i);
          if (ifm) {
            let iframeUrl = ifm[1];
            if (iframeUrl.startsWith('//')) iframeUrl = 'https:'+iframeUrl;
            else if (iframeUrl.startsWith('/')) iframeUrl = base+iframeUrl;
            if (/^https?:/i.test(iframeUrl) && DADDY_FETCHES < DADDY_FETCH_MAX - 1) {
              const ir = await fetchD(iframeUrl,
                {headers:getNavHeaders(base+'/',(slug||id||'')+'|daddy'),cf:{cacheTtl:0,cacheEverything:false}}, 6000);
              if (ir.ok) {
                const ihtml = await ir.text();
                const im3 = ihtml.match(/https?:\/\/[^"'\s<>]+\.m3u8[^"'\s<>]*/);
                if (im3) {
                  const url = im3[0];
                  const iframeOrigin = iframeUrl.split('/').slice(0,3).join('/');
                  daddyCache.set(id,{url,ref:iframeOrigin+'/',origin:iframeOrigin,exp:now+DADDY_WATCH_TTL});
                  log('daddy watch '+id+' OK (iframe): '+url.slice(0,80));
                  return url;
                }
                // Cerca const SRC = "https://...m3u8"
                const srcm = ihtml.match(/(?:const|var|let)\s+SRC\s*=\s*["']([^"']+\.m3u8[^"']*)["']/i);
                if (srcm) {
                  const url = srcm[1];
                  daddyCache.set(id,{url,ref:iframeOrigin+'/',origin:iframeOrigin,exp:now+DADDY_WATCH_TTL});
                  log('daddy watch '+id+' OK (const SRC): '+url.slice(0,80));
                  return url;
                }
              }
            }
          }
        } catch (e) { log('daddy watch '+pageUrl.replace(/^https?:\/\//,'')+' err: '+(e&&e.message)); }
        }
      }
    }
    daddyEdgeFail.set(String(id), now);
  }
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

// --- PROVIDER KAIZU (v11.0) ------------------------------------------------
// Pattern replicato dall'addon rajhodedara/live-sport-plugin (istanza nuviosports.xyz):
//   1. GET https://nuviosports.xyz/stream/tv/nuvio_sport_<kz>.json  -> stream list
//      con decine di feed "kaizu" (sourceName==='kaizu', url manifest con handle k1.*).
//      Handle a vita breve (~30s-2min): MAI riusare un URL salvato, sempre lista fresca.
//   2. GET stream.nuviosports.xyz/api/manifest?kaizu=k1... -> HLS media playlist;
//      i segmenti /api/kaizu/s/k1...ts fanno 307 verso l'origine Xtream.
//   3. Il player consuma solo il nostro worker: playlist riscritta via /seg.
// Selezione: kzcc (paese, default IT), kzq (qualita'), kz (feed N), rotazione su errore.
const KZ_API = 'https://nuviosports.xyz/stream/tv/nuvio_sport_';
const KZ_REF = 'https://nuviosports.xyz/';
const KZ_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const KZ_FEED_TTL = 60 * 1000;        // v11.5: 60s (handle validi ancora a +120s, misurato)
const KZ_STALE_MS = 5 * 60 * 1000;    // v11.5: lista vecchia usata SOLO se la fresca fallisce
const KZ_MAX_TRIES = 3;              // rotazione massima feed per singola richiesta
const KZ_LIST_TIMEOUT = 15000;       // v11.5: la lista impiega 6-16s (era 9s -> abort -> KO)
const KZ_MAN_TIMEOUT = 10000;        // v11.5: il manifest impiega 0.6-20s (era 9s)
const KZ_BUDGET_MS = 25000;          // v11.5: budget totale kaizu (timeout provider 26s)
// v11.5: l'origine dichiara 'cache-control: max-age=30, public' sulla lista:
// si lascia cacheare a Cloudflare invece di forzare cacheTtl 0.
const KZ_CF = { cacheTtl: 25, cacheEverything: true };
const KZ_PL_KEEP_MS = 90 * 1000;      // v11.7: ultima playlist buona riusabile
const KZ_PL_FAST_MS = 25 * 1000;      // v11.8: playlist servita subito senza attendere
const KZ_REFRESH_MS = 8000;           // v11.8: un solo refresh in sottofondo per canale
const kzRefresh = new Map();          // v11.8: slug -> ultimo refresh avviato
const kzFeedCache = new Map();        // slug -> {feeds:[...], t}
const kzLastPl = new Map();           // v11.7: slug -> {txt,base,t} ultima playlist buona
const kzGood = new Map();             // v11.5: slug -> {url,t} ultimo feed che ha funzionato
const kzCursor = new Map();           // slug -> indice rotazione auto
const kzStat = { list: 0, listStale: 0, manifest: 0, failManifest: 0, pick: 0, noFeed: 0, plStale: 0, listFail: 0, plFast: 0, shHit: 0, shPut: 0, shErr: 0 };
// v11.10: cache CONDIVISA fra isolate (Cache API). Le Map qui sopra durano
// una sola richiesta, quindi non bastano.
const KZ_SH_PL_TTL = 12;      // secondi: playlist servita subito, senza attesa
const KZ_SH_FEED_TTL = 70;    // secondi: feed fissato (sequence stabili)
const KZ_SEGS = 3;            // v11.10: 3 segmenti = 30s di video pronti
function kzShKey(slug, kind) { return 'https://kzcache.tvnow.internal/' + kind + '/' + slug; }
async function kzShGet(slug, kind) {
  try {
    if (typeof caches === 'undefined' || !caches.default) return null;
    const r = await caches.default.match(new Request(kzShKey(slug, kind)), { ignoreMethod: false });
    return r ? await r.text() : null;
  } catch (e) { kzStat.shErr++; return null; }
}
async function kzShPut(slug, kind, txt, ttl) {
  try {
    if (typeof caches === 'undefined' || !caches.default) return;
    await caches.default.put(new Request(kzShKey(slug, kind)),
      new Response(txt, { headers: { 'content-type': 'text/plain; charset=utf-8',
        'cache-control': 'max-age=' + ttl } }));
    kzStat.shPut++;
  } catch (e) { kzStat.shErr++; }
}
function kzHeaders(extra) { return Object.assign({
  'User-Agent': KZ_UA, 'Accept': 'application/json',
  'Referer': KZ_REF, 'Origin': 'https://nuviosports.xyz' }, extra||{}); }
// v11.9: codec REALE di ogni feed kaizu, misurato con ffprobe sull'origine
// il 12 dic 2026 (primo segmento di ogni feed). h = H264, v = HEVC.
// Serve perche' la risoluzione scritta nel titolo non dice il codec: feed
// "720p" possono essere HEVC e feed "1920x1080" possono essere H264.
function kzNormKey(title, n) {
  const t = String(title || '').split('Quality:')[0].toUpperCase()
    .replace(/[^A-Z0-9 ]/g, ' ').replace(/ +/g, ' ').trim();
  return t + '|' + n;
}
const KZ_CODEC_TABLE = {
  'dazn-1':{'KAIZU DAZN 1 DE FEED 2 DE GERMAN|2':'h','KAIZU DAZN 1 DE FEED 3 DE GERMAN|3':'h','KAIZU DAZN 1 DE FEED 4 DE GERMAN|4':'h','KAIZU DAZN 1 DE FEED 6 DE GERMAN|6':'h','KAIZU DAZN 1 ES FEED 1 ES SPANISH|1':'h','KAIZU DAZN 1 ES FEED 12 ES SPANISH|12':'h','KAIZU DAZN 1 ES FEED 2 ES SPANISH|2':'h','KAIZU DAZN 1 ES FEED 3 ES SPANISH|3':'h','KAIZU DAZN 1 ES FEED 5 ES SPANISH|5':'h','KAIZU DAZN 1 ES FEED 6 ES SPANISH|6':'h','KAIZU DAZN 1 ES FEED 8 ES SPANISH|8':'h','KAIZU DAZN 1 ES FEED 9 ES SPANISH|9':'h','KAIZU DAZN 1 FR FEED 1 FR FRENCH|1':'h','KAIZU DAZN 1 HD 720P DE FEED 1 DE GERMAN|1':'h','KAIZU DAZN 1 HD 720P DE FEED 2 DE GERMAN|2':'h','KAIZU DAZN 1 PT FEED 1 PT PORTUGUESE|1':'h','KAIZU DAZN 1 PT FEED 3 PT PORTUGUESE|3':'h','KAIZU DAZN 1 PT FEED 6 PT PORTUGUESE|6':'h','KAIZU DAZN 1 PT FEED 7 PT PORTUGUESE|7':'h','KAIZU DAZN 1 PT FEED 8 PT PORTUGUESE|8':'h','KAIZU DAZN 1 RAW SAT DE FEED 1 DE GERMAN|1':'h','KAIZU DAZN 1 VIP FEED 1 PT PORTUGUESE|1':'h','KAIZU DAZN 1 VIP FEED 2 PT PORTUGUESE|2':'h','KAIZU DAZN 1 VIP FEED 4 PT PORTUGUESE|4':'h','KAIZU SKYGO DAZN 1 FEED 1 DE GERMAN|1':'h','KAIZU SKYGO DAZN 1 FEED 2 DE GERMAN|2':'h'},
  'dazn-2':{'KAIZU DAZN 2 DE FEED 2 DE GERMAN|2':'h','KAIZU DAZN 2 DE FEED 3 DE GERMAN|3':'h','KAIZU DAZN 2 DE FEED 5 DE GERMAN|5':'h','KAIZU DAZN 2 DE FEED 6 DE GERMAN|6':'h','KAIZU DAZN 2 DE FEED 7 DE GERMAN|7':'h','KAIZU DAZN 2 DE FEED 8 DE GERMAN|8':'h','KAIZU DAZN 2 ES FEED 1 ES SPANISH|1':'h','KAIZU DAZN 2 ES FEED 10 ES SPANISH|10':'h','KAIZU DAZN 2 ES FEED 12 ES SPANISH|12':'h','KAIZU DAZN 2 ES FEED 2 ES SPANISH|2':'h','KAIZU DAZN 2 ES FEED 3 ES SPANISH|3':'h','KAIZU DAZN 2 ES FEED 4 ES SPANISH|4':'h','KAIZU DAZN 2 ES FEED 5 ES SPANISH|5':'h','KAIZU DAZN 2 ES FEED 7 ES SPANISH|7':'h','KAIZU DAZN 2 ES FEED 8 ES SPANISH|8':'h','KAIZU DAZN 2 FR FEED 1 FR FRENCH|1':'h','KAIZU DAZN 2 FR FEED 2 FR FRENCH|2':'h','KAIZU DAZN 2 HD 720P DE FEED 2 DE GERMAN|2':'h','KAIZU DAZN 2 PT FEED 1 PT PORTUGUESE|1':'h','KAIZU DAZN 2 PT FEED 2 PT PORTUGUESE|2':'h','KAIZU DAZN 2 PT FEED 3 PT PORTUGUESE|3':'h','KAIZU DAZN 2 PT FEED 4 PT PORTUGUESE|4':'h','KAIZU DAZN 2 PT FEED 7 PT PORTUGUESE|7':'h','KAIZU DAZN 2 RAW SAT DE FEED 1 DE GERMAN|1':'h','KAIZU DAZN 2 RAW SAT DE FEED 2 DE GERMAN|2':'h','KAIZU DAZN 2 VIP FEED 1 PT PORTUGUESE|1':'h','KAIZU DAZN 2 VIP FEED 3 PT PORTUGUESE|3':'v','KAIZU DAZN 2 VIP FEED 4 PT PORTUGUESE|4':'v','KAIZU SKYGO DAZN 2 FEED 1 DE GERMAN|1':'h','KAIZU SKYGO DAZN 2 FEED 3 DE GERMAN|3':'h'},
  'dazn-3':{'KAIZU DAZN 3 ES FEED 3 ES SPANISH|3':'h','KAIZU DAZN 3 ES FEED 4 ES SPANISH|4':'h','KAIZU DAZN 3 FR FEED 1 FR FRENCH|1':'h','KAIZU DAZN 3 PT FEED 1 PT PORTUGUESE|1':'h','KAIZU DAZN 3 PT FEED 2 PT PORTUGUESE|2':'h','KAIZU DAZN 3 PT FEED 4 PT PORTUGUESE|4':'h','KAIZU DAZN 3 PT FEED 5 PT PORTUGUESE|5':'h','KAIZU DAZN 3 PT FEED 7 PT PORTUGUESE|7':'h','KAIZU DAZN 3 PT FEED 8 PT PORTUGUESE|8':'h','KAIZU DAZN 3 VIP FEED 1 PT PORTUGUESE|1':'h','KAIZU DAZN 3 VIP FEED 2 PT PORTUGUESE|2':'v','KAIZU DAZN 3 VIP FEED 4 PT PORTUGUESE|4':'v'},
  'dazn-zona':{'KAIZU DAZN ZONA IT IT FEED 1 IT ITALIAN|1':'h','KAIZU DAZN ZONA IT IT FEED 2 IT ITALIAN|2':'h'},
  'eurosport-1':{'KAIZU EURO SPORT 1 DE FEED 1 DE GERMAN|1':'h','KAIZU EURO SPORT 1 DE FEED 2 DE GERMAN|2':'h','KAIZU EURO SPORT 1 HR FEED 1 HR CROATIAN|1':'h','KAIZU EURO SPORT 1 HR FEED 2 HR CROATIAN|2':'h','KAIZU EURO SPORT 1 NO FEED 2 NO NORWEGIAN|2':'h','KAIZU EURO SPORT 1 RAW 50FPS SE FEED 1 SE SWEDISH|1':'h','KAIZU EURO SPORT 1 RAW 50FPS SE FEED 2 SE SWEDISH|2':'h','KAIZU EURO SPORT 1 RO FEED 1 RO ROMANIAN|1':'h','KAIZU EURO SPORT 1 VIP FEED 1 FR FRENCH|1':'h','KAIZU EURO SPORT 1 VIP FEED 2 FR FRENCH|2':'h','KAIZU EURO SPORT 1 VIP FEED 3 FR FRENCH|3':'h','KAIZU EUROSPORT 1 DE FEED 1 DE GERMAN|1':'h','KAIZU EUROSPORT 1 DE FEED 2 DE GERMAN|2':'h','KAIZU EUROSPORT 1 DE FEED 3 DE GERMAN|3':'h','KAIZU EUROSPORT 1 DE FEED 5 DE GERMAN|5':'h','KAIZU EUROSPORT 1 DE FEED 7 DE GERMAN|7':'h','KAIZU EUROSPORT 1 DE FEED 8 DE GERMAN|8':'h','KAIZU EUROSPORT 1 DK FEED 1 DK DANISH|1':'h','KAIZU EUROSPORT 1 DK FEED 2 DK DANISH|2':'h','KAIZU EUROSPORT 1 ES FEED 10 ES SPANISH|10':'h','KAIZU EUROSPORT 1 ES FEED 11 ES SPANISH|11':'h','KAIZU EUROSPORT 1 ES FEED 12 ES SPANISH|12':'h','KAIZU EUROSPORT 1 ES FEED 2 ES SPANISH|2':'h','KAIZU EUROSPORT 1 ES FEED 4 ES SPANISH|4':'h','KAIZU EUROSPORT 1 ES FEED 6 ES SPANISH|6':'h','KAIZU EUROSPORT 1 ES FEED 7 ES SPANISH|7':'h','KAIZU EUROSPORT 1 ES FEED 8 ES SPANISH|8':'h','KAIZU EUROSPORT 1 ES FEED 9 ES SPANISH|9':'h','KAIZU EUROSPORT 1 FR FEED 1 FR FRENCH|1':'h','KAIZU EUROSPORT 1 FR FEED 2 FR FRENCH|2':'h','KAIZU EUROSPORT 1 FR FEED 3 FR FRENCH|3':'h','KAIZU EUROSPORT 1 FR FEED 5 FR FRENCH|5':'h','KAIZU EUROSPORT 1 FR FEED 6 FR FRENCH|6':'h','KAIZU EUROSPORT 1 HD 50FPS SE FEED 2 SE SWEDISH|2':'h','KAIZU EUROSPORT 1 HD 720P DE FEED 2 DE GERMAN|2':'h','KAIZU EUROSPORT 1 HD BE FEED 1 BE DUTCH|1':'h','KAIZU EUROSPORT 1 HD VIP NO FEED 1 NO NORWEGIAN|1':'h','KAIZU EUROSPORT 1 HD VIP NO FEED 2 NO NORWEGIAN|2':'h','KAIZU EUROSPORT 1 HD VIP SE FEED 1 SE SWEDISH|1':'h','KAIZU EUROSPORT 1 HD VIP SE FEED 2 SE SWEDISH|2':'h','KAIZU EUROSPORT 1 HEVC DE FEED 2 DE GERMAN|2':'v','KAIZU EUROSPORT 1 PL FEED 1 PL POLISH|1':'h','KAIZU EUROSPORT 1 PL FEED 2 PL POLISH|2':'h','KAIZU EUROSPORT 1 PL FEED 5 PL POLISH|5':'h','KAIZU EUROSPORT 1 PL FEED 6 PL POLISH|6':'h','KAIZU EUROSPORT 1 PL FEED 7 PL POLISH|7':'h','KAIZU EUROSPORT 1 RAW GR FEED 1 GR GREEK|1':'h','KAIZU EUROSPORT 1 RAW GR FEED 2 GR GREEK|2':'h','KAIZU EUROSPORT 1 RAW NL FEED 1 NL DUTCH|1':'h','KAIZU EUROSPORT 1 RAW NL FEED 2 NL DUTCH|2':'h','KAIZU EUROSPORT 1 RO FEED 1 RO ROMANIAN|1':'h','KAIZU EUROSPORT 1 RO FEED 2 RO ROMANIAN|2':'h','KAIZU EUROSPORT 1 ULTRA SE FEED 1 SE SWEDISH|1':'h','KAIZU EUROSPORT 1 ULTRA SE FEED 2 SE SWEDISH|2':'h','KAIZU EUROSPORT 1 VIP FEED 1 PT PORTUGUESE|1':'h','KAIZU EUROSPORT 1 VIP FEED 1 UK ENGLISH|1':'h','KAIZU EUROSPORT 1 VIP FEED 3 PT PORTUGUESE|3':'h','KAIZU EUROSPORT 1 VIP FI FEED 1 EU ENGLISH|1':'h','KAIZU TR VIP EUROSPORT 1 HD TR FEED 1 TR TURKISH|1':'h'},
  'eurosport-2':{'KAIZU EURO SPORT 2 HR FEED 1 HR CROATIAN|1':'h','KAIZU EURO SPORT 2 RAW MULTI 50FPS SE FEED 1 SE SWEDISH|1':'h','KAIZU EURO SPORT 2 RO FEED 1 RO ROMANIAN|1':'h','KAIZU EURO SPORT 2 RO FEED 2 RO ROMANIAN|2':'h','KAIZU EURO SPORT 2 VIP FEED 2 FR FRENCH|2':'h','KAIZU EUROSPORT 2 BG FEED 1 BG BULGARIAN|1':'h','KAIZU EUROSPORT 2 BG FEED 2 BG BULGARIAN|2':'h','KAIZU EUROSPORT 2 BG FEED 3 BG BULGARIAN|3':'h','KAIZU EUROSPORT 2 CZ FEED 2 CZ CZECH|2':'h','KAIZU EUROSPORT 2 DE FEED 1 DE GERMAN|1':'h','KAIZU EUROSPORT 2 DE FEED 2 DE GERMAN|2':'h','KAIZU EUROSPORT 2 DE FEED 3 DE GERMAN|3':'h','KAIZU EUROSPORT 2 DE FEED 4 DE GERMAN|4':'h','KAIZU EUROSPORT 2 DE FEED 5 DE GERMAN|5':'h','KAIZU EUROSPORT 2 DE FEED 6 DE GERMAN|6':'h','KAIZU EUROSPORT 2 DE FEED 7 DE GERMAN|7':'h','KAIZU EUROSPORT 2 DE FEED 8 DE GERMAN|8':'h','KAIZU EUROSPORT 2 ES FEED 1 ES SPANISH|1':'h','KAIZU EUROSPORT 2 ES FEED 11 ES SPANISH|11':'h','KAIZU EUROSPORT 2 ES FEED 2 ES SPANISH|2':'h','KAIZU EUROSPORT 2 ES FEED 8 ES SPANISH|8':'h','KAIZU EUROSPORT 2 FI FEED 2 EU ENGLISH|2':'h','KAIZU EUROSPORT 2 FR FEED 1 FR FRENCH|1':'h','KAIZU EUROSPORT 2 FR FEED 2 FR FRENCH|2':'h','KAIZU EUROSPORT 2 FR FEED 3 FR FRENCH|3':'h','KAIZU EUROSPORT 2 FR FEED 4 FR FRENCH|4':'h','KAIZU EUROSPORT 2 FR FEED 5 FR FRENCH|5':'h','KAIZU EUROSPORT 2 FR FEED 6 FR FRENCH|6':'h','KAIZU EUROSPORT 2 FR FEED 7 FR FRENCH|7':'h','KAIZU EUROSPORT 2 FR FEED 8 FR FRENCH|8':'h','KAIZU EUROSPORT 2 HD 720P DE FEED 1 DE GERMAN|1':'h','KAIZU EUROSPORT 2 HD 720P DE FEED 2 DE GERMAN|2':'h','KAIZU EUROSPORT 2 HD BE FEED 1 BE DUTCH|1':'h','KAIZU EUROSPORT 2 HD MULTI 50FPS SE FEED 2 SE SWEDISH|2':'h','KAIZU EUROSPORT 2 HD VIP DK FEED 1 DK DANISH|1':'h','KAIZU EUROSPORT 2 HD VIP DK FEED 2 DK DANISH|2':'h','KAIZU EUROSPORT 2 HD VIP SE FEED 1 SE SWEDISH|1':'h','KAIZU EUROSPORT 2 HD VIP SE FEED 2 SE SWEDISH|2':'h','KAIZU EUROSPORT 2 HEVC DE FEED 1 DE GERMAN|1':'v','KAIZU EUROSPORT 2 HEVC DE FEED 2 DE GERMAN|2':'v','KAIZU EUROSPORT 2 HEVC FR FEED 1 FR FRENCH|1':'h','KAIZU EUROSPORT 2 HEVC FR FEED 2 FR FRENCH|2':'h','KAIZU EUROSPORT 2 HU FEED 1 HU HUNGARIAN|1':'h','KAIZU EUROSPORT 2 HU FEED 2 HU HUNGARIAN|2':'h','KAIZU EUROSPORT 2 HU FEED 3 HU HUNGARIAN|3':'h','KAIZU EUROSPORT 2 HU FEED 4 HU HUNGARIAN|4':'h','KAIZU EUROSPORT 2 PL FEED 2 PL POLISH|2':'h','KAIZU EUROSPORT 2 PL FEED 6 PL POLISH|6':'h','KAIZU EUROSPORT 2 PL FEED 8 PL POLISH|8':'h','KAIZU EUROSPORT 2 RAW GR FEED 2 GR GREEK|2':'h','KAIZU EUROSPORT 2 RAW NL FEED 1 NL DUTCH|1':'h','KAIZU EUROSPORT 2 RAW NL FEED 2 NL DUTCH|2':'h','KAIZU EUROSPORT 2 RO FEED 1 RO ROMANIAN|1':'h','KAIZU EUROSPORT 2 RU FEED 1 RU RUSSIAN|1':'h','KAIZU EUROSPORT 2 RU FEED 2 RU RUSSIAN|2':'h','KAIZU EUROSPORT 2 ULTRA SE FEED 1 SE SWEDISH|1':'h','KAIZU EUROSPORT 2 ULTRA SE FEED 2 SE SWEDISH|2':'h','KAIZU EUROSPORT 2 VIP FEED 1 UK ENGLISH|1':'h','KAIZU EUROSPORT 2 VIP FEED 2 PT PORTUGUESE|2':'h','KAIZU EUROSPORT 2 VIP FEED 2 UK ENGLISH|2':'h','KAIZU EUROSPORT 2 VIP FEED 3 PT PORTUGUESE|3':'h','KAIZU EUROSPORT 2 VIP FI FEED 2 EU ENGLISH|2':'h','KAIZU TR VIP EUROSPORT 2 HD TR FEED 1 TR TURKISH|1':'h','KAIZU TR VIP EUROSPORT 2 HD TR FEED 2 TR TURKISH|2':'h'},
  'la7':{'KAIZU LA 7 IT FEED 3 IT ITALIAN|3':'v','KAIZU LA 7 IT FEED 4 IT ITALIAN|4':'v','KAIZU LA 7 IT FEED 5 IT ITALIAN|5':'h','KAIZU LA 7 IT FEED 6 IT ITALIAN|6':'v'},
  'la7d':{'KAIZU LA 7D IT FEED 3 IT ITALIAN|3':'v','KAIZU LA 7D IT FEED 4 IT ITALIAN|4':'v','KAIZU LA 7D IT FEED 6 IT ITALIAN|6':'h','KAIZU LA 7D IT FEED 7 IT ITALIAN|7':'v','KAIZU LA 7D IT FEED 8 IT ITALIAN|8':'h'},
  'rai-1':{'KAIZU RAI 1 HD IT FEED 2 IT ITALIAN|2':'h','KAIZU RAI 1 HEVC IT FEED 1 IT ITALIAN|1':'h','KAIZU RAI 1 IT FEED 1 IT ITALIAN|1':'h','KAIZU RAI 1 IT FEED 4 IT ITALIAN|4':'h','KAIZU RAI 1 IT FEED 5 IT ITALIAN|5':'h'},
  'rai-2':{'KAIZU RAI 2 HD IT FEED 1 IT ITALIAN|1':'h','KAIZU RAI 2 HD IT FEED 2 IT ITALIAN|2':'h','KAIZU RAI 2 HEVC IT FEED 1 IT ITALIAN|1':'h','KAIZU RAI 2 IT FEED 1 IT ITALIAN|1':'v','KAIZU RAI 2 IT FEED 4 IT ITALIAN|4':'h','KAIZU RAI 2 IT FEED 5 IT ITALIAN|5':'h','KAIZU RAI 2 IT FEED 6 IT ITALIAN|6':'h','KAIZU RAI 2 IT FEED 7 IT ITALIAN|7':'h'},
  'rai-3':{'KAIZU RAI 3 HD IT FEED 1 IT ITALIAN|1':'h','KAIZU RAI 3 HEVC IT FEED 1 IT ITALIAN|1':'h','KAIZU RAI 3 IT FEED 1 IT ITALIAN|1':'h','KAIZU RAI 3 IT FEED 2 IT ITALIAN|2':'h','KAIZU RAI 3 IT FEED 4 IT ITALIAN|4':'v','KAIZU RAI 3 IT FEED 5 IT ITALIAN|5':'v'},
  'rai-4k':{'KAIZU RAI ITALIA IT FEED 1 IT ITALIAN|1':'h','KAIZU RAI ITALIA IT FEED 2 IT ITALIAN|2':'h'},
  'rai-sport':{'KAIZU RAI SPORT IT FEED 1 IT ITALIAN|1':'v','KAIZU RAI SPORT IT FEED 10 IT ITALIAN|10':'v','KAIZU RAI SPORT IT FEED 2 IT ITALIAN|2':'h','KAIZU RAI SPORT IT FEED 3 IT ITALIAN|3':'v','KAIZU RAI SPORT IT FEED 6 IT ITALIAN|6':'h','KAIZU RAI SPORT IT FEED 7 IT ITALIAN|7':'h','KAIZU RAI SPORT IT FEED 8 IT ITALIAN|8':'h','KAIZU RAI SPORT IT FEED 9 IT ITALIAN|9':'v'},
  'sky-atlantic':{'KAIZU SKY ATLANTIC 4K UK FEED 1 UK ENGLISH|1':'h','KAIZU SKY ATLANTIC 4K UK FEED 2 UK ENGLISH|2':'h','KAIZU SKY ATLANTIC HD 720P DE FEED 1 DE GERMAN|1':'h','KAIZU SKY ATLANTIC HD 720P DE FEED 2 DE GERMAN|2':'h','KAIZU SKY ATLANTIC HD SAT DE FEED 2 DE GERMAN|2':'h','KAIZU SKY ATLANTIC HEVC DE FEED 1 DE GERMAN|1':'h','KAIZU SKY ATLANTIC HEVC IT FEED 2 IT ITALIAN|2':'v','KAIZU SKY ATLANTIC HEVC UK FEED 1 UK ENGLISH|1':'v','KAIZU SKY ATLANTIC HEVC UK FEED 2 UK ENGLISH|2':'v','KAIZU SKY ATLANTIC HEVC UK FEED 3 UK ENGLISH|3':'v','KAIZU SKY ATLANTIC HEVC UK FEED 4 UK ENGLISH|4':'v','KAIZU SKY ATLANTIC IT FEED 1 IT ITALIAN|1':'h','KAIZU SKY ATLANTIC IT FEED 2 IT ITALIAN|2':'h','KAIZU SKY ATLANTIC IT FEED 8 IT ITALIAN|8':'h','KAIZU SKY ATLANTIC NOW FEED 2 UK ENGLISH|2':'h','KAIZU SKY ATLANTIC NOW FEED 3 UK ENGLISH|3':'h','KAIZU SKY ATLANTIC NOW FEED 4 UK ENGLISH|4':'h','KAIZU SKYGO SKY ATLANTIC FEED 3 DE GERMAN|3':'h','KAIZU WOW SKY ATLANTIC HD FEED 1 DE GERMAN|1':'h','KAIZU WOW SKY ATLANTIC HD FEED 2 DE GERMAN|2':'h'},
  'sky-cinema-action':{'KAIZU SKY CINEMA ACTION HD 720P DE FEED 1 DE GERMAN|1':'h','KAIZU SKY CINEMA ACTION HD 720P DE FEED 2 DE GERMAN|2':'h','KAIZU SKY CINEMA ACTION HD SAT DE FEED 2 DE GERMAN|2':'h','KAIZU SKY CINEMA ACTION HD UK FEED 1 UK ENGLISH|1':'h','KAIZU SKY CINEMA ACTION HD UK FEED 2 UK ENGLISH|2':'h','KAIZU SKY CINEMA ACTION HEVC DE FEED 2 DE GERMAN|2':'v','KAIZU SKY CINEMA ACTION HEVC IT FEED 1 IT ITALIAN|1':'h','KAIZU SKY CINEMA ACTION HEVC UK FEED 1 UK ENGLISH|1':'v','KAIZU SKY CINEMA ACTION HEVC UK FEED 3 UK ENGLISH|3':'v','KAIZU SKY CINEMA ACTION IT FEED 1 IT ITALIAN|1':'h','KAIZU SKY CINEMA ACTION IT FEED 10 IT ITALIAN|10':'h','KAIZU SKY CINEMA ACTION IT FEED 2 IT ITALIAN|2':'v','KAIZU SKY CINEMA ACTION IT FEED 5 IT ITALIAN|5':'h','KAIZU SKY CINEMA ACTION IT FEED 6 IT ITALIAN|6':'v','KAIZU SKY CINEMA ACTION IT FEED 7 IT ITALIAN|7':'v','KAIZU SKY CINEMA ACTION UK FEED 1 UK ENGLISH|1':'h','KAIZU SKY CINEMA ACTION UK FEED 2 UK ENGLISH|2':'h','KAIZU SKYGO SKY CINEMA ACTION FEED 1 DE GERMAN|1':'h','KAIZU SKYGO SKY CINEMA ACTION FEED 2 DE GERMAN|2':'h','KAIZU SKYGO SKY CINEMA ACTION FEED 3 DE GERMAN|3':'h','KAIZU SKYGO SKY CINEMA ACTION FEED 4 DE GERMAN|4':'h','KAIZU WOW SKY CINEMA ACTION HD FEED 1 DE GERMAN|1':'h','KAIZU WOW SKY CINEMA ACTION HD FEED 2 DE GERMAN|2':'h'},
  'sky-cinema-collection':{'KAIZU SKY CINEMA COLLECTION HEVC IT FEED 2 IT ITALIAN|2':'h','KAIZU SKY CINEMA COLLECTION IT FEED 10 IT ITALIAN|10':'h','KAIZU SKY CINEMA COLLECTION IT FEED 2 IT ITALIAN|2':'v','KAIZU SKY CINEMA COLLECTION IT FEED 4 IT ITALIAN|4':'h','KAIZU SKY CINEMA COLLECTION IT FEED 9 IT ITALIAN|9':'v'},
  'sky-cinema-comedy':{'KAIZU SKY CINEMA COMEDY HEVC IT FEED 2 IT ITALIAN|2':'v','KAIZU SKY CINEMA COMEDY HEVC UK FEED 2 UK ENGLISH|2':'v','KAIZU SKY CINEMA COMEDY HEVC UK FEED 4 UK ENGLISH|4':'v','KAIZU SKY CINEMA COMEDY IT FEED 1 IT ITALIAN|1':'v','KAIZU SKY CINEMA COMEDY IT FEED 2 IT ITALIAN|2':'h','KAIZU SKY CINEMA COMEDY IT FEED 5 IT ITALIAN|5':'h','KAIZU SKY CINEMA COMEDY UK FEED 1 UK ENGLISH|1':'h','KAIZU SKY CINEMA COMEDY UK FEED 3 UK ENGLISH|3':'h','KAIZU SKY CINEMA COMEDY UK FEED 4 UK ENGLISH|4':'h'},
  'sky-cinema-drama':{'KAIZU SKY CINEMA DRAMA IT FEED 1 IT ITALIAN|1':'v','KAIZU SKY CINEMA DRAMA IT FEED 2 IT ITALIAN|2':'h','KAIZU SKY CINEMA DRAMA IT FEED 3 IT ITALIAN|3':'h','KAIZU SKY CINEMA DRAMA IT FEED 4 IT ITALIAN|4':'h','KAIZU SKY CINEMA DRAMA IT FEED 6 IT ITALIAN|6':'h','KAIZU SKY CINEMA DRAMA IT FEED 7 IT ITALIAN|7':'v','KAIZU SKY CINEMA DRAMA IT FEED 8 IT ITALIAN|8':'v','KAIZU SKY CINEMA DRAMA IT FEED 9 IT ITALIAN|9':'h','KAIZU SKY CINEMA DRAMA UK FEED 1 UK ENGLISH|1':'v','KAIZU SKY CINEMA DRAMA UK FEED 3 UK ENGLISH|3':'h','KAIZU SKY CINEMA DRAMA UK FEED 4 UK ENGLISH|4':'h'},
  'sky-cinema-family':{'KAIZU SKY CINEMA FAMILY HD SAT DE FEED 1 DE GERMAN|1':'h','KAIZU SKY CINEMA FAMILY HEVC DE FEED 2 DE GERMAN|2':'v','KAIZU SKY CINEMA FAMILY HEVC IT FEED 2 IT ITALIAN|2':'h','KAIZU SKY CINEMA FAMILY HEVC UK FEED 2 UK ENGLISH|2':'v','KAIZU SKY CINEMA FAMILY HEVC UK FEED 4 UK ENGLISH|4':'v','KAIZU SKY CINEMA FAMILY IT FEED 3 IT ITALIAN|3':'h','KAIZU SKY CINEMA FAMILY IT FEED 5 IT ITALIAN|5':'v','KAIZU SKY CINEMA FAMILY IT FEED 6 IT ITALIAN|6':'h','KAIZU SKY CINEMA FAMILY IT FEED 7 IT ITALIAN|7':'h','KAIZU SKY CINEMA FAMILY IT FEED 8 IT ITALIAN|8':'v','KAIZU SKY CINEMA FAMILY IT FEED 9 IT ITALIAN|9':'v','KAIZU SKY CINEMA FAMILY UK FEED 1 UK ENGLISH|1':'h','KAIZU SKY CINEMA FAMILY UK FEED 2 UK ENGLISH|2':'h','KAIZU SKY CINEMA FAMILY UK FEED 3 UK ENGLISH|3':'h','KAIZU SKYGO SKY CINEMA FAMILY FEED 4 DE GERMAN|4':'h'},
  'sky-cinema-romance':{'KAIZU SKY CINEMA ROMANCE HEVC IT FEED 1 IT ITALIAN|1':'v','KAIZU SKY CINEMA ROMANCE HEVC IT FEED 2 IT ITALIAN|2':'v','KAIZU SKY CINEMA ROMANCE IT FEED 1 IT ITALIAN|1':'v','KAIZU SKY CINEMA ROMANCE IT FEED 4 IT ITALIAN|4':'h','KAIZU SKY CINEMA ROMANCE IT FEED 9 IT ITALIAN|9':'h'},
  'sky-cinema-suspense':{'KAIZU SKY CINEMA SUSPENSE HEVC IT FEED 1 IT ITALIAN|1':'h','KAIZU SKY CINEMA SUSPENSE IT FEED 1 IT ITALIAN|1':'v','KAIZU SKY CINEMA SUSPENSE IT FEED 2 IT ITALIAN|2':'v','KAIZU SKY CINEMA SUSPENSE IT FEED 5 IT ITALIAN|5':'h','KAIZU SKY CINEMA SUSPENSE IT FEED 8 IT ITALIAN|8':'h','KAIZU SKY CINEMA SUSPENSE IT FEED 9 IT ITALIAN|9':'h'},
  'sky-cinema-uno':{'KAIZU SKY CINEMA UNO HEVC IT FEED 1 IT ITALIAN|1':'h','KAIZU SKY CINEMA UNO HEVC IT FEED 2 IT ITALIAN|2':'h','KAIZU SKY CINEMA UNO IT FEED 2 IT ITALIAN|2':'h','KAIZU SKY CINEMA UNO IT FEED 3 IT ITALIAN|3':'h','KAIZU SKY CINEMA UNO IT FEED 4 IT ITALIAN|4':'h','KAIZU SKY CINEMA UNO IT FEED 9 IT ITALIAN|9':'h'},
  'sky-crime':{'KAIZU SKY CRIME 4K UK FEED 1 UK ENGLISH|1':'h','KAIZU SKY CRIME 4K UK FEED 2 UK ENGLISH|2':'h','KAIZU SKY CRIME HD 720P DE FEED 2 DE GERMAN|2':'h','KAIZU SKY CRIME HD SAT DE FEED 1 DE GERMAN|1':'h','KAIZU SKY CRIME HEVC DE FEED 1 DE GERMAN|1':'h','KAIZU SKY CRIME HEVC DE FEED 2 DE GERMAN|2':'h','KAIZU SKY CRIME HEVC UK FEED 2 UK ENGLISH|2':'v','KAIZU SKY CRIME HEVC UK FEED 3 UK ENGLISH|3':'v','KAIZU SKY CRIME HEVC UK FEED 4 UK ENGLISH|4':'v','KAIZU SKY CRIME NOW FEED 1 UK ENGLISH|1':'h','KAIZU SKY CRIME NOW FEED 2 UK ENGLISH|2':'h','KAIZU SKY CRIME NOW FEED 4 UK ENGLISH|4':'h','KAIZU SKYGO SKY CRIME FEED 1 DE GERMAN|1':'h','KAIZU SKYGO SKY CRIME FEED 3 DE GERMAN|3':'h','KAIZU WOW SKY CRIME HD FEED 2 DE GERMAN|2':'h'},
  'sky-sport-24':{'KAIZU SKY SPORT 24 HEVC IT FEED 1 IT ITALIAN|1':'v','KAIZU SKY SPORT 24 IT FEED 1 IT ITALIAN|1':'h','KAIZU SKY SPORT 24 IT FEED 10 IT ITALIAN|10':'h','KAIZU SKY SPORT 24 IT FEED 11 IT ITALIAN|11':'h','KAIZU SKY SPORT 24 IT FEED 12 IT ITALIAN|12':'v','KAIZU SKY SPORT 24 IT FEED 3 IT ITALIAN|3':'h','KAIZU SKY SPORT 24 IT FEED 4 IT ITALIAN|4':'v','KAIZU SKY SPORT 24 IT FEED 6 IT ITALIAN|6':'v','KAIZU SKY SPORT 24 IT FEED 7 IT ITALIAN|7':'h','KAIZU SKY SPORT 24 IT FEED 9 IT ITALIAN|9':'h','KAIZU SKY SPORTS 24 VIP MX SPANISH|15':'h'},
  'sky-sport-arena':{'KAIZU SKY SPORT ARENA HEVC IT FEED 2 IT ITALIAN|2':'v','KAIZU SKY SPORT ARENA IT FEED 1 IT ITALIAN|1':'h','KAIZU SKY SPORT ARENA IT FEED 11 IT ITALIAN|11':'v','KAIZU SKY SPORT ARENA IT FEED 2 IT ITALIAN|2':'v','KAIZU SKY SPORT ARENA IT FEED 4 IT ITALIAN|4':'h','KAIZU SKY SPORT ARENA IT FEED 6 IT ITALIAN|6':'h','KAIZU SKY SPORT ARENA IT FEED 7 IT ITALIAN|7':'h','KAIZU SKY SPORT ARENA IT FEED 8 IT ITALIAN|8':'h','KAIZU SKY SPORT ARENA IT FEED 9 IT ITALIAN|9':'h'},
  'sky-sport-calcio':{'KAIZU SKY SPORT CALCIO HEVC IT FEED 1 IT ITALIAN|1':'v','KAIZU SKY SPORT CALCIO HEVC IT FEED 2 IT ITALIAN|2':'v','KAIZU SKY SPORT CALCIO IT FEED 1 IT ITALIAN|1':'h','KAIZU SKY SPORT CALCIO IT FEED 10 IT ITALIAN|10':'h','KAIZU SKY SPORT CALCIO IT FEED 11 IT ITALIAN|11':'v','KAIZU SKY SPORT CALCIO IT FEED 12 IT ITALIAN|12':'h','KAIZU SKY SPORT CALCIO IT FEED 2 IT ITALIAN|2':'v','KAIZU SKY SPORT CALCIO IT FEED 3 IT ITALIAN|3':'v','KAIZU SKY SPORT CALCIO IT FEED 5 IT ITALIAN|5':'h','KAIZU SKY SPORT CALCIO IT FEED 9 IT ITALIAN|9':'h'},
  'sky-sport-f1':{'KAIZU 4K SKY SPORTS F1 FEED 1 UK ENGLISH|1':'v','KAIZU SKY SPORT F1 DE FEED 1 DE GERMAN|1':'h','KAIZU SKY SPORT F1 DE FEED 2 DE GERMAN|2':'h','KAIZU SKY SPORT F1 HD 720P DE FEED 2 DE GERMAN|2':'h','KAIZU SKY SPORT F1 HEVC DE FEED 2 DE GERMAN|2':'h','KAIZU SKY SPORT F1 HEVC IT FEED 1 IT ITALIAN|1':'h','KAIZU SKY SPORT F1 HEVC IT FEED 2 IT ITALIAN|2':'h','KAIZU SKY SPORT F1 IT FEED 1 IT ITALIAN|1':'h','KAIZU SKY SPORT F1 IT FEED 2 IT ITALIAN|2':'h','KAIZU SKY SPORT F1 IT FEED 3 IT ITALIAN|3':'v','KAIZU SKY SPORT F1 IT FEED 6 IT ITALIAN|6':'v','KAIZU SKY SPORT F1 IT FEED 7 IT ITALIAN|7':'v','KAIZU SKY SPORT F1 IT FEED 8 IT ITALIAN|8':'h','KAIZU SKY SPORT F1 IT FEED 9 IT ITALIAN|9':'v','KAIZU SKY SPORT F1 UK FEED 2 UK ENGLISH|2':'h','KAIZU SKY SPORTS F1 4K VIP FEED 1 UK ENGLISH|1':'v','KAIZU SKY SPORTS F1 4K VIP FEED 2 UK ENGLISH|2':'v','KAIZU SKY SPORTS F1 50FPS UK FEED 1 UK ENGLISH|1':'h','KAIZU SKY SPORTS F1 HD UK FEED 1 UK ENGLISH|1':'h','KAIZU SKY SPORTS F1 HD UK FEED 2 UK ENGLISH|2':'h','KAIZU SKY SPORTS F1 HEVC UK FEED 1 UK ENGLISH|1':'v','KAIZU SKY SPORTS F1 HEVC UK FEED 2 UK ENGLISH|2':'v','KAIZU SKY SPORTS F1 HEVC UK FEED 3 UK ENGLISH|3':'v','KAIZU SKY SPORTS F1 HEVC UK FEED 4 UK ENGLISH|4':'v','KAIZU SKY SPORTS F1 NOW FEED 1 UK ENGLISH|1':'h','KAIZU SKY SPORTS F1 NOW FEED 2 UK ENGLISH|2':'h','KAIZU SKY SPORTS F1 NOW FEED 3 UK ENGLISH|3':'v','KAIZU SKY SPORTS F1 NOW FEED 4 UK ENGLISH|4':'h','KAIZU SKY SPORTS F1 NOW FEED 5 UK ENGLISH|5':'v','KAIZU SKY SPORTS F1 NOW FEED 6 UK ENGLISH|6':'h','KAIZU SKY SPORTS F1 RAW HEVC VIP FEED 2 UK ENGLISH|2':'v','KAIZU SKY SPORTS F1 SD HEVC VIP FEED 1 UK ENGLISH|1':'v','KAIZU SKY SPORTS F1 SD HEVC VIP FEED 2 UK ENGLISH|2':'v','KAIZU SKY SPORTS F1 UK FEED 1 UK ENGLISH|1':'h','KAIZU SKY SPORTS F1 UK FEED 3 UK ENGLISH|3':'h','KAIZU SKY SPORTS F1 UK FEED 4 UK ENGLISH|4':'h','KAIZU SKY SPORTS F1 VIP FEED 3 UK ENGLISH|3':'h','KAIZU SKY SPORTS F1 VIP FEED 4 UK ENGLISH|4':'h','KAIZU SKY SPORTS F1 VIP FEED 6 UK ENGLISH|6':'h','KAIZU SKY SPORTS F1 VIP FEED 8 UK ENGLISH|8':'h','KAIZU SKYGO SKY SPORT F1 FEED 3 DE GERMAN|3':'h','KAIZU WOW SKY SPORT F1 HD FEED 1 DE GERMAN|1':'h','KAIZU WOW SKY SPORT F1 HD FEED 2 DE GERMAN|2':'h'},
  'sky-sport-golf':{'KAIZU SKY SPORT GOLF HD 720P DE FEED 2 DE GERMAN|2':'h','KAIZU SKY SPORT GOLF HD SAT DE FEED 1 DE GERMAN|1':'h','KAIZU SKY SPORT GOLF HD SAT DE FEED 2 DE GERMAN|2':'h','KAIZU SKY SPORT GOLF UK FEED 1 UK ENGLISH|1':'h','KAIZU SKY SPORT GOLF UK FEED 2 UK ENGLISH|2':'h','KAIZU SKY SPORTS GOLF HD HEVC VIP FEED 1 UK ENGLISH|1':'v','KAIZU SKY SPORTS GOLF HD HEVC VIP FEED 2 UK ENGLISH|2':'v','KAIZU SKY SPORTS GOLF HD UK FEED 1 UK ENGLISH|1':'h','KAIZU SKY SPORTS GOLF HEVC UK FEED 1 UK ENGLISH|1':'v','KAIZU SKY SPORTS GOLF HEVC UK FEED 2 UK ENGLISH|2':'v','KAIZU SKY SPORTS GOLF HEVC UK FEED 3 UK ENGLISH|3':'v','KAIZU SKY SPORTS GOLF HEVC UK FEED 4 UK ENGLISH|4':'v','KAIZU SKY SPORTS GOLF NOW FEED 3 UK ENGLISH|3':'h','KAIZU SKY SPORTS GOLF SD HEVC VIP FEED 1 UK ENGLISH|1':'v','KAIZU SKY SPORTS GOLF SD HEVC VIP FEED 2 UK ENGLISH|2':'v','KAIZU SKY SPORTS GOLF UK FEED 2 UK ENGLISH|2':'h','KAIZU SKY SPORTS GOLF UK FEED 3 UK ENGLISH|3':'h','KAIZU SKY SPORTS GOLF UK FEED 4 UK ENGLISH|4':'h','KAIZU SKY SPORTS GOLF VIP FEED 1 UK ENGLISH|1':'h','KAIZU SKY SPORTS GOLF VIP FEED 2 UK ENGLISH|2':'h','KAIZU SKY SPORTS GOLF VIP FEED 5 UK ENGLISH|5':'h','KAIZU SKY SPORTS GOLF VIP FEED 7 UK ENGLISH|7':'h','KAIZU SKYGO SKY SPORT GOLF FEED 1 DE GERMAN|1':'h','KAIZU SKYGO SKY SPORT GOLF FEED 2 DE GERMAN|2':'h'},
  'sky-sport-max':{'KAIZU SKY SPORT MAX IT FEED 1 IT ITALIAN|1':'h','KAIZU SKY SPORT MAX IT FEED 3 IT ITALIAN|3':'h','KAIZU SKY SPORT MAX IT FEED 6 IT ITALIAN|6':'h','KAIZU SKY SPORT MAX IT FEED 7 IT ITALIAN|7':'h'},
  'sky-sport-mix':{'KAIZU SKY SPORT MIX DE FEED 2 DE GERMAN|2':'h','KAIZU SKY SPORT MIX HD 720P DE FEED 1 DE GERMAN|1':'h','KAIZU SKY SPORT MIX HD 720P DE FEED 2 DE GERMAN|2':'h','KAIZU SKY SPORT MIX HD SAT DE FEED 2 DE GERMAN|2':'h','KAIZU SKY SPORT MIX HEVC DE FEED 2 DE GERMAN|2':'h','KAIZU SKY SPORT MIX IT FEED 1 IT ITALIAN|1':'h','KAIZU SKY SPORT MIX IT FEED 3 IT ITALIAN|3':'h','KAIZU SKY SPORT MIX IT FEED 4 IT ITALIAN|4':'h','KAIZU SKY SPORT MIX IT FEED 5 IT ITALIAN|5':'h','KAIZU SKY SPORT MIX IT FEED 8 IT ITALIAN|8':'h','KAIZU SKY SPORT MIX UK FEED 2 UK ENGLISH|2':'h','KAIZU SKY SPORTS MIX HD HEVC VIP FEED 2 UK ENGLISH|2':'v','KAIZU SKY SPORTS MIX HD UK FEED 1 UK ENGLISH|1':'h','KAIZU SKY SPORTS MIX HD UK FEED 2 UK ENGLISH|2':'h','KAIZU SKY SPORTS MIX HEVC UK FEED 1 UK ENGLISH|1':'v','KAIZU SKY SPORTS MIX HEVC UK FEED 2 UK ENGLISH|2':'v','KAIZU SKY SPORTS MIX NOW FEED 1 UK ENGLISH|1':'h','KAIZU SKY SPORTS MIX NOW FEED 2 UK ENGLISH|2':'h','KAIZU SKY SPORTS MIX NOW FEED 3 UK ENGLISH|3':'h','KAIZU SKY SPORTS MIX NOW FEED 4 UK ENGLISH|4':'h','KAIZU SKY SPORTS MIX RAW HEVC VIP FEED 1 UK ENGLISH|1':'v','KAIZU SKY SPORTS MIX SD HEVC VIP FEED 1 UK ENGLISH|1':'v','KAIZU SKY SPORTS MIX SD HEVC VIP FEED 2 UK ENGLISH|2':'v','KAIZU SKY SPORTS MIX UK FEED 1 UK ENGLISH|1':'h','KAIZU SKY SPORTS MIX UK FEED 3 UK ENGLISH|3':'h','KAIZU SKY SPORTS MIX UK FEED 4 UK ENGLISH|4':'h','KAIZU SKY SPORTS MIX VIP FEED 5 UK ENGLISH|5':'h','KAIZU SKY SPORTS MIX VIP FEED 8 UK ENGLISH|8':'h','KAIZU SKYGO SKY SPORT MIX FEED 2 DE GERMAN|2':'h','KAIZU SKYGO SKY SPORT MIX FEED 3 DE GERMAN|3':'h','KAIZU SKYGO SKY SPORT MIX FEED 4 DE GERMAN|4':'h','KAIZU WOW SKY SPORT MIX HD FEED 1 DE GERMAN|1':'h','KAIZU WOW SKY SPORT MIX HD FEED 2 DE GERMAN|2':'h'},
  'sky-sport-motogp':{'KAIZU SKY SPORT MOTO GP HEVC IT FEED 1 IT ITALIAN|1':'h','KAIZU SKY SPORT MOTOGP IT FEED 1 IT ITALIAN|1':'h','KAIZU SKY SPORT MOTOGP IT FEED 10 IT ITALIAN|10':'h','KAIZU SKY SPORT MOTOGP IT FEED 11 IT ITALIAN|11':'h','KAIZU SKY SPORT MOTOGP IT FEED 2 IT ITALIAN|2':'h','KAIZU SKY SPORT MOTOGP IT FEED 4 IT ITALIAN|4':'v','KAIZU SKY SPORT MOTOGP IT FEED 5 IT ITALIAN|5':'v','KAIZU SKY SPORT MOTOGP IT FEED 6 IT ITALIAN|6':'v','KAIZU SKY SPORT MOTOGP IT FEED 7 IT ITALIAN|7':'v','KAIZU SKY SPORT MOTOGP IT FEED 8 IT ITALIAN|8':'h'},
  'sky-sport-tennis':{'KAIZU SKY SPORT TENNIS DE FEED 2 DE GERMAN|2':'h','KAIZU SKY SPORT TENNIS HD 720P DE FEED 1 DE GERMAN|1':'h','KAIZU SKY SPORT TENNIS HD 720P DE FEED 2 DE GERMAN|2':'h','KAIZU SKY SPORT TENNIS HD 720P DE FEED 3 DE GERMAN|3':'h','KAIZU SKY SPORT TENNIS HD 720P DE FEED 4 DE GERMAN|4':'h','KAIZU SKY SPORT TENNIS HD SAT DE FEED 2 DE GERMAN|2':'h','KAIZU SKY SPORT TENNIS HEVC DE FEED 2 DE GERMAN|2':'v','KAIZU SKY SPORT TENNIS HEVC DE FEED 3 DE GERMAN|3':'v','KAIZU SKY SPORT TENNIS HEVC DE FEED 4 DE GERMAN|4':'v','KAIZU SKY SPORT TENNIS HEVC IT FEED 1 IT ITALIAN|1':'h','KAIZU SKY SPORT TENNIS HEVC IT FEED 2 IT ITALIAN|2':'h','KAIZU SKY SPORT TENNIS IT FEED 1 IT ITALIAN|1':'h','KAIZU SKY SPORT TENNIS IT FEED 11 IT ITALIAN|11':'h','KAIZU SKY SPORT TENNIS IT FEED 12 IT ITALIAN|12':'h','KAIZU SKY SPORT TENNIS IT FEED 13 IT ITALIAN|13':'h','KAIZU SKY SPORT TENNIS IT FEED 3 IT ITALIAN|3':'h','KAIZU SKY SPORT TENNIS IT FEED 6 IT ITALIAN|6':'h','KAIZU SKY SPORT TENNIS IT FEED 7 IT ITALIAN|7':'h','KAIZU SKY SPORT TENNIS UK FEED 2 UK ENGLISH|2':'h','KAIZU SKY SPORTS TENNIS HD UK FEED 1 UK ENGLISH|1':'h','KAIZU SKY SPORTS TENNIS HD UK FEED 2 UK ENGLISH|2':'h','KAIZU SKY SPORTS TENNIS HEVC UK FEED 1 UK ENGLISH|1':'v','KAIZU SKY SPORTS TENNIS HEVC UK FEED 2 UK ENGLISH|2':'v','KAIZU SKY SPORTS TENNIS NOW FEED 1 UK ENGLISH|1':'h','KAIZU SKY SPORTS TENNIS NOW FEED 3 UK ENGLISH|3':'h','KAIZU SKY SPORTS TENNIS NOW FEED 4 UK ENGLISH|4':'h','KAIZU SKY SPORTS TENNIS UK FEED 2 UK ENGLISH|2':'h','KAIZU SKY SPORTS TENNIS UK FEED 3 UK ENGLISH|3':'h','KAIZU SKY SPORTS TENNIS UK FEED 4 UK ENGLISH|4':'h','KAIZU SKY SPORTS TENNIS VIP FEED 1 UK ENGLISH|1':'h','KAIZU SKY SPORTS TENNIS VIP FEED 2 UK ENGLISH|2':'h','KAIZU SKY SPORTS TENNIS VIP FEED 3 UK ENGLISH|3':'h','KAIZU SKY SPORTS TENNIS VIP FEED 5 UK ENGLISH|5':'h','KAIZU SKY SPORTS TENNIS VIP FEED 6 UK ENGLISH|6':'h','KAIZU SKYGO SKY SPORT TENNIS FEED 1 DE GERMAN|1':'h','KAIZU SKYGO SKY SPORT TENNIS FEED 1 UK ENGLISH|1':'h','KAIZU SKYGO SKY SPORT TENNIS FEED 2 UK ENGLISH|2':'h','KAIZU SKYGO SKY SPORT TENNIS FEED 3 UK ENGLISH|3':'h','KAIZU SKYGO SKY SPORT TENNIS FEED 4 DE GERMAN|4':'h','KAIZU SKYGO SKY SPORT TENNIS FEED 4 UK ENGLISH|4':'h','KAIZU WOW SKY SPORT TENNIS HD FEED 2 DE GERMAN|2':'h'},
  'sky-sport-uno':{'KAIZU SKY SPORT UNO IT FEED 1 IT ITALIAN|1':'h','KAIZU SKY SPORT UNO IT FEED 10 IT ITALIAN|10':'v','KAIZU SKY SPORT UNO IT FEED 11 IT ITALIAN|11':'v','KAIZU SKY SPORT UNO IT FEED 12 IT ITALIAN|12':'h','KAIZU SKY SPORT UNO IT FEED 3 IT ITALIAN|3':'v','KAIZU SKY SPORT UNO IT FEED 4 IT ITALIAN|4':'v','KAIZU SKY SPORT UNO IT FEED 5 IT ITALIAN|5':'h','KAIZU SKY SPORT UNO IT FEED 6 IT ITALIAN|6':'v','KAIZU SKY SPORT UNO IT FEED 7 IT ITALIAN|7':'h','KAIZU SKY SPORT UNO IT FEED 8 IT ITALIAN|8':'h','KAIZU SKY SPORT UNO IT FEED 9 IT ITALIAN|9':'v'},
  'sky-uno':{'KAIZU SKY UNO HEVC IT FEED 1 IT ITALIAN|1':'v','KAIZU SKY UNO IT FEED 1 IT ITALIAN|1':'h','KAIZU SKY UNO IT FEED 2 IT ITALIAN|2':'v','KAIZU SKY UNO IT FEED 5 IT ITALIAN|5':'h','KAIZU SKY UNO IT FEED 6 IT ITALIAN|6':'h','KAIZU SKY UNO IT FEED 9 IT ITALIAN|9':'v'}
};
function kzCodecOf(f, slug) {
  const tb = KZ_CODEC_TABLE[slug];
  if (tb && f.feedN) {
    const v = tb[kzNormKey(f.title, f.feedN)];
    if (v === 'h') return 'h264';
    if (v === 'v') return 'hevc';
  }
  // dichiarazione nel titolo: SOLO dopo "Quality:" (il nome del canale puo'
  // contenere "HEVC" e non c'entra col codec del feed)
  const q = (String(f.title || '').match(/Quality:\s*([^\n]*)/i) || [])[1] || '';
  if (/hevc|h\.?265|hvc1/i.test(q)) return 'hevc';
  if (/h\.?264|avc/i.test(q)) return 'h264';
  if (/^raw/i.test(String(f.quality || '').trim())) return 'hevc';
  return '';
}
function kzQualityRank(q, title) {
  const t = (String(title||'') + ' ' + String(q||'')).toLowerCase();
  if (/uhd|2160|\b4k\b/.test(t)) return 60;
  if (/1080|fhd/.test(t)) return 50;
  if (/720/.test(t)) return 40;
  if (/\bhd\b/.test(t)) return 35;
  if (/raw/.test(t)) return 30;
  if (/\bsd\b/.test(t)) return 20;
  return 25;
}
async function kzFetchList(slug, kzId, deadline) {
  const now = Date.now();
  const e = kzFeedCache.get(slug);
  if (e && now - e.t < KZ_FEED_TTL && e.feeds.length) return e.feeds;
  // v11.5: due tentativi dentro il budget; poi la lista vecchia (max 5 min).
  const end = Math.min(deadline || (now + KZ_LIST_TIMEOUT), now + KZ_LIST_TIMEOUT);
  let r = null, lastErr = '';
  for (let att = 0; att < 2; att++) {
    const left = end - Date.now();
    if (left < 2500) break;
    // v11.5: il primo tentativo non si mangia tutto il budget: ne resta per il secondo.
    const tThis = att === 0 ? Math.min(10000, left) : left;
    try {
      r = await fetchT(KZ_API + kzId + '.json', { headers: kzHeaders(), cf: KZ_CF }, tThis);
      if (r.ok) break;
      lastErr = 'HTTP ' + r.status; kzStat.list++;
    } catch (err) { lastErr = (err && err.message) || 'errore'; r = null; }
  }
  if (!r || !r.ok) {
    if (e && e.feeds.length && Date.now() - e.t < KZ_STALE_MS) { kzStat.listStale++; return e.feeds; }
    log('kaizu lista ' + slug + ' KO (' + (lastErr || 'errore') + ')');
    return null;
  }
  const j = await r.json().catch(() => null);
  const streams = (j && j.streams) || [];
  const feeds = [];
  for (const s of streams) {
    const url = String(s.url || '');
    if (!url || s.sourceName !== 'kaizu') continue;
    const fm = String(s.title || s.name || '').match(/Feed\s+(\d+)/i);
    feeds.push({
      url,
      cc: s.countryCode || s.country || '',
      lang: s.language || '',
      quality: s.quality || '',
      title: String(s.title || s.name || ''),
      ch: s.channelName || '',
      feedN: fm ? parseInt(fm[1], 10) : (feeds.length + 1)
    });
  }
  for (const f of feeds) {
    f.codec = kzCodecOf(f, slug);   // v11.9: h264 | hevc | ''
    f.rank = (f.cc === 'IT' ? 100 : 0) + kzQualityRank(f.quality, f.title)
      + (f.codec === 'h264' ? 60 : f.codec === 'hevc' ? -120 : 0);
  }
  feeds.sort((a, b) => b.rank - a.rank);
  kzFeedCache.set(slug, { feeds, t: Date.now() });
  return feeds.length ? feeds : (e && e.feeds.length ? e.feeds : null);
}
function kzInvalidate(slug) { kzFeedCache.delete(slug); }
function kzSelFrom(u) {
  const sp = (u && u.searchParams) || new Map();
  const kzN = parseInt(sp.get('kz') || '0', 10);
  return {
    feedN: (kzN >= 1 && kzN <= 200) ? kzN : 0,
    cc: sp.get('kzcc') || 'IT',
    q: (sp.get('kzq') || '').toLowerCase(),
    all: sp.get('kzall') === '1' || sp.get('kzcc') === 'ALL',
    hevc: sp.get('kz265') === '1' || sp.get('kzcodec') === 'any'   // v11.9
  };
}
// Ritorna il feed scelto {url,cc,quality,title,idx} oppure null.
// attempt>0 = il feed precedente e' fallito -> ruota sul successivo.
async function kzPick(slug, kzId, sel, attempt, deadline) {
  const feeds = await kzFetchList(slug, kzId, deadline);
  if (!feeds || !feeds.length) { kzStat.noFeed++; return null; }
  let pool = feeds;
  if (!sel.all && sel.cc) {
    const byCc = pool.filter(f => f.cc === sel.cc);
    if (byCc.length) pool = byCc;
  }
  // v11.9: H264 per tutti i canali. Se il canale ha almeno un feed H264 il
  // pool si restringe a quelli (HEVC resta solo se non c'e' altro).
  if (!sel.hevc && !sel.feedN) {
    const h264 = pool.filter(f => (f.codec || kzCodecOf(f, slug)) === 'h264');
    if (h264.length) pool = h264;
  }
  if (sel.q && sel.q !== 'any' && sel.q !== 'auto') {
    const byQ = pool.filter(f => kzQualityRank(f.quality, f.title) >=
      (sel.q === 'uhd' ? 60 : sel.q === 'fhd' || sel.q === '1080' ? 50 :
       sel.q === 'hd' || sel.q === '720' ? 40 : sel.q === 'raw' ? 30 : 20));
    if (byQ.length) pool = byQ;
  }
  // v11.5: se non c'e' una scelta esplicita, riprova per primo il feed che
  // ha appena funzionato (evita di ricadere su un feed guasto).
  if (!sel.feedN && !sel.q && attempt === 0) {
    const g = kzGood.get(slug);
    if (g && Date.now() - g.t < KZ_FEED_TTL) {
      const hit = pool.find(f => f.url === g.url);
      if (hit) { kzStat.pick++;
        return { url: hit.url, cc: hit.cc, quality: hit.quality, title: hit.title,
          feedN: hit.feedN, idx: pool.indexOf(hit), n: pool.length, good: true }; }
    }
  }
  let idx;
  if (sel.feedN) {
    const wanted = pool.find(f => f.feedN === sel.feedN);
    idx = wanted ? pool.indexOf(wanted) : (sel.feedN - 1) % pool.length;
  } else {
    const cur = kzCursor.get(slug) || 0;
    idx = (cur + (attempt || 0)) % pool.length;
    kzCursor.set(slug, (idx + 1) % pool.length);
  }
  const f = pool[idx % pool.length];
  kzStat.pick++;
  return { url: f.url, cc: f.cc, quality: f.quality, title: f.title, feedN: f.feedN,
    codec: f.codec || kzCodecOf(f, slug), idx: idx % pool.length, n: pool.length };
}
// /kzfeeds?ch=<slug> : report diagnostico dei feed disponibili (senza riprodurre)
async function kzFeedsReport(u) {
  const q = u.searchParams.get('ch') || u.searchParams.get('c') || '';
  const c = findCh(q);
  if (!c) return 'canale non mappato\n\n' + elencoCanali();
  if (!c.kz) return 'canale senza mappatura kaizu: ' + c.name;
  const end = Date.now() + 20000;
  const feeds = await kzFetchList(c.slug, c.kz, end);
  if (!feeds || !feeds.length) return 'NESSUN feed kaizu per ' + c.name + ' (rotazione indice: riprova tra poco)';
  const sel = kzSelFrom(u);
  const L = ['FEED KAIZU ' + c.name + ' (' + feeds.length + ' totali)',
    'selezione attiva: cc=' + (sel.all ? 'ALL' : sel.cc) + ' q=' + (sel.q || 'auto') + ' feed=' + (sel.feedN || 'auto'), ''];
  feeds.forEach((f, i) => {
    const cdc = f.codec || kzCodecOf(f, c.slug) || '?';   // v11.9
    const qn = (String(f.title).match(/Quality:\s*([^\n]*)/i) || [])[1] || f.quality || '';
    L.push(String(i + 1).padStart(3) + ' ' + (f.cc || '--').padEnd(3) + ' ' + String(f.quality || '--').padEnd(10)
      + ' ' + cdc.toUpperCase().padEnd(4) + ' Feed' + String(f.feedN).padStart(2) + '  ' + qn.slice(0, 45));
  });
  L.push('', 'manifest: /kaizu?ch=' + c.slug + '   (opzioni &kz=N &kzcc=IT|UK|ALL &kzq=uhd|fhd|hd|sd|raw|any &kzall=1)');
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
    if (out.url) { vavooFixIpUrl(out.url); return out.url; }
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
async function tryVavooId(id) {
  for (const base of VAVOO_MIRRORS.slice(0,2)) {
    try { const u=await vavooResolveId(base,id); if (u) return u; } catch (e) {}
  }
  return null; }
// v11.0: firma estesa: (slug, query, vid6, vid7, vvFull).
// Ordine candidati: 1) play ID COMPLETO c.vv (pattern addon, verificato 200),
// 2) vid6/vid7 numerici via /live/resolve (legacy, ancora 200), 3) mappa catalogo.
async function vavooResolveDual(slug,query,vid6,vid7,vvFull) {
  const t0=Date.now();
  const cacheKey=slug||('q:'+norm(query));
  const cachedUrl=vavooURLCache.get(cacheKey);
  if (cachedUrl&&cachedUrl.exp>t0) return cachedUrl.url;
  const healthKey=slug||norm(query);
  const health=getVavooHealth(healthKey);
  // 1) FULL-ID (pattern addon): la via principale v11.0
  if (vvFull) {
    try {
      const full=vavooFixIpUrl(await vavooResolveFull(vvFull));
      if (full) {
        vavooURLCache.set(cacheKey,{url:full,exp:Date.now()+VAVOO_URL_TTL});
        cbClear(slug,'vavoo'); return full;
      }
    } catch (e) { log('vavoo vv full err: '+(e&&e.message)); }
  }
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
  for (const cand of cands.slice(0,3)) {
    if (Date.now()-t0>RESOLVE_BUDGET) break;
    const url=vavooFixIpUrl(await tryVavooId(cand.id));
    noteVavooGoodHost(url);
    if (url) {
      updateVavooHealth(healthKey,cand.num);
      vavooURLCache.set(cacheKey,{url,exp:Date.now()+VAVOO_URL_TTL});
      cbClear(slug,'vavoo'); return url;
    }
    if (cand.num) recordVavooFail(healthKey,cand.num);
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

// --- ROTTA /live -----------------------------------------------------------
// v11.4: stanza /hd. Non e' un provider: sceglie la fonte con la qualita'
// migliore per QUEL canale. Ordine di qualita' misurato sui segmenti:
// ntv (Full HD 1080p quasi ovunque) -> daddy (hdm1, 396p-720p) -> kaizu -> vavoo.
// L'header x-tvnow-fallback dice quale fonte ha risposto davvero.
const HD_ORDER = ['ntv','daddy','kaizu','vavoo'];
async function liveHd(u,P,env) {
  const q=u.searchParams.get('ch')||u.searchParams.get('c')||'';
  if (!q) return R('uso: /hd?ch=<slug>\n\n'+elencoCanali(),200,TXT());
  const c=findCh(q);
  if (!c) return R('canale non mappato: "'+q+'"\n\n'+elencoCanali(),200,TXT());
  const has={kaizu:!!c.kz, ntv:!!c.ntv, vavoo:!!(c.vv||c.vavoo||c.vid6||c.vid7), daddy:!!c.daddy};
  const order=HD_ORDER.filter(p=>has[p]);
  if (!order.length) return R('NESSUN provider mappato per '+c.name,200,TXT());
  const errs=[];
  for (const p of order) {
    let txt=''; let st=200; let hdrs=null;
    try {
      const uu=new URL(u.toString());
      uu.searchParams.set('p',p);
      const r=await live(uu,P,env,p);
      st=r.status; hdrs=r.headers;
      txt=await r.text();
    } catch (e) { errs.push(p+': '+(e&&e.message)); continue; }
    if (txt.trimStart().startsWith('#EXTM3U')) {
      const h=new Headers(hdrs||TXT());
      h.set('x-tvnow-fallback',p);
      h.set('x-tvnow-room','hd');
      h.set('cache-control','no-cache');
      return new Response(txt,{status:st,headers:h});
    }
    errs.push(p+': '+txt.replace(/\s+/g,' ').slice(0,110));
  }
  return R('ERRORE: /hd non ha trovato una fonte per '+c.name+'\n'+errs.join('\n')+
    '\nRiprova tra qualche secondo.\n/why?ch='+c.slug,200,TXT());
}

async function live(u,P,env,legacy) {
  countReq('live');
  // v11.2: auto-warm globale RIMOSSO. Una richiesta su un canale non deve
  // scaldare tutti gli altri canali (lavoro condiviso = cascata tra canali).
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
  const allProvs=['kaizu','ntv','vavoo','daddy'];
  const available=allProvs.filter(p => {
    if (p==='kaizu') return !!c.kz;
    if (p==='ntv') return !!c.ntv;
    if (p==='vavoo') return !!(c.vv||c.vavoo||c.vid6||c.vid7);
    if (p==='daddy') return !!c.daddy;
    return false; });
  if (!available.length) return R('NESSUN provider mappato per '+c.name,200,TXT());

  // v10.46: PROVIDER ROOM - stanza esclusiva per provider.
  // Se l'utente ha esplicitato 1 provider (/daddy, /ntv, /vavoo, ?p=daddy),
  // quello e' l'UNICO provider provato. Niente cascade. Gli altri provider
  // per lo stesso canale vengono disattivati. Se fallisce, errore (cosi'
  // l'utente vede che daddy davvero non parte, non viene "salvato" da vavoo).
  // v11.2: stanza esclusiva = provider scelto, SEMPRE (anche se il canale
  // non e' mappato su quel provider: in quel caso errore chiaro, non auto).
  const exclusiveMode = prefList.length === 1;
  if (exclusiveMode && !available.includes(prefList[0])) {
    const other=available.map(p=>'/'+p+'?ch='+c.slug).join('  ');
    return R('ERRORE: il provider '+prefList[0].toUpperCase()+' non ha il canale '+c.name+
      ' (nessun altro provider usato al suo posto).'+
      (other?'\nQuesto canale c\'e\' su: '+other:'')+
      '\n/ch per la lista canali',200,TXT());
  }
  const winKey=c.slug+'|'+(prefParam||'auto')+'|'+forceSegs+'|'+(wide?1:0)+'|'+(strict264?1:0);
  const ckOf=prov=>c.slug+':'+prov+':'+forceSegs+':'+(wide?1:0)+':'+(strict264?1:0);
  const lw=lastWin.get(winKey);

  if (exclusiveMode) {
    const prov = prefList[0];
    // Attiva stanza: disattiva altre stanze per questo slug, reset CB/freeze
    activateRoom(c.slug, prov);
  }

  // v11.2: UN SOLO PROVIDER per richiesta. Nessuna cascata, nessun ponte.
  // Stanza (/daddy, /ntv, /vavoo, /kaizu): vale il provider scelto.
  // Auto (/live?ch=): vale il provider migliore per QUESTO canale.
  // Lo stato (CB, freeze, segFails) e' gia' per canale|provider, quindi un
  // canale non trascina giu' un altro.
  let tryOrder;
  if (exclusiveMode) {
    tryOrder = [prefList[0]];
  } else {
    let ordered=[];
    for (const p of prefList) if (available.includes(p)&&!ordered.includes(p)) ordered.push(p);
    const rest=available.filter(p=>!ordered.includes(p));
    rest.sort((a,b)=>provRank(c.slug,b)-provRank(c.slug,a));
    for (const p of rest) ordered.push(p);
    // v11.11: kaizu ha segmenti http (il browser li blocca). In automatico
    // va per ultimo: prima si prova chi manda il video in https dal worker.
    if (ordered.includes('kaizu') && ordered.some(p=>p!=='kaizu'))
      ordered=ordered.filter(p=>p!=='kaizu').concat(['kaizu']);
    const good=ordered.filter(p=>segFailCount(c.slug,p)<SEGFAIL_MAX);
    const bad=ordered.filter(p=>segFailCount(c.slug,p)>=SEGFAIL_MAX);
    const finalOrder=good.concat(bad);
    const cbLive=finalOrder.filter(p=>!cbInCooldown(c.slug,p) && !cbInHardBlock(c.slug,p) && !cbInPermBlock(c.slug,p) && !isSkipped(c.slug,p));
    const cbFrozen=finalOrder.filter(p=>cbInCooldown(c.slug,p) && !cbInHardBlock(c.slug,p) && !cbInPermBlock(c.slug,p));
    const hurt=k=>lagBad(k)||h265Bad(k);
    const ranked=cbLive.filter(p=>!hurt(c.slug+'|'+p))
      .concat(cbLive.filter(p=>hurt(c.slug+'|'+p)),cbFrozen);
    const pickOrder=ranked.length?ranked:finalOrder;
    tryOrder = [pickOrder[0]];
  }
  const chosen = tryOrder[0];

  const baseCtx={ P, ch:c.slug, wide, forceSegs, strict264, winKey };

  const provs={
    // v11.0: PROVIDER KAIZU. Stream list Nuvio -> feed kaizu -> manifest HLS.
    // Handle effimeri: se il manifest fallisce (400 invalid-handle / 503)
    // invalida la lista e ruota sul feed successivo (max KZ_MAX_TRIES).
    kaizu: async (ctxIn) => {
      if (!c.kz) return null;
      // v11.8: playlist kaizu recente -> risposta immediata al player e
      // aggiornamento in sottofondo (uno solo per canale ogni 8s).
      // v11.10: playlist condivisa (sopravvive agli isolati) -> subito al player
      if (!(ctxIn && ctxIn.warm)) {
        const shPl=await kzShGet(c.slug,'pl');
        if (shPl && shPl.startsWith('#EXTM3U')) {
          kzStat.shHit++;
          const lastR=kzRefresh.get(c.slug)||0;
          if (Date.now()-lastR > KZ_REFRESH_MS) {
            kzRefresh.set(c.slug,Date.now());
            try { bg(() => { provs.kaizu({warm:true}).catch(()=>{}); }); } catch (e) {}
          }
          return R(shPl,200,HLS_NO_CACHE());
        }
      }
      if (!(ctxIn && ctxIn.warm)) {
        const epl=plCache.get(ckOf('kaizu'));
        if (epl && Date.now()-epl.t < KZ_PL_FAST_MS) {
          kzStat.plFast++;
          const lastR=kzRefresh.get(c.slug)||0;
          if (Date.now()-lastR > KZ_REFRESH_MS) {
            kzRefresh.set(c.slug,Date.now());
            try { bg(() => { provs.kaizu({warm:true}).catch(()=>{}); }); } catch (e) {}
          }
          return R(epl.txt,200,HLS_NO_CACHE());
        }
      }
      const kzSel=kzSelFrom(u);
      const kzEnd=Date.now()+KZ_BUDGET_MS;   // v11.5: budget del provider
      // v11.10: stesso feed per tutto il minuto (evita i salti di sequenza)
      let kzPin=null;
      if (!kzSel.feedN) { try { kzPin=await kzShGet(c.slug,'feed'); } catch (e) {} }
      // v11.5: candidati (feed buono per primo, poi per qualita'), fino a 3
      const cands=[];
      for (let attempt=0; attempt<KZ_MAX_TRIES; attempt++) {
        if (kzEnd-Date.now()<2500) { log('kaizu '+c.slug+' budget finito'); break; }
        let pick=null;
        try { pick=await kzPick(c.slug,c.kz,kzSel,attempt,kzEnd); }
        catch (e) { break; }
        if (!pick) {
          // v11.7: lista caduta/lenta. Se conosciamo gia' un feed buono per
          // questo canale (ultimi 60s) si salta la lista e si va al manifest.
          const gb = kzGood.get(c.slug);
          if (gb && Date.now() - gb.t < KZ_FEED_TTL) {
            kzStat.listFail++;
            log('kaizu ' + c.slug + ' lista KO: uso il feed buono (' + Math.round((Date.now()-gb.t)/1000) + 's fa)');
            cands.push({ url: gb.url, cc: 'IT', quality: '', title: 'feed buono', feedN: 0 });
            break;
          }
          // v11.5: la lista risponde ma senza sorgenti kaizu per questo id:
          // dirlo chiaramente invece di un "null" generico.
          if (exclusiveMode)
            return R('ERRORE: KAIZU non ha sorgenti per '+c.name+' (id '+c.kz+').'+
              '\nLa lista risponde ma senza feed kaizu per questo canale.'+
              '\n/ch per la lista canali',200,TXT());
          cbRecordFail(c.slug,'kaizu'); return null;
        }
        if (!cands.some(x=>x.url===pick.url)) cands.push(pick);
      }
      if (kzPin && /^https?:\/\//.test(kzPin) && !cands.some(x=>x.url===kzPin))
        cands.unshift({url:kzPin,cc:'IT',quality:'',title:'feed fissato',feedN:0,codec:'h264',pinned:true});
      if (!cands.length) {
        // v11.7: nessun feed scelto (di solito lista giu'). Non lo lasciamo
        // silenzioso: prima si prova l'ultima playlist buona del canale.
        kzStat.listFail++;
        log('kaizu ' + c.slug + ' nessun feed (lista KO)');
        const keep0 = kzLastPl.get(c.slug);
        if (keep0 && Date.now() - keep0.t < KZ_PL_KEEP_MS) {
          try {
            kzStat.plStale++;
            log('kaizu ' + c.slug + ' playlist in cache (' + Math.round((Date.now()-keep0.t)/1000) + 's fa)');
            return await emitPlaylist(ckOf('kaizu'),c.slug,'kaizu',keep0.txt,keep0.base,
              Object.assign({},baseCtx,ctxIn||{},{prov:'kaizu',ref:KZ_REF,origin:'https://nuviosports.xyz'}));
          } catch (e) {}
        }
        if (!(ctxIn && ctxIn.warm)) cbRecordFail(c.slug,'kaizu');
        return null;
      }
      // v11.5: il manifest e' lento (misurato 0.6-20s) e a volte risponde 503
      // "resolution-in-progress". I feed si provano UNO ALLA VOLTA: chiedendoli
      // in parallelo l'origine rallenta ancora (stessa IP, misurato).
      // Primo feed: timeout generoso (14s). Se risponde 503/abort si riprova
      // la STESSA fonte una volta breve: l'origine nel frattempo ha finito la
      // risoluzione e di solito risponde subito. Poi si passa al feed dopo.
      // v11.9: HEDGE. Prima si aspettava il feed 1 per 18s e solo dopo si
      // provava il 2: con l'origine lenta l'avvio superava i 20s. Ora i feed
      // partono scaglionati (0s, 3,5s, 7s) e vince il primo che risponde;
      // il feed 1 viene ritentato a 6s (l'origine a volte finisce la
      // risoluzione e risponde subito al secondo colpo).
      const kzManStart=(cd,i)=> (async () => {
        if (i) await new Promise(r=>setTimeout(r,i*3000));
        const left=kzEnd-Date.now();
        if (!cd||left<3000) throw new Error('budget');
        const ms=Math.min(Math.max(left-2500,5000),12000);
        const txt=await fetchUpstreamPl('kaizu|'+c.slug+'|'+cd.url.slice(-20),cd.url,
          kzHeaders({'Accept':'*/*'}),ms);
        if (!txt || !txt.trimStart().startsWith('#EXTM3U')) throw new Error('manifest vuoto');
        return {cd,txt};
      })();
      const kzRuns=[];
      for (let ci=0; ci<cands.length&&ci<3; ci++) kzRuns.push(kzManStart(cands[ci],ci));
      if (cands[0]) kzRuns.push((async()=>{ await new Promise(r=>setTimeout(r,6000));
        const left=kzEnd-Date.now(); if (left<4000) throw new Error('budget');
        const txt=await fetchUpstreamPl('kaizu|'+c.slug+'|'+cands[0].url.slice(-20),cands[0].url,
          kzHeaders({'Accept':'*/*'}),Math.min(left-2000,8000));
        if (!txt || !txt.trimStart().startsWith('#EXTM3U')) throw new Error('manifest vuoto');
        return {cd:cands[0],txt}; })());
      let kzWin=null;
      try { kzWin=await Promise.any(kzRuns); } catch (e) { kzWin=null; }
      if (kzWin) {
        const cd=kzWin.cd, txt=kzWin.txt;
        kzStat.manifest++;
        kzGood.set(c.slug,{url:cd.url,t:Date.now()});   // v11.5: feed buono ricordato
        kzLastPl.set(c.slug,{txt,base:cd.url,t:Date.now()}); // v11.7: playlist buona
        log('kaizu '+c.slug+' feed#'+cd.feedN+' '+cd.cc+' '+(cd.codec||'?')+' '+cd.quality+' OK');
        const kzResp=await emitPlaylist(ckOf('kaizu'),c.slug,'kaizu',txt,cd.url,
          Object.assign({},baseCtx,ctxIn||{},{prov:'kaizu',ref:KZ_REF,origin:'https://nuviosports.xyz',
            forceSegs:KZ_SEGS}));
        try {
          const body=await kzResp.clone().text();
          bg(async()=>{ await kzShPut(c.slug,'pl',body,KZ_SH_PL_TTL);
            if (!cd.pinned) await kzShPut(c.slug,'feed',cd.url,KZ_SH_FEED_TTL); });
        } catch (e) {}
        return kzResp;
      }
      kzStat.failManifest++;
      log('kaizu '+c.slug+' nessun manifest ('+cands.length+' feed provati)');
      kzInvalidate(c.slug); kzGood.delete(c.slug);
      if (!(ctxIn && ctxIn.warm)) cbRecordFail(c.slug,'kaizu');
      // v11.7: ultimo tentativo con l'ultima playlist buona (max 90s).
      const keep = kzLastPl.get(c.slug);
      if (keep && Date.now() - keep.t < KZ_PL_KEEP_MS) {
        try {
          kzStat.plStale++;
          log('kaizu ' + c.slug + ' playlist in cache (' + Math.round((Date.now()-keep.t)/1000) + 's fa)');
          return await emitPlaylist(ckOf('kaizu'),c.slug,'kaizu',keep.txt,keep.base,
            Object.assign({},baseCtx,ctxIn||{},{prov:'kaizu',ref:KZ_REF,origin:'https://nuviosports.xyz'}));
        } catch (e) {}
      }
      return null;
    },
    vavoo: async (ctxIn) => {
      if (!c.vv&&!c.vavoo&&!c.vid6&&!c.vid7) return null;
      if (segFailCount(c.slug,'vavoo')>=SEGFAIL_MAX) {
        vavooFlip(c.slug); clearSegFails(c.slug,'vavoo');
      } else if (segFailCount(c.slug,'vavoo')>=SEGFAIL_EARLY) {
        const ent=vavooURLCache.get(c.slug);
        if (ent&&ent.exp-Date.now()<40000) vavooURLCache.delete(c.slug);
      }
      const vu=await vavooResolveCh(c);
      if (!vu) return null;
      if (/\.m3u8(\?|$)/i.test(vu)) {
        let txt;
        try {
          txt=await fetchUpstreamPl('vavoo|'+c.slug,vu,vavooHeaders({'User-Agent':'VAVOO/1.0'}),8000);  // v10.45: 8s
          noteVavooHostResult(true);
        } catch (e) {
          noteVavooHostResult(false);
          vavooURLCache.delete(c.slug); cbRecordFail(c.slug,'vavoo'); return null;
        }
        return await emitPlaylist(ckOf('vavoo'),c.slug,'vavoo',txt,vu,
          Object.assign({},baseCtx,ctxIn||{},{prov:'vavoo',ref:'https://vavoo.to/',origin:'https://vavoo.to'}));
      }
      return R('redirect vavoo',302,{Location:vu,...CORS()});
    },
    ntv: async (ctxIn) => {
      if (!c.ntv) return null;
      const pl=await ntvPlaylist(c.ntv,c.slug);
      return await emitPlaylist(ckOf('ntv'),c.slug,'ntv',pl.txt,pl.base,
        Object.assign({},baseCtx,ctxIn||{},{prov:'ntv',ref:pl.ref,origin:''}));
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
  // v11.2: riserva solo la playlist del provider scelto per questo canale
  if (lw && lw.prov===chosen && Date.now()-lw.t<PL_STALE_MS) {
    const ent=plCache.get(ckOf(chosen));
    if (ent) { segStat.swr++; return R(ent.txt,200,HLS_NO_CACHE()); }
  }

  // v10.41: prewarm SOLO se non c'e' vincitore recente (mai durante il play)
  // v11.5: niente prewarm per kaizu. Faceva una SECONDA richiesta identica
  // all'origine (l'addon risponde lenta e per IP): raddoppiava l'attesa.
  if (!lw) {
    for (const prov of tryOrder) {
      if (prov==='kaizu') continue;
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
      if (!exclusiveMode) markNoSource(c.slug,prov,'null');
    } catch (e) {
      const msg=e&&e.message?e.message:String(e);
      lastErr=prov+': '+msg;
      roomRecordFail(c.slug,prov);
      if (!firstErrObj&&/FREEZE/i.test(msg)) firstErrObj=msg;
      if (msg.indexOf('timeout')>=0) cbRecordFail(c.slug,prov);
    }
  }

  // v10.42/v11.2: graceful retry - solo la playlist del provider scelto.
  // Nessun prestito dallo stesso canale su un altro provider.
  {
    const ent=plCache.get(ckOf(chosen));
    if (ent&&Date.now()-ent.t<CLAMP_RELEASE_MS) {
      const gk='gr:'+winKey;
      if (!gracefulRetriedMap.has(gk)) {
        gracefulRetriedMap.set(gk,Date.now());
        segStat.gracefulReset++;
        log('graceful '+ckOf(chosen)+' (eta '+Math.round((Date.now()-ent.t)/1000)+'s)');
        return R(ent.txt,200,HLS_NO_CACHE());
      }
    }
  }

  const altLinks=(exclusiveMode?'':'Prova un altro provider: ')+
    ['kaizu','ntv','vavoo','daddy'].filter(p=>p!==chosen&&available.includes(p))
      .map(p=>'/'+p+'?ch='+c.slug).join('  ');
  if (exclusiveMode) {
    return R('ERRORE: provider '+chosen.toUpperCase()+' KO per '+c.name+
      ' (stanza esclusiva: nessun fallback, nessun ponte). Ultimo: '+lastErr+
      '\nRiprova tra qualche secondo.'+(altLinks?'\n'+altLinks:'')+
      '\n/why?ch='+c.slug,200,TXT());
  }
  return R('ERRORE: provider '+chosen.toUpperCase()+' KO per '+c.name+
    ' (un solo provider per richiesta, nessuna cascata). Ultimo: '+lastErr+
    (altLinks?'\n'+altLinks:'')+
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
  // v11.6: kaizu - i segmenti vanno dritti all'origine. Il worker su
  // Cloudflare riceve 403 sul percorso /api/kaizu/s/*, il browser no.
  // L'origine manda 'access-control-allow-origin: *' (307 compreso).
  if (ctx.prov==='kaizu' && /^https?:\/\/([a-z0-9-]+\.)*nuviosports\.xyz\//i.test(abs)) return abs;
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
    if (st.base&&st.base!==baseUrl) { st.base=baseUrl; st.discont=true; }
    else if (!st.base) st.base=baseUrl;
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
  if (prov==='kaizu') {
    if (!c.kz) return null;
    const sel=kzSelFrom(null);
    const pick=await kzPick(c.slug,c.kz,sel,0);
    if (!pick) return null;
    return {url:pick.url,headers:kzHeaders(),label:'KAIZU'};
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
    // v10.49: referer dalla famiglia del resolve (iosplayer -> ilovetoplay.xyz)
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
  for (const prov of ['kaizu','ntv','vavoo','daddy']) {
    const mapped=prov==='kaizu'?!!c.kz:prov==='ntv'?!!c.ntv:prov==='daddy'?!!c.daddy:!!(c.vv||c.vavoo||c.vid6||c.vid7);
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
    const res=await Promise.all(['kaizu','ntv','vavoo','daddy'].map(async s => {
      try { return await checksegOne(s,ch); } catch(e){ return ['--- '+s+' ---','ERR']; } }));
    for (const part of res) L.push(...part,'');
    return R(L.join('\n'),200,TXT());
  }
  L.push(...(await checksegOne(source,ch)),'');
  return R(L.join('\n'),200,TXT());
}
async function warm() { const t0=Date.now();
  let ok=0,err=0;
  for (let i=0;i<DADDY_EDGE_IDS.length;i+=8)
    await Promise.all(DADDY_EDGE_IDS.slice(i,i+8).map(async id => { try{await daddyResolve(id,null);ok++}catch(e){err++} }));
  const ntvList=CHANNELS.filter(c=>c.ntv);
  for (let i=0;i<ntvList.length;i+=8)
    await Promise.all(ntvList.slice(i,i+8).map(async c => { try{await ntvToken(c.ntv,c.slug);ok++}catch(e){err++} }));
  const kzList=CHANNELS.filter(c=>c.kz);
  for (let i=0;i<Math.min(kzList.length,12);i+=4)
    await Promise.all(kzList.slice(i,i+4).map(async c => { try{await kzFetchList(c.slug,c.kz);ok++}catch(e){err++} }));
  const vvList=CHANNELS.filter(c=>c.vv||c.vavoo||c.vid6||c.vid7);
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
  for (const pv of ['kaizu','ntv','vavoo','daddy']) {
    L.push(pv+': '+adaptLine(c.slug,pv));
    const s=servedSeq.get(c.slug+'|'+pv);
    if (s) L.push('   seq '+s.seq+' ('+Math.round((Date.now()-s.t)/1000)+'s fa)');
    const st=plState.get(c.slug+'|'+pv);
    if (st) L.push('   plState lastSeq '+st.lastSeq+' clampAt '+(st.clampAt?Math.round((Date.now()-st.clampAt)/1000)+'s fa':'no'));
  }
  L.push('');
  for (const pv of ['kaizu','ntv','vavoo','daddy']) {
    const has=pv==='kaizu'?!!c.kz:pv==='ntv'?!!c.ntv:pv==='daddy'?!!c.daddy:!!(c.vv||c.vavoo||c.vid6||c.vid7);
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
    'prov '+(PROV_TIMEOUT_MS/1000)+'s | seg '+(SEG_TIMEOUT/1000)+'s x2 | deadline '+(LIVE_DEADLINE_MS/1000)+'s | cache '+SEG_CACHE_TTL+'s',
    'segsMin 6 | freeze '+STALE_FACTOR+'x target | CB '+CB_FAIL_TH+'/'+(CB_FAIL_WIN/1000)+'s cool '+(CB_COOLDOWN/1000)+'s',
    'Cache API hit='+segStat.apiHits+' origine='+segStat.origin+' buffered='+segStat.buffered+' big='+segStat.bigStream+' join='+segStat.joined+' timeout='+segStat.timeouts,
    'DISCONT emesse='+segStat.discont+' | clamp='+segStat.clamped+' | SWR='+segStat.swr,
    'FREEZE='+segStat.loopDetect+' | recover='+segStat.freezeRecover+' | HEVC='+segStat.hevcBlock,
    'corrupt='+segStat.segCorrupt+' | blip='+segStat.cdnBlip+' | HARD='+segStat.hardBlock+' | ZOMBIE='+segStat.zombieReset+' | GRACEFUL='+segStat.gracefulReset,
    'DELAY: '+(est.sort().join(' | ')||'nessuna'),
    'Cache: NTV='+tokenCache.size+' Daddy='+daddyCache.size+' ['+(dch.slice(0,8).join(',')||'-')+'] VavooURL='+vavooURLCache.size+' plCache='+plCache.size+'/'+MAX_PLCACHE,
    'KAIZU: lista='+kzStat.list+' stale='+kzStat.listStale+' listFail='+kzStat.listFail+' plStale='+kzStat.plStale+' manifest='+kzStat.manifest+' fail='+kzStat.failManifest+' pick='+kzStat.pick+' noFeed='+kzStat.noFeed+' plFast='+kzStat.plFast+' feedCache='+kzFeedCache.size+' good='+kzGood.size+' | cache condivisa: hit='+kzStat.shHit+' put='+kzStat.shPut+' err='+kzStat.shErr,
    'H265: '+(h265.join(', ')||'nessuno')+' | FREEZE: '+(fz.join(', ')||'nessuno'),
    'SEQ: '+servedSeqManual(),
    'CB: '+(cds.join(', ')||'nessuno')+' | segFails: '+(sf.join(', ')||'nessuno'),
    'live='+reqStats.live+' seg='+reqStats.seg,
    'Log:','  '+(logs.slice(-20).join('\n  ')||'(vuoti)')
  ].join('\n'); }
function uso(P) { return [VER,'',
    'PROVIDERS: kaizu (nuovo, decine di feed Sky/DAZN/Eurosport IT fino 4K) | ntv | vavoo (sistemato full-id) | daddy (fastpath hdm1)','',
    '  /live?ch=<slug>                cascade auto: kaizu -> ntv -> vavoo -> daddy',
    '  /kaizu?ch=<slug>               solo provider kaizu',
    '  /kaizu?ch=<slug>&kz=3          kaizu feed N specifico',
    '  /kaizu?ch=<slug>&kzq=uhd       kaizu qualita\': uhd|fhd|hd|sd|raw|any',
    '  /kaizu?ch=<slug>&kzcc=UK       kaizu paese feed: IT (default) | UK | ALL',
    '  /kaizu?ch=<slug>&kzall=1       kaizu disattiva filtro paese',
    '  /kzfeeds?ch=<slug>             elenco feed kaizu disponibili per canale',
    '  /ntv?ch=<slug> /vavoo?ch=<slug> /daddy?ch=<slug>   stanza provider singola',
    '  /hd?ch=<slug>                  QUALITA\' MIGLIORE: ntv (Full HD) -> daddy -> kaizu -> vavoo',
    '  /live?ch=<slug>&strict264=1    forza H264',
    '  /player?ch=<slug>              player: frag/MB/disc in tempo reale',
    '  /why?ch=<slug>                 tempi playlist e segmento + validazione',
    '  /diag?ch=<slug>                mostra se emette DISCONTINUITY',
    '  /probe?ch=<slug>               stato plState (lastSeq, clamp)',
    '  /debug                         contatori completi',
    '  /test?name=<p>&ch=<c>          catena completa di risoluzione dei candidati',
    '',
    'v11.0: KAIZU (pattern addon nuviosports.xyz, handle effimeri + rotazione feed),',
    '       VAVOO full-id + firma vypn, DADDY fastpath wideiptv.top/hdm1.',''].join('\n'); }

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
const FAMELACK_URLS = {
  'eurosport 1': 'https://r.eu.cdn-redge.media/livehls/oeu/mt/live/eurosport_1_it/live.livx/playlist.m3u8',
  'eurosport 2': 'https://r.eu.cdn-redge.media/livehls/oeu/mt/live/eurosport_2_it/live.livx/playlist.m3u8'
};
async function testEp(u, env) {
  if (!diagOk(u, env)) return R('token richiesto: aggiungi &k=<ADMIN_TOKEN>', 200, TXT());
  const name = (u.searchParams.get('name') || '').toLowerCase();
  const chRaw = u.searchParams.get('ch') || '';
  const ch = chRaw.toLowerCase();
  if (!name) return R('uso: /test?name=<matchora|mediahosting|freeshot|timstreams|famelack|damitv>&ch=<canale>', 200, TXT());
  const L = ['TVNOW-CF v10.55 /test ' + name + (ch ? ' :: ' + ch : ''), ''];
  try {
    if (name === 'matchora') await testMatchora(ch || 'sky sport calcio', L);
    else if (name === 'mediahosting') await testMediahosting(ch || 'sky sport 24', L);
    else if (name === 'freeshot') await testFreeshot(chRaw || 'SkySport24IT', L);
    else if (name === 'timstreams') await testTimstreams(ch || 'dazn-1-italia', L);
    else if (name === 'famelack') await testFamelack(ch || 'eurosport 1', L);
    else if (name === 'damitv') await testDamitv(ch || 'sky sport 24', L);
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
async function testDamitv(ch, L) {
  const r0 = await testGet('https://ondemand.st/papi/matches/all', { 'user-agent': UA_TEST, 'referer': 'https://ondemand.st/' }, 15000);
  const b0 = await r0.text();
  L.push('matches/all: HTTP ' + r0.status + ' | len ' + b0.length);
  const re = /\{"id":"([^"]+)","title":"([^"]+)"/g; let m; const hits = [];
  while ((m = re.exec(b0)) !== null) { if (m[2].toLowerCase().indexOf(ch) >= 0) hits.push(m[1] + ' :: ' + m[2].trim()); }
  L.push('canali trovati (' + hits.length + '): ' + (hits.length ? hits.slice(0, 6).join(' | ') : 'nessuno'));
  L.push('NOTA: i canali /c/ di DamitV sono rest TikTok (segmenti PNG zlib decodificati dal browser): non servibili direttamente dal worker.');
}
// ============================================================================
// v11.12 - SPORTS4U: gate, watch, playlist, segmenti
// ============================================================================
const S4U_BASE = 'https://sports4u.st';
const S4U_IDS = {
  'sky-sport-24':      'SkySport24.it',
  'sky-sport-uno':     'SkySportUno.it',
  'sky-sport-calcio':  'SkySportCalcio.it',
  'sky-sport-arena':   'SkySportArena.it',
  'sky-sport-f1':      'SkySportF1.it',
  'sky-sport-motogp':  'SkySportMotoGP.it',
  'sky-sport-basket':  'SkySportBasket.it',
  'sky-sport-max':     'SkySportMax.it',
  'sky-sport-golf':    'SkySportGolf.it',
  'sky-sport-tennis':  'SkySportTennis.it',
  'sky-sport-legend':  'SkySportLegend.it',
  'sky-sport-mix':     'skyit.sky-sport-mix.it',
  'dazn-1':            'dazn.dazn.it'
};
const S4U_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
function s4uHeaders(extra) {
  return Object.assign({
    'user-agent': S4U_UA,
    'accept': '*/*',
    'accept-language': 'it-IT,it;q=0.9,en;q=0.8',
    'origin': S4U_BASE,
    'referer': S4U_BASE + '/'
  }, extra || {});
}
function s4uList() {
  const L = ['=== SPORTS4U ===', 'uso: /s4u?ch=<slug>   (playlist)', '/s4u-player?ch=<slug>  (pagina player)', ''];
  for (const k of Object.keys(S4U_IDS)) L.push(k.padEnd(20) + S4U_IDS[k]);
  return L.join('\n');
}

// --- piccola cache su Cache API (la memoria del worker viene azzerata) ------
function s4uCacheKey(name) { return new Request('https://s4u-cache.internal/' + encodeURIComponent(name)); }
async function s4uCacheGet(name) {
  try { const r = await caches.default.match(s4uCacheKey(name)); return r ? await r.json() : null; }
  catch (e) { return null; }
}
async function s4uCachePut(name, obj, ttl) {
  try {
    await caches.default.put(s4uCacheKey(name), new Response(JSON.stringify(obj), {
      headers: { 'content-type': 'application/json', 'cache-control': 'max-age=' + Math.max(60, ttl | 0) }
    }));
  } catch (e) {}
}

// --- helper del gate (stessi conti del sito) --------------------------------
function s4uB64u(buf) {
  const b = new Uint8Array(buf); let s = '';
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function s4uB64d(str) {
  const s = atob(String(str).replace(/-/g, '+').replace(/_/g, '/'));
  const u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u;
}
function s4uHex16(u) { let s = ''; for (let i = 0; i < 16; i++) s += u[i].toString(16).padStart(2, '0'); return s; }
function s4uCalc(seed, ops) {
  let n = seed >>> 0;
  for (const pair of ops) {
    const o = pair[0], x = pair[1];
    if (o === 'x') n = (n ^ x) >>> 0;
    else if (o === 'a') n = (n + x) >>> 0;
    else if (o === 'm') n = Math.imul(n, x | 1) >>> 0;
    else if (o === 'r') n = ((n << (x & 31)) | (n >>> (32 - (x & 31) & 31))) >>> 0;
  }
  return n;
}
async function s4uGate(force) {
  if (!force) {
    const g = await s4uCacheGet('gate');
    if (g && g.clearance && g.until - Date.now() > 60000) return g.clearance;
  }
  const t0 = Date.now();
  const cr = await fetchT(S4U_BASE + '/api/gate/challenge', { method: 'POST', headers: s4uHeaders() }, 10000);
  if (!cr.ok) throw new Error('challenge HTTP ' + cr.status);
  const ch = (await cr.json()).data;
  if (!ch || !ch.token || !ch.salt) throw new Error('challenge vuoto');
  const pre = String(ch.prefix || '').toLowerCase();
  const sub = crypto.subtle;
  const baseKey = await sub.importKey('raw', s4uB64d(ch.salt), 'PBKDF2', false, ['deriveBits']);
  let counter = -1, key = null;
  for (let i = 0; i < ch.max; i++) {
    const salt = new Uint8Array(4);
    new DataView(salt.buffer).setUint32(0, i);
    const bits = new Uint8Array(await sub.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt: salt, iterations: ch.cost }, baseKey, 256));
    if (s4uHex16(bits) === pre) { counter = i; key = bits; break; }
  }
  if (counter < 0) throw new Error('gate non risolto');
  const lay = ch.probe.lay.w + 2 * ch.probe.lay.p + 2 * ch.probe.lay.b;
  const sty = ch.probe.sty;
  const cv = s4uCalc(ch.probe.calc.seed, ch.probe.calc.ops);
  const sig = 0;
  const msg = lay + '|' + sty.join(',') + '|' + cv + '|' + sig;
  const hk = await sub.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const proof = s4uB64u(await sub.sign('HMAC', hk, new TextEncoder().encode(msg)));
  const vr = await fetchT(S4U_BASE + '/api/gate/verify', {
    method: 'POST',
    headers: s4uHeaders({ 'content-type': 'application/json' }),
    body: JSON.stringify({ token: ch.token, c: counter, key: s4uB64u(key),
      lay: lay, sty: sty, calc: cv, sig: sig, ms: Math.round(Date.now() - t0), proof: proof })
  }, 15000);
  const vj = await vr.json();
  const clearance = vj && vj.data && vj.data.clearance;
  if (!clearance) throw new Error('gate rifiutato (' + vr.status + ')');
  const ttl = Number(vj.data.ttl) || 300;
  await s4uCachePut('gate', { clearance: clearance, until: Date.now() + ttl * 1000 }, ttl);
  return clearance;
}

// --- scelta della fonte -----------------------------------------------------
async function s4uPick(id) {
  const cached = await s4uCacheGet('pick:' + id);
  if (cached && cached.ref) return cached;
  const r = await fetchT(S4U_BASE + '/api/streams/channels/' + id + '?lang=en&country=IT',
    { headers: s4uHeaders() }, 10000);
  if (!r.ok) throw new Error('lista stream HTTP ' + r.status);
  const j = await r.json();
  const list = ((j && j.data) || []).filter(function (s) { return s && s.ref && !s.hevc; });
  if (!list.length) throw new Error('nessuno stream h264');
  const rank = function (s) { return s.quality === 'hd' ? 0 : s.quality === 'raw' ? 1 : s.quality === 'sd' ? 2 : 3; };
  const good = function (s) { return (s.health && s.health.status === 'good') ? 0 : 1; };
  list.sort(function (a, b) { return (good(a) - good(b)) || (rank(a) - rank(b)); });
  const pick = { ref: list[0].ref, name: list[0].name };
  await s4uCachePut('pick:' + id, pick, 600);
  return pick;
}

// --- playlist firmata -------------------------------------------------------
async function s4uText(slug, id) {
  const pick = await s4uPick(id);
  let last = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    const gate = await s4uGate(attempt > 0);
    const wr = await fetchT(S4U_BASE + '/api/watch', {
      method: 'POST',
      headers: s4uHeaders({ 'content-type': 'application/json' }),
      body: JSON.stringify({ ref: pick.ref, gate: gate })
    }, 10000);
    const wj = await wr.json().catch(function () { return null; });
    const url = wj && wj.data && wj.data.streamUrl;
    if (!url) { last = 'watch HTTP ' + wr.status; await s4uGate(true); continue; }
    const abs = url.indexOf('http') === 0 ? url : S4U_BASE + url;
    const pr = await fetchT(abs, { headers: s4uHeaders() }, 12000);
    if (!pr.ok) { last = 'edge HTTP ' + pr.status; if (pr.status === 401 || pr.status === 403) continue; throw new Error(last); }
    const txt = await pr.text();
    if (txt.indexOf('#EXTM3U') !== 0 && txt.indexOf('#EXTM3U') < 0) { last = 'playlist non valida'; continue; }
    return { txt: txt, base: abs, name: pick.name };
  }
  throw new Error(last || 'sports4u non raggiungibile');
}

function s4uRewrite(txt, base, P, slug) {
  const absOf = function (x) { try { return new URL(x, base).href; } catch (e) { return x; } };
  const wrap = function (x) { return P + '/s4u-seg?ch=' + encodeURIComponent(slug) + '&u=' + encodeURIComponent(x); };
  const out = [];
  const lines = String(txt).split('\n');
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const line = raw.trim();
    if (!line) { out.push(raw); continue; }
    if (line.charAt(0) === '#') {
      out.push(line.replace(/URI="([^"]+)"/g, function (m, x) { return 'URI="' + wrap(absOf(x)) + '"'; }));
      continue;
    }
    const a = absOf(line);
    if (/\.m3u8(\?|$)/i.test(a)) {
      out.push(P + '/s4u?ch=' + encodeURIComponent(slug) + '&m=' + encodeURIComponent(a));
      continue;
    }
    out.push(wrap(a));
  }
  return out.join('\n');
}

// --- rotte ------------------------------------------------------------------
async function s4uEp(u, P) {
  const slug = u.searchParams.get('ch') || '';
  const id = S4U_IDS[slug];
  if (!id) return R(s4uList(), 200, TXT());
  try {
    const r = await s4uText(slug, id);
    return R(s4uRewrite(r.txt, r.base, P, slug), 200, HLS_NO_CACHE());
  } catch (e) {
    return R('sports4u ' + slug + ': ' + (e && e.message ? e.message : e), 502, TXT());
  }
}
async function s4uSeg(u, req) {
  const t = u.searchParams.get('u');
  if (!t) return R('uso: /s4u-seg?u=<url>', 200, TXT());
  let target;
  try { target = new URL(t); } catch (e) { return R('url non valida', 400, TXT()); }
  if (!/(^|\.)sports4u\.st$/i.test(target.hostname)) return R('host non consentito', 403, TXT());
  const h = s4uHeaders();
  const range = req && req.headers ? req.headers.get('Range') : null;
  if (range) h['range'] = range;
  let r;
  try { r = await fetchT(target.href, { headers: h }, 12000); }
  catch (e) { return new Response('upstream ' + (e && e.message), { status: 502, headers: CORS() }); }
  if (!r.ok) return new Response('upstream ' + r.status, { status: 502, headers: CORS() });
  const hh = new Headers(CORS());
  hh.set('content-type', r.headers.get('content-type') || 'video/mp2t');
  hh.set('cache-control', 'no-store');
  hh.set('accept-ranges', 'bytes');
  const cr = r.headers.get('content-range'); if (cr) hh.set('content-range', cr);
  const cl = r.headers.get('content-length'); if (cl) hh.set('content-length', cl);
  return new Response(r.body, { status: r.status, headers: hh });
}
async function s4uPlayer(u, P) {
  const slug = u.searchParams.get('ch') || 'sky-sport-motogp';
  const name = (S4U_IDS[slug] || slug);
  const html = '<!DOCTYPE html><html lang="it"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>' + slug + '</title>' +
    '<script src="https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js"><\/script>' +
    '<style>*{box-sizing:border-box}body{margin:0;background:#000;color:#eee;font-family:system-ui,sans-serif}' +
    'video{width:100%;max-width:1200px;background:#000}' +
    '.c{color:#bbb;font-family:monospace;font-size:12px;padding:8px}</style></head><body>' +
    '<video id="v" controls autoplay muted playsinline></video>' +
    '<div class="c" id="s">' + name + '</div>' +
    '<script>var v=document.getElementById("v"),s=document.getElementById("s");' +
    'var src="' + P + '/s4u?ch=' + encodeURIComponent(slug) + '";' +
    'function run(){if(Hls.isSupported()){var h=new Hls({lowLatencyMode:false,liveSyncDuration:12,' +
    'liveMaxLatencyDuration:40,maxBufferLength:30});h.loadSource(src);h.attachMedia(v);' +
    'h.on(Hls.Events.MANIFEST_PARSED,function(){s.textContent="' + name + ' - ok";v.play().catch(function(){});});' +
    'h.on(Hls.Events.ERROR,function(e,d){if(d.fatal){s.textContent="errore "+d.details;' +
    'setTimeout(function(){h.destroy();run();},2000);}});}' +
    'else if(v.canPlayType("application/vnd.apple.mpegurl")){v.src=src;v.play().catch(function(){});}' +
    'else s.textContent="hls non supportato";}run();<\/script></body></html>';
  return R(html, 200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...CORS() });
}
