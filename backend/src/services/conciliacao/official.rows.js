"use strict";

const { createHmac, randomUUID } = require("node:crypto");
const { parseOptions } = require("./official.bases");
const MODELS = new Set(["D8_SERVIDOR","D8_PENSIONISTA","SIGA"]);
const MAX_ROWS = 10000;
const MAX_RESPONSE_BYTES = 12 * 1024 * 1024;
const BASE_FIELDS = ["competence","type","tipo","siape","siapeOriginal","matriculaInstituidor","nome","cpf","orgao","lotacao","centavos","linha","page",
  "numero","nomeGuerra","cargo","situacao","vinculoAtivo"];
const NATIVE_FIELDS = ["orgao","matricula","instituidor","upag","uf","nome","cpf","rubrica","sequencia","valor","prazo","ug","categoria","contrato","assunto","percentual"];

function access(user, env) {
  if (env.CONCILIACAO_BASES_ROWS_ENABLED !== "true") return false;
  if (typeof env.CONCILIACAO_BASES_AUDIT_KEY !== "string" || env.CONCILIACAO_BASES_AUDIT_KEY.length < 32) return false;
  const { allows } = require("./operational006.access");
  return allows(user,env) && /^[1-9]\d*$/.test(String(user?.id ?? ""));
}

function authorizeRows(req,res,next) {
  res.set("Cache-Control","no-store");
  if (!access(req.user,process.env))
    return res.status(403).json({success:false,code:"BASE_ROWS_ACCESS_DENIED"});
  return next();
}

function project(doc, options) {
  if (!MODELS.has(doc.model) || !Array.isArray(doc.rows) || !doc.rows.length) throw Error("DOCUMENT_MODEL_INVALID");
  if (doc.rows.length > MAX_ROWS) throw Error("BASE_ROWS_LIMIT");
  const columns = [];
  const present = new Set();
  const rows = doc.rows.map(row => {
    const flat = Object.create(null);
    function add(key,value) {
      if (value !== null && typeof value !== "string" && typeof value !== "boolean" &&
          !(typeof value === "number" && Number.isSafeInteger(value))) throw Error("BASE_FIELD_INVALID");
      flat[key] = value;
      if (!present.has(key)) { present.add(key); columns.push(key); }
    }
    for (const key of BASE_FIELDS) if (Object.hasOwn(row,key)) add(key,row[key]);
    for (const key of NATIVE_FIELDS) if (row.native && Object.hasOwn(row.native,key)) add("native."+key,row.native[key]);
    // A parser change must be examined, not silently lose a field.
    if (Object.keys(row).some(key=>key!=="native" && !BASE_FIELDS.includes(key)) ||
        Object.keys(row.native || {}).some(key=>!NATIVE_FIELDS.includes(key))) throw Error("BASE_SCHEMA_CHANGED");
    return flat;
  });
  const data = {
    mode:"OFFICIAL_ROWS", persistence:"NONE",
    model:doc.model, format:doc.document.format || "PDF",
    competence:doc.model==="SIGA"?null:doc.competence,
    referenceDate:doc.model==="SIGA"?options.referenceDate||null:null,
    columns, rows, records:rows.length,
    totalCentavos:doc.model==="SIGA"?null:doc.totalCentavos,
    capabilities:{exportPersonalData:false,apply:false,persist:false}
  };
  if (Buffer.byteLength(JSON.stringify(data),"utf8") > MAX_RESPONSE_BYTES) throw Error("BASE_ROWS_LIMIT");
  return data;
}

async function readRows(files,model,query) {
  if (!MODELS.has(model) || files?.length !== 1) throw Error("DOCUMENT_MODEL_INVALID");
  const options = parseOptions(query);
  const { withUploadPaths } = require("./document.upload");
  const { collectDocuments } = require("./documents");
  return withUploadPaths(files,options,paths=>{
    const source=collectDocuments(paths,options);
    const doc=source.siga || source.d8Servidor || source.d8Pensionista;
    if (doc.model!==model) throw Error("DOCUMENT_MODEL_INVALID");
    return {data:project(doc,options),documentHash:doc.document.sha256};
  });
}

function auditEvent(user,model,result,key) {
  const ref=(namespace,value)=>createHmac("sha256",key).update(namespace+":"+String(value)).digest("hex");
  return {
    eventId:randomUUID(), actorRef:ref("actor",user.id), documentRef:ref("document",result.documentHash),
    model, format:result.data.format, records:result.data.records,
    action:"official-bases.rows.read"
  };
}

function makeRowsHandler({env=process.env,read=readRows,logger}={}) {
  return async(req,res)=>{
    res.set("Cache-Control","no-store");
    // Defense in depth: route middleware gates access before upload.
    if (!access(req.user,env)) return res.status(403).json({success:false,code:"BASE_ROWS_ACCESS_DENIED"});
    try {
      const model=req.params.modelo;
      const result=await read(req.files,model,req.query);
      const sink=logger || require("../../utils/log");
      // Do not return data if auditing synchronously fails.
      await sink.info("CONCILIACAO_BASES_ROWS_READ",auditEvent(req.user,model,result,env.CONCILIACAO_BASES_AUDIT_KEY));
      const {exportAccess,issueToken}=require("./official.export");
      if(exportAccess(req.user,env)){
        return res.json({success:true,data:{...result.data,
          capabilities:{...result.data.capabilities,exportPersonalData:true},
          exportToken:issueToken(req.user,result,env.CONCILIACAO_BASES_AUDIT_KEY)
        }});
      }
      return res.json({success:true,data:result.data});
    } catch(error) {
      const code=error?.code || error?.message || "";
      const invalid=/^(?:INVALID_(?:COMPETENCE|REFERENCE)|D8_[A-Za-z0-9_]+|PDF_[A-Z_]+|DOCUMENT_[A-Z_]+|SIGA_[A-Z_]+|UPLOAD_[A-Z_]+)$/.test(code);
      return res.status(code==="BASE_ROWS_LIMIT"?413:invalid?400:500).json({
        success:false,code:code==="BASE_ROWS_LIMIT"?"BASE_ROWS_LIMIT":invalid?"BASE_DOCUMENT_INVALID":"BASE_ROWS_FAILED"
      });
    }
  };
}

module.exports={access,authorizeRows,project,readRows,auditEvent,makeRowsHandler,rowsHandler:makeRowsHandler()};
