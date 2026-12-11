# SINPRF-CONCILIA-002 — Encerramento tecnico laboratorial

Homologacao visual integral declarada por Marcelo Favero em 10/12/2026.
Checkpoint anterior ao commit 23: 3decafcfbca14c10b7211e6d93f2433ed9f808cc.
Regressao oficial isolada: 191/191 testes, 19/19 suites, zero falhas e zero testes ignorados (26,117 s).

## Operacao e cobertura

O cadastro institucional e a fonte obrigatoria. Aceita-se qualquer combinacao nao vazia dos tres modelos PDF: SIGA, D8 servidores e D8 pensionistas. O reconhecimento ocorre pelo conteudo, nao pelo nome ou ordem dos arquivos. Limite: 30 MB por documento e 90 MB no total. Modelos duplicados e competencias D8 divergentes sao rejeitados.

Quando apenas parte das fontes e enviada, o resultado vale exclusivamente para os documentos analisados. Fonte ausente nao equivale a pessoa ausente. Verificacoes cruzadas dependem das fontes necessarias; ausencia geral de cadastro exige cobertura completa. A competencia mensal fica nao informada quando somente SIGA e enviado. O resultado e simulacao, sem aplicacao automatica, persistencia de decisoes ou exportacao de dados pessoais.

| Fontes | Ocorrencias | Categorias | API e visual |
|---|---:|---:|---|
| SIGA | 283 | 11 | PASS |
| D8 servidores | 6 | 4 | PASS |
| D8 pensionistas | 3 | 2 | PASS |
| SIGA + D8 servidores | 304 | 14 | PASS |
| SIGA + D8 pensionistas | 286 | 12 | PASS |
| Ambos os D8 | 9 | 5 | PASS |
| Todas | 335 | 17 | PASS |

Os resultados anteriores de 304 e 335 foram preservados. Os numeros sao referencia dos documentos homologados, nao previsao universal.

## Limites da homologacao

O adaptador foi anteriormente homologado com PostgreSQL descartavel e dados sinteticos. A ultima regressao HTTP e a homologacao visual flexivel utilizaram cadastro local de referencia e autenticacao simulada; nao representam teste da autenticacao real do portal nem da integracao institucional efetiva com PostgreSQL. O CSV usado como fixture local nao e fonte da interface institucional de producao.

Antes de qualquer deploy: validar os perfis e permissoes reais do portal, integracao efetiva com PostgreSQL e esquema institucional, leitura sem mutacao, interface Web/PWA no ambiente institucional e disponibilidade das dependencias de extracao PDF. Preservar backup e obter autorizacao especifica para deploy. Sem push, merge ou deploy nesta etapa.

Evidencias originais de regressao preservadas fora do repositorio. Nao incluir PDFs, CSVs, registros cadastrais, credenciais ou logs brutos no commit.
