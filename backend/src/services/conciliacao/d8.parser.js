"use strict";

// Input: text extracted page by page, retaining line boundaries.
// No filesystem, database or network access.
const digits = v => String(v ?? "").replace(/\D/g, "");
const siape = v => { const d=digits(v); return d && d.length<=7 ? d.padStart(7,"0") : null; };
const cpf = v => { const d=digits(v); return d.length===11 ? d : null; };
const nameKey = v => String(v??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase().replace(/\s+/g," ").trim();
function fail(code){throw new Error(code);}
function money(v){const m=/^(\d{1,3}(?:\.\d{3})*|\d+),(\d{2})$/.exec(v);if(!m)fail("D8_INVALID_AMOUNT");const n=Number(m[1].replace(/\./g,""))*100+Number(m[2]);if(!Number.isSafeInteger(n))fail("D8_INVALID_AMOUNT");return n;}
function parseD8(pages){
 if(!Array.isArray(pages)||!pages.length)fail("D8_EMPTY");
 const rows=[]; let expected=null,total=null,competence=null,type=null;
 for(const page of pages){
  if(!/Relatório Analítico D8/i.test(page))fail("D8_HEADER");
  const footer=/Total de Registros:\s*(\d+)\s+Valor Total:\s*R\$\s*([\d.,]+)\s+Página:\s*(\d+)\s+de\s+(\d+)/i.exec(page);
  if(!footer||Number(footer[3])!==pages.indexOf(page)+1||Number(footer[4])!==pages.length)fail("D8_PAGE");
  const count=Number(footer[1]), cents=money(footer[2]);
  if(expected!==null&&(expected!==count||total!==cents))fail("D8_FOOTER_CONFLICT");
  expected=count;total=cents;
  for(const raw of page.split(/\r?\n/)){
   const line=raw.trim();if(!/^\d{2}\/\d{4}\b/.test(line))continue;
   const m=/^(\d{2}\/\d{4})\s+(\d{1,9})\s+(.+?)\s+R\$\s*([\d.,]+)\s+(\d{3}\.\d{3}\.\d{3}-\d{2})\s+(\S+)\s*(.*?)\s*(SERVIDOR|PENSIONISTA)$/.exec(line);
   if(!m)fail("D8_ROW_FORMAT");
   if(!/^(0[1-9]|1[0-2])\//.test(m[1]))fail("D8_COMPETENCE");
   if((competence&&competence!==m[1])||(type&&type!==m[8]))fail("D8_MIXED_SOURCE");
   competence=m[1];type=m[8];
   if(type==="SERVIDOR" && m[2].length>7)fail("D8_ROW_FORMAT");
   rows.push({competence,siape:type==="PENSIONISTA"?m[2]:siape(m[2]),siapeOriginal:m[2],nome:m[3].trim(),centavos:money(m[4]),cpf:cpf(m[5]),orgao:m[6],lotacao:m[7].trim()||null,tipo:type,page:Number(footer[3])});
  }
 }
 if(rows.length!==expected||rows.reduce((s,r)=>s+r.centavos,0)!==total)fail("D8_TOTAL_MISMATCH");
 if(!rows.length)fail("D8_EMPTY");
 return {competence,type,totalCentavos:total,rows};
}
module.exports={parseD8,cpf,siape,nameKey};
