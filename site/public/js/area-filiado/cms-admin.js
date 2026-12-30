(function (global) {
  if (global.CMSAdmin) return;

  function editorialCapabilities(info = {}) {
    const perms = Array.isArray(info.permissions) ? info.permissions : [];
    return {
      content: perms.includes('*') || perms.includes('EDIT_CONTENT'),
      news: perms.includes('*') || perms.includes('NOTICIAS_GERENCIAR'),
    };
  }

  const CMSAdmin = {
    page: 'dashboard',
    capabilities: { content: false, news: false },

    async init(perfil, info = global.Utils?.obterUserInfo() || {}) {
      const container = document.getElementById('sec-cms');
      if (!container) return;
      this.capabilities = editorialCapabilities(info);
      if (!this.capabilities.content) {
        container.textContent = 'Você não tem permissão para acessar a Central de Comunicação.';
        return;
      }
      this.page = 'dashboard';
      container.innerHTML = `
        <div class="ui-card">
          <div class="af-standard-header">
            <h2>Central de Comunicação</h2>
            <p class="section-subtitle">Gerencie os conteúdos do SINPRF-ES em um só lugar.</p>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:22px;" aria-label="Navegação editorial">
            <button type="button" id="cms-page-dashboard" class="ui-button ui-button-secondary">Visão geral</button>
            ${this.capabilities.news ? '<button type="button" id="cms-page-home" class="ui-button ui-button-outline">Notícias</button>' : ''}
            <button type="button" id="cms-page-convenios" class="ui-button ui-button-outline">Convênios</button>
            ${this.capabilities.news ? '<button type="button" id="cms-open-informes" class="ui-button ui-button-outline">Informes internos</button>' : ''}
            <button type="button" id="cms-page-media" class="ui-button ui-button-outline">Mídias</button>
          </div>
          <div id="cms-dashboard-admin"></div>
          <div id="cms-home-admin" hidden></div>
          <div id="cms-convenios-admin" hidden></div>
          <div id="cms-media-admin" hidden></div>
        </div>
      `;
      for (const page of ['dashboard', 'home', 'convenios', 'media']) {
        const btn = document.getElementById('cms-page-' + page);
        if (btn) btn.onclick = () => this.showPage(page, perfil);
      }
      const informes = document.getElementById('cms-open-informes');
      if (informes) informes.onclick = () => this.openNavigation('nav-informes');
      await this.showPage('dashboard', perfil);
    },

    openNavigation(id) {
      const btn = document.getElementById(id);
      if (btn && btn.style.display !== 'none') btn.click();
    },

    renderDashboard(perfil, mediaOnly = false) {
      const panel = document.getElementById(mediaOnly ? 'cms-media-admin' : 'cms-dashboard-admin');
      if (!panel) return;
      const cards = [];
      if (this.capabilities.news) {
        cards.push({ title: mediaOnly ? 'Imagens e vídeos de notícias' : 'Notícias do site', note: mediaOnly ? 'Abra a notícia que deseja editar para gerenciar sua mídia.' : 'Crie e edite notícias destinadas ao site público.', icon: '📰', action: () => this.showPage('home', perfil) });
        cards.push({ title: mediaOnly ? 'Mídias de informes' : 'Informes internos', note: mediaOnly ? 'Abra o informe para incluir imagens e vídeos.' : 'Comunicados destinados aos filiados.', icon: '📢', action: () => this.openNavigation('nav-informes') });
      }
      cards.push({ title: mediaOnly ? 'Imagens de convênios' : 'Convênios', note: mediaOnly ? 'Envie a imagem ou vídeo diretamente na edição do convênio.' : 'Cadastre, publique e atualize cada parceria individualmente.', icon: '🤝', action: () => this.showPage('convenios', perfil) });
      if (!mediaOnly) {
        cards.push({ title: 'Mídias', note: 'Escolha onde deseja incluir ou alterar imagens e vídeos.', icon: '🖼️', action: () => this.showPage('media', perfil) });
        cards.push({ title: 'Minha conta', note: 'Consulte e atualize seus dados pessoais.', icon: '👤', action: () => this.openNavigation('nav-meus-dados') });
        cards.push({ title: 'Segurança da conta', note: 'Gerencie a proteção do seu acesso.', icon: '🔒', action: () => this.openNavigation('nav-seguranca') });
      }
      panel.replaceChildren();
      if (mediaOnly) {
        const note = document.createElement('p');
        note.textContent = 'As mídias são vinculadas ao conteúdo de origem. Escolha o tipo de conteúdo para editar seus arquivos.';
        panel.appendChild(note);
      }
      const grid = document.createElement('div');
      grid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(min(245px,100%),1fr));gap:16px;';
      cards.forEach(card => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'ui-button ui-button-outline';
        button.style.cssText = 'display:flex;flex-direction:column;align-items:flex-start;justify-content:flex-start;gap:10px;text-align:left;white-space:normal;min-height:140px;padding:20px;width:100%;max-width:none;border-radius:12px;';
        const icon = document.createElement('span'); icon.textContent = card.icon; icon.setAttribute('aria-hidden','true'); icon.style.fontSize = '1.7rem';
        const title = document.createElement('strong'); title.textContent = card.title; title.style.fontSize = '1.05rem';
        const desc = document.createElement('span'); desc.textContent = card.note; desc.style.cssText = 'font-weight:normal;line-height:1.45;color:var(--ui-text-muted,#475467);';
        button.append(icon, title, desc);
        button.onclick = card.action;
        grid.appendChild(button);
      });
      panel.appendChild(grid);
    },

    async showPage(page, perfil) {
      if (!this.capabilities.content || !['dashboard', 'home', 'convenios', 'media'].includes(page)) return;
      if (page === 'home' && !this.capabilities.news) return;
      if (this.page === 'home' && page !== 'home' && global.EditorialR3 && !global.EditorialR3.canLeave()) return;
      if (this.page === 'convenios') {
        if (!global.CMSConveniosAdmin?.canLeave()) return;
        global.CMSConveniosAdmin.dirty = false;
      }
      this.page = page;
      for (const id of ['dashboard', 'home', 'convenios', 'media']) {
        const panel = document.getElementById('cms-' + id + '-admin');
        const btn = document.getElementById('cms-page-' + id);
        if (panel) panel.hidden = page !== id;
        if (btn) {
          btn.className = 'ui-button ' + (page === id ? 'ui-button-secondary' : 'ui-button-outline');
          btn.setAttribute('aria-pressed', String(page === id));
        }
      }
      if (page === 'dashboard' || page === 'media') {
        this.renderDashboard(perfil, page === 'media');
      } else if (page === 'home') {
        await global.NoticiasAdmin?.inicializarNoticias(perfil, {
          containerId: 'cms-home-admin',
          titulo: '📰 Notícias do site',
          subtitulo: 'Notícias públicas do SINPRF-ES. Crie rascunhos e publique quando estiverem prontos.',
          esconderCardExterno: true,
        });
      } else {
        const conveniosEl = document.getElementById('cms-convenios-admin');
        if (!conveniosEl) return;
        conveniosEl.innerHTML = `
          <div style="display:flex; flex-direction:column; gap:16px;">
            <p style="margin:0; color:#475467;">Gerencie cada convênio individualmente. Somente a ação de publicação o torna visível no site.</p>
            <div id="cms-blocks-admin" style="display:flex; flex-direction:column; gap:20px;"><p>Carregando convênios...</p></div>
          </div>
        `;
        await global.CMSConveniosAdmin?.loadBlocks('convenios');
      }
    },
    editorialCapabilities,
  };

  global.CMSAdmin = CMSAdmin;
})(window);

