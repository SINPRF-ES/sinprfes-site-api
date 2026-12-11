"use strict";
const {cpf,siape}=require("./d8.parser");
const STATES=["ATIVO PERMANENTE","ATIVO EM OUTRO ORGAO","APOSENTADO","INSTITUIDOR DE PENSAO"];
// Each page contains explicit column boundaries from a coordinate-aware extractor.
// Never infer empty cells by splitting a row on whitespace.
function parseSiga(pages){
 if(!Array.isArray(pages)||!pages.length)throw Error("SIGA_EMPTY");
 const rows=[];let reference=null;
 for(let i=0;i<pages.length;i++){
  const p=pages[i];
  if(p.page!==i+1||p.pages!==pages.length||!p.reference||!Array.isArray(p.rows))throw Error("SIGA_PAGE");
  if(reference&&reference!==p.reference)throw Error("SIGA_REFERENCE_CONFLICT");
  reference=p.reference;
  for(const r of p.rows){
   const id=cpf(r.cpf), registration=siape(r.siape);
   const rawState=String(r.situacao??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase().trim();
   const state=rawState==="INSTITUIDOR PENSAO"?"INSTITUIDOR DE PENSAO":rawState;
   const active=String(r.vinculo??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase().trim();
   if(Number(r.numero)!==rows.length+1||!id||!registration||!String(r.nome??"").trim()||!STATES.includes(state)||!["SIM","NAO"].includes(active))throw Error("SIGA_ROW_INVALID");
   if(String(r.cargo??"").trim()!=="POLICIAL RODOVIARIO FEDERAL")throw Error("SIGA_CARGO");
   rows.push({numero:Number(r.numero),cpf:id,siape:registration,nome:r.nome.trim(),nomeGuerra:String(r.nomeGuerra??"").trim()||null,lotacao:String(r.lotacao??"").trim()||null,cargo:r.cargo,situacao:state,vinculoAtivo:active==="SIM",page:p.page});
  }
 }
 if(!rows.length)throw Error("SIGA_EMPTY");
 return {reference,rows};
}
module.exports={parseSiga};
