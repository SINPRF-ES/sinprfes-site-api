const test=require('node:test');
const assert=require('node:assert/strict');
const {recordD8}=require('../src/services/conciliacao/d8.provenance');
const sha='a'.repeat(64), other='b'.repeat(64), sig='c'.repeat(64);
const doc={sha256:sha,semantic:{version:'D8_SHARED_V1',sha256:sig,records:2,totalCentavos:100}};
function db(old=[],conflict=false){const calls=[];let v;return {calls,async query(sql,args){calls.push([sql,args]);if(sql.startsWith('INSERT INTO conciliacao006_d8_proveniencia'))v=args;if(sql.startsWith('SELECT modelo'))return {rows:[{modelo:v[1],competencia:v[2],formato:v[3],versao:v[4],assinatura:conflict?other:v[5],registros:v[6],total_centavos:v[7]}]};if(sql.startsWith('SELECT d.sha256'))return {rows:old};return {rows:[]};}};}
for(const [name,old,expected] of [['historical',{sha256:other},'REVIEW_REQUIRED'],['equivalent',{sha256:other,versao:'D8_SHARED_V1',assinatura:sig},'EQUIVALENT_SHARED_FIELDS_REVIEW'],['divergent',{sha256:other,versao:'D8_SHARED_V1',assinatura:other},'DIVERGENT_REVIEW']])test(name,async()=>{const c=db([old]);assert.equal(await recordD8(c,doc,'D8_SERVIDOR','2026-12'),1);assert.deepEqual(c.calls.at(-1)[1],[sha,other,expected]);});
test('metadata conflict',async()=>assert.rejects(recordD8(db([],true),doc,'D8_SERVIDOR','2026-12'),/D8_PROVENANCE_CONFLICT/));
test('invalid signature',async()=>assert.rejects(recordD8(db(),{...doc,semantic:{...doc.semantic,records:0}},'D8_SERVIDOR','2026-12'),/INVALID_D8_PROVENANCE/));
test('no historical pair',async()=>assert.equal(await recordD8(db(),doc,'D8_SERVIDOR','2026-12'),0));
