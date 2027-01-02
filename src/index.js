// ============================================================================
// TVNOW-CF v2.33 - NIENTE RITORNI INDIETRO TRA ISOLATE, MENO ATTESE, MENO BUCHI (02/01/2027)
//   MISURE in produzione sulla v2.32 (sonda 120 s, 8 canali, playlist ogni
//   0,6 s + download e analisi di ogni segmento):
//   - Il ritorno indietro c'era ANCORA: vavoo arena 9 volte (5 pezzi = ~10 s),
//     daddy 870 4 volte (2 pezzi), vavoo calcio 2, vavoo 24 1. Causa: la
//     chiave del flusso nella guardia condivisa conteneva l'HOST del CDN.
//     Misurato: due isolate risolvono lo stesso canale da due sottodomini
//     CDN diversi (stesso percorso) -> la finestra vecchia sembrava "fonte
//     nuova" e veniva accettata; le due finestre si sovrascrivevano.
//   - Blocchi: vavoo sky-sport-24 ha risposto 503 per ~8 s (poi playlist,
//     poi 503): quando il provider e' KO si buttava via l'ultima finestra
//     buona e usciva la schermata di errore; il fail-fast vavoo durava 20 s
//     (nessun nuovo tentativo per 20 s).
//   - Playlist aggiornata a strappi: il pump fa 8 tick e poi si ferma; al
//     riarmo dormiva una cadence PRIMA e una DOPO il giro = ~5 s senza
//     aggiornamenti ogni ~20 s (il player rivede la stessa playlist, il bordo
//     resta fermo). Inoltre daddy/vavoo venivano ripresi ogni 2,5 s.
//   - Segmenti: il contenuto resta regolare (PTS avanti, nessun ritorno).
//   FIX v2.33:
//   1) monoServe: la decisione non usa piu' l'host (ne' la chiave): stessa
//      fascia di numeri (>=85%) e arretramento <= cap = stessa diretta ->
//      si serve la finestra piu' nuova gia' vista da QUALSIASI isolate.
//      "Stuck": se la finestra piu' nuova non avanza da troppo si accetta la
//      proposta (una fonte nuova non resta bloccata). Chiave del flusso =
//      solo percorso (senza host).
//   2) Prima del 503: si serve l'ultima finestra buona (monoMem/Cache API,
//      <75 s). vavoo fail-fast 20 s -> 6 s. Niente schermata di errore per
//      singhiozzi di pochi secondi.
//   3) Pump continuo: controllo dei tick PRIMA di dormire e riarmo con primo
//      tick immediato dopo un giro completo (niente buchi da ~5 s).
//      Cadenza daddy/vavoo 2500 -> 1800 ms; playlist dal ponte fresco 2,0 s ->
//      1,2 s; cache playlist daddy/vavoo 2,5 s -> 1,6 s: il bordo arriva al
//      player prima (meno ritardo, aggiornamenti piu' regolari).
//   NON toccati: START (cuscino anti-blocco: vavoo -20 s, daddy ~-8 s),
//   segmenti, formato a pezzi/classico, provider.
// ============================================================================
// TVNOW-CF v2.32 - LA PLAYLIST NON TORNA PIU' INDIETRO (02/01/2027)
//   CAUSA misurata in produzione sulla v2.31 (sonda 120 s, 8 canali, playlist
//   ogni 0,6 s + download e analisi PTS di OGNI segmento nuovo):
//   - Il CONTENUTO dei segmenti e' regolare: PTS sempre avanti (+0,02 s tra un
//     pezzo e il successivo), nessun buco, nessun segmento duplicato, nessun
//     ritorno di PTS. Il difetto NON e' nei segmenti.
//   - Il difetto e' nella PLAYLIST: la stessa URL /live alternava due finestre,
//     una piu' vecchia dell'altra, per decine di secondi:
//       vavoo sky-sport-24: 8791 -> 8786 -> 8791 (5 pezzi = 1 segmento
//         sorgente, ~15-19 s di scene gia' viste) a t=46, 88, 92, 95, 105,
//         108, 110, 113, 116 s;
//       daddy 461: 36956 -> 36954 -> 36956 (1 segmento = ~4 s) a t=8, 45,
//         53, 68, 70, 74, 76, 95, 100, 108 s;
//       daddy 870: 206986 -> 206974 (12 pezzi = ~23 s indietro) a t=90 s;
//       daddy 869 (classico): 1 segmento indietro, 9 volte in 120 s;
//       vavoo uno/calcio/arena: 5-10 pezzi indietro, 2-5 volte in 120 s.
//     Il player riceve il bordo live che torna indietro = si blocca, riparte
//     da scene gia' viste, poi si riallinea (una volta ogni 20-40 s).
//   - Perche': ogni isolate del worker ha la SUA copia della playlist in
//     memoria (plCache) e la serve finche' e' in "grazia" (daddy 20 s) o
//     "emergency" (30 s) senza guardare quella condivisa (la Cache API si
//     leggeva solo se la memoria era vuota). In piu' la guardia anti-rewind
//     (antiRewindServe) era solo nella memoria dell'isolate: /stats mostrava
//     anti-rewind=0 mentre le finestre tornavano indietro. La Cache API
//     condivisa veniva anche SOVRASCRITTA da chi aveva la finestra vecchia.
//   FIX v2.32:
//   1) FINESTRA PIU' NUOVA CONDIVISA (monoServe, Cache API + memoria): per
//      ogni canale si ricorda l'ultima finestra servita (numero di sequenza
//      piu' alto + testo). Se una isolate sta per servire una finestra piu'
//      vecchia dello STESSO flusso (stessi URL di segmento) si serve quella
//      piu' nuova gia' vista. Una fonte nuova (URL diversi) si accetta subito.
//   2) Guardia applicata a TUTTE le uscite della playlist: a pezzi daddy,
//      a pezzi vavoo, classico daddy (ponte, edge alternativo, diretto),
//      bridgeServe (s4u/ntv), emitPlaylist (vavoo/ntv/s4u/pc), grazia,
//      emergency stale e graceful retry di /live.
//   3) plLastSn/plStreamKey: numero di sequenza dall'ultimo segmento della
//      playlist e impronta del flusso dal primo URL (senza numero finale).
//   4) VAVOO: finestra minima 36 -> 48 s. La sorgente pubblica un segmento
//      ogni ~15-19 s e il bordo salta in blocco di 5 pezzi: con START a -20 s
//      il player finiva 2 s PRIMA dell'inizio della finestra nuova a ogni
//      salto (pezzo sparito = scatto/blocco). 48 s = 20 + 19 + margine.
//      Il ritardo di partenza NON cambia (EXT-X-START resta -20 s).
//   NON toccati: formato a pezzi/classico bloccato (v2.31), segmenti, ritardi.
// ----------------------------------------------------------------------------
// ============================================================================
// TVNOW-CF v2.31 - NIENTE CAMBI DI FORMATO A META' FLUSSO (01/01/2027)
//   CAUSA delle schermate di caricamento e del ritardo misurata in produzione
//   con la v2.30 (sonda playlist 35 s, 01/01 ore 22:50):
//   - VAVOO (sky-sport-24): al primo giro dopo l'avvio dell'isolate la
//     playlist a pezzi (numeri consecutivi) non e' pronta entro 7 s -> il
//     worker serviva la playlist CLASSICA (4 segmenti da 13 s, MEDIA-SEQUENCE
//     1798839229); al giro dopo usciva quella a pezzi (MEDIA-SEQUENCE
//     8994196155). Il player vedeva saltare i numeri di 7 miliardi e le
//     durate da 13 s a 3,8 s -> schermata di caricamento e ritardo di 1'+
//     anche se la finestra a pezzi e' di 36 s.
//   - DADDY (461): playlist a pezzi (seq 17870, TD 2) e poi playlist classica
//     (seq 8942, TD 6) nella STESSA sessione: un solo segmento con 1 GOP o
//     un PTS strano faceva cadere TUTTO il canale sul classico.
//   - s4u e pc: formato stabile (misurati, nessun salto).
//   FIX v2.31:
//   1) FORMATO BLOCCATO PER CANALE (allineato o classico) in memoria e in
//      Cache API (condiviso tra isolate, 150 s rinnovati a ogni risposta):
//      la scelta si fa una volta e non cambia piu' a meta' visione.
//   2) Se la ricostruzione a pezzi fallisce NON si passa al classico: si
//      riusa l'ultima playlist a pezzi disponibile (memoria o Cache API).
//   3) DADDY: un segmento strano in testa alla finestra si scarta SOLO lui
//      (minimo 4 segmenti buoni = 8 pezzi), non tutto il canale.
//   4) VAVOO: i segmenti della finestra si dividono in PARALLELO; se uno non
//      si divide si annulla la ricostruzione (niente buchi nei numeri); i
//      tagli ai keyframe sono equidistanti (niente pezzi da 0,1 s); i pezzi
//      non si cancellano piu' appena escono dalla finestra.
//   5) Ritardo: Daddy target >= 8 s torna a 1,5 x target (15 s invece di
//      20 s: -5 s sui canali da 10 s); s4u resta a -8 s.
// ----------------------------------------------------------------------------
// TVNOW-CF v2.30 - TEST UNIVERSALI + FIX PER TUTTI I PROVIDER (01/01/2027)
//   MISURE (test live 01/01 ore 20:00, worker v2.28 in produzione, hls.js 1.5.17
//   impostazioni di default + sonda playlist per 40 s):
//   - VAVOO  (sky-sport-24): segmenti 17-19 s, finestra 71 s, aggiornata solo
//     ogni ~20 s; player 3 segmenti dietro = 52-57 s (+bordo) = 1'10".
//     FIX (gja' in v2.29): pezzi ai keyframe, SEMPRE 5 per segmento,
//     numero di sequenza consecutivo (num_segmento*5+indice), finestra >=36 s,
//     START -20.
//   - VAVOO  (richiesta utente): ordine id FISSO: prima gli id (6), poi gli
//     id (7), poi l'id del catalogo. Niente piu' scelta automatica 7/6.
//   - DADDY  (461): pezzi 3.84 s ma numeri di sequenza A SALTI (+64/+128 a
//     ogni pezzo) -> hls.js sbaglia pezzo (422275 poi 422273...) e si blocca.
//     (865/861/868): segmenti sorgente da 10 s con 1 solo GOP -> il taglio
//     della sorgente e' gia' su keyframe; percorso classico, ritardo ~25-30 s
//     (non si puo' ridurre senza ricodificare).
//     FIX: ogni segmento Daddy viene diviso in ESATTAMENTE 2 pezzi ai keyframe
//     (GOP): SN = num_segmento*2 + indice -> consecutivo e stabile; pezzi da
//     ~1.9-3.8 s, finestra ultimi 5 segmenti, START ~-4 pezzi. Se un segmento
//     ha 1 solo GOP o i PTS non sono regolari -> percorso classico.
//   - S4U    (sky-sport-24): sorgente 12 segmenti da 2 s che avanza a BLOCCHI
//     di 5 segmenti ogni 5-10 s; finestra 12 s, START -4 -> 2 stalli STRETTI
//     (bufferStalledError) in 28 s e pezzi fuori ordine.
//     FIX: finestra 8 segmenti (16 s), START -8 (margine per il blocco).
//   - DADDY (865/861/868, segmenti 10 s, 1 GOP): il bordo puo' restare fermo
//     10-12 s -> START -10 dava 1 stallo in hls.js. FIX: START -2 segmenti
//     (16-20 s) per i target >= 8 s (stessa regola in rewriteMediaPl e
//     bridgeTrimPl).
//   - PC     (sky-sport-uno): gia' pulito (SN consecutivi, 0 errori, 6 s).
//   - NTV: TUTTI KO per gate della fonte (403 challenge required): niente da
//     misurare, non toccato.
//   I byte dei pezzi allineati sono in segMem (/seg?v=): il player li riceve
//   subito. Se la sorgente e' lenta o i dati non sono normali si usa il
//   percorso classico (nessun rischio).
// ============================================================================
// TVNOW-CF v2.28 - AVVIO PIU' LEGGERO PER TUTTI I PROVIDER (31/12/2026)
//   PROBLEMA VISTO (test 31/12 ore 22:30, tutti i provider): all'apertura di
//   un canale il worker faceva partire PIU' CATENE INSIEME. Oltre a quella
//   in linea (quella che serve la playlist) partivano subito: il prewarm in
//   background, il primo tick del pump e altri 3-4 warm di segmenti. Il
//   player aspettava il primo pezzo mentre il worker e la fonte lavoravano
//   su 3 catene uguali: avvio lento e blocchi iniziali su ogni provider.
//   1) PREWARM IN BACKGROUND ALL'APERTURA RIMOSSO da live(): era una seconda
//      catena provider identica a quella in linea, partita nello stesso
//      istante. Resta il prewarm della pagina /player (arriva 0,3-1s prima).
//   2) PUMP: prima di ogni tick aspetta UNA cadence. Il primo tick partiva
//      subito dopo il serve in linea = una terza catena provider in gara.
//   3) WARM A FREDDO: in linea si aspetta solo il pezzo di partenza (tetto
//      2s). In background si scalda SOLO l'ultimo pezzo (niente pezzo
//      previsto, niente secondo warm). Meno richieste all'avvio.
//   Il resto (s4u 6 segmenti e playlist fresca di v2.27, provider, regole)
//   resta com'e'.
// ============================================================================
// TVNOW-CF v2.27 - S4U: PLAYLIST SEMPRE FRESCA (NIENTE BLOCCHI, MENO DELAY) (31/12/2026)
//   PROBLEMA VISTO (test 31/12 ore 22:00, canali s4u via ponte): con segmenti
//   da 2s il worker serviva la STESSA playlist per 10-12s (cache worker 1,5s
//   + cache ponte 3s + pump ogni 5s). Il player finiva i 4 segmenti (8s) e
//   restava fermo finche' non arrivava la playlist nuova: blocco a ~6-8s
//   dall'avvio, e a ogni giro il ritardo aumentava.
//   1) S4U con tempi da segmento da 2s: cache worker 1,5s (era 5s), cache
//      ponte nel worker 1,5s (era 6s), pump ogni 2s (era 5s), grazia 8s (era
//      25s), stale di emergenza 10s (era 30s). La playlist ora avanza ogni
//      ~2s, come la fonte.
//   2) FINESTRA S4U 6 SEGMENTI (era 4): 12s di margine per il player.
//   3) START S4U a -2 SEGMENTI (target*2, max 6s): prima era -6s fissi, il
//      player partiva 3 segmenti dietro il bordo. Ora 4s (2 segmenti).
//   4) PLAYER /player: sync minimo 4s (era 8s = 4 segmenti da 2s). Resta
//      2 segmenti per tutti (8s con segmenti da 4s).
// ============================================================================
// TVNOW-CF v2.26 - MENO CARICO IN BACKGROUND, S4U SOLO VIA PONTE (31/12/2026)
//   Obiettivo: niente blocchi e niente attese lunghe. I provider sono gli
//   stessi (pc, s4u, vavoo, daddy, ntv) e le regole di scelta pure.
//   1) AUTO-KEEPALIVE SUL TRAFFICO SPENTO: non parte piu' in background un
//      giro di keepalive su ALTRI canali a ogni serve da cache. Era carico
//      extra su ponte, provider e CPU mentre il canale guardato e' gia' su.
//      Restano il cron (se configurato) e /cron?run=1 manuale.
//   2) S4U: con il ponte configurato NON si prova piu' la catena diretta dal
//      worker quando il ponte non serve. Il gate di sports4u blocca gli IP
//      datacenter: la catena diretta costava 40-65s di attesa e altre
//      richieste durante il blocco. Ora /live risponde subito (fail-fast).
//      Senza ponte configurato la catena diretta resta come prima.
//   3) PREFETCH SEGMENTI RIDOTTO: il pump scalda solo l'ultimo pezzo (niente
//      pezzo previsto in piu'); il primo serve scalda gli ultimi 2 pezzi +
//      1 previsto. Meno subrequest per richiesta = meno blocchi.
//   4) SONDA ALTERNATI IN BACKGROUND SPENTA: dal v2.18 il verdetto del probe
//      non cambia piu' il provider servito; le catene extra (resolve + 2MB di
//      segmento per ogni provider del canale) erano solo peso.
//   5) S4U: budget 65/70s ridotto a 35/40s (col ponte la playlist arriva in
//      1-15s; senza ponte resta la catena diretta, invano lunga).
// ============================================================================
// TVNOW-CF v2.25 - S4U: PONTE KO IN COOLDOWN QUANDO RISPONDE 'fetch failed' (31/12/2026)
//   Se il ponte risponde 200 + 'ponte s4u ERRORE: fetch failed' (o timeout)
//   non e' la fonte s4u del canale ad essere KO, e' il ponte che non arriva
//   a s4u. Prima il worker lo considerava VIVO e riprovava il ponte a ogni
//   richiesta, perdendo 5-10s prima del diretto. Ora vale come KO del ponte:
//   dopo 3 KO di fila il ponte va in cooldown 90s e /live passa subito al
//   diretto. Gli altri errori (403/404/410/429) restano 'fonte KO' come prima.
// ============================================================================
// TVNOW-CF v2.24 - CANALI NON-PC VIA S4U (PONTE) (30/12/2026)
//   I canali del provider "pc" (partite.cc) restano quelli: nessuna modifica.
//   I canali che NON sono su pc e che sports4u trasmette passano a prov:'s4u'
//   (playlist e segmenti dal ponte): Sky Sport 24, Sky Sport MotoGP, Sky
//   Cinema Uno/Action/Comedy/Romance/Suspense, Sky Atlantic, Sky Uno, Sky
//   Arte, Rai 5, Rai Sport, Rai News 24, Italia 1, Nove.
//   Aggiunti gli ID s4u (prov invariato) per: Sky Sport Football, Sky Cinema
//   Collection/Family/Drama, Rai 4, La7, Canale 5, TV8 (su sports4u esistono
//   ma al test rispondevano "provider ended": si provano con ?p=s4u).
//   Il resto (nessun ID sports4u trovato) resta sul provider di prima.
// ============================================================================
// TVNOW-CF v2.23 - PARTITE.CC (streamhostingcdn.top) (30/12/2026)
//   Nuovo provider "pc": canali Sky Sport (F1, Uno, Calcio, Arena, Basket,
//   Max, MIX), DAZN 1, RSI La 2 via CDN streamhostingcdn.top.
//   Token: parent_proof (pagina embed prohostmedia.top, con Referer partite.cc)
//   -> POST panel.streamhostingcdn.top/api/auth/get-stream-token -> playlist
//   https://p7.streamhostingcdn.top/stream/<id>/index.m3u8?token=&exp=&ark_r=p7.
//   Segmenti proxati dal worker (/seg) col Referer https://prohostmedia.top/
//   (senza quel Referer la CDN risponde 403). Token 15 min, rinnovo auto.
//   Il resto della v2.22 resta invariato.
// ============================================================================
// TVNOW-CF v2.22 - DADDY: SEGMENTI RICOSTRUITI A KEYFRAME (H264/TS) (29/12/2026)
//   PROBLEMA VISTO (screenshot ExoPlayer, Sky Sport 24 Daddy): 'no frame'
//   dopo 6s in buffer, a rotazione su alcuni canali. Test di TUTTI i canali
//   Daddy (112 segmenti): il player 2 taglia i segmenti a orologio (es. 3.84s)
//   e NON sui keyframe -> ~20% dei pezzi comincia a meta' GOP (senza
//   SPS/PPS/IDR): il decoder hardware non produce il primo frame.
//   FIX (nel worker, senza ricodifica): i segmenti veri del player 2 vengono
//   rimontati in pezzi allineati agli IDR. Ogni pezzo comincia con PAT/PMT +
//   SPS/PPS + IDR (decodificabile da solo, H264), EXT-X-START cade su un
//   confine di segmento (keyframe) e la finestra resta ~4 pezzi da ~3.84s.
//   Se i dati non sono normali si torna al percorso classico (nessun rischio).
//   NTV: l'API ora rimanda a se stessa (2 passaggi) e in questo momento
//   restituisce un segnaposto GIF (fonte NTV KO): il worker segue i rimandi
//   e scarta i playlist non video con errore chiaro.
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
      if (path === '/live' || path === '/ntv' || path === '/vavoo' || path === '/daddy' || path === '/s4u' || path === '/pc')
        return new Response(null, { status: 200, headers: { 'content-type': 'application/vnd.apple.mpegurl', 'cache-control': 'no-cache', ...CORS() }});
      return new Response(null, { status: 200, headers: CORS() });
    }
    try { switch (path) {
        case '/live':  return await live(u, P, env, null);
        case '/ntv':   return await live(u, P, env, 'ntv');
        case '/vavoo': return await live(u, P, env, 'vavoo');
        case '/daddy': return await live(u, P, env, 'daddy');
        case '/pc':    return await live(u, P, env, 'pc');
        case '/s4u':   return await live(u, P, env, 's4u');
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
const PROV_TIMEOUT_S4U = 35000;    // v2.26: era 65000. Col ponte la playlist arriva in 1-15s
const LIVE_DEADLINE_MS = 30000;   // v10.46: era 30s. v13.1: 30s per tutti
const LIVE_DEADLINE_S4U = 40000;   // v2.26: era 70000 (stessa ragione)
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
const PL_CADENCE = { vavoo:1800, daddy:1800, ntv:2500, s4u:2000, pc:2500 };   // v2.27: s4u 2000 (segmenti da 2s; era 5000)  // v2.33: vavoo/daddy 1800 (pezzi da 2-4s: il bordo arriva prima)
const PL_FRESH   = { vavoo:2500, daddy:2500, ntv:2500, s4u:1500, pc:2500 };   // v2.27: s4u 1500 (era 5000)
// v1.1: grace per provider quando l'upstream e' lento. Il WARM-KEEP estende
// tutto a 45s: finche' esiste una playlist buona <=45s il poll NON va in
// linea, NON cambia provider e NON risponde 503 (il muro dei 30s era anche
// questo: la grazia scadeva prima che il nuovo pump rinfrescasse).
const PL_GRACE   = { vavoo:12000, daddy:20000, ntv:20000, s4u:8000, pc:20000 };   // v2.27: s4u 8s (era 25s: playlist da 8s vecchia = player fermo)  // v1.4: eta' VERA servibile (vavoo 12s: vita del token)
// v1.1: eta' massima per servire comunque una playlist buona mentre il
// mini-pump rinfresca in background (era = PL_GRACE: troppo corto).
const WARM_KEEP_MS = 20000;   // v1.4: era 45s. Oltre, i segmenti della finestra sono morti (404 = freeze)
// v1.2: EMERGENCY STALE SERVE. Oltre la grazia (45s) ma entro 75s il poll
// NON va in linea (28s di schermo di caricamento = il blocco percepito):
// prova un quick refresh da 2.5s e se non torna serve comunque l'ultima
// finestra buona (i segmenti restano validi: /seg rinnova i token).
const EMERGENCY_STALE_MS = 30000;   // v1.4: era 75s. Oltre, si serve in linea o 503 pulito
const S4U_STALE_MAX_MS = 10000;     // v2.27: s4u (segmenti da 2s) non si serve mai una playlist di oltre 10s
const QUICK_REFRESH_MS = 2500;
// v1.2: auto-keepalive sul traffico PIU' PRUDENTE (consiglio consulente):
// durante la visione NON deve rubare budget/CPU al pump del canale guardato.
// false = OFF del tutto; true = fetta leggera (budget 6, 15s, 2 coppie).
const AUTO_KA_ON_TRAFFIC = false;   // v2.26: spento (era true): niente keepalive in background durante la visione = meno carico e meno blocchi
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
const DADDY_PL_FRESH_MS = 1600;  // v2.33: pump daddy a 1800 ms -> cache fetch 1600 (era 2500)
// v1.0: vavoo = cadence del pump (2.5s, era 4.5s con refresh 3.5s): il CDN
// sunshine e' lento (2-6s, picchi 21s) ma il poll del player non se ne accorge
// perche' e' sempre un hit di cache.
const VAVOO_PL_FRESH_MS = 1600;   // v2.33: era 2500 (pump vavoo a 1800 ms)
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
const VER = 'TVNOW-CF v2.33';
// DADDY = SOLO PLAYER 2: watch.php -> /cast/stream-<id>.php -> iframe embed
//   (chaosdie.net) -> window._econfig -> m3u8 su CDN *:8443 (token ?s= legato
//   all'IP: il ponte a IP fisso e' la via stabile).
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
// v2.21: FINESTRA DEL PONTE FERMA (edge CDN che smette di avanzare). Se il
// ponte restituisce la STESSA finestra per ~10s il player finisce i segmenti e
// si blocca: si prende la stessa playlist dallo STESSO player 2 su un altro
// edge (_econfig nuovo) e si tiene quell'edge per 25s.
const daddyAltHold = new Map();     // id -> until (usare la catena diretta = altro edge)
const daddyAltTryAt = new Map();    // id -> ultimo tentativo di edge alternativo
const daddyBrWin = new Map();       // id -> {fp, since} finestra del ponte
function daddyPlFp(txt) {
  const segs = String(txt||'').split(/\r?\n/).filter(l=>l && l.charAt(0)!=='#');
  const seq = (String(txt||'').match(/#EXT-X-MEDIA-SEQUENCE:(\d+)/i)||[])[1]||'';
  return seq+'|'+(segs.length?segs[segs.length-1]:'');
}
function daddyBridgeWindowFrozen(id, txt) {
  try {
    const fp = daddyPlFp(txt);
    const tm = (String(txt).match(/#EXT-X-TARGETDURATION:\s*(\d+)/i)||[])[1];
    const target = tm ? Math.max(1, parseInt(tm,10)||4) : 4;
    const lim = Math.max(10, target*2) * 1000;
    const now = Date.now();
    const p = daddyBrWin.get(id);
    if (!p || p.fp !== fp) { daddyBrWin.set(id, {fp, since: now}); return false; }
    return (now - p.since) >= lim;
  } catch (e) { return false; }
}
// Altro edge dello stesso flusso player 2: catena diretta daddy (nuovo
// _econfig = edge diverso) + playlist; vale solo se la finestra e' DIVERSA
// (piu' fresca) di quella ferma del ponte.
async function daddyAltEdgePlaylist(id, slug, brTxt) {
  try {
    const cand = await withTimeout(Promise.resolve(daddyCastResolve(id, slug, {n:0})), 5500, 'daddy alt edge');
    if (!cand || !cand.url) return null;
    const txt = await withTimeout(fetchUpstreamPl('daddy|'+id+'|alt', cand.url, getBrowserHeaders(cand.ref, slug+'|daddy'), 6000), 6500, 'daddy alt pl');
    if (!txt || txt.indexOf('#EXTM3U') < 0) return null;
    if (daddyPlFp(txt) === daddyPlFp(brTxt)) return null;   // stessa finestra: non serve
    return { url: cand.url, ref: cand.ref, origin: cand.origin, txt };
  } catch (e) { return null; }
}
// --- v2.22: DADDY, SEGMENTI RIMONTATI A KEYFRAME (H264/TS) ------------------
// I pezzi del player 2 sono tagliati a orologio e non sugli IDR: ~1 pezzo su
// 5 comincia a meta' GOP (senza SPS/PPS/IDR) e il decoder hardware del player
// resta senza primo frame ('no frame'). Qui gli STESSI byte del player 2
// vengono rimontati (nessuna ricodifica) in segmenti che cominciano sempre su
// un IDR (PAT/PMT + SPS/PPS + IDR): il player riceve H264 valido da subito.
const daddyWarm = new Map();         // v2.30: pezzi Daddy gia' in scaldata (desc -> t)
const DADDY_SEG_KEEP = 4;            // ultimi N segmenti upstream analizzati
const DADDY_RAW_TTL = 6 * 60 * 1000; // i pezzi CDN non cambiano: 6 minuti
const DADDY_IDX_TTL = 6 * 60 * 1000;
const DADDY_RAW_MAX_BYTES = 30 * 1024 * 1024;
const daddyRawMem = new Map();       // url -> {buf,t}
let daddyRawBytes = 0;
const daddyIdxMem = new Map();       // url -> {gops,firstPts,pkts,len,t}
const daddyRawFlight = new Map();
const daddyIdxFlight = new Map();
function b64uEnc(str) {
  try {
    const bytes = new TextEncoder().encode(String(str));
    let bin = ''; for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  } catch (e) { return ''; }
}
function b64uDec(str) {
  try {
    let s = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    const bin = atob(s); const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  } catch (e) { return ''; }
}
function daddyRawMemGet(url) {
  const e = daddyRawMem.get(url);
  if (!e) return null;
  if (Date.now() - e.t > DADDY_RAW_TTL) { daddyRawMem.delete(url); daddyRawBytes -= e.buf.byteLength; return null; }
  daddyRawMem.delete(url); daddyRawMem.set(url, e);
  return e.buf;
}
function daddyRawMemSet(url, buf) {
  try {
    if (!buf || buf.byteLength < 188 * 4 || buf.byteLength > DADDY_RAW_MAX_BYTES) return;
    const old = daddyRawMem.get(url);
    if (old) { daddyRawBytes -= old.buf.byteLength; daddyRawMem.delete(url); }
    daddyRawMem.set(url, { buf, t: Date.now() });
    daddyRawBytes += buf.byteLength;
    while (daddyRawBytes > DADDY_RAW_MAX_BYTES && daddyRawMem.size > 1) {
      const k = daddyRawMem.keys().next().value, e = daddyRawMem.get(k);
      daddyRawMem.delete(k); daddyRawBytes -= e.buf.byteLength;
    }
  } catch (e) {}
}
async function daddyRawGet(url, ref, ch) {
  const m = daddyRawMemGet(url); if (m) return m;
  if (daddyRawFlight.has(url)) return daddyRawFlight.get(url);
  const p = (async () => {
    let last = null;
    for (let a = 0; a < 2; a++) {
      if (a) await new Promise(r => setTimeout(r, 300));
      try {
        const uaKey = (ch ? ch + '|daddy' : 'daddy-x|daddy');
        const r = await fetchT(url, { headers: getBrowserHeaders(ref || 'https://chaosdie.net/', uaKey), cf: { cacheTtl: 0, cacheEverything: false } }, 9000);
        if (!r.ok) { last = new Error('HTTP ' + r.status); try { await r.arrayBuffer(); } catch (e) {} continue; }
        const ab = await withTimeout(r.arrayBuffer(), 12000, 'daddy raw body');
        if (!ab || ab.byteLength < 188 * 4 || new Uint8Array(ab)[0] !== 0x47) { last = new Error('non TS'); continue; }
        daddyRawMemSet(url, ab);
        return ab;
      } catch (e) { last = e; }
    }
    throw last || new Error('raw fetch fail');
  })().finally(() => daddyRawFlight.delete(url));
  daddyRawFlight.set(url, p);
  return p;
}
// Cerca SPS(7)+PPS(8)+IDR(5) nei NAL del PES video che comincia al pacchetto
// k0. I NAL possono estendersi su piu' pacchetti TS (es. DAZN: AUD + 3 SEI +
// SPS + PPS + IDR): si scandiscono fino a 12 pacchetti finche' non si trova
// il primo slice VCL (IDR o non-IDR).
function daddyPesNalFlags(buf, k0, pid) {
  const n = Math.floor(buf.length / 188);
  let hasSps = false, hasPps = false, hasIdr = false;
  let z = 0, awaitNal = false;
  for (let j = k0; j < n && j <= k0 + 12; j++) {
    const o = j * 188; if (buf[o] !== 0x47) break;
    const b1 = buf[o + 1], b3 = buf[o + 3];
    if ((((b1 & 0x1f) << 8) | buf[o + 2]) !== pid) break;
    if (j > k0 && (b1 & 0x40)) break;          // nuovo PES
    const afc = (b3 >> 4) & 3; if (afc === 0 || afc === 2) continue;
    let off = o + 4; if (afc === 3) off += 1 + buf[o + 4];
    const end = o + 188;
    for (let i = off; i < end; i++) {
      const c = buf[i];
      if (awaitNal) {
        const t = c & 0x1f; awaitNal = false; z = 0;
        if (t === 7) hasSps = true;
        else if (t === 8) hasPps = true;
        else if (t === 5) { hasIdr = true; if (hasSps && hasPps) return { sps: 1, pps: 1, idr: 1 }; }
        else if (t === 1) return { sps: hasSps ? 1 : 0, pps: hasPps ? 1 : 0, idr: 0 };
        continue;
      }
      if (z >= 2 && c === 1) { awaitNal = true; z = 0; continue; }
      if (c === 0) { if (z < 2) z++; } else z = 0;
    }
  }
  return { sps: hasSps ? 1 : 0, pps: hasPps ? 1 : 0, idr: hasIdr ? 1 : 0 };
}
// Scansiona il TS: registra ogni PES video (pacchetto, PTS, se porta
// AUD/SEI/SPS/PPS/IDR). I PTS servono a misurare la durata VERA dei pezzi e a
// trovare eventuali buchi/riavvii di timestamp (discontinuita').
function daddyScanTs(buf) {
  const n = Math.floor(buf.length / 188);
  if (n < 20 || buf[0] !== 0x47) return null;
  let vpid = 0, firstPts = null, maxPts = -1, minPts = 1e9, gopCount = 0;
  const vpos = [], vpts = [], vflag = [];
  for (let k = 0; k < n; k++) {
    const o = k * 188;
    if (buf[o] !== 0x47) return null;
    const b1 = buf[o + 1], b3 = buf[o + 3];
    if (!(b1 & 0x40)) continue;                     // solo inizio PES
    const afc = (b3 >> 4) & 3; if (afc === 0 || afc === 2) continue;
    let off = o + 4; if (afc === 3) off += 1 + buf[o + 4];
    if (off + 18 >= o + 188) continue;
    if (buf[off] === 0 && buf[off + 1] === 0 && buf[off + 2] === 1 && buf[off + 3] >= 0xe0 && buf[off + 3] <= 0xef) {
      const pid = ((b1 & 0x1f) << 8) | buf[o + 2];
      if (!vpid) vpid = pid; if (pid !== vpid) continue;
      const p9 = buf[off + 9] || 0, p10 = buf[off + 10] || 0, p11 = buf[off + 11] || 0, p12 = buf[off + 12] || 0, p13 = buf[off + 13] || 0;
      const sec = (((p9 & 0x0e) * 536870912) + (p10 * 4194304) + ((p11 & 0xfe) * 16384) + (p12 * 128) + ((p13 & 0xfe) >> 1)) / 90000;
      if (firstPts === null) firstPts = sec;
      if (sec > maxPts) maxPts = sec;
      if (sec < minPts) minPts = sec;
      const fl = daddyPesNalFlags(buf, k, vpid);
      const isGop = (fl.idr && fl.sps && fl.pps) ? 1 : 0;
      if (isGop) gopCount++;
      vpos.push(k); vpts.push(sec); vflag.push(isGop);
    }
  }
  if (!gopCount || !vpts.length) return null;
  const span = (vpts.length > 1) ? (maxPts - minPts) : 0;
  const step = (span > 0) ? Math.max(0.005, Math.min(0.2, span / (vpts.length - 1))) : 0.04;
  return { vpos, vpts, vflag, firstPts, maxPts, minPts, step, gops: gopCount, pkts: n, len: buf.length };
}
// PAT+PMT (i primi due pacchetti TS del pezzo): servono in testa a un pezzo
// che comincia a meta' segmento upstream (altrimenti il player non sa i PID).
function daddyPsiPackets(buf) {
  const n = Math.min(Math.floor(buf.length / 188), 60);
  let pat = null, pmt = null, pmtPid = 0;
  for (let k = 0; k < n; k++) {
    const o = k * 188; if (buf[o] !== 0x47) continue;
    const pid = ((buf[o + 1] & 0x1f) << 8) | buf[o + 2];
    const afc = (buf[o + 3] >> 4) & 3; if (afc === 0 || afc === 2) continue;
    let off = o + 4; if (afc === 3) off += 1 + buf[o + 4];
    if (pid === 0 && !pat) {
      pat = buf.slice(o, o + 188);
      try {
        const ptr = buf[off]; const s = off + 1 + ptr;
        const slen = ((buf[s + 1] & 0x0f) << 8) | buf[s + 2]; const end = s + 3 + slen - 4;
        for (let i = s + 8; i + 4 <= end; i += 4) {
          const prog = (buf[i] << 8) | buf[i + 1];
          if (prog !== 0) { pmtPid = ((buf[i + 2] & 0x1f) << 8) | buf[i + 3]; break; }
        }
      } catch (e) {}
    } else if (pmtPid && pid === pmtPid && !pmt) { pmt = buf.slice(o, o + 188); }
    if (pat && pmt) break;
  }
  return (pat && pmt) ? [pat, pmt] : [];
}
async function daddySegInfo(url, ref, ch) {
  const m = daddyIdxMem.get(url);
  if (m && Date.now() - m.t < DADDY_IDX_TTL) return m;
  if (daddyIdxFlight.has(url)) return daddyIdxFlight.get(url);
  const p = (async () => {
    try {
      const ab = await daddyRawGet(url, ref, ch);
      const sc = daddyScanTs(new Uint8Array(ab));
      if (!sc) return null;
      const info = Object.assign({}, sc, { t: Date.now() });
      daddyIdxMem.set(url, info);
      if (daddyIdxMem.size > 80) daddyIdxMem.delete(daddyIdxMem.keys().next().value);
      return info;
    } catch (e) { return null; }
  })().finally(() => daddyIdxFlight.delete(url));
  daddyIdxFlight.set(url, p);
  return p;
}
// Dalla riga della playlist (URL ponte ?p=daddy&seg=<url> oppure URL CDN
// diretto .ts) ricava il VERO URL del segmento sul player 2 e il referer.
function daddyUpstreamSegOf(line, baseUrl, defRef) {
  try {
    const abs = absSegUrl(line, baseUrl);
    const U = new URL(abs);
    let out = null;
    if (U.searchParams.get('p') === 'daddy' && U.searchParams.get('seg')) {
      const su = U.searchParams.get('seg');
      if (/^https?:\/\//i.test(su)) out = { url: su, ref: U.searchParams.get('r') || defRef || 'https://chaosdie.net/' };
    } else if (/\.ts(\?|$)/i.test(abs)) {
      out = { url: abs, ref: defRef || 'https://chaosdie.net/' };
    }
    if (out) daddyNoteCastHost(out.url);
    return out;
  } catch (e) { return null; }
}
function segTsHeaders(len) {
  return { 'content-type': 'video/mp2t', 'content-length': String(len),
    'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, HEAD, OPTIONS',
    'access-control-allow-headers': 'Range, User-Agent, Referer, Origin, Accept',
    'access-control-expose-headers': 'Content-Length, Content-Range, Accept-Ranges',
    'accept-ranges': 'bytes', 'cache-control': 'no-cache, no-store, must-revalidate', 'pragma': 'no-cache', 'expires': '0' };
}
// v2.30: playlist Daddy allineata ai keyframe con NUMERI DI SEQUENZA
// CONSECUTIVI. Ogni segmento della sorgente (che avanza di 1 per volta) viene
// diviso in ESATTAMENTE 2 pezzi ai keyframe (GOP): SN = seq_segmento*2 + gi.
// v2.31: se in testa alla finestra c'e' un segmento non divisibile in 2 pezzi
// puliti si scarta SOLO quello (la coda buona resta, minimo 4 segmenti);
// ritorna null solo se non ci sono almeno 4 segmenti buoni di fila.
async function daddyAlignedPlaylist(txt, baseUrl, ctx, defRef) {
  try {
    const p = parseMediaPl(txt);
    if (p.isMaster || !p.segs.length) return null;
    if (!(p.upSeq > 0)) return null;               // senza numero di sequenza sorgente niente SN consecutivi
    const ups = p.segs.map(s => {
      const x = daddyUpstreamSegOf(s.url, baseUrl, defRef);
      return x ? { url: x.url, ref: x.ref, dur: s.dur || p.upTarget || 4 } : null;
    });
    const K = Math.min(5, ups.length);
    const tail = ups.slice(-K);
    if (tail.length < 4 || tail.some(x => !x)) return null;
    const infos = await Promise.all(tail.map(x => withTimeout(daddySegInfo(x.url, x.ref, ctx && ctx.ch), 6500, 'daddy idx').catch(() => null)));
    if (infos.some(x => !x)) return null;
    // v2.31: parti di ogni segmento (null se non divisibile in 2 pezzi puliti)
    const partsOf = (si) => {
      const inf = infos[si], step = inf.step || 0.04;
      const gops = [];
      for (let pi = 0; pi < inf.vflag.length; pi++) if (inf.vflag[pi]) gops.push({ pi, pkt: inf.vpos[pi], pts: inf.vpts[pi] });
      if (gops.length < 2) return null;            // 1 solo GOP: non si divide
      for (let j = 1; j < gops.length; j++) if (!(gops[j].pts > gops[j - 1].pts)) return null;   // PTS non regolari
      const suf = new Float64Array(inf.vpts.length + 1); suf[inf.vpts.length] = -Infinity;
      for (let j = inf.vpts.length - 1; j >= 0; j--) suf[j] = Math.max(suf[j + 1], inf.vpts[j]);
      const G = gops.length, cut = Math.ceil(G / 2);
      const gB0 = gops[cut], gLast = gops[G - 1];
      const endPts = suf[gLast.pi] + step;
      const durA = gB0.pts - gops[0].pts, durB = endPts - gB0.pts;
      if (!(durA > 0.2 && durA < 6 && durB > 0.2 && durB < 6)) return null;
      let nextPts = null;
      if (si + 1 < tail.length) {
        const nx = infos[si + 1];
        for (let pi = 0; pi < nx.vflag.length; pi++) if (nx.vflag[pi]) { nextPts = nx.vpts[pi]; break; }
      }
      return { inf, gB0, endPts, durA, durB, nextPts };
    };
    let s0 = 0, parts = null;
    for (; s0 <= tail.length - 4; s0++) {
      const arr = []; let ok = true;
      for (let si = s0; si < tail.length; si++) {
        const pt = partsOf(si);
        if (!pt) { ok = false; break; }
        arr.push(pt);
      }
      if (ok) { parts = arr; break; }
    }
    if (!parts) return null;
    const baseSeq = p.upSeq + (p.segs.length - tail.length) + s0;
    const vs = [];
    for (let si = s0; si < tail.length; si++) {
      const pt = parts[si - s0], inf = pt.inf, gB0 = pt.gB0;
      // v2.31: buco/riavvio di PTS tra due segmenti = DISCONTINUITA' dichiarata
      // (come faceva la v2.28): il player azzera il tempo e continua, invece
      // di far cadere tutto il canale sul formato classico.
      // 461 misurato: 24956.876 -> 24958.516 (buco di 1,64 s).
      const disc = si > s0 && (parts[si - s0 - 1].nextPts === null || Math.abs(parts[si - s0 - 1].nextPts - parts[si - s0 - 1].endPts) > 0.75);
      const segUrl = tail[si].url, ref = tail[si].ref || defRef || 'https://chaosdie.net/';
      const pk = inf.pkts;
      const partsA = [[segUrl, 0, Math.min(pk, gB0.pkt) * 188]];
      const partsB = [[segUrl, gB0.pkt * 188, pk * 188]];
      const gi = [0, 1], durs = [pt.durA, pt.durB], partsL = [partsA, partsB];
      for (let t = 0; t < 2; t++) {
        if (!(partsL[t][0][2] > partsL[t][0][1])) return null;
        const desc = b64uEnc(JSON.stringify({ p: partsL[t] }));
        if (!desc) return null;
        let url = ctx.P + '/seg?v=' + desc + '&p=daddy&ch=' + encodeURIComponent(ctx.ch || '');
        url += '&ref=' + encodeURIComponent(ref);
        if (ctx.sess) url += '&s=' + encodeURIComponent(ctx.sess);
        url += '&x=.ts';
        vs.push({ id: (baseSeq + (si - s0)) * 2 + gi[t], dur: durs[t], url, desc, a: partsL[t][0][1], b: partsL[t][0][2], src: segUrl, ref, disc: t === 0 && disc });
      }
    }
    if (vs.length < 4) return null;
    // v2.30: scalda i pezzi in segMem (stessa chiave del /seg?v=): il player li
    // riceve subito; il download del segmento sorgente si fa UNA volta, qui in
    // background (i byte sono gia' in daddyRawMem dopo la scansione).
    try {
      for (const v of vs) {
        const mk = 'vseg:' + strHash(v.desc) + ':' + v.desc.length;
        if (segMemGet(mk) || daddyWarm.has(v.desc)) continue;
        daddyWarm.set(v.desc, Date.now());
        bg(async () => {
          try {
            const ab = await daddyRawGet(v.src, v.ref, ctx && ctx.ch);
            const buf = new Uint8Array(ab);
            if (!(v.b > v.a && v.b <= buf.length)) return;
            let out;
            if (v.a > 0) {
              const psi = daddyPsiPackets(buf);
              let tot = 0; for (const pk of psi) tot += pk.length;
              if (tot + (v.b - v.a) > 4 * 1024 * 1024) return;
              out = new Uint8Array(tot + (v.b - v.a)); let wp = 0;
              for (const pk of psi) { out.set(pk, wp); wp += pk.length; }
              out.set(buf.subarray(v.a, v.b), wp);
            } else out = buf.slice(v.a, v.b);
            if (out.byteLength >= 188 * 10 && out.byteLength % 188 === 0) segMemSet(mk, out.buffer, 'video/mp2t');
          } catch (e) {} finally { daddyWarm.delete(v.desc); }
        });
      }
    } catch (e) {}
    let maxDur = 0; for (const v of vs) if (v.dur > maxDur) maxDur = v.dur;
    const out = ['#EXTM3U', '#TVNOW-FMT:A', '#EXT-X-VERSION:3', '#EXT-X-TARGETDURATION:' + Math.max(2, Math.ceil(maxDur)), '#EXT-X-MEDIA-SEQUENCE:' + vs[0].id];
    let off = 0; for (let i = Math.max(0, vs.length - 4); i < vs.length; i++) off += vs[i].dur;
    out.push('#EXT-X-START:TIME-OFFSET=-' + off.toFixed(3) + ',PRECISE=YES');
    for (let i = 0; i < vs.length; i++) {
      if (i > 0 && vs[i].disc) out.push('#EXT-X-DISCONTINUITY');
      out.push('#EXTINF:' + vs[i].dur.toFixed(3) + ',');
      out.push(vs[i].url);
    }
    try { noteSegDur(ctx && ctx.ch, 'daddy', vs.map(v => v.dur)); noteServedSeq(ctx && ctx.ch, 'daddy', vs[0].id); } catch (e) {}
    return out.join('\n');
  } catch (e) { log('daddy aligned err ' + ((ctx && ctx.ch) || '?') + ': ' + ((e && e.message) || e)); return null; }
}
async function daddyAlignedOut(txt, baseUrl, ctx, defRef) {
  const raw = await daddyAlignedPlaylist(txt, baseUrl, ctx, defRef);
  if (!raw) return null;
  const lines = raw.split('\n');
  const rr = (ctx && ctx.ref) || defRef || 'https://chaosdie.net/';
  if (lines[0] === '#EXTM3U') lines.splice(1, 0, '#EXTVLCOPT:http-referrer=' + rr, '#EXTVLCOPT:http-user-agent=' + uaFor(((ctx && ctx.ch) || '') + '|daddy'));
  return lines.join('\n');
}
// v2.31: serve Daddy con formato BLOCCATO per canale. Ritorna la Response se
// il canale e' (o diventa ora) in formato a pezzi; null se si deve servire il
// classico (formato classico bloccato, o primo giro senza dati a pezzi: il
// chiamante allora blocca 'C'). Se il formato a pezzi e' gia' stato scelto
// NON si torna mai al classico: al massimo si riusa l'ultima playlist a pezzi
// (memoria/Cache API) o si chiede al player di riprovare (503).
async function daddyAlignedLocked(ck, txt, base, cc, defRef, c, winKey) {
  const slug = (c && c.slug) || '?';
  const fmt = await fmtLockGet(ck);
  if (fmt === 'C') return null;
  let out = null;
  try { out = await daddyAlignedOut(txt, base, cc, defRef); } catch (e) { out = null; }
  if (!out) {
    const h = await alignedHold(ck);
    if (h) { out = h; log('daddy ' + slug + ' uso l\'ultima playlist a pezzi (ricostruzione non riuscita)'); }
  }
  if (out) {
    // v2.32: mai una finestra piu' vecchia di quella gia' servita (condivisa)
    try { out = await monoServe(ck, out, 'daddy'); } catch (e) {}
    await fmtLockSet(ck, 'A');
    provNote('daddy', true);
    plCacheSet(ck, out);
    if (winKey) lastWin.set(winKey, { prov: 'daddy', t: Date.now() });
    cbClear(slug, 'daddy');
    try { await plApiPut(ck, out); } catch (e) {}
    return R(out, 200, HLS_NO_CACHE());
  }
  if (fmt === 'A') {
    log('daddy ' + slug + ' a pezzi non pronta e nessuna copia: riprovo al prossimo poll');
    try { cbRecordFail(slug, 'daddy'); } catch (e) {}
    return R('playlist in preparazione', 503, TXT());
  }
  return null;
}
// Serve un segmento virtuale /seg?v=...: prende i byte veri del player 2
// (cache in memoria) e li rimonta: PSI in testa se il taglio e' a meta'
// segmento, poi le fette esatte [a,b) dei segmenti upstream. Zero ricodifica.
async function segAligned(u, env) {
  const vp = u.searchParams.get('v') || '';
  const sess = u.searchParams.get('s') || '';
  if (sess) try { sessTouchSeg(sess); } catch (e) {}
  let desc = null; try { desc = JSON.parse(b64uDec(vp)); } catch (e) {}
  const parts = Array.isArray(desc && desc.p) ? desc.p : [];
  if (!parts.length) return R('v non valido', 400, TXT());
  const ch = u.searchParams.get('ch') || '';
  const ref = u.searchParams.get('ref') || 'https://chaosdie.net/';
  const memKey = 'vseg:' + strHash(vp) + ':' + vp.length;
  try {
    const m = segMemGet(memKey);
    if (m && m.buf) return new Response(m.buf, { status: 200, headers: segTsHeaders(m.buf.byteLength) });
  } catch (e) {}
  try {
    const chunks = []; let total = 0;
    for (let i = 0; i < parts.length; i++) {
      const pt = parts[i];
      if (!Array.isArray(pt) || pt.length < 3) return R('parte non valida', 400, TXT());
      const purl = String(pt[0]), a = Math.max(0, pt[1] | 0), b = Math.max(0, pt[2] | 0);
      if (!/^https?:\/\//i.test(purl) || !hostAllowed(purl)) return R('host non consentito', 403, TXT());
      const ab = await daddyRawGet(purl, ref, ch);
      const buf = new Uint8Array(ab);
      if (a >= b || b > buf.length) return R('range non valido', 502, TXT());
      if (i === 0 && a > 0) {
        const psi = daddyPsiPackets(buf);
        for (const pk of psi) { chunks.push(pk); total += pk.length; }
      }
      const slice = buf.subarray(a, b); chunks.push(slice); total += slice.length;
    }
    if (total < 188 * 10 || total % 188 !== 0) return R('segmento non valido', 502, TXT());
    const out = new Uint8Array(total); let wp = 0;
    for (const c of chunks) { out.set(c, wp); wp += c.length; }
    try { segMemSet(memKey, out.buffer, 'video/mp2t'); } catch (e) {}
    return new Response(out, { status: 200, headers: segTsHeaders(total) });
  } catch (e) {
    log('vseg err ' + (ch || '?') + ': ' + ((e && e.message) || e));
    return R('upstream non raggiungibile', 502, TXT());
  }
}
// --- v2.29: VAVOO A PEZZI CORTI ALLINEATI AI KEYFRAME -----------------------
// I segmenti lunghi di vavoo vengono tagliati ai keyframe in pezzi da ~3.84 s
// (2 GOP). La playlist mostra solo gli ultimi pezzi (>= 12 s): ritardo basso
// per tutti i player (anche quelli che partono 3 segmenti dietro il bordo).
const VAVOO_PIECES_PER_SEG = 5;    // SEMPRE 5 pezzi per segmento: il numero di sequenza
                                   // (SN = num_segmento*5 + indice) resta CONSECUTIVO
                                   // tra un pezzo e il successivo (niente buchi SN:
                                   // hls.js/ExoPlayer si fermano sui buchi di sequenza)
const VAVOO_WIN_MIN = 48;          // v2.32: era 36. La sorgente vavoo pubblica un
                                   // segmento nuovo ogni ~15-19 s e il bordo live SALTA
                                   // in blocco di 5 pezzi: con EXT-X-START a -20 s il
                                   // player si trovava 2 s PRIMA dell'inizio della
                                   // finestra nuova (esce dalla playlist = scatto/blocco
                                   // a ogni salto). 48 s = 20 s di partenza + salto di
                                   // 19 s + 9 s di margine. Misurato in produzione
                                   // (sky-sport-24 vavoo): finestra 14 pezzi = 36,5 s.
                                   // Il ritardo non cambia: START resta -20 s.
const VAVOO_START_OFF = 20;        // EXT-X-START: il player parte ~20 s dietro il bordo
                                   // (hls.js, ExoPlayer/Media3 e Safari lo rispettano).
                                   // Cosi' il salto di 18 s non lo porta mai a secco.
const VAVOO_SEG_MIN_AVG = 6;       // sotto questa durata media dei segmenti: percorso classico
const vavooPieceMeta = new Map();  // url segmento -> { t, pieces:[{gi,dur,desc,len}] }
const vavooPieceFlight = new Map();
const vavooKeptDesc = new Map();   // slug -> Set(desc) pezzi tenuti in segMem
function vavooDropPiece(desc) {
  try {
    const k = 'vseg:' + strHash(desc) + ':' + desc.length;
    const e = segMem.get(k);
    if (e) { segMem.delete(k); segMemBytes -= (e.bytes || 0); }
  } catch (e) {}
}
function vavooSegNum(url, fallback) {
  try { const m = String(url).match(/[_-](\d{4,})\.ts(?:\?|$)/i); if (m) return parseInt(m[1], 10); } catch (e) {}
  return fallback;
}
async function vavooRawFetch(url, slug) {
  const h = getBrowserHeaders('https://vavoo.to/', (slug || 'vavoo') + '|vavoo');
  const r = await fetchT(url, { headers: h, cf: { cacheTtl: 0, cacheEverything: false } }, 15000);
  if (!r.ok) { try { await r.arrayBuffer(); } catch (e) {} throw new Error('HTTP ' + r.status); }
  const ab = await withTimeout(r.arrayBuffer(), 15000, 'vavoo raw');
  const u8 = new Uint8Array(ab);
  if (ab.byteLength < 188 * 20 || u8[0] !== 0x47) throw new Error('non TS');
  return ab;
}
// Scarica UN segmento vavoo, lo scansiona e lo taglia in pezzi allineati agli
// IDR. I byte di ogni pezzo vanno in segMem (chiave del /seg?v=), qui restano
// solo i metadati (pochi byte).
async function vavooPiecesOf(url, slug) {
  const now = Date.now();
  const m = vavooPieceMeta.get(url);
  if (m && now - m.t < 180 * 1000) return m;
  if (vavooPieceFlight.has(url)) return vavooPieceFlight.get(url);
  const p = (async () => {
    const ab = await vavooRawFetch(url, slug);
    const buf = new Uint8Array(ab);
    const sc = daddyScanTs(buf);
    if (!sc || !sc.gops) return null;
    const gops = [];
    for (let i = 0; i < sc.vflag.length; i++) if (sc.vflag[i]) gops.push({ pkt: sc.vpos[i], pts: sc.vpts[i] });
    const G = gops.length;
    if (G < VAVOO_PIECES_PER_SEG) return null;   // pochi keyframe: non si divide
    const endOf = (j) => (j < G ? gops[j].pts : (sc.maxPts + sc.step));
    const totalDur = endOf(G) - gops[0].pts;
    if (!(totalDur > 4)) return null;
    // v2.31: 4 tagli ai keyframe piu' vicini a 1/5, 2/5, 3/5, 4/5 del tempo:
    // pezzi di durata simile (niente pezzi da 0,1 s che il player scarta).
    const cut = [0];
    for (let k = 1; k < VAVOO_PIECES_PER_SEG; k++) {
      const target = gops[0].pts + totalDur * k / VAVOO_PIECES_PER_SEG;
      let best = -1, bestD = 1e9;
      for (let j = cut[k - 1] + 1; j <= G - (VAVOO_PIECES_PER_SEG - k); j++) {
        if (gops[j].pts - gops[cut[k - 1]].pts < 0.6) continue;
        if (endOf(G) - gops[j].pts < 0.6 * (VAVOO_PIECES_PER_SEG - k)) continue;
        const d = Math.abs(gops[j].pts - target);
        if (d < bestD) { bestD = d; best = j; }
      }
      if (best < 0) return null;
      cut.push(best);
    }
    cut.push(G);
    const psi = daddyPsiPackets(buf);
    const pieces = [];
    for (let k = 0; k < VAVOO_PIECES_PER_SEG; k++) {
      const j0 = cut[k], j1 = cut[k + 1];
      const a = gops[j0].pkt * 188;
      const b = (j1 < G ? gops[j1].pkt : sc.pkts) * 188;
      const dur = endOf(j1) - gops[j0].pts;
      if (!(b > a) || !(dur > 0.3)) return null;
      const pre = a > 0 ? psi : [];
      let plen = 0; for (const x of pre) plen += x.length;
      const out = new Uint8Array(plen + (b - a));
      let wp = 0; for (const x of pre) { out.set(x, wp); wp += x.length; }
      out.set(buf.subarray(a, b), wp);
      const desc = b64uEnc(JSON.stringify({ p: [[url, a, b]] }));
      if (!desc) return null;
      try { segMemSet('vseg:' + strHash(desc) + ':' + desc.length, out.buffer, 'video/mp2t'); } catch (e) {}
      pieces.push({ gi: k, dur, desc, len: out.length });
    }
    if (pieces.length !== VAVOO_PIECES_PER_SEG) return null;
    const meta = { t: now, pieces };
    vavooPieceMeta.set(url, meta);
    if (vavooPieceMeta.size > 60) vavooPieceMeta.delete(vavooPieceMeta.keys().next().value);
    return meta;
  })().catch(e => { log('vavoo pezzi err ' + (slug || '?') + ': ' + ((e && e.message) || e)); return null; })
    .finally(() => vavooPieceFlight.delete(url));
  vavooPieceFlight.set(url, p);
  return p;
}
async function vavooAlignedOut(txt, baseUrl, ctx, slug) {
  try {
    const p = parseMediaPl(txt);
    if (p.isMaster || p.segs.length < 2) return null;
    const durs = p.segs.map(s => s.dur || p.upTarget || 4);
    const avg = durs.reduce((a, b) => a + b, 0) / durs.length;
    if (avg < VAVOO_SEG_MIN_AVG) return null;   // segmenti gia' corti: percorso classico
    const tail = [];
    let tot = 0;
    for (let i = p.segs.length - 1; i >= 0 && tail.length < 6 && tot < VAVOO_WIN_MIN + 4; i--) {
      const s = p.segs[i];
      const url = absSegUrl(s.url, baseUrl);
      const num = vavooSegNum(url, p.upSeq + i);
      const d = s.dur || p.upTarget || 4;
      tail.unshift({ url, num, dur: d });
      tot += d;
    }
    // v2.31: tutti i segmenti della finestra in PARALLELO; se uno non si
    // divide si annulla TUTTO (niente segmenti saltati = niente buchi nei
    // numeri di sequenza; il chiamante riusa l'ultima playlist a pezzi).
    const metas = await Promise.all(tail.map(seg => vavooPiecesOf(seg.url, slug).catch(() => null)));
    if (metas.some(m => !m)) return null;
    const all = [];
    for (let i = 0; i < tail.length; i++) {
      const seg = tail[i], meta = metas[i];
      for (const pc of meta.pieces) all.push({ id: seg.num * VAVOO_PIECES_PER_SEG + pc.gi, dur: pc.dur, desc: pc.desc, segUrl: seg.url });
    }
    if (all.length < 3) return null;
    const kept = [];
    let kd = 0;
    for (let i = all.length - 1; i >= 0; i--) {
      kept.unshift(all[i]); kd += all[i].dur;
      if (kd >= VAVOO_WIN_MIN) break;
    }
    if (kept.length < 2) return null;
    // v2.31: i pezzi NON si cancellano piu' appena escono dalla finestra: il
    // player puo' chiedere ancora l'ultimo pezzo mentre il bordo avanza.
    // La memoria si libera da sola con la LRU di segMem.
    let maxDur = 0; for (const k of kept) if (k.dur > maxDur) maxDur = k.dur;
    const out = ['#EXTM3U', '#TVNOW-FMT:A', '#EXTVLCOPT:http-referrer=https://vavoo.to/', '#EXT-X-VERSION:3',
      '#EXT-X-TARGETDURATION:' + Math.max(2, Math.ceil(maxDur)), '#EXT-X-MEDIA-SEQUENCE:' + kept[0].id];
    const off = Math.max(6, Math.min(VAVOO_START_OFF, kd - 4));
    out.push('#EXT-X-START:TIME-OFFSET=-' + off.toFixed(3) + ',PRECISE=YES');
    for (const k of kept) {
      let u = ctx.P + '/seg?v=' + k.desc + '&p=vavoo&ch=' + encodeURIComponent(slug) + '&ref=' + encodeURIComponent('https://vavoo.to/');
      if (ctx.sess) u += '&s=' + encodeURIComponent(ctx.sess);
      u += '&x=.ts';
      out.push('#EXTINF:' + k.dur.toFixed(3) + ',');
      out.push(u);
    }
    try { noteSegDur(slug, 'vavoo', kept.map(k => k.dur)); noteServedSeq(slug, 'vavoo', kept[0].id); } catch (e) {}
    return out.join('\n');
  } catch (e) { log('vavoo aligned err ' + (slug || '?') + ': ' + ((e && e.message) || e)); return null; }
}
const FREEZE_TTL = 20 * 1000;  // v10.46: era 30s. Riprende piu' in fretta dopo freeze
// PATCH B: segsMin 2 -> delay minimo, runway 0 per live edge
const PROV_CFG = {
  s4u:   { runwayBase: 0, runwayMin: 1, segsMin: 4, plFresh: 300,  plStale: 2000 },
  ntv:   { runwayBase: 0, runwayMin: 1, segsMin: 4, plFresh: 300,  plStale: 2000 },
  vavoo: { runwayBase: 0, runwayMin: 1, segsMin: 4, plFresh: 300,  plStale: 2000 },
  daddy: { runwayBase: 0, runwayMin: 1, segsMin: 4, plFresh: 300,  plStale: 2000 },
  pc:    { runwayBase: 0, runwayMin: 1, segsMin: 4, plFresh: 300,  plStale: 2000 }   // v2.23: partite.cc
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
  'cfbu247.sbs','tvnow247.today',  // ntv
  'sports4u.st',                   // s4u
  'vavoo.to','geil.to','geil.app','geil.win','kool.to','kool.ws','vavoo.net',
  'huhu.to','oha.to','voltop.net',
  'fu8oefd4v2dvlmaarur6crfp.com','vypn.net','lokke.app',  // CDN sunshine Vavoo
  'dembed.st','thedaddy.li','thedaddy.pk','daddylive.app',  // daddy
  'dlstreams.pk','reportswop.net','7odxv0l067ka.net',  // daddy player 2 (cast/_econfig)
  'streamhostingcdn.top','prohostmedia.top','www.partite-diretta.cc',  // v2.23: partite.cc (pc)
  'raw.githubusercontent.com','www.cloudflare.com'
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
  if (s.endsWith('|pc')) return PC_UA;   // v2.23: partite.cc (CDN streamhostingcdn)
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
  { slug:'sky-sport-24', name:'Sky Sport 24', prov:'s4u', s4u:'SkySport24.it', ntv:'869', vavoo:'sky sport 24', vv:'344556251909fe0b312736', daddy:'869', dl:'SkySport24IT', tvnow:'', vid6:'2775802255', vid7:'3445562519' },
  { slug:'sky-sport-uno', name:'Sky Sport Uno', prov:'pc', pc:'17', s4u:'SkySportUno.it', ntv:'461', vavoo:'sky sport uno', vv:'3192996672d2c923be0346', daddy:'461', dl:'SkySportUnoIT', tvnow:'', vid6:'210669162', vid7:'3192996672' },
  { slug:'sky-sport-calcio', name:'Sky Sport Calcio', prov:'pc', pc:'21', s4u:'SkySportCalcio.it', ntv:'870', vavoo:'sky sport calcio', vv:'449990998077a7691828f', daddy:'870', dl:'SkySportCalcioIT', tvnow:'', vid6:'1665920101', vid7:'449990998' },
  // v18.0: prov s4u->daddy (sports4u va SOLO via ponte, v1.0; Tennis/Basket/Max
  // hanno ID daddy vivi. s4u resta mappato come riserva via ponte).
  { slug:'sky-sport-tennis', name:'Sky Sport Tennis', prov:'daddy', s4u:'SkySportTennis.it', ntv:'576', vavoo:'sky sport tennis', vv:'78546677680f40b76841', daddy:'576', dl:'SkySportTennisIT', tvnow:'', vid6:'2100771782', vid7:'78546677' },
  { slug:'sky-sport-arena', name:'Sky Sport Arena', prov:'pc', pc:'7', s4u:'SkySportArena.it', ntv:'462', vavoo:'sky sport arena', vv:'25559607139e6fd9b93dd6', daddy:'462', dl:'SkySportArenaIT', tvnow:'', vid6:'3007400791', vid7:'2555960713' },
  { slug:'sky-sport-basket', name:'Sky Sport Basket', prov:'pc', pc:'1', s4u:'SkySportBasket.it', ntv:'875', vavoo:'sky sport nba', vv:'3268253262aec282eb346', daddy:'875', dl:'', tvnow:'', vid6:'2711959620', vid7:'326825326' },
  { slug:'sky-sport-max', name:'Sky Sport Max', prov:'pc', pc:'9', s4u:'SkySportMax.it', ntv:'460', vavoo:'sky sport max', vv:'206632691678b853b73adb', daddy:'460', dl:'', tvnow:'', vid6:'2066326916', vid7:'' },
  { slug:'sky-sport-f1', name:'Sky Sport F1', prov:'pc', pc:'8', s4u:'SkySportF1.it', ntv:'577', vavoo:'sky sport f1', vv:'42467740561588897497f2', daddy:'577', dl:'SkySportF1IT', tvnow:'', vid6:'4246774056', vid7:'2289038972' },
  { slug:'sky-sport-motogp', name:'Sky Sport MotoGP', prov:'s4u', s4u:'SkySportMotoGP.it', ntv:'575', vavoo:'sky sport motogp', vv:'2090703806f47d7eb551ce', daddy:'575', dl:'SkySportMotoGPIT', tvnow:'', vid6:'3036316886', vid7:'2090703806' },
  { slug:'sky-sport-golf', name:'Sky Sport Golf', prov:'daddy', s4u:'SkySportGolf.it', ntv:'574', vavoo:'sky sport golf', vv:'729945219d6146597896a', daddy:'574', dl:'SkySportGolfIT', tvnow:'', vid6:'729945219', vid7:'2717740015' },
  // v1.0: ora via vavoo (era sul provider defunto); il catalogo vavoo Italy
  // ha il canale (LIVE DURING EVENTS ONLY), testato vivo.
  { slug:'sky-sport-football', name:'Sky Sport Football', prov:'vavoo', s4u:'SkySportFootball.it', ntv:'', vavoo:'sky sport football', vv:'', daddy:'', dl:'', tvnow:'', vid6:'', vid7:'1989309231' },
  // v2.23: nuovo canale Sky Sport MIX da partite.cc (stream 4).
  { slug:'sky-sport-mix', name:'Sky Sport MIX', prov:'pc', pc:'4', s4u:'', ntv:'', vavoo:'', vv:'', daddy:'', dl:'', tvnow:'', vid6:'', vid7:'' },
  // v1.0: RIMOSSI dazn-2/3/4/10/11, dazn-zona, dazn-zona-serie-a, la7d
  // (v2.9: la7d TORNATA con il nuovo id vavoo (6); dazn-2 morto e dazn-4
  //  audio eng nei test 28/12: restano fuori)
  // (vivevano solo sul provider defunto: nessuna alternativa in nessun provider).
  { slug:'dazn-1', name:'DAZN 1', prov:'pc', pc:'24', s4u:'dazn.dazn.it', ntv:'877', vavoo:'dazn 1', vv:'1376440573d46b3d689e20', daddy:'877', dl:'', tvnow:'', vid6:'1376440573', vid7:'' },
  { slug:'eurosport-1', name:'Eurosport 1', prov:'daddy', s4u:'', ntv:'878', vavoo:'eurosport 1', vv:'34480753177564a146da63', daddy:'878', dl:'euro1it', tvnow:'', vid6:'3481346857', vid7:'3448075317' },
  { slug:'eurosport-2', name:'Eurosport 2', prov:'daddy', s4u:'', ntv:'879', vavoo:'eurosport 2', vv:'23176844530f9ee58ada3e', daddy:'879', dl:'euro2it', tvnow:'', vid6:'2283887097', vid7:'2317684453' },
  { slug:'sky-sport-serie-a', name:'Sky Sport Serie A', prov:'daddy', s4u:'', ntv:'', vavoo:'sky sport serie a', vv:'2077387085cfe0f64122dc', daddy:'880', dl:'', tvnow:'', vid6:'2077387085', vid7:'' },
  { slug:'sky-calcio-251', name:'Sky Calcio 251', prov:'daddy', s4u:'', ntv:'871', vavoo:'', vv:'', daddy:'871', dl:'', tvnow:'', vid6:'', vid7:'' },
  { slug:'sky-calcio-252', name:'Sky Calcio 252', prov:'daddy', s4u:'', ntv:'872', vavoo:'', vv:'', daddy:'872', dl:'', tvnow:'', vid6:'', vid7:'' },
  { slug:'sky-calcio-253', name:'Sky Calcio 253', prov:'daddy', s4u:'', ntv:'873', vavoo:'', vv:'', daddy:'873', dl:'', tvnow:'', vid6:'', vid7:'' },
  { slug:'sky-cinema-uno', name:'Sky Cinema Uno', prov:'s4u', s4u:'SkyCinemaUno.it', ntv:'860', vavoo:'', vv:'17596257388e83c18bb676', daddy:'860', dl:'', tvnow:'', vid6:'2872151911', vid7:'1759625738' },
  { slug:'sky-cinema-action', name:'Sky Cinema Action', prov:'s4u', s4u:'SkyCinemaAction.it', ntv:'861', vavoo:'', vv:'2242741766a460e21385e6', daddy:'861', dl:'', tvnow:'', vid6:'3812796171', vid7:'1144128726' },
  { slug:'sky-cinema-comedy', name:'Sky Cinema Comedy', prov:'s4u', s4u:'SkyCinemaComedy.it', ntv:'862', vavoo:'', vv:'3131104474771735b548ce', daddy:'862', dl:'', tvnow:'', vid6:'500203271', vid7:'3131104474' },
  { slug:'sky-cinema-collection', name:'Sky Cinema Collection', prov:'vavoo', s4u:'SkyCinemaCollection.it', ntv:'859', vavoo:'', vv:'352583705711c4cbe44bbb', daddy:'859', dl:'', tvnow:'', vid6:'1759653413', vid7:'3525837057' },
  { slug:'sky-cinema-romance', name:'Sky Cinema Romance', prov:'s4u', s4u:'SkyCinemaRomance.it', ntv:'864', vavoo:'', vv:'128126488561be9a87267f', daddy:'864', dl:'', tvnow:'', vid6:'2890008905', vid7:'1281264885' },
  { slug:'sky-cinema-family', name:'Sky Cinema Family', prov:'daddy', s4u:'SkyCinemaFamily.it', ntv:'865', vavoo:'', vv:'32165161175e13c1d3f56a', daddy:'865', dl:'', tvnow:'', vid6:'415795144', vid7:'3216516117' },
  { slug:'sky-cinema-drama', name:'Sky Cinema Drama', prov:'daddy', s4u:'SkyCinemaDrama.it', ntv:'867', vavoo:'', vv:'123553017707540030adf9', daddy:'867', dl:'', tvnow:'', vid6:'', vid7:'' },
  { slug:'sky-cinema-suspense', name:'Sky Cinema Suspense', prov:'s4u', s4u:'SkyCinemaSuspense.it', ntv:'868', vavoo:'', vv:'3060043751014db62f5b06', daddy:'868', dl:'', tvnow:'', vid6:'1820997555', vid7:'3060043751' },
  { slug:'sky-crime', name:'Sky Crime', prov:'daddy', s4u:'', ntv:'863', vavoo:'', vv:'354961873760dbb54cfa7', daddy:'863', dl:'', tvnow:'', vid6:'354961873', vid7:'' },
  { slug:'sky-serie', name:'Sky Serie', prov:'daddy', s4u:'', ntv:'880', vavoo:'', vv:'83668011205f936fa3b65', daddy:'880', dl:'', tvnow:'', vid6:'836680112', vid7:'' },
  { slug:'sky-atlantic', name:'Sky Atlantic', prov:'s4u', s4u:'SkyAtlantic.it', ntv:'', vavoo:'', vv:'1482866609814ff0b05ac7', daddy:'', dl:'', tvnow:'', vid6:'1421393119', vid7:'1482866609' },
  { slug:'sky-uno', name:'Sky Uno', prov:'s4u', s4u:'SkyUno.it', ntv:'', vavoo:'', vv:'32202484989ac14421915', daddy:'', dl:'', tvnow:'', vid6:'2130523218', vid7:'322024849' },
  { slug:'sky-arte', name:'Sky Arte', prov:'s4u', s4u:'SkyArte.it', ntv:'', vavoo:'', vv:'1902695925283bcfc576b0', daddy:'', dl:'', tvnow:'', vid6:'1806815496', vid7:'1902695925' },
  { slug:'rai-1', name:'RAI 1', prov:'vavoo', s4u:'', ntv:'', vavoo:'', vv:'122565375973a967da4f03', daddy:'', dl:'', tvnow:'', vid6:'875922788', vid7:'1225653759' },
  { slug:'rai-2', name:'RAI 2', prov:'vavoo', s4u:'', ntv:'', vavoo:'', vv:'246253359a81d94887441', daddy:'', dl:'', tvnow:'', vid6:'1939210164', vid7:'246253359' },
  { slug:'rai-3', name:'RAI 3', prov:'vavoo', s4u:'', ntv:'', vavoo:'', vv:'869117599e36bb7de752c', daddy:'', dl:'', tvnow:'', vid6:'1324733956', vid7:'869117599' },
  { slug:'rai-4', name:'RAI 4', prov:'vavoo', s4u:'Rai4.it', ntv:'', vavoo:'rai 4', vv:'', daddy:'', dl:'', tvnow:'', vid6:'4241820180', vid7:'2179822223' },
  { slug:'rai-5', name:'RAI 5', prov:'s4u', s4u:'Rai5.it', ntv:'', vavoo:'rai 5', vv:'', daddy:'', dl:'', tvnow:'', vid6:'3249873828', vid7:'3163380543' },
  { slug:'rai-4k', name:'RAI 4K', prov:'vavoo', s4u:'', ntv:'', vavoo:'rai 4k', vv:'2049087681c31592c6b362', daddy:'', dl:'', tvnow:'', vid6:'2049087681', vid7:'' },
  { slug:'rai-sport', name:'RAI Sport', prov:'vavoo', s4u:'RaiSport.it', ntv:'', vavoo:'', vv:'843891896d79f7a764c19', daddy:'882', dl:'RAISportIT', tvnow:'', vid6:'2924135092', vid7:'551730224' },
  { slug:'rai-news-24', name:'RAI News 24', prov:'s4u', s4u:'RaiNews24.it', ntv:'', vavoo:'rai news 24', vv:'', daddy:'', dl:'', tvnow:'', vid6:'2272923972', vid7:'2239645272' },
  { slug:'la7', name:'LA7', prov:'vavoo', s4u:'La7.it', ntv:'', vavoo:'', vv:'7755300630832713e7adb', daddy:'855', dl:'LA7', tvnow:'', vid6:'2143522071', vid7:'775530063' },  // v2.10: nuovo id (7) dal catalogo 28/12 sera,
  // v2.9: LA7d Torna (rimossa v1.0: viveva solo sul provider defunto). Catalogo
  // 28/12: id generazione (6) vivo, test H264 1920x1080 audio ita.
  { slug:'la7d', name:'LA7d', prov:'vavoo', s4u:'', ntv:'', vavoo:'la 7 d', vv:'', daddy:'', dl:'', tvnow:'', vid6:'881846038', vid7:'' },
  { slug:'italia-1', name:'Italia 1', prov:'s4u', s4u:'Italia1.it', ntv:'', vavoo:'italia 1', vv:'663536394520458805ef6', daddy:'', dl:'', tvnow:'', vid6:'663536394', vid7:'' },
  { slug:'canale-5', name:'Canale 5', prov:'vavoo', s4u:'Canale5.it', ntv:'', vavoo:'', vv:'110155966670807e698f7d', daddy:'', dl:'', tvnow:'', vid6:'1534161807', vid7:'1101559666' },
  { slug:'20-mediaset', name:'20 Mediaset', prov:'vavoo', s4u:'', ntv:'', vavoo:'', vv:'313448120145a6443975e1', daddy:'', dl:'', tvnow:'', vid6:'1230338185', vid7:'' },
  { slug:'rete-4', name:'Rete 4', prov:'vavoo', s4u:'', ntv:'', vavoo:'rete 4', vv:'', daddy:'', dl:'', tvnow:'', vid6:'4198218214', vid7:'2235732004' },
  { slug:'mediaset-extra', name:'Mediaset Extra', prov:'vavoo', s4u:'', ntv:'', vavoo:'mediaset extra', vv:'', daddy:'', dl:'', tvnow:'', vid6:'477466531', vid7:'3752182478' },
  { slug:'tv8', name:'TV8', prov:'vavoo', s4u:'Tv8.it', ntv:'', vavoo:'tv 8', vv:'', daddy:'', dl:'', tvnow:'', vid6:'4038365720', vid7:'2706291008' },
  { slug:'nove', name:'NOVE', prov:'s4u', s4u:'Nove.it', ntv:'', vavoo:'nove', vv:'', daddy:'', dl:'', tvnow:'', vid6:'867216452', vid7:'1574591400' },
  { slug:'rsi-la-1', name:'RSI La 1', prov:'vavoo', s4u:'', ntv:'', vavoo:'rsi la 1', vv:'22903950460d6b257bf610', daddy:'', dl:'', tvnow:'', vid6:'', vid7:'2290395046' },
  { slug:'rsi-la-2', name:'RSI La 2', prov:'pc', pc:'30', s4u:'', ntv:'', vavoo:'rsi la 2', vv:'3475299702c52e31a7073f', daddy:'', dl:'', tvnow:'', vid6:'3590183307', vid7:'3475299702' },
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
  const L = ['CANALI ('+CHANNELS.length+') - /live?ch=<slug>   [4]=s4u [n]=ntv [v]=vavoo [d]=daddy [c]=partite.cc',
    '  s4u: ?sf=N feed specifico  |  /pc?ch=<slug> provider partite.cc'];
  for (const c of CHANNELS) {
    const flags=(c.s4u?'4':'-')+(c.ntv?'n':'-')+((c.vv||c.vavoo||c.vid6||c.vid7)?'v':'-')+(c.daddy?'d':'-')+(c.pc?'c':'-');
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
// v2.31: FORMATO BLOCCATO PER CANALE ('A' = a pezzi ai keyframe,
// 'C' = classico). Cambiare formato a meta' flusso cambia i numeri di
// sequenza e le durate: hls.js/ExoPlayer ripartono da capo (schermata di
// caricamento). La scelta si fa una volta e vale per tutte le isolate
// (Cache API condivisa, 150 s, rinnovata a ogni serve).
const FMT_LOCK_BASE = 'https://plcache.internal/fmt?key=';
const FMT_LOCK_MS = 150000;
const fmtMem = new Map();            // ck -> {fmt:'A'|'C', t}
async function fmtLockGet(ck) {
  try {
    const m = fmtMem.get(ck);
    if (m && Date.now() - m.t < FMT_LOCK_MS) return m.fmt;
    if (!SEGCACHE) return null;
    const r = await SEGCACHE.match(new Request(FMT_LOCK_BASE + encodeURIComponent(String(ck))));
    if (!r) return null;
    const j = await r.json().catch(() => null);
    if (!j || !j.fmt || !(Date.now() - (+j.t || 0) < FMT_LOCK_MS)) return null;
    fmtMem.set(ck, { fmt: j.fmt, t: +j.t });
    return j.fmt;
  } catch (e) { return null; }
}
async function fmtLockSet(ck, fmt) {
  try {
    const old = fmtMem.get(ck);
    if (old && old.fmt === fmt && Date.now() - old.t < 20000) return;   // gia' fresco: non riscrivere
    const e = { fmt, t: Date.now() };
    fmtMem.set(ck, e);
    if (fmtMem.size > 300) fmtMem.delete(fmtMem.keys().next().value);
    if (!SEGCACHE) return;
    await SEGCACHE.put(new Request(FMT_LOCK_BASE + encodeURIComponent(String(ck))),
      new Response(JSON.stringify(e), { headers: { 'content-type': 'application/json', 'cache-control': 'max-age=150' } }));
  } catch (e) {}
}
// Ultima playlist A PEZZI disponibile per il canale (memoria isolate o Cache
// API condivisa): si usa quando la ricostruzione fallisce, per non cambiare
// formato al player.
const ALIGNED_HOLD_MS = 90000;
async function alignedHold(ck) {
  try {
    const m = plCache.get(ck);
    if (m && m.txt && isAlignedTxt(m.txt) && Date.now() - (m.t || 0) < ALIGNED_HOLD_MS) return m.txt;
    const sh = await plApiGet(ck);
    if (sh && sh.txt && isAlignedTxt(sh.txt) && Date.now() - (sh.t || 0) < ALIGNED_HOLD_MS) return sh.txt;
  } catch (e) {}
  return null;
}
// '#TVNOW-FMT:A' distingue la playlist A PEZZI dalla classica (anche Daddy
// classico usa URL /seg?v=...: il testo non basta).
function isAlignedTxt(t) { return String(t || '').indexOf('#TVNOW-FMT:A') >= 0; }
// v2.32: FINESTRA PIU' NUOVA CONDIVISA TRA ISOLATE (anti-rewind globale).
// v2.33: la chiave del flusso NON contiene piu' l'host del CDN (misurato in
// produzione il 02/01 su sky-sport-arena vavoo: due isolate risolvono lo
// stesso canale da due sottodomini CDN diversi - stesso percorso - quindi la
// finestra vecchia sembrava "fonte nuova" e veniva accettata, e le due
// finestre si sovrascrivevano a vicenda ogni poll). Ora la decisione non
// dipende nemmeno dalla chiave: se il numero di sequenza e' nella stessa
// fascia (>=85% dell'ultimo) e arretra di poco (<= cap) e' la stessa
// diretta -> si serve sempre la finestra piu' nuova.
// "Stuck": se la finestra piu' nuova non avanza da troppo (adv), la proposta
// viene accettata (una fonte nuova con numeri piu' bassi non resta bloccata).
const MONO_BASE = 'https://plcache.internal/newest?key=';
const MONO_TTL = 180000;
const MONO_MAXDROP = { daddy: 24, vavoo: 40 };   // quanto puo' arretrare una finestra della stessa diretta
const MONO_STUCK_MS = { daddy: 25000, vavoo: 55000 };  // oltre senza avanzare: si accetta la proposta
const MONO_SERVE_STALE = 75000;     // ultima finestra buona servita prima del 503 (v2.33)
const monoMem = new Map();          // ck -> { k, sn, txt, t, adv }
function plLastSn(txt) {
  try {
    let seq = 0, n = 0;
    for (const raw of String(txt || '').split(/\r?\n/)) {
      const ln = raw.trim();
      if (!ln) continue;
      if (ln.charAt(0) === '#') {
        if (!seq) { const m = ln.match(/^#EXT-X-MEDIA-SEQUENCE:(\d+)/i); if (m) seq = parseInt(m[1], 10) || 0; }
      } else n++;
    }
    return (seq > 0 && n > 0) ? seq + n - 1 : 0;
  } catch (e) { return 0; }
}
// impronta del FLUSSO (non della finestra): SOLO il percorso, senza host
// (l'host CDN cambia tra isolate; il percorso della diretta no).
function plStreamKey(txt) {
  try {
    let uri = '';
    for (const raw of String(txt || '').split(/\r?\n/)) { const ln = raw.trim(); if (ln && ln.charAt(0) !== '#') { uri = ln; break; } }
    if (!uri) return '';
    let src = uri;
    try {
      const U = new URL(uri, 'https://x/');
      const v = U.searchParams.get('v');
      if (v) { const j = JSON.parse(b64uDec(v)); if (j && j.p && j.p[0] && j.p[0][0]) src = String(j.p[0][0]); }
      else { const uu = U.searchParams.get('u') || U.searchParams.get('seg'); if (uu) src = uu; }
    } catch (e) {}
    try {
      const S = new URL(src, 'https://x/');
      const dir = S.pathname.replace(/\/[^\/]*$/, '');
      const fn = S.pathname.split('/').pop() || '';
      const m = fn.match(/^([A-Za-z0-9_]{4,})[-_]\d+\.ts$/i);
      return dir + '/' + (m ? m[1] : '');
    } catch (e) { return String(src).slice(0, 80); }
  } catch (e) { return ''; }
}
// copia condivisa (Cache API) della finestra piu' nuova: null se assente/scaduta
async function monoSharedRead(key) {
  try {
    if (!SEGCACHE) return null;
    const r = await SEGCACHE.match(new Request(MONO_BASE + encodeURIComponent(key)));
    if (!r) return null;
    const j = await r.json().catch(() => null);
    if (!j || !j.txt || !j.sn || Date.now() - (Number(j.t) || 0) >= MONO_TTL) return null;
    return { k: String(j.k || ''), sn: +j.sn, txt: String(j.txt), t: +j.t || 0, adv: +j.adv || +j.t || 0 };
  } catch (e) { return null; }
}
async function monoServe(ck, txt, prov) {
  try {
    const cand = plLastSn(txt);
    if (!ck || !cand) return txt;
    const key = String(ck);
    const kCand = plStreamKey(txt);
    const now = Date.now();
    const cap = MONO_MAXDROP[prov] || 24;
    const stuckMs = MONO_STUCK_MS[prov] || 30000;
    let cur = monoMem.get(key) || null;
    // la copia condivisa puo' essere piu' recente (altra isolate): si legge sempre
    const sh = await monoSharedRead(key);
    if (sh && (!cur || sh.sn > cur.sn || (cur.sn > 0 && sh.sn < cur.sn * 0.85) || (sh.sn === cur.sn && sh.t > cur.t))) cur = sh;
    const fresh = !!(cur && cur.sn > 0 && cur.t && now - cur.t < MONO_TTL);
    if (fresh && cand < cur.sn) {
      const sameDir = cand >= cur.sn * 0.85;
      const stuck = now - (cur.adv || cur.t) > stuckMs;
      if (sameDir && (cur.sn - cand) <= cap && !stuck) {
        segStat.monoRewind = (segStat.monoRewind || 0) + 1;
        monoMem.set(key, cur);
        return cur.txt;
      }
      // fonte nuova (numeri fuori fascia), salto troppo grande o finestra ferma
      // da troppo: si accetta la proposta
    }
    // da aggiornare? (piu' nuova, fonte nuova, o rinnovo TTL ogni 20 s)
    const need = !fresh || cand > cur.sn || cand < cur.sn * 0.85 || (cur.sn - cand) > cap
      || (now - (cur.adv || cur.t) > stuckMs) || (cand === cur.sn && now - (cur.t || 0) > 20000);
    if (need) {
      const adv = (cur && cand >= cur.sn) ? (cand > cur.sn ? now : (cur.adv || now)) : now;
      const ent = { k: kCand, sn: cand, txt: String(txt), t: now, adv };
      monoMem.set(key, ent);
      if (monoMem.size > 300) monoMem.delete(monoMem.keys().next().value);
      if (SEGCACHE) {
        try {
          await SEGCACHE.put(new Request(MONO_BASE + encodeURIComponent(key)),
            new Response(JSON.stringify(ent), { headers: { 'content-type': 'application/json', 'cache-control': 'max-age=180' } }));
        } catch (e) {}
      }
    }
    return txt;
  } catch (e) { return txt; }
}
// v2.33: ULTIMA FINESTRA BUONA (monoMem o Cache API condivisa) usata prima del
// 503: un singhiozzo del provider non deve diventare schermata di errore.
async function monoLast(ck) {
  try {
    const key = String(ck || '');
    if (!key) return null;
    const now = Date.now();
    let cur = monoMem.get(key) || null;
    const sh = await monoSharedRead(key);
    if (sh && (!cur || sh.sn > cur.sn)) cur = sh;
    if (cur && cur.txt && cur.t && now - cur.t < MONO_SERVE_STALE) return cur.txt;
    return null;
  } catch (e) { return null; }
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
// live() puo' cambiare provider anche a metà visione (il player riceve la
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
        // v2.26: niente sondaggio in background degli altri provider: dal
        // v2.18 il verdetto non cambia il provider servito e le catene extra
        // (resolve + 2MB di segmento per provider) pesavano sul worker.
        return;
      }
      probeMemo.set(fk,{t:Date.now(),v:'off'});
      if (!pv) probeStat.off++; else probeStat.err++;
    });
  } catch (e) {}
}
// v2.15: VERIFICA SINCRONA della testa del primo pezzo di una playlist del
// provider. Ritorna 'ok' | 'nokey' | null. Usata in live() quando il canale ha
// S4U: se il provider consegna H264 corrotto (testa grigia/illeggibile) si
// passa a S4U prima di dare la playlist al player. Stesso verdetto del probe
// in background (fixer v2.9, concealment-aware).
async function verifyHeadOfPlaylist(slug,prov,res,fc){
  try {
    if (!res||!res.ok||!res.headers) return null;
    if (!/mpegurl/i.test(String(res.headers.get('content-type')||''))) return null;
    const txt=await res.clone().text();
    let su=null, ref='';
    for (const ln of String(txt).split(/\r?\n/)) {
      const l=ln.trim(); if (!l||l.startsWith('#')) continue;
      let uu=null;
      try {
        const U=new URL(l,'https://x.invalid');
        if (U.pathname==='/seg'&&U.searchParams.get('u')) { uu=U.searchParams.get('u'); ref=U.searchParams.get('ref')||''; }
        else if (/^https?:\/\//i.test(l)) uu=l;
      } catch (e) {}
      if (uu&&/^https?:\/\//i.test(uu)&&(/\.ts(\?|$)/i.test(uu)||uu.indexOf('/seg')>=0)) { su=uu; break; }
    }
    if (!su) return null;
    const h=getBrowserHeaders(ref||'https://chaosdie.net/',slug+'|'+prov);
    const r=await fetchT(su,{headers:h,cf:{cacheTtl:0,cacheEverything:false}},8000);
    if (!r||!r.ok||!r.body) return null;
    const rd=r.body.getReader(); const parts=[]; let n=0;
    while (n<PROBE_HEAD) { const {done,value}=await rd.read(); if (done) break; parts.push(value); n+=value.length; }
    try { rd.cancel(); } catch (e) {}
    if (n<150*1024) return null;
    const head=new Uint8Array(Math.min(n,PROBE_HEAD)); let wp=0;
    for (const b of parts) { const take=Math.min(b.length,head.length-wp); head.set(take===b.length?b:b.subarray(0,take),wp); wp+=take; if (wp>=head.length) break; }
    const fk=slug+'|'+prov;
    const pv=await fixerProbe(fc,head);
    probeLastPush(fk,pv);
    if (pv&&pv.v==='ok') { probeMemo.set(fk,{t:Date.now(),v:'ok'}); probeStat.ok++; return 'ok'; }
    if (pv&&pv.v==='nokey') {
      probeMemo.set(fk,{t:Date.now(),v:'nokey'}); probeStat.nokey++; suspectSet(fk);
      log('probe '+slug+'/'+prov+': testa non decodificabile (nokey'+(pv.real!=null?', frame reali='+pv.real:'')+(pv.vres?' '+pv.vres:'')+'): si passa a S4U (fonte pulita)');
      return 'nokey';
    }
    probeMemo.set(fk,{t:Date.now(),v:'off'});
    if (!pv) probeStat.off++; else probeStat.err++;
    return null;
  } catch (e) { return null; }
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
    const hasId=p=>(p==='s4u'?!!c.s4u:p==='ntv'?!!c.ntv:p==='daddy'?!!c.daddy:p==='pc'?!!c.pc:!!(c.vv||c.vavoo||c.vid6||c.vid7));
    const provs=['vavoo','daddy','ntv','s4u'].filter(p=>hasId(p)&&!suspectHit(slug+'|'+p));
    if (!provs.length) return;
    const fc=fcIn||fixerCfgLast();
    if (!fc) return;
    for (const p of provs) {                                    // v2.14: SEQUENZIALE, uno alla volta
      try {
        const fk=slug+'|'+p;
        const st=probeStateOf(fk);
        if (st&&st.v!=='nokey') return;                        // gia' sondato di recente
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
// v2.18: NIENTE elenchi di canali "corrotti" e NIENTE cambio provider:
// suspectMemo resta solo come diagnostica (visibile in /stats), non cambia
// piu' il provider servito.
const suspectSet=k=>{ if(k) suspectMemo.set(k,Date.now()); };
const suspectHit=k=>{ const t=suspectMemo.get(k); return !!(t&&Date.now()-t<SUSPECT_TTL_MS); };
const suspectList=()=>{ const now=Date.now(),o=[]; for(const [k,t] of suspectMemo) if(now-t<SUSPECT_TTL_MS) o.push(k+' '+Math.ceil((SUSPECT_TTL_MS-(now-t))/1000)+'s'); return o; };
const probeList=()=>{ const now=Date.now(),o=[]; for(const [k,e] of probeMemo) { const ttl=e.v==='off'?PROBE_OFF_MS:PROBE_TTL_MS; if(now-e.t<ttl) o.push(k+':'+e.v); } return o.length?o.slice(0,12):['nessuno']; };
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
  // v2.6: NESSUN memo prematuro. Prima si scriveva noteH265(key,false) PRIMA
  // di fare il probe: un probe fallito (param _p265 rifiutato dal CDN
  // tokenizzato, CDN giu') lasciava il canale 'non-H265' per 30 MINUTI =
  // fixer mai attivato, in silenzio. Ora il verdetto si scrive SOLO se il
  // pezzo e' stato letto davvero; senza verdetto ci pensa il self-healing
  // di /seg (memo sconosciuta -> controllo inline del primo pezzo).
  const prAt=h265Probing.get(key);
  if (prAt&&Date.now()-prAt<8000) return;   // v2.6: gia' in volo
  h265Probing.set(key,Date.now());
  try {
    const ref=(ctx&&ctx.ref)||'https://thedaddy.li/';
    const h=getBrowserHeaders(ref,slug+'|'+prov);
    const o=ctx&&ctx.origin; if (o) h['Origin']=o;
    h['Range']='bytes=0-32767';
    // v2.6: prima la URL TALE QUALE (i CDN tokenizzati possono rifiutare
    // query con parametri extra); se non risponde si riprova col
    // cache-buster _p265=1.
    let r=await fetchT(absUrl,{headers:h},7000);
    if (!r.ok) r=await fetchT(absUrl+(absUrl.includes('?')?'&':'?')+'_p265=1',{headers:h},7000);
    if (!r.ok) return;   // resta SCONOSCIUTO (niente veleno nella memo)
    const b=await readHead(r,131072);   // v2.0: solo i primi 128KB (il corpo intero brucia CPU)
    if (!b||b.length<188) return;
    const codec=tsParseVideoCodec(b);
    if (codec==='h265'||codec==='both') { noteH265(key,true); segStat.hevcBlock++; }
    else if (codec==='h264') noteH265(key,false);   // v2.6: verdetto POSITIVO anche per H264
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
// --- v2.2: CACHE LRU DEI SEGMENTI IN MEMORIA --------------------------------
// Il warm v2.0 dei pezzi >4MB 'scorrevano' senza leggere il corpo: la cache
// non si riempiva MAI e ogni /seg del player tornava al CDN freddo (TTFB
// sunshine 12-21s) = il buffer non si riempeva mai = stallo ogni 3-4 pezzi.
// Ora i pezzi scaldati (fino a 12MB l'uno, 40MB totali, TTL = SEG_CACHE_TTL)
// restano in memoria nell'isolate: il /seg li serve in ~0ms. La Cache API
// (produzione) resta attiva per i pezzi <=2MB come prima.
const SEGMEM_MAX_PIECE = 12*1024*1024;
const SEGMEM_MAX_BYTES = 64*1024*1024;   // v2.2: 40MB -> 56MB: con pezzi vavoo da ~4.5MB il 40MB teneva solo ~8 pezzi e il piu' vecchio della finestra usciva subito. v2.29: 64MB (vavoo a pezzi corti in memoria)
const segMem = new Map();   // key -> {buf:ArrayBuffer, ct, t, bytes}
let segMemBytes = 0;
function segMemGet(key) {
  try {
    const e=segMem.get(key);
    if (!e) return null;
    if (Date.now()-e.t>SEG_CACHE_TTL*1000) { segMem.delete(key); segMemBytes-=e.bytes; return null; }
    segMem.delete(key); segMem.set(key,e);   // LRU touch
    return e;
  } catch (e) { return null; }
}
function segMemSet(key,buf,ct) {
  try {
    if (!buf||buf.byteLength<188||buf.byteLength>SEGMEM_MAX_PIECE) return;
    const old=segMem.get(key);
    if (old) { segMemBytes-=old.bytes; segMem.delete(key); }
    const bytes=buf.byteLength;
    segMem.set(key,{buf,ct:ct||'video/mp2t',t:Date.now(),bytes});
    segMemBytes+=bytes;
    while (segMemBytes>SEGMEM_MAX_BYTES&&segMem.size>1) {
      const fk=segMem.keys().next().value, fe=segMem.get(fk);
      segMem.delete(fk); segMemBytes-=fe.bytes;
    }
  } catch (e) {}
}
// v2.2: consumo del corpo a chunk (zero CPU, zero copia in JS). Serve al warm
// dei pezzi GROSSI: il corpo letto fino in fondo completa la voce nella cache
// tier di Cloudflare (cacheTtl 120s sul fetch) anche quando il pezzo non
// entra nella LRU di memoria.
async function drainBody(r, idleMs) {
  if (!r) return;
  if (!r.body) { try { await r.arrayBuffer(); } catch (e) {} return; }
  const reader=r.body.getReader();
  let idle=null;
  const arm=()=>{ clearTimeout(idle); idle=setTimeout(()=>{ try { reader.cancel(); } catch (e) {} }, idleMs||20000); };
  arm();
  try { for (;;) { const {done}=await reader.read(); if (done) break; arm(); } }
  catch (e) {}
  finally { clearTimeout(idle); }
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
  // v1.0: finestra fresca per chiave allineata alla cadence del pump (2.5s):
  // il pump e' l'unico che fetcha, il poll del player e' sempre un hit.
  const FRESHWIN=/^vavoo/.test(key)?VAVOO_PL_FRESH_MS:(/^daddy/.test(key)?DADDY_PL_FRESH_MS:PLAYLIST_FRESH_MS);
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
    // v2.2: JOIN CON ATTESA 20s (era 1.2s). Il joiner e' quasi sempre il /seg
    // del PLAYER e il volo in corso e' il WARM del pump: il warm sta GIA'
    // pagando il TTFB del CDN sunshine (8-21s). Con 1.2s il player mollava il
    // join e partiva con una SECONDA fetch freddissima (12-21s netti + un
    // altro colpo al CDN). Ora il player aspetta il warm: quando finisce, il
    // suo fn() trova il pezzo nella LRU memoria e serve in ~0ms. Un warm in
    // corso NON puo' durare piu' del timeout del segmento: l'attesa e' sempre
    // <= del tempo di una fetch propria. Se il warm fallisce, fn() parte per
    // conto suo (comportamento di prima).
    return withTimeout(e.p,20000,'join-warm').then(()=>fn(),()=>fn());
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
  // v2.2: prima la LRU IN MEMORIA (velocissima, vale anche senza Cache API):
  // il pezzo scaldato dal pump viene servito al player in ~0ms invece di
  // tornare al CDN freddo (TTFB sunshine 12-21s = il blocco 'ogni 3x2').
  if (!range && !skipApi && !skipForFreeze && !(opts&&opts.skipMem)) {
    try {
      const m=segMemGet(key);
      if (m) { segStat.memHits=(segStat.memHits||0)+1;
        return { resp:new Response(m.buf,{status:200,headers:{
          'content-type':m.ct||'video/mp2t','content-length':String(m.buf.byteLength),
          'cache-control':'no-cache, no-store, must-revalidate','pragma':'no-cache','expires':'0',
          'access-control-allow-origin':'*'}}), fromCache:'mem', buf:m.buf };
      }
    } catch (e) {}
  }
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
  // v1.2: timeout sul CORPO oltre che sugli header (un 200 appeso non
  // incatena piu' il worker: abort idle e retry veloce dal chiamante).
  try { r=await fetchTBody(target,{headers:h,cf:cfOpt},to,Math.max(10000,to)); }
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
    // v17.0 STREAMING per il PLAYER (primo byte subito). v2.2: il WARM invece
    // porta il pezzo in cache: i pezzi <=12MB finiscono nella LRU di memoria
    // (e <=2MB anche in Cache API); i GROSSI (o quelli oltre il tetto) vengono
    // DRENATI a chunk: il corpo letto fino in fondo completa la voce nella
    // cache tier CF (prima, non leggendolo, la cache non si riempiva MAI).
    // Il costo CPU e' un reader loop (nessun parse, nessuna copia in JS).
    let wantBuffer = (opts&&opts.mustBuffer) || (clh && clh<=STREAM_SEGS_MIN);
    if (clh && clh>SEGMEM_MAX_PIECE) wantBuffer=false;
    if (!wantBuffer) {
      if (opts&&opts.mustBuffer) { try { await drainBody(r, Math.max(20000,(to||7000)+15000)); } catch (e) {} }
      segStat.bigStream++;
      return { resp:r, fromCache:'stream' };
    }
    try {
      const buf=await r.arrayBuffer();
      segStat.buffered++;
      segMemSet(key,buf,ct||'video/mp2t');   // v2.2: LRU memoria (warm: /seg istantaneo)
      if (SEGCACHE&&!skipCf&&!skipForFreeze&&buf.byteLength<=STREAM_SEGS_MIN) {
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
  provNote(prov,true);   // v2.4: playlist emessa = provider VIVO (ordine fallback + sonda)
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
  // v2.15: per vavoo il MEDIA-SEQUENCE e' un contatore (avanza di 1 a
  // segmento, ~12s) e NON un epoch: il lag si misura solo dal PDT, se c'e'.
  // Prima veniva stimato un ritardo falso di ore -> vavoo dichiarata morta.
  if (!p.isMaster) noteSrcLag(slug+'|'+prov, prov==='vavoo' ? srcLagOf(p) : epochLagOf(p));
  let out=rewriteAny(txt,baseUrl,Object.assign({},ctx,{stateKey:slug+'|'+prov}));
  // v12.3: niente warm/prefetch/probe bg per s4u: ogni playlist generava 3-4
  // richieste segmento verso sports4u che alimentavano il blocco anti-burst.
  // Il player passa da /seg (cache 120s + single-flight), il warm e' spreco.
  if (published.length && prov!=='s4u') {
    // v1.2: WARM LEGGERO per i refresh del pump (ctx.refresh/quick). Il primo
    // serve a freddo prepara tutta la finestra + catena + probe (zap veloce);
    // i tick del pump scaldano SOLO l'ultimo pezzo pubblicato + 1 previsto:
    // le 6 subrequest per tick diventano 1-2 e il pump vive tutta la vita
    // dell'evento invece di bruciare il budget in 3-4 tick (misurato 20/12:
    // budget esaurito -> pump morto a meta' -> poll in linea lenti = blocchi).
    // v1.7: anti-zapping RIMOSSO (v. header): in isolate condivisi zapActive era
    // sempre attivo e indeboliva il warm = blocchi. Warm leggero SOLO per tick
    // pump/quick, pieno a freddo.
    const light=!!(ctx&&(ctx.refresh||ctx.quick));
    if (light) {
      // v2.26: tick del pump = scalda SOLO l'ultimo pezzo pubblicato.
      try {
        if (subFree(12)) bg(() => warmSeg(absSegUrl(published[published.length-1].url,baseUrl),ctx));
      } catch (e) {}
    } else {
    // v1.0: si preparano i pezzi pubblicati (quelli che il player chiede per
    // partire) e, per vavoo, anche i 2 SUCCESSIVI previsti: il suo CDN
    // sunshine impiega 8-12s sul primo byte, il warm anticipa il bordo.
    const toWarm = published.slice(-2);   // v2.26: ultimi 2 pezzi (era tutta la finestra)
    // v10.46: awaitFirst sync RIMOSSO (attendeva il primo pezzo a OGNI serve,
    // anche sui refresh = scatti). v1.7: ripristinato SOLO qui (ramo primo
    // serve a freddo: i tick del pump/emergency passano dal ramo light), con
    // TETTO 2s. v2.2: si attende il pezzo a cui punta EXT-X-START = il 2o
    // DALLA FINE (era l'ultimo: con START a -2 segmenti il player scarica
    // PRIMA il penultimo). Se e' gia' caldo (LRU memoria/Cache API) l'attesa
    // e' zero (v. warmSeg); se la fetch e' lenta la playlist parte comunque
    // dopo 2s e il player aggancia il warm in single-flight (join 20s, v2.2):
    // niente schermata 'Caricamento...' a inizio canale, costo max 2s una
    // volta sola per canale freddo.
    try {
      const startPiece=toWarm.length>=2?toWarm[toWarm.length-2]:toWarm[toWarm.length-1];
      await Promise.race([
        warmSeg(absSegUrl(startPiece.url,baseUrl),ctx).catch(()=>{}),
        new Promise(r=>setTimeout(r,2000))
      ]); } catch (e) {}
    // v2.28: in BACKGROUND si scalda SOLO l'ultimo pezzo (quello che il player
    // chiede dopo). Prima partivano anche il pezzo previsto e il secondo warm:
    // 3-4 fetch in piu' proprio mentre il player aspetta il primo segmento.
    try { const lastP=published[published.length-1]; if (lastP && lastP!==toWarm[0]) bg(() => warmSeg(absSegUrl(lastP.url,baseUrl),ctx)); } catch (e) {}
    try { bg(() => probeH265(slug,prov,absSegUrl(published[published.length-1].url,baseUrl),ctx)); } catch (e) {}
    }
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
  // v1.0: s4u in plCache ANCHE (era escluso): il serve e' governato dalle
  // finestre SWR del provider (s4u: fresco 6s, grazia 25s) e i ticket vivono
  // 150s, molto oltre la grazia. Se un biglietto muore, /seg lo rinnova
  // in-request e l'invalidazione su 404 segmento resta attiva.
  // v2.31: il formato classico rinnova il blocco del canale (vavoo/daddy)
  if (prov==='vavoo'||prov==='daddy') { try { const f0=await fmtLockGet(ck); await fmtLockSet(ck, f0||'C'); } catch (e) {} }
  // v2.32: mai una finestra piu' vecchia di quella gia' servita (condivisa)
  try { out=await monoServe(ck,out,prov); } catch (e) {}
  plCacheSet(ck,out);
  // v2.3: serve riuscito = fonte VIVA: pulisce l'eventuale memo 'fonte morta'
  // (self-heal: vale anche per i tick del pump in bg, non solo per il poll).
  if (srcDeadMap.has(slug+'|'+prov)) srcDeadMap.delete(slug+'|'+prov);
  if (ctx&&ctx.winKey) lastWin.set(ctx.winKey,{prov,t:Date.now()});
  try { await plApiPut(ck,out); } catch (e) {}   // v1.9: copia Cache API attesa in linea (v. bridgeServe)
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
// v1.2: memo dei warm COMPLETATI di recente. Il pump riscaldava lo stesso
// pezzo a ogni tick (2.5s): spendeva 1 subrequest anche quando il pezzo era
// gia' in Cache API da 120s. Se il warm e' finito <45s fa non si rifà.
const warmSeen = new Map();
async function warmSeg(abs,ctx,force) {
  if (!abs) return;
  const wT=warmSeen.get(abs);
  if (!force && wT && Date.now()-wT<45000) return;
  // v2.2: pezzo GIA' caldo (LRU memoria o Cache API)? Nessuna fetch: il
  // primo serve che attende il warm dell'ultimo pezzo (tetto 2s) non brucia
  // nemmeno un millisecondo quando il pezzo e' gia' nell'isolate.
  const wKey=segCacheKey(abs);
  if (!force) {
    if (segMemGet(wKey)) { warmSeen.set(abs,Date.now()); return; }
    if (SEGCACHE) { try { const hit=await SEGCACHE.match(wKey); if (hit) { warmSeen.set(abs,Date.now()); return; } } catch (e) {} }
  }
  if (!force && !subFree(1)) return;
  subSpend(1);
  const ref=(ctx&&ctx.ref)||'https://thedaddy.li/';
  const ch=(ctx&&ctx.ch)||'', prov=(ctx&&ctx.prov)||'';
  const h=getBrowserHeaders(ref,ch+'|'+prov);
  const o=ctx&&ctx.origin; if (o) h['Origin']=o;
  try {
    // v17: il warm e' l'unico posto dove conviene BUFFERARE (riempie la Cache
    // API). v2.2: buffer anche in LRU memoria (fino a 12MB) o DRAIN a chunk
    // per i giganti: la cache si riempie DAVVERO (prima no = blocchi '3x2').
    const opt={ch,prov,timeoutMs:segTimeoutFor(prov),mustBuffer:true};
    if (prov==='s4u') opt.skipCfCache=true;  // v13.6: stessa strada della playlist
    await withSegSingleFlight(wKey+'|r1',
      () => fetchSegmentWithCache(abs,h,null,opt)).then(
        () => { warmSeen.set(abs,Date.now()); if (warmSeen.size>400) warmSeen.delete(warmSeen.keys().next().value); },
        () => {});
  } catch (e) {}
}

// --- HEARTBEAT / WARM ------------------------------------------------------
const HEARTBEAT_MS=5*60*1000;
let lastHeartbeat=0;
function heartbeat() {
  const now = Date.now();
  if (now-lastHeartbeat<HEARTBEAT_MS) return;
  lastHeartbeat=now;
  // v14.1: niente warmNext qui: la raffica in background rallentava l'avvio
  // dei canali nella stessa invocazione.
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
async function preWarmProv(p,c,env) {
  if (!subFree(6)) return;
  subSpend(4); try {
    if (p==='ntv'&&c.ntv) {
      // v2.3: prewarm COMPLETO: token + playlist + warm degli ultimi 2 pezzi.
      // Il /live che arriva 0.3-1s dopo trova TUTTO in single-flight/cache e il
      // primo segmento e' gia' caldo nella LRU: avvio del canale quasi zero.
      const tk=await ntvToken(c.ntv,c.slug);
      try {
        const txt=await fetchUpstreamPl('ntv|'+c.ntv,tk.m3u8,getBrowserHeaders(tk.ref,c.slug+'|ntv'),8000);
        const segs=String(txt).split(/\r?\n/).filter(l=>l&&!l.startsWith('#'));
        const wctx={ch:c.slug,prov:'ntv',ref:tk.ref,origin:''};
        for (const su of segs.slice(-2)) { try { const abs=su.startsWith('http')?su:new URL(su,tk.m3u8).href; bg(()=>warmSeg(abs,wctx)); } catch (e) {} }
      } catch (e) {}
    }
    else if (p==='vavoo'&&(c.vv||c.vavoo||c.vid6||c.vid7)) {
      // v2.3: anche qui prewarm COMPLETO (resolve + playlist + warm 2 pezzi):
      // sui backend vavoo con pezzi enormi (rai-1: 16MB) e CDN lento il warm
      // parte ~3s prima = il primo frame arriva prima (il resto e' fisica
      // dell'upstream: 12-21s documentati per pezzo a freddo).
      const vu=await vavooResolveDual(c.slug,c.vavoo,c.vid6,c.vid7,c.vv);
      if (vu) {
        try {
          const txt=await fetchUpstreamPl('vavoo|'+c.slug,vu,vavooHeaders({'User-Agent':'VAVOO/1.0'}),10000);
          if (txt&&txt.indexOf('#EXTM3U')>=0) {
            const segs=String(txt).split(/\r?\n/).filter(l=>l&&!l.startsWith('#'));
            const wctx={ch:c.slug,prov:'vavoo',ref:'https://vavoo.to/',origin:'https://vavoo.to'};
            for (const su of segs.slice(-2)) { try { const abs=su.startsWith('http')?su:new URL(su,vu).href; bg(()=>warmSeg(abs,wctx)); } catch (e) {} }
          }
        } catch (e) {}
      }
    }
    else if (p==='daddy'&&c.daddy) {
      // v2.5: prewarm via PONTE (se configurato): playlist + warm DIRETTO dei
      // 2 ultimi pezzi sull'edge CDN (i seg ?seg= del ponte sono sfidati dalla
      // challenge CF di hostless: si estrae l'URL edge e si scalda quello, col
      // Referer giusto). Senza ponte resta la catena diretta (memo v2.5).
      const daddBridges=daddyBridgePool(env);
      const bridgeTok=(env&&env.BRIDGE_TOKEN)?('&k='+encodeURIComponent(env.BRIDGE_TOKEN)):'';
      let done=false;
      for (const base of daddBridges) {
        if (bridgeCooling(base)) continue;
        try {
          const txt=await bridgePlaylistSwr(base,'p=daddy&ch='+encodeURIComponent(c.daddy)+bridgeTok,uaFor(c.slug+'|daddy'),25000,'ponte|daddy|'+c.daddy);
          bridgeNote(base,true);
          const segs=String(txt).split(/\r?\n/).filter(l=>l&&!l.startsWith('#'));
          for (const sl of segs.slice(-2)) {
            try {
              let abs=null, ref='https://chaosdie.net/';
              if (sl.indexOf('seg=')>=0) {
                try { const bu=new URL(sl); const su2=bu.searchParams.get('seg'); const r2=bu.searchParams.get('r'); if (su2&&/^https?:/i.test(su2)) { abs=su2; if (r2) ref=r2; } } catch (eB) {}
              }
              if (!abs&&/^https?:/i.test(sl)) abs=sl;
              if (abs) { const wctx={ch:c.slug,prov:'daddy',ref,origin:''}; bg(()=>warmSeg(abs,wctx)); }
            } catch (e) {}
          }
          done=true; break;
        } catch (e) { if (!(e&&e.ponteAlive)) bridgeNote(base,false); else { done=true; break; } }
      }
      if (done) return;
      // v2.3: prewarm COMPLETO (resolve + playlist + warm 2 pezzi, v. ntv).
      const du=await daddyResolve(c.daddy,c.slug);
      if (du&&/\.m3u8/i.test(du)) {
        const dr=daddyRefOf(c.daddy);
        try {
          const txt=await fetchUpstreamPl('daddy|'+c.daddy,du,getBrowserHeaders(dr.ref,c.slug+'|daddy'),8000);
          if (txt&&txt.indexOf('#EXTM3U')>=0) {
            const segs=String(txt).split(/\r?\n/).filter(l=>l&&!l.startsWith('#'));
            const wctx={ch:c.slug,prov:'daddy',ref:dr.ref,origin:dr.origin};
            for (const su of segs.slice(-2)) { try { const abs=su.startsWith('http')?su:new URL(su,du).href; bg(()=>warmSeg(abs,wctx)); } catch (e) {} }
          }
        } catch (e) {}
      }
    }
  } catch (e) {}
}

// --- PROVIDER NTV ----------------------------------------------------------
const NTV_API='https://chat.cfbu247.sbs/api/resolve-dlstream/';
const ntvApiFlight = new Map();   // v14.14: id -> promessa in corso (niente doppie chiamate)
async function ntvToken(id,slug) {
  const now=Date.now()/1000;
  const c=tokenCache.get(id);
  // v2.3: il token si serve FINCHE' vive (>=45s) e si rinnova in BACKGROUND
  // quando resta <15min di vita. Prima, tra 60s e 15min, OGNI poll rifaceva
  // la chiamata API IN LINEA (fino a 10s + retry): canale ntv lento all'avvio
  // e micro-blocchi ogni ~15min durante la visione. Cold start senza cache:
  // resolve in linea (serve per partire).
  if (c && c.exp-now>45) {
    if (c.exp-now<=NTV_REFRESH_MARGIN && !ntvApiFlight.has(id))
      bg(() => ntvTokenRefresh(id,slug).catch(()=>{}));
    return c;
  }
  // v2.5: in pausa switch-ban si serve anche un token appena scaduto (max
  // 10'): la playlist che non risponde si auto-ripara al giro dopo, ma il
  // canale non muore in linea per un ban temporaneo dell'API.
  if (Date.now()<ntvApiPauseUntil && c && c.exp-now>-600) return c;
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
// failed"). Prima si arrendeva al primo errore. v2.3: 2 tentativi (era 3:
// il terzo portava il caso morto a ~33s contro il tetto del provider di 28s
// = attesa inutile) con pausa 900ms e messaggio chiaro nel 503.
// v2.5: BAN SWITCH NTV + GATE CONCORRENZA. L'API conta gli switch canale per
// IP e banna ('too many channel switches', verificato 25/12: burst di 6
// resolve paralleli = 2x502 + ban sull'IP) e sotto carico risponde 502
// 'stream resolve failed'. (a) Al primo 'too many channel switches' (in body
// o in errore) si mette l'API in pausa 75s per isolate: niente retry che
// allungherebbero il ban, i token in cache continuano a servire; (b) max 2
// API NTV contemporanee per isolate (le altre in coda FIFO): i burst di token
// (player + prewarm + cron sovrapposti) erano autoinflitti.
let ntvApiPauseUntil = 0;
let ntvApiActive = 0; const ntvApiWaiters = [];
function ntvApiRelease() { const w = ntvApiWaiters.shift(); if (w) w(); else ntvApiActive = Math.max(0, ntvApiActive - 1); }
async function ntvApiSlot() { if (ntvApiActive < 2) { ntvApiActive++; return; } await new Promise(res => ntvApiWaiters.push(res)); }
function ntvApiNoteBan(msg) {
  if (/too many channel switch/i.test(String(msg || ''))) {
    ntvApiPauseUntil = Date.now() + 75000;
    log('NTV API switch-ban: pausa 75s (i token in cache continuano a servire)');
    return true;
  }
  return false;
}
async function ntvApiCall(id,slug,now) {
  if (Date.now() < ntvApiPauseUntil) throw new Error('ntv api in pausa switch-ban (' + Math.ceil((ntvApiPauseUntil - Date.now()) / 1000) + 's): token in cache se presenti');
  await ntvApiSlot();
  let lastErr = null;
  try {
  for (let a = 0; a < 2; a++) {
    if (a) await new Promise(r => setTimeout(r, 900));
    ntvStats.resolve++;
    let r = null;
    try {
      r = await fetchT(NTV_API+id,{headers:getBrowserHeaders('https://tvnow247.today/',(slug||'')+'|ntv')},8000);  // v2.3: 10s->8s
    } catch (e) { lastErr = e; continue; }
    if (!r.ok) {
      const body = await r.text().catch(() => '');
      let msg = ''; try { msg = (JSON.parse(body)||{}).error || ''; } catch (e) {}
      if (r.status===401 || r.status===403) {
        if (ntvApiNoteBan(msg)) { ntvStats.err++; throw new Error('ntv api switch-ban (pausa 75s)'); }
        ntvStats.err++; throw new Error('ntv transient '+r.status);
      }
      lastErr = new Error('ntv api '+r.status+(msg?' ('+msg+')':''));
      if (r.status===429 || r.status>=500) {
        if (ntvApiNoteBan(msg)) { ntvStats.err++; throw new Error('ntv api switch-ban (pausa 75s)'); }
        ntvStats.err++; continue;
      }
      ntvStats.err++; cbRecordFail(slug,'ntv'); throw lastErr;
    }
    const j=await r.json().catch(() => null);
    let m3u8=j&&(j.m3u8||j.proxyPlaylistUrl||j.proxyPlayerUrl);
    // v2.22: l'API NTV ora risponde con un JSON che rimanda a se stessa
    // (?src=stream&b2fb=1) e solo al giro dopo da' la playlist chunk: si
    // seguono fino a 2 rimandi (stesso IP del worker).
    if (m3u8 && /chat\.cfbu247\.sbs\/api\/resolve-dlstream/i.test(String(m3u8))) {
      for (let hop=0; hop<2; hop++) {
        try {
          const r2=await fetchT(String(m3u8),{headers:getBrowserHeaders('https://tvnow247.today/',(slug||'')+'|ntv')},8000);
          const j2=r2.ok?await r2.json().catch(()=>null):null;
          const m2=j2&&(j2.m3u8||j2.proxyPlaylistUrl||j2.proxyPlayerUrl);
          if (!m2||String(m2)===String(m3u8)) { m3u8=null; break; }
          m3u8=m2; if (j2.referer) j.referer=j2.referer;
        } catch (e) { m3u8=null; break; }
        if (!/chat\.cfbu247\.sbs\/api\/resolve-dlstream/i.test(String(m3u8))) break;
      }
    }
    if (!m3u8) {
      // v2.5: 200 con error in body (forma reale del ban switch, test 25/12)
      if (ntvApiNoteBan(j && j.error)) { ntvStats.err++; throw new Error('ntv api switch-ban (pausa 75s)'); }
      lastErr = new Error('ntv senza m3u8'+(j&&j.error?' ('+j.error+')':'')); continue;
    }
    let exp=+(String(m3u8).match(/[?&]e=(\d+)/)||[])[1]||(now+3600);
    if (exp-now < 120) exp = now + 120;
    const entry={m3u8,exp,ref:(j&&j.referer)||'https://tvnow247.today/'};
    tokenCache.set(id,entry); cbClear(slug,'ntv');
    return entry;
  }
  ntvStats.err++;
  if (lastErr) throw lastErr;
  throw new Error('ntv api errore');
  } finally { ntvApiRelease(); }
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
  // v2.22: la fonte NTV ora restituisce un segnaposto (playlist di GIF TikTok,
  // 512x4568): non e' video. Meglio un 503 chiaro che un flusso senza frame.
  try {
    const pp=parseMediaPl(txt);
    if (pp.segs && pp.segs.some(s=>/tiktokcdn|\.image(\?|$)/i.test(String(s.url)))) {
      tokenCache.delete(id);
      throw new Error('ntv: playlist segnaposto GIF (fonte NTV KO)');
    }
  } catch (e) {
    if (e && /segnaposto GIF/.test(String(e.message))) throw e;
  }
  return { txt, ref:tk.ref, base:tk.m3u8 };
}

// --- PROVIDER DADDY --------------------------------------------------------
// v2.3: BUDGET PER CATENA (fb = {n:0}). Il contatore globale DADDY_FETCHES
// era condiviso da TUTTE le catene dell'invocazione (resolve inline + keepalive
// bg di altri canali): il keepalive faceva salire il contatore e il resolve
// del canale richiesto moriva subito al gate = 'daddy non parte proprio'.
// Ogni catena ha il suo briciolo (DADDY_CHAIN_MAX); il tetto dell'invocazione
// resta SUB_BUDGET (limite Cloudflare 50 subrequest).
function fetchD(url,opt,ms,fb) {
  if (SUB_BUDGET < 10) throw new Error('daddy: budget subrequest esaurito');
  if (fb) {
    if (fb.n >= DADDY_CHAIN_MAX) throw new Error('daddy: budget catena esaurito');
    fb.n++;
  }
  SUB_BUDGET = Math.max(0, SUB_BUDGET - 1);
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
async function daddyCastResolve(id, slug, fb, probe) {
  const sk2 = (slug || id || '') + '|daddy';
  const cf = daddyCf();
  const t0 = Date.now();
  // v2.5: catena diretta memoizzata morta (embed 403 = blocco IP, 25/12):
  // salto tutto (0ms) e lascio a una sonda bg (1/min) il compito di riaprire.
  if (!probe && daddyChainDead()) {
    const pnow = Date.now();
    if (pnow - daddyChainProbeAt > 60000) {
      daddyChainProbeAt = pnow;
      try {
        bg(async () => {
          try {
            const r = await daddyCastResolve(id, slug, { n: 0 }, true);
            if (r) { daddyChainDeadUntil = 0; log('daddy: sonda bg OK, catena diretta riaperta'); }
          } catch (e) {}
        });
      } catch (e2) {}
    }
    return null;
  }
  let embed403 = 0;
  for (const base of DADDY_WATCH_BASES) {
    try {
      if (fb.n >= DADDY_CHAIN_MAX - 3) break;
      const wr = await fetchD(base + '/watch.php?id=' + id, { headers: getNavHeaders(base + '/', sk2), cf }, 8000, fb);
      if (!wr.ok) { log('daddy cast watch HTTP ' + wr.status + ' su ' + base); continue; }
      const origin = dlhdOriginOf(wr.url || (base + '/')) || base;
      const wh = dlhdCleanHtml(await wr.text());
      let castUrl = null;
      for (const m of wh.matchAll(/data-url=["']([^"']+)["']/gi)) {
        if (/\/cast\/stream-\d+\.php/i.test(m[1])) { castUrl = dlhdAbsUrl(m[1], origin + '/'); break; }
      }
      if (!castUrl) castUrl = origin + '/cast/stream-' + id + '.php';
      const cr = await fetchD(castUrl, { headers: getNavHeaders(base + '/', sk2), cf }, 8000, fb);
      if (!cr.ok) { log('daddy cast pagina HTTP ' + cr.status); continue; }
      const ch = await cr.text();
      const frames = dlhdIframes(ch);
      let iu = frames.length ? dlhdAbsUrl(frames[0].src, cr.url || castUrl) : '';
      if (!iu) { const im = ch.match(/<iframe[^>]+src=["']([^"']+)["']/i); if (im) iu = dlhdAbsUrl(im[1], cr.url || castUrl); }
      if (!/^https?:/i.test(iu)) { log('daddy cast: nessun iframe player 2'); continue; }
      if (fb.n >= DADDY_CHAIN_MAX - 1) break;
      const fr = await fetchD(iu, { headers: getNavHeaders(cr.url || castUrl, sk2), cf }, 8000, fb);
      if (!fr.ok) { if (fr.status === 403) embed403++; log('daddy cast embed HTTP ' + fr.status + ' su ' + dlhdOriginOf(iu)); continue; }
      const fh = await fr.text();
      const em = fh.match(/window\._econfig\s*=\s*["']([^"']+)["']/);
      if (!em) { log('daddy cast: _econfig assente su ' + dlhdOriginOf(iu)); continue; }
      const u = econfigDecode(em[1]);
      if (!u || !/^https?:\/\//i.test(u)) { log('daddy cast: stream_url non decodificato'); continue; }
      const refOrigin = dlhdOriginOf(iu);
      const ref = refOrigin + '/';
      // v2.4: EDGE ROUND-ROBIN DENTRO LA CATENA. L'_econfig cambia a ogni
      // fetch dell'iframe e certi edge CDN rifiutano SEMPRE (403: es. e8975o,
      // mentre 8z09jo serve, test 25/12). Prima: un edge sfortunato = catena
      // buttata e si cambiava BASE (4 fetch daccapo). Ora al 403 si ri-chiede
      // SOLO l'iframe (nuovo _econfig = edge nuovo) fino a 3 draw per base;
      // gli edge KO finiscono in memo 10min e si saltano subito.
      let winUrl = null;
      for (let draw = 0; draw < 3 && !winUrl; draw++) {
        let eu = u;   // draw 0: _econfig dell'iframe gia' in mano
        if (draw > 0) {
          try {
            const fr2 = await fetchD(iu, { headers: getNavHeaders(cr.url || castUrl, sk2), cf }, 8000, fb);
            if (!fr2.ok) break;
            const em2 = (await fr2.text()).match(/window\._econfig\s*=\s*["']([^"']+)["']/);
            if (!em2) break;
            const u2 = econfigDecode(em2[1]);
            if (!u2 || !/^https?:\/\//i.test(u2)) break;
            eu = u2;
          } catch (eD2) { break; }
        }
        if (daddyEdgeBad(eu)) { log('daddy cast edge noto KO, salto ' + dlhdOriginOf(eu)); continue; }
        daddyNoteCastHost(eu);
        let vr = null;
        try { vr = await fetchD(eu, { headers: getBrowserHeaders(ref, sk2), cf }, 8000, fb); } catch (eV) { vr = null; }
        const vt = vr && vr.ok ? await vr.text().catch(() => '') : '';
        if (vt.includes('#EXTM3U')) { winUrl = eu; break; }
        if (vr && vr.status === 403) {
          daddyNoteEdgeBad(eu);
          log('daddy cast playlist 403 su ' + dlhdOriginOf(eu) + ': ri-draw edge (' + (draw + 1) + '/3)');
          continue;   // 403 = QUESTO edge rifiuta: edge nuovo allo stesso iframe
        }
        log('daddy cast playlist HTTP ' + (vr ? vr.status : 'err') + ' su ' + dlhdOriginOf(eu));
        break;   // 5xx/timeout: non e' l'edge, cambia BASE
      }
      if (!winUrl) continue;
      daddyChainDeadUntil = 0;   // v2.5: la catena FUNZIONA: memo pulita
      log('daddy cast ' + id + ' OK (player 2, ' + refOrigin + ')');
      return { url: winUrl, ref, origin: refOrigin, idx: 1, ms: Date.now() - t0 };
    } catch (e) { log('daddy cast err: ' + (e && e.message)); }
  }
  // v2.5: fallita con embed 403 = blocco IP verso il player 2 (deterministico,
  // non sfortuna): memo 3' + sonda bg. Gli altri KO restano gestiti dalla memo
  // fonte-morta per canale (45s, verdetto 'playlist KO dopo').
  if (embed403 > 0) {
    daddyChainDeadUntil = Date.now() + DADDY_CHAIN_DEAD_TTL;
    log('daddy: embed 403 x' + embed403 + ' -> catena diretta in pausa ' + (DADDY_CHAIN_DEAD_TTL / 1000) + 's (sonda bg ogni 60s)');
  }
  return null;
}

async function daddyProbe(id, slug, fb) {
  // solo PLAYER 2 (cast/_econfig): unica via Daddy.
  const cast = await daddyCastResolve(id, slug, fb);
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
// del cast per DADDY_WATCH_TTL (v2.3: 6'; il token ?s= vive ~6h ma ruota
// l'edge); il re-probe in background rinnova embed/token cosi' le richieste
// restano veloci e il token non fa in tempo a sporcarsi.
// v2.3: SINGLE-FLIGHT sul resolve a freddo (daddyFlight): chi apre /player e
// il /live che arriva 0.3-1s dopo condividono la STESSA catena (prima: due
// catene parallele = doppio carico sui domini daddy e doppio rischio WAF).
// Fix bug: 'probing' non veniva MAI resettato quando il rinnovo bg falliva:
// la voce restava 'probing=true' per sempre e il rinnovo si fermava.
const daddyFlight = new Map();   // v2.3: id -> promessa resolve in corso
async function daddyResolve(id,slug,noWatch) {
  if (!id) return null; const now=Date.now();
  const cached=daddyCache.get(id);
  if (cached&&cached.exp>now) {
    // v14.22: re-probe in background = rinnovo embed/token del player 2.
    if (!cached.probing && now-(cached.probeAt||0)>DADDY_PROBE_TTL) {
      cached.probing=true;
      try {
        bg(async()=>{
          try {
            const cands=await daddyProbe(id,slug,{n:0});
            if (cands&&cands.length) {
              const ent=daddyEntry(cands);
              daddyCache.set(id,ent);
              log('daddy '+id+' rinnovato player 2 ('+ent.ms+'ms, '+dlhdOriginOf(ent.url)+')');
            }
          } catch(e){} finally { cached.probing=false; }
        });
      } catch(e){}
    }
    return cached.url;
  }
  if (daddyFlight.has(id)) { try { return await daddyFlight.get(id); } catch (e) { return null; } }
  const p=(async()=>{
    const fb={n:0};
    const cands=await daddyProbe(id,slug,fb);
    if (!cands||!cands.length) return null;
    const ent=daddyEntry(cands);
    if (daddyCache.size>MAX_DADDY_CACHE) {
      const ks=Array.from(daddyCache.keys());
      for (let i=0;i<ks.length-MAX_DADDY_CACHE;i++) daddyCache.delete(ks[i]);
    }
    daddyCache.set(id,ent);
    log('daddy '+id+' risolto player 2 ('+ent.ms+'ms, '+dlhdOriginOf(ent.url)+')');
    return ent.url;
  })();
  daddyFlight.set(id,p);
  try { return await p; } finally { daddyFlight.delete(id); }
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

// --- PROVIDER PARTITE.CC "pc" (streamhostingcdn.top) (v2.23) --------------
// Catena verificata il 30/12/2026 (senza browser, solo HTTP):
//   1) GET https://prohostmedia.top/embed/player?config=<uuid> con Referer
//      https://www.partite-diretta.cc/ -> HTML con
//      <script id="__ARK_AUTH__">{"parent_proof":"<JWT>"}</script> (vive 6h).
//      Senza quel Referer (o con altri) la pagina risponde 403.
//   2) POST https://panel.streamhostingcdn.top/api/auth/get-stream-token
//      Authorization: Bearer <parent_proof>, Origin: https://prohostmedia.top,
//      body {"stream_id":N} -> {token, exp (~15 min), refresh_in, r:"p7"}.
//      Senza Origin: 403 "Origin not authorized".
//   3) GET https://p{r}.streamhostingcdn.top/stream/N/index.m3u8?token=&exp=&ark_r=
//      -> playlist HLS (TS). I segmenti vogliono Referer
//      https://prohostmedia.top/ (o partite-diretta.cc): il /seg lo mette.
// La stessa parent_proof vale per tutti gli stream; il token e' per stream.
const PC_PANEL = 'https://panel.streamhostingcdn.top';
const PC_EMBED = 'https://prohostmedia.top/embed/player?config=818e0c3e-ac70-462c-9c54-4510bf0b926d';
const PC_REF = 'https://prohostmedia.top/';
const PC_PARENT_REF = 'https://www.partite-diretta.cc/';
const PC_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36';
let pcProof = null;             // { proof, exp(ms) }
let pcProofFlight = null;       // single-flight embed
const pcTokCache = new Map();   // streamId -> { token, exp(s), r }
const pcTokFlight = new Map();  // streamId -> Promise
async function pcProofGet() {
  if (pcProof && pcProof.exp - Date.now() > 5*60*1000) return pcProof.proof;
  if (pcProofFlight) return pcProofFlight;
  pcProofFlight = (async () => {
    const r = await fetchT(PC_EMBED, { headers: { 'User-Agent': PC_UA, 'Accept': 'text/html,application/xhtml+xml,*/*;q=0.8', 'Accept-Language': 'it-IT,it;q=0.9', 'Referer': PC_PARENT_REF }, cf: { cacheTtl: 0, cacheEverything: false }, redirect: 'follow' }, 10000);
    if (!r.ok) throw new Error('pc embed HTTP ' + r.status);
    const html = await r.text();
    const m = html.match(/"parent_proof"\s*:\s*"([^"]+)"/);
    if (!m) throw new Error('pc parent_proof assente');
    let exp = Date.now() + 30*60*1000;
    try {
      const b64 = m[1].split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      const pl = JSON.parse(atob(b64 + '==='.slice((b64.length + 3) % 4)));
      if (pl && pl.exp) exp = pl.exp * 1000;
    } catch (e) {}
    pcProof = { proof: m[1], exp };
    return m[1];
  })().finally(() => { pcProofFlight = null; });
  return pcProofFlight;
}
async function pcToken(id, force) {
  const k = String(id);
  const c0 = pcTokCache.get(k);
  if (!force && c0 && c0.exp - 30 > Math.floor(Date.now()/1000)) return c0;
  if (pcTokFlight.has(k)) return pcTokFlight.get(k);
  const p = (async () => {
    for (let t = 0; t < 2; t++) {
      const proof = await pcProofGet();
      const r = await fetchT(PC_PANEL + '/api/auth/get-stream-token', {
        method: 'POST',
        headers: { 'User-Agent': PC_UA, 'Content-Type': 'application/json', 'Accept': '*/*', 'Origin': 'https://prohostmedia.top', 'Referer': PC_REF, 'Authorization': 'Bearer ' + proof },
        body: JSON.stringify({ stream_id: /^\d+$/.test(k) ? Number(k) : k }),
        cf: { cacheTtl: 0, cacheEverything: false }, redirect: 'follow' }, 10000);
      if (r.status === 401 || r.status === 403) { pcProof = null; continue; }   // proof scaduta/rifiutata: rifai l'embed
      if (!r.ok) throw new Error('pc token HTTP ' + r.status);
      const j = await r.json();
      if (!j || !j.token || !j.exp) throw new Error('pc token vuoto');
      const ent = { token: String(j.token), exp: Number(j.exp) || 0, r: String(j.r || 'p7') };
      pcTokCache.set(k, ent);
      if (pcTokCache.size > 120) pcTokCache.delete(pcTokCache.keys().next().value);
      return ent;
    }
    throw new Error('pc token rifiutato (proof)');
  })().finally(() => pcTokFlight.delete(k));
  pcTokFlight.set(k, p);
  return p;
}
function pcPlUrl(id, tk) {
  return 'https://' + (tk.r || 'p7') + '.streamhostingcdn.top/stream/' + id + '/index.m3u8?token=' + encodeURIComponent(tk.token) + '&exp=' + tk.exp + '&ark_r=' + (tk.r || 'p7');
}
function pcHeaders() {
  return { 'User-Agent': PC_UA, 'Accept': '*/*', 'Accept-Language': 'it-IT,it;q=0.9,en;q=0.8', 'Referer': PC_REF, 'Origin': PC_REF };
}
async function pcPlaylist(id, slug) {
  let tk = await pcToken(id);
  let url = pcPlUrl(id, tk);
  let r = await fetchT(url, { headers: pcHeaders(), cf: { cacheTtl: 0, cacheEverything: false }, redirect: 'follow' }, 8000);
  if (r.status === 401 || r.status === 403 || r.status === 404 || r.status === 410) {
    tk = await pcToken(id, true);   // token scaduto/ruotato: rifai e riprova una volta
    url = pcPlUrl(id, tk);
    r = await fetchT(url, { headers: pcHeaders(), cf: { cacheTtl: 0, cacheEverything: false }, redirect: 'follow' }, 8000);
  }
  if (!r.ok) throw new Error('pc playlist HTTP ' + r.status);
  const txt = await r.text();
  if (txt.indexOf('#EXTM3U') < 0) throw new Error('pc playlist non HLS');
  return { txt, url, ref: PC_REF, origin: 'https://prohostmedia.top' };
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
// v1.0: SPORTS4U VA SOLO VIA PONTE. Test 20/12/2026: il gate
// /api/gate/challenge risponde 403 'Not available from here' da ogni IP
// datacenter (l'egress Cloudflare del worker incluso): la catena DIRETTA non
// e' praticabile dal worker. L'IP del ponte Hostless supera il gate (testato:
// playlist s4u dal ponte OK). La catena diretta resta solo come ultima
// spiaggia per canali senza alternative. Se sports4u banna l'IP del ponte
// ('feed Sports4U HTTP 403') il memo dura 90s (era 10 min: il ban flappa,
// oggi il ponte funziona) e il canale passa subito all'alternativa.
let s4uBridgeDeadUntil = 0;
const S4U_BRIDGE_DEAD_TTL = 90 * 1000;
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
// v2.5: PONTE DADDY DI DEFAULT. La catena diretta e' morta dagli IP Cloudflare
// (embed player 2 = 403 lento, verificato sul deploy 25/12: 3 basi KO, 16-24s
// a catena) e la variabile DADDY_BRIDGE del pannello e' andata persa dai
// deploy GitHub (prima di keep_vars=true). Il ponte v7
// (channels-bridge.hostless.app) serve ?p=daddy&ch=<id> in 1-2s; i segmenti
// vengono rimappati sul /seg del worker che va diretto all'edge CDN (v.
// daddySegsViaWorker qui sotto). env DADDY_BRIDGE: assente = questo default;
// vuota ('') = spento
function daddyBridgePool(env) { return bridgePool(env,'DADDY_BRIDGE','https://channels-bridge.hostless.app/'); }
// v2.5: SEG DADDY DIRETTI ATTRAVERSO IL WORKER. Il proxy Cloudflare davanti a
// hostless sfida con challenge JS i client non-browser sugli URL ?seg= (test
// 25/12: 403 + pagina challenge) = il player NON riuscirebbe a scaricare i
// pezzi dal ponte. Si rimappano i seg del ponte (?p=daddy&seg=<edge>&r=<ref>)
// sul /seg del worker, che va DIRETTO all'edge CDN col Referer giusto (provato
// 25/12: 200 e TS valido anche da IP datacenter; i pezzi non hanno token
// IP-affini, e' la PLAYLIST che l'edge protegge per IP). Il ponte resta solo
// per le playlist (pochi bytes, niente challenge) = sostenibile anche col
// piano free di hostless. BONUS: i seg daddy ora passano dal percorso /seg
// del worker = warm/LRU v2.2, retry, codec probe e fixer H264 v2.1 attivi.
// v2.6: propaga anche strict264 (era IL bug: il flag si perdeva qui e il
// fixer non partiva MAI sui canali daddy, che sono i piu' HEVC).
function daddySegsViaWorker(txt, origin, slug, strict264, sess) {
  try {
    if (!txt || txt.indexOf('seg=') < 0) return txt;
    const lines = String(txt).split(/\r?\n/);
    let n = 0;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (!/^https?:\/\//i.test(l) || l.indexOf('seg=') < 0) continue;
      try {
        const bu = new URL(l);
        if (bu.searchParams.get('p') !== 'daddy') continue;
        const segU = bu.searchParams.get('seg');
        const rr = bu.searchParams.get('r') || 'https://chaosdie.net/';
        if (!segU || !/^https?:/i.test(segU)) continue;
        daddyNoteCastHost(segU);   // future famiglie CDN daddy -> whitelist /seg
        lines[i] = (origin || '') + '/seg?u=' + encodeURIComponent(segU) +
                   '&ref=' + encodeURIComponent(rr) +
                   '&ch=' + encodeURIComponent(slug || '') + '&p=daddy' +
                   (strict264 ? '&strict264=1' : '') +   // v2.6: IL FLAG ARRIVA AL /seg (era perso qui: fixer mai attivato sui daddy)
                   (sess ? '&s=' + encodeURIComponent(sess) : '');   // v2.7: istanza temporanea del canale
        n++;
      } catch (e) {}
    }
    if (n) log('daddy: ' + n + ' seg rimappati dal ponte al /seg worker (diretti all\'edge CDN)');
    return lines.join('\n');
  } catch (e) { return txt; }
}
function ntvBridgePool(env) { return bridgePool(env,'NTV_BRIDGE',''); }  // v14.22: NTV via ponte a IP fisso
// v2.7: SEG NTV DIRETTI ATTRAVERSO IL WORKER. Il ponte serve la playlist ntv
// con i segmenti GIA' DIRETTI su chunk.tvnow247.today (il token nell'URL li
// autorizza): il player li scaricava da SOLO, il worker non li vedeva MAI =
// niente fixer (il flusso H265 non passava dal PC), niente warm/LRU, niente
// retry con rinnovo token. Come daddy dalla v2.5: si rimappano i seg CDN
// sugli URL /seg del worker, che li serve col Referer di ntv (e al 401/404
// rinnova il token in linea con refreshSegUrl). Il ponte resta SOLO per le
// playlist (pochi bytes) = zero switch-count in piu' per l'IP del ponte.
// BONUS: i seg ntv ora passano dal percorso /seg = warm/LRU v2.2, retry,
// codec probe e CONVERGENZA FIXER v2.7 (H265/corrotti -> PC di casa).
function ntvSegsViaWorker(txt, origin, slug, strict264, sess) {
  try {
    if (!txt || txt.indexOf('#EXTM3U') < 0) return txt;
    const lines = String(txt).split(/\r?\n/);
    let n = 0;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (!/^https?:\/\//i.test(l)) continue;
      try {
        const bu = new URL(l);
        const host = bu.hostname.toLowerCase();
        // solo i seg dei CDN ntv (tvnow247.today / cfbu247.sbs): il token è
        // nell'URL, niente IP affini (v14.22). Le playlist annesse restano.
        if (!/(^|\.)tvnow247\.today$/.test(host) && !/(^|\.)cfbu247\.sbs$/.test(host)) continue;
        if (/\.m3u8(\?|$)/i.test(bu.pathname + bu.search)) continue;
        lines[i] = (origin || '') + '/seg?u=' + encodeURIComponent(l) +
                   '&ref=' + encodeURIComponent('https://tvnow247.today/') +
                   '&ch=' + encodeURIComponent(slug || '') + '&p=ntv' +
                   (strict264 ? '&strict264=1' : '') +
                   (sess ? '&s=' + encodeURIComponent(sess) : '');
        n++;
      } catch (e) {}
    }
    if (n) log('ntv: ' + n + ' seg rimappati dal ponte al /seg worker (fixer+cache+retry attivi)');
    return lines.join('\n');
  } catch (e) { return txt; }
}
// v14.21: STATO PONTI. Dopo BRIDGE_KO_MAX KO consecutivi il ponte entra in
// pausa BRIDGE_COOLDOWN_MS: /live lo salta (errore rapido invece di 25s di
// timeout sprecati) finché il ping del cron non lo conferma tornato.
const BRIDGE_KO_MAX=3;
const BRIDGE_COOLDOWN_MS=90*1000;
const BRIDGE_FASTFAIL_MS=6000;   // fallito sotto i 6s = wake/crash: vale un retry
const BRIDGE_RETRY_MS=1200;
// v1.0: la cache del ponte serve se <=2s (allineata alla cadence del pump
// 2.5s: una fetch per ciclo, passo da spettatore vero). s4u conserva un
// passo di 6s: e' il provider fragile anti-burst e il suo ponte e' lento
// (14-15s per playlist, misurati): il pump lo chiama senza fretta.
const BRIDGE_FRESH_MS=1200;   // v2.33: era 2000 (playlist dal ponte piu' fresca: meno ritardo)
const BRIDGE_S4U_FRESH_MS=1500;   // v2.27: era 6000 (segmenti s4u da 2s: la playlist del ponte si riprende ogni ~2s)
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
      // v2.25: 'fetch failed'/timeout del ponte verso s4u = PONTE KO, non
      // fonte KO: il ponte va in cooldown (3 KO) e /live passa subito al
      // diretto senza aspettare 5-10s a ogni richiesta.
      if (!/fetch failed|timeout|aborted|ECONN|socket hang/i.test(String(txt))) e.ponteAlive=true;
      throw e;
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
function bridgeTrimPl(txt, keepN, isS4u) {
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
    // v2.2: START -2 segmenti (era -1.2/-2s): i pezzi richiesti dal player
    // sono gia' caldi (scaldati dal pump alla pubblicazione). v. rewriteMediaPl.
    const tm=txt.match(/#EXT-X-TARGETDURATION:\s*(\d+)/i);
    const target=tm?Math.max(1,parseInt(tm[1],10)||4):4;
    const off=isS4u?8:(target>=8?(Math.min(16,target*1.5)):(Math.round(Math.min(12,Math.max(6,target*1.5))*10)/10));   // v2.30: s4u -8s (blocco sorgente); target>=8s -2 segmenti (bordo fermo a lungo); altri come prima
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
  // v2.8: penalita' HEVC -12 -> -2: vince la QUALITA' (un feed 1080p H265 batte
  // un 720p H264: i pezzi H265 finiscono al PC e tornano H264 uguali). L'H264
  // nativo resta preferito solo a parita' di qualita'.
  const rank = f => (f.health === 'good' ? 100 : 0)
    + (/uhd|2160/.test(String(f.quality)) ? 60 : /1080|fhd/.test(String(f.quality)) ? 50 :
       /720/.test(String(f.quality)) ? 40 : /\bhd\b/.test(String(f.quality)) ? 35 : /raw/.test(String(f.quality)) ? 30 : 20)
    + (f.hevc ? -2 : 0);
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
// v1.8: mappa vavoo pre-baked (Italy completa + nomi del worker da altri gruppi),
// generata dal catalogo ufficiale. v2.9: rigenerata dal catalogo 28/12 con
// preferenza di generazione (7) > (6) > (1) (stessa logica gen-aware del
// refresh in vavooMapFetchFresh). Sostituisce il fetch+parse del catalogo
// da 1,27MB/9004 voci che faceva superare il limite CPU del piano Free
// (error 1102 sui canali vavoo). Il refresh in background la aggiorna in
// Cache API (VAVOO_MAP_API_URL) con i dati freschi del catalogo.
const VAVOO_IT_BAKED = {
  "111-tv":"1600139819",
  "12-tv-parma":"631792369",
  "20-mediaset":"1230338185",
  "27-twenty-seven":"608774683",
  "27-twentyseven":"80896559",
  "51-cusano-italia-tv":"4124613557",
  "51-radio-tv":"4216245552",
  "7-gold":"195163217",
  "70-80-it":"3701871205",
  "a3":"445158856",
  "aci-sport-tv":"1351631603",
  "alice":"3312954721",
  "alma-tv":"2616675128",
  "alto-adige-tv":"3066383415",
  "animal-planet":"1908877526",
  "antenna-2":"1751715519",
  "antenna-sud":"4084059868",
  "arabi-tv":"2543257598",
  "arancia-tv":"1792428355",
  "arte-network":"430570853",
  "aurora-arte":"3234095135",
  "baby-tv":"2265727942",
  "bbc-series":"1640233647",
  "bbc-top-gear-italy":"2330946937",
  "bella-radio-tv":"1585005860",
  "bellla-monella-tv":"161144675",
  "bloomberg-tv":"116299718",
  "bloomberg-tv-4k":"3911047486",
  "bloomberg-tv-emea-live-event":"2530106969",
  "boing":"3022771961",
  "boing-plus":"3841982646",
  "boomerang":"2705627802",
  "byoblu":"3607765638",
  "caccia":"1692155417",
  "caccia-e-pesca":"3639213638",
  "cafe-tv-24":"4268413992",
  "camera-dei-deputati":"4253692893",
  "canale-122":"466718273",
  "canale-2":"3914444703",
  "canale-2-altamura":"1251695137",
  "canale-21-extra":"2454558136",
  "canale-21-lazio":"4028475481",
  "canale-5":"1101559666",
  "canale-7":"996680722",
  "canale-8":"3107500995",
  "canale-88-madeinbo":"888430169",
  "canale-dieci":"1431729360",
  "cartoon-network":"1289777017",
  "cartoonito":"1907000512",
  "cartoonito-backup":"2178717282",
  "casa-italia-53":"3041825455",
  "cg-entertainment":"3881151331",
  "cg-grandi-film":"1754858967",
  "cielo":"3743894403",
  "cine-34":"62558606",
  "classica":"64060922",
  "comedy-central":"433893159",
  "company-tv":"1225484664",
  "cremona-1":"4137427510",
  "crime-inv":"1968339149",
  "dazn-1":"1376440573",
  "dazn-2":"363506221",
  "dazn-4":"2599051149",
  "deakids":"3650430578",
  "deejay-tv":"3802167244",
  "discovery-channel":"3554841914",
  "discovery-dmax":"3710269273",
  "discovery-focus":"2113273064",
  "discovery-giallo":"4257908524",
  "discovery-k2":"3037871903",
  "discovery-motor-trend":"97773955",
  "discovery-nove":"1574591400",
  "discovery-nove-backup":"626836488",
  "discovery-science":"3088028964",
  "dmax":"3803638765",
  "ebs":"2042792269",
  "elive-tv-brescia":"590125569",
  "equ-tv":"2818586668",
  "espansione-tv":"539484419",
  "esperia-tv":"3525104604",
  "esperia-tv-18":"1812508372",
  "euro-indie-music-chart-tv":"3569731325",
  "euro-tv":"2523270410",
  "euronews":"490955579",
  "eurosport-1":"3448075317",
  "eurosport-2":"2317684453",
  "eurosport-4-timvision":"1668185301",
  "eurosport-6-timvision":"3421031748",
  "extra-tv":"3365697389",
  "failarmy":"458018069",
  "fano-tv":"1798700028",
  "fashiontv":"3255207570",
  "fm-italia":"651388134",
  "fm-italia-tv":"32417864",
  "focus":"2982550433",
  "food-network":"2767861049",
  "fox":"563160609",
  "france-24-en":"2179686828",
  "frisbee":"1995860185",
  "gambero-rosso":"2481284739",
  "gambero-rosso-hd":"2373121667",
  "giallo":"4060499455",
  "globus-television":"2116902817",
  "grande-fratello":"1300189057",
  "hgtv":"4248997029",
  "history":"2134724757",
  "icaro-tv":"2392139008",
  "inter-tv":"2973773076",
  "iris":"576490047",
  "italia-1":"663536394",
  "italia-2":"1613543898",
  "italia-2-news":"3924446857",
  "italia-3":"1200985239",
  "italian-fishing-tv":"477083716",
  "iunior-tv":"4096393677",
  "k2":"11090349",
  "kiss-kiss":"3815726749",
  "kiss-kiss-italia":"1370869299",
  "kiss-kiss-napoli":"3027903278",
  "la-5":"1425667375",
  "la-7":"2143522071",
  "la-7-d":"881846038",
  "la-c-onair":"1533131501",
  "la-c-tv":"660106690",
  "la-nuova-tv":"3894526183",
  "la-tr3":"2210996603",
  "la-tr3-marsala":"3227373886",
  "lac-news-24":"372287300",
  "lazio-style-channel":"205734525",
  "lazio-tv-13":"566527512",
  "le-cronache-tv":"273293889",
  "love-fm-tv":"3344963942",
  "m2o":"215827632",
  "m2o-tv":"1278984600",
  "maria-vision":"448530931",
  "mediaset-1":"633342961",
  "mediaset-20":"3134481201",
  "mediaset-extra":"3752182478",
  "mediaset-iris":"23919988",
  "mediaset-italia":"1989562337",
  "mediaset-italia-2":"3538009430",
  "milan-tv":"3657217948",
  "motor-trend":"3445330307",
  "motortrend":"3758728323",
  "ms-motor":"3935279354",
  "nat-geo":"179844839",
  "nat-geo-wild":"3229664409",
  "nautical":"4198788770",
  "nick-jr":"380958472",
  "nickelodeon":"3073192195",
  "ol3-radio":"68102734",
  "onda-novara-tv":"2032058058",
  "onda-tv":"1641481816",
  "orler-tv":"3559987993",
  "padre-pio-tv":"355981260",
  "peer-tv-alto-adige":"1789522005",
  "pesca":"714472867",
  "pesca-e-caccia":"3124512993",
  "premium-crime":"444768053",
  "prima-tv":"91764224",
  "primo-canale":"3497884599",
  "primocanale":"2944239261",
  "quadrifoglio-tv":"2178753297",
  "radio-101":"3724439861",
  "radio-105":"679401461",
  "radio-24":"1586498225",
  "radio-51":"2339747193",
  "radio-birikina-tv":"3197904019",
  "radio-capital":"421441745",
  "radio-freccia":"1711134994",
  "radio-ibiza-tv":"3663515423",
  "radio-italia-trend-tv":"1569413917",
  "radio-italia-tv":"3965701937",
  "radio-monte-carlo":"3650422887",
  "radio-number-one":"2094391406",
  "radio-studio-delta-tv":"3921927915",
  "radionorba-tv":"2627662768",
  "rai":"3582607806",
  "rai-1":"1225653759",
  "rai-2":"246253359",
  "rai-3":"869117599",
  "rai-4":"2179822223",
  "rai-4k":"2049087681",
  "rai-5":"3163380543",
  "rai-gulp":"1803677691",
  "rai-movie":"1925964148",
  "rai-news-24":"2239645272",
  "rai-premium":"2828455552",
  "rai-scuola":"1886684667",
  "rai-sport":"2924135092",
  "rai-sport-live-during-events-only":"551730224",
  "rai-storia":"57338653",
  "rai-world-premium":"1394404140",
  "rai-yoyo":"1890950169",
  "rakuten-action-movies":"3064811192",
  "rakuten-comedy-movies":"1109372778",
  "rakuten-tv-romance-movies-italy":"3147240888",
  "rakuten-tv-sci-fi-italy":"93275560",
  "rakuten-tv-top-movies-italy":"2181370916",
  "rds-social":"4031388312",
  "rds-social-tv":"3656080408",
  "real-time":"2251241999",
  "reggio-tv":"2165549789",
  "rete-4":"4198218214",
  "rete-8":"1070290151",
  "rete-oro":"3708836688",
  "rete-sole":"3692927513",
  "rete-tv-italia":"904571079",
  "rete-veneta":"1085172353",
  "rsi-la-1":"2290395046",
  "rsi-la-2":"3475299702",
  "rtc-telecalabria":"639406775",
  "rtl-102-5":"1729811452",
  "rtm":"958797744",
  "rtp-rete-televisiva":"4136045815",
  "rttr":"3799362189",
  "rttr-tv":"1791879692",
  "rtv-san-marino":"2343767125",
  "san-marino-rtv":"968665235",
  "senato-tv":"2895549551",
  "sky-arte":"1902695925",
  "sky-atlantic":"1482866609",
  "sky-cinema-action":"1144128726",
  "sky-cinema-action-backup":"2242741766",
  "sky-cinema-collection":"3525837057",
  "sky-cinema-comedy":"3131104474",
  "sky-cinema-due":"2330574729",
  "sky-cinema-family":"3216516117",
  "sky-cinema-romance":"1281264885",
  "sky-cinema-stories":"2451443049",
  "sky-cinema-suspense":"3060043751",
  "sky-cinema-uno":"1759625738",
  "sky-cinema-uno-24":"1699876530",
  "sky-crime":"354961873",
  "sky-documentaries":"464281981",
  "sky-investigation":"1968640789",
  "sky-primafila-1":"1492183364",
  "sky-primafila-10":"2268489342",
  "sky-primafila-11":"3285185277",
  "sky-primafila-14":"187661709",
  "sky-primafila-15":"911168573",
  "sky-primafila-16":"1911500525",
  "sky-primafila-18":"3470758028",
  "sky-primafila-2":"525374356",
  "sky-primafila-3":"573618724",
  "sky-primafila-4":"2416993844",
  "sky-primafila-5":"2909818756",
  "sky-primafila-6":"3939513684",
  "sky-primafila-7":"3618643172",
  "sky-primafila-8":"1440779061",
  "sky-primafila-9":"1753260677",
  "sky-primafila-premiere-01":"2092474700",
  "sky-primafila-premiere-02":"991484828",
  "sky-sport-24":"2775802255",
  "sky-sport-24-live-during-events-only":"3445562519",
  "sky-sport-arena":"2555960713",
  "sky-sport-calcio":"449990998",
  "sky-sport-f1":"4246774056",
  "sky-sport-football-live-during-events-only":"1989309231",
  "sky-sport-golf":"729945219",
  "sky-sport-legend":"2613300769",
  "sky-sport-max":"2066326916",
  "sky-sport-moto-gp":"3036316886",
  "sky-sport-nba":"326825326",
  "sky-sport-serie-a":"2077387085",
  "sky-sport-tennis":"78546677",
  "sky-sport-uno":"3192996672",
  "sky-sports-24":"3493607131",
  "sky-sports-f1":"2289038972",
  "sky-sports-golf":"2717740015",
  "sky-super-tennis":"558282118",
  "sky-tg-24":"318057128",
  "sky-uno":"322024849",
  "skyshowtime-1":"2873793231",
  "sport-italia":"2881739927",
  "sport-italia-solo-calcio-live-during-events-only":"830949486",
  "sportitalia-plus":"3342849313",
  "star-life":"3946128844",
  "stereo-5-tv":"122008038",
  "super":"2900362153",
  "super-tennis":"3009377513",
  "super-tv-aristanis":"11653719",
  "super-tv-brescia":"58542785",
  "supersix-lombardia":"3531610572",
  "tele-abruzzo":"1873520896",
  "tele-chiara":"2521825076",
  "tele-friuli":"3551882344",
  "tele-liguria-sud":"874797181",
  "tele-mantova":"4123851852",
  "tele-mia":"1206543036",
  "tele-tricolore":"2314613216",
  "tele-tubbies":"2925555141",
  "tele-tusciasabina-2000":"545707096",
  "tele-visa":"2670870857",
  "telearena":"4081561014",
  "telebari":"1362891370",
  "telebelluno":"3696520354",
  "telecitta":"2676235978",
  "telecolor":"1133239022",
  "telefoggia":"2365107871",
  "telemantova":"1425327889",
  "telemia":"3243762931",
  "telemistretta":"1438440507",
  "telemolise":"780186974",
  "telenord":"2923215049",
  "telepace-1":"2876646700",
  "telepace-2":"3973472252",
  "telepace-3":"3518395980",
  "telepace-4":"1670818396",
  "telepace-trento-history-lab":"1794299695",
  "telequattro":"1083984669",
  "telerama":"4017608910",
  "teleromagna":"2794392244",
  "telespazio-tv":"386765643",
  "teletricolore":"2521763009",
  "teletutto":"3271666551",
  "tg-com-24":"1785098768",
  "tg-norba-24":"3413557893",
  "tgcom-24":"2418148449",
  "top-calcio-24":"3835549326",
  "top-crime":"3420407456",
  "trg-media":"3020951967",
  "tv-2000":"1949044924",
  "tv-8":"2706291008",
  "tv-europe":"2428507022",
  "tv-marche":"3069499316",
  "tv-marche-hd":"2775169701",
  "tv-moda":"582038569",
  "tv-qui":"2202937518",
  "tv-qui-modena":"3845119578",
  "tv-rete-7":"4290207480",
  "tv2000":"1133734972",
  "tv7-news":"2802329064",
  "tva-vicenza":"3038112906",
  "tvrs":"1488746638",
  "umbria-tv":"2230919796",
  "uninettuno":"797328723",
  "uninettuno-university-tv":"376550441",
  "unire-sat":"3731369487",
  "uniresat":"979345080",
  "vco-azzurra-tv":"2070070755",
  "video-novara":"2791781421",
  "videolina":"1249978054",
  "yu-gi-oh-italy":"2849811027"
};
const VAVOO_EXTRA_BAKED = {
  "sky-cinema-drama":"2374872798"
};
const VAVOO_MAP_API_URL='https://plcache.internal/vavoo-map-v2.json';
let vavooMapFetching=false;
async function vavooMapApiGet() {
  try {
    if (!SEGCACHE) return null;
    const r=await SEGCACHE.match(new Request(VAVOO_MAP_API_URL));
    if (!r) return null;
    const j=await r.json().catch(()=>null);
    if (!j||!j.m||!j.t) return null;
    return j;
  } catch (e) { return null; }
}
async function vavooMapApiPut(m,mapIT) {
  try {
    if (!SEGCACHE) return;
    const obj={},it={};
    for (const [k,v] of m) obj[k]=v;
    if (mapIT) for (const [k,v] of mapIT) it[k]=v;
    await SEGCACHE.put(new Request(VAVOO_MAP_API_URL),
      new Response(JSON.stringify({m:obj,it,t:Date.now()}),
        {headers:{'content-type':'application/json','cache-control':'max-age=28800'}}));
  } catch (e) {}
}
function vavooBakedMap() {
  const m=new Map();
  for (const k in VAVOO_IT_BAKED) m.set(k,VAVOO_IT_BAKED[k]);
  for (const k in VAVOO_EXTRA_BAKED) if (!m.has(k)) m.set(k,VAVOO_EXTRA_BAKED[k]);
  const it=new Map();
  for (const k in VAVOO_IT_BAKED) it.set(k,VAVOO_IT_BAKED[k]);
  vavooMap={map:m,mIT:it,t:0,src:'baked'};
  return m;
}
// v1.8: il fetch+parse in linea del catalogo completo (1,27MB / 9004 voci)
// faceva superare il limite CPU del piano Free (error 1102 su meta' delle
// richieste vavoo, test 23/12/2026). Ora la mappa NON si scarica MAI in
// linea: 1) memoria isolate (8h) 2) Cache API condivisa (8h) 3) mappa
// pre-baked nel file (sempre pronta, zero fetch). Il catalogo vero si
// aggiorna SOLO in background e finisce in Cache API per le prossime.
async function ensureVavooMap(force) {
  const cached=vavooMapGet();
  if (cached&&!force) return cached;
  // 2) Cache API: la copia compatta condivisa tra isolate dello stesso colo
  const api=await vavooMapApiGet();
  if (api&&Date.now()-api.t<VAVOO_MAP_TTL) {
    const m=new Map(Object.entries(api.m||{}));
    if (m.size>200) {
      const itArr=Object.entries(api.it||{});
      const mapIT=itArr.length?new Map(itArr):null;
      vavooMap={map:m,mIT:mapIT,t:api.t,src:'cache-api'};
      return m;
    }
  }
  // 3) pre-baked: sempre disponibile, zero fetch, zero parse pesanti
  const bakedM=vavooBakedMap();
  // refresh di fondo (max 1 per volta): la risposta e' gia' partita quando
  // gira, quindi anche un eventuale kill CPU non si vede all'utente
  if (!vavooMapFetching) {
    vavooMapFetching=true;
    bg(async()=>{ try { await vavooMapFetchFresh(); } catch (e) {} finally { vavooMapFetching=false; } });
  }
  return bakedM;
}
async function vavooMapFetchFresh() {
  // 1) catalogo ufficiale (SOLO in background)
  try {
    const r=await fetchT(VAVOO_CAT_URL,{headers:{'User-Agent':'VAVOO/1.0'}},12000);
    if (r.ok) {
      const j=await r.json().catch(()=>null);
      const items=(Array.isArray(j)?j:(j&&j.items)||[]);
      if (items.length>200) {
        // v2.9: GEN-AWARE. Il catalogo porta ORA entrambe le generazioni per lo
        // stesso canale (RAI 1 (7) e RAI 1 (6)): a parita' di nome vince la
        // generazione piu' ALTA ((7) attuale, (6) riserva, (1) vecchia), perche'
        // l'ordine delle voci nel file JSON non e' garantito. Prima vinceva la
        // PRIMA voce incontrata = gen casuale.
        const m=new Map(), mapIT=new Map(), mG=new Map(), itG=new Map();
        for (const it of items) {
          const nm=it&&(it.name||it.title);
          const id=(String((it&&it.url)||'').match(/play3\/(\d+)\.m3u8/)||[])[1];
          if (nm&&id) {
            const gm=String(nm).match(/\((\d+)\)\s*$/);
            const gg=gm?Number(gm[1]):1;
            const k=norm(nm.replace(/\s*\(\d+\)\s*$/,''));
            if (k) {
              if (!m.has(k)||gg>(mG.get(k)||0)) { m.set(k,id); mG.set(k,gg); }
              if (String(it&&it.group||'').toLowerCase()==='italy'&&(!mapIT.has(k)||gg>(itG.get(k)||0))) { mapIT.set(k,id); itG.set(k,gg); }
            }
          }
        }
        if (m.size>200) {
          vavooMap={map:m,mIT:mapIT,t:Date.now(),src:'catalogo-ufficiale'};
          await vavooMapApiPut(m,mapIT);
          return m;
        }
      }
    }
  } catch (e) {}
  // 2) liste community (fallback: il catalogo e' giu' o cambiato formato)
  for (const s of VAVOO_SOURCES) {
    try {
      const r=await fetchT(s,{headers:{'User-Agent':'VAVOO/1.0'}},8000);
      if (!r.ok) continue;
      const t=await r.text(); const m=new Map();
      for (const b of t.split('#EXTINF')) {
        const nm=(b.match(/tvg-name="([^"]+)"/)||[])[1];
        const id=(b.match(/vavoo\/(\d+)\.m3u8/)||[])[1];
        if (nm&&id) { const k=norm(nm.replace(/\s*\(\d+\)\s*$/,'')); if (k&&!m.has(k)) m.set(k,id); }
      }
      if (m.size>50) { vavooMap={map:m,mIT:null,t:Date.now(),src:s}; await vavooMapApiPut(m,null); return m; }
    } catch (e) {}
  }
  return null; }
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
  // v1.1: mirror di riserva (test 20/12: vavoo.to a volte 404/502 sul play3
  // mentre vavoo.net/voltop.net rispondono con un 302 valido; stessi id).
  // Il primo che da' un redirect vince, gli altri non vengono toccati.
  for (const base of ['https://vavoo.to','https://vavoo.net','https://voltop.net']) {
    try {
      const src=base+'/live2/play3/'+encodeURIComponent(id)+'.m3u8';
      const r=await fetchT(src,{headers:vavooHeaders({'User-Agent':'VAVOO/1.0'}),redirect:'manual'},5000);   // v2.0: 7s -> 5s per mirror (3 mirror: il failover tra mirror e' piu' rapido del timeout singolo)
      if (r&&r.status>=300&&r.status<400) {
        const loc=r.headers&&r.headers.get&&r.headers.get('location');
        if (loc) return vavooFixIpUrl(loc);
      }
      if (r&&r.status===200&&r.url&&/\/sunshine\//.test(r.url)) return vavooFixIpUrl(r.url);
    } catch (e) {}
  }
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
const VAVOO_URL_API_BASE='https://plcache.internal/vavoo-url?key=';
async function vavooUrlApiGet(key) {
  try {
    if (!SEGCACHE||!key) return null;
    const r=await SEGCACHE.match(new Request(VAVOO_URL_API_BASE+encodeURIComponent(key)));
    if (!r) return null;
    const j=await r.json().catch(()=>null);
    if (!j||!j.url||!j.t) return null;
    if (Date.now()-j.t>110000) return null;   // i token sunshine vivono poco
    return {url:String(j.url),exp:Number(j.t)+110000};
  } catch (e) { return null; }
}
function vavooUrlApiPut(key,url) {
  try {
    if (!SEGCACHE||!key||!url) return;
    bg(()=>SEGCACHE.put(new Request(VAVOO_URL_API_BASE+encodeURIComponent(key)),
      new Response(JSON.stringify({url:String(url),t:Date.now()}),
        {headers:{'content-type':'application/json','cache-control':'max-age=120'}})));
  } catch (e) {}
}
// v2.3: SINGLE-FLIGHT del resolve vavoo. Senza questo, il prewarm di
// /player e la catena inline di /live partivano DUE catene parallele sullo
// stesso canale: il budget vFetchTake (30 fetch/15s per cacheKey) si bruciava
// al doppio della velocita' e BOTH morivano a meta' ('backend morto' = canale
// che non parte). Ora i chiamatori concorrenti condividono la STESSA catena
// (come ntvApiFlight per NTV e daddyFlight per daddy).
const vavooResolveFlight = new Map();   // cacheKey -> {p,t}
async function vavooResolveDual(slug,query,vid6,vid7,vvFull) {
  const key=slug||('q:'+norm(query));
  const fl=vavooResolveFlight.get(key);
  if (fl&&Date.now()-fl.t<30000) { try { return await fl.p; } catch (e) { return null; } }
  const p=vavooResolveDualInner(slug,query,vid6,vid7,vvFull);
  vavooResolveFlight.set(key,{p,t:Date.now()});
  try { return await p; } finally { vavooResolveFlight.delete(key); }
}
async function vavooResolveDualInner(slug,query,vid6,vid7,vvFull) {
  const t0=Date.now();
  const overBudget=()=>Date.now()-t0>RESOLVE_BUDGET*2;
  const cacheKey=slug||('q:'+norm(query));
  const plKey='vavoo|'+(slug||norm(query));
  const vH=vavooHeaders({'User-Agent':'VAVOO/1.0'});
  // v1.9: BUDGET SUBREQUEST del resolve vavoo (CONDIVISO tra i round di flip:
  // ogni round richiama questa funzione e un contatore locale si azzerava;
  // la finestra 15s per cacheKey tiene il conto complessivo, che copre anche
  // i tick del pump: tutti condividono il budget della stessa invocazione).
  // La catena (play3 su 3 basi per fino a 3 id x 2 tentativi + validazione +
  // legacy full-id/numerico) puo' bruciare 30-40 fetch quando i backend
  // flappano con errori veloci: sul piano Free (50 subrequest per invocazione)
  // questo esauriva il budget -> 'Too many subrequests' -> catena morta e
  // NIENTE budget rimasto per il provider alternativo = canali che 'partono
  // non partono' (visto dal vivo sul worker di test). Ogni fetch potenziale
  // conta (play3 = fino a 3): al tetto la catena si ferma e resta spazio per
  // il fallback.
  const vFetchOk = n => vFetchTake(cacheKey, n);
  const tryAndValidate=async (u,keySuffix)=>{    // v2.10: keySuffix = chiave plFetchCache separata per il candidato in GARA (la gara serve fetch indipendenti: senza chiave diversa il #2 si aggancia al volo del #1)
    if (!u) return null;
    // v16.0: backend gia' respinto dalla guardia lingua (audio straniero / H265):
    // salta QUESTO backend e passa al candidato successivo della catena.
    // v2.0: BUG CRITICO RISOLTO. La chiave era vavooBadKey(u) che per le URL di
    // PLAYLIST (.../hls/index.m3u8) vale 'host|index.m3u8' UGUALE PER TUTTI I
    // CANALI: il rifiuto di UN backend di UN canale metteva in blacklist il
    // CDN intero per TUTTI i canali vavoo per 90s = canali KO in blocco
    // (canale-5, tv8, italia-1, nove... visti nei test 24/12). Ora la chiave
    // e' <slug>|<host>: la blacklist vale SOLO per il canale che l'ha subita.
    const bk=cacheKey+'|'+vavooBadKey(u);
    const be=vavooBadUrls.get(bk);
    if (be&&Date.now()-be.t<VAVOO_BAD_TTL) return null;
    // v1.6: backend appena scartato per LAG nel giro corrente (marker 3s):
    // si prova il candidato successivo della catena. Se non ce n'e' un altro,
    // il marker scade e il prossimo round lo ri-prende (il canale non muore).
    const lb=vavooLagBad.get(bk);
    if (lb&&Date.now()-lb.t<VAVOO_LAG_SKIP_MS) return null;
    for (const cand of vavooCdnVariants(u)) {
      if (!vFetchOk(1)) return null;
      try {
        // v2.0: 6s -> 10s. Il CDN sunshine impiega 8-21s sul primo byte
        // (documentato in SEG_TIMEOUT_VAVOO): a 6s i backend VIVI ma lenti
        // venivano dichiarati 'backend morti' = canali che non partono.
        const t=await fetchUpstreamPl(plKey+(keySuffix||''),cand,vH,10000);
        if (t&&t.indexOf('#EXTM3U')>=0) { vavooLearnCdnHost(cand); vavooUrlApiPut(cacheKey,cand); return cand; }
      } catch (e) {}
      if (overBudget()) return null;
    }
    return null;
  };
  // 1) cache: l'URL che funzionava, ri-validato (i token sunshine muoiono).
  // v1.8: anche la copia Cache API (condivisa tra isolate): un avvio a freddo
  // salta l'intera catena (play3 + mappa + guardia) se un backend era vivo
  // meno di 110s fa. Token morto = 1 fetch di validazione e si prosegue.
  let cachedUrl=vavooURLCache.get(cacheKey);
  if (!cachedUrl) {
    const apiUrl=await vavooUrlApiGet(cacheKey);
    if (apiUrl) { cachedUrl=apiUrl; vavooURLCache.set(cacheKey,apiUrl); }
  }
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
  // v2.9: CANDIDATI PLAY3 CON GENERAZIONE. Ogni id porta la sua gen ((6)/(7),
  // 0 = id del catalogo NUOVO di generazione futura) e l'ordine NON e' piu'
  // fisso [catalogo,7,6]: prima viene la generazione che ha FUNZIONATO
  // l'ultima volta (vavooHealth appresa a runtime), poi l'altra; un catId
  // nuovo resta SEMPRE primo (ruota da solo, come nel v2.8). Il 28/12 il
  // catalogo vavoo/geil pubblica entrambe le generazioni per quasi tutti i
  // canali: qui sotto ci sono tutte e due e il worker sceglie da solo il
  // piu' veloce e quello che funziona meglio.
  const gOf9=id=>{ id=String(id); return id===String(vid7||'')?7:(id===String(vid6||'')?6:0); };
  // v2.30 (richiesta utente): ordine FISSO. Prima gli id (6) di tutti i canali;
  // se non vanno, gli id (7); l'id del catalogo resta in coda come riserva.
  // Non si usa piu' la "salute" per scavalcare il 6 con il 7.
  const play3Ids=[];
  for (const e of [vid6,vid7,catId]) {
    if (!e) continue;
    const s=String(e);
    if (play3Ids.some(x=>x.id===s)) continue;
    play3Ids.push({id:s,gen:gOf9(s)});
  }
  // v2.10: GARA CON SFASAMENTO fra i primi 2 candidati (le generazioni (6)/(7)).
  // Perche': la catena era sequenziale e un backend lento/morto (timeout 10s)
  // rimandava il secondo id a dopo, spesso oltre la deadline del canale = 503
  // al primo zapping e canale che 'non si vede' (al secondo colpo partiva perche'
  // le memo erano calde). Ora: il candidato #1 parte subito, il #2 parte dopo
  // 2.5s se il #1 non ha ancora prodotto (o SUBITO se il #1 e' gia' morto con
  // un fallimento veloce); vince il primo che valida. Il caso buono (backend
  // sano al primo colpo) non costa nemmeno una fetch in piu'. Tutto il resto
  // della catena (loop sequenziale qui sotto, legacy full-id, legacy numerico)
  // resta invariato e agisce da riserva.
  const raceWin9 = async () => {
    if (play3Ids.length<2||overBudget()||!vFetchOk(6)) return undefined;   // gara impossibile (1 solo id o budget gia' bruciato): percorso originale
    const one9=async (cand,keySuffix)=>{                                    // UN tentativo: redirect play3 + validazione
      if (overBudget()||!vFetchOk(3)) return null;
      let u=null;
      try { u=vavooFixIpUrl(await vavooPlay3Url(cand.id)); } catch (e) {}
      if (!u) return null;                        // id senza redirect: niente gara per lui
      const tV9=Date.now();
      const ok=await tryAndValidate(u,keySuffix);
      if (!ok) { if (cand.gen) recordVavooFail(cacheKey,cand.gen); return null; }
      return {url:ok,cand,ms:Date.now()-tV9,keySuffix};
    };
    let p1Settled=false,p1Null=false;
    const p1=one9(play3Ids[0],'').then(v=>{p1Settled=true;p1Null=(v===null);return v;},()=>{p1Settled=true;p1Null=true;return null;});
    const sleep9=ms=>new Promise(r=>setTimeout(r,ms));
    const p2=(async()=>{                           // parte a +2.5s (o subito se il #1 e' gia' morto)
      const tS9=Date.now();
      while (!p1Settled&&Date.now()-tS9<2500) await sleep9(150);
      if (p1Settled&&!p1Null) return null;         // il #1 ha gia' vinto: il #2 non serve
      if (overBudget()||!vFetchOk(3)) return null;
      return one9(play3Ids[1],'|g'+play3Ids[1].gen);
    })();
    const w=await new Promise(resolve=>{           // vince il primo NON-null dei due
      let n=2,done=false;
      const fin=v=>{ if(done)return; if(v){done=true;resolve(v);} else if(--n===0) resolve(null); };
      p1.then(fin,()=>fin(null)); p2.then(fin,()=>fin(null));
    });
    if (!w) return null;                           // gara corsa e persa: il loop sequenziale riprova (att=1)
    if (w.keySuffix) { try { const we=plFetchCache.get(plKey+w.keySuffix); if (we&&we.txt) plFetchCache.set(plKey,{t:Date.now(),txt:we.txt,inflight:null}); } catch (e) {} }   // copia la playlist vincitrice sulla chiave principale
    if (w.cand.gen) updateVavooHealth(cacheKey,w.cand.gen);
    vavooURLCache.set(cacheKey,{url:w.url,exp:Date.now()+VAVOO_URL_TTL}); cbClear(slug,'vavoo');
    vavooGenSpeedProbe(cacheKey,play3Ids,w.cand.gen,w.ms);
    return w.url;
  };
  const r10=await raceWin9();                      // undefined = gara non corsa | null = corsa e persa | url = vinta
  if (r10) return r10;
  const raced10=(r10===null);                      // i candidati gia' corsi saltano il PRIMO dei 2 tentativi del loop (stesso numero di prove della v2.9)
  for (const cand of play3Ids.slice(0,3)) {
    for (let att=(raced10?1:0); att<2; att++) {
      if (overBudget()||!vFetchOk(3)) break;   // v1.9: vavooPlay3Url prova fino a 3 basi mirror (budget condiviso)
      let u=null;
      try { u=vavooFixIpUrl(await vavooPlay3Url(cand.id)); } catch (e) {}
      if (!u) break;                       // id senza redirect: inutile riprovare
      const tV9=Date.now();                // v2.9: quanto ci mette la generazione vincente
      const ok=await tryAndValidate(u);
      if (ok) {
        if (cand.gen) updateVavooHealth(cacheKey,cand.gen);   // v2.9: la gen che ha servito diventa la preferita
        vavooURLCache.set(cacheKey,{url:ok,exp:Date.now()+VAVOO_URL_TTL}); cbClear(slug,'vavoo');
        vavooGenSpeedProbe(cacheKey,play3Ids,cand.gen,Date.now()-tV9);   // v2.9: sonda in bg l'altra gen (il piu' veloce vince)
        return ok;
      }
      if (cand.gen) recordVavooFail(cacheKey,cand.gen);   // v2.9: 3 KO di fila di una gen -> si preferisce l'altra
    }
  }
  // 4) legacy full-id (utile per i canali senza id play3 noti)
  if (vvFull&&!overBudget()&&vFetchOk(6)) {   // v1.9: resolveFull prova 5 siti + sig (budget condiviso)
    try {
      const u=vavooFixIpUrl(await vavooResolveFull(vvFull));
      const ok=await tryAndValidate(u);
      if (ok) { vavooURLCache.set(cacheKey,{url:ok,exp:Date.now()+VAVOO_URL_TTL}); cbClear(slug,'vavoo'); return ok; }
    } catch (e) {}
  }
  // 5) legacy numerico: mappa catalogo + vid6/vid7
  const numIds=[vid6,vid7,catId].filter(Boolean);
  for (const id of numIds.slice(0,3)) {
    if (overBudget()||!vFetchOk(2)) break;   // v1.9: tryVavooId prova 2 mirror (budget condiviso)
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
  // v2.0: senza query esplicita e senza c.vavoo si usa il NOME del canale:
  // la lookup nel catalogo (baked/Cache API) trova l'id play3 della
  // generazione attuale (rai-1, canale-5, sky-atlantic, sky-uno...), molto
  // piu' affidabile della sola catena legacy full-id mediahubmx (i token
  // full-id nascono morti su alcuni canali: 'Unavailable 1'). Con piu'
  // candidati in catena il canale parte anche quando un percorso e' giu'.
  return await vavooResolveDual(c.slug,query||c.vavoo||c.name||'',c.vid6,c.vid7,c.vv);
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
// v2.10: ECCEZIONE H265 per i canali che esistono SOLO in HEVC (rai-4k):
// respingere il backend H265 li condannava al flip eterno (il backend dopo lo
// si riprende il pezzo e lo converte il PC: 4K->1080p col fixer v2.6). Per
// loro vale SOLO la guardia lingua.
const VAVOO_H265_OK=new Set(['rai-4k']);   // canali vavoo senza NESSUN backend H264: l'H265 si accetta (il /seg lo manda al PC)
async function vavooLangGuard(slug,txt,used,skipProbeNow) {
  try {
    const p=parseMediaPl(txt);
    if (p.isMaster||!p.segs.length) return null;
    // v2.0: memo con chiave STABILE. Prima era strHash(used): l'URL sunshine
    // contiene un token NUOVO a ogni 302, quindi la memo non colpiva MAI e la
    // guardia ri-scaricava il segmento a OGNI round di ogni resolve (con il
    // CDN che ignora Range = corpo intero da 10-15MB = CPU 1102 + round lenti).
    // Ora la chiave e' slug|host: il verdetto dura 10 minuti per canale.
    const ck=slug+'|'+vavooBadKey(String(used));
    const m=vavooLangMemo.get(ck);
    if (m&&Date.now()-m.t<VAVOO_LANG_TTL) {
      vavooLangLast.set(slug,{langs:m.langs.join(',')||'und',codec:m.codec,t:Date.now()});
      return m.bad?m:null;
    }
    // v2.2: PROBE NON BLOCCANTE sul primo serve a freddo del player. Il probe
    // costa fino a 5s (TTFB sunshine): sulla schermata di caricamento pesava
    // PIU' del resolve stesso. Ora: si serve SUBITO, il probe parte in bg e
    // il verdetto (se il backend e' straniero/H265) fa flip al tick del pump
    // successivo (2.5s), non davanti al player che aspetta. I tick del pump
    // (ctx.refresh/quick) continuano a probe bloccante: sono gia' in bg.
    if (skipProbeNow) {
      bg(async () => {
        try {
          const g2=await vavooLangGuard(slug,txt,used,false);
          if (g2) {
            log('vavoo '+slug+' guardia bg: backend '+(g2.reason||'non valido')+' -> flip al prossimo tick');
            try {
              const bk2=slug+'|'+vavooBadKey(String(used));
              if (vavooBadUrls.size>200) vavooBadUrls.delete(vavooBadUrls.keys().next().value);
              vavooBadUrls.set(bk2,{t:Date.now()});
              vavooURLCache.delete(slug);
              invalidatePlCacheForLoop(slug,'vavoo');
            } catch (e3) {}
          }
        } catch (e2) {}
      });
      return null;
    }
    const last=absSegUrl(p.segs[p.segs.length-1].url,used);
    const r=await fetchT(last+(last.includes('?')?'&':'?')+'_lg=1',
      {headers:vavooHeaders({'User-Agent':'VAVOO/1.0','Range':'bytes=0-131071'})},5000);   // v1.9: era 7s (flip piu' rapido)
    if (!r.ok) return null;   // segmento non leggibile: playlist valida, lascia passare
    // v2.0: NON si legge il corpo intero. Il CDN sunshine IGNORA Range e
    // risponde con il segmento COMPLETO (fino a 15MB): leggerlo tutto bruciava
    // CPU (error 1102 in produzione). Si leggono SOLO i primi 128KB dallo
    // stream e si chiude la connessione: il PMT sta nei primi pacchetti.
    const b=await readHead(r,131072);
    if (!b||b.length<188) return null;
    const langs=tsParseAudioLangs(b);
    const codec=tsParseVideoCodec(b);
    // v2.10: codec==='h265' respinge SOLO se il canale ha alternative H264:
    // per i canali di VAVOO_H265_OK (solo-HEVC, es. rai-4k) l'H265 e' la
    // normalita' e viene servito (la conversione la fa il PC sul /seg).
    const bad = (codec==='h265'&&!VAVOO_H265_OK.has(slug)) || (langs.length>0 && !langs.includes(LANG_TARGET) && langs.every(l=>LANG_FOREIGN.has(l)));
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
//   VAVOO 'nessun backend italiano' (guardia lingua)
//   DADDY 'player 2 daddy non trovato' (canale rimosso), 'playlist KO dopo'
//   S4U   'nessun feed'/'nessuna base ha servito' (fonte spenta per quell'ID)
// In questi casi il canale NON deve restare sullo schermo di caricamento: si
// memoizza (v1.1: 45s, poi si ritenta) e /live serve il canale da un ALTRO
// provider mappato. I guasti TRANSITORI (timeout di rete, ponte che si
// sveglia) NON fanno fallback: la dottrina v13 resta.
const SRC_DEAD_TTL = 45 * 1000;  // v1.1: era 5 minuti. Un 503 'fonte morta'
// sparato da una isolate avvelenava il canale per 5 minuti anche mentre le
// altre isolate servivano la playlist buona (misurato su rai-1/rsi-la-2:
// 503 a raffica tra t=36 e t=48s). 45s = fail-fast ma senza danno duraturo.
const srcDeadMap = new Map();      // slug|prov -> until
const deadProbeAt = new Map();     // v2.3: slug|prov -> t ultima sonda bg di auto-guarigione (fonte morta)
// v2.4: SALUTE PER PROVIDER + CAP ANTI-INVASIONE DEL FALLBACK.
// provHealth (per-isolate) alimenta l'ORDINE delle alternative del canale:
// chi ha appena servito una playlist passa prima, chi ha 2+ KO di fila (e
// nessun successo recente) finisce in coda. E' ottimizzazione, mai blocco:
// il provider PRIMARIO del canale si prova sempre, qualunque sia la salute.
const provHealth = new Map();       // prov -> {ok:ts, ko:ts, streak}
function provNote(prov, ok) {
  try {
    const h = provHealth.get(prov) || { ok: 0, ko: 0, streak: 0 };
    if (ok) { h.ok = Date.now(); h.streak = 0; } else { h.ko = Date.now(); h.streak = (h.streak || 0) + 1; }
    provHealth.set(prov, h);
  } catch (e) {}
}
// fallbackActive: canali serviti DA UN'ALTERNATIVA negli ultimi 90s. Il CAP
// per provider (8) e' la difesa dall'effetto cascata v18: quando un provider
// muore in blocco NON si riversano 39 canali sull'alternativa (switch-count
// NTV, cooldown ponti, rate-limit API): i primi 8 migrano, gli altri 503
// pulito finche' non si libera un posto (o il primario guarisce, sonda 5s).
const fallbackActive = new Map();   // slug|provAlternativo -> t ultimo serve
const FALLBACK_CAP = 8;
// v2.5: ntv ha cap piu' alto: e' il fallback NATURALE dei canali daddy
// (stesso stream DLHD, id identici). Con cap 8, 11 dei 19 canali ?p=daddy
// restavano al 503 col provider morto = 'il 90% dei canali non parte'.
const FALLBACK_CAP_NTV = 26;
const fbCapOf = p => (p === 'ntv' ? FALLBACK_CAP_NTV : FALLBACK_CAP);
function fbCount(prov) {
  const now = Date.now(); let n = 0;
  for (const [k, t] of fallbackActive) if (k.endsWith('|' + prov) && now - t < 90000) n++;
  return n;
}
const SRC_DEAD_PATTERNS = {
  // v1.8: aggiunti i messaggi REALI del ponte (test 23/12: 'ponte ntv ERRORE:
  // ntv playlist HTTP 503 playlist upstream unavailable' e 'HTTP 403 upstream
  // error' non matchavano -> 503 senza fallback anche con daddy disponibile)
  ntv:   /channel temporarily unavailable|ponte ntv ERRORE|playlist upstream unavailable|upstream error|upstream 5\d\d|ntv api 5\d\d|HTTP 5\d\d|temporarily banned|coda switch|pausa ban|FREEZE/i,   // v1.9: +FREEZE
  vavoo: /nessun backend italiano|backend non-live|nessun backend utilizzabile|solo backend H265|backend in ritardo|FREEZE/i,   // v1.9: anche 'nessun backend utilizzabile' (tutti morti), 'solo backend H265'/'backend in ritardo' (fallback stesso poll) e FREEZE
  daddy: /player 2 daddy non trovato|playlist KO dopo|ponte daddy ERRORE|solo H265|FREEZE/i,   // v1.9: +solo H265 +FREEZE
  s4u:   /nessun feed|nessuna base ha servito|feed Sports4U HTTP 403|feed Sports4U HTTP 404|upstream 410|ponte s4u ERRORE/i   // v2.24: +404 canale assente, +410 'provider ended' (fonte KO -> fail-fast 45s + sonda ogni 5s)
};
function srcDeadVerdict(prov,msg) {
  const re=SRC_DEAD_PATTERNS[prov];
  return !!re && re.test(String(msg||''));
}
function markSrcDead(slug,prov) {
  if (!slug||!prov) return;
  srcDeadMap.set(slug+'|'+prov,Date.now()+SRC_DEAD_TTL);
  srcDeadNonLive.delete(slug+'|'+prov);   // v1.7: motivo NUOVO, non e' piu' (per forza) un non-live
  segStat.srcFallback=(segStat.srcFallback||0);
  log('FONTE MORTA '+slug+'|'+prov+' (fail-fast '+(SRC_DEAD_TTL/1000)+'s, sonda bg ogni 5s + alternative del canale)');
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
// v1.7: FORZATO-LAG (vavoo non-live senza alternative vive). La v1.6 in questo
// caso finiva in 503 a raffica = canale che non parte MAI. Dottrina del file:
// 'meglio un canale in ritardo che il buio'. Quando il backend vavoo e' >600s
// dietro il live MA tutte le alternative sono KO, si serve comunque il backend
// in ritardo per 5 minuti (poi si riprova il fallback: magari l'alternativa e'
// tornata). Serve SAPERE che la fonte-morta era 'non-live' (non un KO netto):
// memo parallela a srcDeadMap, stessa TTL.
const srcDeadNonLive = new Map();  // slug|prov -> until (per l'ultima chance)
const vavooForcedLag = new Map();  // slug -> until (modo 'servi comunque il ritardato')
const FORCED_LAG_TTL = 5*60*1000;
function markSrcNonLive(slug,prov) {
  try {
    if (!slug||!prov) return;
    srcDeadNonLive.set(slug+'|'+prov,Date.now()+SRC_DEAD_TTL);
    if (srcDeadNonLive.size>300) srcDeadNonLive.delete(srcDeadNonLive.keys().next().value);
  } catch (e) {}
}
function srcDeadNonLiveHit(slug,prov) {
  const u=srcDeadNonLive.get(slug+'|'+prov);
  if (!u) return false;
  if (Date.now()>=u) { srcDeadNonLive.delete(slug+'|'+prov); return false; }
  return true;
}
function forcedLagOn(slug) {
  const u=vavooForcedLag.get(slug);
  if (!u) return false;
  if (Date.now()>=u) { vavooForcedLag.delete(slug); return false; }
  return true;
}
function forcedLagSet(slug) {
  try {
    vavooForcedLag.set(slug,Date.now()+FORCED_LAG_TTL);
    if (vavooForcedLag.size>200) vavooForcedLag.delete(vavooForcedLag.keys().next().value);
  } catch (e) {}
}

// v1.1: MOTORE SWR — MINI-PUMP LIMITATO. Il pump v1.0 era un loop INFINITO
// dentro UNA sola promise waitUntil: l'evento di Cloudflare vive ~30s oltre la
// risposta (e il budget di 50 subrequest brucia prima, 3-6 fetch per tick
// vavoo) -> il pump MORIVA a ~30s e restava zombi 12s prima del guard-rail
// (misurato: poll lenti a t=0/34/72s esatti). Ora: il loop fa MAX 8 tick
// (~20s, MAXTICKS 4 se cadence >= 5s) poi ESCE pulito con st.running=false:
// il poll SUCCESSIVO lo riarma SUBITO su un evento NUOVO (budget fresco,
// vita piena). Copertura continua per costruzione: pump ~20s per evento,
// poll ogni 2-5s, zero zombie, zero muri. swrPoll() resta un no-op se il
// mini-pump corrente e' vivo (single-flight: UN fetch per tick in tutto il
// colo per la playlist; le altre isolate servono dalla Cache API).
function swrPoll(spec) {
  try {
    if (!spec || !spec.run) return;
    const now=Date.now();
    let st=SWR_PUMP.get(spec.key);
    if (!st) { st={gen:0,running:false,lastServe:0,lastTick:0,ticks:0}; SWR_PUMP.set(spec.key,st); }
    st.lastServe=now;
    if (SWR_PUMP.size>150) { for (const [k,x] of SWR_PUMP) { if (!x.running&&now-x.lastServe>30000) SWR_PUMP.delete(k); } }
    // pump morto con l'evento (il loop e' limitato, non serve il vecchio
    // guard-rail da 12s): 2 cadence senza tick = libero, riparte ora
    if (st.running && now-(st.lastTick||0)>Math.max(2*spec.cadence,6000)) { st.running=false; segStat.zombieReset++; }
    if (st.running) return;
    st.running=true;
    st.gen++;
    st.ticks=0;
    st.lastTick=now;   // v2.28: il primo tick arriva dopo una cadence (v. loop)
    const gen=st.gen;
    const MAXTICKS=(spec.cadence>=5000)?4:8;   // ~20s per evento, ben dentro la vita dell'evento
    const sleep=ms=>new Promise(r=>setTimeout(r,ms));
    const firstNow=!!(st.ever&&st.fast);   // v2.33: riarmo dopo un giro completo = primo tick subito
    bg(async()=>{
      // UN loop = UNA promise waitUntil di QUESTO evento: dopo MAXTICKS esce
      // e il prossimo poll (evento nuovo, budget nuovo) lo riarma da zero.
      // v1.2: (a) BACKOFF errori: due tick KO di fila = esce, niente budget
      // bruciato su una fonte che non risponde (il poll dopo riparte fresco);
      // (b) BUDGET LOCALE: SUB_BUDGET e' globale per isolate e le richieste
      // concorrenti lo RESETTANO a 45 -> il pump overspendeva l'evento reale
      // e CF lo ammazzava a meta' (too many subrequests). Cap locale stimato
      // ~3 subrequest per tick leggero (playlist + 1-2 warm).
      let errs=0, pumpBudget=24, skipFirst=firstNow;
      while (SWR_PUMP.get(spec.key)===st && st.gen===gen) {
        if (st.ticks>=MAXTICKS) break;             // v2.33: controllo PRIMA di dormire (niente cadence sprecata a fine giro)
        // v2.28: PRIMA SI ASPETTA UNA CADENCE. Il primo tick partiva subito
        // dopo il serve in linea = una SECONDA catena provider nello stesso
        // istante (insieme al prewarm) = avvio lento e blocchi all'apertura.
        // v2.33: solo al primo avvio. Dopo un giro completo (8 tick) il primo
        // tick riparte subito: il pump e' continuo, niente buco da ~5 s.
        if (!skipFirst) await sleep(spec.cadence*(errs?2:1));
        skipFirst=false;
        if (SWR_PUMP.get(spec.key)!==st || st.gen!==gen) break;
        // v1.7: anti-zapping RIMOSSO (v. header): il pump resta attivo finche'
        // il canale e' guardato (ultimi 15s di servizio).
        if (Date.now()-(st.lastServe||0)>15000) break;   // canale non piu' guardato (valore del file utente stabile)
        st.lastTick=Date.now();
        st.ticks++;
        segStat.bgRefresh++;
        if (!subFree(5)) break;                    // budget dell'evento finito: esce, il poll dopo riarma
        if (pumpBudget<=0) break;                  // v1.2: cap locale anti-reset concorrente
        pumpBudget-=3;
        try {
          const rr=await withTimeout(Promise.resolve(spec.run()),spec.timeoutMs||15000,'pump');
          if (rr) errs=0;
          else { errs++; if (errs>=2) { segStat.pumpNull=(segStat.pumpNull||0)+1; break; } }
        } catch (e) {
          errs++;
          segStat.pumpErr=(segStat.pumpErr||0)+1;
          if (errs>=2) break;
        }
      }
      st.running=false;   // libero SUBITO: il poll successivo riarma su un evento NUOVO
      st.ever=true; st.fast=st.ticks>=MAXTICKS;   // v2.33: giro completo -> al riarmo primo tick immediato
    });
  } catch (e) {}
}

// --- ROTTA /live -----------------------------------------------------------
async function live(u,P,env,legacy) {
  countReq('live');
  // v14.1: AUTO-WARM RIMOSSO da /live. Era partito a ogni nuovo isolate e
  // teneva occupate connessioni e subrequest per 30-45s proprio mentre il
  // player aspettava la playlist: l'avvio passava da 0,3-2,5s a 10-12s.
  // Restano il cron /cron e il /warm manuale.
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
  const hasId=p => (p==='s4u'?!!c.s4u:p==='ntv'?!!c.ntv:p==='daddy'?!!c.daddy:p==='pc'?!!c.pc:!!(c.vv||c.vavoo||c.vid6||c.vid7));
  // v13.0/v2.4: provider fisso PRIMARIO. ?p= puo' solo scegliere UN provider
  // gia' mappato del canale (se non mappato -> errore 503: mai provider
  // estranei al canale). A fonte morta il canale usa le SUE alternative
  // mappate, ordinate per salute, con CAP anti-invasione (v. tryList).
  let chosen='';
  if (prefList.length) {
    if (prefList.length>1) return R('ERRORE 503: v13 = un solo provider per canale (?p= singolo). Specificati: '+prefList.join(','),503,TXT());
    if (!hasId(prefList[0])) return R('ERRORE 503: provider '+prefList[0].toUpperCase()+' non mappato per '+c.name+' (solo provider mappati del canale, niente provider estranei)',503,TXT());
    chosen=prefList[0];
  } else {
    chosen=c.prov||'';
    if (!chosen) return R('ERRORE 503: canale '+c.name+' senza provider fisso (campo prov assente) - usa ?p=<provider mappato>',503,TXT());
    if (!hasId(chosen)) return R('ERRORE 503: provider fisso '+chosen.toUpperCase()+' non mappato per '+c.name,503,TXT());
  }
  // v2.18: NESSUN CAMBIO PROVIDER, mai. Anche se il flusso del provider e'
  // corrotto o sospetto, il canale resta sul SUO provider (default o ?p=).

  // v13.0: stanza SEMPRE esclusiva. v18: provider scelto + fallback SOLO su
  // morte dichiarata della fonte (v. tryList nel loop). v2.4: fallback sulle
  // alternative del canale con CAP anti-invasione (v. commento al tryList).
  // v1.0: PUMP — dopo ogni poll il provider scelto viene rinfrescato in
  // background da swrPoll (cadence PL_CADENCE): il poll successivo e' un hit.
  const winKey=c.slug+'|'+chosen+'|'+forceSegs+'|'+(wide?1:0)+'|'+(strict264?1:0);
  const ckOf=prov=>c.slug+':'+prov+':'+forceSegs+':'+(wide?1:0)+':'+(strict264?1:0);
  const lw=lastWin.get(winKey);
  // Attiva stanza: disattiva altre stanze per questo slug, reset CB/freeze
  activateRoom(c.slug, chosen);
  // v2.7: ISTANZA TEMPORANEA di questo canale. Id STABILE (canale|provider|
  // flags): ogni poll del player tocca la STESSA istanza, che muore 90s dopo
  // l'ultimo pezzo servito. L'id viaggia in tutti gli URL /seg (&s=) e il
  // cron keepalive non tocca questo provider finche' l'istanza e' viva.
  const SESS=sessIdOf(winKey);
  sessNote(SESS,c.slug,chosen,strict264);
  // v18.0: tryOrder rimosso (assorbito da tryList nel loop qui sotto, che si
  // estende SOLO su morte dichiarata della fonte: v. commento al loop).

  const baseCtx={ P, ch:c.slug, wide, forceSegs, strict264, winKey, sess:SESS };
  let whyMsg='';   // v1.4: QUI, prima di provs e del blocco cache. Il serve-from-cache fa return PRIMA della vecchia dichiarazione: i provider in bg (pump/quick) trovavano la variabile in TDZ -> ReferenceError inghiottito a ogni errore -> pump morto = blocchi.

  // v17.0: playlist servita dal PONTE: (a) TRIM della finestra (daddy/ntv 3
  // segmenti, s4u 4: il ponte passa la finestra intera della CDN e il player
  // partiva fino a 6+ segmenti dietro il live) e EXT-X-START NEGATIVO = live
  // edge (RFC 8216: offset 0/positivo = inizio playlist = segmento PIU' VECCHIO),
  // (b) copia in plCache con chiave del canale -> serve-fresco (<=1.2s) e
  // graceful-retry funzionano anche per i provider via ponte.
  // v18.0: 2->3 segmenti: +50% runway (EXT-X-START resta sul live edge, il
  // delay NON cambia; il player ha solo piu' margine sui singhiozzi).
  async function bridgeServe(ck,txt) {   // v1.9: async per la copia Cache API ATTESA (niente put perse in waitUntil morti)
    // v1.0: CONGELAMENTO via ponte. I provider via ponte non passano da
    // checkFreshOrThrow: qui il rilevamento e' sull'impronta (seq + ultimo
    // segmento). Se il ponte torna sempre la STESSA finestra oltre 4x target
    // la cache del canale viene invalidata: il poll va in linea e la
    // fonte-morta/fallback puo' subentrare invece di servire una finestra
    // morta per sempre.
    try {
      const seqm=txt.match(/#EXT-X-MEDIA-SEQUENCE:(\d+)/i);
      const segLines=String(txt).split(/\r?\n/).filter(l=>l&&!l.startsWith('#'));
      const fp=(seqm?seqm[1]:'')+'|'+(segLines.length?segLines[segLines.length-1].slice(-70):'');
      const tm=txt.match(/#EXT-X-TARGETDURATION:\s*(\d+)/i);
      const target=tm?Math.max(1,parseInt(tm[1],10)||4):4;
      // v1.8: lag REALE della fonte via ponte (daddy/ntv/s4u) nel memo /debug
      try { const lagB=epochLagOf(parseMediaPl(txt)); if (lagB!=null) noteSrcLag(c.slug+'|'+chosen,lagB); } catch (eB) {}
      const fkey=chosen+'|'+c.slug;
      const prev=bridgeFp.get(fkey);
      if (prev&&prev.fp===fp) {
        if (Date.now()-prev.since>((chosen==='daddy')?Math.max(10,target*2):Math.max(30,target*3))*1000) {
          segStat.bridgeLoop++;
          invalidatePlCacheForLoop(c.slug,chosen);
          const detects=(prev.detects||0)+1;
          prev.detects=detects;
          if (detects>=2) {
            // CONGELATA due volte di fila (>=32s stessa finestra): la fonte e'
            // MORTA davvero, non un singhiozzo. Memo fonte-morta 45s (v2.3:
            // fail-fast + sonda bg, NON piu' cambio provider) e cache pulita.
            log('ponte '+fkey+': finestra congelata x'+detects+', fonte dichiarata morta (fail-fast 45s, sonda bg)');
            markSrcDead(c.slug,chosen);
            bridgeFp.delete(fkey);
          } else {
            // primo rilievo: invalida la cache (il poll va in linea) e da'
            // un altro giro di 4x target prima della sentenza.
            log('ponte '+fkey+': finestra CONGELATA da '+Math.round((Date.now()-prev.since)/1000)+'s, invalido cache canale');
            prev.since=Date.now();
          }
        }
      } else {
        const wasDead = prev && srcDeadMap.has(chosen+'|'+c.slug);
        bridgeFp.set(fkey,{fp,since:Date.now()});
        // v2.3: la finestra AVANZA = fonte VIVA: se era memoizzata morta si
        // pulisce SUBITO (self-heal). Prima il canale restava al buio fino
        // alla scadenza naturale del memo (45s) anche se la fonte era tornata.
        if (wasDead) {
          srcDeadMap.delete(chosen+'|'+c.slug);
          log('ponte '+fkey+': finestra avanza di nuovo, fonte VIVA (memo morta pulita)');
        }
      }
    } catch (e) {}
    let out=bridgeTrimPl(txt, chosen==='s4u'?8:4, chosen==='s4u');   // v2.30: s4u 8 segmenti da 2s = 16s di finestra (blocchi da 5 segmenti ogni 5-10s)
    // v2.32: mai una finestra piu' vecchia di quella gia' servita
    try { out = await monoServe(ck, out, chosen); } catch (e) {}
    // v1.5: se la fonte e' stata dichiarata MORTA (finestra congelata 2 volte)
    // la finestra congelata NON torna in plCache/lastWin: il poll dopo non la
    // ri-servirebbe 'fresca'. Si serve comunque questa risposta (meglio di
    // niente) ma la cache resta pulita; appena la finestra torna ad avanzare
    // il self-heal v2.3 pulisce il memo e il canale riprende normally.
    if (!srcDeadHit(c.slug,chosen)) {
      plCacheSet(ck,out);
      lastWin.set(winKey,{prov:chosen,t:Date.now()});
      // v1.9: la copia in Cache API viene ATTESA in linea (2-5ms): prima era solo
      // in bg (waitUntil) e una put morta = isolate successive senza playlist =
      // poll in linea 5-8s = scatti durante lo stream.
      try { await plApiPut(ck,out); } catch (e) {}
    }
    return R(out,200,HLS_NO_CACHE());
  }

  const provs={
    // v2.23: PROVIDER PARTITE.CC "pc" (streamhostingcdn.top): token via
    // parent_proof -> get-stream-token (rinnovo auto), playlist e segmenti
    // proxati dal worker col Referer https://prohostmedia.top/.
    pc: async (ctxIn) => {
      if (!c.pc) return null;
      try {
        const pl = await pcPlaylist(c.pc, c.slug);
        log('pc '+c.slug+' playlist OK (stream '+c.pc+')');
        return await emitPlaylist(ckOf('pc'),c.slug,'pc',pl.txt,pl.url,
          Object.assign({},baseCtx,ctxIn||{},{prov:'pc',ref:pl.ref,origin:pl.origin}));
      } catch (e) {
        whyMsg='pc: '+(e&&e.message);
        log('pc '+c.slug+' fallito ('+(e&&e.message)+')');
        cbRecordFail(c.slug,'pc');
        return null;
      }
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
        // v1.0: se sports4u banna l'IP del ponte ('feed Sports4U HTTP 403')
        // il ponte viene saltato per 90s (ban flappante) e il canale passa
        // subito al provider alternativo. La catena diretta resta solo per
        // canali senza alternative (il gate blocca gli IP datacenter).
        const s4uPonteBannato=Date.now()<s4uBridgeDeadUntil;
        if (!s4uPonteBannato) {
        const sfN=parseInt(u.searchParams.get('sf')||'0',10)||0;
        const bridgeTok=(env&&env.BRIDGE_TOKEN)?('&k='+encodeURIComponent(env.BRIDGE_TOKEN)):'';
        const qs='p=s4u&ch='+encodeURIComponent(c.s4u)+(sfN?'&sf='+sfN:'')+bridgeTok;
        for (const base of s4uBridges) {
          if (bridgeCooling(base)) { log('s4u '+c.slug+' ponte '+bridgeHostOf(base)+' in cooldown, salto'); continue; }
          try {
            const txt=await bridgePlaylistSwr(base,qs,S4U_UA,30000,'ponte|s4u|'+c.slug+'|'+sfN);
            bridgeNote(base,true);
            log('s4u '+c.slug+' playlist dal ponte '+bridgeHostOf(base));
            return bridgeServe(ckOf('s4u'),txt);
          } catch (e) {
            if (e&&e.ponteAlive) {
              // v14.23: ponte VIVO, canale KO alla fonte: NON avvelenare il pool
              bridgeNote(base,true);
              // v1.0: sports4u irraggiungibile dal ponte (feed 403 = IP
              // bannato): memo CORTO 90s (il ban flappa) + firma fonte-morta
              // per il fallback. Un timeout NON e' un ban: il ponte s4u e'
              // solo lento (14-15s misurati), si riprova al tick dopo.
              if (/feed .*HTTP 403/i.test(String(e&&e.message))) {
                s4uBridgeDeadUntil=Date.now()+S4U_BRIDGE_DEAD_TTL;
                whyMsg='s4u ponte: sports4u irraggiungibile dal ponte ('+String(e&&e.message).slice(0,70)+')';
                log('s4u '+c.slug+': IP del ponte bannato da sports4u, pausa ponte '+(S4U_BRIDGE_DEAD_TTL/1000)+'s');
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
        // v2.26: con il ponte configurato NON si prova la catena diretta dal
        // worker. Il gate di sports4u blocca gli IP datacenter (403 'Not
        // available from here'): la catena diretta aggiungeva 40-65s di
        // attesa e altre richieste durante il blocco. Fail-fast.
        log('s4u '+c.slug+': ponte non disponibile, niente catena diretta (fail-fast)');
        return null;
        }
        // v2.26: ponte configurato ma in pausa (sports4u ha bloccato l'IP del
        // ponte): fail-fast anche qui, niente catena diretta.
        if (!whyMsg) whyMsg='s4u ponte: in pausa (sports4u ha bloccato l\'IP del ponte)';
        log('s4u '+c.slug+' ponte in pausa: niente catena diretta (fail-fast)');
        return null;
      }
      // v2.26: qui si arriva SOLO se non c'e' nessun ponte configurato.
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
        // v1.1: WARM del keepalive, SOLO a freddo (nessuna playlist servita di
        // recente): il primo spettatore parte all'istante dalla playlist che
        // il keepalive ha gia' risolto e scaricato (zero catena, zero attesa
        // 3-19s). Dal secondo giro in poi il mini-pump serve dal vivo.
        try {
          const entW=plCache.get(ckOf('vavoo'));
          if (!entW||Date.now()-entW.t>WARM_KEEP_MS) {
            const w=await kaWarmVavooGet(c.slug);
            // v1.6: il warm del keepalive non si serve se la sua finestra e'
            // in ritardo enorme (backend non-live): si passa al resolve vero.
            let wLagOk=true;
            try { const wLag=srcLagOf(parseMediaPl(String(w&&w.txt))); if (wLag!=null&&wLag>30) wLagOk=false; } catch (eW) {}   // v2.15: per vavoo solo PDT (seq = contatore, non epoch)   // v1.9: era 600 — warm fresco solo (target delay 20-30s)
            if (w&&w.txt&&w.used&&String(w.txt).indexOf('#EXTM3U')>=0&&wLagOk) {
              segStat.warmServe=(segStat.warmServe||0)+1;
              return {txt:String(w.txt),used:String(w.used)};
            }
          }
        } catch (e) {}
        const vu=await vavooResolveCh(c);
        if (!vu) return null;
        if (!/\.m3u8(\?|$)/i.test(vu)) return {redir:vu};
        const key=kPre+'|'+c.slug;
        const cands=vavooCdnVariants(vu);
        // v1.0: cache fresca servita SUBITO (vavoo 2.5s = cadence del pump:
        // il refresh in background la tiene giovane, il poll e' istantaneo).
        const e0=plFetchCache.get(key);
        if (e0&&e0.txt&&Date.now()-e0.t<VAVOO_PL_FRESH_MS) return {txt:e0.txt,used:cands[0]};
        // v18.0: RACE parallelo sugli host CDN sunshine: il primo #EXTM3U
        // vince (il CDN singolo risponde in 2-6s, spesso 8-21s: mediana /live
        // v17 = 5.2s). Il vincitore va in plFetchCache per i poll successivi.
        const tryOne=async(cand)=>{
          // v2.0: 8s -> 10s (primo byte sunshine fino a 21s: v. tryAndValidate)
          const r=await fetchPlaylistSmart(cand,vavooHeaders({'User-Agent':'VAVOO/1.0'}),10000);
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
      let lastHevc=null;   // v1.8: ultimo backend buono SOLO H265 (audio ok)
      const roundWhy=[];   // v1.8: motivo di ogni round, per il messaggio finale
      for (let round=0; round<=VAVOO_LANG_FLIPS; round++) {
        if (round>0 && Date.now()-t0v>12000) break;   // v16: budget flip
        let got=null;
        try { got=await fetchPl(round===0?'vavoo':('vavoo'+round)); } catch (e) {}
        if (got&&got.redir) return R('redirect vavoo',302,{Location:got.redir,...CORS()});
        if (!got) { vavooURLCache.delete(c.slug); roundWhy.push('backend morto'); continue; }  // backend morto: token nuovo al round dopo
        // v2.2: il flip ha ritrovato LO STESSO backend di prima? E' un canale a
        // backend unico: niente altri flip per 5 minuti (v. blocco flip sotto).
        try {
          const fromUseless=vavooLagFlipFrom.get(c.slug);
          if (fromUseless && String(got.used)===fromUseless) {
            vavooLagFlipUseless.set(c.slug,Date.now()+4*60*1000);
            vavooLagFlipFrom.delete(c.slug);
            log('vavoo '+c.slug+' flip inutile (stesso backend): prossimo tentativo tra 5 minuti');
          }
        } catch (eU) {}
        // v2.2: skipProbeNow SOLO quando il serve e' IN LINEA al player a freddo
        // (niente ctx.refresh/quick = non e' un tick del pump): il probe in bg
        // non fa aspettare la schermata di caricamento (v. vavooLangGuard).
        const g=await vavooLangGuard(c.slug,got.txt,got.used,!(ctxIn&&(ctxIn.refresh||ctxIn.quick)));
        if (g&&String(g.reason)==='H265') lastHevc=got;   // v1.8: resta come ultima spiaggia
        if (!g) {
          // v1.6: GUARDIA LAG. Backend ok per lingua/codec ma LONTANO dal live
          // (seq epoch). Due soglie:
          //   >120s  = NON-live (v1.8: era 600, poi 240: chi ha alternative passa
          //           prima a un provider fresco, obiettivo delay 20-30s):
          //           se il canale ha un provider alternativo mappato
          //           si dichiara morta la fonte vavoo (srcDead 45s) e il poll
          //           passa all'ULTIMA CHANCE v1.7: serve comunque il backend
          //           in ritardo (forcedLag 5', 'meglio tardi che il buio';
          //           v2.3: niente piu' migrazione su altri provider). Senza
          //           alternative idem.
          //   >22s   = si prova UN flip su un altro backend vavoo (cooldown 5
          //           min, budget 12s). All'ultimo round si serve comunque.
          //           (v1.7: era >45s: obiettivo delay 20-30s dal live.)
          let lagNow=null;
          try { lagNow=srcLagOf(parseMediaPl(got.txt)); } catch (eL) {}   // v2.15: vavoo solo PDT (il seq non e' epoch: il ritardo falso di 4h mandava vavoo su daddy)
          if (lagNow!=null) noteSrcLag(c.slug+'|vavoo',lagNow);
          const hasAlt=['daddy','ntv','s4u'].some(ap=>hasId(ap));
          // v1.7: forceLag a due livelli. forceLagReq = richiesta esplicita'
          // dell'ultima chance (alternative KO: niente flip, si serve). forceLagCh
          // = modo canale 5 min (il canale e' gia' in 'servi comunque il ritardato'):
          // niente dichiarazione di morte, MA il flip su un backend piu' fresco
          // resta permesso (lag piu' basso = meglio per lo spettatore).
          const forceLagReq=!!(ctxIn&&ctxIn.forceLag);
          const forceLagCh=forcedLagOn(c.slug);
          if (lagNow!=null && lagNow>120 && hasAlt && !forceLagReq && !forceLagCh) {
            segStat.lagFlip++;
            whyMsg='vavoo '+c.slug+': backend non-live (ritardo '+Math.round(lagNow)+'s)';
            log('vavoo '+c.slug+' NON-LIVE ('+Math.round(lagNow)+'s): fonte dichiarata morta, serve comunque in ritardo (ultima chance)');
            markSrcDead(c.slug,'vavoo');
            markSrcNonLive(c.slug,'vavoo');   // v1.7: motivo ricordato per l'ultima chance
            noteVavooHostResult(false);
            vavooURLCache.delete(c.slug);
            invalidatePlCacheForLoop(c.slug,'vavoo');   // v2.4: via anche la finestra in ritardo: il canale NON resta appiccicato al backend vecchio (es. rai-1 a 7273s), il poll dopo serve l'alternativa FRESCA
            return null;   // il tryList del poll prova le alternative del canale; tutte KO -> ULTIMA CHANCE serve il ritardato
          }
          const lastFlip=vavooLagFlipAt.get(c.slug)||0;
          // v2.2: NO FLIP-STORM. Se l'ultimo flip ha ritrovato LO STESSO backend
          // (canale a backend unico in ritardo: canale-5 sul replay 7h, log
          // 25/12: LAG-FLIP ogni 60s con resolve DA ZERO ogni volta = budget
          // bruciato + finestra instabile proprio mentre il player guarda),
          // il prossimo tentativo e' tra 5 MINUTI: il canale resta servito
          // ('meglio tardi che il buio') ma senza il singhiozzo ogni minuto.
          const uselessUntil=vavooLagFlipUseless.get(c.slug)||0;
          if (lagNow!=null && lagNow>VAVOO_LAG_OK && round<VAVOO_LANG_FLIPS
              && Date.now()-t0v<12000 && Date.now()-lastFlip>VAVOO_LAG_FLIP_COOLDOWN
              && Date.now()>uselessUntil && !forceLagReq) {
            segStat.lagFlip++;
            vavooLagFlipAt.set(c.slug,Date.now());
            vavooLagFlipFrom.set(c.slug,String(got.used));   // v2.2: per capire se il flip e' inutile
            log('vavoo '+c.slug+' backend in ritardo '+Math.round(lagNow)+'s: flip su altro backend (cooldown 5\')');
            vavooURLCache.delete(c.slug);
            // v2.0: la blacklist del backend si attiva SOLO se il canale ha
            // provider alternativi. Senza alternative il flip e' inutile (il
            // round dopo ri-prende LO STESSO backend) e la blacklist da 3s
            // faceva fallire TUTTI i round -> 'nessun backend italiano' ->
            // vavooDeadMap 20s = 503 per 20s OGNI MINUTO su canali a backend
            // unico in ritardo (rai-1 in produzione: outage a raffica, log
            // 24/12). Senza blacklist il round dopo rivalida lo stesso backend
            // e il cooldown del flip (60s) lo fa servire ('si serve comunque').
            if (hasAlt) {
              const bkL=c.slug+'|'+vavooBadKey(String(got.used));   // v2.0: chiave per canale (v. tryAndValidate)
              if (vavooLagBad.size>200) vavooLagBad.delete(vavooLagBad.keys().next().value);
              vavooLagBad.set(bkL,{t:Date.now(),lag:lagNow});
            }
            continue;   // round successivo: resolve NUOVO (cerca un backend piu' fresco)
          }
          // v1.9: TARGET DELAY 20-30s. Flip non possibile (ultimo round, cooldown
          // o budget) e backend oltre 45s dal live: se il canale ha alternative
          // si passa provider (daddy/ntv tipicamente 15-40s) invece di servire
          // il ritardato. Senza alternative si serve comunque (ultima spiaggia:
          // meglio un canale in ritardo che il buio).
          if (lagNow!=null && lagNow>45 && hasAlt && !forceLagReq && !forceLagCh) {
            segStat.lagFallback=(segStat.lagFallback||0)+1;
            whyMsg='vavoo '+c.slug+': backend in ritardo '+Math.round(lagNow)+'s (target 20-30s), passo a provider alternativo';
            log('vavoo '+c.slug+' LAG '+Math.round(lagNow)+'s > 45s con alternative: fallback provider piu\' fresco');
            markSrcDead(c.slug,'vavoo');
            markSrcNonLive(c.slug,'vavoo');
            noteVavooHostResult(false);
            vavooURLCache.delete(c.slug);
            invalidatePlCacheForLoop(c.slug,'vavoo');   // v2.4: come il blocco non-live: la finestra in ritardo non incatena il canale
            return null;   // il tryList del poll estende su daddy/ntv/s4u
          }
          if (lagNow!=null && lagNow>VAVOO_LAG_OK)
            log('vavoo '+c.slug+' backend in ritardo '+Math.round(lagNow)+'s (unico disponibile o cooldown): si serve comunque');
          noteVavooHostResult(true);
          // v2.29: segmenti vavoo lunghi -> playlist a pezzi corti ai keyframe.
          // Tetto 7s sul primo giro (se la sorgente e' lenta si serve la
          // playlist classica e il pump prepara i pezzi per il giro dopo).
          {
            const ccV=Object.assign({},baseCtx,ctxIn||{},{prov:'vavoo',ref:'https://vavoo.to/',origin:'https://vavoo.to'});
            const ckV=ckOf('vavoo');
            const fmtV=await fmtLockGet(ckV);
            if (fmtV!=='C') {
              let outV=null;
              try { outV=await Promise.race([vavooAlignedOut(got.txt,got.used,ccV,c.slug),new Promise(r=>setTimeout(()=>r(null),8000))]); } catch (eV) {}
              if (!outV) {
                const hV=await alignedHold(ckV);
                if (hV) { outV=hV; log('vavoo '+c.slug+' uso l\'ultima playlist a pezzi (ricostruzione non riuscita)'); }
              }
              if (outV) {
                // v2.32: mai una finestra piu' vecchia di quella gia' servita (condivisa)
                try { outV = await monoServe(ckV, outV, 'vavoo'); } catch (e) {}
                await fmtLockSet(ckV,'A');
                provNote('vavoo',true);
                plCacheSet(ckV,outV);
                if (srcDeadMap.has(c.slug+'|vavoo')) srcDeadMap.delete(c.slug+'|vavoo');
                lastWin.set(winKey,{prov:'vavoo',t:Date.now()});
                cbClear(c.slug,'vavoo');
                try { await plApiPut(ckV,outV); } catch (e) {}
                return R(outV,200,HLS_NO_CACHE());
              }
              if (fmtV==='A') { log('vavoo '+c.slug+' a pezzi non pronta e nessuna copia: riprovo al prossimo poll'); cbRecordFail(c.slug,'vavoo'); return null; }
            }
            await fmtLockSet(ckV,'C');
          }
          return await emitPlaylist(ckOf('vavoo'),c.slug,'vavoo',got.txt,got.used,
            Object.assign({},baseCtx,ctxIn||{},{prov:'vavoo',ref:'https://vavoo.to/',origin:'https://vavoo.to'}));
        }
        // backend respinto (audio straniero / H265): il prossimo round prende
        // un 302 play3 NUOVO (spesso un backend diverso con audio italiano)
        log('vavoo '+c.slug+' backend respinto ('+g.reason+'), flip '+(round+1)+'/'+VAVOO_LANG_FLIPS);
        roundWhy.push(String(g.reason));
        vavooURLCache.delete(c.slug);
        // v16.0: blacklista QUESTO backend (chiave stabile host+hash-flusso):
        // la catena di resolve saltera' questo backend e passera' al candidato
        // successivo (altro id / altro backend, lingua diversa)
        const bk2=c.slug+'|'+vavooBadKey(String(got.used));   // v2.0: chiave per canale (v. tryAndValidate)
        if (vavooBadUrls.size>200) vavooBadUrls.delete(vavooBadUrls.keys().next().value);
        vavooBadUrls.set(bk2,{t:Date.now()});
        if (Date.now()-t0v>12000) break;   // v16: budget flip (non oltremeta' deadline /live)
      }
      // v1.8: ULTIMA SPIAGGIA H265. Esauriti i flip, se l'unico problema
      // dell'ultimo backend e' il CODEC (audio italiano o indeterminato) si
      // serve comunque: TV e telefoni recenti decodificano HEVC e il canale
      // si Vede; il buio non si vede. Il player web rileva il supporto e
      // forza H264 quando manca; l'audio straniero resta rifiutato.
      // v2.3: NESSUN FALLBACK su altri provider (ogni canale ha il suo): il
      // canale vavoo con soli backend H265 viene SERVITO comunque. I player
      // senza HEVC passano dal fixer (strict264 -> /seg converte H265->H264
      // via ffmpeg sul PC di casa, v2.1).
      if (lastHevc) {
        // v2.4 (ristabilito da v1.9): solo backend H265 ma il canale HA
        // alternative H264 mappate -> fallback sulle SUE alternative. Il
        // fixer H264 (v2.1) resta per i canali SENZA alternative e per i
        // player strict264 su canali senza scelta.
        const hevcHasAlt=['daddy','ntv','s4u'].some(ap=>hasId(ap));
        if (hevcHasAlt && !(ctxIn&&ctxIn.forceLag)) {
          segStat.hevcFallback=(segStat.hevcFallback||0)+1;
          noteH265(c.slug+'|vavoo',true);
          whyMsg='vavoo '+c.slug+': solo backend H265 (il canale ha alternative H264)';
          log('vavoo '+c.slug+': solo backend H265 con alternative: fallback provider H264');
          markSrcDead(c.slug,'vavoo');
          return null;   // il tryList del poll prova le alternative del canale
        }
        segStat.hevcServe++;
        noteH265(c.slug+'|vavoo',true);
        log('vavoo '+c.slug+': nessun backend H264 (audio ok, senza alternative): servito H265 comunque');
        return await emitPlaylist(ckOf('vavoo'),c.slug,'vavoo',lastHevc.txt,lastHevc.used,
          Object.assign({},baseCtx,ctxIn||{},{prov:'vavoo',ref:'https://vavoo.to/',origin:'https://vavoo.to'}));
      }
      // v16.0: nessun backend italiano (o tutti morti): 503 pulito + fail-fast.
      // Il player ha le entrate Daddy/NTV del canale: l'audio straniero NON si serve.
      const vl=vavooLangLast.get(c.slug);
      whyMsg='vavoo '+c.slug+': nessun backend utilizzabile ('+(roundWhy.length?roundWhy.join(' / '):'tutti morti')+', ultima lingua '+(vl?vl.langs:'?')+')';
      log('vavoo '+c.slug+' nessun backend italiano (audio '+(vl?vl.langs:'?')+')');
      noteVavooHostResult(false);
      vavooURLCache.delete(c.slug); cbRecordFail(c.slug,'vavoo');
      vavooDeadMap.set(c.slug,Date.now()+6000);   // v2.33: era 20s (un singhiozzo di 2s diventava 20s di 503). v18: era 45s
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
            // v2.7: i seg del ponte (diretti CDN) vengono rimappati sul /seg
            // del worker: prima il player li prendeva DA SOLO e il flusso non
            // passava MAI dal worker (niente fixer/warm/retry).
            return bridgeServe(ckOf('ntv'),ntvSegsViaWorker(txt,u.origin,c.slug,strict264,SESS));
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
              // v1.2: aggiunti i messaggi REALI del ban NTV visti nei test
              // ('HTTP 429 (too many channel switches)', 'HTTP 403 upstream
              // error'): prima la regex non li prendeva e i canali restavano
              // in 503 invece di passare alla catena diretta del worker
              // (contatore switch separato sull'IP di uscita Cloudflare).
              if (/pausa ban|temporarily banned|coda switch|too many channel|HTTP 429|HTTP 403 upstream/.test(String(e&&e.message))) {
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
      // DADDY: solo player 2 (ponte a IP fisso se configurato, catena diretta
      // altrimenti). Provider KO -> 503 pulito, mai cambio provider.
      // v14.21: pool di ponti (virgola), SWR 8s, retry a freddo e cooldown.
      const daddBridges = daddyBridgePool(env);
      const daddAlt = daddBridges.length>0 && Date.now()<(daddyAltHold.get(c.daddy)||0);
      if (daddAlt) log('daddy '+c.slug+' uso l\'edge alternativo del player 2 ancora per '+Math.round(((daddyAltHold.get(c.daddy)||0)-Date.now())/1000)+'s');
      if (daddBridges.length && !daddAlt) {
        const bridgeTok=(env&&env.BRIDGE_TOKEN)?('&k='+encodeURIComponent(env.BRIDGE_TOKEN)):'';
        const qs='p=daddy&ch='+encodeURIComponent(c.daddy)+bridgeTok;
        for (const base of daddBridges) {
          if (bridgeCooling(base)) { log('daddy '+c.slug+' ponte '+bridgeHostOf(base)+' in cooldown, salto'); continue; }
          try {
            const txt=await bridgePlaylistSwr(base,qs,uaFor(c.slug+'|daddy'),25000,'ponte|daddy|'+c.daddy);
            bridgeNote(base,true);
            log('daddy '+c.slug+' playlist dal ponte '+bridgeHostOf(base));
            // v2.21: finestra del ponte FERMA da ~10s -> altro edge dello STESSO
            // player 2 (dlstreams/_econfig): la playlist fresca si serve subito.
            if (daddyBridgeWindowFrozen(c.daddy, txt) && Date.now()-(daddyAltTryAt.get(c.daddy)||0)>8000) {
              daddyAltTryAt.set(c.daddy, Date.now());
              const alt = await daddyAltEdgePlaylist(c.daddy, c.slug, txt);
              if (alt) {
                daddyCache.set(c.daddy, {url:alt.url, ref:alt.ref, origin:alt.origin, idx:1, ms:0, alt:null, exp:Date.now()+DADDY_WATCH_TTL, probeAt:Date.now()});
                daddyAltHold.set(c.daddy, Date.now()+25000);
                daddyBrWin.delete(c.daddy);
                const ccA=Object.assign({},baseCtx,ctxIn||{},{prov:'daddy',ref:alt.ref,origin:alt.origin});
                // v2.22: anche l'edge alternativo esce con i segmenti a keyframe
                // v2.31: formato bloccato per canale (a pezzi o classico)
                {
                  const rA=await daddyAlignedLocked(ckOf('daddy'),alt.txt,alt.url,ccA,alt.ref,c,winKey);
                  if (rA) { log('daddy '+c.slug+' ponte fermo: edge '+dlhdOriginOf(alt.url)+' (player 2) piu\' fresco, servito'); return rA; }
                }
                await fmtLockSet(ckOf('daddy'),'C');
                let outA=rewriteAny(alt.txt,alt.url,Object.assign({},ccA,{stateKey:c.slug+'|daddy'}));
                {
                  const linesA=outA.split('\n');
                  if (linesA[0]==='#EXTM3U')
                    linesA.splice(1,0,'#EXTVLCOPT:http-referrer='+alt.ref,'#EXTVLCOPT:http-user-agent='+uaFor(c.slug+'|daddy'));
                  outA=linesA.join('\n');
                }
                // v2.32: mai una finestra piu' vecchia di quella gia' servita
                try { outA = await monoServe(ckOf('daddy'), outA, 'daddy'); } catch (e) {}
                plCacheSet(ckOf('daddy'),outA);
                lastWin.set(winKey,{prov:'daddy',t:Date.now()});
                cbClear(c.slug,'daddy');
                try { await plApiPut(ckOf('daddy'),outA); } catch (e) {}
                log('daddy '+c.slug+' ponte fermo: edge '+dlhdOriginOf(alt.url)+' (player 2) piu\' fresco, servito');
                return R(outA,200,HLS_NO_CACHE());
              }
            }
            // v2.22: prima la playlist RICOSTRUITA a keyframe (segmenti veri
            // del player 2 rimontati in H264/TS validi). Se i dati non sono
            // abbastanza normali si torna al percorso classico (bridgeServe).
            {
              const ccB=Object.assign({},baseCtx,ctxIn||{},{prov:'daddy',ref:'https://chaosdie.net/',origin:''});
              const rB=await daddyAlignedLocked(ckOf('daddy'),txt,base,ccB,'https://chaosdie.net/',c,winKey);
              if (rB) return rB;
              await fmtLockSet(ckOf('daddy'),'C');
            }
            return bridgeServe(ckOf('daddy'),daddySegsViaWorker(txt,u.origin,c.slug,strict264,SESS));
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
      // v2.3: DUE EDGE. Il token ?s= e' IP-affine e l'_econfig risponde a
      // round-robin su piu' edge CDN: alcuni edge (es. e8975o, test 25/12)
      // rifiutano SEMPRE con 403. Prima un edge sfortunato = 503 + memo 45s
      // (canale buio finche' la sonda non trovava un edge buono, 5-15s). Ora
      // al KO della playlist si riapre la catena UNA volta (edge nuovo, budget
      // catena nuovo): recupero in ~3-6s senza passare dal 503. Solo sul serve
      // del player (i tick del pump/warm restano a 1 tentativo: leggeri).
      // v2.5: UNA sola catena per tentativo (era 2 sul serve). Il round-robin
      // edge interno (v2.4: 3 draw per base) copre gia' il caso 'edge
      // sfortunato'; la seconda catena erano solo altri 16-24s sprecati con
      // l'embed 403 da IP Cloudflare.
      const daddyMaxAtt=1;
      let du=null, dr=null, txt=null;
      for (let datt=0; datt<daddyMaxAtt && !txt; datt++) {
        du=await daddyResolve(c.daddy,c.slug);
        dr=daddyRefOf(c.daddy);
        if (!du||!/\.m3u8/i.test(du)) {
          // v2.3: il resolve stesso e' morto (spesso: l'_econfig ha dato un
          // edge CDN che rifiuta SEMPRE il 403 e la catena ha consumato il
          // budget catena sui 3 domini watch): SI RIPROVA CON UNA CATENA NUOVA
          // (econfig nuovo = edge diverso) invece di sparare il 503.
          if (datt<daddyMaxAtt-1) { log('daddy '+c.slug+' resolve KO: seconda catena (edge nuovo)'); continue; }
          break;
        }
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
        if ((!txt||txt.indexOf('#EXTM3U')<0)&&datt<daddyMaxAtt-1) {
          daddyCache.delete(c.daddy);   // l'edge che rifiuta non si riprova: catena NUOVA al tentativo dopo
          log('daddy '+c.slug+' playlist KO su '+dlhdOriginOf(du)+': secondo tentativo con edge nuovo');
        }
      }
      if (!du||!txt||txt.indexOf('#EXTM3U')<0) {
        daddyCache.delete(c.daddy);
        // whyMsg con firma 'playlist KO dopo' (pattern fonte-morta, v18):
        // fail-fast 45s + sonda bg + fallback sulle alternative del canale (v2.4).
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
        if (v.onlyHevc) {
          noteH265(c.slug+'|daddy',true); segStat.hevcBlock++;
          // v2.4 (ristabilito da v1.9): master solo-HEVC con alternative
          // H264 mappate -> fallback; senza alternative si serve + fixer.
          const hevcHasAlt=['vavoo','ntv','s4u'].some(ap=>hasId(ap));
          if (hevcHasAlt && !(ctxIn&&ctxIn.forceLag)) {
            whyMsg='daddy '+c.slug+': master solo H265 (il canale ha alternative H264)';
            log('daddy '+c.slug+': master solo H265 con alternative: fallback provider H264');
            markSrcDead(c.slug,'daddy');
            return null;
          }
          log('daddy '+c.slug+': master solo H265: servito (fixer H264 per i player strict264)');
        }
      }
      const cc=Object.assign({},baseCtx,ctxIn||{},{prov:'daddy',ref:dr.ref,origin:dr.origin});
      let published=[];
      if (!pchk.isMaster&&pchk.segs.length) {
        const plan=pickWindow(pchk.segs.map(s=>s.dur||pchk.upTarget),'daddy',c.slug,forceSegs,wide);
        published=pchk.segs.slice(-plan.count);
        // v1.2: WARM LEGGERO sui refresh del pump (come emitPlaylist): solo
        // l'ultimo pezzo pubblicato. Il warm completo resta al primo serve.
        const daddyLight=!!(ctxIn&&(ctxIn.refresh||ctxIn.quick));
        if (published.length&&!daddyLight) {
          try { bg(() => warmSeg(absSegUrl(published[0].url,du),cc)); } catch (e) {}
        } else if (published.length) {
          try { if (subFree(12)) bg(() => warmSeg(absSegUrl(published[published.length-1].url,du),cc)); } catch (e) {}
        }
        if (!daddyLight) {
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
      }
      // v2.22: prima la playlist RICOSTRUITA a keyframe (segmenti veri del
      // player 2 rimontati); se non possibile, riscrittura classica.
      {
        const rD=await daddyAlignedLocked(ckOf('daddy'),txt,du,cc,dr.ref,c,winKey);
        if (rD) return rD;
        await fmtLockSet(ckOf('daddy'),'C');
      }
      const body=rewriteAny(txt,du,Object.assign({},cc,{stateKey:c.slug+'|daddy'}));
      const lines=body.split('\n');
      if (lines[0]==='#EXTM3U')
        lines.splice(1,0,'#EXTVLCOPT:http-referrer='+dr.ref,'#EXTVLCOPT:http-user-agent='+uaFor(c.slug+'|daddy'));
      let out=lines.join('\n');
      // v2.32: mai una finestra piu' vecchia di quella gia' servita
      try { out = await monoServe(ckOf('daddy'), out, 'daddy'); } catch (e) {}
      plCacheSet(ckOf('daddy'),out);
      lastWin.set(winKey,{prov:'daddy',t:Date.now()});
      cbClear(c.slug,'daddy');
      return R(out,200,HLS_NO_CACHE());
    }
  };
  // v1.0: IL POLL NON ASPETTA MAI IL PROVIDER (fine schermate di caricamento).
  // Tre casi:
  //   1) cache fresca (<=PL_FRESH): serve subito, il pump la tiene cosi'
  //   2) cache in grazia (<=PL_GRACE): serve subito + pump in background
  //      (s4u ha grazia lunga: il suo ponte impiega 14-15s a servire)
  //   3) niente cache / oltre grazia: si rivalida in linea come in v17
  //      (single-flight: N spettatori = 1 fetch) e il pump parte dopo.
  // Il pump rinfresca ogni PL_CADENCE ms col passo di UNO spettatore vero:
  // il player non vede mai un poll lento e la finestra avanza senza strappi
  // (max eta' servita = grazia, e solo quando l'upstream e' in difficolta').
  // ?nf=1 salta le cache (diagnostica).
  const pumpSpecOf = prov => ({ key:c.slug+'|'+prov+'|'+(u.searchParams.get('sf')||''),
    cadence:(PL_CADENCE[prov]||2500), run:()=>provs[prov]({refresh:true}),
    timeoutMs:(prov==='s4u'?35000:15000) });
  if (!u.searchParams.get('nf')) {
    // v1.1: TRE LIVELLI, WARM-KEEP SEMPRE ATTIVO. Il poll NON aspetta MAI il
    // provider se esiste una playlist buona: (1) memoria dell'isolate,
    // (2) Cache API condivisa tra isolate dello stesso colo (il fix al
    // caos multi-isolate: tutte servono la STESSA finestra), (3) inline solo
    // a freddo (mai durante il play). La finestra resta servibile fino a
    // WARM_KEEP_MS (45s) mentre il mini-pump rinfresca in background: mai
    // piu' 503 o cambi provider mid-play (i flip vavoo->daddy con seq che
    // saltava da 17977158xx a 90xx erano QUESTO).
    const cacheCands=[[chosen,ckOf(chosen)]];
    // v2.4 (ristabilito): anche la FINESTRA dell'alternativa servita di recente
    // (lastWin): chi riprende un canale in fallback riparte SUBITO dalla
    // finestra gia' calda del provider che lo sta servendo, non da zero.
    const lw0=lastWin.get(winKey);
    if (lw0&&lw0.prov&&lw0.prov!==chosen) cacheCands.push([lw0.prov,ckOf(lw0.prov)]);
    for (const [prov0,ck0] of cacheCands) {
      // v1.5: morte dichiarata batte cache. Un provider memoizzato 'fonte
      // morta' (srcDead 45s) NON viene servito da cache neanche se la sua
      // finestra e' fresca: prima la cache appena riempita da bridgeServe
      // eludeva il fallback e la finestra congelata restava in play.
      // v2.0: ...MA una finestra APPENA rinfrescata (eta <= PL_FRESH) si serve
      // lo stesso (cache buona buttata = 503 con finestra in mano).
      // v2.3: SENZA FALLBACK il memo non instrada piu' nulla: la finestra bona
      // resta servibile fino a EMERGENCY_STALE_MS (30s) mentre la sonda bg
      // guarisce la fonte. Le finestre CONGELATE restano protette comunque:
      // bridgeFp le purga con invalidatePlCacheForLoop.
      let ent0=plCache.get(ck0);
      if (!ent0) { const api0=await plApiGet(ck0); if (api0) { ent0=api0; plCache.set(ck0,api0); } }
      if (!ent0) continue;
      if (srcDeadHit(c.slug,prov0) && Date.now()-ent0.t>EMERGENCY_STALE_MS) continue;
      const age0=Date.now()-ent0.t;
      const freshMs=PL_FRESH[prov0]||2500;
      const graceMs=PL_GRACE[prov0]||12000;   // v1.4: eta' reale per provider (v1.2: min 45s = finestre morte servite troppo a lungo)
      if (age0<=graceMs) {
        let out0=antiRewindServe(winKey,ent0,graceMs);
        // v2.32: guardia anti-rewind CONDIVISA tra isolate (v. monoServe)
        try { out0=await monoServe(ck0,out0,prov0); } catch (e) {}
        if (age0<=freshMs) segStat.freshServe++; else segStat.swrServe++;
        swrPoll(pumpSpecOf(prov0));
        // v2.3: auto-keepalive SOLO qui (serve da cache: il canale guardato e'
        // gia' su, nessuna catena inline in gara). Prima partiva all'inizio di
        // OGNI /live e la catena daddy del ka faceva saltare il resolve del
        // canale richiesto (v. header v2.3).
        if (AUTO_KA_ON_TRAFFIC) autoKaSlice(env, c.slug+'|'+prov0);
        return R(out0,200,HLS_NO_CACHE());
      }
    }
    // v1.2: EMERGENCY STALE SERVE (eta 45-75s). La grazia e' scaduta MA esiste
    // ancora una finestra buona: invece di mandare il poll IN LINEA per fino a
    // 28s (lo schermo di caricamento = il blocco percepito), si prova un quick
    // refresh da 2.5s e se non torna si serve comunque l'ultima finestra
    // buona mentre il pump riarma in background. I segmenti restano validi:
    // /seg rinnova i token al 404. Oltre i 75s si rivaluta davvero in linea.
    let emergency=null;
    for (const [prov0,ck0] of cacheCands) {
      // v2.3: come sopra (v2.0: finestra appena rinfrescata <= PL_FRESH resta
      // servibile; ora l'orizzonte e' EMERGENCY_STALE_MS: senza fallback il
      // memo non serve a instradare, solo a non servire finestre MORTE)
      let ent0=plCache.get(ck0);
      if (!ent0) { const api0=await plApiGet(ck0); if (api0) { ent0=api0; plCache.set(ck0,api0); } }
      if (!ent0) continue;
      const staleMax0=(prov0==='s4u')?S4U_STALE_MAX_MS:EMERGENCY_STALE_MS;   // v2.27
      if (srcDeadHit(c.slug,prov0) && Date.now()-ent0.t>staleMax0) continue;
      const age0=Date.now()-ent0.t;
      if (age0<=staleMax0) { emergency={prov0,ent0,age0,staleMax0}; break; }
    }
    if (emergency) {
      swrPoll(pumpSpecOf(emergency.prov0));
      if (AUTO_KA_ON_TRAFFIC) autoKaSlice(env, c.slug+'|'+emergency.prov0);   // v2.3: v. serve da grazia
      try {
        const quick=await withTimeout(provs[emergency.prov0]({quick:true}),QUICK_REFRESH_MS,emergency.prov0+' quick');
        if (quick) return quick;
      } catch (e) {}
      let outEm=antiRewindServe(winKey,emergency.ent0,emergency.staleMax0||EMERGENCY_STALE_MS);
      try { outEm=await monoServe(ckOf(emergency.prov0),outEm,emergency.prov0); } catch (e) {}
      segStat.swrServe++;
      segStat.emergencyServe=(segStat.emergencyServe||0)+1;
      log('emergency serve stale '+ckOf(emergency.prov0)+' eta '+Math.round(emergency.age0/1000)+'s');
      return R(outEm,200,HLS_NO_CACHE());
    }
  }

  // v2.28: PREWARM IN BACKGROUND ALL'APERTURA RIMOSSO. Partiva solo su
  // isolate nuovo (lw assente) e faceva partire una SECONDA catena provider
  // identica a quella in linea, nello stesso istante: avvio lento e doppie
  // richieste alla fonte su OGNI provider. La catena in linea qui sotto e'
  // l'unica che serve la playlist. (Il prewarm della pagina /player resta.)

  // v10.46: stanza esclusiva non ha bisogno di awaitFirst (nessun fallback che aspetta)
  const awaitFirst=false;

  let lastErr='nessun provider provato';
  let firstErrObj=null;
  // v1.4: whyMsg e' ora dichiarata in cima a live() (fix TDZ, vedi baseCtx).
  // v2.4: FALLBACK RISTABILITO, SENZA CASCATA. La v2.3 aveva rimosso OGNI
  // fallback e sul deploy reale il risultato e' stato il buio ('non si vede
  // niente'): la catena diretta daddy dagli IP Cloudflare e' KO e i 19 canali
  // ?p=daddy + i 2 s4u erano morti TUTTI. Ora:
  //   - il provider fisso (c.prov / ?p=) resta IL PRIMARIO: si prova SEMPRE
  //     per primo e si RIPRENDE il canale da solo appena guarisce (la sonda
  //     bg ogni 5s pulisce la memo appena la fonte torna);
  //   - se la FONTE del canale e' dichiarata morta, il canale usa le SUE
  //     alternative mappate (c.daddy/c.ntv/c.vv...), ordinate per salute;
  //   - ANTI-CASCATA v18 (39 canali che invadono il provider altrui): CAP
  //     di 8 canali per provider in fallback attivo (90s), oltre il cap 503
  //     pulito. I canali VERI di quel provider non vengono piu' soffocati.
  const ALT_ORDER=['daddy','vavoo','ntv','s4u'];
  const altListOf=()=>ALT_ORDER.filter(ap=>ap!==chosen&&hasId(ap));
  const orderedAlts=()=>{
    const alts=altListOf();
    // v2.4: salute del provider (per-isolate): chi ha appena servito passa
    // prima; chi ha 2+ KO di fila senza successi recenti finisce in coda
    // (resta provabile: e' solo ordine, mai esclusione).
    const score=p=>{ const h=provHealth.get(p); if (!h) return 1; if (h.streak>=2 && Date.now()-h.ko<45000 && (!h.ok||h.ko>h.ok)) return 0; return h.ok?2:1; };
    alts.sort((a,b)=>score(b)-score(a));
    // v2.5: per un canale DADDY l'alternativa naturale e' NTV (stesso stream,
    // id identici): passa SEMPRE per prima, le altre restano in ordine di salute.
    if (tryList[0]==='daddy') { const ix=alts.indexOf('ntv'); if (ix>0) alts.splice(0,0,alts.splice(ix,1)[0]); }
    // v2.13: provider SOSPETTO (verdetto probe nokey: flusso che il decoder
    // hardware del player non apre) in CODA. Misurato sul caso reale: primario
    // vavoo (pulito) morto sul momento -> fallback su daddy (marcio) -> canale
    // morto ANCHE con il sospetto attivo, perche' l'ordine di fallback non lo
    // sapeva. Se c'e' almeno un'alternativa pulita, il fallback la preferisce.
    // Mai esclusione totale: se sono TUTTI sospetti l'ordine non cambia (il
    // canale resta guardabile come in v2.10).
    {
      const clean=alts.filter(p=>!suspectHit(c.slug+'|'+p));
      if (clean.length&&clean.length<alts.length) {
        const sus=alts.filter(p=>suspectHit(c.slug+'|'+p));
        alts.length=0; alts.push(...clean,...sus);
        probeStat.switch++;   // v2.13: anche la scelta del fallback conta (visibile in /stats)
        log('fallback '+c.slug+': '+sus.join(',')+' sospetto(i), in coda (flusso corrotto)');
      }
    }
    return alts;
  };
  const tryList=[chosen];
  // v2.15: nessun fallback automatico tra provider (indipendenti). L'unica
  // alternativa ammessa e' per flusso CORROTTO (probe nokey): fonti
  // indipendenti pulite, S4U per prima poi vavoo (mai daddy/ntv: stesso
  // chaosdie del provider daddy). Si aggiungono solo in quel caso.
  const extendTryList=()=>{};
  // v2.18: niente pushCorruptAlts: tryList resta il SOLO provider scelto.
  for (let ti=0; ti<tryList.length; ti++) {
    const prov=tryList[ti];
    if (ti>0) {
      segStat.srcFallback=(segStat.srcFallback||0)+1;
      log('FALLBACK '+c.slug+': '+prov+' (fonte '+tryList[0]+' corrotta o non disponibile)');
    }
    // v2.3->v2.4: fonte morta (memo 45s): salto immediato + sonda bg di
    // auto-guarigione (che pulisce la memo appena la fonte torna).
    if (srcDeadHit(c.slug,prov)) {
      lastErr=prov+' fonte morta (memo)';
      roomRecordFail(c.slug,prov);
      // v2.3: sonda bg ogni 5s sulla fonte morta (auto-guarigione: appena la
      // sonda serve, emitPlaylist pulisce la memo e il canale torna al suo
      // provider PRIMARIO al poll dopo — il fallback non e' mai definitivo).
      const dk=c.slug+'|'+prov, dnow=Date.now();
      if (dnow-(deadProbeAt.get(dk)||0)>5000) {
        deadProbeAt.set(dk,dnow);
        try { bg(async()=>{ try { const rp=await withTimeout(provs[prov]({refresh:true}),20000,'deadprobe'); if (!rp) provNote(prov,false); } catch (e) { provNote(prov,false); } }); } catch (e2) {}
      }
      extendTryList();
      continue;
    }
    // v13.1: budget/deadline per provider (s4u: 65/70s, altri: 28/30s)
    const isS4U=(prov==='s4u');
    const provDeadline=isS4U?LIVE_DEADLINE_S4U:LIVE_DEADLINE_MS;
    const provTimeout=isS4U?PROV_TIMEOUT_S4U:PROV_TIMEOUT_MS;
    const remaining=provDeadline-(Date.now()-t0Live);
    if (remaining<3000) break;
    // v2.4: s4u in FALLBACK solo con budget sufficiente: senza ponte la
    // catena gate+watch richiede 30-60s (avviarla con 10s rimasti = solo
    // spreco); col ponte configurato basta poco (il ponte serve in 1-2s).
    if (ti>0 && prov==='s4u') {
      const hasS4uBridge=s4uBridgePool(env).length>0;
      if ((!hasS4uBridge&&remaining<25000)||(hasS4uBridge&&remaining<6000)) {
        lastErr='s4u fallback saltato: budget rimasto '+Math.round(remaining/1000)+'s';
        continue;
      }
    }
    // v2.4: il primario non si mangia TUTTO il budget quando il canale ha
    // alternative: 12s restano per il fallback (v2.3: catena daddy appesa
    // per 28s = 503 senza manco arrivare a provare ntv/vavoo).
    let effTimeout=Math.min(provTimeout,remaining);
    // v2.5: 15s riservati alle alternative (era 12): con il primario lento il
    // fallback partiva stretto e moriva col timeout in mano. s4u escluso: la
    // sua catena gate+watch e' lunga per costruzione (65s di budget suo).
    if (ti===0 && tryList.length===1 && altListOf().length && prov!=='s4u') effTimeout=Math.min(effTimeout,Math.max(9000,remaining-15000));
    try {
      const res=await withTimeout(provs[prov]({}),effTimeout,prov+' timeout');
      if (res) {
        // v2.18: rimossa la verifica sincrona che cambiava provider. Il probe
        // in background (in /seg) resta solo per statistica/log.
        provNote(prov,true);
        srcDeadMap.delete(c.slug+'|'+prov);
        if (ti>0) {   // v2.4: servito da alternativa: stanza attiva sul SERVING provider
          activateRoom(c.slug,prov);
          fallbackActive.set(c.slug+'|'+prov,Date.now());
          segStat.fbServe=(segStat.fbServe||0)+1;
          log('FALLBACK OK '+c.slug+': servito da '+prov+' (primario '+tryList[0]+')');
        }
        swrPoll(pumpSpecOf(prov));
        return res;
      }
      provNote(prov,false);
      lastErr=whyMsg||(prov+': null');
      roomRecordFail(c.slug,prov);
      // v2.0 (ristabilito v2.4): la 'morte dichiarata' si memoizza SOLO se il
      // canale ha alternative mappate (il memo serve al FALLBACK; senza
      // alternative servirebbe solo a buttare la cache buona e sparare 503
      // per 45s — visto dal vivo su rai-1/canale-5/tv8). Il fail-fast resta.
      // v2.4: le alternative si provano SEMPRE dopo un KO del primario (anche
      // senza 'verdetto di morte': un timeout non deve lasciare il canale al
      // buio quando il canale HA alternative — v18 lo escludeva, ma e' la
      // causa dei 'non si vede niente' su primari lenti tipo vavoo 12-21s).
      if (srcDeadVerdict(prov,lastErr)) { if (altListOf().length) markSrcDead(c.slug,prov); if (/backend non-live/.test(String(lastErr))) markSrcNonLive(c.slug,prov); }
      extendTryList();
    } catch (e) {
      const msg=e&&e.message?e.message:String(e);
      provNote(prov,false);
      lastErr=prov+': '+msg;
      roomRecordFail(c.slug,prov);
      if (!firstErrObj&&/FREEZE/i.test(msg)) firstErrObj=msg;
      if (msg.indexOf('timeout')>=0) cbRecordFail(c.slug,prov);
      // v2.4: come sopra — memo morte solo a verdetto, ma alternative sempre
      // provate dopo il KO (timeout compreso: la7 vavoo 18s -> daddy serve).
      if (srcDeadVerdict(prov,msg)) { if (altListOf().length) markSrcDead(c.slug,prov); }
      extendTryList();
    }
  }

  // v1.7: ULTIMA CHANCE NON-LIVE. Se la fonte scelta e' stata dichiarata morta
  // per 'backend non-live' (ritardo enorme) MA TUTTE le alternative sono KO,
  // il canale finiva in 503 a raffica = caricamento eterno. Dottrina del file:
  // 'meglio un canale in ritardo che il buio'. Si attiva per 5 minuti il modo
  // forzato-lag: il backend in ritardo viene servito comunque (e il pump lo
  // tiene vivo); alla scadenza si ritenta il fallback (magari l'alternativa e'
  // tornata). Il motivo 'non-live' e' ricordato in memo dedicata: al poll
  // successivo lastErr sara' 'fonte morta (memo)' e la regex da sola non basta.
  if (chosen==='vavoo' && srcDeadHit(c.slug,chosen)
      && (srcDeadNonLiveHit(c.slug,chosen) || /non-live/.test(String(lastErr)))
      && Date.now()-t0Live < LIVE_DEADLINE_MS-3000) {
    forcedLagSet(c.slug);
    try {
      const res=await withTimeout(provs[chosen]({forceLag:true}),
        Math.min(PROV_TIMEOUT_MS,LIVE_DEADLINE_MS-(Date.now()-t0Live)),chosen+' forceLag');
      if (res) {
        srcDeadMap.delete(c.slug+'|'+chosen);
        srcDeadNonLive.delete(c.slug+'|'+chosen);
        log('ULTIMA CHANCE '+c.slug+': '+chosen+' in ritardo servito comunque (alternative KO, modo forzato 5\')');
        swrPoll(pumpSpecOf(chosen));
        return res;
      }
    } catch (e) {}
  }

  // v10.42: graceful retry (v13: solo il provider FISSO del canale) - se il
  // provider e' KO ma ha servito di recente, ri-servi la SUA ultima playlist
  // buona invece di un errore. Mai playlist di altri provider.
  // v13.7: lo stream NON deve morire per un errore passeggero. La playlist
  // buona resta servibile finche' i suoi segmenti sono ancora validi
  // (s4u: biglietto 150s) e per piu' richieste di fila (max 3), non una
  // sola volta.
  for (const prov of [chosen]) {
    const ck=ckOf(prov);
    const ent=plCache.get(ck);
    if (ent) {
      const age=Date.now()-ent.t;
      // v17.0: grazia 45s per TUTTI (oltre: playlist con segmenti gia'
      // morti, token ruotato = 404 a raffica = freeze).
      // v1.5: grazia REALE per provider. I token vavoo (sunshine) muoiono in
      // 12-30s: servire la sua playlist di 40s fa = 404 a raffica = freeze.
      // s4u tiene (biglietto 150s), ntv/daddy 35s.
      const graceMs = prov==='vavoo' ? 20000 : (prov==='s4u' ? 45000 : 35000);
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
          let outG=ent.txt;
          try { outG=await monoServe(ck,outG,prov); } catch (e) {}
          return R(outG,200,HLS_NO_CACHE());
        }
      }
    }
  }

  // v2.33: ULTIMA FINESTRA BUONA prima del 503 (nessuna schermata di errore se
  // il provider e' KO per qualche secondo: si serve l'ultima playlist valida
  // della diretta, condivisa tra isolate, finche' e' giovane; il pump riprova).
  try {
    const outL = await monoLast(ckOf(chosen));
    if (outL) { segStat.monoLast = (segStat.monoLast || 0) + 1; return R(outL, 200, HLS_NO_CACHE()); }
  } catch (e) {}
  // v13.0: errore PULITO HTTP 503 (prima: 200 + testo = il player apriva la
  // "playlist" di testo e restava NERO senza dire niente).
  // v2.4: il 503 arriva solo dopo primario E alternative del canale KO (o CAP
  // raggiunto): gli altri canali sui LORO provider non c'entrano.
  return R('ERRORE 503: provider '+chosen.toUpperCase()+' KO per '+c.name+
    ' (e alternative del canale KO o piene). Ultimo: '+lastErr+
    '\nLa fonte si riporta su da sola (sonda ogni 5s). Riprova tra qualche secondo. Dettagli: /why?ch='+c.slug,503,TXT());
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
  if (ctx.sess) u+='&s='+encodeURIComponent(ctx.sess);   // v2.7: istanza temporanea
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
    // v2.8: LA QUALITA' NON SI BUTTA VIA. Prima si cancellavano TUTTE le
    // varianti HEVC appena ne esisteva una H264: se l'unica 1080p era H265 e
    // l'H264 era 720p, il player restava a 720p. Ora una variante HEVC si
    // toglie SOLO se esiste una variante H264 almeno altrettanto alta
    // (risoluzione, o banda se la risoluzione manca): la 1080p H265 resta in
    // lista e il fixer del PC la serve in H264 ALLA STESSA qualita'. Per i
    // player strict264 (senza HEVC) resta il filtro severo di prima.
    const qOf=v=>{ const rm=v.line.match(/RESOLUTION=(\d+)x(\d+)/);
      if (rm) return parseInt(rm[1],10)*parseInt(rm[2],10); return v.bw||0; };
    const avc=allVideo.filter(v=>!isHevc(v));
    const bestAvc=Math.max.apply(null,avc.map(qOf));
    const strict=!!(ctx&&ctx.strict264);
    const filtered=allVideo.filter(v=>!isHevc(v)||(qOf(v)>bestAvc&&!strict));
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
// v1.6: lag REALE senza bisogno di PDT: vavoo usa MEDIA-SEQUENCE = epoch unix
// (il nome stesso dei segmenti e' <hash>_<epoch>.ts) => lag = adesso -
// (seq + durata finestra). Vale per qualunque provider con seq epoch-like;
// se la seq non e' epoch (es. parte da 0) torna null = guardia inerte.
// Plausibilita': lag in [-60,7200], altrimenti la base e' arbitraria.
function epochLagOf(p) {
  try {
    if (!p || p.isMaster || !p.segs || !p.segs.length) return null;
    const pdt = srcLagOf(p);
    if (pdt != null) return pdt;                  // PDT (se presente) vince
    if (!(p.upSeq > 1500000000)) return null;    // seq non-epoch: niente stima
    let tot = 0;
    for (const s of p.segs) tot += (s.dur || p.upTarget || 4);
    // v1.8: s4u (via ponte) usa MEDIA-SEQUENCE epoch in MILLISECONDI (13
    // cifre): prima il lag veniva 'implausibile' -> null = guardia cieca.
    const seqSec = p.upSeq > 1e12 ? p.upSeq / 1000 : p.upSeq;
    const lag = Date.now()/1000 - (seqSec + tot);
    if (lag < -60 || lag > 86400) return null;     // implausibile: base arbitraria (24h tetto: i replay esistono)
    return Math.max(0, lag);
  } catch (e) { return null; }
}
// v1.6: riga di report del lag reale per canale (epoch/PDT) per /debug
function lagReportLine() {
  try {
    const out=[];
    for (const [k,e] of lagMemo) {
      if (Date.now()-e.t<LAG_TTL_MS) out.push(k.split('|')[0]+'('+k.split('|')[1]+')='+Math.round(e.lag)+'s');
    }
    return out.sort().slice(0,14).join(' | ');
  } catch (e) { return ''; }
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
  noteServedSeq(ctx&&ctx.ch,ctx&&ctx.prov,seq);
  let version=p.upVersion||1;
  if (p.map&&version<6) version=6;
  const out=['#EXTM3U','#EXT-X-VERSION:'+version,'#EXT-X-TARGETDURATION:'+p.upTarget,'#EXT-X-MEDIA-SEQUENCE:'+seq];
  // v17.0: START NEGATIVO = LIVE EDGE. RFC 8216: TIME-OFFSET positivo/0 =
  // dall'INIZIO della playlist (= segmento piu' VECCHIO della finestra!),
  // NEGATIVO = dalla FINE dell'ultimo segmento (= live edge).
  // v2.2: -2 SEGMENTI (era -1.2/-2s). Il CDN sunshine serve un pezzo appena
  // pubblicato con 8-21s di primo byte: il player che parte sul bordo chiede
  // pezzi FREDDI e il buffer non si riempe mai (blocco 'ogni 3x2'). A -2
  // segmenti ogni pezzo che il player chiede e' stato pubblicato 2x prima:
  // il pump lo ha gia' scaldato e /seg e' istantaneo. hls.js usa
  // liveSyncDuration (2 segmenti, vedi player), EXT-X-START copre Safari e
  // gli altri player nativi. Delay totale = lag fonte + ~2 segmenti.
  {
    const tgT=(p.upTarget||4);
    // v2.30: se i segmenti sono lunghi (target >= 8s, es. Daddy 865/861/868 da 10s)
    // il bordo puo' restare fermo 10-12s: -10s non basta (stallo visto in hls.js).
    // Si parte 2 segmenti dietro (16-20s). Sotto 8s resta tutto come prima.
    const off=tgT>=8?(Math.min(16,tgT*1.5)):(Math.round(Math.min(10,Math.max(6,tgT*1.5))*10)/10);   // v2.31: 15 s per target 10 s (era 20: -5 s di ritardo, il bordo fermo e' 12 s max)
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
// il ticket (s4u) o il token ntv/vavoo sono scaduti. Qui si prende il nuovo e
// si ricostruisce la STESSA URL del segmento: il player non si accorge di
// niente e non riparte da capo.
async function refreshSegUrl(ch, prov, target, ref) {
  const c = findCh(ch);
  if (!c) return null;
  const baseOf = s => s.substring(0, s.lastIndexOf('/') + 1);
  const oldBase = baseOf(target);
  const tail = target.slice(oldBase.length);
  try {
    if (prov === 'daddy') {
      // v2.21: nuovo _econfig (altro edge) per lo STESSO flusso: si tiene lo
      // stesso nome file del segmento e si cambia solo la base (edge).
      if (!c.daddy) return null;
      const cand = await withTimeout(Promise.resolve(daddyCastResolve(c.daddy, c.slug, {n:0})), 5000, 'daddy refresh').catch(()=>null);
      if (cand && cand.url) {
        const nb = baseOf(cand.url);
        if (nb && nb !== oldBase) {
          daddyCache.set(c.daddy, {url:cand.url, ref:cand.ref, origin:cand.origin, idx:1, ms:cand.ms||0, alt:null, exp:Date.now()+DADDY_WATCH_TTL, probeAt:Date.now()});
          log('refresh daddy ' + ch + ': altro edge ' + String(cand.url).split('/')[2]);
          return nb + tail;
        }
      }
      return null;
    }
    if (prov === 'pc') {
      // v2.23: token partite.cc scaduto/ruotato: nuovo token, stesso file
      if (!c.pc) return null;
      const tk = await pcToken(c.pc, true);
      const fn = tail.split('?')[0].split('/').pop();
      if (!fn) return null;
      return 'https://' + (tk.r || 'p7') + '.streamhostingcdn.top/stream/' + c.pc + '/' + fn +
        '?token=' + encodeURIComponent(tk.token) + '&exp=' + tk.exp + '&ark_r=' + (tk.r || 'p7');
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
// --- v2.1: FIXER LOCALE H265->H264 (PC di casa via tunnel Cloudflare) -------
//   POST {LOCAL_FIX_URL}/fix?mode=auto|repair  header x-fixer-token
//   body = byte del segmento -> risposta video/mp2t H264 (pass se era gia'
//   H264, conversione ffmpeg se H265, riparazione se rotto con mode=repair).
const FIXER_MAX_IN=40*1024*1024;      // = MAX_INPUT del fixer
// v2.7: FIXER ANTI-CASCATA. Prima fixerDeadUntil era GLOBALE: un solo pezzo
// rifiutato (413 troppo grande / 422 senza video) o un timeout metteva il
// fixer IN PAUSA per TUTTI i canali per 60s = effetto a cascata (un canale
// con un pezzo anomalo spegneva la conversione anche agli altri). Ora la
// pausa e' PER CANALE|PROVIDER (45s) e scatta SOLO su errore di rete/5xx
// (PC spento, tunnel giu'); 413/422 = pezzo non trattabile, NESSUNA pausa.
const fixerDeadMap=new Map();         // fk (ch|prov) -> until
const FIXER_PAUSE_MS=45*1000;
const fixerDeadFor=fk=>{ if(!fk) return false; const t=fixerDeadMap.get(fk); return !!(t&&Date.now()<t); };
const fixerDeadSet=(fk,ms)=>{ if(fk) fixerDeadMap.set(fk,Date.now()+(ms||FIXER_PAUSE_MS)); };
function fixerDeadNextIn(){ let min=Infinity; for(const [,t] of fixerDeadMap) if(t>Date.now()&&t<min) min=t; return isFinite(min)?Math.ceil((min-Date.now())/1000):0; }
const fixerStat={sent:0,fixed:0,repair:0,fail:0};
// v2.6: FIXER DI DEFAULT NEL CODICE (stessa cura di DADDY_BRIDGE in v2.5).
// Le variabili del pannello sono gia' andate perse una volta (deploy GitHub
// senza keep_vars) e quando mancano il fixer resta SPENTO senza dire niente
// = 'il flusso H265 non passa dal PC, non esce nemmeno nei log'. Ora:
//   LOCAL_FIX_URL assente  -> default qui sotto
//   LOCAL_FIX_URL = ''     -> fixer SPENTO (pannello: stringa vuota)
//   LOCAL_FIX_URL = url    -> usa quella del pannello
//   LOCAL_FIX_TOKEN assente/vuoto -> default (= FIXER_TOKEN del .bat)
// Se cambi password: cambiala QUI e nel avvia-fixer.bat insieme.
const LOCAL_FIX_URL_DEF='https://fixer.miofixer.ccwu.cc';
const LOCAL_FIX_TOKEN_DEF='Fixer-2026-7Kq9xLm2';
function fixerCfg(env) {
  const hasU=!!(env&&Object.prototype.hasOwnProperty.call(env,'LOCAL_FIX_URL'));
  const u=hasU?String(env.LOCAL_FIX_URL||''):'';
  if (hasU&&u==='') return null;          // stringa vuota nel pannello = SPENTO
  const url=u||LOCAL_FIX_URL_DEF;         // assente = default nel codice
  const t=String((env&&env.LOCAL_FIX_TOKEN)||'');
  const out={url:String(url).replace(/\/+$/,''),tok:t||LOCAL_FIX_TOKEN_DEF};
  FIXER_CFG_LAST=out;                     // v2.13: la ricordiamo per i probe in background
  return out;
}
let FIXER_CFG_LAST=null;                   // v2.13: ultima config vista da una richiesta
function fixerCfgLast(){ return FIXER_CFG_LAST||fixerCfg(null); }   // v2.13
function fixerCfgSource(env) {   // v2.6: per /debug (non mostra la password)
  const hasU=!!(env&&Object.prototype.hasOwnProperty.call(env,'LOCAL_FIX_URL'));
  if (hasU&&String(env.LOCAL_FIX_URL||'')==='') return 'SPENTO (LOCAL_FIX_URL vuota nel pannello)';
  const url=String((hasU&&env.LOCAL_FIX_URL)||LOCAL_FIX_URL_DEF).replace(/\/+$/,'');
  return url+' [url '+(hasU?'pannello':'default nel codice')+' | token '+((env&&env.LOCAL_FIX_TOKEN)?'pannello':'default nel codice')+']';
}
// v2.7: ESITI DIFFERENZIATI. Prima ogni esito non-OK era 'null' e il chiamante
// metteva la pausa fixer: un 413 (pezzo > 40MB) o 422 (pezzo senza video)
// spegneva il fixer a TUTTI i canali pur essendo il PC sano. Ora:
//   {buf}    = convertito/riparato OK
//   {noFix}  = pezzo non trattabile (413/422): NON e' un guasto del fixer,
//              NESSUNA pausa, si serve l'originale
//   null     = fixer KO (rete/5xx/timeout/risposta sporca): pausa per canale
async function fixerFix(cfg,buf,mode) {
  try {
    const r=await fetchT(cfg.url+'/fix?mode='+(mode==='repair'?'repair':(mode==='sanitize'?'sanitize':'auto')),
      {method:'POST',headers:{'x-fixer-token':cfg.tok,'content-type':'video/mp2t'},body:buf},32000);
    if (r.status===413||r.status===422) return {noFix:true};
    if (!r.ok) return null;
    const out=new Uint8Array(await r.arrayBuffer());
    // v2.11: x-fixer-action dice COSA ha fatto il PC (sanitize-ok | sanitize |
    // pass-nokey | h264 | ripara | pass): il chiamatore decide il priming.
    if (out&&out.length>=188&&out[0]===0x47)
      return {buf:out, action:(r.headers&&r.headers.get)?(r.headers.get('x-fixer-action')||''):''};
    return null;
  } catch (e) { return null; }
}
async function seg(u,req,env) { countReq('seg');
  if (u.searchParams.get('v')) return await segAligned(u, env);   // v2.22: segmento rimontato a keyframe
  const target=u.searchParams.get('u');
  if (!target) return R('uso: /seg?u=<url>',200,TXT());
  if (!hostAllowed(target)) return R('host non consentito',403,TXT());
  const ref=u.searchParams.get('ref')||'https://thedaddy.li/';
  const ch=u.searchParams.get('ch')||'';
  const prov=u.searchParams.get('p')||'';
  const strict264=u.searchParams.get("strict264")==="1";
  const hevcWant=u.searchParams.get('hevc')==='1';   // v2.7: opt-out ESPPLICITO (HEVC nativo, il PC non si tocca)
  const sess=u.searchParams.get('s')||'';            // v2.7: istanza temporanea del canale aperto
  if (sess) sessTouchSeg(sess);   // il pezzo servito tiene viva l'istanza (90s)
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
  // v2.8: 'Range: bytes=0-' (aperto da zero) = il player vuole TUTTO il pezzo:
  // si chiede l'intero 200 all'upstream cosi' il pezzo puo' passare dal fixer
  // (un 206 parziale non e' convertibile). Un range VERO (bytes=1000-) resta
  // tale. Rispondere 200 a 'bytes=0-' e' lecito (RFC 7233: il server puo'
  // ignorare il Range).
  let range=h['Range']||null;
  if (range && /^bytes=0-\s*$/i.test(range)) { range=null; delete h['Range']; }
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
  // v2.6: sonda in bg quando il verdetto MANCA o e' VECCHIO (>5'): un
  // backend vavoo puo' flippare su H265 a meta' stream e la memo ferma su
  // 'H264' teneva il fixer spento fino a 30 minuti. Con verdetto fresco non
  // si fa nulla (costo zero).
  // v2.7: la sonda parte per OGNI player (prima solo strict264: i player
  // esterni e i browser con HEVC non popolavano MAI la memo = il fixer non
  // partiva mai per loro). Con &hevc=1 niente sonda: quel player vuole HEVC.
  if (ch && prov && !hevcWant && (!h265Known(ch+'|'+prov) || h265MemoAge(ch+'|'+prov)>5*60*1000)) {
    bg(() => probeH265(ch,prov,effTarget,{ref,origin:o||''}));
  }
  let r=null, attempts=0, validatedBuf=null, signed=null;
  const maxAttempts = prov==='s4u' ? 3 : (prov==='daddy' ? 3 : 2);  // v13.7: s4u 3 tentativi; v2.21: daddy 3 (pausa breve + edge nuovo)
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
    // v2.21: DADDY - il CDN risponde 401/403/404 per brevi finestre (rate-limit
    // dell'edge): pausa breve e si riprova lo STESSO pezzo; all'ultimo
    // tentativo si prova un ALTRO edge dello stesso flusso (player 2).
    if (prov==='daddy' && ch && (r.status===401||r.status===404||r.status===410||r.status===403)) {
      if (attempts<maxAttempts) {
        if (attempts>=maxAttempts-1) {
          try {
            const nu=await refreshSegUrl(ch,prov,effTarget,ref);
            if (nu&&nu!==effTarget) { log('seg '+(ch||'?')+'/daddy '+r.status+': altro edge, riprovo'); effTarget=nu; continue; }
          } catch (e) {}
        }
        await new Promise(rs=>setTimeout(rs, 350));
        continue;
      }
      try { invalidatePlCacheForLoop(ch,prov); } catch (e) {}
      recordSegFail(ch,prov);
      return R('upstream '+r.status,r.status,TXT());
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
    if (r.status===429 || r.status===503 || (prov==='daddy' && (r.status===500||r.status===502||r.status===504))) {
      segStat.cdnBlip++;
      // v18.0: un blip del CDN (429/503) NON passa subito al player: un retry
      // breve recupera quasi sempre. s4u no: il suo 429 e' un vero blocco
      // anti-burst, ritentarlo lo allunga. v2.21: daddy 3 tentativi con pausa
      // crescente (test produzione 29/12: blip 503 del CDN per ~40s, a sprazzi).
      if (prov!=='s4u' && attempts<maxAttempts) {
        await new Promise(rs=>setTimeout(rs, 350*attempts));
        continue;
      }
      try { if (prov==='daddy' && ch) invalidatePlCacheForLoop(ch,prov); } catch (e) {}
      return R('upstream '+r.status,r.status,TXT());
    }
    // v13.8: validazione su OGNI tentativo se il corpo e' gia' in memoria
    // (prima solo al secondo tentativo: il primo pezzo guasto passava).
    if (r.ok && !range && isVideoCt(ct) && (attempts>=2 || signed.buf)) {
      try {
        // v17.0: buffer di controllo solo se piccolo (<=STREAM_SEGS_MIN) o gia'
        // in memoria; i grandi restano in streaming (valutarli tutti = di nuovo
        // il buffer integrale che gelava il player).
        // v2.7: all'ULTIMO tentativo si legge fino a 40MB (MAX_INPUT del fixer):
        // anche i pezzi GRANDI corrotti finiscono al PC per la riparazione
        // (prima solo quelli <=2MB gia' in memoria = i grandi rotti passavano
        // al player senza riparazione). La validazione costa nulla (12 pacchetti).
        let ab = signed.buf || null;
        if (!ab) {
          const cl0=parseInt(r.headers.get('content-length')||'0',10);
          if (cl0<=STREAM_SEGS_MIN || (attempts>=maxAttempts && cl0<=FIXER_MAX_IN))
            ab=await r.arrayBuffer();
        }
        if (ab) {
          const v = validateSegment(new Uint8Array(ab));
          if (!v.ok) {
            segStat.segCorrupt++;
            log('seg-corrupt '+(ch||'?')+'/'+(prov||'?')+': '+v.reason);
            recordSegFail(ch,prov);
            if (attempts<maxAttempts) continue;
            // v2.1: ultima spiaggia: RIPARAZIONE sul fixer locale (mode=repair
            // = ricodifica ffmpeg del pezzo rotto). Se riesce il player riceve
            // un pezzo sano invece di un 502.
            // v2.7: pausa PER CANALE (era globale: un pezzo rotto spegneva il
            // fixer a tutti) e 413/422 senza pausa (pezzo non trattabile).
            const fc0=fixerCfg(env);
            const fk0=ch+'|'+prov;
            if (fc0 && !fixerDeadFor(fk0) && ab.byteLength>=188) {
              fixerStat.sent++;
              const rep=await fixerFix(fc0,ab,'repair');
              if (rep&&rep.buf) { fixerStat.repair++;
                return new Response(rep.buf,{status:200,headers:{'content-type':'video/mp2t',
                  'access-control-allow-origin':'*','cache-control':'no-cache, no-store, must-revalidate'}});
              }
              fixerStat.fail++;
              if (!(rep&&rep.noFix)) fixerDeadSet(fk0);   // KO vero (rete/5xx): pausa SOLO questo canale
            }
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
  // v2.1: FIXER H264. Player senza HEVC (strict264) su canale H265 (o fix=1
  // esplicito): il pezzo va al riparatore locale e torna H264. I pezzi H264
  // sani NON toccano il fixer (zero carico sul PC di casa); se il fixer non
  // risponde si serve l'originale (meglio H265 che buio) e si riprova dopo 45s.
  // v2.6/v2.7: CONVERGENZA DI DEFAULT per OGNI player (VLC, app TV, browser):
  // il pezzo H265 va al PC sempre, non solo strict264. strict264 in piu' chiede
  // alla CDN la variante H264 con stripHevc; &hevc=1 = opt-out esplicito (HEVC
  // nativo, il PC non si tocca: lo mette il player web quando il browser
  // decodifica HEVC da solo). La RIPARAZIONE dei corrotti resta per tutti.
  // v2.8: il verdetto NON si eredita piu' dal canale (memo) perche' un canale
  // puo' mischiare varianti 720p H264 e 1080p H265: il codec si guarda su
  // OGNI pezzo (sbirciata 128KB qui sotto). Dettagli nel blocco v2.8.
  let outBuf = validatedBuf || (signed && signed.buf);
  const fixForced=u.searchParams.get('fix')==='1';
  const fc=fixerCfg(env);
  const fk=ch+'|'+prov;
  // v2.8: SBIRCIATA SU OGNI PEZZO. La memo H265 e' per canale|provider, ma un
  // canale puo' avere piu' varianti (720p H264 + 1080p H265): la sonda seguiva
  // una variante sola, segnava 'H264' e i pezzi 1080p H265 passavano al player
  // SENZA mai toccare il PC ('alcuni canali sono ancora H265 perche' hanno il
  // 1080p'). Ora il codec si guarda PEZZO PER PEZZO, memo o no:
  //   - corpo gia' in mano (validazione)      -> controllo diretto
  //   - canale H265 noto / strict264 / fix=1  -> pezzo intero (max 40MB)
  //   - tutti gli altri (memo H264 compresa)  -> si leggono 128KB, bastano per
  //     il codec: H265 -> pezzo intero al PC -> H264 alla STESSA risoluzione;
  //     H264 -> i 128KB letti + il resto in streaming (content-length intatto,
  //     zero carico extra). &hevc=1 resta l'opt-out esplicito del player web.
  const wantFix=fixForced||(ch&&prov&&!hevcWant);
  if (fc && !range && r.ok && wantFix && !fixerDeadFor(fk)) {
    // H265 confermato: il pezzo va al PC e torna H264; se il PC e' KO si serve
    // l'originale (meglio H265 che il buio) con pausa SOLO su questo canale.
    const fixAndServe=async src => {
      noteH265(fk,true);
      fixerStat.sent++;
      const fx=await fixerFix(fc,src,'auto');
      if (fx&&fx.buf) {
        fixerStat.fixed++;
        if (sess) sessFixed(sess);   // v2.7: contatore dell'istanza del canale
        hh['content-length']=String(fx.buf.byteLength);
        hh['content-type']='video/mp2t';
        return new Response(fx.buf,{status:200,headers:hh});
      }
      fixerStat.fail++;
      if (!(fx&&fx.noFix)) fixerDeadSet(fk);   // KO vero (rete/5xx): pausa SOLO questo canale; 413/422 niente
      hh['content-length']=String(src.byteLength);
      return new Response(src,{status:200,headers:hh});
    };
    const codecOf=src => tsParseVideoCodec(src.subarray(0,131072));
    // v2.13: niente piu' sanitizeEntry/lettura-intera/ricodifica-sospetti: il
    // pezzo H264 si serve STREAMING come v2.10 e la TESTA (max PROBE_HEAD)
    // va al PC in BACKGROUND per il verdetto (v. fireProbe): il player non
    // aspetta mai il PC, il canale marcio cambia provider al poll dopo.
    let probeWanted=false;   // v2.13: si decide nella sbirciata (solo per H264)
    try {
      if (outBuf) {
        // corpo intero gia' in mano: si decide subito, niente sbirciata
        const src=outBuf instanceof Uint8Array?outBuf:new Uint8Array(outBuf);
        if (src.length>=188&&src[0]===0x47) {
          const codec=codecOf(src);
          if (fixForced||codec==='h265'||codec==='both') return await fixAndServe(src);
          if (codec==='h264') {
            noteH265(fk,false);
            fireProbe(fk,ch,prov,sess,fc,src.subarray(0,PROBE_HEAD));   // v2.13: verdetto in background, zero attesa
          }
          hh['content-length']=String(src.byteLength);
          return new Response(src,{status:200,headers:hh});
        }
        return R('upstream corrotto',502,TXT());   // corpo letto e non valido
      }
      // canale H265 gia' noto (o strict264/fix forzato): pezzo intero, max 40MB
      if (h265Bad(fk)||strict264||fixForced) {
        const cl=parseInt(r.headers.get('content-length')||'0',10);
        if (cl&&cl<=FIXER_MAX_IN) {
          const src=new Uint8Array(await r.arrayBuffer());
          if (src.length>=188&&src[0]===0x47) {
            const codec=codecOf(src);
            if (fixForced||codec==='h265'||codec==='both') return await fixAndServe(src);
            if (codec==='h264') {
              noteH265(fk,false);
              fireProbe(fk,ch,prov,sess,fc,src.subarray(0,PROBE_HEAD));   // v2.13: verdetto in background, zero attesa
            }
            hh['content-length']=String(src.byteLength);
            return new Response(src,{status:200,headers:hh});
          }
          return R('upstream corrotto',502,TXT());
        }
        // pezzo oltre i 40MB (raro): si sbircia come tutti gli altri
      }
      // SBIRCIATA: 128KB per guardare il codec di OGNI pezzo (memo 'H264' compresa)
      if (r.body&&r.status===200) {
        const rd=r.body.getReader();
        const heads=[]; let hn=0;
        while (hn<131072) { const {done,value}=await rd.read(); if (done) break; heads.push(value); hn+=value.length; }
        if (hn>=188) {
          const head=new Uint8Array(hn); let hp=0;
          for (const c of heads) { head.set(c,hp); hp+=c.length; }
          if (head[0]===0x47) {
            const codec=codecOf(head);
            if (codec==='h265'||codec==='both') {
              const parts=heads.slice(); let tot=hn, over=false;
              while (true) {
                const {done,value}=await rd.read();
                if (done) break;
                parts.push(value); tot+=value.length;
                if (tot>FIXER_MAX_IN) { over=true; break; }
              }
              if (!over) {
                const whole=new Uint8Array(tot); let wp=0;
                for (const c of parts) { whole.set(c,wp); wp+=c.length; }
                return await fixAndServe(whole);
              }
              // pezzo oltre i 40MB del fixer: sotto si serve head+resto tale e quale
            } else if (codec==='h264') {
              noteH265(fk,false);
              // v2.13: si decide QUI se sondare la testa in background: il
              // pezzo continuera' a scorrere in streaming uguale a v2.10.
              probeWanted = !!(fc && !fixerDeadFor(fk) && !suspectHit(fk) && !probeStateOf(fk));
            }
          }
        }
        // H264 (o codec ignoto): i 128KB letti + il resto in streaming
        // v2.13: TEE silenzioso (max PROBE_HEAD): mentre il pezzo scorre al
        // player si colleziona la testa; a fine flusso parte il verdetto in
        // BACKGROUND. Zero attesa aggiunta per il player (streaming intatto).
        const teeOn=probeWanted; const teeArr=[]; let teeN=0;
        const rest=new ReadableStream({
          async start(controller) {
            for (const c of heads) {
              try { controller.enqueue(c); } catch (e) { try { rd.cancel(); } catch (e2) {} return; }
              if (teeOn && teeN<PROBE_HEAD) { teeArr.push(c); teeN+=c.length; }
            }
            try {
              while (true) {
                const {done,value}=await rd.read();
                if (done) break;
                controller.enqueue(value);
                if (teeOn && teeN<PROBE_HEAD) { teeArr.push(value); teeN+=value.length; }
              }
            } catch (e) {}
            try { controller.close(); } catch (e) {}
            if (teeOn && teeN>=150*1024) {
              try {
                const head=new Uint8Array(teeN); let wp=0;
                for (const c of teeArr) { head.set(c,wp); wp+=c.length; }
                fireProbe(fk,ch,prov,sess,fc,head.subarray(0,PROBE_HEAD));   // v2.13: dopo l'ultimo byte: costo zero per il player
              } catch (e) {}
            }
          },
          cancel() { try { rd.cancel(); } catch (e) {} }
        });
        return new Response(rest,{status:200,headers:hh});
      }
    } catch (e) {
      // lettura/sbirciata fallita col body gia' consumato: errore pulito,
      // il player ritenta il pezzo
      return R('upstream corrotto (lettura pezzo)',502,TXT());
    }
  }
  if (outBuf) {
    hh['content-length']=String(outBuf.byteLength);
    return new Response(outBuf,{status:200,headers:hh});
  }
  return new Response(r.body,{status:r.status,headers:hh});
}

// --- DIAGNOSTICA -----------------------------------------------------------
async function resolveForDiag(prov,c) {
  if (prov==='pc') {
    if (!c.pc) return null;
    try {
      const pl=await pcPlaylist(c.pc,c.slug);
      return {url:pl.url,headers:pcHeaders(),label:'PARTITE.CC'};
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
  for (const prov of ['s4u','ntv','vavoo','daddy','pc']) {
    const mapped=prov==='s4u'?!!c.s4u:prov==='ntv'?!!c.ntv:prov==='daddy'?!!c.daddy:prov==='pc'?!!c.pc:!!(c.vv||c.vavoo||c.vid6||c.vid7);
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
    for (const prov of ['pc','ntv','vavoo','daddy','s4u']) {
      const has=prov==='s4u'?!!c.s4u:prov==='ntv'?!!c.ntv:prov==='daddy'?!!c.daddy:prov==='pc'?!!c.pc:!!(c.vv||c.vavoo||c.vid6||c.vid7);
      if (has) L.push(await codecOne(c,prov));
    }
    return L.join('\n');
  }
  if (!all) return L.concat(['/codec?ch=<slug> | /codec?all=1&page=N']).join('\n');
  const per=2, start=(page-1)*per, slice=CHANNELS.slice(start,start+per);
  L.push('pagina '+page+'/'+Math.ceil(CHANNELS.length/per),'');
  for (const c of slice) {
    L.push('--- '+c.name+' ---');
    for (const prov of ['pc','ntv','vavoo','daddy','s4u']) {
      const has=prov==='s4u'?!!c.s4u:prov==='ntv'?!!c.ntv:prov==='daddy'?!!c.daddy:prov==='pc'?!!c.pc:!!(c.vv||c.vavoo||c.vid6||c.vid7);
      if (has) L.push(await codecOne(c,prov));
    }
    L.push('');
  }
  if (start+per<CHANNELS.length) L.push('>>> /codec?all=1&page='+(page+1));
  return L.join('\n');
}
async function player(u,P,env) {
  const ch=u.searchParams.get('ch')||'sky-sport-f1';
  const c=findCh(ch);
  if (!c) return R('Canale non trovato: '+ch,404,TXT());
  // v2.3: PREWARM del provider FISSO del canale all'apertura della pagina:
  // la catena parte in bg PRIMA che hls.js chieda /live (0.3-1s dopo). Con i
  // single-flight (ntvApiFlight / daddyFlight / vavooResolveFlight) il /live
  // si aggancia alla STESSA catena gia' in volo: l'avvio non paga piu' i 5-25s
  // del resolve a freddo e nessuna catena viene duplicata. Solo ntv/daddy/
  // vavoo (s4u non si tocca: rate limit del gate PoW).
  try {
    const pp=String(c.prov||'').toLowerCase();
    if (pp==='ntv'||pp==='daddy'||pp==='vavoo') bg(() => preWarmProv(pp, c, env));
  } catch (e) {}
  const wide=u.searchParams.get('w')==='1';
  const strict264=u.searchParams.get("strict264")==="1";
  const d=parseInt(u.searchParams.get('d')||'0',10);
  const qs=c.slug+(wide?'&w=1':'')+((d>=1&&d<=8)?'&d='+d:'')+(strict264?'&strict264=1':'');
  // v13.8: la durata vera del pezzo puo' essere nota per QUALSIASI provider
  // fisso del canale (prima si guardavano solo ntv e vavoo).
  const a=chAdapt.get(adaptKey(c.slug,c.prov||'daddy'))||chAdapt.get(adaptKey(c.slug,'daddy'))||
          chAdapt.get(adaptKey(c.slug,'vavoo'))||chAdapt.get(adaptKey(c.slug,'ntv'))||
          chAdapt.get(adaptKey(c.slug,'s4u'));
  const sd=(a&&a.segDur)?a.segDur:4;
  // v2.21: DELAY PIU' BASSO, misurato nel test browser 5 min (canali Daddy,
  // segmenti da ~3.8s serviti in ~150ms dal worker): il player stava 12s
  // dietro il live edge con buffer 5-12s. Ora sync = 2 segmenti con FONDO 8s,
  // CAP 20s (era fondo 12, cap 25) e maxLat = sync+10 (era +15): ~4s in meno
  // di ritardo, buffer 3-8s, il pump scalda i pezzi prima che il player li
  // chieda. Se il player resta indietro oltre maxLat salta al bordo (1.5x).
  const sync=Math.max(4,Math.min(20,Math.round(sd*2)));   // v2.27: 2 segmenti, fondo 4 (s4u 2s -> 4s), CAP 20
  const maxLat=sync+10;   // v2.21: sync+10 (era sync+15)
  const html=`<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${c.name}</title><script src="https://cdn.jsdelivr.net/npm/hls.js@latest"><\/script>
<style>*{box-sizing:border-box}body{margin:0;background:#000;display:flex;flex-direction:column;justify-content:center;align-items:center;min-height:100vh;font-family:monospace}
video{width:100%;max-width:1200px;background:#000}
.c{position:fixed;top:10px;left:10px;color:#fff;background:rgba(0,0,0,.85);padding:14px;border-radius:8px;font-size:12px;line-height:1.7;z-index:999}
.ok{color:#4CAF50}.err{color:#f44336}.load{color:#FFC107}</style></head><body>
<div class="c"><div><b>${c.name}</b></div>
<div>${VER} | sync ${sync}s (2 segmenti) | delay = lag fonte + ${sync}s | cache ${SEG_CACHE_TTL}s</div>
<div id="st" class="load">Caricamento...</div><div id="q"></div><div id="bf"></div><div id="sn"></div><div id="pt"></div><div id="ur"></div><div id="dc"></div><div id="cx"></div></div>
<video id="v" controls autoplay muted playsinline></video>
<script>
var v=document.getElementById('v'),st=document.getElementById('st'),q=document.getElementById('q'),
bf=document.getElementById('bf'),sn=document.getElementById('sn'),pt=document.getElementById('pt'),
ur=document.getElementById('ur'),dc=document.getElementById('dc'),cx=document.getElementById('cx');
var src='${P}/live?ch=${qs}';
var hevcOk=false;
try{hevcOk=!!((window.MediaSource&&MediaSource.isTypeSupported&&(MediaSource.isTypeSupported('video/mp4; codecs="hvc1.1.6.L93.B0"')||MediaSource.isTypeSupported('video/mp4; codecs="hev1.1.6.L93.B0"')))||(v.canPlayType&&(v.canPlayType('video/mp4; codecs="hvc1.1.6.L93.B0"')||v.canPlayType('application/vnd.apple.mpegurl'))));}catch(e){}
var h264forced=false;try{h264forced=localStorage.getItem('tvnow-h264')==='1';}catch(e){}
if(h264forced)hevcOk=false;   // v2.6: scelta manuale (vince sul rilevamento)
cx.style.cursor='pointer';cx.title='clicca per cambiare';
cx.textContent=h264forced?'H264 FORZATO dal PC (clicca: torna HEVC)':'HEVC: '+(hevcOk?'supportato, flusso NATIVO (clicca: forza H264 dal PC)':'non supportato, H264 via PC locale');   // v2.0: ora DOPO il calcolo (prima stampava sempre 'non supportato')
cx.onclick=function(){try{localStorage.setItem('tvnow-h264',h264forced?'0':'1');}catch(e){}location.reload();};
// v2.7: il browser che decodifica HEVC prende il flusso NATIVO (&hevc=1:
// il PC di casa non converte nulla); senza HEVC si chiede H264 (strict264:
// prima dalla CDN, se manca converte il PC). Gli ALTRI player (VLC, app TV)
// non mandano nessun flag: da v2.7 la convergenza H265->PC e' il DEFAULT.
if(!hevcOk&&src.indexOf('strict264')<0){src+=(src.indexOf('?')>=0?'&':'?')+'strict264=1';}
else if(hevcOk&&src.indexOf('hevc=')<0&&src.indexOf('strict264')<0){src+=(src.indexOf('?')>=0?'&':'?')+'hevc=1';}
var lastSN=-1,stalls=0,lastTime=-1,tStalls=0,underruns=0,tFirst=-1,disc=0,frags=0,bytes=0;
if(Hls.isSupported()){
  var h=new Hls({debug:false,enableWorker:true,lowLatencyMode:false,backBufferLength:60,
    liveSyncDuration:${sync},liveMaxLatencyDuration:${maxLat},maxLiveSyncPlaybackRate:1.5,
    maxBufferLength:30,  // v1.2: era 20. Piu' runway contro le pause upstream 25-35s
    maxMaxBufferLength:60,   // v1.2: era 45
    maxBufferSize:200000000,maxBufferHole:0.5,capLevelToPlayerSize:true,autoStartLoad:true,   // v1.7: 0.3->0.5 (default hls.js): i micro-buchi si saltano senza micro-stallo
    startFragPrefetch:true,   // v1.7: il primo fragment parte mentre il manifest viene analizzato (avvio piu' rapido)
    startLevel:-1,abrEwmaDefaultEstimate:1500000,   // v1.7: 1.2->1.5Mbps: avvio a livello stabile, meno rimbalzi ABR (scatti iniziali)
    manifestLoadingTimeOut:20000,manifestLoadingMaxRetry:8,manifestLoadingRetryDelay:600,
    levelLoadingTimeOut:20000,levelLoadingMaxRetry:8,levelLoadingRetryDelay:600,
    fragLoadingTimeOut:30000,fragLoadingMaxRetry:8,fragLoadingRetryDelay:300,   // v1.7: 600->300ms: dopo un blip il retry arriva prima (anti-scatti)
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
      else{v.currentTime=Math.max(0,be0-1.5);tryPlay();}   // v1.4: MAI reload (ricominciare da capo = caricamento eterno)
    }
    // v13.8: se il video resta fermo 8s il player si riprende da solo
    // (prima restava fermo per sempre). Ordine: salta nel buffer che c'e',
    // poi ricarica i pezzi, poi ricarica la pagina.
    // v1.5: MAI reload nemmeno con playhead NaN (nessun metadato): salto nel
    // buffer se esiste, altrimenti tryPlay (il reload riparte da zero =
    // caricamento eterno).
    if(!isFinite(t)){if(be0>1.5){v.currentTime=Math.max(0,be0-1.5);}tryPlay();return;}
    // v13.9: playhead OLTRE il buffer (timestamp fuori scala, visto su dazn-1:
    // currentTime 3271156s e buffer negativo -> video fermo). Si riporta il
    // playhead dentro il buffer invece di restare fermi o ricaricare a vuoto.
    if(tStalls>2&&be0>1&&t>be0+1){v.currentTime=Math.max(0,be0-1.5);
      st.textContent='Playhead fuori buffer: salto al live';st.className='load';tryPlay();}
    if(tStalls>8&&Date.now()-lastFix>20000){
      lastFix=Date.now();fixed++;
      var be=v.buffered.length?v.buffered.end(v.buffered.length-1):0;
      if(be>t+2){v.currentTime=be-1.5;st.textContent='Salto al buffer';st.className='load';}
      else{st.textContent='Recupero automatico '+fixed;st.className='load';
        try{h.stopLoad();h.startLoad();}catch(e){}}   // v1.5: unificato il doppio else (SyntaxError) e tolto il reload nel catch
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
//   1) rinnova il materiale di accesso (token ntv, biglietto s4u, URL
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
const KA_PROV_ORDER = ['s4u', 'ntv', 'vavoo', 'daddy'];
// v1.1: NTV torna nel keepalive (era escluso in v14.14). Il problema non era
// il keepalive ma la RAFFICA: 26 switch senza pacing bannava l'IP del ponte.
// Ora: passaggio NTV con 8s TRA I CANALI e UNA volta ogni ~25 minuti
// (marker globale via Cache API: i token del ponte vivono 30'). Le altre
// volte i canali NTV non vengono toccati = zero switch = zero ban.
const KA_PACE_MS = { s4u: 1200, ntv: 8000, vavoo: 120, daddy: 120 };
const KA_REPORT_URL = 'https://keepalive.internal/last-report';
const NTV_WARM_MARKER = 'https://warm.internal/ntv-at';
const VAVOO_WARM_BASE = 'https://warm.internal/vavoo/';
async function ntvWarmDue() {
  try {
    if (!SEGCACHE) return true;
    const r = await SEGCACHE.match(new Request(NTV_WARM_MARKER));
    if (!r) return true;
    const j = await r.json().catch(() => null);
    return !j || !j.t || (Date.now() - j.t > 25 * 60 * 1000);
  } catch (e) { return true; }
}
async function ntvWarmMark() {
  try { if (SEGCACHE) await SEGCACHE.put(new Request(NTV_WARM_MARKER),
    new Response(JSON.stringify({ t: Date.now() }),
      { headers: { 'content-type': 'application/json', 'cache-control': 'max-age=3600' } })); } catch (e) {}
}
// v1.1: WARM VAVOO RIUTILIZZABILE. Il keepalive salva anche la playlist RAW
// del canale in Cache API (condivisa): il primo spettatore serve da qui
// (zero resolve, zero fetch CDN = avvio istantaneo invece dei 3-19s misurati).
async function kaWarmVavooSave(slug, txt, used) {
  try {
    if (!SEGCACHE || !slug || !txt) return;
    await SEGCACHE.put(new Request(VAVOO_WARM_BASE + encodeURIComponent(slug)),
      new Response(JSON.stringify({ txt: String(txt), used: String(used || ''), t: Date.now() }),
        { headers: { 'content-type': 'application/json', 'cache-control': 'max-age=120' } }));
  } catch (e) {}
}
async function kaWarmVavooGet(slug) {
  try {
    if (!SEGCACHE || !slug) return null;
    const r = await SEGCACHE.match(new Request(VAVOO_WARM_BASE + encodeURIComponent(slug)));
    if (!r) return null;
    const j = await r.json().catch(() => null);
    if (!j || !j.txt || !j.t) return null;
    if (Date.now() - j.t > 20000) return null;   // v1.4: warm buono solo se <20s (oltre: avvio onesto, non finestra morta)
    return j;
  } catch (e) { return null; }
}
const KA = { runs: 0, cursor: 0, last: null, byProv: new Map() };
function kaHas(c, p) {
  return p === 's4u' ? !!c.s4u : p === 'ntv' ? !!c.ntv :
    p === 'daddy' ? !!c.daddy : p === 'pc' ? !!c.pc : !!(c.vv || c.vavoo || c.vid6 || c.vid7);
}
// Elenco delle coppie canale+provider: prima quelle col provider FISSO del
// canale (sono quelle che il player usa davvero), poi tutte le altre.
// v1.1: NTV dentro (v. nota KA_PACE_MS): quando il passaggio NTV e' dovuto
// (marker ~25 min), le coppie NTV vanno IN TESTA al giro.
async function kaPairs() {
  const fixed = [], other = [], ntv = [];
  for (const c of CHANNELS) for (const p of KA_PROV_ORDER) {
    if (!kaHas(c, p)) continue;
    if (p === 'ntv') { ntv.push({ p, slug: c.slug }); continue; }
    (c.prov === p ? fixed : other).push({ p, slug: c.slug });
  }
  const due = await ntvWarmDue();
  return due ? ntv.concat(fixed, other) : fixed.concat(other);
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
// v1.1: scalda LA VIA CHE /live USA DAVVERO: daddy/ntv via PONTE quando e'
// configurato (il token ?s= / il token NTV sono legati all'IP del ponte:
// scaldare la catena diretta dal worker era inutile), vavoo via resolve
// normale + salvataggio warm riutilizzabile.
async function kaCheckPair(c, prov, ctx, env) {
  const t0 = Date.now();
  const out = { p: prov, ch: c.slug, ok: false, ms: 0, segs: 0, err: '' };
  try {
    let url = '', headers = null, txt = '';
    if (prov === 'ntv') {
      const ntvBridges = (env && ntvBridgePool(env)) || [];
      if (ntvBridges.length) {
        // v1.1: via PONTE (la via vera): scalda i token/cache del ponte.
        // Il bridgePlaylistSwr del worker salva anche in plCache+Cache API.
        const bridgeTok = (env && env.BRIDGE_TOKEN) ? ('&k=' + encodeURIComponent(env.BRIDGE_TOKEN)) : '';
        const qs = 'p=ntv&ch=' + encodeURIComponent(c.ntv) + bridgeTok;
        let lastE = null;
        for (const base of ntvBridges) {
          if (bridgeCooling(base)) continue;
          try {
            ctx.spent += 2;
            const t1 = await bridgePlaylistSwr(base, qs, uaFor(c.slug + '|ntv'), 22000, 'ponte|ntv|' + c.ntv);
            txt = t1; lastE = null; break;
          } catch (e) { lastE = e; if (e && e.ponteAlive) break; bridgeNote(base, false); }
        }
        if (lastE) throw lastE;
        if (txt && txt.indexOf('#EXTM3U') >= 0) {
          out.ok = true; out.segs = (txt.match(/#EXTINF/g) || []).length;
          out.ms = Date.now() - t0; return out;
        }
        throw new Error('ntv ponte: nessuna playlist');
      }
      ctx.spent++;
      const tk = await ntvToken(c.ntv, c.slug);
      url = tk.m3u8; headers = getBrowserHeaders(tk.ref, c.slug + '|ntv');
    } else if (prov === 'vavoo') {
      ctx.spent += 3;   // v1.1: contiamo le fetch REALI (302+valida+playlist+sonda): il budget
      // deve rispettare il limite di 50 subrequest dell'evento, altrimenti il
      // cron moriva a meta' giro con 'Too many subrequests'
      const vu = await vavooResolveCh(c, c.vavoo || '');
      if (!vu) throw new Error('vavoo non risolto');
      url = vu; headers = vavooHeaders({ 'User-Agent': 'VAVOO/1.0' });
      // v1.1: playlist RAW salvata in Cache API + GUARDIA LINGUA GIA' FATTA:
      // il primo spettatore serve da qui senza sonda (avvio istantaneo) e il
      // warm e' gia' valido (backend italiano, H264).
      try {
        const rW = await fetchPlaylistSmart(vu, headers, 8000);
        if (rW.ok) {
          const tW = await rW.text();
          if (tW && tW.indexOf('#EXTM3U') >= 0) {
            const gW = await vavooLangGuard(c.slug, tW, vu);   // memo 10min: /live non ripete la sonda
            if (gW) { out.ok = false; out.err = 'backend ' + (gW.reason || 'respinto') + ' (guardia)'; out.ms = Date.now() - t0; return out; }
            out.ok = true; out.segs = (tW.match(/#EXTINF/g) || []).length; out.ms = Date.now() - t0;
            kaWarmVavooSave(c.slug, tW, vu);
            return out;
          }
        }
      } catch (e) {}
    } else if (prov === 'daddy') {
      const daddBridges = (env && daddyBridgePool(env)) || [];
      if (daddBridges.length) {
        // v1.1: via PONTE (la via vera): scalda la catena watch del ponte.
        const bridgeTok = (env && env.BRIDGE_TOKEN) ? ('&k=' + encodeURIComponent(env.BRIDGE_TOKEN)) : '';
        const qs = 'p=daddy&ch=' + encodeURIComponent(c.daddy) + bridgeTok;
        let lastE = null;
        for (const base of daddBridges) {
          if (bridgeCooling(base)) continue;
          try {
            ctx.spent += 2;
            const t1 = await bridgePlaylistSwr(base, qs, uaFor(c.slug + '|daddy'), 25000, 'ponte|daddy|' + c.daddy);
            txt = t1; lastE = null; break;
          } catch (e) { lastE = e; if (e && e.ponteAlive) break; bridgeNote(base, false); }
        }
        if (lastE) throw lastE;
        if (txt && txt.indexOf('#EXTM3U') >= 0) {
          out.ok = true; out.segs = (txt.match(/#EXTINF/g) || []).length;
          out.ms = Date.now() - t0; return out;
        }
        throw new Error('daddy ponte: nessuna playlist');
      }
      ctx.spent++;
      const du = await daddyResolve(c.daddy, c.slug, true);
      if (!du) throw new Error('daddy non risolto');
      const dr = daddyRefOf(c.daddy);
      url = du; headers = getBrowserHeaders(dr.ref, c.slug + '|daddy');
    } else if (prov === 'pc') {
      if (!c.pc) throw new Error('pc non mappato');
      ctx.spent += 1;
      const pl = await pcPlaylist(c.pc, c.slug);
      txt = pl.txt;
      out.ok = true; out.segs = (txt.match(/#EXTINF/g) || []).length; out.ms = Date.now() - t0;
      return out;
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
    }
    if (!txt) {
      ctx.spent++;
      const r0 = await fetchT(url, { headers, cf: { cacheTtl: 0, cacheEverything: false }, redirect: 'follow' }, 8000);
      if (!r0.ok) throw new Error(prov + ' playlist HTTP ' + r0.status);
      txt = await r0.text();
      if (txt.indexOf('#EXTM3U') < 0) throw new Error(prov + ' playlist non valida');
      out.segs = (txt.match(/#EXTINF/g) || []).length;
    }
    out.ok = true; out.ms = Date.now() - t0;
  } catch (e) {
    out.ms = Date.now() - t0;
    out.err = String((e && e.message) || e).slice(0, 120);
  }
  return out;
}
async function keepAlive(opts) {
  opts = opts || {};
  const env = opts.env || {};
  const trigger = opts.trigger || 'cron';
  const envBudget = parseInt(env.KA_FETCH_BUDGET || '', 10);
  const budget = Math.max(2, parseInt(opts.budget || '', 10) || envBudget || KA_DEFAULT_BUDGET);
  const maxPairs = parseInt(opts.maxPairs || '', 10) || 0;   // v1.1: slice limitata (auto-trigger)
  const deadline = Date.now() + (opts.deadlineMs || (trigger === 'cron' ? KA_CRON_DEADLINE_MS : KA_MANUAL_DEADLINE_MS));
  const t0 = Date.now();
  const onlyP = String(opts.prov || '').toLowerCase();
  let pairs = await kaPairs();
  if (onlyP) pairs = pairs.filter(x => x.p === onlyP);
  if (opts.noNtv) pairs = pairs.filter(x => x.p !== 'ntv');   // v1.1: le fette automatiche NON fanno switch NTV
  if (opts.avoid) pairs = pairs.filter(x => (x.slug + '|' + x.p) !== opts.avoid);   // v2.3: mai la coppia appena servita
  // v2.7: ISTANZE ATTIVE (anti-cascata). Mentre un canale viene guardato il
  // cron NON tocca IL SUO provider: niente switch-ban NTV per IP (che con il
  // ban ammazza anche il canale guardato), niente catene in gara col player,
  // niente cooldown ponti. Gli altri provider continuano a scaldarsi.
  const watchedProv = sessActiveProvs();
  if (watchedProv.size && pairs.length) {
    const before = pairs.length;
    pairs = pairs.filter(x => !watchedProv.has(x.p));
    if (before !== pairs.length)
      log('KA: salto provider guardati (' + [...watchedProv].join(',') + '): istanze attive, zero interferenze');
  }
  // v2.0: SKIP-HOT per l'auto-keepalive sul traffico: le coppie con pump
  // attivo (servite <60s fa) hanno gia' il loro refresh in corso; rifarlo in
  // bg bruciava il budget vavoo CONDIVISO del canale stesso (poll in 'backend
  // morto' = 503) e la CPU (error 1102). L'auto-keepalive scalda solo cio'
  // che NON e' gia' caldo; il cron vero continua a fare i passaggi pieni.
  if (opts.skipHot) {
    const hotNow = Date.now();
    pairs = pairs.filter(x => {
      try {
        const st = SWR_PUMP.get(x.slug + '|' + x.p + '|');
        return !(st && hotNow - (st.lastServe || 0) < 60000);
      } catch (e) { return true; }
    });
  }
  // v1.1: RECENT-FIRST. Le fette automatiche scaldano PRIMA i canali guardati
  // negli ultimi 10 minuti (quelli in cui lo spettatore rientra con lo
  // zapping): tornare su un canale appena lasciato = istantaneo.
  if (opts.recentFirst && SWR_PUMP.size) {
    const now = Date.now(); const seen = new Set(); const recent = [];
    for (const [k, st] of SWR_PUMP) {
      if (now - (st.lastServe || 0) > 10 * 60 * 1000) continue;
      const pp = k.split('|'); const slug = pp[0], prov = pp[1];
      if (!slug || !prov || prov === 'ntv') continue;
      const key = slug + '|' + prov;
      if (seen.has(key)) continue; seen.add(key);
      const c = findCh(slug); if (!c || !kaHas(c, prov)) continue;
      recent.push({ p: prov, slug, _t: st.lastServe || 0 });
    }
    if (recent.length) {
      recent.sort((a, b) => b._t - a._t);
      const rk = new Set(recent.map(r => r.slug + '|' + r.p));
      pairs = recent.concat(pairs.filter(x => !rk.has(x.slug + '|' + x.p)));
    }
  }
  const total = pairs.length;
  const ctx = { spent: 0, budget, deadline };
  // v14.21: ping dei ponti configurati (keep-warm anti-sleep Hostless + sblocco
  // del cooldown appena il ponte torna a rispondere). 1 fetch per ponte.
  try { await kaPingBridges(env, ctx); } catch (e) {}
  const rows = [];
  let cursor = onlyP ? 0 : (total ? KA.cursor % total : 0);
  let i = 0;
  let hadNtv = false;
  let ntvBanSkipped = false;
  while (i < total) {
    if (maxPairs && i >= maxPairs) break;           // v1.1: fette per l'auto-trigger
    if (Date.now() >= deadline) break;
    if (ctx.spent + 2 > budget) break;
    const pair = pairs[(cursor + i) % total];
    const c = findCh(pair.slug);
    if (!c) { i++; continue; }
    const gap = KA_PACE_MS[pair.p] || 0;
    if (gap) await new Promise(r => setTimeout(r, gap));
    const out = await kaCheckPair(c, pair.p, ctx, env);
    if (pair.p === 'ntv') hadNtv = true;
    rows.push(out);
    KA.byProv.set(pair.p + '|' + pair.slug, { ok: out.ok, ms: out.ms, t: Date.now(), segs: out.segs, err: out.err });
    i++;
    // v1.1: ponte NTV in ban -> gli altri canali NTV fallirebbero uguale:
    // li si salta (zero fetch sprecate) e il giro passa subito ai provider
    // caldi. Al prossimo giro si riparte da dove era il cursore.
    if (pair.p === 'ntv' && !out.ok && /pausa ban|temporarily banned|coda switch|too many channel/i.test(out.err)) {
      ntvBanSkipped = true;
      let j = i;
      while (j < total && pairs[(cursor + j) % total].p === 'ntv') j++;
      if (j > i) { for (let k = i; k < j; k++) rows.push({ p: 'ntv', ch: pairs[(cursor + k) % total].slug, ok: false, ms: 0, segs: 0, err: 'saltato: ponte NTV in ban' }); i = j; }
    }
  }
  if (!onlyP && total && !opts.recentFirst) KA.cursor = (cursor + i) % total;
  // v1.1: passaggio NTV completato (nessun ntv rimasto indietro in questa
  // finestra): il prossimo giro NTV tra ~25 minuti. Se siamo stati fermati a
  // meta' (budget/deadline/slice) il marker NON si tocca: il cursore continua
  // da dove era e il prossimo giro finisce il passaggio.
  if (hadNtv && !ntvBanSkipped && i >= total && await ntvWarmDue()) { try { await ntvWarmMark(); } catch (e) {} }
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
// v1.1: AUTO-KEEPALIVE SUL TRAFFICO. Al piu' una fetta ogni 90s per isolate
// (v1.2: budget 6 fetch, deadline 15s, 2 coppie: durante la visione il
// budget serve al pump del canale guardato), SOLO vavoo/daddy/s4u (mai NTV:
// gli switch NTV sono quelli che bannano l'IP del ponte). Funziona anche
// senza cron trigger; col cron configurato non fa doppioni.
let lastAutoKa = 0;
function autoKaSlice(env, avoidKey) {
  try {
    const now = Date.now();
    if (now - lastAutoKa < 90000) return;
    lastAutoKa = now;
    bg(async () => {
      try {
        // v1.2: PIU' PRUDENTE (era 8/20s/4): durante la visione il budget
        // dell'evento serve al pump del canale guardato, non al parco.
        // v2.0: skipHot: i canali guardati DA ADESSO (pump attivo <60s) hanno
        // gia' il loro refresh in corso.
        // v2.3: parte SOLO dai serve da cache di live() (mai a inizio /live:
        // v. header) e NON tocca MAI la coppia canale/provider appena servita.
        await keepAlive({ env: env || {}, trigger: 'auto', budget: 6, deadlineMs: 15000, maxPairs: 2, noNtv: true, recentFirst: true, skipHot: true, avoid: avoidKey || '' });
      } catch (e) {}
    });
  } catch (e) {}
}
function kaReportText(rep) {
  if (!rep) return 'Nessun giro del cron registrato in questa isolate.\nCron trigger: ogni 5 minuti (' + KA_CRON + ').\nProva subito: /cron?run=1 (aggiungi &p=<provider> per uno solo).';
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
  // v1.0: s4u NON viene warmato qui: va solo via ponte (gate blocca gli IP
  //   datacenter) e il suo materiale lo rinnova il cron con kaCheckPair. Il
  //   provider s4u si risolve alla prima richiesta del player.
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
  for (const pv of ['s4u','ntv','vavoo','daddy','pc']) {
    L.push(pv+': '+adaptLine(c.slug,pv));
    const s=servedSeq.get(c.slug+'|'+pv);
    if (s) L.push('   seq '+s.seq+' ('+Math.round((Date.now()-s.t)/1000)+'s fa)');
    const st=plState.get(c.slug+'|'+pv);
    if (st) L.push('   plState lastSeq '+st.lastSeq+' clampAt '+(st.clampAt?Math.round((Date.now()-st.clampAt)/1000)+'s fa':'no'));
  }
  L.push('');
  for (const pv of ['s4u','ntv','vavoo','daddy','pc']) {
    const has=pv==='s4u'?!!c.s4u:pv==='ntv'?!!c.ntv:pv==='daddy'?!!c.daddy:pv==='pc'?!!c.pc:!!(c.vv||c.vavoo||c.vid6||c.vid7);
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
    'finestra min '+PROV_CFG.daddy.segsMin+' seg | freeze time-based '+STALE_FACTOR+'x target | CB cool '+(CB_COOLDOWN/1000)+'s | cache '+SEG_CACHE_TTL+'s',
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
  if (c.vv||c.vavoo||c.vid6||c.vid7) await tryP('VAVOO','vavoo');
  if (c.ntv) await tryP('NTV','ntv');
  if (c.daddy) await tryP('DADDY','daddy');
  L.push('/why?ch='+c.slug+' | /probe?ch='+c.slug);
  return L.join('\n'); }
async function debug(u,env) {
  const now=Date.now();
  // v2.6: PING OPZIONALE del fixer (?fixer=1): una GET /health (tetto 6s)
  // che dice subito se il PC e' raggiunto dal worker (tunnel su, porta aperta).
  let fixerPing='';
  if (u&&u.searchParams&&u.searchParams.get('fixer')==='1') {
    const fcp=fixerCfg(env);
    if (!fcp) fixerPing=' | ping: SPENTO (LOCAL_FIX_URL vuota nel pannello)';
    else {
      try {
        const tp0=Date.now();
        const rp=await fetchT(fcp.url+'/health',{},6000);
        const bb=rp.ok?String(await rp.text()).replace(/\s+/g,' ').slice(0,110):'';
        fixerPing=' | ping: HTTP '+rp.status+' in '+(Date.now()-tp0)+'ms '+(rp.ok?bb:'(PC spento / tunnel giu?)');
      } catch (e) { fixerPing=' | ping: ERRORE '+String((e&&e.message)||e).slice(0,60); }
    }
  }
  const sf=[];
  for (const [k,arr] of segFails) { const l=arr.filter(t=>now-t<SEGFAIL_TTL); if (l.length) sf.push(k+'='+l.length); }
  const cds=[]; for (const [k,u] of cbCooldown) if (u>now) cds.push(k);
  const h265=Array.from(h265Memo.entries()).filter(([,e])=>now-e.t<H265_TTL).map(([k,e])=>k+'='+(e.bad?'H265':'H264')).slice(0,14);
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
                   'finestra min '+PROV_CFG.daddy.segsMin+' seg (+'+EXTRA_SEGS_MAX+' adattivi) | freeze max(30s, '+STALE_FACTOR+'x target) | CB '+CB_FAIL_TH+'/'+(CB_FAIL_WIN/1000)+'s cool '+(CB_COOLDOWN/1000)+'s',
    'Cache API hit='+segStat.apiHits+' LRUmem='+(segStat.memHits||0)+' ('+Math.round(segMemBytes/1048576)+'MB) origine='+segStat.origin+' buffered='+segStat.buffered+' big='+segStat.bigStream+' join='+segStat.joined+' timeout='+segStat.timeouts,
    'DISCONT emesse='+segStat.discont+' | clamp='+segStat.clamped+' | SWR='+segStat.swr,
    'LIVE-EDGE: serve-fresco='+segStat.freshServe+' | serve-grazia='+segStat.swrServe+' | emergency-stale='+((segStat.emergencyServe||0))+' | warm-vavoo='+((segStat.warmServe||0))+' | anti-rewind='+((segStat.antiRewind||0))+' | anti-rewind-condiviso='+((segStat.monoRewind||0))+' | ultima-prima-503='+((segStat.monoLast||0))+' | pump-tick='+segStat.bgRefresh+' | pump-null='+((segStat.pumpNull||0))+' pump-err='+((segStat.pumpErr||0))+' | segmenti STREAM='+segStat.bigStream+' buffer='+segStat.buffered+' | flip lingua vavoo='+segStat.langFlip+' | H265 serviti (ultima spiaggia)='+segStat.hevcServe,
    'v1.1 PLCACHE CONDIVISA (Cache API): put='+plApiStat.put+' hit='+plApiStat.hit+' miss='+plApiStat.miss+' dead='+plApiStat.dead+' | warm vavoo salvati: guardare /cron',
    'v16 GUARDIA LINGUA: '+vavooLangLast.size+' canali verificati (dettagli /vlang)',
    'v1.0 FONTI MORTE: '+((srcDeadReport())||'nessuna')+' | fallback tentati: '+(segStat.srcFallback||0)+' OK: '+(segStat.fbServe||0)+' | attivi per provider (cap '+FALLBACK_CAP+'): '+(['daddy','vavoo','ntv','s4u'].map(p=>p+'='+fbCount(p)).join(' '))+' | salute: '+(['daddy','vavoo','ntv','s4u'].map(p=>{const h=provHealth.get(p);return p+(h?('('+(h.streak||0)+'ko'+(h.ok?'/+ok':'')+')'):'(nd)');}).join(' '))+' | vavoo forzato-lag: '+(Array.from(vavooForcedLag.entries()).filter(([,u])=>u>Date.now()).map(([k])=>k).join(',')||'no')+' | s4u ponte in pausa: '+(Date.now()<s4uBridgeDeadUntil?Math.ceil((s4uBridgeDeadUntil-Date.now())/1000)+'s':'no')+' | pump attivi: '+SWR_PUMP.size+' | finestre ponte congelate: '+(segStat.bridgeLoop||0),
    'FREEZE='+segStat.loopDetect+' | recover='+segStat.freezeRecover+' | HEVC='+segStat.hevcBlock,
    'FIXER H264 (v2.7, convergenza di DEFAULT): inviati='+fixerStat.sent+' convertiti='+fixerStat.fixed+' riparati='+fixerStat.repair+' falliti='+fixerStat.fail+(fixerDeadMap.size?' | in pausa per-canale: '+Array.from(fixerDeadMap.entries()).filter(([,t])=>t>now).map(([k,t])=>k+' '+Math.ceil((t-now)/1000)+'s').join(', '):(fixerDeadNextIn()?'':' | nessun canale in pausa'))+' | '+fixerCfgSource(env)+fixerPing,
    'PROBE INGRESSO (v2.14, in background: il player NON aspetta): inviati='+probeStat.sent+' ok='+probeStat.ok+' nokey='+probeStat.nokey+' fixer-senza-probe='+probeStat.off+' errori='+probeStat.err+' | cambi provider per sospetto: '+probeStat.switch+' | sospetti attivi: '+(suspectList().join(', ')||'nessuno')+' | stato per canale: '+probeList()+' | ULTIMI VERDETTI (frame reali e risoluzione, fixer v2.9): '+probeLastList()+
    'corrupt='+segStat.segCorrupt+' | blip='+segStat.cdnBlip+' | HARD='+segStat.hardBlock+' | ZOMBIE='+segStat.zombieReset+' | GRACEFUL='+segStat.gracefulReset+' | LAG-FLIP='+segStat.lagFlip,
    'DELAY catena: [ finestra ] '+(est.sort().join(' | ')||'nessuna')+'   [ delay totale = lag fonte + sync player 2 segmenti, v. riga LAG ]',
    'LAG FONTE (reale, epoch/PDT): '+(lagReportLine()||'nessuna misura'),   // v1.6: il delay VERO = lag fonte + ~8-12s nostri
    'Cache: NTV='+tokenCache.size+' Daddy='+daddyCache.size+' ['+(dch.slice(0,8).join(',')||'-')+'] VavooURL='+vavooURLCache.size+' plCache='+plCache.size+'/'+MAX_PLCACHE,
    'DADDY v2.5: catena diretta '+(daddyChainDead()?'IN PAUSA '+Math.ceil((daddyChainDeadUntil-Date.now())/1000)+'s (embed 403, sonda bg 1/min)':'attiva')+(Date.now()<ntvApiPauseUntil?' | NTV api IN PAUSA switch-ban '+Math.ceil((ntvApiPauseUntil-Date.now())/1000)+'s':'')+' | fallback cap: daddy/vavoo/s4u=8 ntv='+FALLBACK_CAP_NTV,
    'S4U: feeds='+s4uStat.feeds+' gate='+s4uStat.gate+' gateDrop='+(s4uStat.gateDrop||0)+' verify='+s4uStat.verify+' watch='+s4uStat.watch+' fail='+s4uStat.fail+' rel='+s4uStat.rel+' relOk='+s4uStat.relOk+(s4uRelBase.t?' base='+s4uRelBase.host+' ('+Math.round((Date.now()-s4uRelBase.t)/1000)+'s)':' base=-'),
    'PONTI: '+(bridgeStateText()||'nessuno configurato/mai contattato'),
    'H265 (memo canali, v2.7, per OGNI player): '+(h265.join(', ')||'nessuna: apri un canale, la sonda decide da sola')+' | FREEZE: '+(fz.join(', ')||'nessuno'),
    'ISTANZE ATTIVE (v2.7, temporanee per canale aperto, muoiono 90s dopo l\'ultimo pezzo): '+sessReport().join(' ; ')+
    ' | cron KA salta i provider guardati: '+((sessActiveProvs().size)?[...sessActiveProvs()].join(','):'nessuno guardato ora'),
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
//   /m3u?p=<prov>         URL con provider fissato: /live?ch=<slug>&p=<prov>
//   (v1.0: rimosso il "two provider" mode: il secondo provider e' stato eliminato)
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
 'dazn-1':['DAZN IT','dazn.dazn.it',WM+'7/7c/DAZN_1_logo.png'],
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
  const lines=['#EXTM3U'];
  let n=0;
  for (const c of CHANNELS) {
    const m=M3U_META[c.slug]||[];
    const group=m[0]||'Vari', tvg=m[1]||'', logo=m[2]||'';
    const hasS4u=!!c.s4u;
    const hasOld=!!(c.ntv||c.vv||c.vavoo||c.vid6||c.vid7||c.daddy||c.pc);
    if (!hasS4u&&!hasOld) continue;
    if (g&&group.toLowerCase().indexOf(g)<0) continue;
    // v13.0: URL con provider FISSO (?p=<prov>)
    const pin=c.prov||'';
    const url='/live?ch='+c.slug+((p||pin)?'&p='+(p||pin):'');
    lines.push('#EXTINF:-1 tvg-id="'+tvg+'" tvg-logo="'+logo+'" group-title="'+group+'",'+c.name);
    lines.push(P+url);
    n++;
  }
  return lines.join('\n')+'\n';
}
function uso(P) { return [VER,'',
    'PROVIDERS: s4u (Sports4U, via ponte) | ntv | vavoo | daddy | pc (partite.cc)','',
    '  /live?ch=<slug>                provider FISSO del canale (nessun cambio provider)',
    '  /live?ch=<slug>&nf=1           forza il resolve (salta le cache SWR)',
    '  /vlang                         v16.0: lingua audio + codec rilevati per canale vavoo',
    '  /s4u?ch=<slug>                 solo provider Sports4U (feed migliore)',
    '  /s4u?ch=<slug>&sf=2            feed sports4u N specifico',
    '  /s4ufeeds?ch=<slug>            feed sports4u con health/qualita',
    '  /m3u                           playlist M3U completa (?g= gruppo, ?p= provider)',
    '  /ntv?ch=<slug> /vavoo?ch=<slug> /daddy?ch=<slug> /pc?ch=<slug>   stanza provider singola',
    '  /live?ch=<slug>&strict264=1    forza H264 (CDN, se manca converte il PC)',
    '  /live?ch=<slug>&hevc=1          HEVC nativo: il PC locale NON viene usato',
    'v2.22: Daddy = solo player 2 originale di dlstreams.pk (niente hdm1):',
    '      ponte a IP fisso, poi catena diretta player 2.',
    '      Segmenti rimontati a keyframe (PAT/PMT + SPS/PPS + IDR, H264 valido',
    '      dal primo frame); nessuna ricodifica.',
    '      Nessun cambio automatico di provider: ogni canale resta sul suo.',
    '      Provider indipendenti: nessun provider usa i flussi di un altro.',
    '      Fixer',
    '      consigliato: local-fixer.mjs v2.9.',
    '  /player?ch=<slug>              player: frag/MB/disc in tempo reale',
    '  /why?ch=<slug>                 tempi playlist e segmento + validazione (5 provider)',
    '  /diag?ch=<slug>                mostra se emette DISCONTINUITY',
    '  /probe?ch=<slug>               stato plState (lastSeq, clamp)',
    '  /cron                          v14.0: ultimo esito del cron keepalive (tutti i canali, tutti i provider)',
    '  /cron?run=1                    v14.0: giro keepalive manuale subito (?p=<provider> per uno solo)',
    '  /debug                         contatori completi',
    ''].join('\n'); }

// --- HELPERS ---------------------------------------------------------------
function TXT() { return { 'content-type':'text/plain; charset=utf-8',
  'cache-control':'no-cache, no-store, must-revalidate','pragma':'no-cache','expires':'0',
  ...CORS() }; }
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
  // v1.7.1: no-store di DEFAULT su tutto cio' che non lo imposta esplicitamente
  // (HLS_NO_CACHE e i segmenti hh lo settano gia' da sole): il browser non puo'
  // piu' ri-servire una pagina/diag di una build precedente ('versione vecchia').
  const h=Object.assign({'content-type':'text/plain; charset=utf-8',
    'cache-control':'no-cache, no-store, must-revalidate','pragma':'no-cache','expires':'0'},headers||{});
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
// v2.0: legge SOLO i primi <max> byte dello stream e chiude la connessione.
// I CDN vavoo (sunshine) e alcuni edge daddy IGNORANO l'header Range: un
// arrayBuffer() sulla risposta scaricava l'INTERO segmento (10-15MB) solo per
// leggere il PMT nei primi pacchetti = CPU bruciata (error 1102 in produzione,
// misurato 24/12) + round del resolve lentissimi. Qui si legge il necessario
// e si cancella il resto: costo fisso ~128KB comunque grande sia il pezzo.
async function readHead(r,max) {
  try {
    if (!r || !r.body) {
      const ab = await r.arrayBuffer();
      return new Uint8Array(ab.slice(0, max));
    }
    const rd = r.body.getReader();
    const chunks = [];
    let n = 0;
    while (n < max) {
      const { done, value } = await rd.read();
      if (done) break;
      chunks.push(value);
      n += value.length;
    }
    // v2.0: si chiude SOLO tramite il reader (il body e' locked sul reader:
    // body.cancel() diretto lancia ERR_INVALID_STATE; e cancel() va atteso,
    // altrimenti una sua rejection resta non gestita).
    try { await rd.cancel(); } catch (e) {}
    const out = new Uint8Array(Math.min(n, max));
    let o = 0;
    for (const c of chunks) {
      const t = Math.min(c.length, out.length - o);
      out.set(c.subarray(0, t), o);
      o += t;
      if (o >= out.length) break;
    }
    return out;
  } catch (e) { return null; }
}
// v1.2: TIMEOUT SU TUTTA LA RISPOSTA (header + corpo). fetchT copre solo
// fino alla ricezione degli header: un origine che risponde 200 e poi si
// inchioda lasciava il Worker appeso sul body (arrayBuffer del warm o stream
// verso il player) = blocchi casuali infiniti sui segmenti. Qui un timer
// IDLE abortisce la fetch se NON arrivano byte per bodyIdleMs; ogni chunk
// letto riarma il timer. Un corpo lento ma VIVO non viene mai tagliato.
async function fetchTBody(url, opt, headerMs, bodyIdleMs) {
  const o = Object.assign({}, opt || {});
  const ac = new AbortController();
  o.signal = ac.signal;
  const headerTimer = setTimeout(() => { try { ac.abort(); } catch (e) {} }, headerMs || 8000);
  let res;
  try { res = await fetch(url, o); }
  catch (err) { clearTimeout(headerTimer); throw err; }
  clearTimeout(headerTimer);
  if (!bodyIdleMs || !res || !res.body) return res;
  let idleTimer = null;
  const arm = () => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => { try { ac.abort(); } catch (e) {} }, bodyIdleMs);
  };
  arm();
  const reader = res.body.getReader();
  const stream = new ReadableStream({
    async pull(controller) {
      arm();
      try {
        const { done, value } = await reader.read();
        clearTimeout(idleTimer);
        if (done) { controller.close(); return; }
        controller.enqueue(value);
      } catch (err) {
        clearTimeout(idleTimer);
        controller.error(err);
      }
    },
    cancel(reason) {
      clearTimeout(idleTimer);
      try { reader.cancel(reason); } catch (e) {}
      try { ac.abort(); } catch (e) {}
    }
  });
  return new Response(stream, {
    status: res.status, statusText: res.statusText, headers: res.headers
  });
}
