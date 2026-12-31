'use strict';
const {createHash}=require('node:crypto');
const {nameKey}=require('./d8.parser');
const hash=/^[a-f0-9]{64}$/;
const month=/^(0[1-9]|1[0-2])\/\d{4}$/;
function signature(doc){
 const model=doc?.model, competence=doc?.competence;
 if(!['D8_SERVIDOR','D8_PENSIONISTA'].includes(model)||!month.test(competence??'')||!Array.isArray(doc.rows)||!doc.rows.length) return null;
 // Pension identifier namespace is not established by legacy PDF.
 if(model==='D8_PENSIONISTA') return null;
 const keys=[];let total=0;
 for(const r of doc.rows){
  if(r.tipo!=='SERVIDOR'||r.competence!==competence||!/^\d{1,7}$/.test(r.siape??'')||!/^\d{11}$/.test(r.cpf??'')||!/^\d{1,5}$/.test(r.orgao??'')||!nameKey(r.nome)||!Number.isSafeInteger(r.centavos)||r.centavos<0) return null;
  total+=r.centavos;
  keys.push(JSON.stringify([r.orgao.padStart(5,'0'),r.siape.padStart(7,'0'),r.cpf,nameKey(r.nome),r.centavos]));
 }
 if(!Number.isSafeInteger(total)||total!==doc.totalCentavos)return null;
 return {version:'D8_SHARED_V1',sha256:createHash('sha256').update(JSON.stringify([model,competence,keys.sort()])).digest('hex'),records:keys.length,totalCentavos:total};
}
function compare(a,b){
 if(!hash.test(a?.document?.sha256??'')||!hash.test(b?.document?.sha256??''))return 'REVIEW_REQUIRED';
 if(a.document.sha256===b.document.sha256)return a.model===b.model&&a.competence===b.competence?'EXACT_DUPLICATE':'REVIEW_REQUIRED';
 if(a.model!==b.model||a.competence!==b.competence)return 'INDEPENDENT';
 const x=signature(a),y=signature(b);
 if(!x||!y)return 'REVIEW_REQUIRED';
 return x.sha256===y.sha256?'EQUIVALENT_SHARED_FIELDS_REVIEW':'DIVERGENT_REVIEW';
}
module.exports={signature,compare};
