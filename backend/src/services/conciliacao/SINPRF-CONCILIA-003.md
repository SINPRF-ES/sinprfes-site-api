# SINPRF-CONCILIA-003 — Preparação institucional (commit 24)

Baseline: `68aa9aea355bd00d6f1a49e652447ffe73122d09`.
A missão 002 preserva 191/191 testes, 19/19 suites e homologação visual de sete combinações (10/12/2026). Não foram repetidos nesta etapa. Nenhuma alteração no motor, permissões ou interface.

## P5 — Homologação laboratorial das permissões

Conforme recibo do executor Windows apresentado pelo titular em 11/12/2026:

- PostgreSQL portátil, cluster sintético novo, conexão exclusivamente loopback.
- Roteador real de conciliação com os mesmos middlewares e permissão do portal; verificação JWT e consulta de perfil reais. Emissão de tokens sintética; login e 2FA completos não testados.
- FUNCIONARIO: HTTP 200 com um único D8; FILIADO: HTTP 403 por requisição direta à API.
- Isolamento, banco em somente leitura, cadastro inalterado e ausência de persistência: PASS. Duas consultas de autenticação e uma consulta cadastral.
- Recibo `RECIBO.json`, SHA-256 informado pelo executor: `72F71ED211FF8BFD7D4A4DABA21CAEC7A4DAA40A285B35D56A9A7E5EBC5684D3`. Arquivo original deve permanecer fora do Git; a cópia local deve ser verificada por hash.

A cobertura parcial limita as conclusões às fontes analisadas. Nenhuma exigência de SIGA para conciliação com D8. SIMULATION/NONE permanecem inalterados.

## P6 — Dependência de execução

Railway: backend via Dockerfile, frontend via Railpack, ambos configurados para main; PostgreSQL série 17. Consulta de configuração somente leitura, sem valores de variáveis. Não foi verificado o esquema vivo nem executado comando em produção.

O Dockerfile instala explicitamente poppler-utils e executa pdftotext -v durante a construção. A instalação anterior não era garantida. Build e teste de execução da imagem ainda pendentes até obtenção de evidência de executor Docker descartável; não iniciar o portal nem fornecer credenciais de produção para esse teste.

## P7/P8 — Barreiras restantes

Inspeção estática não substitui homologação Web/PWA integrada. Validar fluxo real de login/2FA, esquema institucional e integração em ambiente isolado; preservar backup pré-publicação e obter autorizações específicas de push, merge e deploy. Nenhum deles autorizado nesta etapa. Sem acesso ou alteração de dados de produção. Não incluir PDFs, CSVs, credenciais ou dados cadastrais no commit.

## Release controlada — 11/12/2026

Decisão posterior do titular: substituir a repetição de homologações pela liberação incremental em produção. Base estável `044af4868fd92e7da2499db28274963d11ddc898`; origem `ba952bfa76dda77acc7787248b8aca801f6b01e6`. A integração dos 46 caminhos da conciliação reproduziu a árvore do checkpoint 24 antes da adição do piloto. Sem alterações em migrações, dependências JS, motor, regras ou autenticação global. A homologação P5 anterior não abrange a nova restrição de piloto.

O piloto é negado por padrão. Para habilitar exclusivamente uma conta, configurar no backend `CONCILIACAO_ENABLED=true` e `CONCILIACAO_ALLOWED_USER_IDS` com exatamente um ID cadastral institucional confirmado pelo administrador (não CPF, nome, token ou perfil). Apesar do nome plural, listas e curingas são rejeitados nesta release. A permissão `EDIT_FILIADO` e a autenticação existentes continuam obrigatórias; o ID provém do usuário autenticado pelo servidor. A consulta de disponibilidade e a simulação passam pelo mesmo controle; o botão só aparece após resposta afirmativa do backend. A página estática não é uma barreira de autorização. Não registrar IDs reais nos artefatos.

Antes de qualquer publicação: preservar backup recuperável e confirmar novamente a main e os deployments de retorno. Build Docker e `pdftotext` na imagem são requisitos de liberação; a disponibilidade de Poppler no host não comprova a imagem. Confirmar que nenhum procedimento de startup aplica migrações pendentes; não iniciar se não for possível garantir essa condição. Após autorização específica, liberar apenas a conta do titular, verificar portal e healthchecks, um D8 com SIMULATION/NONE, ausência de alteração cadastral e bloqueio pela API de uma sessão legítima sem permissão; não usar dados reais nos recibos. A ausência de migrações novas no diff não prova ausência de migrações pendentes do ambiente. Não ampliar acesso automaticamente.

Retorno: desabilitar o piloto se possível e retornar API e site à combinação estável identificada na consulta Railway: API `e18358c9-244f-4780-82d3-52452c5304dc`, site `b2cea155-c450-48c6-b424-3721bee00133`. Reconfirmar rollback disponível imediatamente antes da publicação; suspender novas publicações automáticas durante o retorno; validar healthchecks e portal. Não restaurar banco automaticamente. Nenhum push, merge remoto ou deploy nesta preparação local.