(function (global) {
  if (global.CMSConveniosAdmin) return;

  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
  const httpUrl = value => {
    if (!value) return '';
    try {
      const parsed = new URL(value);
      return ['http:', 'https:'].includes(parsed.protocol) ? parsed.href : '';
    } catch { return ''; }
  };
  const sort = blocks => [...blocks].sort((a, b) =>
    (Number(a.ordenacao) || 0) - (Number(b.ordenacao) || 0) || Number(a.id) - Number(b.id));
  const message = (block, action) => action === 'publish'
    ? 'Convênio publicado no site.'
    : action === 'hide' ? 'Convênio retirado do site.'
      : block.is_active ? 'Alterações publicadas no site.' : 'Rascunho salvo. Ainda não aparece no site.';

  global.CMSConveniosAdmin = {
    blocks: [], selected: null, dirty: false, busy: false,
    canLeave() {
      return !this.busy && (!this.dirty || global.confirm('Descartar as alterações que ainda não foram salvas?'));
    },

    async loadBlocks() {
      const container = document.getElementById('cms-blocks-admin');
      if (!container) return;
      this.selected = null;
      this.dirty = false;
      container.innerHTML = '<p>Carregando convênios...</p>';
      try {
        const res = await global.Api.apiFetch('/api/content-blocks?page=convenios&includeInactive=true');
        if (!res?.ok) throw new Error(res?.status === 403 ? 'Acesso não autorizado.' : 'Não foi possível carregar os convênios.');
        const blocks = await res.json();
        if (!Array.isArray(blocks)) throw new Error('Resposta inesperada.');
        this.blocks = blocks;
        if (container !== document.getElementById('cms-blocks-admin')) return;
        this.renderBlocks();
      } catch (err) {
        container.textContent = err.message || 'Não foi possível carregar os convênios.';
      }
    },

    renderBlocks(status = '') {
      const container = document.getElementById('cms-blocks-admin');
      if (!container) return;
      const blocks = sort(this.blocks);
      container.innerHTML = `
        <div style="display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap;">
          <h3 style="margin:0;">Convênios (${blocks.length})</h3>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <a class="btn btn-outline btn-sm" href="/convenios.html" target="_blank" rel="noopener noreferrer">Ver convênios no site</a>
            <button type="button" class="btn btn-primary btn-sm" id="cms-new">+ Novo convênio</button>
          </div>
        </div>
        <p id="cms-feedback" role="status" style="margin:0;color:#17633c;">${esc(status)}</p>
        <div id="cms-editor"></div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(230px,100%),1fr));gap:14px;">
          ${blocks.map(block => {
            const url = esc(httpUrl(block.media_url));
            const active = block.is_active === true;
            return `<article class="section-box" style="background:#fff;padding:14px;display:flex;flex-direction:column;gap:10px;min-width:0;">
              <div style="height:128px;background:#f1f5f9;border-radius:8px;display:flex;align-items:center;justify-content:center;overflow:hidden;">
                ${url && block.media_type !== 'video' ? `<img alt="" src="${url}" style="width:100%;height:100%;object-fit:contain;" loading="lazy">` : block.media_type === 'video' && url ? 'Vídeo' : 'Sem imagem'}
              </div>
              <span style="align-self:flex-start;border-radius:20px;padding:4px 10px;font-size:.8rem;background:${active ? '#dcfce7' : '#f1f5f9'};color:${active ? '#166534' : '#475569'};">${active ? 'Publicado no site' : 'Não publicado'}</span>
              <h4 style="margin:0;overflow-wrap:anywhere;">${esc(block.title || 'Convênio sem nome')}</h4>
              <small>Posição ${esc(block.ordenacao)}</small>
              <button type="button" class="btn btn-outline btn-sm" data-cms-edit="${esc(block.id)}">Editar convênio</button>
            </article>`;
          }).join('')}
        </div>${blocks.length ? '' : '<p>Nenhum convênio cadastrado.</p>'}`;
      container.querySelector('#cms-new').onclick = () => this.openEditor(null);
      container.querySelectorAll('[data-cms-edit]').forEach(button => {
        button.onclick = () => this.openEditor(button.dataset.cmsEdit);
      });
    },

    openEditor(id) {
      if (!this.canLeave()) return;
      const block = id == null ? null : this.blocks.find(b => String(b.id) === String(id));
      if (id != null && !block) return;
      this.selected = block;
      this.dirty = false;
      const editor = document.getElementById('cms-editor');
      if (!editor) return;
      const current = block || {};
      const active = current.is_active === true;
      const order = current.ordenacao ?? (Math.max(0, ...this.blocks.map(b => Number(b.ordenacao) || 0)) + 1);
      editor.innerHTML = `
        <form id="cms-convenio-form" class="section-box" style="background:#fff;padding:20px;display:grid;gap:14px;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
            <h3 style="margin:0;">${block ? 'Editar convênio' : 'Novo convênio'}</h3>
            <button type="button" class="btn btn-outline btn-sm" id="cms-cancel">Fechar</button>
          </div>
          <p style="margin:0;color:#475569;">${active ? 'Publicado. Atualizar no site torna as alterações públicas imediatamente.' : 'Não publicado. Salve um rascunho ou publique quando estiver pronto.'}</p>
          <div class="field-group"><label for="cms-title">Nome do conveniado</label><input class="ui-input" id="cms-title" maxlength="120" required value="${esc(current.title)}"></div>
          <div class="field-group"><label for="cms-body">Descrição e benefícios</label><textarea class="ui-textarea" id="cms-body" rows="5" maxlength="5000">${esc(current.body)}</textarea></div>
          <div class="field-group"><label for="cms-type">Imagem ou vídeo</label><select class="ui-select" id="cms-type"><option value="image">Imagem</option><option value="video"${current.media_type === 'video' ? ' selected' : ''}>Vídeo</option></select></div>
          <div class="field-group">
            <label for="cms-media">Endereço da mídia (opcional)</label>
            <input class="ui-input" id="cms-media" maxlength="500" value="${esc(current.media_url)}">
            <input id="cms-upload" type="file" accept="image/*,video/*">
            <div id="cms-media-status" role="status" aria-live="polite"></div>
          </div>
          <div class="field-group"><label for="cms-link">Endereço do botão Saiba mais (opcional)</label><input class="ui-input" id="cms-link" value="${esc(current.link_url)}"></div>
          <div class="field-group"><label for="cms-order">Posição na lista (menor número aparece primeiro)</label><input class="ui-input" id="cms-order" type="number" min="1" max="2147483647" step="1" required value="${esc(order)}"></div>
          <div id="cms-preview" style="background:#f8fafc;border:1px solid #dbe3ed;border-radius:8px;padding:14px;"></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${active ? '<button type="submit" class="btn btn-primary btn-sm" data-action="save">Atualizar no site</button><button type="button" class="btn btn-outline btn-sm" id="cms-hide">Despublicar</button>' : '<button type="submit" class="btn btn-outline btn-sm" data-action="save">Salvar rascunho</button><button type="submit" class="btn btn-primary btn-sm" data-action="publish">Publicar no site</button>'}
          </div>
          <p id="cms-editor-status" role="status" aria-live="polite" style="margin:0;"></p>
        </form>`;
      const form = editor.querySelector('form');
      form.addEventListener('input', () => { this.dirty = true; this.renderPreview(); });
      form.onsubmit = event => {
        event.preventDefault();
        this.save(event.submitter?.dataset.action || 'save');
      };
      editor.querySelector('#cms-cancel').onclick = () => {
        if (!this.canLeave()) return;
        this.selected = null; this.dirty = false; editor.innerHTML = '';
      };
      editor.querySelector('#cms-upload').onchange = event => this.uploadMedia(event.target.files?.[0]);
      const hide = editor.querySelector('#cms-hide');
      if (hide) hide.onclick = () => this.save('hide');
      this.renderPreview();
      editor.scrollIntoView({ behavior: 'smooth', block: 'start' });
      editor.querySelector('#cms-title').focus();
    },

    readForm() {
      const val = id => document.getElementById(id)?.value || '';
      return {
        title: val('cms-title').trim(), body: val('cms-body'), media_type: val('cms-type'),
        media_url: val('cms-media').trim(), link_url: val('cms-link').trim(), ordenacao: Number(val('cms-order')),
      };
    },

    renderPreview() {
      const el = document.getElementById('cms-preview');
      if (!el) return;
      const data = this.readForm(), url = esc(httpUrl(data.media_url));
      el.innerHTML = `<strong>Prévia simplificada</strong><div style="margin-top:10px;">
        ${url && data.media_type === 'image' ? `<img src="${url}" alt="" style="width:100%;max-height:200px;object-fit:contain;">` : url ? '<p>Vídeo selecionado</p>' : ''}
        <h4 style="overflow-wrap:anywhere;">${esc(data.title || 'Nome do conveniado')}</h4>
        <p style="white-space:pre-wrap;overflow-wrap:anywhere;">${esc(data.body)}</p>
        ${httpUrl(data.link_url) ? '<span>Saiba mais</span>' : ''}
      </div>`;
    },

    setBusy(busy) {
      this.busy = busy;
      document.querySelectorAll('#cms-convenio-form button, #cms-convenio-form input, #cms-convenio-form select, #cms-convenio-form textarea, #cms-new, [data-cms-edit], #cms-page-home, #cms-page-convenios').forEach(el => { el.disabled = busy; });
    },

    async uploadMedia(file) {
      if (!file || this.busy) return;
      const status = document.getElementById('cms-media-status');
      this.setBusy(true);
      status.textContent = 'Enviando mídia...';
      try {
        const fd = new FormData();
        fd.append('file', file);
        const res = await global.Api.apiFetch('/api/content-blocks/upload-media', { method: 'POST', body: fd });
        if (!res?.ok) throw new Error('Não foi possível enviar a mídia.');
        const up = await res.json();
        if (!httpUrl(up.url)) throw new Error('Endereço de mídia inválido.');
        document.getElementById('cms-media').value = up.url;
        document.getElementById('cms-type').value = file.type.startsWith('video/') ? 'video' : 'image';
        this.dirty = true;
        this.renderPreview();
        status.textContent = 'Mídia enviada. Salve ou publique o convênio para vincular o arquivo.';
      } catch (err) { status.textContent = err.message; }
      finally { this.setBusy(false); }
    },

    async save(action) {
      if (this.busy) return;
      const selected = this.selected;
      const form = document.getElementById('cms-convenio-form');
      const status = document.getElementById('cms-editor-status');
      if (!form || !status) return;
      if (action === 'hide' && (!selected?.is_active || !global.confirm('Retirar este convênio do site? Alterações não salvas serão descartadas.'))) return;
      const data = action === 'hide' ? { is_active: false } : this.readForm();
      if (action !== 'hide') {
        if (!form.reportValidity() || !data.title) { status.textContent = 'Informe o nome do conveniado.'; return; }
        if (!Number.isInteger(data.ordenacao) || data.ordenacao < 1 || data.ordenacao > 2147483647) { status.textContent = 'Informe uma posição válida.'; return; }
        for (const field of ['media_url', 'link_url']) {
          if (data[field] === (selected?.[field] || '')) continue;
          if (data[field] && !httpUrl(data[field])) { status.textContent = 'Use endereços completos começando com https:// ou http://.'; return; }
          data[field] = httpUrl(data[field]);
        }
        data.is_active = action === 'publish' || selected?.is_active === true;
      }
      if (!selected) data.page = 'convenios';
      this.setBusy(true);
      status.textContent = 'Salvando...';
      try {
        const path = selected ? '/api/content-blocks/' + encodeURIComponent(selected.id) : '/api/content-blocks';
        const res = await global.Api.apiFetch(path, { method: selected ? 'PUT' : 'POST', body: data });
        if (!res?.ok) {
          const error = res ? await res.json().catch(() => ({})) : {};
          throw new Error(error.error || 'Não foi possível salvar.');
        }
        const saved = await res.json();
        if (!saved?.id || saved.page !== 'convenios' || saved.is_active !== data.is_active) throw new Error('Resposta inesperada. Reabra a lista para confirmar o estado antes de repetir.');
        this.blocks = [...this.blocks.filter(b => String(b.id) !== String(saved.id)), saved];
        this.dirty = false;
        this.selected = null;
        this.renderBlocks(message(saved, action));
      } catch (err) {
        status.textContent = err.message + ' Caso a conexão tenha falhado durante o envio, confirme o estado na lista antes de repetir.';
      } finally { this.setBusy(false); }
    },
  };
})(window);
