// ============================================================================
// TVNOW-CF v10.59 - MATCHORA (pp harvest) + ONDEMAND (tv-list) + NTV/DADDY/VAVOO
// Deploy: https://resolvers.simone-scorrano-2011.workers.dev
// ============================================================================
let MODULE_CTX=null, SUB_BUDGET=45, DADDY_FETCHES=0;
const subFree=n=>SUB_BUDGET>=n;
const subSpend=n=>{SUB_BUDGET=Math.max(0,SUB_BUDGET-n);};
const bg=fn=>{try{if(MODULE_CTX&&MODULE_CTX.waitUntil)MODULE_CTX.waitUntil(Promise.resolve().then(fn).catch(()=>{}));}catch(e){}};
function withTimeout(p,ms,label){
  let t;
  const to=new Promise((_,rej)=>{t=setTimeout(()=>rej(new Error(label||'timeout')),ms);});
  return Promise.race([p,to]).finally(()=>clearTimeout(t));
}
const cleanQ=s=>String(s||'').replace(/\+/g,' ').replace(/[^\x20-\x7E]/g,'').trim();
const cleanId=s=>String(s||'').replace(/[^a-zA-Z0-9_-]/g,'').trim();

export default {
  async fetch(req,env,ctx){
    MODULE_CTX=ctx||null; SUB_BUDGET=45; DADDY_FETCHES=0;
    const u=new URL(req.url), P=u.origin, path=u.pathname;
    if(path==='/'||path==='/player') heartbeat();
    if(req.method==='OPTIONS') return new Response(null,{status:204,headers:{
      'access-control-allow-origin':'*','access-control-allow-methods':'GET, HEAD, OPTIONS',
      'access-control-allow-headers':'Range, User-Agent, Referer, Origin, Accept, Accept-Language',
      'access-control-expose-headers':'Content-Length, Content-Range, Accept-Ranges',
      'access-control-max-age':'86400'}});
    if(req.method==='HEAD'){
      if(path==='/seg') return new Response(null,{status:200,headers:{'content-type':'video/mp2t','accept-ranges':'bytes',...CORS()}});
      if(path==='/live'||path==='/ntv'||path==='/vavoo'||path==='/daddy'||path==='/matchora'||path==='/ondemand')
        return new Response(null,{status:200,headers:{'content-type':'application/vnd.apple.mpegurl','cache-control':'no-cache',...CORS()}});
      return new Response(null,{status:200,headers:CORS()});
    }
    try{ switch(path){
      case '/live': return await live(u,P,env,null);
      case '/ntv': return await live(u,P,env,'ntv');
      case '/vavoo': return await live(u,P,env,'vavoo');
      case '/daddy': return await live(u,P,env,'daddy');
      case '/matchora': return await matchoraEp(u,P,env);
      case '/ondemand': return await ondemandEp(u,P,env);
      case '/seg': return await seg(u,req,env);
      case '/grep': return await grepEp(u,env);
      case '/player': return await player(u,P);
      case '/warm': return await warm();
      case '/rawu': return await rawu(u,env);
      case '/vmap': return R(await vmap(),200,TXT());
      case '/ch': return R(elencoCanali(),200,TXT());
      case '/probe': return R(await probe(u),200,TXT());
      case '/why': return R(await why(u,env),200,TXT());
      case '/dump': { const rr=await live(u,P,env,u.searchParams.get('p')); const bb=await rr.text(); return R(bb,200,TXT()); }
      case '/bytetest': return R(await byteTest(u,env),200,TXT());
      case '/freezetest': return R(await freezeTest(u,env),200,TXT());
      case '/codec': return R(await codecScan(u),200,TXT());
      case '/adapt': return R(adaptReport(u),200,TXT());
      case '/diag': return R(await diag(u),200,TXT());
      case '/test': return await testEp(u,env);
      case '/debug': return R(debug(),200,TXT());
      case '/checkseg': return await checkseg(u);
      case '/segtest': return await segtest(u,env);
      case '/ip': {
        const ip=req.headers.get('cf-connecting-ip')||'';
        const r=await fetchT('https://www.cloudflare.com/cdn-cgi/trace',{},8000);
        return R('client: '+ip+'\negress:\n'+(r.ok?await r.text():'err'),200,TXT());
      }
      case '/': return R(uso(P),200,TXT());
      default: return R('404\n'+uso(P),200,TXT());
    }}catch(e){
      const msg=e&&e.message?e.message:String(e);
      log('FATAL '+path+': '+msg);
      if(path==='/seg') return R('ERRORE seg: '+msg,502,TXT());
      return R('ERRORE: '+msg,200,TXT());
    }
  },
  async scheduled(event,env,ctx){ ctx.waitUntil(warm()); }
};

const MIN_SEGS=2, EXTRA_SEGS_MAX=1, BACKOFF_FAIL_MIN=1, CLEAN_DECAY_MS=180000, LAT_RISK_RATIO=0.25;
const SEG_TIMEOUT=10000, SEG_BUFFER_MAX=8388608, WARM_RESERVE=14, PREFETCH_SEGS=3, STALE_FACTOR=4, MAX_BUFFER_SECS=30;
const SEG_CACHE_TTL=120, SEG_API_TTL=120, SEGFAIL_TTL=60000, SEGFAIL_MAX=3, SEGFAIL_EARLY=1;
const PL_CACHE_TTL=500, PL_STALE_MS=2000, PLAYLIST_FRESH_MS=1200, PL_BUST_MS=1000;
const RESOLVE_BUDGET=8000, STATE_STALE_TTL=480000;
const CB_FAIL_WIN=60000, CB_FAIL_TH=4, CB_COOLDOWN=3000, CB_HARD_THRESHOLD=3;
const CB_HARD_BLOCK_MS=300000, CB_HARD_WIN_MS=300000, CB_PERM_THRESHOLD=99;
const CB_PERM_BLOCK_MS=1800000, CB_PERM_WIN_MS=1800000;
const NTV_REFRESH_MARGIN=900, VAVOO_URL_TTL=120000, DADDY_TTL=600000;
const VAVOO_HEALTH_TTL=900000, VAVOO_MAP_TTL=28800000;
const MAX_TOKEN_CACHE=80, MAX_DADDY_CACHE=150, MAX_PLFETCH=200, MAX_PLCACHE=100, MAX_CHADAPT=60;
const ADAPT_TTL_NEW=600000, CLEANUP_INTERVAL_MS=20000, CLEANUP_THROTTLE_LIVE_MS=60000, ZOMBIE_TIMEOUT_MS=90000;
const GRACEFUL_RETRY_COOLDOWN_MS=60000, AUTO_WARM_INTERVAL_MS=180000;
let lastAutoWarm=0;
const PROV_TIMEOUT_MS=20000, LIVE_DEADLINE_MS=22000, CLAMP_RELEASE_MS=30000, VER='TVNOW-CF v10.59';
const DADDY_EDGE_BASES=['https://edge.wedd48c.top','https://dembed.st','https://thedaddy.li','https://thedaddy.pk'];
const DADDY_WATCH_BASES=['https://thedaddy.pk','https://thedaddy.li'];
const DADDY_EDGE_IDS=['869','461','870','576','462','875','460','577','575','574','877','878','879','871','872','873','860','861','862','859','864','865','867','868','863','880'];
const DADDY_EDGE_FAIL_TTL=15000, DADDY_WATCH_TTL=180000, IOSPLAYER_REF='https://ilovetoplay.xyz/', DADDY_FETCH_MAX=30;
const DADDY_WORKING_TTL=300000;
const DADDY_JWT_URL='https://www.newkso.ru/premiumtv/daddyhd.php', DADDY_JWT_REF='https://dlstreams.top/';
const DADDY_LOOKUP_URL='https://chevy.newkso.ru/server_lookup', DADDY_STREAM_REF='https://www.newkso.ru/';
const DADDY_STREAM_DOMAINS=['newkso.ru','enviromentalanimal.horse','soyspace.cyou'];
const DADDY_KNOWN_SERVERS=['ddy6','zeko','wind','dokko1','nfs','wiki','x4'];
const daddyEdgeWorking=new Map(), FREEZE_TTL=20000;

const PROV_CFG={
  ntv:{runwayBase:0,runwayMin:1,segsMin:2,plFresh:300,plStale:2000},
  vavoo:{runwayBase:0,runwayMin:1,segsMin:2,plFresh:300,plStale:2000},
  daddy:{runwayBase:0,runwayMin:1,segsMin:2,plFresh:300,plStale:2000},
  matchora:{runwayBase:0,runwayMin:1,segsMin:2,plFresh:300,plStale:2000},
  ondemand:{runwayBase:0,runwayMin:1,segsMin:2,plFresh:300,plStale:2000}
};

const HOST_WHITELIST=[
  'cfbu247.sbs','tvnow247.today',
  'vavoo.to','geil.to','geil.app','geil.win','kool.to','kool.ws','vavoo.net','huhu.to','oha.to','voltop.net',
  '7jep2q6xee5pjrv.fu8oefd4v2dvlmaarur6crfp.com',
  'dembed.st','thedaddy.li','thedaddy.pk','dlive.sx','daddylive.app','wedd48c.top','edge.wedd48c.top',
  'iosplayer.ru','ilovetoplay.xyz',
  'newkso.ru','hitsplay.fun','dvalna.ru','enviromentalanimal.horse','soyspace.cyou','dlstreams.top',
  'codepcplay.fun','ksohls.ru','romponalis.st','waterera.net','wideiptv.top','livelive24.com',
  'assetrage.net','tiestep.top','icelanders.st','epiembeds.online',
  'matchora.pro','matchora.st','matchora.to','redoboj.cyou',
  'tiktokcdn.com','p16-ad-site-sign-sg.tiktokcdn.com','p19-ad-site-sign-sg.tiktokcdn.com',
  'ondemand.st','damitv.st','messi.damitv.st','90minutes.pro',
  'raw.githubusercontent.com','www.cloudflare.com'
];

const UA_LIST=[
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:125.0) Gecko/20100101 Firefox/125.0',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
];
function uaFor(key){
  const s=String(key||'default'); let h=0;
  for(let i=0;i<s.length;i++) h=(h*31+s.charCodeAt(i))>>>0;
  return UA_LIST[h%UA_LIST.length];
}
function diagOk(u,env){
  const tok=env&&env.ADMIN_TOKEN;
  if(!tok) return true;
  return u.searchParams.get('k')===tok;
}

