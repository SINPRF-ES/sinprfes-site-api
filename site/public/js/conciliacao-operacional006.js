'use strict';
(function(){
 const host=document.createElement('section');host.style.cssText='margin:24px auto;padding:20px;max-width:1200px;border:1px solid #bbb;border-radius:8px;background:white;color:#17213c';
 const el=(tag,txt,parent=host)=>{const n=document.createElement(tag);n.textContent=txt;parent.append(n);return n;};
 host.id='central-register';
 el('h2','Registrar pendências');
 el('p','Serão utilizados os documentos validados na Central, com nova verificação de integridade no servidor. Nenhuma correção cadastral será aplicada.');
 const month=document.getElementById('native-competence');
 const date=document.getElementById('siga-reference');
 const send=el('button','Registrar pendências dos documentos selecionados');send.type='button';const refresh=el('button','Atualizar pendências');refresh.type='button';
 let operationalAvailable=false;
 function sync(){const s=window.OfficialBases.snapshot();send.disabled=!operationalAvailable||s.busy||!s.validated||!s.competence;}
 window.addEventListener('official-bases-change',sync);
 sync();
 const status=el('p','');status.setAttribute('role','status');const reviewRows=el('div','');const rows=el('div','');
 const root='/api/filiados/conciliacao/operacional';
 async function api(path,options){const response=await window.parent.Api.apiFetch(root+path,options);const payload=typeof response?.json==='function'?await response.json():response;if(!payload?.success)throw Error((payload?.code||'Falha na operação')+(Number.isInteger(payload?.line)?' — linha '+payload.line:''));return payload.data;}
 const hints={REVIEW_REQUIRED:'Histórico sem assinatura comparável; confira os originais.',EQUIVALENT_SHARED_FIELDS_REVIEW:'Campos comparáveis coincidem. Ainda é necessária conferência dos originais.',DIVERGENT_REVIEW:'Há diferenças entre relatórios. Confira qual é o válido para a competência.'};
 let reviewRequest=0;
 async function loadD8(){
  const token=++reviewRequest, period=month.value;
  reviewRows.replaceChildren();
  if(!period)return;
  const data=await api('/d8-revisoes/'+encodeURIComponent(period));
  if(token!==reviewRequest||month.value!==period)return;
  for(const state of data){
   if(state.documentos.length<2)continue;
   const box=el('article','',reviewRows);box.style.cssText='border:1px solid #bbb;padding:12px;margin:12px 0;overflow-wrap:anywhere';
   el('h3',(state.modelo==='D8_SERVIDOR'?'D8 — servidores':'D8 — pensionistas')+' · '+period,box);
   el('p',state.estado==='REVIEWED'?'Conferência registrada. Reenvie apenas o documento escolhido para prosseguir.':hints[state.indicio]||'Confira os documentos originais.',box);
   const list=el('ul','',box);
   for(const d of state.documentos)el('li',d.formato+' · SHA-256 '+d.sha256+(d.registros===null?'':' · '+d.registros+' registros')+(d.total_centavos===null?'':' · '+d.total_centavos+' centavos')+(d.sha256===state.escolhido?' · SELECIONADO':''),list);
   if(state.estado==='REVIEWED'){el('p','Decisão: '+state.decisao.motivo+' · responsável '+state.decisao.autor_id+' · '+state.decisao.decidido_em,box);continue;}
   el('p','Compare os arquivos originais pelos hashes acima. Se não puder identificar o relatório correto, não confirme.',box);
   const choice=document.createElement('select');choice.setAttribute('aria-label','Documento correto');box.append(choice);
   const placeholder=el('option','Selecione o documento correto',choice);placeholder.value='';
   for(const d of state.documentos){const opt=el('option',d.formato+' · '+d.sha256,choice);opt.value=d.sha256;}
   const localFile=document.createElement('input');localFile.type='file';localFile.setAttribute('aria-label','Identificar arquivo original localmente');box.append(localFile);
   el('p','Opcional: selecione um original para identificar seu hash no navegador, sem reenviá-lo.',box);
   const match=el('p','',box);
   localFile.onchange=async()=>{const file=localFile.files[0];choice.value='';if(!file)return;
    if(file.size>30*1024*1024){match.textContent='Arquivo excede o limite.';return;}
    try{const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
     if(localFile.files[0]!==file)return;
     if(state.documentos.some(d=>d.sha256===hash)){choice.value=hash;match.textContent='Arquivo localizado. Ainda é necessário conferir o conteúdo e confirmar.';}else match.textContent='Arquivo não localizado entre as fontes registradas.';
    }catch{match.textContent='Não foi possível calcular o hash localmente.';}
   };
   const reason=document.createElement('select');reason.setAttribute('aria-label','Resultado da conferência');box.append(reason);
   const no=el('option','Resultado da conferência',reason);no.value='';
   for(const [value,label] of [['EQUIVALENCIA_CONFIRMADA','Equivalentes, originais conferidos'],['DIVERGENCIA_CONFERIDA','Divergentes, documento correto identificado']]){const opt=el('option',label,reason);opt.value=value;}
   const button=el('button','Registrar escolha documental',box);button.type='button';
   button.onclick=async()=>{
    if(!choice.value||!reason.value){status.textContent='Selecione o documento correto e o resultado da conferência.';return;}
    if(!confirm('Confirma a conferência dos originais e a escolha deste único D8 para a competência? Os demais serão preservados, mas não utilizados nesta rotina.'))return;
    button.disabled=true;
    try{await api('/d8-revisoes/'+encodeURIComponent(period)+'/'+encodeURIComponent(state.modelo),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({conjunto:state.conjunto,escolhido:choice.value,motivo:reason.value,confirmado:true})});
     status.textContent='Escolha registrada. Reenvie somente o D8 selecionado, com o SIGA se desejar. Nenhum cadastro foi alterado.';await loadD8();
    }catch(e){status.textContent=e.message;button.disabled=false;}
   };
  }
 }
 month.addEventListener('change',()=>loadD8().catch(e=>status.textContent=e.message));
 async function load(focus=null){const data=await api('/pendencias');rows.replaceChildren();let target=null;for(const r of data){const box=el('article','',rows);box.style.cssText='border-top:1px solid #ddd;padding:12px 0';if(focus && String(r.filiado_id)===focus.id && r.campo===focus.campo && r.estado==='OPEN' && !r.conflito && r.anterior===focus.anterior && r.novo===focus.novo && r.documento===focus.sha){target=box;}el('h3',r.nome+' — '+r.campo,box);const compare=el('div','',box);compare.style.cssText='display:grid;grid-template-columns:1fr 1fr;gap:12px';el('p','Cadastro: '+(r.anterior??'Não informado'),compare);el('p','Relatório: '+r.novo,compare);el('p',`SIGA · ${r.competencia} · página ${r.evidencia.pagina} · registro ${r.evidencia.registro} · SHA-256 ${r.documento}`,box);el('p',r.estado==='CLOSED'?`Encerrada por ${r.autor_id} em ${r.aplicado_em}`:r.conflito?'Revisão necessária: '+(r.motivo_revisao||'Conflito'):'Pendente',box);if(r.estado==='OPEN'&&!r.conflito){const b=el('button','Confirmar e aplicar correção',box);b.type='button';b.onclick=async()=>{if(!confirm(`Confirma ${r.campo}: ${r.anterior} → ${r.novo}?`))return;b.disabled=true;try{await api('/pendencias/'+encodeURIComponent(r.id)+'/aplicar',{method:'POST'});status.textContent='Correção registrada.';await load();}catch(e){status.textContent=e.message;b.disabled=false;}};}}if(focus){if(target){status.textContent='Pendência correspondente localizada. Confira o documento e confirme a correção.';target.scrollIntoView({behavior:'smooth',block:'center'});}else{status.textContent='Nenhuma pendência operacional correspondente. Registre os documentos desta competência e confira novamente.';host.scrollIntoView({behavior:'smooth'});}}}
 window.openOperationalReview006=async row=>{const id=String(row?.cadastro?.id??'');const campo=row.category==='UNIT_REVIEW'?'lotacao':row.category==='FUNCTIONAL_STATUS_REVIEW'?'situacao':null;const sha=typeof result!=='undefined'?result?.sigaSha256:null;if(!/^[1-9]\d*$/.test(id)||!campo||!row.before||!row.after||! /^[0-9a-f]{64}$/.test(sha??'')){status.textContent='Execute uma simulação com relatório SIGA válido.';host.scrollIntoView({behavior:'smooth'});return;}try{await load({id,campo,anterior:row.before,novo:row.after,sha});}catch{status.textContent='Rotina operacional indisponível ou não habilitada.';host.scrollIntoView({behavior:'smooth'});}};
 send.onclick=async()=>{
  const selection=window.OfficialBases.snapshot();
  if(!operationalAvailable||selection.busy||!selection.validated||!selection.competence||!selection.files.length)return;
  if(!confirm('Registrar pendências dos documentos validados? Nenhuma correção será aplicada.'))return;
  window.OfficialBases.lock(true);
  try{
   const body=new window.parent.FormData();for(const f of selection.files)body.append('documents',f);
   const d=await api('/importar/'+selection.competence+(selection.reference?'?referencia='+encodeURIComponent(selection.reference):''),{method:'POST',body});
   status.textContent=d.d8Status==='D8_REVIEW_BLOCKED'?'Documentos preservados, mas nenhuma nova pendência registrada. Confira a revisão D8 abaixo; utilize somente o relatório escolhido.':d.created+' novas pendências registradas. Consulte também a simulação para as demais divergências.';
   await loadD8();await load();
  }catch(e){status.textContent=e.message==='D8_NATIVE_SIMULATION_ONLY'?'Importação nativa operacional ainda não habilitada. Utilize a simulação ou D8 PDF.':e.message;}
  finally{window.OfficialBases.lock(false);}
 };
 refresh.onclick=()=>Promise.all([load(),loadD8()]).then(()=>{operationalAvailable=true;sync();}).catch(e=>status.textContent=e.message);
 document.querySelector('main').append(host);load().then(()=>{operationalAvailable=true;sync();}).catch(()=>{status.textContent='Rotina operacional indisponível ou não habilitada.';sync();});
})();
