// ============================================================================
// APPLY TVNOW-CF v2.0 - aggiornamento automatico e AUTO-VERIFICANTE di src/index.js
// ----------------------------------------------------------------------------
// Uso (dalla radice del repository clonato):   node tools/apply-v20.mjs
//
// Il file NON viene mai corrotto in silenzio:
//   1. verifica che la base sia la v1.9 (banner + VER in testa al file)
//   2. OGNI sostituzione deve trovare ESATTAMENTE una occorrenza in tutto il
//      file (controllo piu' forte del v19: cerca anche prima del cursore)
//   3. le sostituzioni sono applicate IN ORDINE (dall'alto verso il basso)
//   4. alla fine verifica che il risultato contenga VER v2.0 e che le
//      modifiche non introducano graffe sbilanciate (confronto sul DELTA:
//      il conteggio assoluto non vale nulla perche' il sorgente v1.9 ha
//      graffe non bilanciate dentro regex e stringhe, es. /\{"name":...)
// Qualsiasi verifica fallita = lo script esce SENZA scrivere nulla.
// Se la v2.0 e' gia' applicata, non fa niente (idempotente).
//
// COSA CORREGGE (test sul deploy reale del 24/12/2026):
//   (1) BUG CRITICO blacklist vavoo GLOBALE: vavooBadKey su URL di playlist
//       valeva 'host|index.m3u8' UGUALE PER TUTTI I CANALI -> il rifiuto di UN
//       backend di UN canale toglieva il CDN a TUTTI i canali vavoo per 90s
//       (canale-5, tv8, italia-1, nove KO in blocco). Ora la chiave e' per canale.
//   (2) CPU 1102: la guardia lingua scaricava il segmento INTERO (il CDN
//       sunshine ignora Range: 10-15MB a sonda) e la memo non colpiva mai
//       (chiave = URL col token rotante). Ora: readHead 128KB + memo stabile.
//       Anche il warm non bufferizza pezzi >4MB e l'auto-keepalive salta i
//       canali col pump attivo.
//   (3) Falso FREEZE: minimo 30->60s (segmenti vavoo 12-18s: le pause upstream
//       normali 20-50s venivano scambiate per congelamento = 503 in play).
//   (4) 'Nessun backend utilizzabile': budget resolve 20->30 fetch/15s
//       (condiviso pump+poll+keepalive si esauriva) + timeout playlist 6/8->10s
//       (primo byte sunshine fino a 21s: backend vivi scartati).
//   (5) Flip lag senza alternative: la blacklist da 3s del backend unico faceva
//       fallire tutti i round = 503 per 20s ogni minuto (rai-1 in produzione).
//       Ora la blacklist lag si attiva solo con provider alternativi mappati.
//   (6) 'Fonte morta' senza alternative: il memo buttava la cache buona e
//       sparava 503 per 45s. Ora si attiva solo con alternative (fallback), e
//       la finestra APPENA rinfrescata resta comunque servibile.
//   (7) Canali con solo full-id (rai-1, canale-5, sky-atlantic...): ora la
//       lookup usa anche il NOME del canale -> id play3 del catalogo attuale
//       (catena molto piu' affidabile di mediahubmx 'Unavailable 1').
//   (8) Player: overlay HEVC stampava sempre 'non supportato' (riga eseguita
//       prima del calcolo). Timeout segmenti vavoo 20->25s.
// ============================================================================
import { readFileSync, writeFileSync } from 'node:fs';

const PATH = process.argv[2] || 'src/index.js';