const CHANNELS=[
  {slug:'rsi-la-1',name:'RSI La 1',ntv:'',vavoo:'rsi la 1',daddy:'',vid6:'2455610203',vid7:'2290395046'},
  {slug:'rsi-la-2',name:'RSI La 2',ntv:'',vavoo:'rsi la 2',daddy:'',vid6:'3590183307',vid7:'3475299702'},
  {slug:'sky-sport-serie-a',name:'Sky Sport Serie A',ntv:'',vavoo:'sky sport serie a',daddy:'880',vid6:'2077387085',vid7:''},
  {slug:'sky-sport-24',name:'Sky Sport 24',ntv:'869',vavoo:'sky sport 24',daddy:'869',vid6:'2775802255',vid7:'3445562519'},
  {slug:'sky-sport-uno',name:'Sky Sport Uno',ntv:'461',vavoo:'sky sport uno',daddy:'461',vid6:'210669162',vid7:'3192996672'},
  {slug:'sky-sport-calcio',name:'Sky Sport Calcio',ntv:'870',vavoo:'sky sport calcio',daddy:'870',vid6:'1665920101',vid7:'449990998'},
  {slug:'sky-sport-tennis',name:'Sky Sport Tennis',ntv:'576',vavoo:'sky sport tennis',daddy:'576',vid6:'2100771782',vid7:'78546677'},
  {slug:'sky-sport-arena',name:'Sky Sport Arena',ntv:'462',vavoo:'sky sport arena',daddy:'462',vid6:'3007400791',vid7:'2555960713'},
  {slug:'sky-sport-basket',name:'Sky Sport Basket',ntv:'875',vavoo:'sky sport basket',daddy:'875',vid6:'2711959620',vid7:'326825326'},
  {slug:'sky-sport-max',name:'Sky Sport Max',ntv:'460',vavoo:'sky sport max',daddy:'460',vid6:'2066326916',vid7:''},
  {slug:'sky-sport-f1',name:'Sky Sport F1',ntv:'577',vavoo:'sky sport f1',daddy:'577',vid6:'4246774056',vid7:'2289038972'},
  {slug:'sky-sport-motogp',name:'Sky Sport MotoGP',ntv:'575',vavoo:'sky sport motogp',daddy:'575',vid6:'3036316886',vid7:'2090703806'},
  {slug:'sky-sport-golf',name:'Sky Sport Golf',ntv:'574',vavoo:'sky sport golf',daddy:'574',vid6:'729945219',vid7:'3897711086'},
  {slug:'dazn-1',name:'DAZN 1',ntv:'877',vavoo:'dazn 1',daddy:'877',vid6:'1376440573',vid7:'2745635299'},
  {slug:'eurosport-1',name:'Eurosport 1',ntv:'878',vavoo:'eurosport 1',daddy:'878',vid6:'3481346857',vid7:'3448075317'},
  {slug:'eurosport-2',name:'Eurosport 2',ntv:'879',vavoo:'eurosport 2',daddy:'879',vid6:'2283887097',vid7:'2317684453'},
  {slug:'sky-calcio-251',name:'Sky Calcio 251',ntv:'871',vavoo:'',daddy:'871',vid6:'',vid7:''},
  {slug:'sky-calcio-252',name:'Sky Calcio 252',ntv:'872',vavoo:'',daddy:'872',vid6:'',vid7:''},
  {slug:'sky-calcio-253',name:'Sky Calcio 253',ntv:'873',vavoo:'',daddy:'873',vid6:'',vid7:''},
  {slug:'sky-cinema-uno',name:'Sky Cinema Uno',ntv:'860',vavoo:'',daddy:'860',vid6:'2872151911',vid7:'1759625738'},
  {slug:'sky-cinema-action',name:'Sky Cinema Action',ntv:'861',vavoo:'',daddy:'861',vid6:'3812796171',vid7:'1144128726'},
  {slug:'sky-cinema-comedy',name:'Sky Cinema Comedy',ntv:'862',vavoo:'',daddy:'862',vid6:'500203271',vid7:'3131104474'},
  {slug:'sky-cinema-collection',name:'Sky Cinema Collection',ntv:'859',vavoo:'',daddy:'859',vid6:'',vid7:'3525837057'},
  {slug:'sky-cinema-romance',name:'Sky Cinema Romance',ntv:'864',vavoo:'',daddy:'864',vid6:'2890008905',vid7:'1281264885'},
  {slug:'sky-cinema-family',name:'Sky Cinema Family',ntv:'865',vavoo:'',daddy:'865',vid6:'415795144',vid7:'3216516117'},
  {slug:'sky-cinema-drama',name:'Sky Cinema Drama',ntv:'867',vavoo:'',daddy:'867',vid6:'',vid7:''},
  {slug:'sky-cinema-suspense',name:'Sky Cinema Suspense',ntv:'868',vavoo:'',daddy:'868',vid6:'1820997555',vid7:'3060043751'},
  {slug:'sky-crime',name:'Sky Crime',ntv:'863',vavoo:'',daddy:'863',vid6:'',vid7:''},
  {slug:'sky-serie',name:'Sky Serie',ntv:'880',vavoo:'',daddy:'880',vid6:'836680112',vid7:''}
];
const ALIASES={'dazn':'dazn-1','dazn-zona':'dazn-1','zona-dazn':'dazn-1','serie-a':'sky-sport-serie-a',
  'sky-calcio-1':'sky-calcio-251','sky-calcio-2':'sky-calcio-252','sky-calcio-3':'sky-calcio-253',
  'sky-sport-24-ntv':'sky-sport-24','sky-sport-uno-italy':'sky-sport-uno'};

const norm=s=>String(s||'').toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
const BY_KEY=(()=>{
  const m=new Map();
  for(const c of CHANNELS){ m.set(c.slug,c); m.set(norm(c.name),c);
    if(c.ntv) m.set(c.ntv,c); if(c.daddy) m.set('d'+c.daddy,c); }
  for(const[a,s]of Object.entries(ALIASES)){ const c=m.get(s); if(c) m.set(a,c); }
  return m;
})();
function findCh(q){
  let k=norm(q); if(BY_KEY.has(k)) return BY_KEY.get(k);
  k=k.replace(/-ntv$/,'').replace(/-daddy$/,'');
  return BY_KEY.get(k)||null;
}
function elencoCanali(){
  const L=['CANALI ('+CHANNELS.length+') - /live?ch=<slug>'];
  for(const c of CHANNELS)
    L.push('  '+c.slug.padEnd(24)+' ntv='+String(c.ntv||'-').padEnd(4)+' vavoo='+(c.vavoo||'-').padEnd(18)+' daddy='+(c.daddy||'-').padEnd(4));
  return L.join('\n');
}
function stripBust(url){
  const s=String(url), qi=s.indexOf('?'); if(qi<0) return s;
  const base=s.slice(0,qi), keep=[];
  for(const kv of s.slice(qi+1).split('&')){
    const name=(kv.split('=')[0]||'').toLowerCase();
    if(name==='_t'||name==='_b'||name==='_p265'||name==='_bt'||name==='_codec') continue;
    keep.push(kv);
  }
  return keep.length?base+'?'+keep.join('&'):base;
}
function hashRange(b,from,to){
  let x=0x811c9dc5; const end=Math.min(to,b.length);
  for(let i=from;i<end;i++){ x^=b[i]; x=(x*0x01000193)>>>0; }
  return x.toString(16).padStart(8,'0');
}
function contentFingerprint(b){
  return [hashRange(b,0,65536),hashRange(b,32768,98304),hashRange(b,131072,196608)].join('-');
}
function strHash(s){ let h=5381; for(let i=0;i<s.length;i++) h=((h<<5)+h+s.charCodeAt(i))>>>0; return h; }
function hostAllowed(urlStr){
  try{
    const h=String(urlStr||'').split('/')[2]||''; if(!h) return false;
    for(const w of HOST_WHITELIST) if(h===w||h.endsWith('.'+w)) return true;
    return false;
  }catch(e){ return false; }
}

const chAdapt=new Map(), ADAPT_TTL=1800000;
function adaptKey(slug,prov){ return(slug||'_')+'|'+(prov||'_'); }
function getAdapt(slug,prov){
  const k=adaptKey(slug,prov); let a=chAdapt.get(k);
  if(!a){ a={segDur:0,samples:0,runway:(PROV_CFG[prov]||PROV_CFG.ntv).runwayBase,
    extraSegs:0,lastBad:0,lastCount:0,retries:0,fails:0,segLat:0,latN:0,t:Date.now()}; chAdapt.set(k,a); }
  return a;
}
function noteSegDur(slug,prov,durs){
  if(!slug||!prov||!durs||!durs.length) return;
  const valid=durs.filter(d=>d>0.2&&d<60); if(!valid.length) return;
  const avg=valid.reduce((x,y)=>x+y,0)/valid.length;
  const a=getAdapt(slug,prov);
  a.segDur=a.segDur?(a.segDur*0.7+avg*0.3):avg;
  a.samples++; a.t=Date.now();
}
function noteSegLatency(slug,prov,ms){
  if(!slug||!prov||!(ms>=0)) return;
  const a=getAdapt(slug,prov);
  if(a.latN>=3&&a.segLat>0&&ms>a.segLat*3) return;
  a.segLat=a.segLat?(a.segLat*0.6+ms*0.4):ms;
  a.latN++; a.t=Date.now();
}
function latRisk(a){
  if(!a||!a.segLat||!a.segDur||a.latN<3) return false;
  return a.segLat>a.segDur*1000*LAT_RISK_RATIO;
}
function noteRetry(slug,prov){ if(!slug||!prov) return; const a=getAdapt(slug,prov); a.retries++; a.t=Date.now(); }
function maybeBackoff(slug,prov){
  if(!slug||!prov) return;
  if(segFailCount(slug,prov)<BACKOFF_FAIL_MIN) return;
  const a=getAdapt(slug,prov), now=Date.now();
  if(a.extraSegs>=EXTRA_SEGS_MAX) return;
  if(now-a.lastBad<30000) return;
  a.extraSegs++; a.lastBad=now; a.t=now;
}
function decayAdapt(){
  const now=Date.now();
  for(const[k,a]of chAdapt){
    if(now-a.t>ADAPT_TTL){ chAdapt.delete(k); continue; }
    if(a.extraSegs>0&&a.lastBad&&now-a.lastBad>CLEAN_DECAY_MS){ a.extraSegs--; a.lastBad=now; }
  }
}
function adaptLine(slug,prov){
  const a=chAdapt.get(adaptKey(slug,prov));
  if(!a) return 'nessuna misura';
  const cfg=PROV_CFG[prov]||PROV_CFG.ntv;
  const sd=a.segDur?a.segDur.toFixed(2)+'s':'n/d';
  const cnt=a.lastCount||'-';
  const delay=(a.segDur&&a.lastCount)?(a.segDur*a.lastCount).toFixed(1)+'s':'n/d';
  const lat=a.segLat?Math.round(a.segLat)+'ms':'n/d';
  return 'segDur '+sd+' | seg '+cnt+' | delay ~'+delay+' | lat '+lat+(latRisk(a)?' RISCHIO':'')+
    ' | +'+a.extraSegs+'seg | fail '+a.fails+' | runway '+cfg.runwayBase+'s';
}
function adaptReport(u){
  const q=u.searchParams.get('ch'), reset=u.searchParams.get('reset')==='1';
  const L=['=== ADATTAMENTO ('+VER+') ===',
    'segsMin 6 | freeze '+STALE_FACTOR+'x | CB '+CB_FAIL_TH+'/'+(CB_FAIL_WIN/1000)+'s cool '+(CB_COOLDOWN/1000)+'s',''];
  if(reset&&q){
    const c=findCh(q), slug=c?c.slug:q, pv=u.searchParams.get('p');
    const keys=pv?[adaptKey(slug,pv)]:['ntv','vavoo','daddy'].map(p=>adaptKey(slug,p));
    for(const k of keys){ const a=chAdapt.get(k); if(a){ a.extraSegs=0; a.lastBad=0; a.retries=0; a.fails=0; a.segLat=0; a.latN=0; } }
    L.push('reset: '+keys.join(', ')); return L.join('\n');
  }
  const keys=q?['ntv','vavoo','daddy'].map(p=>adaptKey(findCh(q)?findCh(q).slug:q,p)):Array.from(chAdapt.keys()).sort();
  if(!keys.length) return L.concat(['nessuna misura: guarda un canale, poi /adapt']).join('\n');
  for(const k of keys){
    if(!chAdapt.get(k)){ L.push(k+': nessuna misura'); continue; }
    const[slug,prov]=k.split('|'); L.push(k+': '+adaptLine(slug,prov));
  }
  return L.join('\n');
}

