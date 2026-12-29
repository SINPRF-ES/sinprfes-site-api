/**
 * Módulo Filiados Admin (Página Inicial)
 * Carregado como script clássico (window.FiliadosAdmin)
 */

(function (global) {
    const VERSION = "202612290001";
    if (global.FiliadosAdmin && global.FiliadosAdmin.VERSION && global.FiliadosAdmin.VERSION >= VERSION) {
        return;
    }

    let cacheLista = [];
    const SITUACAO_OPCOES = ["ATIVO", "VETERANO", "PENSIONISTA"];
    const SITUACAO_SINDICAL_OPCOES = [
        "FILIADO_SINPRF_ES",
        "FILIADO_OUTRO_SINDICATO",
        "NAO_FILIADO",
        "DESCONHECIDO"
    ];
    const UFS_BRASILEIRAS = global.Canon?.UFS_BRASILEIRAS || [
        "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS",
        "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC",
        "SP", "SE", "TO"
    ];

    function atualizarCampoUfSindicatoExterno(form) {
        if (!form) return;
        const situacaoSindical = form.querySelector('[name="situacao_sindical"]')?.value || "FILIADO_SINPRF_ES";
        const wrapper = form.querySelector('[data-uf-sindicato-externo-wrapper]');
        const input = form.querySelector('[name="uf_sindicato_externo"]');
        const ajuda = form.querySelector('[data-uf-sindicato-externo-help]');
        if (!wrapper || !input) return;

        const deveExibir = situacaoSindical === "FILIADO_OUTRO_SINDICATO";
        wrapper.style.display = deveExibir ? "" : "none";
        input.disabled = !deveExibir;
        if (!deveExibir) input.value = "";

        if (ajuda) {
            ajuda.style.display = deveExibir && String(input.value || "").toUpperCase() === "ES" ? "block" : "none";
        }
    }

    function atualizarObrigatoriedadeCampos(form) {
        if (!form) return;
        const situacaoSindical = form.querySelector('[name="situacao_sindical"]')?.value || "FILIADO_SINPRF_ES";
        const ehFiliadoEfetivo = situacaoSindical === "FILIADO_SINPRF_ES";

        const camposObrigatorios = ["cpf", "email1", "telefone1", "lotacao"];

        // Nome é sempre obrigatório
        const inputNome = form.querySelector('[name="nome"]');
        if (inputNome) {
            inputNome.required = true;
            const fieldGroup = inputNome.closest('.field-group') || inputNome.closest('.edit-group');
            const label = fieldGroup?.querySelector('label');
            if (label && !label.querySelector('.required-mark') && !label.textContent.includes("*")) {
                label.innerHTML = label.innerHTML.trim() + " <span class=\"required-mark\" style=\"color:red;\">*</span>";
            }
        }

        camposObrigatorios.forEach(name => {
            const input = form.querySelector(`[name="${name}"]`);
            if (!input) return;

            const fieldGroup = input.closest(".field-group") || input.closest(".edit-group");
            const label = fieldGroup?.querySelector("label");

            if (ehFiliadoEfetivo) {
                input.required = true;
                if (label && !label.querySelector(".required-mark") && !label.textContent.includes("*")) {
                    label.innerHTML = label.innerHTML.trim() + " <span class=\"required-mark\" style=\"color:red;\">*</span>";
                }
            } else {
                input.required = false;
                if (label) {
                    const mark = label.querySelector(".required-mark");
                    if (mark) mark.remove();
                    // Also handles hardcoded *
                    if (label.textContent.includes(" *")) {
                        label.innerHTML = label.innerHTML.replace(" *", "");
                    }
                }
            }
        });
    }

    const LOTACAO_OPCOES = global.Canon?.LOTACOES || [
      "SEDE",
      "DEL 01 - Viana",
      "DEL 02 - Serra",
      "DEL 03 - Guarapari",
      "DEL 04 - Linhares",
      "NENHUMA"
    ];

    let perfilAtual = null;
    let handlersConfigurados = false;
    let reconciliationAccessGeneration = 0;

    function toDateInputValue(v) {
        if (global.Formatters) return global.Formatters.toDateInputValue(v);
        if (!v) return "";
        const s = String(v).trim();
        const mBr = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
        if (mBr) return `${mBr[3]}-${mBr[2]}-${mBr[1]}`;
        const mIso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (mIso) return `${mIso[1]}-${mIso[2]}-${mIso[3]}`;
        return "";
    }

    function avatarHtml(avatarUrl, nome) {
        const { escapeHTML, resolveApiBase } = window.Utils || {};
        const safeNome = (nome || "").toString();
        const apiBase = resolveApiBase
            ? resolveApiBase()
            : (window.API_BASE_URL || window.ENV_CONFIG?.API_URL || "").replace(/\/+$/, "");

        const src = avatarUrl
            ? (avatarUrl.startsWith('http') ? avatarUrl : apiBase + avatarUrl)
            : "/img/avatar-placeholder.png";

        // Proteção XSS: Failsafe se utilitário ausente
        const safeEscape = (v) => escapeHTML ? escapeHTML(v) : "";
        const escapedNome = safeEscape(safeNome);
        const escapedSrc = safeEscape(src);

        return `<div class="filiado-avatar-frame"><img class="avatar-mini" src="${escapedSrc}" alt="Avatar ${escapedNome}" onerror="this.src='/img/avatar-placeholder.png'"></div>`;
    }

    function formatISOToBRDateTime(isoStr) {
        if (!isoStr) return "—";
        try {
            const date = new Date(isoStr);
            if (isNaN(date.getTime())) return "—";

            const dia = date.getDate().toString().padStart(2, '0');
            const mes = (date.getMonth() + 1).toString().padStart(2, '0');
            const ano = date.getFullYear();
            const hora = date.getHours().toString().padStart(2, '0');
            const min = date.getMinutes().toString().padStart(2, '0');

            return `${dia}/${mes}/${ano} ${hora}:${min}`;
        } catch (e) {
            return "—";
        }
    }

    async function inicializarFiliados(perfil) {
        const listaEl = document.getElementById("lista-filiados");
        perfilAtual = (perfil || "").toUpperCase();
        const isReadOnlyProfile = ["FILIADO", "ORGANIZADOR"].includes(perfilAtual);
        const ehGestao = ["ADMIN", "DIRETORIA", "FUNCIONARIO"].includes(perfilAtual);

        if (!listaEl) {
            const secFiliados = document.getElementById("sec-filiados");
            if (secFiliados) {
                const placeholder = isReadOnlyProfile ? "Buscar por nome..." : "Buscar por nome ou CPF...";
                secFiliados.innerHTML = `
                    <div class="search-box-container af-standard-header filiados-layout">
                        <div class="filiados-title-row">
                            <h2 style="margin:0;">👥 Filiados</h2>
                        </div>
                        <div class="filiados-toolbar">
                            <button id="btn-novo-filiado" class="btn btn-primary filiados-novo-btn" style="display:none;">+ Novo Filiado</button>
                            <div id="filiados-count" class="filiados-count" role="status" aria-live="polite">Total: 0</div>
                            <input class="ui-input filiados-search" type="text" id="busca-filiados" placeholder="${placeholder}">
                        </div>
                    </div>
                    <div id="novo-filiado-container" style="display:none; margin-bottom:20px;"></div>
                    <div id="lista-filiados"></div>
                `;
            }
        }

        const canManageProfiles = ehGestao;
        void (async () => {
            const accessGeneration = ++reconciliationAccessGeneration;

            const reconciliationButtonId = "btn-conciliacao-cadastral";
            const existingButton = document.getElementById(
                reconciliationButtonId
            );

            // Hide first; only the authenticated backend can enable the pilot.
            if (existingButton) existingButton.hidden = true;
            document.getElementById("conciliacao-institucional-panel")?.remove();
            let reconciliationAvailable = false;
            if (ehGestao) {
                try {
                    const access = await window.Api.apiFetch(
                        "/api/filiados/conciliacao/acesso", { cache: "no-store" }
                    );
                    if (access?.ok) {
                        const payload = await access.json();
                        reconciliationAvailable = payload?.success === true &&
                            payload?.data?.available === true;
                    }
                } catch (_) {
                    // No availability response means no pilot exposure.
                }
            }
            if (accessGeneration !== reconciliationAccessGeneration) return;
            if (existingButton) existingButton.hidden = !reconciliationAvailable;

            if (reconciliationAvailable && !existingButton) {
                const toolbar = document.querySelector(".filiados-toolbar");

                if (toolbar) {
                    const button = document.createElement("button");
                    button.type = "button";
                    button.id = reconciliationButtonId;
                    button.className = "btn btn-outline";
                    button.textContent = "Conciliação cadastral";

                    button.addEventListener("click", () => {
                        const existing = document.getElementById(
                            "conciliacao-institucional-panel"
                        );

                        if (existing) {
                            existing.scrollIntoView({ behavior: "smooth" });
                            return;
                        }

                        const panel = document.createElement("section");
                        panel.id = "conciliacao-institucional-panel";

                        const close = document.createElement("button");
                        close.type = "button";
                        close.className = "btn btn-outline";
                        close.textContent = "Fechar conciliação";

                        close.addEventListener("click", () => {
                            if (window.confirm(
                                "Fechar a mesa e descartar as decisões temporárias?"
                            )) {
                                panel.remove();
                            }
                        });

                        const frame = document.createElement("iframe");
                        frame.src = "/conciliacao-institucional.html?v=r53";
                        frame.title = "Mesa de conciliação cadastral";
                        frame.style.width = "100%";
                        frame.style.height = "85vh";
                        frame.style.border = "0";

                        panel.append(close, frame);

                        toolbar.insertAdjacentElement(
                            "afterend",
                            panel
                        );

                        panel.scrollIntoView({
                            behavior: "smooth"
                        });
                    });

                    toolbar.append(button);
                }
            }

        })();

        if (!handlersConfigurados) {
            const btnNovo = document.getElementById("btn-novo-filiado");
            const containerNovo = document.getElementById("novo-filiado-container");

            if (btnNovo) {
                if (ehGestao) {
                    btnNovo.style.display = "inline-block";
                    btnNovo.onclick = () => abrirNovoFiliado(containerNovo);
                    renderizarFormularioNovoFiliado(containerNovo);
                }
            }

            const campoBusca = document.getElementById("busca-filiados");
            if (campoBusca) {
                campoBusca.oninput = (e) => filtrarLista(e.target.value);

                const filtros = document.createElement("div");
                filtros.className = "row-filtros";

                const ehGestao = ["ADMIN", "DIRETORIA", "FUNCIONARIO"].includes(perfilAtual);

                filtros.innerHTML = `
                    ${ehGestao ? `
                    <label>
                        Estado:
                        <select class="ui-select" id="filtro-estado-cadastro">
                            <option value="CADASTRO_ATIVO" selected>Ativos</option>
                            <option value="ARQUIVADOS">Arquivados</option>
                            <option value="TODOS">Todos</option>
                        </select>
                    </label>` : '<input class="ui-input" type="hidden" id="filtro-estado-cadastro" value="CADASTRO_ATIVO">'}
                    <label>
                        Situação sindical:
                        <select class="ui-select" id="filtro-situacao-sindical">
                            <option value="TODOS" selected>Todos</option>
                            <option value="FILIADO_SINPRF_ES">Filiado ao SINPRF/ES</option>
                            <option value="FILIADO_OUTRO_SINDICATO">Filiado a outro sindicato</option>
                            <option value="NAO_FILIADO">Não filiado</option>
                            <option value="DESCONHECIDO">Desconhecido / pendente</option>
                        </select>
                    </label>
                    <label>
                        Situação:
                        <select class="ui-select" id="filtro-situacao-funcional">
                            <option value="TODOS" selected>Todos</option>
                            <option value="ATIVO">Ativo</option>
                            <option value="VETERANO">Veterano</option>
                            <option value="PENSIONISTA">Pensionista</option>
                            <option value="SEDE">SEDE</option>
                            <option value="DEL 01 - Viana">DEL 01 - Viana</option>
                            <option value="DEL 02 - Serra">DEL 02 - Serra</option>
                            <option value="DEL 03 - Guarapari">DEL 03 - Guarapari</option>
                            <option value="DEL 04 - Linhares">DEL 04 - Linhares</option>
                            <option value="NENHUMA">NENHUMA</option>
                        </select>
                    </label>
                `;
                campoBusca.insertAdjacentElement("afterend", filtros);

                if (ehGestao) {
                    document.getElementById("filtro-estado-cadastro").onchange = carregarLista;
                }
                document.getElementById("filtro-situacao-sindical").onchange = carregarLista;
                document.getElementById("filtro-situacao-funcional").onchange = () => filtrarLista(campoBusca.value);
            }
            handlersConfigurados = true;
        }

        await carregarLista();
    }

    function limparFiltros() {
        const campoBusca = document.getElementById("busca-filiados");
        const filtroEstado = document.getElementById("filtro-estado-cadastro");
        const filtroSindical = document.getElementById("filtro-situacao-sindical");
        const filtroFuncional = document.getElementById("filtro-situacao-funcional");

        if (campoBusca) campoBusca.value = "";
        if (filtroEstado) filtroEstado.value = "CADASTRO_ATIVO";
        if (filtroSindical) filtroSindical.value = "TODOS";
        if (filtroFuncional) filtroFuncional.value = "TODOS";

        carregarLista();
    }

    async function carregarLista() {
        const listaEl = document.getElementById("lista-filiados");
        if (!listaEl) return;

        try {
            listaEl.innerHTML = `<p style="text-align:center; color:var(--ui-text-muted);">Carregando...</p>`;
            const estado = (document.getElementById("filtro-estado-cadastro")?.value || "CADASTRO_ATIVO").toUpperCase();
            const situacaoSindical = (document.getElementById("filtro-situacao-sindical")?.value || "TODOS").toUpperCase();
            const params = new URLSearchParams();
            if (estado !== "CADASTRO_ATIVO") params.set("incluirArquivados", "1");
            if (situacaoSindical !== "TODOS") params.set("situacao_sindical", situacaoSindical);
            let url = "/api/filiados";
            if (params.toString()) url += `?${params.toString()}`;

            const r = await window.Api.apiFetch(url);
            if (r.ok) {
                const d = await r.json();
                cacheLista = d.filiados || d || [];
                filtrarLista(document.getElementById("busca-filiados")?.value || "");
            }
        } catch (e) {
            listaEl.innerHTML = `<p style="text-align:center; color:red;">Erro ao carregar.</p>`;
        }
    }

    function filtrarLista(termo) {
        const el = document.getElementById("lista-filiados");
        if (!el) return;

        const { filterFiliados, formatarCPF, formatarTelefoneTexto, normalizeText, escapeHTML } = window.Utils || {};
        const safeEscape = (v) => escapeHTML ? escapeHTML(v) : (v || "");

        // Reutiliza a lógica unificada de busca (nome/CPF)
        let res = filterFiliados ? filterFiliados(cacheLista, termo, { perfil: perfilAtual }) : cacheLista;

        const fSituacao = document.getElementById("filtro-situacao-funcional")?.value || "TODOS";
        if (fSituacao !== "TODOS") {
            const lotacoesLabels = global.Canon?.LOTACOES || ["SEDE", "DEL 01 - Viana", "DEL 02 - Serra", "DEL 03 - Guarapari", "DEL 04 - Linhares", "NENHUMA"];
            if (lotacoesLabels.includes(fSituacao)) {
                const keywords = {
                    "SEDE": "SEDE",
                    "DEL 01 - Viana": "VIANA",
                    "DEL 02 - Serra": "SERRA",
                    "DEL 03 - Guarapari": "GUARAPARI",
                    "DEL 04 - Linhares": "LINHARES",
                    "NENHUMA": "NENHUMA"
                };
                const keyword = keywords[fSituacao];
                res = res.filter(f => {
                    const s = (f.situacao_funcional || f.situacao || "ATIVO").toUpperCase();
                    let l = (f.lotacao || "SEDE").toUpperCase();
                    if (normalizeText) l = normalizeText(l).toUpperCase();
                    return s === "ATIVO" && l.includes(keyword);
                });
            } else {
                res = res.filter(f => (f.situacao_funcional || f.situacao || "ATIVO").toUpperCase() === fSituacao);
            }
        }

        const fEstado = document.getElementById("filtro-estado-cadastro")?.value || "CADASTRO_ATIVO";
        if (fEstado === "ARQUIVADOS") {
            res = res.filter(f => f.arquivado_em);
        } else if (fEstado === "CADASTRO_ATIVO") {
            res = res.filter(f => !f.arquivado_em);
        }

        const countEl = document.getElementById("filiados-count");
        if (countEl) countEl.textContent = `Total: ${res.length}`;

        if (!res.length) {
            el.innerHTML = `
                <div class="filiado-card" style="text-align:center; padding: var(--ui-space-5) var(--ui-space-3);">
                    <div style="font-size: 3rem; margin-bottom: var(--ui-space-3); opacity: 0.5;">🔍</div>
                    <h3 style="color: var(--ui-primary); margin-bottom: var(--ui-space-2);">Nenhum filiado encontrado</h3>
                    <p style="color: var(--ui-text-muted); margin-bottom: var(--ui-space-4);">Tente ajustar sua busca ou filtros para encontrar o que procura.</p>
                    <button class="ui-button ui-button-outline" onclick="FiliadosAdmin.limparFiltros()">Limpar todos os filtros</button>
                </div>
            `;
            return;
        }

        el.innerHTML = res.map(f => {
            const situacao = (f.situacao || f.situacao_funcional || 'ATIVO').toUpperCase();
            const situacaoSindical = (f.situacao_sindical || "FILIADO_SINPRF_ES").toUpperCase();
            const situacaoSindicalLabel = global.Canon?.SITUACAO_SINDICAL_LABELS?.[situacaoSindical] || situacaoSindical;
            const ufSindicatoExterno = (f.uf_sindicato_externo || "").toUpperCase();
            const situacaoSindicalComUf = situacaoSindical === "FILIADO_OUTRO_SINDICATO" && ufSindicatoExterno
                ? `${situacaoSindicalLabel} — ${ufSindicatoExterno}`
                : situacaoSindicalLabel;
            const situacaoLower = situacao.toLowerCase();
            const classeStatus = `status-${situacaoLower}`;
            const nascimento = f.data_nascimento;
            const idade = global.AgeUtils ? global.AgeUtils.formatAgeDetailed(nascimento) : '—';

            const tels = [f.telefone1, f.telefone2].filter(Boolean).map(t => formatarTelefoneTexto ? formatarTelefoneTexto(t) : t).join(" / ");

            return `
                <div class="filiado-card ${classeStatus}">
                    <div class="filiado-header">
                        <div class="filiado-left">
                            ${avatarHtml(f.avatar_url, f.nome)}
                            <div>
                                <div class="filiado-nome">${safeEscape(f.nome)}</div>
                                <div class="filiado-meta">${f.cpf ? safeEscape(formatarCPF(f.cpf)) + ' • ' : ''}${safeEscape(f.lotacao || 'SEDE')}</div>
                                <div class="filiado-meta">🏷️ ${safeEscape(situacaoSindicalComUf)}</div>
                                ${["FILIADO", "ORGANIZADOR"].includes(perfilAtual) ? '' : `
                                <div class="filiado-meta" style="font-size:0.8rem;">🎂 ${nascimento ? global.Formatters.formatISOToBR(nascimento) : '—'} (${idade})</div>
                                `}
                            </div>
                        </div>
                        <div class="filiado-right">
                            <span class="filiado-badge badge-${situacaoLower}">${safeEscape(situacao)}</span>
                            <div style="margin-top:5px; font-size:0.85rem;">${safeEscape(tels) || '-'}</div>
            ${!["FILIADO", "ORGANIZADOR"].includes(perfilAtual) ?
                                `<button class="btn btn-outline btn-sm" onclick="FiliadosAdmin.abrirModalEdicao(${f.id})" style="margin-top:8px;">✏️ Editar</button>` : ''}
                        </div>
                    </div>
                </div>
            `;
        }).join("");
    }

    function canEditFromConciliacao() {
        return ["ADMIN", "DIRETORIA", "FUNCIONARIO"].includes(perfilAtual) &&
            Boolean(document.getElementById("conciliacao-institucional-panel"));
    }

    async function editarDaConciliacao(id) {
        const target = String(id ?? "");
        if (!canEditFromConciliacao() || !/^[1-9]\d*$/.test(target) ||
            !Number.isSafeInteger(Number(target))) throw Error("ACESSO_INDISPONIVEL");
        const response = await window.Api.apiFetch("/api/filiados/" + encodeURIComponent(target), { cache: "no-store" });
        if (!response.ok) throw Error("CADASTRO_INDISPONIVEL");
        const filiado = await response.json();
        if (!canEditFromConciliacao() || String(filiado?.id) !== target) throw Error("CADASTRO_DIVERGENTE");
        abrirModalEdicao(Number(target), filiado);
    }

    function abrirModalEdicao(id, registro = null) {
        const filiado = registro || cacheLista.find(f => f.id == id);
        if (!filiado) return;

        const modal = document.getElementById("modal-editar-filiado");
        const corpo = document.getElementById("modal-corpo");
        if (!modal || !corpo) return;

        corpo.innerHTML = gerarHtmlForm(filiado);
        modal.style.display = "flex";
        if (window.Utils?.lockScroll) window.Utils.lockScroll();

        configurarFormEdicao(id, filiado);
    }

    function gerarHtmlForm(f) {
        const { toDateInputValue } = global.Formatters || {};
        const { escapeHTML } = window.Utils || {};
        const safeEscape = (v) => escapeHTML ? escapeHTML(v) : (v || "");

        const ehAdmin = perfilAtual === "ADMIN";
        const ehGestao = ["ADMIN", "DIRETORIA", "FUNCIONARIO"].includes(perfilAtual);
        const isArquivado = !!f.arquivado_em;
        const nascimento = f.data_nascimento;
        const idade = global.AgeUtils ? global.AgeUtils.formatAgeDetailed(nascimento) : '—';

        const userInfo = window.Utils && window.Utils.obterUserInfo ? window.Utils.obterUserInfo() : null;
        const isSelf = userInfo && String(f.id) === String(userInfo.id);
        const canChangeProfile = (ehAdmin || (["DIRETORIA", "FUNCIONARIO"].includes(perfilAtual) && f.perfil_acesso !== "ADMIN")) && !isSelf;

        const responsavel = safeEscape(f.arquivado_por_nome || (f.arquivado_por ? `ID ${f.arquivado_por}` : "—"));

        return `
            <div id="alertas-modal"></div>

            <!-- Barra de Status do Filiado -->
            <div class="status-bar-modal">
                <span>Estado: <strong>${isArquivado ? "ARQUIVADO" : "ATIVO"}</strong></span>
                <div>
                    ${isArquivado ?
                        `<button type="button" class="btn btn-outline btn-sm" onclick="FiliadosAdmin.confirmarDesarquivar(${f.id})">📤 Desarquivar</button>` :
                        `<button type="button" class="btn btn-outline btn-sm" onclick="FiliadosAdmin.confirmarArquivar(${f.id})">📥 Arquivar</button>`}
                </div>
            </div>

            ${isArquivado ? `
                <div class="archive-details">
                    <div class="archive-details-title">📋 Detalhes do arquivamento</div>
                    <div class="archive-details-grid">
                        <div class="archive-item"><strong>Arquivado por:</strong> <span>${responsavel}</span></div>
                        <div class="archive-item"><strong>Arquivado em:</strong> <span>${formatISOToBRDateTime(f.arquivado_em)}</span></div>
                        <div class="archive-item full-width"><strong>Motivo:</strong> <span>${safeEscape(f.arquivado_motivo || "—")}</span></div>
                    </div>
                </div>
            ` : ''}

            <form id="form-edicao-modal">
                <div class="ui-card">
                    <h3>👤 Informações Pessoais</h3>
                    <div class="field-row">
                        <div class="field-group">
                            <label>Nome</label>
                            <input class="ui-input" name="nome" value="${safeEscape(f.nome)}" required>
                        </div>
                        <div class="field-group">
                            <label>Sexo</label>
                            <select class="ui-select" name="sexo" ${ehGestao ? "" : "disabled"}>
                                <option value="" ${!f.sexo ? "selected" : ""}>-</option>
                                <option value="M" ${f.sexo === "M" ? "selected" : ""}>♂️ Masculino</option>
                                <option value="F" ${f.sexo === "F" ? "selected" : ""}>♀️ Feminino</option>
                            </select>
                        </div>
                    </div>
                    <div class="field-row">
                        <div class="field-group">
                            <label>CPF</label>
                            <input class="ui-input" name="cpf" value="${safeEscape(f.cpf)}" ${ehGestao ? "" : "readonly"}>
                        </div>
                        <div class="field-group">
                            <label>Matrícula (SIAPE)</label>
                            <input class="ui-input" name="siape" value="${safeEscape(f.siape)}" placeholder="6 ou 7 dígitos" maxlength="7" ${ehGestao ? "" : "readonly"}>
                        </div>
                    </div>
                    <div class="field-row">
                        <div class="field-group">
                            <label>Data Nascimento</label>
                            <input class="ui-input" type="date" name="data_nascimento" id="edit-data-nascimento" value="${toDateInputValue ? toDateInputValue(f.data_nascimento) : ""}">
                        </div>
                        <div class="field-group">
                            <label>Idade (Calculada)</label>
                            <input class="ui-input" type="text" id="edit-idade-display" value="${idade}" readonly style="background:#f8f9fa;">
                        </div>
                    </div>
                    <div class="field-row">
                        <div class="field-group">
                            <label>Situação Funcional</label>
                            <select class="ui-select" name="situacao">
                                ${SITUACAO_OPCOES.map(op => `<option value="${op}" ${(f.situacao || f.situacao_funcional || "").toUpperCase() === op ? "selected" : ""}>${op}</option>`).join("")}
                            </select>
                        </div>
                        <div class="field-group">
                            <label>Lotação</label>
                            <select class="ui-select" name="lotacao">
                                <option value="">Selecione...</option>
                                ${LOTACAO_OPCOES.map(op => `<option value="${op}" ${f.lotacao === op ? "selected" : ""}>${op}</option>`).join("")}
                            </select>
                        </div>
                        <div class="field-group">
                            <label>Situação Sindical</label>
                            <select class="ui-select" name="situacao_sindical" ${ehGestao ? "" : "disabled"}>
                                ${SITUACAO_SINDICAL_OPCOES.map(op => {
                                    const label = global.Canon?.SITUACAO_SINDICAL_LABELS?.[op] || op;
                                    const atual = (f.situacao_sindical || "FILIADO_SINPRF_ES").toUpperCase();
                                    return `<option value="${op}" ${atual === op ? "selected" : ""}>${label}</option>`;
                                }).join("")}
                            </select>
                        </div>
                    </div>
                    <div class="field-row" data-uf-sindicato-externo-wrapper style="display:none;">
                        <div class="field-group">
                            <label>UF do sindicato</label>
                            <select class="ui-select" name="uf_sindicato_externo" ${ehGestao ? "" : "disabled"}>
                                <option value="">Selecione...</option>
                                ${UFS_BRASILEIRAS.map(ufOpt => `<option value="${ufOpt}" ${(f.uf_sindicato_externo || "").toUpperCase() === ufOpt ? "selected" : ""}>${ufOpt}</option>`).join("")}
                            </select>
                            <small data-uf-sindicato-externo-help style="display:none; color:#8a6d3b;">Para sindicato externo, use preferencialmente UF diferente de ES.</small>
                        </div>
                    </div>
                    ${canChangeProfile ? `
                        <div class="field-row">
                            <div class="field-group">
                                <label>Perfil de Acesso</label>
                                <select class="ui-select" name="perfil_acesso">
                                    <option value="FILIADO" ${f.perfil_acesso === "FILIADO" ? "selected" : ""}>FILIADO</option>
                                    <option value="COMUNICADOR" ${f.perfil_acesso === "COMUNICADOR" ? "selected" : ""}>COMUNICADOR</option>
                                    <option value="ORGANIZADOR" ${f.perfil_acesso === "ORGANIZADOR" ? "selected" : ""}>ORGANIZADOR</option>
                                    <option value="FUNCIONARIO" ${f.perfil_acesso === "FUNCIONARIO" ? "selected" : ""}>FUNCIONÁRIO</option>
                                    <option value="DIRETORIA" ${f.perfil_acesso === "DIRETORIA" ? "selected" : ""}>DIRETORIA</option>
                                    ${ehAdmin ? `<option value="ADMIN" ${f.perfil_acesso === "ADMIN" ? "selected" : ""}>ADMIN</option>` : ""}
                                </select>
                            </div>
                            <div class="field-group"></div>
                        </div>
                    ` : `<input class="ui-input" type="hidden" name="perfil_acesso" value="${f.perfil_acesso}">`}
                </div>

                <div class="ui-card bg-alt">
                    <h3>📞 Contato</h3>
                    <div class="field-row">
                        <div class="field-group">
                            <label>Email 1</label>
                            <input class="ui-input" name="email1" value="${safeEscape(f.email1)}">
                        </div>
                        <div class="field-group">
                            <label>Telefone 1</label>
                            <input class="ui-input campo-telefone" name="telefone1" value="${safeEscape(f.telefone1)}">
                        </div>
                    </div>
                    <div class="field-row">
                        <div class="field-group">
                            <label>Email 2</label>
                            <input class="ui-input" name="email2" value="${safeEscape(f.email2)}">
                        </div>
                        <div class="field-group">
                            <label>Telefone 2</label>
                            <input class="ui-input campo-telefone" name="telefone2" value="${safeEscape(f.telefone2)}">
                        </div>
                    </div>
                </div>

                <div class="ui-card">
                    <h3>🏠 Endereço</h3>
                    <div class="address-grid-v2">
                        <!-- Linha 1: CEP + Logradouro -->
                        <div class="edit-group cep-group">
                            <label>CEP</label>
                            <div class="cep-input-wrapper">
                                <input class="ui-input campo-cep" name="cep" id="edit-cep" value="${safeEscape(f.cep)}">
                                <button type="button" class="cep-search-btn cep-search-icon" title="Buscar endereço pelo CEP" aria-label="Buscar endereço pelo CEP">🔍</button>
                            </div>
                        </div>
                        <div class="edit-group logradouro-group">
                            <label>Logradouro / Bairro</label>
                            <input class="ui-input" name="logradouro_bairro" id="edit-logradouro" value="${safeEscape(f.logradouro_bairro)}" readonly style="background:#f8f9fa;">
                        </div>

                        <!-- Linha 2: Número + Complemento -->
                        <div class="edit-group">
                            <label>Número</label>
                            <input class="ui-input" name="numero" value="${safeEscape(f.numero)}">
                        </div>
                        <div class="edit-group">
                            <label>Complemento</label>
                            <input class="ui-input" name="complemento" value="${safeEscape(f.complemento)}">
                        </div>

                        <!-- Linha 3: Cidade + UF -->
                        <div class="edit-group">
                            <label>Cidade</label>
                            <input class="ui-input" name="cidade" id="edit-cidade" value="${safeEscape(f.cidade)}" readonly style="background:#f8f9fa;">
                        </div>
                        <div class="edit-group">
                            <label>UF</label>
                            <input class="ui-input" name="uf" id="edit-uf" value="${safeEscape(f.uf)}" readonly style="background:#f8f9fa;">
                        </div>
                    </div>
                </div>

                <div class="ui-card bg-alt">
                    <div class="dependentes-header" style="display: flex; justify-content: center; align-items: center; gap: 15px; margin-bottom: 25px; position: relative;">
                        <h3 style="margin: 0;">👨‍👩‍👧‍👦 Dependentes (até 5)</h3>
                        <button type="button" id="btn-toggle-excluir-modal" class="btn btn-danger-outline btn-sm" style="position: absolute; right: 0;">Excluir</button>
                    </div>

                    <div id="painel-excluir-modal" style="display: none; background: #fff8f8; border: 1px solid #e57373; border-radius: 8px; padding: 15px; margin-bottom: 20px;">
                        <p style="margin-top:0; font-weight:bold;">Selecione os dependentes para remover:</p>
                        <div id="checkboxes-excluir-modal" style="display: flex; flex-direction: column; gap: 8px;"></div>
                        <div style="margin-top: 15px; text-align: right;">
                            <button type="button" id="btn-confirmar-exclusao-modal" class="btn btn-danger">Confirmar Exclusão</button>
                        </div>
                    </div>

                    <div id="modal-dependentes-container"></div>
                </div>

                <div class="ui-card">
                    <h3>🖼️ Avatar (Foto)</h3>
                    <div class="subcard flex-center" style="gap: 20px; flex-wrap: wrap;">
                        <img id="modal-avatar-preview" class="avatar-preview" src="${f.avatar_url || '/img/avatar-placeholder.png'}" alt="Preview" onerror="this.src='/img/avatar-placeholder.png'" style="width:100px; height:100px; border-radius:50%; object-fit:cover; border:3px solid #ffc107;">
                        <div class="avatar-actions" style="flex:1; min-width:200px; display:flex; flex-direction:column; gap:10px;">
                            <input type="file" id="modal-avatar-input" accept="image/*">
                            <div style="display:flex; gap:10px;">
                                <button type="button" class="btn btn-primary btn-sm" onclick="FiliadosAdmin.uploadAvatar(${f.id})" style="flex:1;">Upload</button>
                                <button type="button" class="btn btn-danger-outline btn-sm" onclick="FiliadosAdmin.removerAvatar(${f.id})" style="flex:1;">Remover</button>
                            </div>
                        </div>
                    </div>
                </div>

                <div class="modal-footer-actions">
                    <button type="button" class="btn btn-outline btn-lg" onclick="Utils.fecharModal('modal-editar-filiado')">Cancelar</button>
                    <button type="submit" class="btn btn-primary btn-lg">Salvar Alterações</button>
                </div>
            </form>
        `;
    }

    function configurarFormEdicao(id, registro = null) {
        const form = document.getElementById("form-edicao-modal");
        const { gerarCamposDependentes, aplicarMascaraTelefone, aplicarMascaraCPF } = window.Utils || {};

        if (aplicarMascaraCPF) {
            const cpfInput = form.querySelector('input[name="cpf"]');
            if (cpfInput) aplicarMascaraCPF(cpfInput);
        }

        const filiado = registro || cacheLista.find(f => f.id == id);

        const situacaoSelect = form.querySelector('[name="situacao_sindical"]');
        if (situacaoSelect) {
            situacaoSelect.onchange = () => {
                atualizarObrigatoriedadeCampos(form);
                atualizarCampoUfSindicatoExterno(form);
            };
            atualizarObrigatoriedadeCampos(form);
            atualizarCampoUfSindicatoExterno(form);
        }

        const ufSindicatoExternoSelect = form.querySelector('[name="uf_sindicato_externo"]');
        if (ufSindicatoExternoSelect) {
            ufSindicatoExternoSelect.onchange = () => atualizarCampoUfSindicatoExterno(form);
        }

        if (gerarCamposDependentes) {
            const container = document.getElementById("modal-dependentes-container");
            gerarCamposDependentes(container, "mod");

            const dependentesAtuais = [];

            // Preencher dependentes
            for (let i = 1; i <= 5; i++) {
                if (filiado[`dep${i}_nome`]) {
                    dependentesAtuais.push({ nome: filiado[`dep${i}_nome`], index: i });
                }

                const nome = document.getElementById(`mod-dep${i}_nome`);
                const cpf = document.getElementById(`mod-dep${i}_cpf`);
                const data = document.getElementById(`mod-dep${i}_data_nascimento`);
                const select = document.getElementById(`mod-dep${i}_parentesco_select`);
                const outro = document.getElementById(`mod-dep${i}_parentesco_outro`);
                const hidden = document.getElementById(`mod-dep${i}_parentesco`);

                if (nome) nome.value = filiado[`dep${i}_nome`] || "";
                if (cpf) {
                    cpf.value = filiado[`dep${i}_cpf`] || "";
                    if (aplicarMascaraCPF) aplicarMascaraCPF(cpf);
                }
                if (data) {
                    data.value = filiado[`dep${i}_data_nascimento`] ? filiado[`dep${i}_data_nascimento`].split('T')[0] : "";
                    const depIdade = global.AgeUtils ? global.AgeUtils.formatAgeDetailed(data.value) : '—';
                    const idadeLabel = document.createElement('div');
                    idadeLabel.style.fontSize = '0.75rem';
                    idadeLabel.style.color = '#666';
                    idadeLabel.style.marginTop = '2px';
                    idadeLabel.className = 'dep-idade-calc';
                    idadeLabel.textContent = `Idade: ${depIdade}`;
                    data.insertAdjacentElement('afterend', idadeLabel);

                    data.onchange = () => {
                        idadeLabel.textContent = `Idade: ${global.AgeUtils ? global.AgeUtils.formatAgeDetailed(data.value) : '—'}`;
                    };
                }

                const pVal = filiado[`dep${i}_parentesco`] || "";
                const pOutroVal = filiado[`dep${i}_parentesco_outro`] || "";
                if (select && hidden) {
                    hidden.value = pVal;
                    if (pVal === "OUTRO") {
                        select.value = "OUTRO";
                        if (outro) {
                            outro.value = pOutroVal;
                            outro.style.display = "block";
                        }
                    } else if (pVal) {
                        select.value = pVal;
                        if (outro) { outro.style.display = "none"; outro.value = ""; }
                    } else {
                        select.value = "";
                        if (outro) { outro.style.display = "none"; outro.value = ""; }
                    }
                }
            }

            // Lógica de Exclusão no Modal
            const btnToggleExcluir = document.getElementById("btn-toggle-excluir-modal");
            const painelExcluir = document.getElementById("painel-excluir-modal");
            const containerCheckboxes = document.getElementById("checkboxes-excluir-modal");
            const btnConfirmarExclusao = document.getElementById("btn-confirmar-exclusao-modal");

            if (dependentesAtuais.length === 0) {
                btnToggleExcluir.style.display = 'none';
            }

            btnToggleExcluir.onclick = () => {
                painelExcluir.style.display = painelExcluir.style.display === 'none' ? 'block' : 'none';
            };

            containerCheckboxes.innerHTML = '';
            dependentesAtuais.forEach(dep => {
                containerCheckboxes.innerHTML += `
                    <label style="display: flex; align-items: center; gap: 8px; font-weight:normal; cursor:pointer;">
                        <input type="checkbox" style="width:auto;" name="excluir_dep_index" value="${dep.index}" style="width: auto;">
                        Dependente ${dep.index}: ${safeEscape(dep.nome)}
                    </label>
                `;
            });

            btnConfirmarExclusao.onclick = () => {
                const marcados = Array.from(containerCheckboxes.querySelectorAll('input:checked')).map(cb => cb.value);
                if (!marcados.length) return alert("Selecione um dependente.");

                if (confirm(`Excluir ${marcados.length} dependente(s)?\n\nIsso limpará os campos e compactará a lista ao salvar.`)) {
                    marcados.forEach(idx => {
                        document.getElementById(`mod-dep${idx}_nome`).value = "";
                        document.getElementById(`mod-dep${idx}_cpf`).value = "";
                        document.getElementById(`mod-dep${idx}_data_nascimento`).value = "";
                        const select = document.getElementById(`mod-dep${idx}_parentesco_select`);
                        if (select) select.value = "";
                        const hidden = document.getElementById(`mod-dep${idx}_parentesco`);
                        if (hidden) hidden.value = "";
                        const outro = document.getElementById(`mod-dep${idx}_parentesco_outro`);
                        if (outro) { outro.value = ""; outro.style.display = "none"; }
                        // Also clear the actual data in cache to ensure it's not sent
                        filiado[`dep${idx}_nome`] = "";
                        filiado[`dep${idx}_cpf`] = "";
                        filiado[`dep${idx}_data_nascimento`] = "";
                        filiado[`dep${idx}_parentesco`] = "";
                        filiado[`dep${idx}_parentesco_outro`] = "";
                    });
                    painelExcluir.style.display = "none";
                    // Trigger submit to save and let backend compact
                    // Usamos requestSubmit se disponível para disparar a validação e o handler onsubmit
                    if (typeof form.requestSubmit === "function") {
                        form.requestSubmit();
                    } else {
                        form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
                    }
                }
            };
        }

        form.querySelectorAll(".campo-telefone").forEach(inp => aplicarMascaraTelefone?.(inp));
        const cepInput = form.querySelector(".campo-cep");
        const btnBuscarCep = document.getElementById("btn-buscar-cep"); // Note: it's a span now with 🔍

        const resetarEnderecoModal = () => {
            const inputLog = document.getElementById("edit-logradouro");
            if (inputLog) { inputLog.value = ""; inputLog.readOnly = true; inputLog.style.backgroundColor = "#f8f9fa"; }
            const inputCid = document.getElementById("edit-cidade");
            const inputUf  = document.getElementById("edit-uf");
            if (inputCid) inputCid.value = "";
            if (inputUf) inputUf.value = "";
        };

        const executarBuscaCep = async () => {
            const cep = (cepInput.value || "").replace(/\D/g, "");
            if (cep.length === 8) {
                try {
                    const res = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
                    const data = await res.json();
                    if (!data.erro) {
                        const inputLog = document.getElementById("edit-logradouro");
                        const temLog = data.logradouro && String(data.logradouro).trim() !== "";
                        const temBai = data.bairro && String(data.bairro).trim() !== "";

                        if (inputLog) {
                            let endTexto = "";
                            if (temLog && temBai) {
                                endTexto = `${data.logradouro} - ${data.bairro}`;
                            } else if (temLog) {
                                endTexto = data.logradouro;
                            } else if (temBai) {
                                endTexto = data.bairro;
                            }
                            inputLog.value = endTexto;

                            const ehCompleto = temLog && temBai;
                            inputLog.readOnly = ehCompleto;
                            inputLog.style.backgroundColor = ehCompleto ? "#f8f9fa" : "#ffffff";
                        }

                        document.getElementById("edit-cidade").value = data.localidade || "";
                        document.getElementById("edit-uf").value = data.uf || "";
                    } else {
                        resetarEnderecoModal();
                    }
                } catch (e) {
                    console.error("Erro CEP", e);
                    resetarEnderecoModal();
                }
            }
        };

        if (cepInput) {
            window.Utils?.aplicarMascaraCEP?.(cepInput);
            cepInput.addEventListener("input", resetarEnderecoModal);
            cepInput.onblur = executarBuscaCep;
            // also trigger on search icon click
            const searchIcon = form.querySelector(".cep-search-icon");
            if (searchIcon) searchIcon.onclick = executarBuscaCep;
        }

        const dataNascInput = document.getElementById("edit-data-nascimento");
        if (dataNascInput) {
            dataNascInput.onchange = () => {
                const display = document.getElementById("edit-idade-display");
                if (display) display.value = global.AgeUtils ? global.AgeUtils.formatAgeDetailed(dataNascInput.value) : '—';
            };
        }

        form.onsubmit = async (e) => {
            e.preventDefault();
            const fd = new FormData(form);
            const rawPayload = {};
            fd.forEach((v, k) => {
                if (!k.includes("_select")) {
                    rawPayload[k] = v;
                }
            });

            const onlyDigits = (v) => global.Formatters ? global.Formatters.onlyDigits(v) : (v || "").toString().replace(/\D/g, "");
            const ehGestao = ["ADMIN", "DIRETORIA", "FUNCIONARIO"].includes(perfilAtual);

            // Sanitização e Limpeza Obrigatória (B2)
            const payload = {};
            Object.keys(rawPayload).forEach(key => {
                let val = rawPayload[key];

                // 1. Trim strings
                if (typeof val === 'string') val = val.trim();

                // 2. Remover vazios, null, undefined ou placeholders
                if (val === "" || val === null || val === undefined || val === "Selecione...") {
                    // Telefones vazios devem seguir para o Passo 5 para serem normalizados para NULL
                    if (key !== 'telefone1' && key !== 'telefone2') {
                        return;
                    }
                }

                // 3. Remover campos readonly se não for gestor pleno
                if (!ehGestao && (key === 'sexo' || key === 'cpf' || key === 'siape')) {
                    return;
                }

                // 4. Normalização de Nomes (Canônico)
                if (key === 'nome' || key.includes('_nome')) {
                    if (global.Canon?.normalizeNome) val = global.Canon.normalizeNome(val);
                }

                // 5. Normalização de Documentos/Telefones
                if (key === 'cpf' || key.includes('_cpf') || key === 'telefone1' || key === 'telefone2' || key === 'cep' || key === 'siape') {
                    val = onlyDigits(val);
                    if ((key === 'telefone1' || key === 'telefone2') && val === "") val = null;
                }

                payload[key] = val;
            });

            const situacaoFinal = payload.situacao_sindical || (filiado && filiado.situacao_sindical) || "FILIADO_SINPRF_ES";
            const ehFiliadoEfetivo = situacaoFinal === "FILIADO_SINPRF_ES";

            if (global.Canon?.validarUfSindicatoExterno) {
                const validacao = global.Canon.validarUfSindicatoExterno(payload.uf_sindicato_externo, situacaoFinal);
                if (!validacao.ok) {
                    alert(validacao.message);
                    return;
                }
                payload.uf_sindicato_externo = validacao.value;
            } else {
                if (situacaoFinal !== "FILIADO_OUTRO_SINDICATO") {
                    payload.uf_sindicato_externo = null;
                } else {
                    payload.uf_sindicato_externo = (payload.uf_sindicato_externo || "").toUpperCase() || null;
                    if (payload.uf_sindicato_externo === "ES") {
                        alert("Para filiação a outro sindicato, a UF do sindicato externo não pode ser ES.");
                        return;
                    }
                }
            }

            // Validação final de campos críticos se presentes
            if (payload.cpf || ehFiliadoEfetivo) {
                if (payload.cpf && payload.cpf.length !== 11) {
                    alert("O CPF deve ter exatamente 11 dígitos.");
                    return;
                }
            }

            try {
                const url = `/api/filiados/${id}`;
                const r = await window.Api.apiFetch(url, { method: "PUT", body: payload });
                const data = await r.json();

                if (r.ok) {
                    alert("Sucesso!");
                    if (window.Utils?.fecharModal) window.Utils.fecharModal("modal-editar-filiado");
                    else document.getElementById("modal-editar-filiado").style.display = "none";
                    await carregarLista();
                } else {
                    const msg = data.message || "Erro ao salvar.";
                    const errorId = data.errorId ? `\n(ID do Erro: ${data.errorId})` : "";
                    alert(msg + errorId);
                }
            } catch (err) { alert("Erro de conexão ao servidor."); }
        };
    }

    async function confirmarArquivar(id) {
        const motivo = prompt("Motivo do arquivamento:");
        if (!motivo) return;
        const r = await window.Api.apiFetch(`/api/filiados/${id}/arquivar`, { method: "POST", body: { motivo } });
        if (r.ok) {
            alert("Arquivado.");
            if (window.Utils?.fecharModal) window.Utils.fecharModal("modal-editar-filiado");
            else document.getElementById("modal-editar-filiado").style.display = "none";
            await carregarLista();
        }
    }

    async function confirmarDesarquivar(id) {
        const motivo = prompt("Motivo do desarquivamento (opcional):") || "Reativado via Web";
        const r = await window.Api.apiFetch(`/api/filiados/${id}/desarquivar`, { method: "POST", body: { motivo } });
        if (r.ok) {
            alert("Desarquivado.");
            if (window.Utils?.fecharModal) window.Utils.fecharModal("modal-editar-filiado");
            else document.getElementById("modal-editar-filiado").style.display = "none";
            await carregarLista();
        }
    }

    async function uploadAvatar(id) {
        const input = document.getElementById("modal-avatar-input");
        const file = input?.files?.[0];
        if (!file) { alert("Selecione um arquivo."); return; }

        const fd = new FormData();
        fd.append("avatar", file);

        try {
            const r = await window.Api.apiFetch(`/api/filiados/${id}/avatar`, { method: "POST", body: fd });
            if (r.ok) {
                const d = await r.json();
                const { resolveApiBase } = window.Utils || {};
                const apiBase = resolveApiBase
                    ? resolveApiBase()
                    : (window.API_BASE_URL || window.ENV_CONFIG?.API_URL || "").replace(/\/+$/, "");

                const finalUrl = d.avatar_url.startsWith('http') ? d.avatar_url : apiBase + d.avatar_url;
                document.getElementById("modal-avatar-preview").src = finalUrl;
                alert("Avatar atualizado.");
                await carregarLista();
            }
        } catch(e) { alert("Erro no upload."); }
    }

    async function removerAvatar(id) {
        if (!confirm("Remover foto?")) return;
        try {
            const r = await window.Api.apiFetch(`/api/filiados/${id}/avatar`, { method: "DELETE" });
            if (r.ok) {
                document.getElementById("modal-avatar-preview").src = "/img/avatar-placeholder.png";
                alert("Foto removida.");
                await carregarLista();
            }
        } catch(e) { alert("Erro ao remover."); }
    }

    function abrirNovoFiliado(container) {
        if (container.style.display === "none") {
            renderizarFormularioNovoFiliado(container);
            container.style.display = "block";
        } else {
            container.style.display = "none";
        }
    }

    function renderizarFormularioNovoFiliado(container) {
        if (!container) return;
        const { gerarCamposDependentes, aplicarMascaraTelefone, aplicarMascaraCPF, aplicarMascaraCEP, aplicarMascaraData } = window.Utils || {};

        container.innerHTML = `
            <div class="filiado-card" style="border-left-color: var(--amarelo);">
                <h3 style="margin-bottom:20px;">👤 Novo Filiado</h3>
                <form id="form-novo-filiado-admin">
                    <div class="ui-card">
                        <div class="field-row">
                            <div class="field-group">
                                <label>Nome</label>
                                <input class="ui-input" name="nome" required>
                            </div>
                            <div class="field-group">
                                <label>Sexo</label>
                                <select class="ui-select" name="sexo">
                                    <option value="" selected>-</option>
                                    <option value="M">♂️ Masculino</option>
                                    <option value="F">♀️ Feminino</option>
                                </select>
                            </div>
                        </div>
                        <div class="field-row">
                            <div class="field-group">
                                <label>Situação Sindical</label>
                                <select class="ui-select" name="situacao_sindical" required style="border: 2px solid var(--primary-color);">
                                    ${SITUACAO_SINDICAL_OPCOES.map(op => {
                                        const label = global.Canon?.SITUACAO_SINDICAL_LABELS?.[op] || op;
                                        return `<option value="${op}" ${op === "FILIADO_SINPRF_ES" ? "selected" : ""}>${label}</option>`;
                                    }).join("")}
                                </select>
                            </div>
                            <div class="field-group" data-uf-sindicato-externo-wrapper style="display:none;">
                                <label>UF do sindicato</label>
                                <select class="ui-select" name="uf_sindicato_externo" style="border: 2px solid var(--primary-color);">
                                    <option value="">Selecione...</option>
                                    ${UFS_BRASILEIRAS.map(ufOpt => `<option value="${ufOpt}">${ufOpt}</option>`).join("")}
                                </select>
                                <small data-uf-sindicato-externo-help style="display:none; color:#8a6d3b;">Para sindicato externo, use preferencialmente UF diferente de ES.</small>
                            </div>
                            <div class="field-group">
                                <label>CPF</label>
                                <input class="ui-input" name="cpf" placeholder="000.000.000-00">
                            </div>
                        </div>
                        <div class="field-row">
                            <div class="field-group">
                                <label>Email</label>
                                <input class="ui-input" type="email" name="email1">
                            </div>
                            <div class="field-group">
                                <label>Telefone 1</label>
                                <input class="ui-input campo-telefone" name="telefone1" placeholder="(00) 00000-0000">
                            </div>
                        </div>
                        <div class="field-row">
                            <div class="field-group">
                                <label>Telefone 2</label>
                                <input class="ui-input campo-telefone" name="telefone2" placeholder="(00) 00000-0000">
                            </div>
                            <div class="field-group">
                                <label>Lotação</label>
                                <select class="ui-select" name="lotacao" style="border: 2px solid var(--primary-color);">
                                    <option value="">Selecione a Lotação...</option>
                                    ${LOTACAO_OPCOES.map(op => `<option value="${op}">${op}</option>`).join("")}
                                </select>
                            </div>
                        </div>
                        <div class="field-row">
                            <div class="field-group">
                                <label>Data Nascimento</label>
                                <input class="ui-input campo-data" name="data_nascimento" placeholder="DD/MM/AAAA">
                            </div>
                            <div class="field-group">
                                <label>Matrícula (SIAPE)</label>
                                <input class="ui-input" name="siape" placeholder="6 ou 7 dígitos" maxlength="7">
                            </div>
                        </div>
                    </div>

                    <div class="ui-card bg-alt">
                        <h3>🏠 Endereço</h3>
                        <div class="address-grid-v2">
                            <div class="edit-group cep-group">
                                <label>CEP</label>
                                <div class="cep-input-wrapper">
                                    <input class="ui-input campo-cep" name="cep" id="new-cep" placeholder="00000-000">
                                    <button type="button" class="cep-search-btn cep-search-icon" title="Buscar endereço pelo CEP" aria-label="Buscar endereço pelo CEP">🔍</button>
                                </div>
                            </div>
                            <div class="edit-group logradouro-group">
                                <label>Logradouro / Bairro</label>
                                <input class="ui-input" name="logradouro_bairro" id="new-logradouro" readonly style="background:#f0f0f0;">
                            </div>
                            <div class="edit-group">
                                <label>Número</label>
                                <input class="ui-input" name="numero">
                            </div>
                            <div class="edit-group">
                                <label>Complemento</label>
                                <input class="ui-input" name="complemento">
                            </div>
                            <div class="edit-group">
                                <label>Cidade</label>
                                <input class="ui-input" name="cidade" id="new-cidade" readonly style="background:#f0f0f0;">
                            </div>
                            <div class="edit-group">
                                <label>UF</label>
                                <input class="ui-input" name="uf" id="new-uf" readonly style="background:#f0f0f0;">
                            </div>
                        </div>
                    </div>
                    <div id="novo-dependentes-container" style="margin-top:15px;"></div>
                    <div style="text-align:right; margin-top:25px;">
                        <button type="button" class="btn btn-outline" onclick="this.closest('.filiado-card').parentElement.style.display='none'">Cancelar</button>
                        <button type="submit" class="btn btn-primary">Criar Cadastro</button>
                    </div>
                </form>
            </div>
        `;

        if (gerarCamposDependentes) {
            gerarCamposDependentes(container.querySelector("#novo-dependentes-container"), "new");
        }

        const form = container.querySelector("#form-novo-filiado-admin");

        const situacaoSelect = form.querySelector('[name="situacao_sindical"]');
        if (situacaoSelect) {
            situacaoSelect.onchange = () => {
                atualizarObrigatoriedadeCampos(form);
                atualizarCampoUfSindicatoExterno(form);
            };
            atualizarObrigatoriedadeCampos(form);
            atualizarCampoUfSindicatoExterno(form);
        }

        const ufSindicatoExternoSelect = form.querySelector('[name="uf_sindicato_externo"]');
        if (ufSindicatoExternoSelect) {
            ufSindicatoExternoSelect.onchange = () => atualizarCampoUfSindicatoExterno(form);
        }

        // Aplicar Máscaras
        if (aplicarMascaraCPF) aplicarMascaraCPF(form.querySelector('input[name="cpf"]'));
        if (aplicarMascaraTelefone) {
            aplicarMascaraTelefone(form.querySelector('input[name="telefone1"]'));
            aplicarMascaraTelefone(form.querySelector('input[name="telefone2"]'));
        }
        if (aplicarMascaraData) aplicarMascaraData(form.querySelector('input[name="data_nascimento"]'));

        const cepInp = form.querySelector("#new-cep");
        const resetarEnderecoNovo = () => {
            const inputLog = document.getElementById("new-logradouro");
            if (inputLog) { inputLog.value = ""; inputLog.readOnly = true; inputLog.style.backgroundColor = "#f0f0f0"; }
            const inputCid = document.getElementById("new-cidade");
            const inputUf  = document.getElementById("new-uf");
            if (inputCid) inputCid.value = "";
            if (inputUf) inputUf.value = "";
        };

        if (cepInp) {
            if (aplicarMascaraCEP) aplicarMascaraCEP(cepInp);
            cepInp.addEventListener("input", resetarEnderecoNovo);
            cepInp.onblur = async () => {
                const cep = (cepInp.value || "").replace(/\D/g, "");
                if (cep.length === 8) {
                    try {
                        const res = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
                        const data = await res.json();
                        if (!data.erro) {
                            const inputLog = document.getElementById("new-logradouro");
                            const temLog = data.logradouro && String(data.logradouro).trim() !== "";
                            const temBai = data.bairro && String(data.bairro).trim() !== "";

                            if (inputLog) {
                                let endTexto = "";
                                if (temLog && temBai) {
                                    endTexto = `${data.logradouro} - ${data.bairro}`;
                                } else if (temLog) {
                                    endTexto = data.logradouro;
                                } else if (temBai) {
                                    endTexto = data.bairro;
                                }
                                inputLog.value = endTexto;

                                const ehCompleto = temLog && temBai;
                                inputLog.readOnly = ehCompleto;
                                inputLog.style.backgroundColor = ehCompleto ? "#f0f0f0" : "#ffffff";
                            }

                            document.getElementById("new-cidade").value = data.localidade || "";
                            document.getElementById("new-uf").value = data.uf || "";
                        } else {
                            resetarEnderecoNovo();
                        }
                    } catch (err) {
                        console.error("Erro busca CEP", err);
                        resetarEnderecoNovo();
                    }
                }
            };
        }

        form.onsubmit = async (e) => {
            e.preventDefault();
            const fd = new FormData(form);
            const payload = {};
            fd.forEach((v, k) => { if (!k.includes("_select")) payload[k] = v; });

            // Normalização de Nomes (Canônico)
            if (payload.nome && global.Canon?.normalizeNome) {
                payload.nome = global.Canon.normalizeNome(payload.nome);
            }
            for (let i = 1; i <= 5; i++) {
                if (payload[`dep${i}_nome`] && global.Canon?.normalizeNome) {
                    payload[`dep${i}_nome`] = global.Canon.normalizeNome(payload[`dep${i}_nome`]);
                }
            }

            const onlyDigits = (v) => global.Formatters ? global.Formatters.onlyDigits(v) : (v || "").toString().replace(/\D/g, "");

            const ehFiliadoEfetivo = payload.situacao_sindical === "FILIADO_SINPRF_ES";

            if (global.Canon?.validarUfSindicatoExterno) {
                const validacao = global.Canon.validarUfSindicatoExterno(payload.uf_sindicato_externo, payload.situacao_sindical);
                if (!validacao.ok) {
                    alert(validacao.message);
                    return;
                }
                payload.uf_sindicato_externo = validacao.value;
            } else {
                if (payload.situacao_sindical !== "FILIADO_OUTRO_SINDICATO") {
                    payload.uf_sindicato_externo = null;
                } else {
                    payload.uf_sindicato_externo = (payload.uf_sindicato_externo || "").toUpperCase() || null;
                    if (payload.uf_sindicato_externo === "ES") {
                        alert("Para filiação a outro sindicato, a UF do sindicato externo não pode ser ES.");
                        return;
                    }
                }
            }

            // Validação e Sanitização CPF
            if (ehFiliadoEfetivo || (payload.cpf && onlyDigits(payload.cpf).length > 0)) {
                const cpfLimp = onlyDigits(payload.cpf);
                if (cpfLimp.length !== 11) {
                    alert("O CPF deve ter exatamente 11 dígitos.");
                    return;
                }
                payload.cpf = cpfLimp;
            } else {
                payload.cpf = null;
            }

            // Sanitização Telefone
            const normalizeTel = (v) => {
                const d = onlyDigits(v);
                return d === "" ? null : d;
            };
            payload.telefone1 = normalizeTel(payload.telefone1);
            payload.telefone2 = normalizeTel(payload.telefone2);

            // Validação explícita de lotação (Task C)
            if (ehFiliadoEfetivo) {
                if (!payload.lotacao || payload.lotacao.trim() === "" || payload.lotacao === "Selecione a Lotação...") {
                    alert("Lotação é obrigatória para filiados ao SINPRF/ES.");
                    return;
                }
            }

            // Conversão Data de Nascimento para ISO
            if (payload.data_nascimento) {
                const iso = global.Formatters ? global.Formatters.parseBRToISO(payload.data_nascimento) : null;
                if (payload.data_nascimento.includes('/') && !iso) {
                    alert("Data de nascimento inválida. Use o formato DD/MM/AAAA.");
                    return;
                }
                if (iso) payload.data_nascimento = iso;
            }

            try {
                const r = await window.Api.apiFetch("/api/filiados", { method: "POST", body: payload });
                if (r.ok) {
                    alert("Criado com sucesso!");
                    container.style.display = "none";
                    await carregarLista();
                } else {
                    const err = await r.json();
                    alert(err.message || "Erro ao criar.");
                }
            } catch (err) { alert("Erro de conexão."); }
        };
    }

    function handleParentescoChange(selectEl, prefixo) {
        const value = selectEl.value;
        const index = selectEl.name.match(/\d+/)[0];
        const inputOutro = document.getElementById(`${prefixo}-dep${index}_parentesco_outro`);
        const inputHidden = document.getElementById(`${prefixo}-dep${index}_parentesco`);

        if (value === "OUTRO") {
            if (inputOutro) inputOutro.style.display = "block";
        } else {
            if (inputOutro) {
                inputOutro.style.display = "none";
                inputOutro.value = "";
            }
            if (inputHidden) inputHidden.value = value;
        }
    }

    // No local declarations of apiFetch here. Using window.Api.apiFetch everywhere.

    global.FiliadosAdmin = {
        VERSION,
        inicializarFiliados,
        abrirModalEdicao,
        canEditFromConciliacao,
        editarDaConciliacao,
        confirmarArquivar,
        confirmarDesarquivar,
        uploadAvatar,
        removerAvatar,
        handleParentescoChange,
        renderizarFormularioNovoFiliado,
        abrirNovoFiliado,
        limparFiltros
    };

})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : self));