// --- 28 sostituzioni, IN ORDINE DALL'ALTO VERSO IL BASSO DEL FILE -----------
// Ogni elemento: [testoVecchio, testoNuovo]. Il testo vecchio deve apparire
// ESATTAMENTE una volta nell'intero file.
const OPS = [
// [1] Banner versione in testa
["// ============================================================================\n// TVNOW-CF v1.9 - AVVIO + STABILITA' + DELAY 20-30s + H264 GARANTITO (23/12/2026)",
"// ============================================================================\n// TVNOW-CF v2.0 - CANALI KO IN BLOCCO + FREEZE/503 DURANTE IL PLAY + CPU 1102 (24/12/2026)\n//   Test sul DEPLOY reale del 24/12: canale-5/tv8/la7/italia-1/nove KO o\n//   intermittenti, rai-1 a 503 con 'error 1102' (CPU), backend vavoo fermi da\n//   ORE ('i canali ripetono sempre le stesse cose'). Dettagli in tools/apply-v20.mjs.\n//   (1) blacklist vavoo era GLOBALE (host|index.m3u8 uguale a tutti i canali):\n//       ora e' per canale. (2) guardia lingua: readHead 128KB + memo stabile\n//       (prima: corpo intero 10-15MB a sonda = CPU 1102). (3) falso FREEZE\n//       30->60s. (4) budget resolve 30, timeout playlist 10s. (5) flip lag senza\n//       alternative non blacklista il backend unico. (6) 'fonte morta' solo con\n//       alternative + cache fresca comunque servibile. (7) lookup vavoo anche\n//       per NOME canale (id play3 del catalogo). (8) overlay HEVC del player.\n//   TUTTO il resto di v1.9 resta INTATTO (firme, canali, catene, H264 garantito\n//   via selezione fonte, fallback su morte dichiarata, delay 20-30s).\n// ============================================================================\n// TVNOW-CF v1.9 - AVVIO + STABILITA' + DELAY 20-30s + H264 GARANTITO (23/12/2026)"],
// [2] Timeout segmenti vavoo
["const SEG_TIMEOUT_VAVOO = 20000;  // v1.4: era 15s ma sunshine arriva fino a 21s: uccidere il pezzo a 15s = blocco",
"const SEG_TIMEOUT_VAVOO = 25000;  // v2.0: era 20s ma sunshine arriva fino a 21s sul primo byte: +5s di margine"],
// [3] Budget fetch del resolve vavoo
["const VAVOO_RESOLVE_MAXFETCH = 20;    // v1.9: tetto fetch del resolve vavoo (piano Free: 50 subrequest/invocazione — vedi vavooResolveDual)",
"const VAVOO_RESOLVE_MAXFETCH = 30;    // v2.0: era 20, e il budget e' condiviso in finestre 15s da pump+poll+keepalive della stessa isolate: a 20 il resolve moriva a meta' catena ('backend morto' a raffica). 30 = catena intera, resta sotto i 50/invocazione del piano Free."],
// [4] Costante VER (il self-check finale la richiede)
["const VER = 'TVNOW-CF v1.9';",
"const VER = 'TVNOW-CF v2.0';"],
// [5] Soglia falso FREEZE
["  const maxAge = Math.max(30,(upTarget||4)*STALE_FACTOR)*1000;  // v1.2: min 60s->30s (misurato: finestre morte servite fino a 60s)",
"  const maxAge = Math.max(60,(upTarget||4)*STALE_FACTOR)*1000;  // v2.0: min 30->60s. Con segmenti da 12-18s (vavoo) la finestra avanza ogni 12-18s e le pause upstream normali durano 20-50s: a 30s di minimo ogni pausa normale era un falso FREEZE = srcDead = 503 durante la riproduzione (visto dal vivo su rai-1). 60s = solo i congelamenti VERI."],
// [6] probeH265: lettura limitata
["    const ab=await r.arrayBuffer();\n    const codec=tsParseVideoCodec(new Uint8Array(ab.slice(0,131072)));",
"    const b=await readHead(r,131072);   // v2.0: SOLO i primi 128KB (il corpo intero brucia CPU: error 1102)\n    if (!b||b.length<188) return;\n    const codec=tsParseVideoCodec(b);"],
// [7] warm: mai bufferizzare i giganti
["    const wantBuffer = (opts&&opts.mustBuffer) || (clh && clh<=STREAM_SEGS_MIN);\n    if (!wantBuffer) {",
"    let wantBuffer = (opts&&opts.mustBuffer) || (clh && clh<=STREAM_SEGS_MIN);\n    if (clh && clh>4194304) wantBuffer=false;   // v2.0: mai buffer >4MB: il buffering integrale dei segmenti vavoo 10-15MB bruciava CPU (1102)\n    if (!wantBuffer) {"],
// [8] play3: failover piu' rapido tra i mirror
["      const r=await fetchT(src,{headers:vavooHeaders({'User-Agent':'VAVOO/1.0'}),redirect:'manual'},7000);",
"      const r=await fetchT(src,{headers:vavooHeaders({'User-Agent':'VAVOO/1.0'}),redirect:'manual'},5000);   // v2.0: 7->5s per mirror: failover tra i 3 mirror piu' rapido"],
// [9] blacklist backend PER CANALE (il bug piu' grave)
["    const bk=vavooBadKey(u);",
"    const bk=cacheKey+'|'+vavooBadKey(u);   // v2.0: chiave PER CANALE. Prima valeva 'host|index.m3u8' UGUALE per TUTTI i canali: il rifiuto di UN backend di UN canale toglieva il CDN a TUTTI i canali vavoo per 90s = canali KO in blocco (canale-5/tv8/italia-1/nove, test 24/12)"],
// [10] timeout validazione playlist
["        const t=await fetchUpstreamPl(plKey,cand,vH,6000);",
"        const t=await fetchUpstreamPl(plKey,cand,vH,10000);   // v2.0: 6->10s: primo byte sunshine fino a 21s, a 6s i backend VIVI ma lenti passavano per 'backend morti'"],
// [11] memo guardia lingua: chiave stabile
["    const ck=slug+'|'+strHash(stripBust(String(used)));",
"    const ck=slug+'|'+vavooBadKey(String(used));   // v2.0: chiave STABILE: prima strHash(used) cambiava a ogni 302 (token nel path) e la memo non colpiva MAI = sonda completa a ogni round di ogni resolve"],
// [12] guardia lingua: legge solo 128KB
["    const b=new Uint8Array((await r.arrayBuffer()).slice(0,131072));",
"    const b=await readHead(r,131072);   // v2.0: SOLO i primi 128KB dallo stream: il CDN ignora Range e il corpo intero (10-15MB) bruciava CPU (error 1102)"],
// [13] guardia lingua: pezzo non leggibile
["    const langs=tsParseAudioLangs(b);",
"    if (!b||b.length<188) return null;\n    const langs=tsParseAudioLangs(b);"],
// [14] resolve vavoo: usa anche il NOME del canale
["  return await vavooResolveDual(c.slug,query||c.vavoo||'',c.vid6,c.vid7,c.vv);",
"  // v2.0: senza query e senza c.vavoo si usa il NOME del canale: la lookup nel\n  // catalogo (baked) trova l'id play3 della generazione attuale (rai-1, canale-5,\n  // sky-atlantic, sky-uno, sky-arte...), molto piu' affidabile della sola catena\n  // full-id mediahubmx (i token full-id nascono morti su alcuni canali).\n  return await vavooResolveDual(c.slug,query||c.vavoo||c.name||'',c.vid6,c.vid7,c.vv);"],
// [15] race CDN: timeout 10s
["          const r=await fetchPlaylistSmart(cand,vavooHeaders({'User-Agent':'VAVOO/1.0'}),8000);",
"          const r=await fetchPlaylistSmart(cand,vavooHeaders({'User-Agent':'VAVOO/1.0'}),10000);   // v2.0: 8->10s (v. tryAndValidate)"],
// [16] flip lag: blacklist solo con alternative
["            const bkL=vavooBadKey(String(got.used));\n            if (vavooLagBad.size>200) vavooLagBad.delete(vavooLagBad.keys().next().value);\n            vavooLagBad.set(bkL,{t:Date.now(),lag:lagNow});",
"            // v2.0: la blacklist del backend si attiva SOLO con alternative mappate.\n            // Senza alternative il flip e' inutile (il round dopo ri-prende LO\n            // STESSO backend) e la blacklist da 3s faceva fallire TUTTI i round\n            // ('nessun backend italiano') = vavooDeadMap 20s = 503 per 20s OGNI\n            // MINUTO sui canali a backend unico in ritardo (rai-1: outage a\n            // raffica in produzione, log 24/12). Senza blacklist il round dopo\n            // rivalida lo stesso backend e il cooldown lo fa servire.\n            if (hasAlt) {\n              const bkL=c.slug+'|'+vavooBadKey(String(got.used));\n              if (vavooLagBad.size>200) vavooLagBad.delete(vavooLagBad.keys().next().value);\n              vavooLagBad.set(bkL,{t:Date.now(),lag:lagNow});\n            }"],
// [17] blacklist lingua/H265: chiave per canale
["        const bk2=vavooBadKey(String(got.used));",
"        const bk2=c.slug+'|'+vavooBadKey(String(got.used));   // v2.0: chiave per canale (v. tryAndValidate)"],
// [18] cache-serve (grazia): togli il skip incondizionato
["      if (srcDeadHit(c.slug,prov0)) continue;\n      let ent0=plCache.get(ck0);",
"      let ent0=plCache.get(ck0);"],
// [19] cache-serve (grazia): check dopo il caricamento
["      if (!ent0) continue;\n      const age0=Date.now()-ent0.t;\n      const freshMs=PL_FRESH[prov0]||2500;",
"      if (!ent0) continue;\n      // v2.0: la finestra APPENA rinfrescata (<=PL_FRESH) resta servibile anche\n      // a fonte dichiarata morta: il 503 con la finestra buona in mano uccideva\n      // canali sani quando il resolve cadeva per budget condiviso (rai-1, 24/12).\n      if (srcDeadHit(c.slug,prov0) && Date.now()-ent0.t>(PL_FRESH[prov0]||2500)) continue;\n      const age0=Date.now()-ent0.t;\n      const freshMs=PL_FRESH[prov0]||2500;"],
// [20] cache-serve (emergency): stessa logica
["      if (srcDeadHit(c.slug,prov0)) continue;   // v1.5: come sopra, morte dichiarata > cache\n      let ent0=plCache.get(ck0);\n      if (!ent0) { const api0=await plApiGet(ck0); if (api0) { ent0=api0; plCache.set(ck0,api0); } }\n      if (!ent0) continue;\n      const age0=Date.now()-ent0.t;",
"      let ent0=plCache.get(ck0);\n      if (!ent0) { const api0=await plApiGet(ck0); if (api0) { ent0=api0; plCache.set(ck0,api0); } }\n      if (!ent0) continue;\n      if (srcDeadHit(c.slug,prov0) && Date.now()-ent0.t>(PL_FRESH[prov0]||2500)) continue;   // v2.0: v. loop di grazia\n      const age0=Date.now()-ent0.t;"],
// [21] tryList: memo fonte-morta solo con alternative (ramo res)
["      if (srcDeadVerdict(prov,lastErr)) { markSrcDead(c.slug,prov); if (/backend non-live/.test(String(lastErr))) markSrcNonLive(c.slug,prov); extendTryList(prov); }",
"      // v2.0: memo 'fonte morta' SOLO con alternative mappate (serve al FALLBACK:\n      // senza alternative buttava soltanto la cache buona = 503 per 45s; il\n      // fail-fast vavooDeadMap 20s resta attivo).\n      if (srcDeadVerdict(prov,lastErr)) { if (ALT_ORDER.some(ap=>ap!==prov&&hasId(ap))) markSrcDead(c.slug,prov); if (/backend non-live/.test(String(lastErr))) markSrcNonLive(c.slug,prov); extendTryList(prov); }"],
// [22] tryList: idem, ramo catch
["      if (srcDeadVerdict(prov,msg)) { markSrcDead(c.slug,prov); extendTryList(prov); }",
"      if (srcDeadVerdict(prov,msg)) { if (ALT_ORDER.some(ap=>ap!==prov&&hasId(ap))) markSrcDead(c.slug,prov); extendTryList(prov); }   // v2.0: memo solo con alternative"],
// [23] player: overlay HEVC dopo il calcolo (prima stampava sempre 'non supportato')
["cx.textContent='HEVC: '+(hevcOk?'supportato':'non supportato, H264 forzato');\nvar src='${P}/live?ch=${qs}';\nvar hevcOk=false;",
"var src='${P}/live?ch=${qs}';\nvar hevcOk=false;"],
// [24] player: riga overlay spostata DOPO la rilevazione
["}catch(e){}\nif(!hevcOk&&src.indexOf('strict264')<0)",
"}catch(e){}\ncx.textContent='HEVC: '+(hevcOk?'supportato':'non supportato, H264 forzato');\nif(!hevcOk&&src.indexOf('strict264')<0)"],
// [25] keepAlive: filtro skipHot per l'auto-keepalive sul traffico
["  if (opts.noNtv) pairs = pairs.filter(x => x.p !== 'ntv');   // v1.1: le fette automatiche NON fanno switch NTV",
"  if (opts.noNtv) pairs = pairs.filter(x => x.p !== 'ntv');   // v1.1: le fette automatiche NON fanno switch NTV\n  // v2.0: SKIP-HOT: le coppie con pump attivo (servite <60s fa) hanno gia' il\n  // loro refresh in corso; rifarle in bg bruciava il budget vavoo CONDIVISO del\n  // canale stesso (i poll finivano 'backend morto' = 503) e la CPU (1102).\n  // L'auto-keepalive scalda solo cio' che NON e' gia' caldo.\n  if (opts.skipHot) {\n    const hotNow = Date.now();\n    pairs = pairs.filter(x => {\n      try {\n        const st = SWR_PUMP.get(x.slug + '|' + x.p + '|');\n        return !(st && hotNow - (st.lastServe || 0) < 60000);\n      } catch (e) { return true; }\n    });\n  }"],
// [26] autoKaSlice: salta i canali caldi
["        await keepAlive({ env: env || {}, trigger: 'auto', budget: 6, deadlineMs: 15000, maxPairs: 2, noNtv: true, recentFirst: true });",
"        await keepAlive({ env: env || {}, trigger: 'auto', budget: 6, deadlineMs: 15000, maxPairs: 2, noNtv: true, recentFirst: true, skipHot: true });   // v2.0: skipHot"],
// [27] uso(): nota v2.0
["function uso(P) { return [VER,'',\n'v1.9 (23/12/2026): avvio (fallback anche su \\'nessun backend',",
"function uso(P) { return [VER,'',\n'v2.0 (24/12/2026): fix canali KO in blocco (blacklist vavoo era GLOBALE:',\n'      ora per canale), 503/CPU-1102 durante il play (guardia lingua legge',\n'      128KB non 15MB, memo stabile, warm senza buffer >4MB, auto-ka senza',\n'      canali caldi), falso FREEZE 30->60s, timeout vavoo 10s, cache fresca',\n'      servibile a fonte dichiarata morta, morte dichiarata solo con alternative.','',\n'v1.9 (23/12/2026): avvio (fallback anche su \\'nessun backend',"],
// [28] readHead: nuova funzione dopo fetchT
["  return fetch(url,o); }\n// v1.2: TIMEOUT SU TUTTA LA RISPOSTA (header + corpo). fetchT copre solo",
"  return fetch(url,o); }\n// v2.0: legge SOLO i primi <max> byte dello stream e chiude la connessione.\n// I CDN vavoo (sunshine) e alcuni edge IGNORANO l'header Range: un arrayBuffer()\n// sulla risposta scaricava l'INTERO segmento (10-15MB) solo per leggere il PMT\n// nei primi pacchetti = CPU bruciata (error 1102 in produzione, misurato 24/12)\n// + round del resolve lentissimi. Qui si legge il necessario e si chiude:\n// costo fisso ~128KB comunque grande sia il pezzo.\nasync function readHead(r,max) {\n  try {\n    if (!r || !r.body) {\n      const ab = await r.arrayBuffer();\n      return new Uint8Array(ab.slice(0, max));\n    }\n    const rd = r.body.getReader();\n    const chunks = [];\n    let n = 0;\n    while (n < max) {\n      const { done, value } = await rd.read();\n      if (done) break;\n      chunks.push(value);\n      n += value.length;\n    }\n    // si chiude SOLO tramite il reader (il body e' locked sul reader:\n    // body.cancel() diretto lancia ERR_INVALID_STATE; e cancel() va atteso,\n    // altrimenti una sua rejection resta non gestita e uccide il processo).\n    try { await rd.cancel(); } catch (e) {}\n    const out = new Uint8Array(Math.min(n, max));\n    let o = 0;\n    for (const c of chunks) {\n      const t = Math.min(c.length, out.length - o);\n      out.set(c.subarray(0, t), o);\n      o += t;\n      if (o >= out.length) break;\n    }\n    return out;\n  } catch (e) { return null; }\n}\n// v1.2: TIMEOUT SU TUTTA LA RISPOSTA (header + corpo). fetchT copre solo"]
];

