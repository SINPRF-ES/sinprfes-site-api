"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {exportAccess,issueToken,verifyToken,parseSelection,select,csv,xlsx,makeExportHandler}=require("../src/services/conciliacao/official.export");
const {makeRowsHandler}=require("../src/services/conciliacao/official.rows");
const {selectRows,exportSelection}=require("../../site/public/js/conciliacao-bases-r2");
const env={CONCILIACAO_ENABLED:"true",CONCILIACAO_OPERATIONAL_ENABLED:"true",CONCILIACAO_BASES_ROWS_ENABLED:"true",CONCILIACAO_BASES_EXPORT_ENABLED:"true",CONCILIACAO_BASES_AUDIT_KEY:"synthetic-test-audit-key-not-for-production"};
const user={id:9,perfil_acesso:"FUNCIONARIO",nome:"OPERADOR SINTETICO"};
const result={documentHash:"synthetic-document-hash",data:{model:"D8_SERVIDOR",format:"D8_NATIVE",competence:"12/2026",referenceDate:null,records:3,columns:["cpf","siape","nome","centavos","native.valor","lotacao"],rows:[
  {cpf:"00000000001",siape:"0000001",nome:"=FORMULA",centavos:1234,"native.valor":"00000001234",lotacao:"DEL03"},
  {cpf:"00000000002",siape:"0000002",nome:"PESSOA; \"SINTETICA\"",centavos:200,"native.valor":"00000000200",lotacao:"DEL01"},
  {cpf:"00000000001",siape:"0000001",nome:"=FORMULA",centavos:1234,"native.valor":"00000001234",lotacao:"DEL03"}
],capabilities:{exportPersonalData:false}}};
const now=Date.UTC(2027,0,1,12);
const token=()=>issueToken(user,result,env.CONCILIACAO_BASES_AUDIT_KEY,now);
const selection={indices:[2,0],columns:["cpf","centavos","nome"],token:token()};
function res(){return {headers:{},code:200,body:null,set(k,v){this.headers[k]=v;},status(n){this.code=n;return this;},json(v){this.body=v;return this;},send(v){this.body=v;return this;}};}
function req(format="xlsx",s=selection){return {user,params:{modelo:"D8_SERVIDOR",formato:format},query:{},files:[],body:{selection:JSON.stringify(s)}};}
function entries(buffer){
  const out={};let i=0;
  while(buffer.readUInt32LE(i)===0x04034b50){
    const size=buffer.readUInt32LE(i+18),n=buffer.readUInt16LE(i+26),e=buffer.readUInt16LE(i+28);
    const name=buffer.toString("utf8",i+30,i+30+n);const start=i+30+n+e;
    out[name]=buffer.toString("utf8",start,start+size);i=start+size;
  }
  assert.equal(buffer.readUInt32LE(i),0x02014b50);return out;
}
test("export requires distinct flag and existing rows authorization",()=>{
  assert.equal(exportAccess(user,env),true);
  assert.equal(exportAccess(user,{...env,CONCILIACAO_BASES_EXPORT_ENABLED:"false"}),false);
  assert.equal(exportAccess(user,{...env,CONCILIACAO_BASES_ROWS_ENABLED:"false"}),false);
  assert.equal(exportAccess({id:8,perfil_acesso:"FILIADO"},env),false);
});
test("token binds actor, exact document, competence, reference and expiry",()=>{
  const key=env.CONCILIACAO_BASES_AUDIT_KEY,t=token();
  assert.equal(verifyToken(t,user,result,key,now),true);
  assert.equal(verifyToken(t,{...user,id:8},result,key,now),false);
  assert.equal(verifyToken(t,user,{...result,documentHash:"other"},key,now),false);
  assert.equal(verifyToken(t,user,{...result,data:{...result.data,competence:"11/2026"}},key,now),false);
  assert.equal(verifyToken(t,user,result,key,now+30*60*1000),false);
  assert.equal(verifyToken(t+"x",user,result,key,now),false);
});
test("selection preserves order and real duplicate-value rows without accepting client values",()=>{
  const s=select(result.data,parseSelection(JSON.stringify(selection)));
  assert.deepEqual(s.columns,["cpf","centavos","nome"]);assert.equal(s.rows[0],result.data.rows[2]);assert.equal(s.rows[1],result.data.rows[0]);
  for(const bad of [{...selection,indices:[0,0]},{...selection,indices:[3]},{...selection,indices:[]},{...selection,indices:[-1]},{...selection,columns:["__proto__"]},{...selection,columns:["cpf","cpf"]},{...selection,rows:[{cpf:"FORGED"}]}]){
    assert.throws(()=>select(result.data,parseSelection(JSON.stringify(bad))),/BASE_EXPORT_SELECTION_INVALID/);
  }
});
test("frontend selects all filtered results, not just 50 visible rows, and sends no field values",()=>{
  const all=Array.from({length:130},(_,i)=>({lotacao:i%2?"DEL03":"DEL01",centavos:i,cpf:"00000000001"}));
  const filtered=selectRows(all,["lotacao","centavos","cpf"],"",[{field:"lotacao",op:"eq",value:"DEL03"}],{field:"centavos",desc:true});
  const s=exportSelection(all,filtered,["cpf","centavos"],"opaque");
  assert.equal(s.indices.length,65);assert.equal(s.indices[0],129);assert.equal(s.indices[64],1);
  assert.deepEqual(Object.keys(s),["indices","columns","token"]);assert.doesNotMatch(JSON.stringify(s),/00000000001|DEL03/);
});
test("CSV UTF-8 BOM, semicolon, exact identifier and monetary cents, formula injection protected",()=>{
  const text=csv(["cpf","centavos","nome","native.valor"],result.data.rows).toString("utf8");
  assert.ok(text.startsWith("\uFEFF"));assert.match(text,/"00000000001";"12,34";"'=FORMULA";"00000001234"/);
  assert.match(text,/"PESSOA; ""SINTETICA"""/);
  for(const val of ["+CMD","-CMD","@CMD","  =CMD","\tCMD","＝CMD"])assert.ok(csv(["nome"],[{nome:val}]).toString("utf8").includes("'"+val));
});
test("XLSX OOXML stores identifiers and malicious strings as explicit text, money as numbers",()=>{
  const files=entries(xlsx(["cpf","centavos","nome","native.valor"],result.data.rows));
  assert.ok(files["[Content_Types].xml"]);assert.ok(files["xl/styles.xml"]);
  const xml=files["xl/worksheets/sheet1.xml"];
  assert.match(xml,/<c r="A2" t="inlineStr"><is><t xml:space="preserve">00000000001<\/t>/);
  assert.match(xml,/<c r="B2" s="1"><v>12.34<\/v><\/c>/);
  assert.match(xml,/<c r="C2" t="inlineStr"><is><t xml:space="preserve">=FORMULA<\/t>/);
  assert.doesNotMatch(xml,/<f[\s>]/);
  assert.match(xml,/>00000001234<\/t>/);
});
test("XLSX XML escaping and large amounts retain exact textual cents",()=>{
  const files=entries(xlsx(["nome","centavos"],[{nome:"X<&>_x0041_",centavos:9007199254740991}]));
  const xml=files["xl/worksheets/sheet1.xml"];
  assert.match(xml,/X&lt;&amp;&gt;_x005F_x0041_/);
  assert.match(xml,/<c r="B2" t="inlineStr"><is><t xml:space="preserve">90071992547409.91<\/t>/);
});
test("row handler exposes export token only when export is allowed",async()=>{
  for(const enabled of [false,true]){
    const r=res();
    await makeRowsHandler({env:{...env,CONCILIACAO_BASES_EXPORT_ENABLED:String(enabled)},read:async()=>result,logger:{info(){}}})({user,params:{modelo:"D8_SERVIDOR"},query:{},files:[]},r);
    assert.equal(r.body.data.capabilities.exportPersonalData,enabled);
    assert.equal(typeof r.body.data.exportToken,enabled?"string":"undefined");
  }
});
test("denied export does not invoke parser, stale token never releases bytes",async()=>{
  let called=false;const r=res();
  await makeExportHandler({env:{...env,CONCILIACAO_BASES_EXPORT_ENABLED:"false"},read:async()=>{called=true;}})(req(),r);
  assert.equal(r.code,403);assert.equal(called,false);
  const stale=res();await makeExportHandler({env,now:()=>now+30*60*1000,read:async()=>result,logger:{info(){throw Error("should not audit");}}})(req(),stale);
  assert.equal(stale.code,409);assert.equal(stale.body.code,"BASE_EXPORT_STALE");
});
test("successful export audits before returning exact filtered bytes; audit does not contain raw values",async()=>{
  let logged;const r=res();
  await makeExportHandler({env,now:()=>now,read:async()=>result,logger:{info(event,meta){logged={event,meta};assert.equal(r.body,null);}}})(req("csv"),r);
  assert.equal(r.code,200);assert.equal(r.headers["Cache-Control"],"no-store");assert.match(r.headers["Content-Disposition"],/consulta-d8_servidor.csv/);
  assert.equal(r.body.toString("utf8").split("\r\n").length,4);
  assert.equal(logged.meta.selectedRecords,2);assert.equal(logged.meta.exportFormat,"csv");assert.equal(logged.meta.columnCount,3);
  assert.doesNotMatch(JSON.stringify(logged),/00000000001|FORMULA|synthetic-document-hash|OPERADOR SINTETICO/);
});
test("audit failure or manipulated selection returns sanitized JSON, no file",async()=>{
  const a=res();
  await makeExportHandler({env,now:()=>now,read:async()=>result,logger:{info(){throw Error("private detail");}}})(req(),a);
  assert.equal(a.code,500);assert.deepEqual(a.body,{success:false,code:"BASE_EXPORT_FAILED"});
  assert.equal(a.headers["Content-Disposition"],undefined);
  const b=res();await makeExportHandler({env,now:()=>now,read:async()=>result,logger:{info(){throw Error("not expected");}}})(req("xlsx",{...selection,indices:[999]}),b);
  assert.equal(b.code,400);assert.equal(b.body.code,"BASE_EXPORT_SELECTION_INVALID");
});
test("real parser reprocesses exact selected D8 before export, rejects substituted document",async()=>{
  const {readRows}=require("../src/services/conciliacao/official.rows");
  const buffer=Buffer.from(["00001","0000123","000000001","ES","PESSOA SINTETICA".padEnd(50),"00000000001","00001","1","00000001234","012","000001","TESTE".padEnd(12),"CONTRATO-TESTE".padEnd(20),"01","00000"].join(""));
  const files=[{buffer}],query={competencia:"2026-12"};
  const original=await readRows(files,"D8_SERVIDOR",query);
  const t=issueToken(user,original,env.CONCILIACAO_BASES_AUDIT_KEY,now);
  const request={...req("csv",{indices:[0],columns:["siape","centavos"],token:t}),files,query};
  const r=res(),handler=makeExportHandler({env,now:()=>now,logger:{info(){}}});
  await handler(request,r);
  assert.equal(r.code,200);assert.match(r.body.toString("utf8"),/"0000123";"12,34"/);
  const other=Buffer.from(buffer);other[5]=49;
  const rejected=res();await handler({...request,files:[{buffer:other}]},rejected);
  assert.equal(rejected.code,409);
});
