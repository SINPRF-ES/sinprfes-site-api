/**
 * Orquestrador principal da Página Inicial
 * Carregado como script clássico.
 * Garante a inicialização dos módulos na ordem correta.
 */

(function () {
  console.log("Sistema Página Inicial: Orquestrando inicialização...");

  document.addEventListener("DOMContentLoaded", async () => {
    if (window.Utils?.initNotificationsForensics) {
      window.Utils.initNotificationsForensics();
    }
    // 1. Verificação de Token (Contexto: Filiado)
    const token =
      (window.Utils && window.Utils.obterToken)
        ? window.Utils.obterToken()
        : localStorage.getItem("token");

    if (!token) {
      window.location.href = "/login.html";
      return;
    }

    const { configurarNavegacao, configurarDrawerMobile } = window.Navegacao || {};
    const { renderSidebarNav, syncVisibility, getInitialNavigationId } = window.AreaFiliadoNavigation || {};
    const { inicializarHome } = window.Home || {};
    const { carregarMeusDados } = window.MeusDados || {};
    const { inicializarFiliados, abrirNovoFiliado } = window.FiliadosAdmin || {};
    const { inicializarRessarcimento } = window.Ressarcimento || {};
    const { inicializarJogos } = window.Jogos || {};
    const { inicializarPublicacoes } = window.Publicacoes || {};
    const { inicializarAssembleias } = window.Assembleias || {};
    const { inicializarRepasse } = window.Repasse || {};
    const { inicializarInformes } = window.InformesAdmin || {};
    const { inicializarAniversarios } = window.AniversariosAdmin || {};
    const { inicializarNoticias } = window.NoticiasAdmin || {};
    const { inicializarRelatorios } = window.Relatorios || {};
    const { inicializarEstatisticas } = window.EstatisticasGestao || {};
    const { inicializarConsultaProcessual } = window.ConsultaProcessual || {};
    const { inicializarEnquetes } = window.Enquetes || {};
    const { CMSAdmin } = window || {};
    const { Notificacoes } = window || {};

    // Helper: sempre pegar userInfo mais fresco possível
    function obterUserInfoFresco() {
      // 1) Utils.obterUserInfo (se existir)
      if (window.Utils?.obterUserInfo) {
        const info = window.Utils.obterUserInfo();
        if (info && typeof info === "object") return info;
      }

      // 2) localStorage.userInfo
      try {
        const raw = localStorage.getItem("userInfo");
        if (raw) return JSON.parse(raw);
      } catch (_) {}

      // 3) fallback
      return {};
    }

    let userInfo = obterUserInfoFresco();
    let perfilConfirmado = false;
    let perfil = (userInfo.perfil_acesso || userInfo.perfil || "FILIADO").toUpperCase();
    const informeRefPath = (() => {
      const match = window.location.pathname.match(/^\/area-filiado\/informes\/([^/]+)$/);
      return match ? decodeURIComponent(match[1]) : null;
    })();

    const aniversarioRefPath = (() => {
      const match = window.location.pathname.match(/^\/area-filiado\/aniversarios\/([^/]+)$/);
      return match ? decodeURIComponent(match[1]) : null;
    })();

    function inicializarNotificacoesComPerfil(perfilAtual) {
      if (!Notificacoes) return;
      if (Notificacoes.inicializarNotificacoes) {
        Notificacoes.inicializarNotificacoes({ perfil: perfilAtual });
        return;
      }
      if (Notificacoes.inicializar) {
        Notificacoes.inicializar({ perfil: perfilAtual });
      }
    }

    /**
     * Atualiza visibilidade das abas baseada em permissões (Permissions-First).
     * @param {Object} info - Objeto userInfo com perfil e permissions.
     */
    function atualizarVisibilidadeAbas(info) {
      if (syncVisibility) syncVisibility(info);
    }

    function podeListarFiliados(info) {
      const perms = Array.isArray(info?.permissions) ? info.permissions : [];
      return perms.includes("*") || perms.includes("LIST_FILIADOS");
    }

    console.log("Perfil inicial (Cache):", perfil);
    const sidebarNav = document.getElementById('af-sidebar-nav');
    if (renderSidebarNav) renderSidebarNav(sidebarNav);
    atualizarVisibilidadeAbas(userInfo);
    if (configurarDrawerMobile) configurarDrawerMobile();

    // 2. Configura Navegação Global
    if (configurarNavegacao) {
      configurarNavegacao(async (abaAlvo) => {
        console.log("Navegando para:", abaAlvo);
        const userInfoAtu = obterUserInfoFresco();
        const permsAtu = userInfoAtu.permissions || [];
        const hasPerm = (perm) => permsAtu.includes("*") || permsAtu.includes(perm);

        if (abaAlvo === "sec-home" && inicializarHome) inicializarHome(perfil);
        else if (abaAlvo === "sec-meus-dados" && carregarMeusDados) carregarMeusDados();
        else if (abaAlvo === "sec-filiados" && inicializarFiliados) inicializarFiliados(perfil);
        else if (abaAlvo === "sec-ressarcimento" && inicializarRessarcimento) inicializarRessarcimento();
        else if (abaAlvo === "sec-jogos" && inicializarJogos) {
          const perfilJogos = (perfil || '').toUpperCase();
          const podeVisualizarJogos = ['ADMIN', 'DIRETORIA', 'FUNCIONARIO', 'ORGANIZADOR'].includes(perfilJogos);
          if (podeVisualizarJogos) inicializarJogos(perfil);
          else {
            const btnHome = document.getElementById('nav-home');
            if (btnHome) btnHome.click();
          }
        }
        else if (abaAlvo === "sec-publicacoes" && inicializarPublicacoes) inicializarPublicacoes(null, { perfil });
        else if (abaAlvo === "sec-assembleias" && inicializarAssembleias) inicializarAssembleias(perfil);
        else if (abaAlvo === "sec-informes") {
          if (inicializarInformes) {
            await inicializarInformes(perfil);
            if (informeRefPath && window.InformesAdmin?.abrirVisualizacaoInformePorRef) {
              await window.InformesAdmin.abrirVisualizacaoInformePorRef(informeRefPath);
            }
          }
        }
        else if (abaAlvo === "sec-informes-admin") {
          if (inicializarInformes) {
            await inicializarInformes(perfil);
            if (informeRefPath && window.InformesAdmin?.abrirVisualizacaoInformePorRef) {
              await window.InformesAdmin.abrirVisualizacaoInformePorRef(informeRefPath);
            }
          }
        }
        else if (abaAlvo === "sec-aniversarios") {
          if (inicializarAniversarios) {
            await inicializarAniversarios(perfil);
            if (aniversarioRefPath && window.AniversariosAdmin?.abrirVisualizacaoAniversarioPorRef) {
              await window.AniversariosAdmin.abrirVisualizacaoAniversarioPorRef(aniversarioRefPath);
            }
          }
        }
        else if (abaAlvo === "sec-noticias-admin") {
          if (CMSAdmin && CMSAdmin.init) CMSAdmin.init(perfil);
          else if (inicializarNoticias) inicializarNoticias(perfil);
        }
        else if (abaAlvo === "sec-cms" && CMSAdmin && CMSAdmin.init) {
          if (hasPerm('EDIT_CONTENT')) await CMSAdmin.init(perfil, userInfoAtu);
        }
        else if (abaAlvo === "sec-repasse" && inicializarRepasse) inicializarRepasse(perfil);
        else if (abaAlvo === "sec-notificacoes") {
          if (!hasPerm('PUSH_GERENCIAR')) {
            console.warn("Acesso negado: Notificações é restrito à gestão.");
            const btnHome = document.getElementById("nav-home");
            if (btnHome) btnHome.click();
            return;
          }
          inicializarNotificacoesComPerfil(perfil);
        }
        else if (abaAlvo === "sec-diagnostico" && window.Diagnostico) {
          window.Diagnostico.inicializar();
        }
        else if (abaAlvo === "sec-relatorios" && inicializarRelatorios) inicializarRelatorios(perfil);
        else if (abaAlvo === "sec-estatisticas" && inicializarEstatisticas) inicializarEstatisticas();
        else if (abaAlvo === "sec-consulta-processual" && inicializarConsultaProcessual) inicializarConsultaProcessual();
        else if (abaAlvo === "sec-enquetes" && inicializarEnquetes) inicializarEnquetes();
        else if (abaAlvo === "sec-estatuto" && window.EstatutoAF) window.EstatutoAF.inicializarEstatuto();
        else if (abaAlvo === "sec-seguranca") {
          if (window.Seguranca && window.Seguranca.renderizarSeguranca) {
            const info = obterUserInfoFresco();
            window.Seguranca.renderizarSeguranca(info, carregarMeusDados);
          }
        }
      }, {
        canNavigate(btn, alvo) {
          const info = obterUserInfoFresco();
          const currentProfile = (info.perfil_acesso || info.perfil || '').toUpperCase();
          if (currentProfile === 'COMUNICADOR' && btn.style.display === 'none') return false;
          const perms = Array.isArray(info.permissions) ? info.permissions : [];
          if (alvo === 'sec-cms' && !perms.includes('*') && !perms.includes('EDIT_CONTENT')) return false;
          if (document.querySelector('.af-section.active')?.id === 'sec-cms' && CMSAdmin?.page === 'convenios') {
            if (!window.CMSConveniosAdmin?.canLeave()) return false;
            window.CMSConveniosAdmin.dirty = false;
          }
          return true;
        },
      });
    }

    // 3. Logout
    const btnLogout = document.getElementById("btn-logout");
    if (btnLogout) {
      btnLogout.onclick = () => {
        if (confirm("Deseja realmente sair?")) {
          localStorage.removeItem("token");
          localStorage.removeItem("token_filiado");
          localStorage.removeItem("token_gestao");
          localStorage.removeItem("userInfo");
          localStorage.removeItem("perfil_acesso");
          window.location.href = "/login.html";
        }
      };
    }

    // 4. Carga Inicial e Sincronização de Perfil
    try {
      if (carregarMeusDados) {
        const dadosFrescos = await carregarMeusDados();

        if (dadosFrescos && dadosFrescos.perfil_acesso) {
          const perfilReal = dadosFrescos.perfil_acesso.toUpperCase();
          perfilConfirmado = true;

          const infoAntigaStr = JSON.stringify(userInfo);
          const infoNovaStr = JSON.stringify(dadosFrescos);

          if (infoAntigaStr !== infoNovaStr) {
            console.log(`Dados/Perfil atualizados via API: ${perfil} -> ${perfilReal}`);
            perfil = perfilReal;

            // Atualiza cache e referência
            userInfo = dadosFrescos;
            localStorage.setItem("userInfo", JSON.stringify(dadosFrescos));

            atualizarVisibilidadeAbas(dadosFrescos);

            // Re-render de módulos que dependem de perfil
            // Evita chamar /api/filiados para perfis sem permissão (ex.: COMUNICADOR),
            // o que gerava 403 no console sem impacto funcional.
            if (inicializarFiliados && podeListarFiliados(dadosFrescos)) {
              inicializarFiliados(perfil);
            }

            // Re-sincroniza notificações apenas quando a aba já está ativa
            if (document.querySelector(".af-section.active")?.id === "sec-notificacoes") {
              inicializarNotificacoesComPerfil(perfilReal);
            }
          } else {
            console.log("Sessão sincronizada (sem alterações no perfil).");
          }
        }
      }

      if (informeRefPath && perfil !== "COMUNICADOR") {
        const btnInformes = document.getElementById("nav-informes") || document.getElementById("nav-informes-admin");
        if (btnInformes) {
          btnInformes.click();
        }
      }

      if (aniversarioRefPath && perfil !== "COMUNICADOR") {
        const btnAniversarios = document.getElementById("nav-aniversarios");
        if (btnAniversarios) {
          btnAniversarios.click();
        }
      }

      const navNovoFiliado = document.getElementById("nav-novo-filiado");
      if (navNovoFiliado) {
        navNovoFiliado.onclick = () => {
          const btnTabFiliados = document.getElementById("nav-filiados");
          if (btnTabFiliados) {
            btnTabFiliados.click();
            setTimeout(() => {
              const containerNovo = document.getElementById("novo-filiado-container");
              if (containerNovo && abrirNovoFiliado) {
                abrirNovoFiliado(containerNovo);
                containerNovo.scrollIntoView({ behavior: "smooth" });
              }
            }, 100);
          }
        };
      }

      // Inicializa Home se for a aba ativa
      const abaAtiva = document.querySelector(".af-section.active");
      if (perfil !== "COMUNICADOR" && abaAtiva && abaAtiva.id === "sec-home" && inicializarHome) {
        inicializarHome(perfil);
      }

    } catch (err) {
      console.error("Falha na sincronização inicial:", err);
    }

    // A entrada editorial é decidida após confirmar o perfil na API.
    if (perfil === 'COMUNICADOR') {
      const initialId = perfilConfirmado
        ? getInitialNavigationId?.(obterUserInfoFresco(), { informeRefPath })
        : 'nav-meus-dados';
      const btn = document.getElementById(initialId || 'nav-meus-dados');
      if (btn && btn.style.display !== 'none') btn.click();
      return;
    }

    // 5. Aciona a aba inicial se não for Meus Dados e não for Home
    const abaAtiva = document.querySelector(".af-section.active");
    if (abaAtiva && abaAtiva.id !== "sec-meus-dados" && abaAtiva.id !== "sec-home") {
      const btnAtivo = document.querySelector(`.af-nav-item[data-target="${abaAtiva.id}"]`);
      if (btnAtivo) btnAtivo.click();
    }

  });
})();
