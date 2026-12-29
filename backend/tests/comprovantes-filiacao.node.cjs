"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { emitir, validar, elegivel, cpfMascarado, hashCodigo } = require("../src/services/comprovantes-filiacao.service");
const membro = { id:42, nome:"Filiada Exemplo da Silva", cpf:"00000001234", situacao_sindical:"FILIADO_SINPRF_ES", arquivado_em:null, bloqueado:false };
const codigo = "1234567890ABCDEF1234567890ABCDEF";
const emitido = new Date("2026-12-29T03:00:00Z");
const expirado = new Date("2027-03-29T03:00:00Z");
function mock(row = membro) {
  const calls = [];
  const client = { async query(sql,args) { calls.push([sql,args]); return { rows: sql.startsWith("SELECT") ? (row ? [row] : []) : [] }; }, release(){calls.push(["release"]);} };
  return {calls,pool:{connect:async()=>client}};
}
test("CPF revela apenas os quatro dígitos finais",()=>{
  assert.equal(cpfMascarado(membro.cpf),"***.***.*12-34");
});
test("eligibilidade sindical estrita, sem distinção de situação funcional",()=>{
  assert.equal(elegivel(membro),true);
  for(const situacao_sindical of ["NAO_FILIADO","FILIADO_OUTRO_SINDICATO","DESFILIADO",null]) assert.equal(elegivel({...membro,situacao_sindical}),false);
  assert.equal(elegivel({...membro,arquivado_em:new Date()}),false);
  assert.equal(elegivel({...membro,bloqueado:true}),false);
  assert.equal(elegivel({...membro,cpf:"123"}),false);
});
test("emissão usa ID autenticado, bloqueia linha, mascara CPF e grava hash somente após PDF",async()=>{
  const {pool,calls}=mock();
  const pdf=await emitir({pool,filiadoId:42,agora:()=>emitido,gerarCodigo:()=>codigo,gerarPdf:async d=>{
    assert.equal(d.nome,membro.nome);
    assert.equal(d.cpfMascarado,"***.***.*12-34");
    assert.equal(d.emitidoEm,emitido);
    assert.deepEqual(d.expiraEm,expirado);
    assert.equal(d.urlValidacao,"https://sinprfes.org.br/validar-comprovante.html#"+codigo);
    assert.equal(calls.length,2);
    return Buffer.from("%PDF-sintetico");
  }});
  assert.ok(Buffer.isBuffer(pdf));
  assert.match(calls[1][0],/FOR UPDATE/);
  assert.deepEqual(calls[1][1],[42]);
  assert.deepEqual(calls[2][1],[hashCodigo(codigo),42,emitido,expirado]);
  assert.deepEqual(calls.slice(-2).map(c=>c[0]),["COMMIT","release"]);
});
test("nenhuma emissão para cadastro não vigente",async()=>{
  const {pool,calls}=mock({...membro,situacao_sindical:"NAO_FILIADO"});
  assert.equal(await emitir({pool,filiadoId:42,gerarPdf:()=>assert.fail()}),null);
  assert.deepEqual(calls.slice(-2).map(c=>c[0]),["ROLLBACK","release"]);
});
test("falha no PDF reverte transação e não registra emissão",async()=>{
  const {pool,calls}=mock();
  await assert.rejects(emitir({pool,filiadoId:42,gerarPdf:async()=>{throw Error("mock");}}));
  assert.equal(calls.some(c=>c[0].startsWith("INSERT")),false);
  assert.deepEqual(calls.slice(-2).map(c=>c[0]),["ROLLBACK","release"]);
});
test("código inválido ou busca por nome não consulta o banco",async()=>{
  const pool={query:()=>assert.fail()};
  for(const body of [{nome:membro.nome},{codigo:"42",nome:membro.nome,finalCpf:"1234"},{codigo,nome:membro.nome,finalCpf:"12345678900"}]) assert.deepEqual(await validar({pool,body}),{valido:false});
});
test("validação compara dados sem revelar nome/CPF; SQL exige vigência e revogação",async()=>{
  const calls=[];
  const pool={query:async(sql,args)=>{calls.push([sql,args]);return {rows:[{...membro,emitido_em:emitido,expira_em:expirado}]}}};
  assert.deepEqual(await validar({pool,body:{codigo,nome:"  filiada exemplo da silva ",finalCpf:"1234"}}),{valido:true,emitidoEm:emitido,expiraEm:expirado});
  const [sql,args]=calls[0];
  assert.match(sql,/revogado_em IS NULL/);assert.match(sql,/expira_em > CURRENT_TIMESTAMP/);
  assert.match(sql,/situacao_sindical = 'FILIADO_SINPRF_ES'/);assert.match(sql,/arquivado_em IS NULL/);
  assert.deepEqual(args,[hashCodigo(codigo)]);
  for(const body of [{codigo,nome:"Outro nome",finalCpf:"1234"},{codigo,nome:membro.nome,finalCpf:"0000"}]) assert.deepEqual(await validar({pool,body}),{valido:false});
});
test("inexistente, expirado e revogado recebem a mesma resposta sem dados",async()=>{
  const pool={query:async()=>({rows:[]})};
  assert.deepEqual(await validar({pool,body:{codigo,nome:membro.nome,finalCpf:"1234"}}),{valido:false});
});
test("emissões repetidas têm códigos aleatórios distintos",async()=>{
  const {pool,calls}=mock();
  for(let i=0;i<2;i++) await emitir({pool,filiadoId:42,gerarPdf:async()=>Buffer.from("%PDF-sintetico")});
  const hashes=calls.filter(c=>c[0].startsWith("INSERT")).map(c=>c[1][0]);
  assert.equal(hashes.length,2);assert.notEqual(hashes[0],hashes[1]);
});
