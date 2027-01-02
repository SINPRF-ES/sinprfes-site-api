const test=require("node:test");
const assert=require("node:assert/strict");
const {parseOptions,describeSources}=require("../src/services/conciliacao/official.bases");
test("competence and SIGA reference are independent",()=>{
  assert.deepEqual(parseOptions({competencia:"2026-12",referencia:"2027-01-01"}),{competence:"12/2026",referenceDate:"2027-01-01"});
  assert.deepEqual(parseOptions({referencia:"2026-12-30"}),{referenceDate:"2026-12-30"});
});
test("invalid and ambiguous dates rejected",()=>{
  for(const referencia of ["2026-02-30","2026-13-01",["2026-01-01"],"2026-01-01x"]) assert.throws(()=>parseOptions({referencia}));
  for(const competencia of ["2026-13","12/2026",["2026-12"]]) assert.throws(()=>parseOptions({competencia}));
});
test("SIGA alone exposes metadata, not personal rows, and stays independent",()=>{
  const doc={model:"SIGA",document:{sha256:"synthetic"},rows:[{nome:"EXEMPLO",cpf:"00000000000",siape:"0000001",lotacao:"DEL03"}]};
  const out=describeSources([doc],{coverage:"PARTIAL",siga:doc},{referenceDate:"2026-12-30"});
  assert.equal(out.competence,null);
  assert.equal(out.documents[0].records,1);
  assert.equal(out.documents[0].referenceDate,"2026-12-30");
  assert.equal(out.documents[0].totalCentavos,null);
  assert.deepEqual(out.documents[0].fields,["cpf","lotacao","nome","siape"]);
  assert.equal(out.capabilities.queryRows,false);
  assert.doesNotMatch(JSON.stringify(out),/EXEMPLO|00000000000|DEL03|synthetic/);
});
test("D8 native exposes native field schema and numeric totals without row values",()=>{
  const doc={model:"D8_PENSIONISTA",competence:"12/2026",document:{format:"D8_NATIVE"},totalCentavos:12345,rows:[{cpf:"00000000000",native:{instituidor:"0000001",upag:"000000002"}}]};
  const out=describeSources([doc],{coverage:"PARTIAL",d8Pensionista:doc},{referenceDate:"2026-12-30"});
  assert.equal(out.competence,"2026-12");
  assert.equal(out.documents[0].referenceDate,null);
  assert.equal(out.documents[0].totalCentavos,12345);
  assert.deepEqual(out.documents[0].fields,["cpf","native.instituidor","native.upag"]);
  assert.doesNotMatch(JSON.stringify(out),/00000000000|000000002/);
});
test("document order is retained and coverage stays partial",()=>{
  const a={model:"D8_SERVIDOR",competence:"12/2026",document:{},rows:[{}],totalCentavos:100};
  const b={model:"SIGA",document:{},rows:[{},{}]};
  const out=describeSources([b,a],{coverage:"PARTIAL",d8Servidor:a,siga:b},{});
  assert.deepEqual(out.documents.map(d=>d.model),["SIGA","D8_SERVIDOR"]);
  assert.equal(out.coverage,"PARTIAL");
});
test("real native parser: inspection is independent of cadastro and rejects duplicates",async()=>{
  const {inspectUploads}=require("../src/services/conciliacao/official.bases");
  const buffer=Buffer.from(["00001","0000123","000000001","ES","PESSOA SINTETICA".padEnd(50),"00000000001","00001","1","00000001234","012","000001","TESTE".padEnd(12),"CONTRATO-TESTE".padEnd(20),"01","00000"].join(""));
  const file={buffer,originalname:"sem-extensao"};
  const result=await inspectUploads([file],{competencia:"2026-12"});
  assert.equal(result.documents[0].model,"D8_SERVIDOR");
  assert.equal(result.documents[0].totalCentavos,1234);
  assert.equal(result.documents[0].records,1);
  assert.equal(result.persistence,"NONE");
  assert.doesNotMatch(JSON.stringify(result),/PESSOA SINTETICA|00000000001|CONTRATO-TESTE/);
  await assert.rejects(inspectUploads([file,file],{competencia:"2026-12"}),/DOCUMENT_DUPLICATE/);
  await assert.rejects(inspectUploads([file],{}),/D8_COMPETENCIA_INVALIDA/);
});
test("handler returns no-store and sanitized errors for an invalid document",async()=>{
  const {inspectHandler}=require("../src/services/conciliacao/official.bases");
  const headers={};let status,body;
  const res={set(k,v){headers[k]=v;},status(n){status=n;return this;},json(v){body=v;return this;}};
  await inspectHandler({files:[{buffer:Buffer.from("BAD INPUT"),originalname:"PRIVATE-FILENAME"}],query:{competencia:"2026-12"}},res);
  assert.equal(headers["Cache-Control"],"no-store");
  assert.equal(status,400);
  assert.deepEqual(body,{success:false,code:"BASE_DOCUMENT_INVALID"});
});
