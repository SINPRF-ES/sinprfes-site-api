# SINPRF-CONCILIA-005 — revisão semântica conservadora

Base: 5201a62a460e31193317a8cac10e6696d0471c50.

O D8 pensionista apresenta coluna SIAPE sem comprovação de titularidade ou tipo. Os dois conflitos reproduzidos no CSV histórico têm CPF único, sete dígitos em ambas as fontes, diferença literal e nenhuma equivalência comprovada. Não se infere instituidor, identificação única ou dígito verificador.

Preservar valores D8 pensionista (inclusive 8/9 dígitos como valores não tipados); excluir esses números do índice de candidatos e da comparação legada. CPF único com matrícula interna presente recebe FUNCTIONAL_IDENTIFIER_REVIEW, inclusive se os números forem iguais. Outras fontes continuam com comportamento legado; conflitos de servidor permanecem. A revisão não autoriza alteração. Não se introduz conversão entre tipos, nem se certifica o preenchimento legado como regra oficial universal. A ausência de matrícula interna não cria alerta adicional nesta etapa.

Sem alteração de SQL, autorização, persistência ou migrations. Testes sintéticos: node --test backend/tests/conciliacao-005.test.cjs site/tests/conciliacao-guidance.test.cjs. A homologação real e a certificação de equivalência entre tipos ficam pendentes de evidência documental.