const tokenCache=new Map(), daddyCache=new Map(), vavooURLCache=new Map(), vavooHealth=new Map(), segFails=new Map();
const cbFails=new Map(), cbCooldown=new Map(), plCache=new Map(), plState=new Map(), upFresh=new Map();
const daddyEdgeFail=new Map(), plFetchCache=new Map(), lastWin=new Map(), freezeDetected=new Map();
const byteSamples=new Map(), freezeSamples=new Map();
const SEGCACHE=(typeof caches!=='undefined')?caches.default:null;
let segStat={apiHits:0,origin:0,joined:0,timeouts:0,swr:0,loopDetect:0,freezeRecover:0,hevcBlock:0,segCorrupt:0,cdnBlip:0,loopInvalidate:0,hardBlock:0,zombieReset:0,gracefulReset:0,buffered:0,bigStream:0,discont:0,clamped:0,pngDecoded:0};
const cbHardBlock=new Map(), cbHardTrips=new Map(), cbPermBlock=new Map(), cbPermTrips=new Map(), skipUntil=new Map(), gracefulRetriedMap=new Map(), provScore=new Map(), PROV_SCORE_TTL=1800000;
const noteProv=(slug,prov,ok)=>{ if(slug&&prov) provScore.set(slug+'|'+prov,{ok:!!ok,t:Date.now()}); };
const provRank=(slug,prov)=>{
  const e=provScore.get((slug||'_')+'|'+(prov||'_'));
  if(!e||Date.now()-e.t>PROV_SCORE_TTL) return 1;
  return e.ok?2:0;
};
let ntvStats={resolve:0,refresh:0,err:0};
const logs=[];
const log=m=>{ logs.push(new Date().toISOString().slice(11,19)+' '+m); if(logs.length>120) logs.shift(); };
let reqStats={day:new Date().toISOString().slice(0,10),live:0,seg:0};
const countReq=k=>{
  const d=new Date().toISOString().slice(0,10);
  if(d!==reqStats.day) reqStats={day:d,live:0,seg:0};
  reqStats[k]++;
};
const cbKey=(slug,prov)=>(slug||'_')+'|'+(prov||'_');
const PROVIDER_ROOM_TTL=600000, providerRooms=new Map();
function roomKey(slug,prov){ return(slug||'_')+'|'+(prov||'_'); }
function getRoom(slug,prov){
  if(!slug||!prov) return null;
  const k=roomKey(slug,prov); let r=providerRooms.get(k);
  if(!r){ r={t:Date.now(),active:false,fails:0}; providerRooms.set(k,r); }
  return r;
}
function activateRoom(slug,prov){
  const now=Date.now(), prefix=slug+'|';
  getRoom(slug,prov);
  for(const[k,r]of providerRooms){
    if(k.indexOf(prefix)===0){
      if(k===roomKey(slug,prov)){ r.active=true; r.t=now; r.fails=0; }
      else r.active=false;
    }
  }
  const k=cbKey(slug,prov);
  cbCooldown.delete(k); cbFails.delete(k); cbHardBlock.delete(k); cbHardTrips.delete(k);
  cbPermBlock.delete(k); cbPermTrips.delete(k); skipUntil.delete(k); clearSegFails(slug,prov);
  freezeDetected.delete(slug+'|'+prov);
  for(const[wk,wv]of lastWin){ if(wk.indexOf(slug+'|')===0&&wv.prov!==prov) lastWin.delete(wk); }
}
function roomRecordFail(slug,prov){ const r=getRoom(slug,prov); if(r){ r.fails++; r.t=Date.now(); } }
function cbRecordFail(slug,prov){
  if(!prov) return;
  const key=cbKey(slug,prov), now=Date.now();
  const arr=(cbFails.get(key)||[]).filter(t=>now-t<CB_FAIL_WIN);
  arr.push(now); cbFails.set(key,arr);
  if(arr.length>=CB_FAIL_TH&&!cbCooldown.has(key)){
    cbCooldown.set(key,now+CB_COOLDOWN);
    log('CB '+key+' cool '+(CB_COOLDOWN/1000)+'s');
  }
}
function cbForceCooldown(slug,prov){
  if(!prov) return; const k=cbKey(slug,prov);
  cbCooldown.set(k,Date.now()+CB_COOLDOWN); cbFails.delete(k);
}
function cbInHardBlock(slug,prov){
  const k=cbKey(slug,prov), until=cbHardBlock.get(k);
  if(!until) return false;
  if(Date.now()>=until){ cbHardBlock.delete(k); cbHardTrips.delete(k); return false; }
  return true;
}
function cbInPermBlock(slug,prov){
  const k=cbKey(slug,prov), until=cbPermBlock.get(k);
  if(!until) return false;
  if(Date.now()>=until){ cbPermBlock.delete(k); cbPermTrips.delete(k); return false; }
  return true;
}
function isSkipped(slug,prov){
  const k=cbKey(slug,prov), until=skipUntil.get(k);
  if(!until) return false;
  if(Date.now()>=until){ skipUntil.delete(k); return false; }
  return true;
}
function cbInCooldown(slug,prov){
  const key=cbKey(slug,prov), until=cbCooldown.get(key);
  if(!until) return false;
  if(Date.now()>=until){ cbCooldown.delete(key); cbFails.delete(key); return false; }
  return true;
}
const cbClear=(slug,prov)=>{ const k=cbKey(slug,prov); cbFails.delete(k); cbCooldown.delete(k); };
const recordSegFail=(ch,prov)=>{
  if(!ch||!prov) return;
  const key=ch+'|'+prov, now=Date.now();
  const arr=(segFails.get(key)||[]).filter(t=>now-t<SEGFAIL_TTL);
  arr.push(now); segFails.set(key,arr);
  const a=getAdapt(ch,prov); a.fails++; a.t=now;
  maybeBackoff(ch,prov);
};
const segFailCount=(ch,prov)=>{
  if(!ch||!prov) return 0; const now=Date.now();
  return(segFails.get(ch+'|'+prov)||[]).filter(t=>now-t<SEGFAIL_TTL).length;
};
const clearSegFails=(ch,prov)=>{ if(ch&&prov) segFails.delete(ch+'|'+prov); };

let lastCleanup=0, lastCleanupLive=0;
const NO_BUST_TTL=1800000, noBustHosts=new Map(), lagMemo=new Map(), LAG_BAD_S=45, LAG_TTL_MS=300000;
const h265Memo=new Map(), H265_TTL=1800000, segInflight=new Map(), servedSeq=new Map();

function cleanupStaleState(force){
  const now=Date.now();
  if(!force&&now-lastCleanup<CLEANUP_INTERVAL_MS) return;
  lastCleanup=now; const cutoff=now-STATE_STALE_TTL;
  for(const[k,e]of servedSeq){
    if(now-e.t>ZOMBIE_TIMEOUT_MS){
      segStat.zombieReset++;
      chAdapt.delete(k); segFails.delete(k); cbFails.delete(k);
      cbHardBlock.delete(k); cbHardTrips.delete(k); cbPermBlock.delete(k); cbPermTrips.delete(k);
      freezeDetected.delete(k); skipUntil.delete(k); servedSeq.delete(k);
    }
  }
  for(const[k,v]of plState) if(v.t<cutoff) plState.delete(k);
  for(const[k,v]of upFresh) if(v.t<cutoff) upFresh.delete(k);
  for(const[k,h]of vavooHealth) if(h.t<cutoff) vavooHealth.delete(k);
  for(const[k,s]of provScore) if(s.t<cutoff) provScore.delete(k);
  for(const[k,t]of daddyEdgeFail) if(now-t>2*DADDY_EDGE_FAIL_TTL) daddyEdgeFail.delete(k);
  for(const[k,e]of plFetchCache) if(!e.inflight&&(!e.txt||now-e.t>10000)) plFetchCache.delete(k);
  for(const[k,arr]of cbFails) if(!arr.length) cbFails.delete(k);
  for(const[k,e]of plCache) if(!k||now-e.t>60000) plCache.delete(k);
  for(const[k,e]of vavooURLCache) if(now>e.exp) vavooURLCache.delete(k);
  for(const[k,arr]of segFails){ const near=arr.filter(t=>now-t<SEGFAIL_TTL); if(near.length) segFails.set(k,near); else segFails.delete(k); }
  for(const[k,t]of noBustHosts) if(now-t>NO_BUST_TTL) noBustHosts.delete(k);
  for(const[k,e]of lagMemo) if(now-e.t>2*LAG_TTL_MS) lagMemo.delete(k);
  for(const[k,e]of h265Memo) if(now-e.t>2*H265_TTL) h265Memo.delete(k);
  for(const[k,e]of segInflight) if(e.done||now-e.t>8000) segInflight.delete(k);
  for(const[k,e]of servedSeq) if(now-e.t>900000) servedSeq.delete(k);
  for(const[k,t]of freezeDetected) if(now-t>FREEZE_TTL) freezeDetected.delete(k);
  for(const[k,e]of byteSamples) if(now-e.t>900000) byteSamples.delete(k);
  for(const[k,e]of freezeSamples) if(now-e.t>900000) freezeSamples.delete(k);
  for(const[k,e]of lastWin) if(now-e.t>600000) lastWin.delete(k);
  for(const[k,t]of cbHardBlock) if(now-t>CB_HARD_BLOCK_MS) cbHardBlock.delete(k);
  for(const[k,arr]of cbHardTrips){ const near=arr.filter(t=>now-t<CB_HARD_WIN_MS); if(near.length) cbHardTrips.set(k,near); else cbHardTrips.delete(k); }
  for(const[k,t]of cbPermBlock) if(now-t>CB_PERM_BLOCK_MS) cbPermBlock.delete(k);
  for(const[k,arr]of cbPermTrips){ const near=arr.filter(t=>now-t<CB_PERM_WIN_MS); if(near.length) cbPermTrips.set(k,near); else cbPermTrips.delete(k); }
  for(const[k,t]of skipUntil) if(now>t) skipUntil.delete(k);
  for(const[k,t]of gracefulRetriedMap) if(now-t>GRACEFUL_RETRY_COOLDOWN_MS) gracefulRetriedMap.delete(k);
  for(const[k,a]of chAdapt) if(now-a.t>ADAPT_TTL_NEW) chAdapt.delete(k);
  for(const[k,r]of providerRooms) if(now-r.t>PROVIDER_ROOM_TTL) providerRooms.delete(k);
  for(const[k,t]of daddyEdgeWorking) if(now-t>DADDY_WORKING_TTL) daddyEdgeWorking.delete(k);
  if(plCache.size>MAX_PLCACHE){
    const ks=Array.from(plCache.keys()).sort((a,b)=>plCache.get(a).t-plCache.get(b).t);
    for(let i=0;i<ks.length-MAX_PLCACHE;i++) plCache.delete(ks[i]);
  }
  if(chAdapt.size>MAX_CHADAPT){
    const ks=Array.from(chAdapt.keys()).sort((a,b)=>chAdapt.get(a).t-chAdapt.get(b).t);
    for(let i=0;i<ks.length-MAX_CHADAPT;i++) chAdapt.delete(ks[i]);
  }
  if(plFetchCache.size>MAX_PLFETCH){
    const ks=Array.from(plFetchCache.keys()).sort((a,b)=>(plFetchCache.get(a).t||0)-(plFetchCache.get(b).t||0));
    for(let i=0;i<ks.length-MAX_PLFETCH;i++) plFetchCache.delete(ks[i]);
  }
  decayAdapt();
}
function getPlState(key){
  let st=plState.get(key);
  if(!st){ st={lastSeq:-1,lastUpSeq:-1,base:'',discont:false,clampAt:0,t:Date.now()}; plState.set(key,st); }
  return st;
}
function noteServedSeq(slug,prov,seq){ if(slug&&prov) servedSeq.set(slug+'|'+prov,{seq,t:Date.now()}); }
function servedSeqManual(){
  const now=Date.now(), rows=[];
  for(const[k,e]of servedSeq){
    if(now-e.t>900000){ servedSeq.delete(k); continue; }
    rows.push(k+'='+e.seq+' ('+Math.round((now-e.t)/1000)+'s fa)');
  }
  return rows.sort().join(', ')||'nessuno';
}
function invalidatePlCacheForLoop(slug,prov){
  if(!slug||!prov) return;
  const prefix=slug+':'+prov+':';
  for(const k of plCache.keys()) if(k.startsWith(prefix)) plCache.delete(k);
  segStat.loopInvalidate++;
}
function getVavooHealth(slug){
  const h=vavooHealth.get(slug);
  if(!h) return{prefer7:false,t:0,fails6:0,fails7:0};
  if(Date.now()-h.t>VAVOO_HEALTH_TTL){ vavooHealth.delete(slug); return{prefer7:false,t:0,fails6:0,fails7:0}; }
  return h;
}
function updateVavooHealth(slug,num){
  const h=getVavooHealth(slug); h.t=Date.now(); h.prefer7=(num===7);
  if(num===6||num===0) h.fails6=0; if(num===7||num===0) h.fails7=0;
  vavooHealth.set(slug,h);
}
function vavooFlip(slug){
  const h=getVavooHealth(slug); h.t=Date.now(); h.prefer7=!h.prefer7; h.fails6=0; h.fails7=0;
  vavooHealth.set(slug,h); vavooURLCache.delete(slug);
}
function recordVavooFail(slug,idNum){
  const h=getVavooHealth(slug); h.t=Date.now();
  if(idNum===6) h.fails6++; else h.fails7++;
  if(h.fails6>=3) h.prefer7=true; if(h.fails7>=3) h.prefer7=false;
  vavooHealth.set(slug,h);
}
const plCacheSet=(ck,txt)=>{ if(ck) plCache.set(ck,{txt,t:Date.now()}); };

