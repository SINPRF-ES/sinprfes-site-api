'use strict';
const {mapUnit}=require('./preview');
function interval(month,date=null){
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw Error('INVALID_CONTEXT');
 const end=new Date(month+'-01T00:00:00Z');end.setUTCMonth(end.getUTCMonth()+1);end.setUTCDate(0);
 const last=end.toISOString().slice(0,10);
 if(date!==null && (!/^\d{4}-\d{2}-\d{2}$/.test(date)||date.slice(0,7)!==month||date<month+'-01'||date>last))throw Error('INVALID_CONTEXT');
 return {from:date||month+'-01',to:date||last};
}
function observations(result){
 const out=[],ctx=result.reviewContext,sha=result.documents?.siga?.sha256;
 if(!ctx||!sha)return out;
 for(const p of ctx.proposals.values()){
  const r=ctx.records.get(String(p.recordId));
  const links=p.links.filter(x=>x.source==='SIGA');
  if(!r||r.arquivado_em||!links.length)continue;
  const l=links[0];
  const clear=p.status==='CPF_MATCH'&&!p.identifierReview&&links.length===1&&l.vinculoAtivo===true&&Number.isInteger(l.page)&&l.page>0&&Number.isInteger(l.numero)&&l.numero>0;
  const active=['ATIVO PERMANENTE','ATIVO EM OUTRO ORGAO'].includes(l.situacao);
  const status=clear?(active?'ATIVO':l.situacao==='APOSENTADO'?'VETERANO':null):null;
  const unit=clear&&active?mapUnit(l.lotacao):null;
  for(const [campo,valor] of [['situacao',status],['lotacao',unit]])out.push({id:r.id,campo,valor,sha,evidencia:{pagina:l.page??null,registro:l.numero??null,situacao:l.situacao??null,lotacao:l.lotacao??null}});
 }
 return out;
}
function reason(proposal,obs){
 if(obs.documento===proposal.documento)return null;
 if(obs.ref_fim<proposal.ref_inicio)return null;
 if(obs.valor===proposal.novo)return null;
 if(obs.valor===null)return 'EVIDENCIA_INCONCLUSIVA';
 return obs.ref_inicio>proposal.ref_fim?'EVIDENCIA_POSTERIOR_DIVERGENTE':'REFERENCIAS_SOBREPOSTAS_DIVERGENTES';
}
module.exports={interval,observations,reason};
