"use strict";
(function(){
  const norm = v => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("pt-BR").trim();
  const valueText = v => v === true ? "Sim" : v === false ? "Não" : v == null ? "" : String(v);
  const collator = new Intl.Collator("pt-BR",{sensitivity:"base",numeric:false});
  function selectRows(rows,columns,search,filters,sort){
    const term=norm(search);
    let out=rows.filter(row=>
      (!term || columns.some(key=>norm(valueText(row[key])).includes(term))) &&
      filters.every(f=>{
        const value=norm(valueText(row[f.field])), target=norm(f.value);
        return !target || (f.op==="eq" ? value===target : value.includes(target));
      })
    );
    if(sort?.field) {
      const sign=sort.desc?-1:1;
      out=out.slice().sort((a,b)=>{
        const x=a[sort.field],y=b[sort.field];
        if(x==null || y==null) return x==null?(y==null?0:1):-1;
        return sign*(typeof x==="number"&&typeof y==="number"?x-y:collator.compare(valueText(x),valueText(y)));
      });
    }
    return out;
  }
  function totals(rows,monetary){
    const cents=monetary?rows.reduce((sum,row)=>{
      if(!Number.isSafeInteger(row.centavos)||!Number.isSafeInteger(sum+row.centavos))throw Error("INVALID_TOTAL");
      return sum+row.centavos;
    },0):null;
    return {records:rows.length,totalCentavos:cents};
  }
  function exportSelection(all,filtered,columns,token){
    const index=new Map(all.map((row,i)=>[row,i]));
    return {indices:filtered.map(row=>index.get(row)),columns:columns.slice(),token};
  }
  if(typeof module!=="undefined"&&module.exports){module.exports={selectRows,totals,valueText,exportSelection};return;}

  const host=document.getElementById("official-rows-root");
  if(!host || !window.OfficialBases)return;
  const models={D8_SERVIDOR:"D8 Servidores",D8_PENSIONISTA:"D8 Pensionistas",SIGA:"SIGA",CONCILIACAO:"Conciliação"};
  const names={nome:"Nome",cpf:"CPF",siape:"Matrícula SIAPE",siapeOriginal:"Matrícula original",matriculaInstituidor:"Matrícula instituidor",lotacao:"Lotação",centavos:"Valor (R$)",competence:"Competência D8",tipo:"Tipo",orgao:"Órgão",numero:"Nº",nomeGuerra:"Nome de guerra",cargo:"Cargo",situacao:"Situação funcional",vinculoAtivo:"Vínculo ativo",page:"Página",linha:"Linha"};
  const title=key=>names[key]|| (key.startsWith("native.")?"D8 · "+key.slice(7):key);
  const currency=c=>new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(c/100);
  const display=(key,v)=>v==null?"—":key==="centavos"?currency(v):valueText(v);
  const el=(tag,text,parent)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(parent)parent.append(n);return n;};
  const button=(text,parent,fn)=>{const b=el("button",text,parent);b.type="button";b.addEventListener("click",fn);return b;};
  const group=(parent,cl)=>{const n=el("div",undefined,parent);n.className=cl;return n;};
  const options=(select,items)=>{select.replaceChildren();for(const [value,label] of items){const opt=el("option",label,select);opt.value=value;}};
  let active="D8_SERVIDOR",data=null,filters=[],visible=new Set(),sort=null,page=0,term="",size=50,loading=false;
  let originalFiles=[],originalPeriod="",originalReference="";
  const tabs=group(host,"official-tabs");
  tabs.setAttribute("role","group");tabs.setAttribute("aria-label","Bases oficiais");
  const tabButtons={};
  for(const model of Object.keys(models)){
    tabButtons[model]=button(models[model],tabs,()=>{
      if(active===model)return;
      clearRows();active=model;renderShell();
    });
  }
  const status=el("p","Valide os documentos para consultar uma base.",host);status.setAttribute("role","status");
  const controls=group(host,"official-toolbar");
  const query=button("Consultar linhas da base",controls,loadRows);
  const clear=button("Limpar consulta da memória",controls,()=>{clearRows();renderShell();});
  const compare=el("a","Abrir mesa de conciliação",controls);compare.href="#central-compare";
  const grid=el("div",undefined,host);
  function clearRows(){data=null;filters=[];visible.clear();sort=null;page=0;term="";grid.replaceChildren();}
  function sameSelection(s){
    return s.validated && s.competence===originalPeriod && s.reference===originalReference &&
      s.files.length===originalFiles.length && s.files.every((f,i)=>f===originalFiles[i]);
  }
  function remember(s){originalFiles=s.files.slice();originalPeriod=s.competence;originalReference=s.reference;}
  function renderShell(){
    const s=window.OfficialBases.snapshot();
    if(!sameSelection(s)){clearRows();remember(s);}
    if(s.validated && active!=="CONCILIACAO" && !s.models.includes(active) && s.models.length && !loading)active=s.models[0];
    for(const model of Object.keys(models)){
      const b=tabButtons[model];b.setAttribute("aria-pressed",String(active===model));
      b.disabled=s.busy || (model!=="CONCILIACAO"&&!s.models.includes(model));
    }
    query.hidden=active==="CONCILIACAO" || Boolean(data);
    query.disabled=s.busy || !s.validated || !s.models.includes(active) || loading;
    clear.hidden=!data;clear.disabled=s.busy;
    compare.hidden=active!=="CONCILIACAO";
    if(loading)return;
    if(active==="CONCILIACAO"){status.textContent="A conciliação mantém sua mesa de revisão e pendências já homologada.";return;}
    if(!s.validated){status.textContent="Valide os documentos para consultar uma base.";return;}
    if(!s.models.includes(active)){status.textContent="Esta base não está entre os documentos validados. Selecione uma aba disponível.";return;}
    if(!data)status.textContent="Consulte somente se necessário para sua atividade. Os dados serão mantidos em memória durante a consulta.";
    else status.textContent=models[data.model]+" · "+(data.competence||data.referenceDate||"Referência não informada");
  }
  async function loadRows(){
    const s=window.OfficialBases.snapshot();
    const model=active, index=s.models.indexOf(model);
    if(s.busy||!s.validated||index<0||loading)return;
    clearRows();loading=true;window.OfficialBases.lock(true);
    status.textContent="Processando a base oficial...";
    let message="";
    try{
      const body=new window.parent.FormData();body.append("documents",s.files[index]);
      const q=new URLSearchParams();if(s.competence)q.set("competencia",s.competence);if(s.reference)q.set("referencia",s.reference);
      const response=await window.parent.Api.apiFetch("/api/filiados/conciliacao/bases/"+model+"/consultar?"+q,{method:"POST",body});
      const payload=typeof response?.json==="function"?await response.json():response;
      if(!payload?.success){
        message=payload?.code==="BASE_ROWS_ACCESS_DENIED"?"Consulta de linhas não habilitada para este perfil ou ambiente.":payload?.code==="BASE_ROWS_LIMIT"?"A base excede o limite seguro desta versão. Nenhum resultado parcial foi apresentado.":"Não foi possível consultar a base.";
        return;
      }
      const d=payload.data;
      if(d?.mode!=="OFFICIAL_ROWS"||d.model!==model||!Array.isArray(d.columns)||!Array.isArray(d.rows)||d.records!==d.rows.length||typeof d.capabilities?.exportPersonalData!=="boolean"||(d.capabilities.exportPersonalData&&typeof d.exportToken!=="string"))throw Error("INVALID_CONTRACT");
      if(!sameSelection(window.OfficialBases.snapshot())||active!==model)throw Error("STALE_SELECTION");
      data=d;visible=new Set(d.columns);
      const preferred=["nome","siape","cpf","lotacao","situacao","vinculoAtivo","centavos","competence","orgao","tipo"];
      const chosen=d.columns.filter(x=>preferred.includes(x));
      if(chosen.length)visible=new Set(chosen);
      renderGrid();
    }catch{clearRows();message="Não foi possível consultar a base. Confira os documentos e a autorização.";}
    finally{loading=false;window.OfficialBases.lock(false);if(message)status.textContent=message;}
  }
  function renderGrid(){
    grid.replaceChildren();
    if(!data)return;
    const toolbar=group(grid,"official-toolbar");
    const search=el("input",undefined,toolbar);search.type="search";search.placeholder="Buscar em todos os campos";search.setAttribute("aria-label","Busca geral");search.value=term;
    const exportBar=group(grid,"official-toolbar");
    const exportStatus=el("p","",grid);exportStatus.setAttribute("role","status");
    let filteredRows=[];
    let exporting=false;
    const excel=button("Exportar Excel",exportBar,()=>download("xlsx"));
    const csv=button("Exportar CSV",exportBar,()=>download("csv"));
    if(!data.capabilities.exportPersonalData){
      excel.disabled=true;csv.disabled=true;
      exportStatus.textContent="Exportação não habilitada para este ambiente ou perfil.";
    }else{
      exportStatus.textContent="Exportação: todos os resultados filtrados, na ordenação atual, e somente as colunas selecionadas. Para abrir CSV no Excel, importe identificadores como texto.";
    }
    async function download(format){
      if(exporting || !data || !data.capabilities.exportPersonalData || !filteredRows.length)return;
      const s=window.OfficialBases.snapshot(),model=data.model,index=s.models.indexOf(model);
      if(s.busy||!sameSelection(s)||index<0)return;
      const cols=data.columns.filter(k=>visible.has(k));
      const selection=exportSelection(data.rows,filteredRows,cols,data.exportToken);
      if(!window.confirm("Exportar "+selection.indices.length+" registros e "+cols.length+" colunas da base "+models[model]+"? O arquivo contém dados de acesso restrito."))return;
      exporting=true;excel.disabled=true;csv.disabled=true;window.OfficialBases.lock(true);
      exportStatus.textContent="Preparando arquivo no servidor...";
      try{
        const form=new window.parent.FormData();
        form.append("documents",s.files[index]);
        form.append("selection",JSON.stringify(selection));
        const q=new URLSearchParams();
        if(s.competence)q.set("competencia",s.competence);
        if(s.reference)q.set("referencia",s.reference);
        const response=await window.parent.Api.apiFetch("/api/filiados/conciliacao/bases/"+model+"/exportar/"+format+"?"+q,{method:"POST",body:form});
        if(!response?.ok){
          exportStatus.textContent=response?.status===409?"Consulta expirada ou documento divergente. Limpe a consulta e consulte novamente.":response?.status===403?"Exportação não autorizada.":response?.status===413?"Exportação excede o limite seguro. Restrinja a seleção.":"Falha ao exportar.";
          return;
        }
        const type=(response.headers.get("Content-Type")||"").toLowerCase();
        if(!(format==="xlsx"?type.startsWith("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"):type.startsWith("text/csv")))throw Error("INVALID_EXPORT");
        const blob=await response.blob();
        if(!sameSelection(window.OfficialBases.snapshot())||active!==model)throw Error("STALE_EXPORT");
        const url=URL.createObjectURL(blob);
        try{
          const link=el("a",undefined,document.body);link.href=url;link.download="consulta-"+model.toLowerCase()+"."+format;link.click();link.remove();
        }finally{setTimeout(()=>URL.revokeObjectURL(url),1000);}
        exportStatus.textContent="Arquivo preparado para download. Guarde-o em local autorizado.";
      }catch{exportStatus.textContent="Não foi possível concluir a exportação.";}
      finally{exporting=false;window.OfficialBases.lock(false);if(data){excel.disabled=csv.disabled=!data.capabilities.exportPersonalData||!filteredRows.length;}}
    }
    const count=el("p",undefined,grid);count.setAttribute("role","status");
    const filterHost=el("div",undefined,grid);
    const filterBar=group(grid,"official-toolbar");
    const filterSelect=el("select",undefined,filterBar);filterSelect.setAttribute("aria-label","Campo para filtrar");options(filterSelect,data.columns.map(k=>[k,title(k)]));
    if(data.columns.includes("lotacao"))filterSelect.value="lotacao";
    button("Adicionar filtro",filterBar,()=>{filters.push({field:filterSelect.value,op:"eq",value:""});page=0;renderFilters();refresh();});
    button("Limpar filtros",filterBar,()=>{filters=[];term="";search.value="";page=0;renderFilters();refresh();});
    const details=el("details",undefined,grid);el("summary","Selecionar colunas",details);
    const cols=group(details,"official-columns");
    button("Todas",cols,()=>{visible=new Set(data.columns);renderColumns();refresh();});
    const choices=group(details,"official-columns");
    const scroll=group(grid,"official-table");scroll.tabIndex=0;scroll.setAttribute("aria-label","Tabela da base selecionada");
    const table=el("table",undefined,scroll);const head=el("thead",undefined,table);const body=el("tbody",undefined,table);
    const pager=group(grid,"official-pages");
    const prev=button("Anterior",pager,()=>{page--;refresh();});
    const current=el("span",undefined,pager);
    const next=button("Próxima",pager,()=>{page++;refresh();});
    const sizes=el("select",undefined,pager);sizes.setAttribute("aria-label","Registros por página");options(sizes,[[25,"25 por página"],[50,"50 por página"],[100,"100 por página"]]);sizes.value=String(size);
    sizes.addEventListener("change",()=>{size=Number(sizes.value);page=0;refresh();});
    search.addEventListener("input",()=>{term=search.value;page=0;refresh();});
    function renderFilters(){
      filterHost.replaceChildren();
      for(const f of filters){
        const row=group(filterHost,"official-filter");
        el("span",title(f.field),row);
        const op=el("select",undefined,row);op.setAttribute("aria-label","Operador "+title(f.field));
        options(op,[["eq","Igual a"],["contains","Contém"]]);op.value=f.op;
        const distinct=Array.from(new Set(data.rows.map(x=>valueText(x[f.field])).filter(Boolean))).sort(collator.compare);
        let input;
        if(op.value==="eq"&&distinct.length<=200){
          input=el("select",undefined,row);options(input,[["","Todos"],...distinct.map(v=>[v,v])]);input.value=f.value;
          input.addEventListener("change",()=>{f.value=input.value;page=0;refresh();});
        }else{
          input=el("input",undefined,row);input.value=f.value;input.placeholder="Valor do filtro";
          input.addEventListener("input",()=>{f.value=input.value;page=0;refresh();});
        }
        input.setAttribute("aria-label","Valor "+title(f.field));
        op.addEventListener("change",()=>{f.op=op.value;f.value="";page=0;renderFilters();refresh();});
        button("Remover",row,()=>{filters=filters.filter(x=>x!==f);page=0;renderFilters();refresh();});
      }
    }
    function renderColumns(){
      choices.replaceChildren();
      for(const key of data.columns){
        const label=el("label",undefined,choices);const box=el("input",undefined,label);box.type="checkbox";box.checked=visible.has(key);
        el("span",title(key),label);
        box.addEventListener("change",()=>{
          if(box.checked)visible.add(key);
          else if(visible.size===1){box.checked=true;return;}
          else visible.delete(key);
          refresh();
        });
      }
    }
    function refresh(){
      if(!data)return;
      const rows=selectRows(data.rows,data.columns,term,filters,sort);
      filteredRows=rows;
      excel.disabled=csv.disabled=exporting||!data.capabilities.exportPersonalData||!rows.length;
      const summary=totals(rows,data.model!=="SIGA");
      count.textContent=summary.records+" de "+data.records+" registros"+(summary.totalCentavos===null?"": " · Valor filtrado "+currency(summary.totalCentavos)+" · Total do documento "+currency(data.totalCentavos));
      const pages=Math.max(1,Math.ceil(rows.length/size));page=Math.max(0,Math.min(page,pages-1));
      current.textContent="Página "+(page+1)+" de "+pages;prev.disabled=page===0;next.disabled=page>=pages-1;
      head.replaceChildren();body.replaceChildren();
      const tr=el("tr",undefined,head);
      const keys=data.columns.filter(k=>visible.has(k));
      for(const key of keys){
        const th=el("th",undefined,tr);th.scope="col";th.setAttribute("aria-sort",sort?.field===key?(sort.desc?"descending":"ascending"):"none");
        button(title(key)+(sort?.field===key?(sort.desc?" ↓":" ↑"):""),th,()=>{sort={field:key,desc:sort?.field===key?!sort.desc:false};page=0;refresh();});
      }
      for(const r of rows.slice(page*size,(page+1)*size)){
        const row=el("tr",undefined,body);for(const key of keys)el("td",display(key,r[key]),row);
      }
      if(!rows.length){const row=el("tr",undefined,body);el("td","Nenhum registro encontrado.",row).colSpan=keys.length;}
    }
    renderFilters();renderColumns();refresh();
  }
  window.addEventListener("official-bases-change",renderShell);
  window.addEventListener("pagehide",()=>{clearRows();originalFiles=[];});
  window.addEventListener("pageshow",renderShell);
  const initial=window.OfficialBases.snapshot();remember(initial);renderShell();
})();