function checkFreshOrThrow(key,upSeq,upTarget,prov,slug){
  const now=Date.now(), st=upFresh.get(key);
  if(!st||upSeq!==st.seq){
    upFresh.set(key,{seq:upSeq,t:now});
    if(freezeDetected.has(key)){ freezeDetected.delete(key); segStat.freezeRecover++; }
    return;
  }
  const maxAge=Math.max(20,(upTarget||4)*STALE_FACTOR)*1000;
  if(now-st.t>maxAge){
    freezeDetected.set(key,now);
    cbForceCooldown(slug,prov);
    invalidatePlCacheForLoop(slug,prov);
    for(const[wk,wv]of lastWin){ if(wv.prov===prov&&wk.indexOf(slug+'|')===0) lastWin.delete(wk); }
    segStat.loopDetect++;
    throw new Error(prov+' FREEZE '+Math.round((now-st.t)/1000)+'s');
  }
}
const h265Bad=key=>{ const e=h265Memo.get(key); return!!(e&&Date.now()-e.t<H265_TTL&&e.bad); };
const noteH265=(key,bad)=>{ if(key) h265Memo.set(key,{bad:!!bad,t:Date.now()}); };

function tsParseVideoCodec(b){
  try{
    const nPkts=Math.min(Math.floor(b.length/188),140);
    const pmtPids=new Set(); let has={h264:false,h265:false,audio:false}; const sections=[];
    for(let i=0;i<nPkts;i++){
      const o=i*188; if(b[o]!==0x47) continue;
      const afc=(b[o+3]>>4)&0x3; if(afc===0||afc===2) continue;
      if((b[o+1]&0x40)!==0x40) continue;
      let p=o+4; if(afc===3) p+=1+b[p];
      if(p>=o+188) continue; p+=1+b[p];
      if(p+8>o+188) continue;
      const pid=((b[o+1]&0x1f)<<8)|b[o+2], secLen=((b[p+1]&0x0f)<<8)|b[p+2];
      if(pid===0){
        const end=Math.min(p+3+Math.max(0,secLen-4),o+188);
        for(let q=p+8;q+4<=end;q+=4){
          const prog=(b[q]<<8)|b[q+1], pmt=((b[q+2]&0x1f)<<8)|b[q+3];
          if(prog!==0&&pmt) pmtPids.add(pmt);
        }
      } else sections.push({pid,o:p,end:Math.min(p+3+Math.max(0,secLen-4),o+188)});
    }
    for(const sec of sections){
      if(!pmtPids.has(sec.pid)) continue;
      let c=sec.o+3+2+1+1+1+2;
      if(c+2>sec.end) continue;
      const pil=((b[c]&0x0f)<<8)|b[c+1]; c+=2+pil;
      while(c+5<=sec.end){
        const st=b[c], esLen=((b[c+3]&0x0f)<<8)|b[c+4];
        if(st===0x1b) has.h264=true;
        else if(st===0x24) has.h265=true;
        else if(st===0x0f||st===0x11) has.audio=true;
        c+=5+esLen;
      }
    }
    if(has.h264&&has.h265) return'both';
    if(has.h264) return'h264';
    if(has.h265) return'h265';
    return'unknown';
  }catch(e){ return'unknown'; }
}
function masterCodecVerdict(txt){
  const lines=String(txt).split(/\r?\n/);
  let video=0, avc=0, hevc=0, declared=0, audioGroups=0;
  for(const raw of lines){
    const line=raw.trim();
    if(line.startsWith('#EXT-X-MEDIA')&&/TYPE=AUDIO/i.test(line)) audioGroups++;
    if(!line.startsWith('#EXT-X-STREAM-INF')) continue;
    const cx=(line.match(/CODECS="([^"]+)"/)||[])[1]||'';
    const isAudioOnly=!/RESOLUTION=/.test(line)&&!/(avc|hevc|hvc|vp09|av01)/i.test(cx);
    if(isAudioOnly) continue;
    video++; if(cx) declared++;
    if(/(hevc|hvc1|hev1|h265|dvh)/i.test(cx)) hevc++;
    else if(/avc1|avc3/i.test(cx)) avc++;
  }
  return{video,avc,hevc,declared,audioGroups,onlyHevc:(declared>0&&video>0&&avc===0&&hevc>0)};
}
async function probeH265(slug,prov,absUrl,ctx){
  if(!slug||!prov||!absUrl) return;
  const key=slug+'|'+prov, e=h265Memo.get(key);
  if(e&&Date.now()-e.t<H265_TTL) return;
  noteH265(key,false);
  try{
    const ref=(ctx&&ctx.ref)||'https://thedaddy.li/';
    const h=getBrowserHeaders(ref,slug+'|'+prov);
    const o=ctx&&ctx.origin; if(o) h['Origin']=o;
    if(/newkso|ksohls/i.test(absUrl)){ h['Referer']='https://www.newkso.ru/'; h['Origin']='https://www.newkso.ru'; }
    else if(ref.includes('thedaddy')||ref.includes('dembed')){ h['Referer']='https://dembed.st/'; h['Origin']='https://dembed.st'; }
    h['Range']='bytes=0-32767';
    const r=await fetchT(absUrl+(absUrl.includes('?')?'&':'?')+'_p265=1',{headers:h},7000);
    if(!r.ok) return;
    const ab=await r.arrayBuffer();
    const codec=tsParseVideoCodec(new Uint8Array(ab.slice(0,131072)));
    if(codec==='h265'||codec==='both'){ noteH265(key,true); segStat.hevcBlock++; }
  }catch(e){}
}

