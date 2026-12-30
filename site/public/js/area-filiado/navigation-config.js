(function (global) {
  if (global.AreaFiliadoNavigation) return;

  const modules = global.AreaFiliadoContentModules || {};
  const informesModule = modules.INFORMES || { label: 'Informes', emoji: '📢' };
  const aniversariosModule = modules.ANIVERSARIOS || { label: 'Aniversários', emoji: '🎂' };

  const SECTION_META = {
    principal: { label: 'Área do Filiado', icon: '🏠' },
    servicos: { label: 'Serviços e Participação', icon: '🧩' },
    gestao: { label: 'Gestão', icon: '🛠️' },
  };

  const NAVIGATION_ITEMS = [
    { id: 'nav-home', target: 'sec-home', label: 'Página Inicial', icon: '🏠', order: 10, section: 'principal' },
    { id: 'nav-comprovante', target: 'sec-comprovante', label: 'Gerar comprovante de filiação', icon: '📄', order: 15, section: 'principal' },
    { id: 'nav-meus-dados', target: 'sec-meus-dados', label: 'Meus Dados', icon: '👤', order: 20, section: 'principal' },
    { id: 'nav-filiados', target: 'sec-filiados', label: 'Filiados', icon: '👥', order: 30, section: 'principal', visible: ({ isComunicador }) => !isComunicador },
    { id: 'nav-informes', target: 'sec-informes', label: informesModule.label, icon: informesModule.emoji, order: 40, section: 'principal' },
    { id: 'nav-aniversarios', target: 'sec-aniversarios', label: aniversariosModule.label, icon: aniversariosModule.emoji, order: 45, section: 'principal' },
    { id: 'nav-publicacoes', target: 'sec-publicacoes', label: 'Publicações', icon: '📚', order: 50, section: 'principal', visible: ({ isComunicador }) => !isComunicador },
    { id: 'nav-convenios', target: 'sec-convenios', label: 'Convênios', icon: '🤝', order: 60, section: 'principal' },
    { id: 'nav-estatuto', target: 'sec-estatuto', label: 'Estatuto', icon: '📜', order: 70, section: 'principal' },
    { id: 'nav-seguranca', target: 'sec-seguranca', label: 'Segurança', icon: '🔒', order: 80, section: 'principal' },
    { id: 'nav-ressarcimento', target: 'sec-ressarcimento', label: 'Ressarcimento', icon: '💸', order: 90, section: 'servicos' },
    { id: 'nav-assembleias', target: 'sec-assembleias', label: 'Assembleias e Votações', icon: '🗳️', order: 100, section: 'servicos', visible: ({ isComunicador }) => !isComunicador },
    { id: 'nav-enquetes', target: 'sec-enquetes', label: 'Enquetes', icon: '🗨️', order: 110, section: 'servicos', visible: ({ isComunicador }) => !isComunicador },
    { id: 'nav-jogos', target: 'sec-jogos', label: 'Jogos 2026', icon: '🏆', order: 120, section: 'servicos', visible: ({ perfil, isComunicador }) => !isComunicador && ['ADMIN', 'DIRETORIA', 'FUNCIONARIO', 'ORGANIZADOR'].includes(perfil) },
    { id: 'nav-repasse', target: 'sec-repasse', label: 'Repasse', icon: '💱', order: 130, section: 'servicos' },
    { id: 'nav-relatorios', target: 'sec-relatorios', label: 'Relatórios', icon: '📊', order: 140, section: 'gestao', visible: ({ hasPerm }) => hasPerm('RELATORIOS_VER') },
    { id: 'nav-estatisticas', target: 'sec-estatisticas', label: 'Estatísticas', icon: '📈', order: 150, section: 'gestao', visible: ({ hasPerm }) => hasPerm('RELATORIOS_VER') },
    { id: 'nav-consulta-processual', target: 'sec-consulta-processual', label: 'Consulta Processual', icon: '⚖️', order: 160, section: 'gestao', visible: ({ isComunicador }) => !isComunicador },
    { id: 'nav-notificacoes', target: 'sec-notificacoes', label: 'Notificações', icon: '📢', order: 170, section: 'gestao', visible: ({ hasPerm }) => hasPerm('PUSH_GERENCIAR') },
    { id: 'nav-novo-filiado', target: null, label: 'Novo Filiado', icon: '➕', order: 180, section: 'gestao', controls: 'sec-filiados', visible: ({ isComunicador, hasPerm }) => !isComunicador && hasPerm('CREATE_FILIADO') },
    { id: 'nav-cms', target: 'sec-cms', label: 'Central de Comunicação', icon: '🌐', order: 12, section: 'principal', visible: ({ hasPerm }) => hasPerm('EDIT_CONTENT') },
    { id: 'nav-diagnostico', target: 'sec-diagnostico', label: 'Diagnóstico', icon: '🛠️', order: 200, section: 'gestao', visible: ({ hasPerm }) => hasPerm('PUSH_GERENCIAR') },
  ];

  function buildContext(info = {}) {
    const perfil = (info.perfil_acesso || info.perfil || 'FILIADO').toUpperCase();
    const perms = Array.isArray(info.permissions) ? info.permissions : [];
    const hasPerm = (perm) => perms.includes('*') || perms.includes(perm);
    return { perfil, isComunicador: perfil === 'COMUNICADOR', hasPerm };
  }

  const COMMUNICATOR_ITEMS = new Set(['nav-cms', 'nav-informes', 'nav-meus-dados', 'nav-seguranca']);

  function getVisibleNavigationItems(info = {}) {
    const context = buildContext(info);
    return NAVIGATION_ITEMS
      .filter((item) => !context.isComunicador || COMMUNICATOR_ITEMS.has(item.id))
      .filter((item) => !context.isComunicador || item.id !== 'nav-informes' || context.hasPerm('NOTICIAS_GERENCIAR'))
      .filter((item) => (typeof item.visible === 'function' ? item.visible(context) : true))
      .sort((a, b) => a.order - b.order);
  }

  function getInitialNavigationId(info = {}, { informeRefPath = null } = {}) {
    const context = buildContext(info);
    if (!context.isComunicador) return null;
    const ids = new Set(getVisibleNavigationItems(info).map(item => item.id));
    if (informeRefPath && ids.has('nav-informes')) return 'nav-informes';
    if (ids.has('nav-cms')) return 'nav-cms';
    return 'nav-meus-dados';
  }

  function renderSidebarNav(container) {
    if (!container) return;

    const grouped = NAVIGATION_ITEMS
      .sort((a, b) => a.order - b.order)
      .reduce((acc, item) => {
        const section = item.section || 'principal';
        if (!acc[section]) acc[section] = [];
        acc[section].push(item);
        return acc;
      }, {});

    const sectionOrder = Object.keys(SECTION_META).filter((section) => grouped[section]);

    container.innerHTML = sectionOrder
      .map((section) => {
        const meta = SECTION_META[section] || { label: section, icon: '•' };
        const itemsHtml = grouped[section].map((item) => {
        const isActive = item.id === 'nav-home';
        const isHighlight = item.id === 'nav-novo-filiado' || item.id === 'nav-comprovante';
        const controls = item.controls || item.target || 'sec-home';
        const targetAttr = item.target ? ` data-target="${item.target}"` : '';
        const classes = ['af-nav-item'];
        if (isActive) classes.push('active');
        if (isHighlight) classes.push('pulse-highlight');

        return `<button class="${classes.join(' ')}"${targetAttr} id="${item.id}" role="tab" aria-selected="${isActive ? 'true' : 'false'}" aria-controls="${controls}"><span aria-hidden="true">${item.icon}</span> ${item.label}</button>`;
      }).join('');

        return `<div class="af-nav-section" data-section="${section}"><div class="af-nav-section-title" role="presentation"><span aria-hidden="true">${meta.icon}</span> ${meta.label}</div>${itemsHtml}</div>`;
      })
      .join('');
  }

  function syncVisibility(info = {}) {
    const context = buildContext(info);
    const visible = new Set(getVisibleNavigationItems(info).map((item) => item.id));
    NAVIGATION_ITEMS.forEach((item) => {
      const el = document.getElementById(item.id);
      if (!el) return;
      el.style.display = visible.has(item.id) ? 'flex' : 'none';
      if (item.id === 'nav-meus-dados' || item.id === 'nav-informes') {
        const label = context.isComunicador
          ? (item.id === 'nav-meus-dados' ? 'Minha conta' : 'Informes internos')
          : item.label;
        el.innerHTML = `<span aria-hidden="true">${item.icon}</span> ${label}`;
      }
    });

    const sectionEls = document.querySelectorAll('.af-nav-section');
    sectionEls.forEach((sectionEl) => {
      const hasVisibleButtons = Array.from(sectionEl.querySelectorAll('.af-nav-item'))
        .some((btn) => btn.style.display !== 'none');
      sectionEl.style.display = hasVisibleButtons ? 'block' : 'none';
      if (sectionEl.dataset.section === 'principal') {
        const title = sectionEl.querySelector('.af-nav-section-title');
        if (title) title.textContent = context.isComunicador ? 'Comunicação e conta' : '🏠 Área do Filiado';
      }
    });
  }

  const api = { NAVIGATION_ITEMS, getVisibleNavigationItems, getInitialNavigationId, renderSidebarNav, syncVisibility };
  global.AreaFiliadoNavigation = api;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
