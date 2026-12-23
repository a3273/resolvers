// ============================================================================
// APPLY TVNOW-CF v1.9 - aggiornamento automatico e AUTO-VERIFICANTE di src/index.js
// ----------------------------------------------------------------------------
// Uso (dalla radice del repository clonato):   node tools/apply-v19.mjs
//
// Il file NON viene mai corrotto in silenzio:
//   1. verifica che la base sia la versione attesa (md5 28a75d05ef3e4f8265258bd036a3a967)
//   2. ogni sostituzione deve trovare ESATTAMENTE una occorrenza
//   3. il risultato finale deve avere md5 abcd8cccec3693affbb1e1ef91f89723
// Qualsiasi verifica fallita = lo script esce SENZA scrivere nulla.
// Se la v1.9 e' gia' applicata, non fa niente (idempotente).
// ============================================================================
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';

const PATH = process.argv[2] || 'src/index.js';
const BASE_MD5 = '28a75d05ef3e4f8265258bd036a3a967';
const OUT_MD5 = 'abcd8cccec3693affbb1e1ef91f89723';
const OPS_MD5 = '93a7119408d75acec6c29efc922bbf56';
const OPS_B64 = `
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
`;

const md5 = (s) => createHash('md5').update(s).digest('hex');
const opsRaw = gunzipSync(Buffer.from(OPS_B64.replace(/\s+/g, ''), 'base64')).toString('utf8');
if (md5(opsRaw) !== OPS_MD5) {
  console.error('ERRORE: dati delle patch corrotti (md5 ' + md5(opsRaw) + ' != ' + OPS_MD5 + ').');
  console.error('Riscarica tools/apply-v19.mjs dal repository.');
  process.exit(1);
}
const OPS = JSON.parse(opsRaw);

let src = readFileSync(PATH, 'utf8');
const curMd5 = md5(src);
if (curMd5 === OUT_MD5) {
  console.log('v1.9 gia\' applicata (md5 OK): niente da fare.');
  process.exit(0);
}
if (curMd5 !== BASE_MD5) {
  console.error('ERRORE: ' + PATH + ' non e\' la versione attesa (md5 ' + curMd5 + ' != ' + BASE_MD5 + ').');
  console.error('Se la v1.9 e\' gia\' applicata, non serve rieseguire.');
  process.exit(1);
}
// applicazione SEQUENZIALE (in ordine, dal punto di inserimento precedente):
// ogni blocco viene cercato dopo la fine del precedente, come verificato dal
// generatore. Il controllo md5 finale garantisce che il risultato sia esatto.
let out = '', cur = 0, n = 0;
for (const op of OPS) {
  const at = src.indexOf(op.old, cur);
  if (at < 0) {
    console.error('FALLITA op ' + (n + 1) + ': blocco non trovato dopo l\'offset ' + cur + ' (vecchio testo: ' + String(op.old).slice(0, 50).replace(/\n/g, ' ') + '...)');
    process.exit(1);
  }
  out += src.slice(cur, at) + op.new;
  cur = at + op.old.length;
  n++;
}
out += src.slice(cur);
const outMd5 = md5(out);
if (outMd5 !== OUT_MD5) {
  console.error('ERRORE: risultato inatteso (md5 ' + outMd5 + ' != ' + OUT_MD5 + '): NON scrivo nulla.');
  process.exit(1);
}
writeFileSync(PATH, out);
console.log('OK: ' + PATH + ' aggiornato a v1.9 (' + n + ' modifiche, md5 ' + outMd5 + ' verificato).');