function segCacheKey(abs){
  const qi=abs.indexOf('?'); if(qi<0) return abs;
  const base=abs.slice(0,qi), keep=[];
  for(const kv of abs.slice(qi+1).split('&')){
    const name=(kv.split('=')[0]||'').toLowerCase();
    if(name==='_t'||name==='_b'||name==='_p265'||name==='_bt'||name==='_codec') continue;
    keep.push(kv);
  }
  const q=keep.length?'?'+keep.join('&'):'';
  return base+q+'#k'+strHash(base+q).toString(36);
}
function plBust(url){
  if(/[?&]_b=\d+/.test(url)) return url;
  const b=Math.floor(Date.now()/PL_BUST_MS)*PL_BUST_MS;
  return url+(url.includes('?')?'&':'?')+'_b='+b;
}
const CF_NO_CACHE_PL=()=>({cf:{cacheTtl:0,cacheEverything:false}});
async function fetchPlaylistSmart(url,headers,timeoutMs){
  const host=String(url).split('/')[2]||'', banned=noBustHosts.get(host)||0;
  if(Date.now()-banned>NO_BUST_TTL){
    const r=await fetchT(plBust(url),Object.assign({headers},CF_NO_CACHE_PL()),timeoutMs);
    if(r.status===403||r.status===400) noBustHosts.set(host,Date.now()); else return r;
  }
  return await fetchT(url,Object.assign({headers},CF_NO_CACHE_PL()),timeoutMs);
}
function fetchUpstreamPl(key,url,headers,timeoutMs){
  const now=Date.now(), e=plFetchCache.get(key);
  if(e&&e.txt&&now-e.t<PLAYLIST_FRESH_MS) return Promise.resolve(e.txt);
  if(e&&e.inflight) return e.inflight;
  const prevTxt=e&&e.txt?e.txt:null;
  const p=(async()=>{
    const r=await fetchPlaylistSmart(url,headers,timeoutMs);
    const txt=r.ok?await r.text():'';
    if(!txt.includes('#EXTM3U')) throw new Error('upstream '+r.status);
    return txt;
  })();
  plFetchCache.set(key,{t:now,inflight:p});
  return p.then(txt=>{ plFetchCache.set(key,{t:Date.now(),txt,inflight:null}); return txt; })
    .catch(err=>{ plFetchCache.delete(key); if(prevTxt) return prevTxt; throw err; });
}
function withSegSingleFlight(key,fn){
  const e=segInflight.get(key);
  if(e&&e.p&&!e.done&&Date.now()-e.t<25000){
    segStat.joined++;
    return e.p.then(()=>fn(),()=>fn());
  }
  const entry={p:null,done:false,t:Date.now()}, p=fn();
  entry.p=p; segInflight.set(key,entry);
  const fin=()=>{ entry.done=true; const cur=segInflight.get(key); if(cur===entry) segInflight.delete(key); };
  p.then(fin,fin);
  return p;
}
function isVideoCt(ct){ ct=String(ct||'').toLowerCase(); return/mpegurl|mp2t|mp4|octet-stream|video\//.test(ct)&&!/html|json|xml/.test(ct); }
function validateSegment(b){
  if(!b||b.length<188) return{ok:false,reason:'too small'};
  if(b[0]!==0x47) return{ok:false,reason:'no sync byte'};
  let syncHits=0, checked=0;
  const max=Math.min(Math.floor(b.length/188),12);
  for(let i=0;i<max;i++){ checked++; if(b[i*188]===0x47) syncHits++; }
  if(checked>=4&&syncHits<Math.ceil(checked*0.60))
    return{ok:false,reason:'sync misaligned '+syncHits+'/'+checked};
  return{ok:true,reason:'ok'};
}
function stripHevc(url){
  let s=String(url||'');
  s=s.replace(/\/hevc\//i,'/').replace(/\/h265\//i,'/');
  const collapse=u=>u.replace(/([^:])\/{2,}/g,'$1/');
  const qi=s.indexOf('?'); if(qi<0) return collapse(s);
  const base=collapse(s.slice(0,qi)), keep=[];
  for(const kv of s.slice(qi+1).split('&')){
    const eq=kv.indexOf('='), name=(eq>=0?kv.slice(0,eq):kv).toLowerCase(), val=eq>=0?kv.slice(eq+1):'';
    if(name==='codec'&&/^(h265|hevc|hvc1|hev1)$/i.test(val)) continue;
    if(name==='hevc') continue;
    keep.push(kv);
  }
  return keep.length?base+'?'+keep.join('&'):base;
}
async function fetchSegmentWithCache(target,h,range,opts){
  const skipApi=opts&&opts.skipApiCache, skipCf=opts&&opts.skipCfCache;
  const ch=opts&&opts.ch, prov=opts&&opts.prov;
  const to=(opts&&opts.timeoutMs)||SEG_TIMEOUT;
  const fzKey=(ch||'')+'|'+(prov||''), fz=freezeDetected.get(fzKey);
  const skipForFreeze=fz&&(Date.now()-fz<FREEZE_TTL);
  const key=segCacheKey(target);
  if(SEGCACHE&&!range&&!skipApi&&!skipForFreeze){
    try{
      const hit=await SEGCACHE.match(key);
      if(hit){
        segStat.apiHits++;
        const hh={'content-type':hit.headers.get('content-type')||'video/mp2t',
          'cache-control':'no-cache, no-store, must-revalidate','pragma':'no-cache','expires':'0',
          'access-control-allow-origin':'*'};
        const cl=hit.headers.get('x-content-length'); if(cl) hh['content-length']=cl;
        return{resp:new Response(hit.body,{status:200,headers:hh}),fromCache:'api'};
      }
    }catch(e){}
  }
  const cfOpt=(skipCf||skipForFreeze)?{cacheTtl:0,cacheEverything:false}:(range?{cacheTtl:0}:{cacheTtl:SEG_CACHE_TTL,cacheEverything:true});
  let r; const t0=Date.now();
  try{ r=await fetchT(target,{headers:h,cf:cfOpt},to); }
  catch(e){ segStat.timeouts++; throw e; }
  const ms=Date.now()-t0;
  if(r.status===200){ segStat.origin++; noteSegLatency(ch,prov,ms); }
  const ct=r.headers.get('content-type')||'';
  if(r.status===200&&!range&&isVideoCt(ct)){
    const clh=parseInt(r.headers.get('content-length')||'0',10);
    if(clh&&clh>SEG_BUFFER_MAX){ segStat.bigStream++; return{resp:r,fromCache:'origin-big'}; }
    try{
      const buf=await r.arrayBuffer(); segStat.buffered++;
      if(SEGCACHE&&!skipCf&&!skipForFreeze){
        try{
          const stored=new Response(buf,{headers:{
            'content-type':ct||'video/mp2t','cache-control':'public, max-age='+SEG_API_TTL,
            'x-content-length':String(buf.byteLength)}});
          bg(()=>SEGCACHE.put(key,stored));
        }catch(e){}
      }
      return{resp:new Response(buf,{status:200,headers:{'content-type':ct||'video/mp2t'}}),fromCache:'buffered',buf};
    }catch(e){ return{resp:r,fromCache:'origin'}; }
  }
  return{resp:r,fromCache:(skipApi||skipForFreeze)?'origin-fresh':'origin'};
}
async function emitPlaylist(ck,slug,prov,txt,baseUrl,ctx){
  const p=parseMediaPl(txt);
  if(p.isMaster){ const v=masterCodecVerdict(txt); if(v.onlyHevc){ noteH265(slug+'|'+prov,true); segStat.hevcBlock++; } }
  let published=[];
  if(!p.isMaster&&p.segs.length){
    checkFreshOrThrow(slug+'|'+prov,p.upSeq,p.upTarget,prov,slug);
    const durs=p.segs.map(s=>s.dur||p.upTarget);
    noteSegDur(slug,prov,durs);
    const plan=pickWindow(durs,prov,slug,ctx&&ctx.forceSegs,ctx&&ctx.wide);
    published=p.segs.slice(-plan.count);
  }
  if(!p.isMaster) noteSrcLag(slug+'|'+prov,srcLagOf(p));
  const out=rewriteAny(txt,baseUrl,Object.assign({},ctx,{stateKey:slug+'|'+prov}));
  if(published.length){
    const first=published[0], rest=published.slice(1);
    try{ bg(()=>warmSeg(absSegUrl(first.url,baseUrl),ctx)); }catch(e){}
    for(const s of rest){ try{ bg(()=>warmSeg(absSegUrl(s.url,baseUrl),ctx)); }catch(e){} }
    try{
      const last=published[published.length-1], next1=predictNextSeg(last.url,baseUrl);
      if(next1) bg(()=>warmSeg(next1,ctx));
    }catch(e){}
  }
  plCacheSet(ck,out);
  if(ctx&&ctx.winKey) lastWin.set(ctx.winKey,{prov,t:Date.now()});
  return R(out,200,HLS_NO_CACHE());
}
function predictNextSeg(lastUrl,baseUrl){
  const abs=absSegUrl(lastUrl,baseUrl);
  const m=abs.match(/^(.*[\/\-_.])(\d{1,9})(\.[a-zA-Z][a-zA-Z0-9]*)(\?.*)?$/);
  if(!m) return null;
  const prefix=m[1], numStr=m[2], ext=m[3]||'', qs=m[4]||'';
  const next=(parseInt(numStr,10)+1).toString().padStart(numStr.length,'0');
  return prefix+next+ext+qs;
}
async function warmSeg(abs,ctx,force){
  if(!force&&!subFree(1)) return;
  subSpend(1);
  const ref=(ctx&&ctx.ref)||'https://thedaddy.li/';
  const ch=(ctx&&ctx.ch)||'', prov=(ctx&&ctx.prov)||'';
  const h=getBrowserHeaders(ref,ch+'|'+prov);
  const o=ctx&&ctx.origin; if(o) h['Origin']=o;
  if(/newkso|ksohls/i.test(abs)){ h['Referer']='https://www.newkso.ru/'; h['Origin']='https://www.newkso.ru'; }
  else if(ref.includes('thedaddy')||ref.includes('dembed')){ h['Referer']='https://dembed.st/'; h['Origin']='https://dembed.st'; }
  try{ await withSegSingleFlight(segCacheKey(abs)+'|r1',()=>fetchSegmentWithCache(abs,h,null,{ch,prov,timeoutMs:SEG_TIMEOUT})); }catch(e){}
}

const HEARTBEAT_MS=300000; let lastHeartbeat=0;
function heartbeat(){ const now=Date.now(); if(now-lastHeartbeat<HEARTBEAT_MS) return; lastHeartbeat=now; warmNext(4,20); }
let warmCursor=0, lastWarm=0;
function warmNext(n,reserve){
  const avail=Math.max(0,SUB_BUDGET-(reserve||0)), n2=Math.min(n,Math.floor(avail/6));
  if(!n2) return; if(Date.now()-lastWarm<10000) return;
  lastWarm=Date.now(); subSpend(n2*6);
  const jobs=[];
  for(let i=0;i<n2&&i<CHANNELS.length;i++){
    const c=CHANNELS[(warmCursor+i)%CHANNELS.length];
    jobs.push((async()=>{
      try{ if(c.ntv) await ntvToken(c.ntv,c.slug); }catch(e){}
      try{ if(c.daddy) await daddyResolve(c.daddy,c.slug); }catch(e){}
      try{ if(c.vavoo||c.vid6||c.vid7) await vavooResolveDual(c.slug,c.vavoo,c.vid6,c.vid7); }catch(e){}
    })());
  }
  warmCursor=(warmCursor+n2)%CHANNELS.length;
  const p=Promise.all(jobs).catch(()=>{});
  if(MODULE_CTX){ try{ MODULE_CTX.waitUntil(p); }catch(e){} }
  return p;
}

const NTV_API='https://chat.cfbu247.sbs/api/resolve-dlstream/';
async function ntvToken(id,slug){
  const now=Date.now()/1000, c=tokenCache.get(id);
  if(c&&c.exp-now>NTV_REFRESH_MARGIN) return c;
  if(c&&c.exp-now>0&&c.exp-now<60){ bg(()=>ntvTokenRefresh(id,slug).catch(()=>{})); return c; }
  return ntvTokenRefresh(id,slug);
}
async function ntvTokenRefresh(id,slug){
  const now=Date.now()/1000;
  if(tokenCache.size>MAX_TOKEN_CACHE){
    const ks=Array.from(tokenCache.keys());
    for(let i=0;i<ks.length-MAX_TOKEN_CACHE;i++) tokenCache.delete(ks[i]);
  }
  ntvStats.resolve++;
  const r=await fetchT(NTV_API+id,{headers:getBrowserHeaders('https://tvnow247.today/',(slug||'')+'|ntv')},10000);
  if(r.status===401||r.status===403||r.status===429){ ntvStats.err++; throw new Error('ntv transient '+r.status); }
  if(!r.ok){ ntvStats.err++; cbRecordFail(slug,'ntv'); throw new Error('ntv api '+r.status); }
  const j=await r.json().catch(()=>null);
  const m3u8=j&&(j.m3u8||j.proxyPlaylistUrl||j.proxyPlayerUrl);
  if(!m3u8){ ntvStats.err++; cbRecordFail(slug,'ntv'); throw new Error('ntv senza m3u8'); }
  let exp=+(String(m3u8).match(/[?&]e=(\d+)/)||[])[1]||(now+3600);
  if(exp-now<120) exp=now+120;
  const entry={m3u8,exp,ref:(j&&j.referer)||'https://tvnow247.today/'};
  tokenCache.set(id,entry); cbClear(slug,'ntv');
  return entry;
}
async function ntvPlaylist(id,slug){
  let tk=await ntvToken(id,slug);
  const H=()=>getBrowserHeaders(tk.ref,(slug||'')+'|ntv');
  let txt;
  try{ txt=await fetchUpstreamPl('ntv|'+id,tk.m3u8,H(),8000); }
  catch(e){
    tokenCache.delete(id); ntvStats.refresh++;
    tk=await ntvToken(id,slug);
    txt=await fetchUpstreamPl('ntv|'+id+'|r',tk.m3u8,H(),8000);
  }
  return{txt,ref:tk.ref,base:tk.m3u8};
}
// --- PROVIDER DADDY --------------------------------------------------------
function fetchD(url,opt,ms){
  if(DADDY_FETCHES>=DADDY_FETCH_MAX||SUB_BUDGET<10) throw new Error('daddy: budget subrequest esaurito');
  DADDY_FETCHES++; SUB_BUDGET=Math.max(0,SUB_BUDGET-1);
  return fetchT(url,opt,ms);
}
function dlhdCleanHtml(html){
  return String(html)
    .replace(/window\[['"][A-Za-z0-9]{8,24}['"]\]\s*=\s*['"][^'"]{500,}['"]/g,'')
    .replace(/<script[^>]*>[^<]*aclib\.run[^<]*<\/script>/gi,'');
}
const dlhdOriginOf=u=>{const m=String(u||'').match(/^https?:\/\/[^/]+/);return m?m[0]:'';};
function dlhdAbsUrl(src,base){
  if(src.startsWith('//')) return 'https:'+src;
  if(/^https?:/i.test(src)) return src;
  if(src.startsWith('/')) return dlhdOriginOf(base)+src;
  return base.replace(/[^/]*$/,'')+src.replace(/^\.\//,'');
}
function dlhdIframes(html){
  const out=[];
  for(const m of String(html).matchAll(/<iframe[^>]*>/gi)){
    const tag=m[0], src=(tag.match(/src=["']([^"']+)["']/i)||[])[1];
    if(!src) continue;
    if(/google|facebook|twitter|histats|doubleclick|adcash|aclib|googlesyndication|amazon-adsystem|criteo|outbrain|taboola|adnxs|pubmatic|openx|smartadserver|adservice|propellerads|adsterra|popads|zedo|recaptcha|\/ads\//i.test(src)) continue;
    const fid=(tag.match(/id=["']([^"']+)["']/i)||[])[1]||'', fcls=(tag.match(/class=["']([^"']+)["']/i)||[])[1]||'';
    out.push({src,fid,fcls});
  }
  return out.filter(f=>f.fid==='thatframe').concat(out.filter(f=>f.fid!=='thatframe'&&/video/i.test(f.fcls)),out.filter(f=>f.fid!=='thatframe'&&!/video/i.test(f.fcls)));
}
function econfigDecode(b64){
  try{
    let raw; try{raw=atob(b64);}catch(e){return null;}
    const size=Math.ceil(raw.length/4), parts=['','','',''], ORDER=[2,0,3,1];
    for(let i=0;i<4;i++){
      const chunk=raw.slice(i*size,(i+1)*size);
      let dec; try{dec=atob(chunk.slice(0,3)+chunk.slice(4));}catch(e){return null;}
      parts[ORDER[i]]=dec;
    }
    const bin=parts.join(''), bytes=new Uint8Array(bin.length);
    for(let i=0;i<bin.length;i++) bytes[i]=bin.charCodeAt(i)&255;
    const cfg=JSON.parse(new TextDecoder().decode(bytes));
    if(cfg&&(cfg.stream_url||cfg.stream_url_nop2p)) return(cfg.p2p===false||cfg.url_nop2p)?(cfg.stream_url_nop2p||cfg.stream_url):(cfg.stream_url||cfg.stream_url_nop2p);
    return null;
  }catch(e){return null;}
}
function xorDecodeScript(html){
  const m=String(html).match(/var\s+\w+=\[([0-9,\s]+)\]\s*,\s*\w+=(\d+)\s*,\s*\w+=(\d+)/);
  if(!m) return null;
  const nums=m[1].split(',').map(n=>parseInt(n.trim(),10)).filter(n=>!isNaN(n));
  if(nums.length<200) return null;
  const xor=parseInt(m[2],10), sub=parseInt(m[3],10);
  let s='';
  for(const n of nums) s+=String.fromCharCode((((n^xor)-sub)+256)&255);
  return s;
}
async function dlhdVerify(url,h){
  try{
    const r=await fetchD(url,{headers:h,cf:{cacheTtl:0,cacheEverything:false}},6000);
    if(!r.ok) return null;
    const t=await r.text();
    return t.includes('#EXTM3U')?t:null;
  }catch(e){return null;}
}
async function dlhdTokenMint(edge,chan,ticket,embOrigin){
  try{
    let tu=edge.replace(/\/$/,'')+'/api/playlist-token?slug='+encodeURIComponent(chan);
    if(ticket) tu+='&tk='+encodeURIComponent(ticket);
    const r=await fetchD(tu,{headers:{'User-Agent':uaFor('daddy'),'Accept':'*/*','Origin':embOrigin,'Referer':embOrigin+'/'}},6000);
    if(!r.ok) return null;
    const t=await r.text();
    let tk=null;
    try{const j=JSON.parse(t); tk=j.token||j.tk||j.key||null;}catch(e){tk=t.trim();}
    return(tk&&tk.length<600)?tk:null;
  }catch(e){return null;}
}
async function dlhdChain(html,pageUrl,id,depth){
  html=dlhdCleanHtml(html);
  const embOrigin=dlhdOriginOf(pageUrl), hp=()=>getBrowserHeaders(pageUrl,(id||'')+'|daddy'), wref={ref:pageUrl,origin:embOrigin};
  const dc=String(html).match(/data-config=["']([^"']+)["']/);
  if(dc){
    try{
      const cu=dlhdAbsUrl(dc[1],pageUrl), cr=await fetchD(cu,{headers:hp(),cf:{cacheTtl:0,cacheEverything:false}},6000);
      if(cr.ok){
        const cj=await cr.json().catch(()=>null), srcs=(cj&&Array.isArray(cj.sources))?cj.sources:[];
        for(const s of srcs.slice(0,3)){
          if(typeof s!=='string'||s.indexOf('.m3u8')<0) continue;
          const u=dlhdAbsUrl(s,pageUrl);
          if(await dlhdVerify(u,hp())) return Object.assign({url:u},wref);
        }
      }
    }catch(e){}
  }
  const src=String(html).match(/const\s+SRC\s*=\s*["']([^"']+\.m3u8[^"']*)["']/), edge=String(html).match(/const\s+EDGE\s*=\s*["']([^"']+)["']/), chan=String(html).match(/const\s+CHANNEL\s*=\s*["']([^"'\s]+)["']/);
  if(src&&edge&&chan){
    try{
      if(dlhdOriginOf(src[1])===dlhdOriginOf(edge[1])){
        const ticket=(String(html).match(/const\s+TICKET\s*=\s*["']([^"']+)["']/)||[])[1], tk=await dlhdTokenMint(edge[1],chan[1],ticket,embOrigin), sep=src[1].includes('?')?'&':'?';
        if(tk){
          for(const pn of['token','tk']){
            const u=src[1]+sep+pn+'='+encodeURIComponent(tk);
            if(await dlhdVerify(u,hp())) return Object.assign({url:u},wref);
          }
        }
        if(await dlhdVerify(src[1],hp())) return Object.assign({url:src[1]},wref);
      }
    }catch(e){}
  }
  const ec=String(html).match(/window\._econfig\s*=\s*["']([^"']+)["']/);
  if(ec){
    const u=econfigDecode(ec[1]);
    if(u&&await dlhdVerify(u,hp())) return Object.assign({url:u},wref);
  }
  const dec=xorDecodeScript(html);
  if(dec){
    const link=dec.match(/loadStreamUrl\(\s*["']([^"']+)/)||dec.match(/"ticketUrl"\s*:\s*"([^"]+)/);
    if(link){
      try{
        const tu=dlhdAbsUrl(link[1].replace(/\\\//g,'/'),pageUrl), token=tu.split('?')[0].replace(/\/+$/,'').split('/').pop(), tr=await fetchD(tu,{headers:hp()},6000);
        if(tr.ok){
          const b=new Uint8Array(await tr.arrayBuffer());
          if(b.length>2&&token){
            const seed=b[0]; let su='';
            for(let i=1;i<b.length;i++) su+=String.fromCharCode(b[i]^token.charCodeAt((i-1)%token.length)^((seed+i-1)&255));
            if(/^https?:\/\//.test(su)&&su.includes('.m3u8')&&await dlhdVerify(su,hp())) return Object.assign({url:su},wref);
          }
        }
      }catch(e){}
    }
  }
  const ab=String(html).match(/atob\(["']([A-Za-z0-9+/=]+)["']\)/);
  if(ab){
    try{
      const u=atob(ab[1]);
      if(/^https?:\/\//.test(u)&&u.includes('.m3u8')&&await dlhdVerify(u,hp())) return Object.assign({url:u},wref);
    }catch(e){}
  }
  let tried=0;
  for(const m of String(html).matchAll(/https?:\/\/[^"'\s\\]+\.m3u8[^"'\s\\]*/g)){
    if(tried>=2) break;
    tried++;
    if(await dlhdVerify(m[0],hp())) return Object.assign({url:m[0]},wref);
  }
  const frs=dlhdIframes(html);
  for(const f of frs){
    const abs=dlhdAbsUrl(f.src,pageUrl);
    if(/premiumtv/i.test(abs)){
      try{
        const parent=abs.split('/premiumtv')[0], lr=await fetchD(parent+'/server_lookup.php?channel_id='+id,{headers:hp()},6000);
        if(lr.ok){
          const j=await lr.json().catch(()=>null), sk=j&&(j.server_key||j.key);
          if(sk){
            const su='https://'+sk+'new.iosplayer.ru/'+sk+'/'+id+'/mono.m3u8', hi={'User-Agent':uaFor((id||'')+'|daddy'),'Accept':'*/*','Referer':IOSPLAYER_REF,'Origin':'https://ilovetoplay.xyz'};
            if(await dlhdVerify(su,hi)) return{url:su,ref:IOSPLAYER_REF,origin:'https://ilovetoplay.xyz'};
          }
        }
      }catch(e){}
    }
  }
  if(depth>0){
    for(const f of frs.slice(0,3)){
      const abs=dlhdAbsUrl(f.src,pageUrl);
      if(!/^https?:/i.test(abs)) continue;
      try{
        const ir=await fetchD(abs,{headers:getNavHeaders(pageUrl,(id||'')+'|daddy'),cf:{cacheTtl:0,cacheEverything:false}},7000);
        if(!ir.ok) continue;
        const w=await dlhdChain(await ir.text(),abs,id,depth-1);
        if(w) return w;
      }catch(e){}
    }
  }
  return null;
}
async function daddyResolveWatch(id,slug){
  for(const base of DADDY_WATCH_BASES){
    for(const pageUrl of[base+'/embed/stream-'+id+'.php',base+'/watch.php?id='+id]){
      try{
        const r=await fetchD(pageUrl,{headers:getNavHeaders(base+'/',(slug||id||'')+'|daddy'),cf:{cacheTtl:0,cacheEverything:false}},7000);
        if(!r.ok){log('daddy pagina '+base+' HTTP '+r.status);continue;}
        const w=await dlhdChain(await r.text(),pageUrl,id,2);
        if(w) return w;
      }catch(e){log('daddy '+base+' err: '+(e&&e.message));}
    }
  }
  return null;
}
function extractMasterFromPlayer(html){
  const s0=String(html), srcM=s0.match(/(?:const|var|let)\s+SRC\s*=\s*["']([^"']+\.m3u8[^"']*)["']/i)||s0.match(/["'](https?:\/\/[^"'\s]+\.m3u8[^"'\s]*)["']/i);
  if(srcM&&/^https?:\/\//i.test(srcM[1])) return srcM[1].trim();
  for(const m of s0.matchAll(/[A-Za-z0-9+/]{40,}={0,2}/g)){
    let d=null; try{d=atob(m[0]);}catch(e){continue;}
    if(/^https?:\/\/\S+\.m3u8/i.test(d)) return d.trim();
  }
  const ab=String(html).match(/atob\(["']([A-Za-z0-9+/=]+)["']\)/);
  if(ab){try{const u=atob(ab[1]);if(/^https?:\/\/\S+\.m3u8/i.test(u))return u.trim();}catch(e){}}
  return null;
}
async function daddyPlayersResolve(id,slug){
  const sk2=(slug||'')+'|daddy', navRef=b=>getNavHeaders(b+'/',sk2), deadProv=new Set();
  for(const base of DADDY_WATCH_BASES.slice(0,2)){
    let players=[];
    try{
      const wr=await fetchD(base+'/watch.php?id='+id,{headers:navRef(base),cf:{cacheTtl:0,cacheEverything:false}},7000);
      if(wr.ok){
        const seen=new Set();
        for(const m of String(await wr.text()).matchAll(/data-url=["'][^"']*?(\/[a-z]+\/stream-\d+\.php)["']/gi)){
          const p=m[1].toLowerCase();
          if(!seen.has(p)){seen.add(p);players.push(base+p);}
        }
      }else log('daddy-players watch HTTP '+wr.status);
    }catch(e){}
    if(!players.length) players=[base+'/embed/stream-'+id+'.php',base+'/stream/stream-'+id+'.php'];
    for(const pageUrl of players.slice(0,4)){
      try{
        const r1=await fetchD(pageUrl,{headers:navRef(base),cf:{cacheTtl:0,cacheEverything:false}},8000);
        if(!r1.ok) continue;
        const h1=dlhdCleanHtml(await r1.text());
        let pm=(h1.match(/https?:\/\/[^"'\s)]+\/premiumtv\/daddy\d*\.php\?id=\d+/i)||[])[0]||null;
        if(!pm){for(const f of dlhdIframes(h1)){const a=dlhdAbsUrl(f.src,pageUrl);if(/premiumtv/i.test(a)&&/[?&]id=\d+/.test(a)){pm=a;break;}}}
        if(pm){
          const po=dlhdOriginOf(pm)+'/';
          if(deadProv.has(po)) continue;
          deadProv.add(po);
          let r2=await fetchD(pm,{headers:navRef(base),cf:{cacheTtl:0,cacheEverything:false}},8000);
          if(!r2.ok&&r2.status===403) r2=await fetchD(pm,{headers:getBrowserHeaders(po,sk2),cf:{cacheTtl:0,cacheEverything:false}},8000);
          if(!r2.ok) continue;
          const h2=dlhdCleanHtml(await r2.text()), mu=extractMasterFromPlayer(h2);
          if(mu){
            const r3=await fetchD(mu,{headers:getBrowserHeaders(po,sk2),cf:{cacheTtl:0,cacheEverything:false}},8000), mt=r3.ok?await r3.text():'';
            if(mt.includes('#EXTM3U')){
              const eS=(mu.match(/[?&]expires=(\d+)/)||[])[1], exp=eS?Math.max(Date.now()+30000,Math.min(+eS*1000-45000,Date.now()+DADDY_WATCH_TTL)):Date.now()+DADDY_WATCH_TTL;
              log('daddy-players '+id+' OK');
              return{url:mu,ref:po,origin:dlhdOriginOf(pm),exp};
            }
          }
          if(/data-config|_econfig|loadStreamUrl|window\._/.test(h2)){
            const w2=await dlhdChain(h2,pm,id,1);
            if(w2) return w2;
          }
          continue;
        }
        const w=await dlhdChain(h1,pageUrl,id,1);
        if(w) return w;
      }catch(e){}
    }
  }
  return null;
}
async function daddyResolveDirect(id,slug){
  if(!id||!/^\d+$/.test(String(id))) return null;
  const sk2=(slug||'')+'|daddy', mp=await daddyPlayersResolve(id,slug);
  if(mp) return mp;
  const jr=await fetchD(DADDY_JWT_URL+'?id='+id,{headers:getBrowserHeaders(DADDY_JWT_REF,sk2)},7000);
  if(!jr.ok) return null;
  const jm=(await jr.text()).match(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/);
  if(!jm) return null;
  let exp=Date.now()+1800000;
  try{
    const pb=jm[0].split('.')[1].replace(/-/g,'+').replace(/_/g,'/'), pj=JSON.parse(atob(pb+'='.repeat((4-pb.length%4)%4)));
    if(pj&&pj.exp) exp=Math.max(Date.now()+60000,Math.min(pj.exp*1000-45000,Date.now()+21600000));
  }catch(e){}
  let sk=null;
  try{
    const lr=await fetchD(DADDY_LOOKUP_URL+'?channel_id=premium'+id,{headers:getBrowserHeaders(DADDY_STREAM_REF,sk2)},7000);
    if(lr.ok){const lj=await lr.json().catch(()=>null);sk=lj&&(lj.server_key||lj.key);}
  }catch(e){}
  const servers=(sk?[sk]:[]).concat(DADDY_KNOWN_SERVERS.filter(s=>!sk||s!==sk)).slice(0,3), dom0=DADDY_STREAM_DOMAINS[0], hh=getBrowserHeaders(DADDY_STREAM_REF,sk2);
  for(const sv of servers){
    for(const bu of['https://chevy.'+dom0+'/proxy/'+sv+'/premium'+id+'/mono.css','https://'+sv+'.'+dom0+'/hls/premium'+id+'/mono.m3u8']){
      if(await dlhdVerify(bu,hh)) return{url:bu,ref:DADDY_STREAM_REF,origin:'https://www.newkso.ru',exp};
    }
  }
  return null;
}
async function daddyResolve(id,slug,noWatch){
  if(!id) return null;
  const now=Date.now(), cached=daddyCache.get(id);
  if(cached&&cached.exp>now) return cached.url;
  if(daddyCache.size>MAX_DADDY_CACHE){
    const ks=Array.from(daddyCache.keys());
    for(let i=0;i<ks.length-MAX_DADDY_CACHE;i++) daddyCache.delete(ks[i]);
  }
  const dd=await daddyResolveDirect(id,slug).catch(()=>null);
  if(dd){daddyCache.set(id,{url:dd.url,ref:dd.ref,origin:dd.origin,exp:dd.exp});return dd.url;}
  if(!noWatch&&DADDY_FETCHES<DADDY_FETCH_MAX-12){
    const w=await daddyResolveWatch(id,slug);
    if(w){
      const eS=(w.url.match(/[?&]e=(\d+)/)||[])[1], exp=eS?Math.max(now+30000,Math.min(+eS*1000-45000,now+DADDY_WATCH_TTL)):now+DADDY_WATCH_TTL;
      daddyCache.set(id,{url:w.url,ref:w.ref,origin:w.origin,exp});
      return w.url;
    }
  }
  if(DADDY_EDGE_IDS.indexOf(String(id))>=0){
    const failedAt=daddyEdgeFail.get(String(id))||0;
    if(Date.now()-failedAt<=DADDY_EDGE_FAIL_TTL) return null;
    const bases=DADDY_EDGE_BASES.slice().sort((a,b)=>(daddyEdgeWorking.get(b)||0)-(daddyEdgeWorking.get(a)||0)), h=getBrowserHeaders('https://dembed.st/',(slug||'')+'|daddy');
    for(const base of bases){
      const eu=base+'/premium'+id+'/index.m3u8';
      try{
        const r=await fetchD(eu,{headers:h,cf:{cacheTtl:0,cacheEverything:false}},4000);
        if(r.status===200){
          const ct=r.headers.get('content-type')||'';
          if(/mpegurl|mp2t|octet-stream|video\//.test(ct)){
            daddyEdgeWorking.set(base,now);
            daddyCache.set(id,{url:eu,ref:'https://dembed.st/',origin:'https://dembed.st',exp:now+DADDY_TTL});
            return eu;
          }
        }
      }catch(e){}
    }
    daddyEdgeFail.set(String(id),now);
  }
  return null;
}
function daddyRefOf(id){
  const e=daddyCache.get(id);
  return(e&&e.ref)?{ref:e.ref,origin:e.origin||''}:{ref:'https://dembed.st/',origin:'https://dembed.st'};
}
function getBrowserHeaders(referer,uaKey){
  return{
    'User-Agent':uaFor(uaKey||referer),'Accept':'*/*',
    'Accept-Language':'it-IT,it;q=0.9,en-US;q=0.8,en;q=0.7',
    'Referer':referer,'Origin':referer.replace(/\/$/,''),
    'Sec-Fetch-Dest':'empty','Sec-Fetch-Mode':'cors','Sec-Fetch-Site':'cross-site',
    'Upgrade-Insecure-Requests':'1'
  };
}
function getNavHeaders(referer,uaKey){
  return{
    'User-Agent':uaFor(uaKey||referer),
    'Accept':'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
    'Accept-Language':'it-IT,it;q=0.9,en-US;q=0.8,en;q=0.7',
    'Referer':referer,
    'Sec-Fetch-Dest':'iframe','Sec-Fetch-Mode':'navigate','Sec-Fetch-Site':'cross-site',
    'Upgrade-Insecure-Requests':'1'
  };
}

// --- PROVIDER VAVOO --------------------------------------------------------
const VAVOO_MIRRORS=['https://geil.to','https://geil.app','https://geil.win','https://vavoo.to','https://kool.to','https://vavoo.net','https://kool.ws','https://huhu.to','https://oha.to','https://voltop.net'];
const VAVOO_SOURCES=['https://raw.githubusercontent.com/aphrodite747/VvOo/main/index_Italy.m3u','https://raw.githubusercontent.com/BontAce/VVOOITV/main/index_Italy.m3u'];
let vavooMap={map:null,t:0,src:''};
const vavooMapGet=()=>(vavooMap.map&&Date.now()-vavooMap.t<VAVOO_MAP_TTL)?vavooMap.map:null;
async function ensureVavooMap(force){
  const cached=vavooMapGet();
  if(cached&&!force) return cached;
  for(const src of VAVOO_SOURCES){
    try{
      const r=await fetchT(src,{headers:{'User-Agent':'VAVOO/1.0'}},8000);
      if(!r.ok) continue;
      const t=await r.text(), m=new Map();
      for(const b of t.split('#EXTINF')){
        const nm=(b.match(/tvg-name="([^"]+)"/)||[])[1], id=(b.match(/vavoo\/(\d+)\.m3u8/)||[])[1];
        if(nm&&id){const k=norm(nm.replace(/\s*\(\d+\)\s*$/,''));if(k&&!m.has(k))m.set(k,id);}
      }
      if(m.size>50){vavooMap={map:m,t:Date.now(),src};return m;}
    }catch(e){}
  }
  return cached;
}
function vavooMapFind(query,m){
  if(!m||!query) return null;
  const q=norm(query);
  if(m.has(q)) return m.get(q);
  const qTok=q.split('-').filter(Boolean);
  let best=null, bestScore=-1;
  for(const[k,id]of m){
    const kTok=k.split('-').filter(Boolean);
    if(qTok.every(w=>kTok.includes(w))){
      const score=qTok.length-(kTok.length-qTok.length);
      if(score>bestScore){bestScore=score;best=id;}
    }
  }
  return best;
}
const vavooHeaders=extra=>Object.assign({'User-Agent':'MediaHubMX/2','Accept':'application/json','Origin':'https://vavoo.to','Referer':'https://vavoo.to/'},extra||{});
async function vavooResolveId(base,id){
  const play=base+'/live/play/'+id;
  try{
    const r=await fetchT(base+'/live/resolve?url='+encodeURIComponent(play),{headers:getBrowserHeaders(base+'/',base)},3000);
    if(r.ok){const j=await r.json().catch(()=>null);if(j&&j.url)return j.url;}
  }catch(e){}
  try{
    const r=await fetchT(base+'/mediahubmx-resolve.json',{method:'POST',headers:vavooHeaders({'Content-Type':'application/json','Origin':base,'Referer':base+'/'}),body:JSON.stringify({language:'de',region:'DE',url:play,clientVersion:'3.0.2'})},3000);
    if(r.ok){const j=await r.json().catch(()=>null);if(j&&j.url)return j.url;}
  }catch(e){}
  return null;
}
async function vavooLiveFind(base,query){
  try{
    const rl=await fetchT(base+'/mediahubmx-list.json',{method:'POST',headers:vavooHeaders({'Content-Type':'application/json','Origin':base,'Referer':base+'/'}),body:JSON.stringify({language:'it',region:'IT',clientVersion:'3.0.2',url:base+'/live'})},3000);
    if(!rl.ok) return null;
    const j=await rl.json().catch(()=>null), items=(j&&(j.items||j.channels||j.entries))||[], tmp=new Map();
    for(const it of items){
      const nm=it.name||it.title||'', iid=it.id||((it.url||'').match(/play\/(\d+)/)||[])[1];
      if(nm&&iid){const k=norm(nm.replace(/\s*\(\d+\)\s*$/,''));if(k&&!tmp.has(k))tmp.set(k,String(iid));}
    }
    return vavooMapFind(query,tmp);
  }catch(e){return null;}
}
const VAVOO_HOST_DEFAULT='https://7jep2q6xee5pjrv.fu8oefd4v2dvlmaarur6crfp.com';
let vavooGoodHost=VAVOO_HOST_DEFAULT, vavooHostFails=0;
function vavooFixIpUrl(u){
  const s=String(u||'');
  if(!/^http:\/\/\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}:\d+\//.test(s)) return s;
  return s.replace(/^http:\/\/[^/]+\//,vavooGoodHost+'/');
}
function noteVavooGoodHost(u){
  const m=String(u||'').match(/^https:\/\/([^/]+)\//);
  if(!m) return;
  if(/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(m[1])) return;
  if(m[1].length<8||!/\./.test(m[1])) return;
  if(vavooGoodHost!=='https://'+m[1]){vavooGoodHost='https://'+m[1];vavooHostFails=0;}
}
function noteVavooHostResult(ok){
  if(ok){vavooHostFails=0;return;}
  vavooHostFails++;
  if(vavooHostFails>=3&&vavooGoodHost!==VAVOO_HOST_DEFAULT){vavooGoodHost=VAVOO_HOST_DEFAULT;vavooHostFails=0;}
}
async function tryVavooId(id){
  for(const base of VAVOO_MIRRORS.slice(0,2)){
    try{const u=await vavooResolveId(base,id);if(u)return u;}catch(e){}
  }
  return null;
}
async function vavooResolveDual(slug,query,vid6,vid7){
  const t0=Date.now(), cacheKey=slug||('q:'+norm(query)), cachedUrl=vavooURLCache.get(cacheKey);
  if(cachedUrl&&cachedUrl.exp>t0) return cachedUrl.url;
  const healthKey=slug||norm(query), health=getVavooHealth(healthKey), m=(vid6||vid7)?null:await ensureVavooMap(), mapId=m?vavooMapFind(query||'',m):null, cands=[];
  if(mapId) cands.push({id:mapId,num:0});
  const rest=[];
  if(vid6&&vid6!==mapId) rest.push({id:vid6,num:6});
  if(vid7&&vid7!==mapId) rest.push({id:vid7,num:7});
  if(health.prefer7) rest.reverse();
  cands.push(...rest);
  if(!cands.length&&query){
    for(const base of VAVOO_MIRRORS.slice(0,2)){
      if(Date.now()-t0>RESOLVE_BUDGET) break;
      try{const id2=await vavooLiveFind(base,query);if(id2){cands.push({id:id2,num:0});break;}}catch(e){}
    }
  }
  for(const cand of cands.slice(0,3)){
    if(Date.now()-t0>RESOLVE_BUDGET) break;
    const url=vavooFixIpUrl(await tryVavooId(cand.id));
    noteVavooGoodHost(url);
    if(url){
      updateVavooHealth(healthKey,cand.num);
      vavooURLCache.set(cacheKey,{url,exp:Date.now()+VAVOO_URL_TTL});
      cbClear(slug,'vavoo');
      return url;
    }
    if(cand.num) recordVavooFail(healthKey,cand.num);
  }
  cbRecordFail(slug,'vavoo');
  return null;
}

// --- ROTTA /live -----------------------------------------------------------
async function live(u,P,env,legacy){
  countReq('live');
  const nowAw=Date.now();
  if(nowAw-lastAutoWarm>AUTO_WARM_INTERVAL_MS){lastAutoWarm=nowAw;bg(()=>warm().catch(()=>{}));}
  const t0Live=Date.now();
  if(nowAw-lastCleanupLive>CLEANUP_THROTTLE_LIVE_MS&&SUB_BUDGET>10){lastCleanupLive=nowAw;cleanupStaleState(true);}
  const q=cleanQ(u.searchParams.get('ch')||u.searchParams.get('c')||'');
  if(!q) return R('uso: /live?ch=<slug>\n'+elencoCanali(),200,TXT());
  const c=findCh(q);
  if(!c) return R('canale non mappato: "'+q+'"\n'+elencoCanali(),200,TXT());
  const wide=u.searchParams.get('w')==='1', strict264=u.searchParams.get('strict264')==='1', dParam=parseInt(u.searchParams.get('d')||'0',10), forceSegs=(dParam>=1&&dParam<=8)?dParam:0;
  const prefParam=legacy||u.searchParams.get('p')||'', prefList=prefParam?prefParam.split(',').map(s=>s.trim().toLowerCase()).filter(Boolean):[];
  const allProvs=['ntv','vavoo','daddy'];
  const available=allProvs.filter(p=>{
    if(p==='ntv') return!!c.ntv;
    if(p==='vavoo') return!!(c.vavoo||c.vid6||c.vid7);
    if(p==='daddy') return!!c.daddy;
    return false;
  });
  if(!available.length) return R('NESSUN provider mappato per '+c.name,200,TXT());
  const exclusiveMode=prefList.length===1&&available.includes(prefList[0]);
  const winKey=c.slug+'|'+(prefParam||'auto')+'|'+forceSegs+'|'+(wide?1:0)+'|'+(strict264?1:0);
  const ckOf=prov=>c.slug+':'+prov+':'+forceSegs+':'+(wide?1:0)+':'+(strict264?1:0);
  const lw=lastWin.get(winKey);
  if(exclusiveMode) activateRoom(c.slug,prefList[0]);
  let tryOrder;
  if(exclusiveMode) tryOrder=[prefList[0]];
  else{
    const ordered=[];
    for(const p of prefList) if(available.includes(p)&&!ordered.includes(p)) ordered.push(p);
    const fb=[];
    for(const p of available) if(!ordered.includes(p)) fb.push(p);
    fb.sort((a,b)=>provRank(c.slug,b)-provRank(c.slug,a));
    for(const p of fb) ordered.push(p);
    const good=ordered.filter(p=>segFailCount(c.slug,p)<SEGFAIL_MAX), bad=ordered.filter(p=>segFailCount(c.slug,p)>=SEGFAIL_MAX), finalOrder=good.concat(bad);
    const cbLive=finalOrder.filter(p=>!cbInCooldown(c.slug,p)&&!cbInHardBlock(c.slug,p)&&!cbInPermBlock(c.slug,p)&&!isSkipped(c.slug,p));
    const cbFrozen=finalOrder.filter(p=>cbInCooldown(c.slug,p)&&!cbInHardBlock(c.slug,p)&&!cbInPermBlock(c.slug,p));
    const hurt=k=>lagBad(k)||h265Bad(k);
    tryOrder=cbLive.filter(p=>!hurt(c.slug+'|'+p)).concat(cbLive.filter(p=>hurt(c.slug+'|'+p)),cbFrozen);
    if(!tryOrder.length) tryOrder=finalOrder;
  }
  const baseCtx={P,ch:c.slug,wide,forceSegs,strict264,winKey};
  const provs={
    ntv:async ctxIn=>{
      if(!c.ntv) return null;
      const pl=await ntvPlaylist(c.ntv,c.slug);
      return await emitPlaylist(ckOf('ntv'),c.slug,'ntv',pl.txt,pl.base,Object.assign({},baseCtx,ctxIn||{},{prov:'ntv',ref:pl.ref,origin:''}));
    },
    vavoo:async ctxIn=>{
      if(!c.vavoo&&!c.vid6&&!c.vid7) return null;
      if(segFailCount(c.slug,'vavoo')>=SEGFAIL_MAX){vavooFlip(c.slug);clearSegFails(c.slug,'vavoo');}
      const vu=await vavooResolveDual(c.slug,c.vavoo,c.vid6,c.vid7);
      if(!vu) return null;
      if(/\.m3u8(\?|$)/i.test(vu)){
        let txt;
        try{txt=await fetchUpstreamPl('vavoo|'+c.slug,vu,vavooHeaders({'User-Agent':'VAVOO/1.0'}),8000);noteVavooHostResult(true);}
        catch(e){noteVavooHostResult(false);vavooURLCache.delete(c.slug);cbRecordFail(c.slug,'vavoo');return null;}
        return await emitPlaylist(ckOf('vavoo'),c.slug,'vavoo',txt,vu,Object.assign({},baseCtx,ctxIn||{},{prov:'vavoo',ref:'https://vavoo.to/',origin:'https://vavoo.to'}));
      }
      return R('redirect vavoo',302,{Location:vu,...CORS()});
    },
    daddy:async ctxIn=>{
      if(!c.daddy) return null;
      const du=await daddyResolve(c.daddy,c.slug);
      if(!du) return null;
      const dr=daddyRefOf(c.daddy);
      let txt=null;
      try{txt=await fetchUpstreamPl('daddy|'+c.daddy,du,getBrowserHeaders(dr.ref,c.slug+'|daddy'),8000);}
      catch(e){
        if(/wedd48c|edge\./i.test(du)){daddyEdgeFail.set(String(c.daddy),Date.now());daddyCache.delete(c.daddy);}
        cbRecordFail(c.slug,'daddy');
        return null;
      }
      if(!txt){cbRecordFail(c.slug,'daddy');return null;}
      return await emitPlaylist(ckOf('daddy'),c.slug,'daddy',txt,du,Object.assign({},baseCtx,ctxIn||{},{prov:'daddy',ref:dr.ref,origin:dr.origin}));
    }
  };
  if(lw&&Date.now()-lw.t<PL_STALE_MS){
    for(const prov of allProvs){
      const ent=plCache.get(ckOf(prov));
      if(ent){segStat.swr++;return R(ent.txt,200,HLS_NO_CACHE());}
    }
  }
  let lastErr='nessun provider provato';
  for(const prov of tryOrder){
    const remaining=LIVE_DEADLINE_MS-(Date.now()-t0Live);
    if(remaining<3000) break;
    try{
      const res=await withTimeout(provs[prov]({}),Math.min(PROV_TIMEOUT_MS,remaining),prov+' timeout');
      if(res) return res;
      lastErr=prov+': null';
      roomRecordFail(c.slug,prov);
    }catch(e){
      const msg=e&&e.message?e.message:String(e);
      lastErr=prov+': '+msg;
      roomRecordFail(c.slug,prov);
      if(msg.indexOf('timeout')>=0) cbRecordFail(c.slug,prov);
    }
  }
  for(const prov of allProvs){
    const ent=plCache.get(ckOf(prov));
    if(ent&&Date.now()-ent.t<CLAMP_RELEASE_MS){
      const gk='gr:'+winKey;
      if(!gracefulRetriedMap.has(gk)){
        gracefulRetriedMap.set(gk,Date.now());
        segStat.gracefulReset++;
        return R(ent.txt,200,HLS_NO_CACHE());
      }
    }
  }
  return R('ERRORE: provider KO ('+tryOrder.join(' -> ')+') per '+c.name+'. Ultimo: '+lastErr+'\n/why?ch='+c.slug,200,TXT());
}
