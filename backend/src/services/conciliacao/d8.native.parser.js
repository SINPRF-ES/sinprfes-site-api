'use strict';

const crypto = require('node:crypto');

const LAYOUTS = Object.freeze({
    149: {
        tipo: 'SERVIDOR',
        orgao: [1,5],
        matricula: [6,12],
        upag: [13,21],
        uf: [22,23],
        nome: [24,73],
        cpf: [74,84],
        rubrica: [85,89],
        sequencia: [90,90],
        valor: [91,101],
        prazo: [102,104],
        ug: [105,110],
        categoria: [111,122],
        contrato: [123,142],
        assunto: [143,144],
        percentual: [145,149]
    },
    152: {
        tipo: 'PENSIONISTA',
        orgao: [1,5],
        instituidor: [6,12],
        matricula: [13,20],
        upag: [21,29],
        uf: [30,31],
        nome: [32,76],
        cpf: [77,87],
        rubrica: [88,92],
        sequencia: [93,93],
        valor: [94,104],
        prazo: [105,107],
        ug: [108,113],
        categoria: [114,125],
        contrato: [126,145],
        assunto: [146,147],
        percentual: [148,152]
    }
});

function fail(code, line = null) {
    const error = new Error(
        line === null ? code : `${code}: linha ${line}`
    );
    error.code = code;
    error.line = line;
    throw error;
}

function splitRecords(buffer) {
    if (!Buffer.isBuffer(buffer) || buffer.length === 0)
        fail('D8_ARQUIVO_VAZIO');

    if (buffer.length > 30 * 1024 * 1024)
        fail('D8_LIMITE_EXCEDIDO');

    for (const byte of buffer) {
        if (byte !== 10 && byte !== 13 &&
            (byte < 32 || byte > 126))
            fail('D8_CODIFICACAO_INVALIDA');
    }

    const text = buffer.toString('ascii');

    if (/\r(?!\n)/.test(text))
        fail('D8_TERMINADOR_INVALIDO');

    const lines = text.split(/\r?\n/);

    if (lines.at(-1) === '') lines.pop();

    return lines;
}

function parseNativeD8(buffer, competence) {
    if (typeof competence !== 'string' ||
        !/^(0[1-9]|1[0-2])\/[0-9]{4}$/.test(competence))
        fail('D8_COMPETENCIA_INVALIDA');

    const lines = splitRecords(buffer);
    const width = lines[0].length;
    const layout = LAYOUTS[width];

    if (!layout) fail('D8_LEIAUTE_INVALIDO', 1);

    let totalCentavos = 0;

    const rows = lines.map((line, index) => {
        const number = index + 1;

        if (line.length !== width)
            fail('D8_LARGURA_INVALIDA', number);

        const fields = {};

        for (const [key, range] of Object.entries(layout)) {
            if (key === 'tipo') continue;

            fields[key] = line.slice(range[0] - 1, range[1]);
        }

        const numeric = [
            'orgao', 'matricula', 'upag', 'cpf',
            'rubrica', 'sequencia', 'valor', 'prazo',
            'ug', 'assunto', 'percentual'
        ];

        if (width === 152) numeric.push('instituidor');

        for (const key of numeric) {
            if (!/^[0-9]+$/.test(fields[key]))
                fail(`D8_CAMPO_INVALIDO_${key}`, number);
        }

        if (!fields.nome.trim())
            fail('D8_NOME_VAZIO', number);

        if (!/^[A-Z]{2}$/.test(fields.uf))
            fail('D8_UF_INVALIDA', number);

        const centavos = Number(fields.valor);

        totalCentavos += centavos;

        if (!Number.isSafeInteger(totalCentavos))
            fail('D8_TOTAL_FORA_DO_LIMITE', number);

        return {
            competence,
            tipo: layout.tipo,
            siape: fields.matricula,
            siapeOriginal: fields.matricula,
            matriculaInstituidor: fields.instituidor ?? null,
            nome: fields.nome.trim(),
            cpf: fields.cpf,
            orgao: fields.orgao,
            lotacao: null,
            centavos,
            linha: number,
            native: fields
        };
    });

    return {
        competence,
        type: layout.tipo,
        format: 'D8_NATIVE',
        recordWidth: width,
        totalCentavos,
        sha256: crypto.createHash('sha256')
            .update(buffer).digest('hex'),
        rows
    };
}

function detectNativeD8(buffer) {
    try {
        const lines = splitRecords(buffer);
        const width = lines[0].length;

        if (!LAYOUTS[width]) return null;

        if (!lines.every(line => line.length === width))
            return null;

        parseNativeD8(buffer, '01/2000');

        return LAYOUTS[width].tipo;
    } catch {
        return null;
    }
}

module.exports = {
    parseNativeD8,
    detectNativeD8
};