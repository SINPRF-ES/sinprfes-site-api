"use strict";
const {nameKey,siape}=require("./d8.parser");
const {matchIdentities,validCpf}=require("./identity");
const units=Object.freeze({"DEL01-ES":"DEL 01 - Viana","NPF/DEL01-ES":"DEL 01 - Viana","DEL02-ES":"DEL 02 - Serra","NPF/DEL02-ES":"DEL 02 - Serra","NPF02-ES":"DEL 02 - Serra","DEL03-ES":"DEL 03 - Guarapari","NPF/DEL03-ES":"DEL 03 - Guarapari","DEL04-ES":"DEL 04 - Linhares","NPF/DEL04-ES":"DEL 04 - Linhares","NPF04-ES":"DEL 04 - Linhares"});
function mapUnit(value) {
  const key = nameKey(value);

  if (!key) return null;

  // Servidores cedidos nao integram a base
  // de distribuicao de recursos de aparelhamento.
  if (key === "RECDEX-ES") return "NENHUMA";

  if (Object.hasOwn(units, key)) return units[key];

  const delegation = /^(?:NPF\/)?DEL0?([1-4])(?:-ES)?$/.exec(key);

  if (delegation) {
    return units["DEL0" + delegation[1] + "-ES"];
  }

  const npf = /^NPF0?([1-4])(?:-ES)?$/.exec(key);

  if (npf) {
    return units["DEL0" + npf[1] + "-ES"];
  }

  // Delegacias desconhecidas exigem revisao.
  if (/DEL\d|^NPF\d/.test(key)) return null;

  // Demais unidades organizacionais do ES.
  if (/^[A-Z0-9]+(?:\/[A-Z0-9]+)*-ES$/.test(key)) {
    return "SEDE";
  }

  return null;
}
function preview({cadastro,siga,d8Servidor,d8Pensionista,allowPartial=false}){
 const hasSiga = Boolean(siga), hasServer = Boolean(d8Servidor), hasPension = Boolean(d8Pensionista);
 const complete = hasSiga && hasServer && hasPension;
 if (!Array.isArray(cadastro) || !(hasSiga || hasServer || hasPension) ||
     (!allowPartial && !complete) ||
     (hasSiga && !siga?.rows?.length) ||
     (hasServer && (d8Servidor.type !== "SERVIDOR" || !Array.isArray(d8Servidor.rows))) ||
     (hasPension && (d8Pensionista.type !== "PENSIONISTA" || !Array.isArray(d8Pensionista.rows))) ||
     (hasServer && hasPension && d8Servidor.competence !== d8Pensionista.competence))
   throw Error("INCOMPLETE_OR_INCONSISTENT_SOURCES");
 const d8=[...(d8Servidor?.rows||[]),...(d8Pensionista?.rows||[])].map(r=>({...r,source:"D8"}));
 const functional=(siga?.rows||[]).map(r=>({...r,source:"SIGA"}));
 const {proposals,invalid}=matchIdentities(cadastro,[...functional,...d8]);
 const records=new Map(cadastro.map(r=>[r.id,r]));
 const seen=new Set(), reserved=new Set(), alerts=[];
 const add=(code,recordId,cpf,detail={})=>alerts.push({code,recordId,cpf,...detail});
 for(const p of proposals){
  for(const id of p.candidateIds)reserved.add(id);
  const r=records.get(p.recordId);
  const s=p.links.filter(x=>x.source==="SIGA"), d=p.links.filter(x=>x.source==="D8");
  if(p.identifierReview)add("FUNCTIONAL_IDENTIFIER_REVIEW",p.recordId,p.cpf,{candidateIds:p.candidateIds});
  if(!["CPF_MATCH","CPF_COMPLETION_CANDIDATE"].includes(p.status)){
   add(p.status,p.recordId,p.cpf,{candidateIds:p.candidateIds,sourceTypes:[...new Set(p.links.map(x=>x.source))]});continue;
  }
  seen.add(r.id);
  if(p.status==="CPF_COMPLETION_CANDIDATE")add("CPF_COMPLETION_CANDIDATE",r.id,p.cpf,{before:r.cpf||null,after:p.cpf});
  if(d.length>1)add("MULTIPLE_D8_ROWS",r.id,p.cpf);
  if(d.length&&r.arquivado_em)add("ARCHIVED_IN_D8",r.id,p.cpf);
  if(d.length&&r.situacao_sindical!=="FILIADO_SINPRF_ES")add("D8_MEMBERSHIP_REVIEW",r.id,p.cpf);
  if(hasSiga&&hasServer&&!s.length&&d.some(x=>x.tipo==="SERVIDOR"))add("D8_SERVER_ABSENT_SIGA",r.id,p.cpf);
  if(s.length>1)add("MULTIPLE_FUNCTIONAL_LINKS",r.id,p.cpf);
  const active=s.filter(x=>x.vinculoAtivo);
  if(s.some(x=>x.situacao==="INSTITUIDOR DE PENSAO"))add("PENSION_ORIGINATOR_REVIEW",r.id,p.cpf);
  if(active.length===1&&!s.some(x=>x.situacao==="INSTITUIDOR DE PENSAO")){
   const link=active[0];
   const target=link.situacao==="APOSENTADO"?"VETERANO":["ATIVO PERMANENTE","ATIVO EM OUTRO ORGAO"].includes(link.situacao)?"ATIVO":null;
   if(target&&nameKey(r.situacao)!==target)add("FUNCTIONAL_STATUS_REVIEW",r.id,p.cpf,{before:r.situacao,after:target});
   const unit=mapUnit(link.lotacao);
   if(target==="ATIVO"&&unit&&nameKey(unit)!==nameKey(r.lotacao))add("UNIT_REVIEW",r.id,p.cpf,{before:r.lotacao,after:unit,sourceUnit:link.lotacao});
   if(target==="ATIVO"&&link.lotacao&&!unit)add("UNMAPPED_UNIT",r.id,p.cpf,{sourceUnit:link.lotacao});
   if(!siape(r.siape))add("SIAPE_COMPLETION_CANDIDATE",r.id,p.cpf,{after:link.siape});
  }
  if(s.length&&!active.length)add("NO_ACTIVE_FUNCTIONAL_LINK",r.id,p.cpf);
 }
 // Evaluate membership independently of SIGA, only with both D8 models.
 // Identity conflict is not proof of absence.
 if(hasServer&&hasPension){
  const matched=new Set(), possible=new Set();
  const d8Identity=matchIdentities(cadastro,d8);
  for(const q of d8Identity.proposals){
   if(q.status==="CPF_MATCH"&&q.recordId!=null)matched.add(q.recordId);
   else for(const id of q.candidateIds)possible.add(id);
  }
  for(const {document:x} of d8Identity.invalid){
   const name=nameKey(x.nome), registration=x.tipo==="PENSIONISTA"?null:siape(x.siape);
   for(const r of cadastro)if((name&&nameKey(r.nome)===name)||(registration&&siape(r.siape)===registration))possible.add(r.id);
  }
  for(const r of cadastro){
   if(matched.has(r.id))continue;
   const cpf=validCpf(r.cpf);
   if(possible.has(r.id)||!cpf){
    add("D8_ABSENCE_IDENTITY_REVIEW",r.id,cpf);
    continue;
   }
   const coherent=Boolean(r.arquivado_em)||["NAO_FILIADO","FILIADO_OUTRO_SINDICATO"].includes(r.situacao_sindical);
   add(coherent?"CADASTRO_ABSENT_D8":"MEMBER_ABSENT_D8",r.id,cpf,{archived:!!r.arquivado_em});
  }
 }
 for(const r of cadastro)if(complete&&!seen.has(r.id)&&!reserved.has(r.id))add("CADASTRO_UNMATCHED_REVIEW",r.id,null);
 for(const x of invalid)add(x.status,null,null,{source:x.document.source});
 return {mode:"SIMULATION",competence:d8Servidor?.competence??d8Pensionista?.competence??null,reference:siga?.reference??null,alerts,counts:alerts.reduce((a,x)=>(a[x.code]=(a[x.code]||0)+1,a),{})};
}
module.exports={preview,mapUnit};
