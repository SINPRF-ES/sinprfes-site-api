# SINPRF-ES - Conciliacao cadastral

## Missao

SINPRF-CONCILIA-001

Branch: feat/conciliacao-cadastral

Checkpoint R3.1: 32a9e8b

## Finalidade

Comparar o cadastro sindical com os documentos SIGA,
D8 servidores e D8 pensionistas, identificando
divergencias para revisao administrativa.

## Estado operacional

Modulo experimental de laboratorio.

- Modo exclusivo: SIMULATION.
- Persistencia cadastral: NONE.
- Aplicacao automatica: desabilitada.
- Decisoes administrativas: memoria do navegador.
- Nenhuma integracao definitiva com producao.

## Fontes documentais

- Cadastro interno: CSV.
- SIGA: PDF com reconstrucao geometrica de colunas.
- D8 servidores: PDF.
- D8 pensionistas: PDF.

O PDF e processado localmente com pdftotext (Poppler).

## Regras de identidade

CPF valido constitui a referencia primaria.

SIAPE e nome auxiliam a identificacao de candidatos.

Identidades ambiguas ou conflitantes exigem revisao.

Nao selecionar arbitrariamente um candidato quando
existirem multiplas correspondencias.

## Regra de lotacao

DEL01 a DEL04 e suas variantes NPF correspondem
as respectivas delegacias.

RECDEX-ES corresponde a NENHUMA, pois servidores
cedidos nao integram a base de aparelhamento
da unidade de trabalho.

Demais unidades organizacionais validas do ES
correspondem a SEDE.

Unidades vazias ou invalidas nao recebem
classificacao automatica de lotacao.

A conciliacao nao altera a distribuicao financeira.

## Mesa administrativa

Cada ocorrencia pode receber uma classificacao:

- PENDING
- ACCEPTED
- REJECTED
- WAITING_DOCUMENTS
- IDENTITY_UNCONFIRMED

Aceitacao e rejeicao sao decisoes conclusivas
exclusivamente para fins da simulacao.

Documentacao pendente e identidade nao confirmada
continuam exigindo providencias.

O progresso e apresentado globalmente e por categoria.

Observacoes e decisoes permanecem apenas em memoria.

## Interface HTTP experimental

Endereco: http://127.0.0.1:18765/

GET /
  Interface administrativa local.

POST /conciliacao/simular
  Processamento documental e resumo agregado.

GET /conciliacao/revisar?categoria=UNIT_REVIEW
  Comparacao individual da categoria solicitada.

## Execucao local

Configurar CONCILIACAO_DOCS com o diretorio dos
documentos de entrada utilizados pelo laboratorio.

Disponibilizar pdftotext no PATH.

Executar a partir da raiz do repositorio:

    node backend/src/services/conciliacao/lab.http.js

O servidor experimental utiliza exclusivamente loopback.

## Evidencias de homologacao

Competencia documental: novembro de 2026.

- Cadastro: 544 registros.
- SIGA: 649 registros.
- D8 servidores: 435 registros.
- D8 pensionistas: 4 registros.
- Ocorrencias antes da regra de lotacao: 454.
- Ocorrencias apos a regra de lotacao: 335.
- Lotacoes nao mapeadas antes da correcao: 129.
- Lotacoes nao mapeadas apos a correcao: 0.
- Categorias verificadas via HTTP: 17 de 17.
- Ocorrencias retornadas: 335 de 335.
- Ocorrencias totalmente sem contexto: 0.
- Regressao final comprovada: 121 testes em 13 suites.

A cobertura documental nao comprova, isoladamente,
a exatidao de todas as correspondencias individuais.

## Limitacoes

A referencia temporal do SIGA deve ser confirmada.

Instituidores e pensionistas nao devem ser vinculados
por mera coincidencia de quantidade ou nome.

A homologacao tecnica nao equivale a autorizacao
para aplicar propostas cadastrais.

A interface experimental nao constitui integracao
institucional definitiva.

## Governanca

Nao incluir documentos reais, exportacoes cadastrais
ou dados pessoais nos commits.

Nao executar merge, push ou deploy sem autorizacao.

Nao modificar outros modulos ou projetos.

Preservar os checkpoints locais e os testes aprovados.

## Encerramento tecnico

Data: 09/12/2026.

Checkpoint R3.1: 32a9e8b.

Commit da correcao de CPF: 1cdbff1b41b02b974dc2c092c8ba4131e36c1e3a.

### Complementacao de CPF

O motor apresenta o valor documental proposto
nas 72 ocorrencias de complementacao.

A interface de revisao apresenta CPF mascarado.

### Pensionistas e instituidores

Diagnostico documental:

- D8 pensionistas: 4 registros.
- SIGA instituidores: 84 registros.
- Correspondencias diretas por CPF: 0.
- Correspondencias diretas por SIAPE: 0.
- Campos extraidos de referencia ao instituidor: 0.

A relacao pensionista-instituidor permanece
sujeita exclusivamente a revisao documental manual.

### Validacao e entrega

- 121 testes aprovados em 13 suites.
- 17 categorias disponibilizadas via HTTP.
- 335 ocorrencias disponibilizadas.
- Nenhuma ocorrencia totalmente sem contexto.
- Nenhuma alteracao cadastral aplicada.

A homologacao tecnica do laboratorio nao equivale
a homologacao individual de todas as propostas.

A integracao institucional, persistencia e aplicacao
de alteracoes permanecem fora desta entrega.
