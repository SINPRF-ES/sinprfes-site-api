"use strict";
const {cpf,siape,nameKey}=require("./d8.parser");
function validCpf(value){
 const d=cpf(value);
 if(!d||/^(\d)\1{10}$/.test(d))return null;
 for(let n=9;n<=10;n++){
  let sum=0;for(let i=0;i<n;i++)sum+=Number(d[i])*(n+1-i);
  if(Number(d[n])!==((sum*10)%11)%10)return null;
 }
 return d;
}
function index(rows,key){
 const out=new Map();
 for(const row of rows){const k=key(row);if(k){if(!out.has(k))out.set(k,[]);out.get(k).push(row);}}
 return out;
}
// D8 pension rows do not establish the holder or identifier namespace.
function uncertainPension(row){return row.tipo==="PENSIONISTA";}
function matchIdentities(cadastro,documentRows){
 const byCpf=index(cadastro,r=>validCpf(r.cpf));
 const bySiape=index(cadastro,r=>siape(r.siape));
 const byName=index(cadastro,r=>nameKey(r.nome));
 const groups=index(documentRows,r=>validCpf(r.cpf));
 const invalid=documentRows.filter(r=>!validCpf(r.cpf)).map(r=>({status:"INVALID_DOCUMENT_CPF",document:r}));
 const proposals=[];
 for(const [id,links] of groups){
  const exact=byCpf.get(id)||[];
  const registrations=new Set(links.filter(r=>!uncertainPension(r)).map(r=>siape(r.siape)).filter(Boolean));
  const candidates=[...new Set([...registrations].flatMap(s=>bySiape.get(s)||[]))];
  const names=new Set(links.map(r=>nameKey(r.nome)).filter(Boolean));
  const nameCandidates=[...new Set([...names].flatMap(n=>byName.get(n)||[]))];
  let status,record=null,identifierReview=false;
  if(exact.length>1){status="AMBIGUOUS_CPF";}
  else if(exact.length===1){
   record=exact[0];
   identifierReview=links.some(uncertainPension)&&Boolean(String(record.siape??"").trim());
   const s=siape(record.siape);
   status=candidates.some(r=>r!==record)?"IDENTITY_CONFLICT":
    s&&registrations.size&&!registrations.has(s)?"SIAPE_CONFLICT":"CPF_MATCH";
  }else if(candidates.length>1){status="AMBIGUOUS_SIAPE";}
  else if(candidates.length===1){
   record=candidates[0];
   status=String(record.cpf??"").trim()?"IDENTITY_CONFLICT":
     names.has(nameKey(record.nome))?"CPF_COMPLETION_CANDIDATE":"SIAPE_NAME_REVIEW";
  }else if(nameCandidates.length){status="NAME_ONLY_REVIEW";}
  else{status="NEW_CANDIDATE";}
  proposals.push({cpf:id,links,status,identifierReview,recordId:record?.id??null,candidateIds:[...new Set([...exact,...candidates,...nameCandidates].map(r=>r.id))]});
 }
 // Two source persons must never claim the same existing record.
 const claimed=index(proposals,r=>r.recordId===null?null:String(r.recordId));
 for(const group of claimed.values())if(group.length>1)for(const p of group)p.status="IDENTITY_CONFLICT";
 return {proposals,invalid};
}
module.exports={validCpf,matchIdentities};