// --- verifica base ----------------------------------------------------------
let src = readFileSync(PATH, 'utf8');
if (src.indexOf('TVNOW-CF v2.0 - CANALI KO IN BLOCCO') >= 0) {
  console.log('v2.0 gia\' applicata: niente da fare.');
  process.exit(0);
}
if (src.indexOf("const VER = 'TVNOW-CF v1.9';") < 0) {
  console.error('ERRORE: ' + PATH + ' non e\' la base v1.9 attesa (VER v1.9 non trovato).');
  console.error('Se la v2.0 e\' gia\' applicata, non serve rieseguire.');
  process.exit(1);
}

// --- applicazione: ogni blocco DEVE apparire ESATTAMENTE una volta ----------
let out = '', cur = 0, n = 0;
for (const [oldTxt, newTxt] of OPS) {
  const occurrences = src.split(oldTxt).length - 1;
  if (occurrences !== 1) {
    console.error('FALLITA op ' + (n + 1) + ': il blocco cercato appare ' + occurrences +
      ' volte (serve esattamente 1). Vecchio testo: ' +
      String(oldTxt).slice(0, 60).replace(/\n/g, ' ') + '...');
    process.exit(1);
  }
  const at = src.indexOf(oldTxt, cur);
  if (at < 0) {
    console.error('FALLITA op ' + (n + 1) + ': blocco non trovato in ordine di file dopo l\'offset ' + cur + '.');
    process.exit(1);
  }
  out += src.slice(cur, at) + newTxt;
  cur = at + oldTxt.length;
  n++;
}
out += src.slice(cur);

// --- verifiche finali --------------------------------------------------------
if (out.indexOf("const VER = 'TVNOW-CF v2.0';") < 0) {
  console.error('ERRORE: VER v2.0 assente nel risultato: NON scrivo nulla.');
  process.exit(1);
}
// Controllo graffe sul DELTA introdotto dalle modifiche (il conteggio assoluto
// non e' affidabile: il sorgente v1.9 contiene graffe non bilanciate dentro
// regex e stringhe, es. /\{"name":"..."/g in testMatchora).
const dOpen = (out.match(/\{/g) || []).length - (src.match(/\{/g) || []).length;
const dClose = (out.match(/\}/g) || []).length - (src.match(/\}/g) || []).length;
if (dOpen !== dClose) {
  console.error('ERRORE: le modifiche introducono graffe non bilanciate (+' + dOpen + ' aperte vs +' + dClose + ' chiuse): NON scrivo nulla.');
  process.exit(1);
}
writeFileSync(PATH, out);
console.log('OK: ' + PATH + ' aggiornato a TVNOW-CF v2.0 (' + n + ' modifiche, tutte verificate).');
console.log('Verifica: node --check ' + PATH + '  (poi distribuisci con wrangler o dal pannello Cloudflare).');
