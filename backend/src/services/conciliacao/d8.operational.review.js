'use strict';
const {createHash}=require('node:crypto');
const MODELS=['D8_SERVIDOR','D8_PENSIONISTA'];
const MONTH=/^\d{4}-(0[1-9]|1[0-2])$/;
const HASH=/^[a-f0-9]{64}$/;
const MOTIVES=['EQUIVALENCIA_CONFIRMADA','DIVERGENCIA_CONFERIDA'];
function validMonth(month){return typeof month==='string'&&MONTH.test(month);}
function context(model,month){
 if(!MODELS.includes(model)||!validMonth(month)) throw Error('INVALID_CONTEXT');
}
function digest(docs){
 return createHash('sha256').update(JSON.stringify(docs.map(d=>[
  d.sha256,d.formato,d.versao,d.assinatura,d.registros,d.total_centavos
 ]))).digest('hex');
}
async function slot(c,model,month){
 context(model,month);
 const {rows}=await c.query(`SELECT d.sha256,p.formato,p.versao,p.assinatura,
 p.registros::text AS registros,p.total_centavos::text AS total_centavos
 FROM conciliacao006_documentos d LEFT JOIN conciliacao006_d8_proveniencia p ON p.documento=d.sha256
 WHERE d.modelo=$1 AND d.competencia=$2 ORDER BY d.sha256 COLLATE "C"`,[model,month]);
 const conjunto=digest(rows);
 const {rows:[decision]}=await c.query(`SELECT conjunto,escolhido,motivo,autor_id,decidido_em
 FROM conciliacao006_d8_decisoes WHERE modelo=$1 AND competencia=$2 ORDER BY id DESC LIMIT 1`,[model,month]);
 const current=decision?.conjunto===conjunto&&rows.some(d=>d.sha256===decision.escolhido);
 const escolhido=rows.length===1?rows[0].sha256:current?decision.escolhido:null;
 return {modelo:model,competencia:month,conjunto,escolhido,
  estado:rows.length===0?'EMPTY':rows.length===1?'SINGLE':current?'REVIEWED':'REVIEW_REQUIRED',
  documentos:rows.map(d=>({sha256:d.sha256,formato:d.formato||'HISTORICO_SEM_METADADOS',
   registros:d.registros,total_centavos:d.total_centavos,
   assinatura_disponivel:Boolean(d.assinatura)})),
  // Shared signature is only an indication, never approval. Historical/unknown stays inconclusive.
  indicio:rows.length<2?null:rows.some(d=>!d.assinatura||d.versao!=='D8_SHARED_V1')?'REVIEW_REQUIRED':
   new Set(rows.map(d=>d.assinatura)).size===1?'EQUIVALENT_SHARED_FIELDS_REVIEW':'DIVERGENT_REVIEW',
  decisao:current?{motivo:decision.motivo,autor_id:decision.autor_id,decidido_em:decision.decidido_em}:null};
}
async function select(c,model,month,actor,input){
 context(model,month);
 if(!/^[1-9]\d{0,9}$/.test(String(actor??''))||Number(actor)>2147483647||
  !input||typeof input.conjunto!=='string'||!HASH.test(input.conjunto)||
  typeof input.escolhido!=='string'||!HASH.test(input.escolhido)||
  !MOTIVES.includes(input.motivo)||input.confirmado!==true)throw Error('INVALID_D8_DECISION');
 const state=await slot(c,model,month);
 if(state.conjunto!==input.conjunto)throw Error('D8_REVIEW_STALE');
 if(state.documentos.length<2||!state.documentos.some(d=>d.sha256===input.escolhido))throw Error('INVALID_D8_DECISION');
 if(state.estado==='REVIEWED'){
  if(state.escolhido===input.escolhido&&state.decisao.motivo===input.motivo)return state;
  // A decision is immutable for this exact set; do not replace by retry or conflicting clicks.
  throw Error('D8_REVIEW_ALREADY_DECIDED');
 }
 await c.query(`INSERT INTO conciliacao006_d8_decisoes(modelo,competencia,conjunto,documentos,escolhido,motivo,autor_id)
 VALUES($1,$2,$3,$4,$5,$6,$7)`,[model,month,state.conjunto,state.documentos.map(d=>d.sha256),input.escolhido,input.motivo,actor]);
 return slot(c,model,month);
}
async function checkUploaded(c,docs,result,month){
 const reviews=[];
 for(const [key,model] of docs){
  if(model==='SIGA')continue;
  const state=await slot(c,model,month);
  if(!state.escolhido||state.escolhido!==result.documents[key].sha256)
   reviews.push({...state,bloqueio:state.escolhido?'D8_NOT_SELECTED':'D8_REVIEW_REQUIRED'});
 }
 return reviews;
}
module.exports={MODELS,validMonth,slot,select,checkUploaded};
