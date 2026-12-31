'use strict';
const HASH=/^[a-f0-9]{64}$/;
async function recordD8(c,doc,model,month){
 const sha=doc.sha256, s=doc.semantic;
 if(!HASH.test(sha)||!['D8_SERVIDOR','D8_PENSIONISTA'].includes(model))throw Error('INVALID_D8_PROVENANCE');
 if(s!=null&&(s.version!=='D8_SHARED_V1'||!HASH.test(s.sha256)||!Number.isSafeInteger(s.records)||s.records<1||!Number.isSafeInteger(s.totalCentavos)||s.totalCentavos<0))throw Error('INVALID_D8_PROVENANCE');
 const format=doc.format==='D8_NATIVE'?'D8_NATIVE':'PDF';
 const values=[sha,model,month,format,s?.version??null,s?.sha256??null,s?.records??null,s?.totalCentavos??null];
 await c.query(`INSERT INTO conciliacao006_d8_proveniencia(documento,modelo,competencia,formato,versao,assinatura,registros,total_centavos) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(documento) DO NOTHING`,values);
 const {rows:[saved]}=await c.query('SELECT modelo,competencia,formato,versao,assinatura,registros,total_centavos FROM conciliacao006_d8_proveniencia WHERE documento=$1',[sha]);
 if(!saved||[saved.modelo,saved.competencia,saved.formato,saved.versao,saved.assinatura,saved.registros==null?null:Number(saved.registros),saved.total_centavos==null?null:Number(saved.total_centavos)].some((v,i)=>v!==values[i+1]))throw Error('D8_PROVENANCE_CONFLICT');
 const {rows}=await c.query(`SELECT d.sha256,p.versao,p.assinatura FROM conciliacao006_documentos d LEFT JOIN conciliacao006_d8_proveniencia p ON p.documento=d.sha256 WHERE d.modelo=$1 AND d.competencia=$2 AND d.sha256<>$3`,[model,month,sha]);
 for(const old of rows){
  const status=!s||!old.assinatura||old.versao!==s.version?'REVIEW_REQUIRED':old.assinatura===s.sha256?'EQUIVALENT_SHARED_FIELDS_REVIEW':'DIVERGENT_REVIEW';
  const [a,b]=[sha,old.sha256].sort();
  await c.query(`INSERT INTO conciliacao006_d8_revisao(documento_a,documento_b,motivo) VALUES($1,$2,$3) ON CONFLICT(documento_a,documento_b) DO NOTHING`,[a,b,status]);
 }
 return rows.length;
}
module.exports={recordD8};
