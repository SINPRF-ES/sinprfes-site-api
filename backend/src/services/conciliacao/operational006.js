'use strict';
const {recordD8}=require('./d8.provenance');
const d8Review=require('./d8.operational.review');
const {mapUnit}=require('./preview');
const {buildInstitutionalResponse}=require('./institutional.response');
const {interval,observations,reason}=require('./evidence006');
const HASH=/^[0-9a-f]{64}$/;
const MONTH=/^\d{4}-(0[1-9]|1[0-2])$/;
const idOk=x=>/^[1-9]\d{0,18}$/.test(String(x??''));
function candidates(result) {
 const sha=result.documents?.siga?.sha256;
 if(!HASH.test(sha??'') || !result.reviewContext) return [];
 const out=[];
 for(const a of result.alerts){
  if(!['UNIT_REVIEW','FUNCTIONAL_STATUS_REVIEW'].includes(a.code))continue;
  const p=result.reviewContext.proposals.get(a.cpf), r=result.reviewContext.records.get(String(a.recordId));
  if(!r || r.arquivado_em || p?.status!=='CPF_MATCH' || p.identifierReview || !idOk(r.id))continue;
  const links=p.links.filter(x=>x.source==='SIGA');
  if(links.length!==1 || links[0].vinculoAtivo!==true)continue;
  const l=links[0]; if(!Number.isInteger(l.page)||l.page<1 || !Number.isInteger(l.numero)||l.numero<1)continue;
  const campo=a.code==='UNIT_REVIEW'?'lotacao':'situacao';
  if(campo==='lotacao' && (!['ATIVO PERMANENTE','ATIVO EM OUTRO ORGAO'].includes(l.situacao)||r.situacao!=='ATIVO'||mapUnit(l.lotacao)!==a.after))continue;
  if(campo==='situacao' && !(r.situacao==='ATIVO' && l.situacao==='APOSENTADO' && a.after==='VETERANO'))continue;
  if(a.before!==r[campo] || a.before===a.after || !a.after)continue;
  out.push({id:r.id,campo,anterior:a.before,novo:a.after,snapshot:r.atualizado_em,sha,evidencia:{pagina:l.page,registro:l.numero,lotacao:l.lotacao,situacao:l.situacao}});
 }
 return out;
}
async function tx(pool,fn){const c=await pool.connect();try{await c.query('BEGIN');const r=await fn(c);await c.query('COMMIT');return r;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
async function register(pool,result,month,actor,date=null){
 const ref=interval(month,date);
 if(!MONTH.test(month)||!idOk(actor))throw Error('INVALID_CONTEXT');
 const preview=buildInstitutionalResponse(result);
 const docs=[['siga','SIGA'],['d8Servidor','D8_SERVIDOR'],['d8Pensionista','D8_PENSIONISTA']].filter(([k])=>result.documents?.[k]);
 const d8Month=result.competence ? result.competence.replace(/^(\d{2})\/(\d{4})$/,'$2-$1'):null;
 if(d8Month && d8Month!==month)throw Error('COMPETENCE_MISMATCH');
 return tx(pool,async c=>{
  // Serialize operational writes/imports, including evidence conflicts.
  await c.query('SELECT pg_advisory_xact_lock(606006)');
  let d8ReviewPairs=0;
  for(const [k,model] of docs){const sha=result.documents[k].sha256;if(!HASH.test(sha??''))throw Error('INVALID_HASH');
   const docRef=model==='SIGA'?ref:interval(month);
   await c.query('INSERT INTO conciliacao006_documentos(sha256,modelo,competencia,recebido_por,referencia_inicio,referencia_fim) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING',[sha,model,month,actor,docRef.from,docRef.to]);
   const {rows:[d]}=await c.query('SELECT modelo,competencia,referencia_inicio::text AS ref_inicio,referencia_fim::text AS ref_fim FROM conciliacao006_documentos WHERE sha256=$1',[sha]);
   if(!d||d.modelo!==model||d.competencia!==month||(model==='SIGA'&&(d.ref_inicio!==ref.from||d.ref_fim!==ref.to)))throw Error('DOCUMENT_METADATA_CONFLICT');
   if(model!=='SIGA')d8ReviewPairs+=await recordD8(c,result.documents[k],model,month);
  }
  // Commit the physical documents and review pairs, but never use an unselected D8
  // to create operational evidence or pending corrections in this batch.
  const d8Reviews=await d8Review.checkUploaded(c,docs,result,month);
  if(d8Reviews.length)return {created:0,preview:null,d8ReviewPairs,d8Status:'D8_REVIEW_BLOCKED',d8Reviews};
  const obs=observations(result);
  for(const o of obs){
   await c.query(`INSERT INTO conciliacao006_evidencias(documento,filiado_id,campo,valor,evidencia) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,[o.sha,o.id,o.campo,o.valor,JSON.stringify(o.evidencia)]);
  }
  let created=0;
  for(const p of candidates(result)){
   const z=await c.query(`INSERT INTO conciliacao006_pendencias(filiado_id,campo,anterior,novo,cadastro_snapshot,documento,evidencia) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING`,[p.id,p.campo,p.anterior,p.novo,p.snapshot,p.sha,JSON.stringify(p.evidencia)]);created+=z.rowCount;
  }
  // Reevaluate both new and old proposals by document reference, not arrival.
  const {rows:checks}=await c.query(`SELECT p.id,p.documento,p.novo,d.referencia_inicio::text ref_inicio,d.referencia_fim::text ref_fim,e.documento AS obs_documento,e.valor,ed.referencia_inicio::text obs_inicio,ed.referencia_fim::text obs_fim FROM conciliacao006_pendencias p JOIN conciliacao006_documentos d ON d.sha256=p.documento JOIN conciliacao006_evidencias e ON e.filiado_id=p.filiado_id AND e.campo=p.campo JOIN conciliacao006_documentos ed ON ed.sha256=e.documento WHERE p.estado='OPEN' AND p.documento<>e.documento`);
  for(const p of checks){
   const why=(!p.ref_inicio||!p.obs_inicio)?'REFERENCIA_INCONCLUSIVA':reason(p,{documento:p.obs_documento,valor:p.valor,ref_inicio:p.obs_inicio,ref_fim:p.obs_fim});
   if(!why)continue;
   await c.query(`INSERT INTO conciliacao006_bloqueios(pendencia_id,documento,motivo) VALUES($1,$2,$3) ON CONFLICT DO NOTHING`,[p.id,p.obs_documento,why]);
   await c.query(`UPDATE conciliacao006_pendencias SET conflito=true,motivo_revisao=$2 WHERE id=$1`,[p.id,why]);
  }
  return {created,preview,d8ReviewPairs,d8Status:'READY'};
 });
}
async function apply(pool,id,actor){if(!idOk(id)||!idOk(actor))throw Error('INVALID_CONTEXT');return tx(pool,async c=>{
 await c.query('SELECT pg_advisory_xact_lock(606006)');
 const {rows:[p]}=await c.query(`SELECT p.*,d.modelo FROM conciliacao006_pendencias p JOIN conciliacao006_documentos d ON d.sha256=p.documento WHERE p.id=$1 FOR UPDATE OF p`,[id]);
 if(!p||p.estado!=='OPEN'||p.conflito||p.modelo!=='SIGA'||!HASH.test(p.documento)||!p.evidencia?.pagina||!p.evidencia?.registro)throw Error('INELIGIBLE_OCCURRENCE');
 const field=p.campo;
 if(field==='situacao'){if(p.anterior!=='ATIVO'||p.novo!=='VETERANO'||p.evidencia.situacao!=='APOSENTADO')throw Error('INELIGIBLE_OCCURRENCE');}
 else if(field==='lotacao'){if(!['ATIVO PERMANENTE','ATIVO EM OUTRO ORGAO'].includes(p.evidencia.situacao)||mapUnit(p.evidencia.lotacao)!==p.novo)throw Error('INELIGIBLE_OCCURRENCE');}
 else throw Error('INELIGIBLE_OCCURRENCE');
 const upd=await c.query(`UPDATE filiados SET ${field}=$1, atualizado_em=CURRENT_TIMESTAMP WHERE id=$2 AND ${field} IS NOT DISTINCT FROM $3 AND atualizado_em IS NOT DISTINCT FROM $4 AND arquivado_em IS NULL AND situacao='ATIVO' RETURNING id`,[p.novo,p.filiado_id,p.anterior,p.cadastro_snapshot]);
 if(upd.rowCount!==1)throw Error('STALE_CADASTRO');
 await c.query(`INSERT INTO conciliacao006_historico(pendencia_id,filiado_id,autor_id,campo,anterior,novo,documento,evidencia) VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,[p.id,p.filiado_id,actor,field,p.anterior,p.novo,p.documento,JSON.stringify(p.evidencia)]);
 const closed=await c.query(`UPDATE conciliacao006_pendencias SET estado='CLOSED',encerrado_em=now() WHERE id=$1 AND estado='OPEN'`,[id]);if(closed.rowCount!==1)throw Error('CLOSE_FAILED');return {id,status:'CLOSED'};
 });}
async function list(pool){return (await pool.query(`SELECT p.*,f.nome,d.competencia,h.autor_id,h.aplicado_em FROM conciliacao006_pendencias p JOIN filiados f ON f.id=p.filiado_id JOIN conciliacao006_documentos d ON d.sha256=p.documento LEFT JOIN conciliacao006_historico h ON h.pendencia_id=p.id ORDER BY p.id DESC LIMIT 500`)).rows;}
async function listD8Reviews(pool,month){
 if(!d8Review.validMonth(month))throw Error('INVALID_CONTEXT');
 return tx(pool,async c=>{
  await c.query('SELECT pg_advisory_xact_lock(606006)');
  const out=[];
  for(const model of d8Review.MODELS)out.push(await d8Review.slot(c,model,month));
  return out;
 });
}
async function decideD8(pool,model,month,actor,input){
 return tx(pool,async c=>{
  await c.query('SELECT pg_advisory_xact_lock(606006)');
  return d8Review.select(c,model,month,actor,input);
 });
}
module.exports={candidates,register,apply,list,listD8Reviews,decideD8};
