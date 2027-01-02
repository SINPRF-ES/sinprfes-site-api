"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {access,project,readRows,auditEvent,makeRowsHandler}=require("../src/services/conciliacao/official.rows");
const {parseD8}=require("../src/services/conciliacao/d8.parser");
const {parseSiga}=require("../src/services/conciliacao/siga.parser");
const {selectRows,totals}=require("../../site/public/js/conciliacao-bases-r2");
const env={CONCILIACAO_ENABLED:"true",CONCILIACAO_OPERATIONAL_ENABLED:"true",CONCILIACAO_ALLOWED_USER_IDS:"7",CONCILIACAO_BASES_ROWS_ENABLED:"true",CONCILIACAO_BASES_AUDIT_KEY:"synthetic-test-key-not-production-00000000"};
const employee={id:9,perfil_acesso:"FUNCIONARIO",cpf:"00000000009",nome:"OPERADOR SINTETICO"};
const native=(pension=false)=>Buffer.from(["00001",...(pension?["0000012","00000123"]:["0000123"]),"000000001","ES","PESSOA SINTETICA".padEnd(pension?45:50),"00000000001","00001","1","00000001234","012","000001","TESTE".padEnd(12),"CONTRATO-TESTE".padEnd(20),"01","00000"].join(""));
function sigafile(){
  return {...parseSiga([{page:1,pages:1,reference:"synthetic",rows:[
    {numero:1,cpf:"00000000001",siape:"0000001",nome:"Exemplo Á",nomeGuerra:"A",lotacao:"DEL03",cargo:"POLICIAL RODOVIARIO FEDERAL",situacao:"ATIVO PERMANENTE",vinculo:"SIM"},
    {numero:2,cpf:"00000000002",siape:"0000002",nome:"Exemplo B",lotacao:"DEL01",cargo:"POLICIAL RODOVIARIO FEDERAL",situacao:"APOSENTADO",vinculo:"NAO"},
    {numero:3,cpf:"00000000003",siape:"0000003",nome:"Exemplo C",lotacao:"DEL03",cargo:"POLICIAL RODOVIARIO FEDERAL",situacao:"APOSENTADO",vinculo:"NAO"}]}]),model:"SIGA",document:{sha256:"synthetic"}};
}
test("rows are explicitly gated and existing profile access is preserved",()=>{
  assert.equal(access(employee,env),true);
  assert.equal(access({id:7,perfil_acesso:"ADMIN"},env),true);
  assert.equal(access({id:8,perfil_acesso:"FILIADO"},env),false);
  for(const key of ["CONCILIACAO_ENABLED","CONCILIACAO_BASES_ROWS_ENABLED","CONCILIACAO_BASES_AUDIT_KEY"])assert.equal(access(employee,{...env,[key]:undefined}),false);
  assert.equal(access(employee,{...env,CONCILIACAO_OPERATIONAL_ENABLED:"false"}),false);
});
test("SIGA projection contains all functional rows, no cadastro membership inference",()=>{
  const doc=sigafile(),out=project(doc,{referenceDate:"2026-12-30"});
  assert.equal(out.records,3);assert.equal(out.referenceDate,"2026-12-30");assert.equal(out.competence,null);
  assert.equal(out.rows[0].siape,"0000001");assert.equal(out.rows[0].vinculoAtivo,true);
  assert.equal(out.rows[2].lotacao,"DEL03");assert.equal(out.columns.includes("filiado"),false);
  assert.deepEqual(Object.keys(out.rows[0]).sort(),Object.keys(doc.rows[0]).sort());
});
test("legacy D8 parser projection keeps original IDs and exact cents",()=>{
  const d=parseD8(["Relatório Analítico D8\n12/2026 123 PESSOA SINTETICA R$ 12,34 000.000.000-01 00001 DEL03 SERVIDOR\nTotal de Registros: 1 Valor Total: R$ 12,34 Página: 1 de 1"]);
  const out=project({...d,model:"D8_SERVIDOR",document:{}},{});
  assert.equal(out.rows[0].siape,"0000123");assert.equal(out.rows[0].siapeOriginal,"123");assert.equal(out.totalCentavos,1234);
});
test("real native D8 servidor retains all native keys and multiplicity",async()=>{
  const buffer=Buffer.concat([native(),Buffer.from("\n"),native()]);
  const {data}=await readRows([{buffer}],"D8_SERVIDOR",{competencia:"2026-12"});
  assert.equal(data.records,2);assert.equal(data.totalCentavos,2468);
  assert.equal(data.rows[0]["native.upag"],"000000001");
  assert.equal(data.rows[0].lotacao,null);
  assert.equal(data.rows[0]["native.valor"],"00000001234");
  assert.equal(data.capabilities.exportPersonalData,false);
});
test("real pensionista parser preserves instituition and matrícula identifiers",async()=>{
  const {data}=await readRows([{buffer:native(true)}],"D8_PENSIONISTA",{competencia:"2026-12"});
  assert.equal(data.rows[0]["native.instituidor"],"0000012");
  assert.equal(data.rows[0].siape,"00000123");
  assert.equal(data.rows[0].matriculaInstituidor,"0000012");
});
test("requested model must match document, and native competence is required",async()=>{
  await assert.rejects(readRows([{buffer:native()}],"SIGA",{competencia:"2026-12"}),/DOCUMENT_MODEL_INVALID/);
  await assert.rejects(readRows([{buffer:native()}],"D8_SERVIDOR",{}),/D8_COMPETENCIA_INVALIDA/);
});
test("unknown parser field and excessive rows fail closed",()=>{
  assert.throws(()=>project({model:"SIGA",document:{},rows:[{newField:"x"}]},{}),/BASE_SCHEMA_CHANGED/);
  assert.throws(()=>project({model:"SIGA",document:{},rows:Array(10001).fill({nome:"x"})},{}),/BASE_ROWS_LIMIT/);
});
test("audit emits pseudonyms, no raw identity, name, document hash or row values",()=>{
  const result={documentHash:"SYNTHETIC_SECRET_HASH",data:project(sigafile(),{})};
  const event=auditEvent(employee,"SIGA",result,env.CONCILIACAO_BASES_AUDIT_KEY);
  assert.equal(event.actorRef.length,64);assert.equal(event.documentRef.length,64);
  assert.equal(event.records,3);assert.doesNotMatch(JSON.stringify(event),/00000000009|OPERADOR SINTETICO|SYNTHETIC_SECRET_HASH|Exemplo|DEL03/);
});
function res(){return {headers:{},code:200,body:null,set(k,v){this.headers[k]=v;},status(n){this.code=n;return this;},json(v){this.body=v;return this;}};}
test("denied request never invokes parser",async()=>{
  let called=false;const r=res();
  await makeRowsHandler({env:{},read:async()=>{called=true;}})({user:employee},r);
  assert.equal(r.code,403);assert.equal(called,false);assert.equal(r.headers["Cache-Control"],"no-store");
});
test("authorized response only after audit; audit failure never releases rows",async()=>{
  const read=async()=>({documentHash:"synthetic",data:project(sigafile(),{})});
  const req={user:employee,params:{modelo:"SIGA"},files:[],query:{}};
  let audited=false;const r=res();
  await makeRowsHandler({env,read,logger:{info(){audited=true;}}})(req,r);
  assert.equal(audited,true);assert.equal(r.body.data.records,3);assert.equal(r.headers["Cache-Control"],"no-store");
  const fail=res();await makeRowsHandler({env,read,logger:{info(){throw Error("private audit failure");}}})(req,fail);
  assert.equal(fail.code,500);assert.deepEqual(fail.body,{success:false,code:"BASE_ROWS_FAILED"});
});
test("SIGA DEL03 filter combines with situation independently of cadastro",()=>{
  const d=project(sigafile(),{});
  const rows=selectRows(d.rows,d.columns,"",[{field:"lotacao",op:"eq",value:"DEL03"},{field:"situacao",op:"contains",value:"aposentado"}],null);
  assert.equal(rows.length,1);assert.equal(rows[0].siape,"0000003");
  assert.deepEqual(totals(rows,false),{records:1,totalCentavos:null});
});
test("global search accent insensitive and sorts actual numeric cents",()=>{
  const rows=[{nome:"Á",siape:"00001",centavos:100},{nome:"A",siape:"00002",centavos:9},{nome:"B",siape:"00003",centavos:7}];
  const filtered=selectRows(rows,["nome","siape","centavos"],"a",[],{field:"centavos"});
  assert.deepEqual(filtered.map(r=>r.siape),["00002","00001"]);
  assert.deepEqual(totals(filtered,true),{records:2,totalCentavos:109});
  assert.equal(selectRows(rows,["siape"],"00003",[],null).length,1);
});
