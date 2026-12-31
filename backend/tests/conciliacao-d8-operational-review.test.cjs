'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {slot,select,checkUploaded}=require('../src/services/conciliacao/d8.operational.review');
const {register,decideD8}=require('../src/services/conciliacao/operational006');
const {mount}=require('../src/services/conciliacao/operational006.router');
const M='D8_SERVIDOR',P='D8_PENSIONISTA',T='2099-12',A='a'.repeat(64),B='b'.repeat(64),C='c'.repeat(64),S='d'.repeat(64),H='e'.repeat(64);
const meta=(sha256,more={})=>({sha256,formato:'PDF',versao:'D8_SHARED_V1',assinatura:S,registros:'2',total_centavos:'100',...more});
const choice=(state,sha=A,motivo='EQUIVALENCIA_CONFIRMADA')=>({conjunto:state.conjunto,escolhido:sha,motivo,confirmado:true});
function mock(initial=[]){
 const docs=new Map(initial.map(d=>[d.sha256,{...d,modelo:d.modelo||M,competencia:d.competencia||T,ref_inicio:null,ref_fim:null}]));
 const provenance=new Map(initial.filter(d=>d.formato).map(d=>[d.sha256,d]));
 const decisions=[],pairs=new Set(),calls=[],pending=new Set();
 const c={release(){},async query(sql,v=[]){
  calls.push([sql,v]);
  if(sql.startsWith('SELECT d.sha256,p.formato')){
   return {rows:[...docs.values()].filter(d=>d.modelo===v[0]&&d.competencia===v[1]).sort((a,b)=>a.sha256.localeCompare(b.sha256))
    .map(d=>{const p=provenance.get(d.sha256)||{};return {sha256:d.sha256,formato:p.formato??null,versao:p.versao??null,assinatura:p.assinatura??null,registros:p.registros==null?null:String(p.registros),total_centavos:p.total_centavos==null?null:String(p.total_centavos)};})};
  }
  if(sql.startsWith('SELECT conjunto'))return {rows:decisions.filter(d=>d.modelo===v[0]&&d.competencia===v[1]).slice(-1)};
  if(sql.startsWith('INSERT INTO conciliacao006_d8_decisoes')){
   decisions.push({modelo:v[0],competencia:v[1],conjunto:v[2],documentos:v[3],escolhido:v[4],motivo:v[5],autor_id:v[6],decidido_em:'2099-12-01'});return {rowCount:1};
  }
  if(sql.startsWith('INSERT INTO conciliacao006_documentos')){
   if(!docs.has(v[0]))docs.set(v[0],{sha256:v[0],modelo:v[1],competencia:v[2],ref_inicio:v[4],ref_fim:v[5]});
   return {rowCount:1};
  }
  if(sql.startsWith('SELECT modelo,competencia,referencia'))return {rows:[docs.get(v[0])]};
  if(sql.startsWith('INSERT INTO conciliacao006_d8_proveniencia')){
   if(!provenance.has(v[0]))provenance.set(v[0],{modelo:v[1],competencia:v[2],formato:v[3],versao:v[4],assinatura:v[5],registros:v[6],total_centavos:v[7]});
   return {rowCount:1};
  }
  if(sql.startsWith('SELECT modelo,competencia,formato')){
   const p=provenance.get(v[0]),d=docs.get(v[0]);return {rows:[{modelo:d.modelo,competencia:d.competencia,...p}]};
  }
  if(sql.startsWith('SELECT d.sha256,p.versao'))return {rows:[...docs.values()].filter(d=>d.modelo===v[0]&&d.competencia===v[1]&&d.sha256!==v[2]).map(d=>({sha256:d.sha256,...provenance.get(d.sha256)}))};
  if(sql.startsWith('INSERT INTO conciliacao006_d8_revisao')){pairs.add(v.slice(0,2).join(':'));return {rowCount:1};}
  if(sql.startsWith('INSERT INTO conciliacao006_pendencias')){const k=[v[0],v[1],v[5]].join(':');if(pending.has(k))return {rowCount:0};pending.add(k);return {rowCount:1};}
  return {rows:[],rowCount:0};
 }};
 return {c,docs,decisions,pairs,calls,pending,pool:{connect:async()=>c}};
}
test('single source accepted and separate model/month not mixed',async()=>{
 const m=mock([meta(A),{...meta(B),modelo:P},{...meta(C),competencia:'2099-11'}]);
 assert.equal((await slot(m.c,M,T)).escolhido,A);
 assert.equal((await slot(m.c,P,T)).escolhido,B);
 assert.equal((await slot(m.c,M,'2099-11')).escolhido,C);
});
test('shared signature never approves automatically; decision must be explicit',async()=>{
 const m=mock([meta(A),meta(B,{formato:'D8_NATIVE'})]);
 const s=await slot(m.c,M,T);
 assert.equal(s.indicio,'EQUIVALENT_SHARED_FIELDS_REVIEW');assert.equal(s.estado,'REVIEW_REQUIRED');
 await assert.rejects(select(m.c,M,T,1,{...choice(s),confirmado:false}),/INVALID_D8_DECISION/);
 assert.equal(m.decisions.length,0);
 const approved=await select(m.c,M,T,1,choice(s));
 assert.equal(approved.escolhido,A);assert.equal(approved.estado,'REVIEWED');
 assert.equal(m.decisions[0].autor_id,1);assert.deepEqual(m.decisions[0].documentos,[A,B]);
 assert.equal((await checkUploaded(m.c,[['d8Servidor',M]],{documents:{d8Servidor:{sha256:B}}},T))[0].bloqueio,'D8_NOT_SELECTED');
 assert.deepEqual(await checkUploaded(m.c,[['d8Servidor',M]],{documents:{d8Servidor:{sha256:A}}},T),[]);
});
test('historical unknown and divergent remain pending',async()=>{
 const m=mock([meta(A),{sha256:B}]);assert.equal((await slot(m.c,M,T)).indicio,'REVIEW_REQUIRED');
 const n=mock([meta(A),meta(B,{assinatura:C})]);assert.equal((await slot(n.c,M,T)).indicio,'DIVERGENT_REVIEW');
});
test('same decision retried is idempotent; conflicting decision blocked',async()=>{
 const m=mock([meta(A),meta(B)]);const s=await slot(m.c,M,T);
 await select(m.c,M,T,1,choice(s));await select(m.c,M,T,1,choice(s));
 assert.equal(m.decisions.length,1);
 await assert.rejects(select(m.c,M,T,1,choice(s,B)),/D8_REVIEW_ALREADY_DECIDED/);
});
test('new source invalidates old decision and stale browser snapshot',async()=>{
 const m=mock([meta(A),meta(B)]);const s=await slot(m.c,M,T);await select(m.c,M,T,1,choice(s));
 m.docs.set(C,{sha256:C,modelo:M,competencia:T});
 const fresh=await slot(m.c,M,T);assert.equal(fresh.estado,'REVIEW_REQUIRED');assert.notEqual(fresh.conjunto,s.conjunto);
 await assert.rejects(select(m.c,M,T,1,choice(s)),/D8_REVIEW_STALE/);
 await select(m.c,M,T,1,choice(fresh,C,'DIVERGENCIA_CONFERIDA'));assert.equal(m.decisions.length,2);
});
test('invalid actor, month and unknown document rejected',async()=>{
 const m=mock([meta(A),meta(B)]);const s=await slot(m.c,M,T);
 await assert.rejects(select(m.c,M,T,0,choice(s)),/INVALID_D8_DECISION/);
 await assert.rejects(select(m.c,M,T,1,choice(s,C)),/INVALID_D8_DECISION/);
 await assert.rejects(slot(m.c,M,'2099-13'),/INVALID_CONTEXT/);
});
function result(sha,format='D8_NATIVE'){
 const link={source:'SIGA',vinculoAtivo:true,page:1,numero:1,situacao:'APOSENTADO'};
 const record={id:1,situacao:'ATIVO',atualizado_em:'2099-12-01'};
 return {mode:'SIMULATION',persistence:'NONE',competence:'12/2099',counts:{},
  capabilities:{apply:false,persist:false,exportPersonalData:false},documents:{
   siga:{sha256:H},...(sha?{d8Servidor:{sha256:sha,format,semantic:{version:'D8_SHARED_V1',sha256:S,records:2,totalCentavos:100}}}:{})},
  alerts:[{code:'FUNCTIONAL_STATUS_REVIEW',cpf:'SYNTHETIC',recordId:1,before:'ATIVO',after:'VETERANO'}],
  reviewContext:{records:new Map([['1',record]]),proposals:new Map([['SYNTHETIC',{recordId:1,status:'CPF_MATCH',links:[link]}]])}};
}
test('operational block commits provenance and suppresses all new evidence/corrections',async()=>{
 const m=mock([meta(A)]);
 const r=await register(m.pool,result(B),T,1);
 assert.equal(r.d8Status,'D8_REVIEW_BLOCKED');assert.equal(r.created,0);assert.equal(r.preview,null);
 assert.ok(m.docs.has(B));assert.equal(m.pairs.size,1);
 assert.ok(m.calls.some(([q])=>q==='COMMIT'));
 assert.ok(!m.calls.some(([q])=>q.startsWith('INSERT INTO conciliacao006_evidencias')||q.startsWith('INSERT INTO conciliacao006_pendencias')));
 const reviewed=await decideD8(m.pool,M,T,1,choice(r.d8Reviews[0],B));
 assert.equal(reviewed.escolhido,B);
 assert.equal((await register(m.pool,result(B),T,1)).created,1);
 assert.equal((await register(m.pool,result(B),T,1)).created,0);
 assert.equal(m.pending.size,1);
 assert.equal((await register(m.pool,result(A,'PDF'),T,1)).d8Status,'D8_REVIEW_BLOCKED');
});
test('SIGA-only uses previous path; document scope does not block unrelated SIGA',async()=>{
 const m=mock([meta(A),meta(B)]);
 assert.equal((await register(m.pool,result(null),T,1)).created,1);
 assert.equal((await register(m.pool,result(null),T,1)).created,0);
});
test('D8 competence retained separately from precise SIGA date',async()=>{
 const m=mock();await register(m.pool,result(B),T,1,'2099-12-15');
 assert.equal(m.docs.get(B).ref_inicio,'2099-12-01');assert.equal(m.docs.get(H).ref_inicio,'2099-12-15');
});
test('routes preserve authentication, authorization and operational gate; native opt-in and safe error',async()=>{
 const routes=[];const router={post:(p,...h)=>routes.push([p,h]),get:(p,...h)=>routes.push([p,h])};
 const auth=()=>{},authorize=()=>{},upload=()=>{};let options;
 mount(router,{db:{},authenticate:auth,authorize,upload,processor:async(db,files,o)=>{options=o;throw Object.assign(Error('private value'),{code:'D8_LARGURA_INVALIDA',line:2});}});
 for(const [,h] of routes){assert.equal(h[0],auth);assert.equal(h[1],authorize);assert.equal(h[2],require('../src/services/conciliacao/operational006.access').enabled);}
 const handler=routes.find(([p])=>p.includes('/importar/'))[1].at(-1);
 const old=process.env.CONCILIACAO_D8_NATIVE_OPERATIONAL;let body,status;
 const res={set(){},status(n){status=n;return this;},json(x){body=x;return this;}};
 try{
  delete process.env.CONCILIACAO_D8_NATIVE_OPERATIONAL;
  await handler({params:{competencia:T},files:[],user:{id:1},query:{}},res);
  assert.equal(options.allowNativeOperational,false);assert.equal(options.competence,'12/2099');
  process.env.CONCILIACAO_D8_NATIVE_OPERATIONAL='true';
  await handler({params:{competencia:T},files:[],user:{id:1},query:{}},res);
  assert.equal(options.allowNativeOperational,true);assert.equal(status,400);assert.deepEqual(body,{success:false,code:'D8_LARGURA_INVALIDA',line:2});
 }finally{if(old===undefined)delete process.env.CONCILIACAO_D8_NATIVE_OPERATIONAL;else process.env.CONCILIACAO_D8_NATIVE_OPERATIONAL=old;}
});
