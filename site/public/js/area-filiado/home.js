/**
 * Módulo Página Inicial (Dashboard)
 * Carregado como script clássico (window.Home)
 */

(function (global) {
    if (global.Home) return;

    function inicializarHome(perfil) {
        const grid = document.getElementById("home-actions-grid");
        if (!grid) return;

        const ehGestao = ["ADMIN", "DIRETORIA", "FUNCIONARIO", "ORGANIZADOR"].includes(perfil);

        const isComunicador = perfil === 'COMUNICADOR';

        const modules = window.AreaFiliadoContentModules || {};
        const informesModule = modules.INFORMES || { label: 'Informes', emoji: '📰' };
        const aniversariosModule = modules.ANIVERSARIOS || { label: 'Aniversários', emoji: '🎂' };

        const actions = [
            { label: 'Gerar comprovante de filiação', subtitle: 'PDF válido por 90 dias', icon: '📄', target: 'sec-comprovante' },
            { label: 'Meus Dados', subtitle: 'Atualize seu cadastro', icon: '👤', target: 'sec-meus-dados' },
            { label: informesModule.label, subtitle: 'Avisos e comunicados', icon: informesModule.emoji, target: 'sec-informes' },
            { label: aniversariosModule.label, subtitle: 'Mural de aniversariantes', icon: aniversariosModule.emoji, target: 'sec-aniversarios' },
            { label: 'Ressarcimento', subtitle: 'Solicite seu reembolso', icon: '💸', target: 'sec-ressarcimento' },
        ];

        if (!isComunicador) {
            actions.splice(1, 0, { label: 'Listar Filiados', subtitle: 'Consulte o quadro', icon: '👥', target: 'sec-filiados' });
            actions.push({ label: 'Assembleias', subtitle: 'Votações e sessões', icon: '🗳️', target: 'sec-assembleias' });
            actions.push({ label: 'Publicações', subtitle: 'Biblioteca e Atos', icon: '📚', target: 'sec-publicacoes' });
            actions.push({ label: 'Repasse', subtitle: 'Apoio e alocações', icon: '💱', target: 'sec-repasse' });
        }

        if (ehGestao) {
            actions.push({ label: 'Jogos 2026', subtitle: 'Participantes e relatório', icon: '🏆', target: 'sec-jogos' });
            actions.push({ label: 'Relatórios', subtitle: 'Dossiês e PDFs', icon: '📊', target: 'sec-relatorios' });
            actions.push({ label: 'Estatísticas', subtitle: 'Acessos do site', icon: '📈', target: 'sec-estatisticas' });
            actions.push({ label: 'Consulta Processual', subtitle: 'PJe e Tribunais', icon: '⚖️', target: 'sec-consulta-processual' });
        }

        grid.innerHTML = actions.map(a => {
            const targetId = `nav-${a.target.replace('sec-', '')}`;
            return `
                <div class="action-card"
                     role="button"
                     tabindex="0"
                     aria-label="${a.label}: ${a.subtitle}"
                     onclick="document.getElementById('${targetId}').click()"
                     onkeydown="if(event.key === 'Enter' || event.key === ' ') { event.preventDefault(); document.getElementById('${targetId}').click(); }">
                    <div class="icon" aria-hidden="true">${a.icon}</div>
                    <div class="label">${a.label}</div>
                    <div class="subtitle">${a.subtitle}</div>
                </div>
            `;
        }).join('');

        // Atualiza saudação
        const userInfo = window.Utils?.obterUserInfo();
        if (userInfo && userInfo.nome) {
            const primeiroNome = userInfo.nome.split(' ')[0];
            const saudacao = document.getElementById("home-boas-vindas");
            if (saudacao) saudacao.textContent = `Olá, ${primeiroNome}! 👋`;
        }
    }

    global.Home = {
        inicializarHome
    };

})(typeof window !== 'undefined' ? window : global);
