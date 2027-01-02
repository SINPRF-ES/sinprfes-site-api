"use strict";

const {createHmac,timingSafeEqual}=require("node:crypto");
const {access,readRows,auditEvent}=require("./official.rows");
const TTL_MS=30*60*1000;
const MAX_FILE=32*1024*1024;
const FORMATS=new Set(["csv","xlsx"]);
const MIME={csv:"text/csv; charset=utf-8",xlsx:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"};
const LABELS={nome:"Nome",cpf:"CPF",siape:"Matrícula SIAPE",siapeOriginal:"Matrícula original",matriculaInstituidor:"Matrícula instituidor",lotacao:"Lotação",centavos:"Valor (R$)",competence:"Competência D8",tipo:"Tipo",orgao:"Órgão",numero:"Nº",nomeGuerra:"Nome de guerra",cargo:"Cargo",situacao:"Situação funcional",vinculoAtivo:"Vínculo ativo",page:"Página",linha:"Linha"};
function label(k){return LABELS[k] || (k.startsWith("native.")?"D8 · "+k.slice(7):k);}
function exportAccess(user,env){return env.CONCILIACAO_BASES_EXPORT_ENABLED==="true"&&access(user,env);}
function authorizeExport(req,res,next){
  res.set("Cache-Control","no-store");
  if(!exportAccess(req.user,process.env))return res.status(403).json({success:false,code:"BASE_EXPORT_ACCESS_DENIED"});
  return next();
}
function tokenMac(user,result,expiry,key){
  const d=result.data;
  return createHmac("sha256",key).update(JSON.stringify(["official-export-v1",String(user.id),result.documentHash,d.model,d.competence,d.referenceDate,d.records,d.columns,expiry])).digest("hex");
}
function issueToken(user,result,key,now=Date.now()){
  const expiry=now+TTL_MS;
  return expiry+"."+tokenMac(user,result,expiry,key);
}
function verifyToken(token,user,result,key,now=Date.now()){
  if(typeof token!=="string"||!/^\d{13}\.[a-f0-9]{64}$/.test(token))return false;
  const [time,mac]=token.split(".");const expiry=Number(time);
  if(expiry<=now||expiry>now+TTL_MS)return false;
  return timingSafeEqual(Buffer.from(mac,"hex"),Buffer.from(tokenMac(user,result,expiry,key),"hex"));
}
function parseSelection(raw){
  if(typeof raw!=="string"||Buffer.byteLength(raw,"utf8")>128*1024)throw Error("BASE_EXPORT_SELECTION_INVALID");
  let s;try{s=JSON.parse(raw);}catch{throw Error("BASE_EXPORT_SELECTION_INVALID");}
  if(!s||typeof s!=="object"||Array.isArray(s)||Object.keys(s).some(k=>!["indices","columns","token"].includes(k))||
     !Array.isArray(s.indices)||!s.indices.length||s.indices.length>10000||
     !Array.isArray(s.columns)||!s.columns.length||s.columns.length>64||
     typeof s.token!=="string"||s.token.length>100)
    throw Error("BASE_EXPORT_SELECTION_INVALID");
  return s;
}
function select(data,s){
  if(s.columns.some(k=>typeof k!=="string"||!data.columns.includes(k))||new Set(s.columns).size!==s.columns.length||
     s.indices.some(i=>!Number.isSafeInteger(i)||i<0||i>=data.rows.length)||new Set(s.indices).size!==s.indices.length)
    throw Error("BASE_EXPORT_SELECTION_INVALID");
  return {columns:s.columns.slice(),rows:s.indices.map(i=>data.rows[i])};
}
function decimal(c){
  if(!Number.isSafeInteger(c))throw Error("BASE_EXPORT_VALUE_INVALID");
  const signed=BigInt(c), n=signed<0n?-signed:signed;
  return (signed<0n?"-":"")+(n/100n)+"."+(n%100n).toString().padStart(2,"0");
}
function asText(v){return v==null?"":v===true?"Sim":v===false?"Não":String(v);}
function protectCsv(v){
  // All text is quoted; protect formula triggers, including leading whitespace.
  return /^[\s\uFEFF]*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20]|^[\t\r\n]/u.test(v)?"'"+v:v;
}
function quote(v){return '"'+String(v).replace(/"/g,'""')+'"';}
function csv(columns,rows){
  const lines=[columns.map(k=>quote(label(k))).join(";")];
  for(const row of rows)lines.push(columns.map(k=>{
    const v=row[k];
    return quote(k==="centavos"&&v!=null?decimal(v).replace(".",","):typeof v==="string"?protectCsv(v):asText(v));
  }).join(";"));
  return Buffer.from("\uFEFF"+lines.join("\r\n")+"\r\n","utf8");
}
function xml(v){
  const s=String(v);
  // Excel/XML reject unsupported characters instead of silently altering data.
  if(s.length>32767||/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/u.test(s))throw Error("BASE_EXPORT_VALUE_INVALID");
  // OOXML uses _xHHHH_ escape sequences. Protect literal instances.
  return s.replace(/_x([0-9a-fA-F]{4})_/g,"_x005F_x$1_").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
}
function inline(ref,v){return '<c r="'+ref+'" t="inlineStr"><is><t xml:space="preserve">'+xml(v)+'</t></is></c>';}
function columnName(i){let s="";for(i++;i>0;i=Math.floor((i-1)/26))s=String.fromCharCode(65+(i-1)%26)+s;return s;}
function sheetXml(columns,rows){
  const lines=['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>','<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetData>'];
  lines.push('<row r="1">'+columns.map((k,i)=>inline(columnName(i)+"1",label(k))).join("")+'</row>');
  for(let j=0;j<rows.length;j++){
    const r=j+2, row=rows[j];
    lines.push('<row r="'+r+'">'+columns.map((k,i)=>{
      const ref=columnName(i)+r,v=row[k];
      if(v==null)return '<c r="'+ref+'"/>';
      if(k==="centavos"){
        const amount=decimal(v);
        // Excel has 15 significant decimal digits; preserve larger exact amounts as text.
        if(String(Math.abs(v)).length>15)return inline(ref,amount);
        return '<c r="'+ref+'" s="1"><v>'+amount+'</v></c>';
      }
      if(typeof v==="number"&&String(Math.abs(v)).length<=15)return '<c r="'+ref+'"><v>'+v+'</v></c>';
      if(typeof v==="boolean")return '<c r="'+ref+'" t="b"><v>'+(v?1:0)+'</v></c>';
      return inline(ref,asText(v));
    }).join("")+'</row>');
  }
  lines.push('</sheetData><autoFilter ref="A1:'+columnName(columns.length-1)+(rows.length+1)+'"/></worksheet>');
  return lines.join("");
}
const CRC_TABLE=Uint32Array.from({length:256},(_,i)=>{for(let j=0;j<8;j++)i=(i&1)?(0xEDB88320^(i>>>1)):i>>>1;return i>>>0;});
function crc32(bytes){let c=0xFFFFFFFF;for(const x of bytes)c=(c>>>8)^CRC_TABLE[(c^x)&255];return (c^0xFFFFFFFF)>>>0;}
/* Minimal ZIP STORE writer (no dependencies, ZIP64 or compression needed). */
function zip(entries){
  const parts=[],central=[];let offset=0,centralSize=0;
  for(const [name,content] of entries){
    const file=Buffer.from(name,"utf8"),payload=Buffer.from(content,"utf8"),crc=crc32(payload);
    const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50,0);local.writeUInt16LE(20,4);local.writeUInt16LE(0x800,6);local.writeUInt16LE(33,12);local.writeUInt32LE(crc,14);local.writeUInt32LE(payload.length,18);local.writeUInt32LE(payload.length,22);local.writeUInt16LE(file.length,26);
    parts.push(local,file,payload);
    const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50,0);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(0x800,8);c.writeUInt16LE(33,14);c.writeUInt32LE(crc,16);c.writeUInt32LE(payload.length,20);c.writeUInt32LE(payload.length,24);c.writeUInt16LE(file.length,28);c.writeUInt32LE(offset,42);
    central.push(c,file);centralSize+=c.length+file.length;offset+=local.length+file.length+payload.length;
    if(offset+centralSize+22>MAX_FILE)throw Error("BASE_EXPORT_LIMIT");
  }
  const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(centralSize,12);end.writeUInt32LE(offset,16);
  return Buffer.concat([...parts,...central,end]);
}
function xlsx(columns,rows){
  return zip([
    ["[Content_Types].xml",'<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
    ["_rels/.rels",'<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ["xl/workbook.xml",'<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Consulta" sheetId="1" r:id="rId1"/></sheets></workbook>'],
    ["xl/_rels/workbook.xml.rels",'<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
    ["xl/styles.xml",'<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'],
    ["xl/worksheets/sheet1.xml",sheetXml(columns,rows)]
  ]);
}
function makeExportHandler({env=process.env,read=readRows,logger,now=Date.now}={}){
  return async(req,res)=>{
    res.set("Cache-Control","no-store");res.set("X-Content-Type-Options","nosniff");
    if(!exportAccess(req.user,env))return res.status(403).json({success:false,code:"BASE_EXPORT_ACCESS_DENIED"});
    try{
      const {modelo,formato}=req.params;
      if(!FORMATS.has(formato))throw Error("BASE_EXPORT_SELECTION_INVALID");
      const selection=parseSelection(req.body?.selection);
      const result=await read(req.files,modelo,req.query);
      if(!verifyToken(selection.token,req.user,result,env.CONCILIACAO_BASES_AUDIT_KEY,now()))throw Error("BASE_EXPORT_STALE");
      const {columns,rows}=select(result.data,selection);
      const bytes=formato==="csv"?csv(columns,rows):xlsx(columns,rows);
      if(bytes.length>MAX_FILE)throw Error("BASE_EXPORT_LIMIT");
      const event=auditEvent(req.user,modelo,result,env.CONCILIACAO_BASES_AUDIT_KEY);
      const sink=logger||require("../../utils/log");
      await sink.info("CONCILIACAO_BASES_EXPORT",{...event,action:"official-bases.rows.export",exportFormat:formato,selectedRecords:rows.length,columnCount:columns.length});
      res.set("Content-Type",MIME[formato]);
      res.set("Content-Disposition",'attachment; filename="consulta-'+modelo.toLowerCase()+"."+formato+'"');
      return res.send(bytes);
    }catch(error){
      const code=error?.code||error?.message||"";
      const invalid=/^(?:BASE_EXPORT_SELECTION_INVALID|BASE_EXPORT_VALUE_INVALID|INVALID_(?:COMPETENCE|REFERENCE)|D8_[A-Za-z0-9_]+|PDF_[A-Z_]+|DOCUMENT_[A-Z_]+|SIGA_[A-Z_]+|UPLOAD_[A-Z_]+)$/.test(code);
      const stale=code==="BASE_EXPORT_STALE",limit=code==="BASE_EXPORT_LIMIT"||code==="BASE_ROWS_LIMIT";
      return res.status(stale?409:limit?413:invalid?400:500).json({success:false,code:stale?"BASE_EXPORT_STALE":limit?"BASE_EXPORT_LIMIT":invalid?"BASE_EXPORT_SELECTION_INVALID":"BASE_EXPORT_FAILED"});
    }
  };
}
module.exports={exportAccess,authorizeExport,issueToken,verifyToken,parseSelection,select,csv,xlsx,makeExportHandler,exportHandler:makeExportHandler()};
