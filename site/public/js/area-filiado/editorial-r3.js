/* Editorial workspace, Markdown is kept as the canonical storage format. */
(function (global) {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const safeUrl = value => { try { const u = new URL(value); return ['https:','http:'].includes(u.protocol) ? u.href : ''; } catch { return ''; } };
  const instances = new WeakMap();
  const workspaces = new Set();
  global.addEventListener('beforeunload', event => { if ([...workspaces].some(w => w.active() && w.pending())) { event.preventDefault(); event.returnValue = ''; } });
  const configs = {
    noticias: {name:'Notícia', audience:'Público — site institucional', date:'data_noticia', link: ref => '/noticia.html?ref=' + encodeURIComponent(ref)},
    informes: {name:'Informe', audience:'Restrito aos filiados autenticados', date:'data_informe', link: ref => '/area-filiado/informes/' + encodeURIComponent(ref)}
  };
  function mount(root, kind) {
    const cfg = configs[kind];
    if (!cfg) return;
    const previous = instances.get(root);
    if (previous?.active()) return previous.refresh();
    for (const item of workspaces) if (!item.active()) workspaces.delete(item);
    const api = '/api/' + kind;
    let record = null, dirty = false, busy = false, timer, blockedCreate = false;
    let revision = 0, generation = 0, records = [];
    root.innerHTML = `<section class="ui-card" data-editorial-r3>
      <h2>${cfg.name === 'Notícia' ? 'Notícias do site' : 'Informes internos'}</h2>
      <p>${cfg.audience}</p>
      <button type="button" class="ui-button ui-button-secondary" data-new>+ Novo rascunho</button>
      <p role="status" data-list-status></p><div data-editor></div><div data-list></div>
      <button type="button" class="ui-button ui-button-outline" data-refresh>Atualizar lista</button>
    </section>`;
    const panel = root.querySelector('[data-editorial-r3]');
    const active = () => panel.isConnected && root.contains(panel);
    const $ = selector => panel.querySelector(selector);
    const listStatus = msg => { $('[data-list-status]').textContent = msg; };
    async function req(path, options) {
      const r = await global.Api.apiFetch(path, options);
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(data.message || data.error || 'Não foi possível concluir a operação.');
      return data;
    }
    async function refresh() {
      const gen = ++generation;
      try {
        const data = await req(api);
        if (!active() || generation !== gen) return;
        if (!Array.isArray(data)) throw Error('Resposta editorial inesperada.');
        records = data;
        const list = $('[data-list]');
        list.innerHTML = ['Rascunhos','Publicados','Arquivados'].map((group, i) => {
          const items = records.filter(n => i === 0 ? n.status === 'RASCUNHO' : i === 1 ? n.status === 'PUBLICADA' && n.status_editorial === 'ATUAL' : n.status === 'PUBLICADA' && n.status_editorial === 'ARQUIVADA');
          return `<h3>${group} (${items.length})</h3><div style="display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(min(240px,100%),1fr));">${items.map(n => `<article class="section-box" style="padding:14px;overflow-wrap:anywhere"><strong>${esc(n.titulo)}</strong><p>${esc(n.subtitulo || '')}</p>
            ${n.is_editable && n.status_editorial === 'ATUAL' ? `<button type="button" class="ui-button ui-button-outline" data-edit="${esc(n.id)}">Editar</button>` : ''}
            ${n.status === 'PUBLICADA' && n.public_ref ? `<a href="${esc(cfg.link(n.public_ref))}" target="_blank" rel="noopener noreferrer">Visualizar publicado</a>` : ''}
            </article>`).join('') || '<p>Nenhum conteúdo.</p>'}</div>`;
        }).join('');
        list.querySelectorAll('[data-edit]').forEach(btn => btn.onclick = () => open(btn.dataset.edit));
        listStatus('');
      } catch (e) { if (active()) listStatus(e.message); }
    }
    function mayLeave() { return !busy && (!dirty || global.confirm('Há alterações não salvas. Deseja descartá-las?')); }
    function status(msg) { const node = $('[data-save-status]'); if (node) node.textContent = msg; }
    function payload() {
      return {titulo:$('[name=titulo]').value.trim(), subtitulo:$('[name=subtitulo]').value, conteudo:$('[name=conteudo]').value,
        ... (kind === 'noticias' ? {capa_url:$('[name=capa_url]').value.trim()} : {}),
        [cfg.date]:$('[name=data]').value ? (kind === 'noticias' ? (String(record?.[cfg.date] || '').slice(0,10) === $('[name=data]').value ? record[cfg.date] : $('[name=data]').value+'T12:00:00-03:00') : $('[name=data]').value) : null};
    }
    function renderPreview() {
      const node = $('[data-preview]');
      if (!node) return;
      if (global.InformesRenderer?.mountRenderedMarkdown) global.InformesRenderer.mountRenderedMarkdown(node,$('[name=conteudo]').value);
      else node.textContent = $('[name=conteudo]').value;
    }
    function changed() {
      dirty = true; revision++; renderPreview(); clearTimeout(timer);
      if (record?.status === 'RASCUNHO') {
        status('Alterações pendentes…');
        timer = setTimeout(() => { if (dirty && !busy && active()) save(true); }, 1200);
      } else status('Alterações não salvas.');
    }
    function lock(value) {
      busy = value;
      panel.querySelectorAll('button,input,textarea').forEach(b => { b.disabled = value; });
    }
    async function save(auto = false) {
      if (!active() || busy || blockedCreate || (auto && record?.status !== 'RASCUNHO')) return false;
      clearTimeout(timer);
      const data = payload();
      if (!data.titulo || !data.conteudo.trim()) { status('Preencha título e conteúdo para salvar.'); return false; }
      if (data.capa_url && !safeUrl(data.capa_url)) { status('Use um endereço de capa HTTP ou HTTPS.'); return false; }
      if (record?.status === 'PUBLICADA' && !global.confirm('Atualizar o texto publicado agora?')) return false;
      const wasNew = !record?.id;
      const version = revision;
      lock(true); status('Salvando…');
      try {
        const saved = await req(wasNew ? api : api+'/'+encodeURIComponent(record.id), {method:wasNew?'POST':'PUT',body:wasNew?data:{...data,expected_status:record.status}});
        if (!saved.id || saved.status !== (wasNew ? 'RASCUNHO' : record.status) || (!wasNew && saved.id !== record.id)) throw Error('Resposta não confirmada. Confira a lista.');
        record = {...record,...saved}; renderMedia(); dirty = revision !== version;
        status('Salvo no servidor.');
        $('[data-publish]').hidden = record.status !== 'RASCUNHO';
        $('[data-archive]').hidden = record.status !== 'PUBLICADA';
        await refresh();
        return true;
      } catch (e) {
        if (wasNew) blockedCreate = true;
        status(e.message + (wasNew ? ' Confira a lista antes de iniciar outro rascunho; o envio pode ter sido recebido.' : ' Suas alterações continuam na edição.'));
        return false;
      } finally { lock(false); }
    }
    function renderMedia() {
      const area = $('[data-media]');
      if (!area) return;
      const items = record?.midias || [];
      area.innerHTML = items.map(m => {
        const url = safeUrl(m.url);
        if (!url) return '';
        const image = m.tipo === 'IMAGEM';
        return `<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          ${image ? `<img alt="" src="${esc(url)}" style="width:84px;height:64px;object-fit:cover">` : `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">Vídeo</a>`}
          ${image ? `<button type="button" class="ui-button ui-button-outline" data-cover="${esc(m.id)}">Definir capa</button>` : ''}
          <button type="button" class="ui-button ui-button-outline" data-remove="${esc(m.id)}">Remover</button>
        </div>`;
      }).join('') || '<p>Nenhuma mídia anexada.</p>';
      area.querySelectorAll('[data-remove]').forEach(btn => btn.onclick = async () => {
        if (busy || !record?.id || !global.confirm('Remover esta mídia do conteúdo?')) return;
        const media = items.find(m => String(m.id) === btn.dataset.remove);
        if (!media) return;
        lock(true);
        try {
          await req(api+'/midias/'+encodeURIComponent(media.id),{method:'DELETE'});
          record.midias = items.filter(m=>m.id!==media.id); renderMedia(); status('Mídia removida.');
        } catch(e){status(e.message);}
        finally{lock(false);}
      });
      area.querySelectorAll('[data-cover]').forEach(btn => btn.onclick = async () => {
        if (busy || !record?.id) return;
        const media = items.find(m => String(m.id) === btn.dataset.cover);
        if (!media) return;
        if (kind === 'noticias') { $('[name=capa_url]').value = media.url; changed(); return; }
        if (record.status === 'PUBLICADA' && !global.confirm('Alterar a capa publicada agora?')) return;
        lock(true);
        try { await req(api+'/'+encodeURIComponent(record.id)+'/capa',{method:'PUT',body:{coverMediaId:media.id}}); status('Capa definida.'); }
        catch(e){status(e.message);}
        finally{lock(false);}
      });
    }
    async function upload(file) {
      if (!file || busy || !active()) return;
      if (!/^(image|video)\//.test(file.type)) { status('Selecione imagem ou vídeo.'); return; }
      if ((!record?.id || (dirty && record.status === 'RASCUNHO')) && !(await save())) return;
      if (record.status === 'PUBLICADA' && !global.confirm('Adicionar mídia ao conteúdo publicado agora?')) return;
      const id = record.id;
      lock(true); status('Enviando mídia…');
      try {
        const fd = new FormData(); fd.append('file',file); fd.append('tipo',file.type.startsWith('video/')?'VIDEO':'IMAGEM');
        const media = await req(api+'/'+encodeURIComponent(id)+'/midias',{method:'POST',body:fd});
        if (!media.id || !safeUrl(media.url)) throw Error('Envio não confirmado; confira a galeria.');
        record.midias = [...(record.midias || []),media]; renderMedia(); status('Mídia anexada.');
      } catch(e){status(e.message);}
      finally{lock(false);}
    }
    async function transition(action) {
      if (busy || !record?.id || dirty) { status('Salve as alterações antes de continuar.'); return; }
      const text = action === 'publicar' ? 'Publicar este rascunho? A publicação atual anterior irá para o acervo, sem alterar outros rascunhos.' : 'Arquivar a publicação atual? Ela permanecerá no acervo.';
      if (!global.confirm(text)) return;
      lock(true);
      try { await req(api+'/'+encodeURIComponent(record.id)+'/'+action,{method:'POST'}); close(); await refresh(); listStatus('Operação concluída.'); }
      catch(e){status(e.message+' Confira a lista antes de repetir.');}
      finally{lock(false);}
    }
    function close() { clearTimeout(timer); record=null; dirty=false; blockedCreate=false; $('[data-editor]').replaceChildren(); }
    async function open(id) {
      if (!mayLeave()) return;
      close(); lock(true);
      try {
        record = id ? await req(api+'/'+encodeURIComponent(id)) : null;
        if (id && (!record?.is_editable || record.status_editorial !== 'ATUAL')) throw Error('Conteúdo não editável.');
        const n = record || {};
        $('[data-editor]').innerHTML = `<div class="section-box" style="margin:16px 0;padding:16px;display:grid;gap:12px">
          <h3>${n.status === 'PUBLICADA' ? 'Editar publicado' : 'Editar rascunho'}</h3>
          <label>Título<input class="ui-input" name="titulo" maxlength="255" value="${esc(n.titulo)}"></label>
          <label>Subtítulo<input class="ui-input" name="subtitulo" maxlength="255" value="${esc(n.subtitulo)}"></label>
          <label>Data<input class="ui-input" name="data" type="date" value="${esc(String(n[cfg.date]||'').slice(0,10))}"></label>
          <div style="display:flex;gap:6px;flex-wrap:wrap" aria-label="Formatação">
            <button type="button" data-format="bold" class="ui-button ui-button-outline">Negrito</button>
            <button type="button" data-format="italic" class="ui-button ui-button-outline">Itálico</button>
            <button type="button" data-format="heading" class="ui-button ui-button-outline">Título</button>
            <button type="button" data-format="list" class="ui-button ui-button-outline">Lista</button>
            <button type="button" data-format="link" class="ui-button ui-button-outline">Link</button>
          </div>
          <label>Texto<textarea class="ui-textarea" name="conteudo" rows="9">${esc(n.conteudo)}</textarea></label>
          <div style="display:flex;gap:8px;flex-wrap:wrap"><strong>Prévia formatada</strong><button type="button" data-device="desktop" class="ui-button ui-button-outline">Computador</button><button type="button" data-device="mobile" class="ui-button ui-button-outline">Celular</button></div><div class="markdown-body" data-preview style="border:1px solid #dbe3ed;padding:12px;overflow-wrap:anywhere"></div>
          ${kind === 'noticias' ? `<label>Endereço da capa<input class="ui-input" name="capa_url" value="${esc(n.capa_url)}"></label>` : ''}
          <label>Adicionar imagem ou vídeo<input type="file" data-upload accept="image/*,video/*"></label><div data-media></div>
          <p>Salve o primeiro rascunho. Depois, as alterações do rascunho são salvas automaticamente. Alterações em publicados exigem confirmação.</p>
          <div style="display:flex;flex-wrap:wrap;gap:8px">
            <button class="ui-button ui-button-secondary" type="button" data-save>${n.status === 'PUBLICADA' ? 'Atualizar publicado' : 'Salvar rascunho'}</button>
            <button class="ui-button ui-button-outline" type="button" data-publish ${n.status !== 'RASCUNHO' ? 'hidden' : ''}>Publicar</button>
            <button class="ui-button ui-button-outline" type="button" data-archive ${n.status !== 'PUBLICADA' ? 'hidden' : ''}>Arquivar</button>
            <button class="ui-button ui-button-outline" type="button" data-close>Fechar editor</button>
          </div>
          <p role="status" aria-live="polite" data-save-status></p>
        </div>`;
        $('[data-editor]').oninput = event => { if (event.target.matches('textarea,input:not([type=file])')) changed(); };
        $('[data-upload]').onchange = event => upload(event.target.files?.[0]);
        renderMedia();
        $('[data-save]').onclick = () => save();
        $('[data-publish]').onclick = () => transition('publicar');
        $('[data-archive]').onclick = () => transition('arquivar');
        $('[data-close]').onclick = () => { if (mayLeave()) close(); };
        panel.querySelectorAll('[data-format]').forEach(btn => btn.onclick = () => {
          const el = $('[name=conteudo]'), start=el.selectionStart,end=el.selectionEnd;
          const selected=el.value.slice(start,end) || 'texto';
          let out;
          if (btn.dataset.format==='link') { const u=safeUrl(global.prompt('Endereço do link (HTTP/HTTPS):')||''); if (!u) return; out='['+selected+']('+u.replace(/[()]/g, c=>encodeURIComponent(c))+')'; }
          else if(btn.dataset.format==='bold') out='**'+selected+'**';
          else if(btn.dataset.format==='italic') out='*'+selected+'*';
          else if(btn.dataset.format==='heading') out='\n## '+selected+'\n';
          else out='\n- '+selected+'\n';
          el.setRangeText(out,start,end,'end'); el.focus(); changed();
        });
        panel.querySelectorAll('[data-device]').forEach(btn=>btn.onclick=()=>{ $('[data-preview]').style.maxWidth=btn.dataset.device==='mobile'?'375px':'none'; });
        renderPreview();
      } catch(e) { listStatus(e.message); close(); }
      finally { lock(false); }
    }
    $('[data-new]').onclick = () => open(null);
    $('[data-refresh]').onclick = refresh;
    const workspace={active,refresh,pending:()=>busy||dirty,mayLeave,close};
    instances.set(root,workspace); workspaces.add(workspace);
    return refresh();
  }
  global.EditorialR3 = {mount, canLeave:()=>{const active=[...workspaces].filter(w=>w.active()); if(!active.every(w=>w.mayLeave())) return false; active.forEach(w=>w.close()); return true;}};
})(window);
