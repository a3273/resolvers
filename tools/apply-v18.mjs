// ============================================================================
// APPLY TVNOW-CF v1.8 - aggiornamento automatico di src/index.js (v1.7.1 -> v1.8)
// ----------------------------------------------------------------------------
// Uso (dalla radice del repository clonato):   node tools/apply-v18.mjs
//
// Applica 22 modifiche a src/index.js verificando che la base sia v1.7.1.
// Il risultato e' identico byte per byte al file testato (md5 finale atteso:
// 28a75d05ef3e4f8265258bd036a3a967). Le 22 operazioni sono incorporate
// compresse (gzip+base64, auto-verificate con md5) e ogni sostituzione deve
// trovare ESATTAMENTE una occorrenza: qualsiasi corruzione interrompe lo
// script senza scrivere nulla.
//
// MODIFICHE v1.8 (dettagli nel banner in testa a src/index.js):
//   1. FIX CRASH 'error 1102' (CPU piano Free): il catalogo vavoo completo
//      (1,27MB, 9004 voci) non viene piu' scaricato e parsato in linea:
//      mappa pre-baked nel file + copia in Cache API (8h) + refresh SOLO in
//      background. Era la causa dei crash su meta' dei canali vavoo.
//   2. FIX FALLBACK NTV: la regex della fonte-morta ora matcha i messaggi
//      reali del ponte ('ponte ntv ERRORE', 'playlist upstream unavailable',
//      'upstream error'): NTV giu' = si passa subito a daddy, niente piu' 503.
//   3. H265 SERVITO COME ULTIMA SPIAGGIA (vavoo): esauriti i flip, un backend
//      con solo problema il codec (audio ok) viene servito comunque + il
//      player web rileva il supporto HEVC e forza strict264 quando manca.
//   4. DELAY: soglia non-live vavoo 600s -> 240s (chi ha alternative cambia
//      provider prima); lag s4u leggibile (MEDIA-SEQUENCE epoch in ms);
//      vavooURLCache persistita in Cache API (avvii a freddo piu' veloci).
//   5. DEBUG onesti: segsMin reale, motivo di ogni round vavoo, contatore
//      H265 serviti.
// ============================================================================
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';

const PATH = process.argv[2] || 'src/index.js';
const OPS_MD5 = '13d58376b3ea725127861c0c7b03837a';
const OPS_B64 = `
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
`;

const opsRaw = gunzipSync(Buffer.from(OPS_B64.replace(/\s+/g, ''), 'base64')).toString('utf8');
const opsMd5 = createHash('md5').update(opsRaw).digest('hex');
if (opsMd5 !== OPS_MD5) {
  console.error('ERRORE: dati delle patch corrotti (md5 ' + opsMd5 + ' != ' + OPS_MD5 + ').');
  console.error('Scarica di nuovo tools/apply-v18.mjs dal repository.');
  process.exit(1);
}
const OPS = JSON.parse(opsRaw);

let src = readFileSync(PATH, 'utf8');
if (!src.includes("const VER = 'TVNOW-CF v1.7.1';")) {
  console.error('ERRORE: ' + PATH + " non e' la v1.7.1 (manca VER v1.7.1).");
  console.error("Se v1.8 e' gia' applicata, non serve rieseguire.");
  process.exit(1);
}
let n = 0;
for (const op of OPS) {
  if (op.reformatMaps) {
    const m = src.match(/const VAVOO_IT_BAKED = \{([\s\S]*?)\};\nconst VAVOO_EXTRA_BAKED = \{([\s\S]*?)\};/);
    if (!m) throw new Error('mappe baked non trovate: ' + op.label);
    const it = m[1].split(',').map(x => x.trim()).filter(Boolean);
    const ex = m[2].split(',').map(x => x.trim()).filter(Boolean);
    src = src.slice(0, m.index) +
      'const VAVOO_IT_BAKED = {\n' + it.map(x => '  ' + x).join(',\n') + '\n};\n' +
      'const VAVOO_EXTRA_BAKED = {\n' + ex.map(x => '  ' + x).join(',\n') + '\n};' +
      src.slice(m.index + m[0].length);
    n++; console.log('ok ' + n + ' - ' + op.label);
    continue;
  }
  const count = src.split(op.old).length - 1;
  if (count !== 1) {
    console.error('FALLITA [' + op.label + ']: trovate ' + count + ' occorrenze (attese 1)');
    process.exit(1);
  }
  src = src.replace(op.old, op.new);
  n++; console.log('ok ' + n + ' - ' + op.label);
}
writeFileSync(PATH, src);
const md5 = createHash('md5').update(src).digest('hex');
console.log('');
console.log('APPLICATE ' + n + ' MODIFICHE. ' + src.length + ' caratteri, md5 ' + md5);
try {
  execFileSync('node', ['--check', PATH], { stdio: 'pipe' });
  console.log('node --check: SINTASSI OK');
} catch (e) {
  console.error('node --check FALLITO: ' + e.message);
  process.exit(1);
}
if (md5 === '28a75d05ef3e4f8265258bd036a3a967') {
  console.log('md5 IDENTICO al file v1.8 di riferimento (testato).');
} else {
  console.log('ATTENZIONE: md5 diverso dal riferimento: controlla git diff prima del commit.');
}
console.log('');
console.log('Prossimi passi:');
console.log('  git add src/index.js && git commit -m "TVNOW-CF v1.8" && git push');
console.log('  (oppure) npx wrangler deploy   (oppure) incolla src/index.js nel quick-edit Cloudflare');
