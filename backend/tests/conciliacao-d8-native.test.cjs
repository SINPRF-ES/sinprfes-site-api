'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
    parseNativeD8,
    detectNativeD8
} = require('../src/services/conciliacao/d8.native.parser');

function fixture(pension = false) {
    return [
        '00001',
        '0000123',
        ...(pension ? ['00000456'] : []),
        '000000001',
        'ES',
        'PESSOA SINTETICA'.padEnd(pension ? 45 : 50),
        '00000000001',
        '00001',
        '1',
        '00000001234',
        '012',
        '000001',
        'TESTE'.padEnd(12),
        'CONTRATO-TESTE'.padEnd(20),
        '01',
        '00000'
    ].join('');
}

const parse = text =>
    parseNativeD8(Buffer.from(text), '12/2026');

test('Servidor: largura e deteccao', () => {
    assert.equal(fixture().length, 149);
    assert.equal(
        detectNativeD8(Buffer.from(fixture())),
        'SERVIDOR'
    );
});

test('Pensionista: largura e deteccao', () => {
    assert.equal(fixture(true).length, 152);
    assert.equal(
        detectNativeD8(Buffer.from(fixture(true))),
        'PENSIONISTA'
    );
});

test('Preserva zeros e centavos', () => {
    const result = parse(fixture());
    assert.equal(result.rows[0].siape, '0000123');
    assert.equal(result.rows[0].cpf, '00000000001');
    assert.equal(result.totalCentavos, 1234);
});

test('Distingue pensionista e instituidor', () => {
    const row = parse(fixture(true)).rows[0];
    assert.equal(row.siape, '00000456');
    assert.equal(row.matriculaInstituidor, '0000123');
});

test('CRLF', () => {
    assert.equal(
        parse(fixture() + '\r\n' + fixture() + '\r\n')
            .rows.length, 2
    );
});

test('LF', () => {
    assert.equal(
        parse(fixture() + '\n' + fixture()).rows.length, 2
    );
});

test('Sem terminador final', () => {
    assert.equal(parse(fixture()).rows.length, 1);
});

test('Rejeita mistura de leiautes', () => {
    assert.throws(
        () => parse(fixture() + '\n' + fixture(true)),
        /D8_LARGURA_INVALIDA/
    );
});

test('Rejeita truncamento', () => {
    assert.throws(
        () => parse(fixture().slice(0, -1)),
        /D8_LEIAUTE_INVALIDO/
    );
});

test('Rejeita linha vazia interna', () => {
    assert.throws(
        () => parse(fixture() + '\n\n' + fixture()),
        /D8_LARGURA_INVALIDA/
    );
});

test('Rejeita competencia ausente', () => {
    assert.throws(
        () => parseNativeD8(Buffer.from(fixture())),
        /D8_COMPETENCIA_INVALIDA/
    );
});

test('Rejeita competencia invalida', () => {
    assert.throws(
        () => parseNativeD8(Buffer.from(fixture()), '13/2026'),
        /D8_COMPETENCIA_INVALIDA/
    );
});

test('Preserva multiplicidade dos registros', () => {
    const result = parse(fixture() + '\n' + fixture());
    assert.equal(result.rows.length, 2);
    assert.equal(result.totalCentavos, 2468);
});

test('UPAG nao e lotacao SIGA', () => {
    const row = parse(fixture()).rows[0];
    assert.equal(row.native.upag, '000000001');
    assert.equal(row.lotacao, null);
});

test('Rejeita codificacao nao autorizada', () => {
    assert.throws(
        () => parse(fixture().replace('PESSOA', 'PESSOÁ')),
        /D8_CODIFICACAO_INVALIDA/
    );
});

test('Rejeita campo numerico invalido', () => {
    assert.throws(
        () => parse('X' + fixture().slice(1)),
        /D8_CAMPO_INVALIDO_orgao/
    );
});

test('Nao reconhece PDF como D8 nativo', () => {
    assert.equal(
        detectNativeD8(Buffer.from('%PDF-1.7')),
        null
    );
});

test('SHA256 deterministico', () => {
    assert.equal(
        parse(fixture()).sha256,
        parse(fixture()).sha256
    );
});