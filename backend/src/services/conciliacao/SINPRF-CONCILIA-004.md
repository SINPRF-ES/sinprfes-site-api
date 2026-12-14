# SINPRF-CONCILIA-004 — inteligibilidade administrativa

Base: `5898a3d3b005507bf4b2d88bb2cfa2db774beb45`.

A interface institucional explica as 22 categorias previstas em `preview.js` e `identity.js`, incluindo as 17 anteriormente observadas e categorias excepcionais. A orientação é vinculada à categoria da ocorrência, não ao status genérico de identidade. A comparação exibe campos relevantes; destaca a divergência SIAPE usando a mesma normalização do motor e valores de regras explícitas. CPF permanece mascarado, sem inferência por sufixo. Ausência de fonte é distinta de ausência de registro. Evidências completas permanecem expansíveis; candidatos são deduplicados exclusivamente pelo ID. A decisão administrativa permanece temporária, em memória.

Nenhum motor, parser, consulta SQL, contrato de resposta, mecanismo de autorização ou persistência foi alterado. A categoria CPF documental inválido informa que a resposta existente não identifica a linha individual; não inventa evidência. A interface não declara equivalência semântica de todos os campos, pois a resposta atual não fornece evidências completas para isso.

Teste local: `node --test site/tests/conciliacao-guidance.test.cjs`. Homologação autenticada da nova interface e regressão Jest integral ainda pendentes quando as dependências não estiverem disponíveis. Não publicar sem autorização específica.

Ensaio Chromium com respostas sintéticas: `python site/tests/conciliacao-guidance-browser.py` (Python Playwright e Chromium disponíveis). Verificados 22 códigos, fallback, destaque SIAPE, deduplicação e decisão em memória; sem erros JavaScript. Não substitui o teste institucional real.
