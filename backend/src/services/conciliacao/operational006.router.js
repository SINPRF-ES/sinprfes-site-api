'use strict';
const {enabled}=require('./operational006.access');
const {register,apply,list,listD8Reviews,decideD8}=require('./operational006');
const {validMonth}=require('./d8.operational.review');
const CONFLICTS=new Set(['INVALID_CONTEXT','COMPETENCE_MISMATCH','DOCUMENT_METADATA_CONFLICT','INELIGIBLE_OCCURRENCE','STALE_CADASTRO','D8_PROVENANCE_CONFLICT','D8_REVIEW_STALE','D8_REVIEW_ALREADY_DECIDED','INVALID_D8_DECISION']);
const INPUT=new Set(['D8_NATIVE_SIMULATION_ONLY','DOCUMENT_COUNT_INVALID','DOCUMENT_DUPLICATE','DOCUMENT_MODEL_INVALID','DOCUMENT_COMPETENCE_MISMATCH','D8_SEMANTIC_EQUIVALENCE_REVIEW','PDF_INVALID_SIGNATURE','PDF_TOO_LARGE','UPLOAD_TOTAL_TOO_LARGE','UPLOAD_BUFFER_REQUIRED','D8_HEADER','D8_PAGE','D8_EMPTY','D8_ROW_FORMAT','D8_TOTAL_MISMATCH','D8_MIXED_SOURCE','D8_FOOTER_CONFLICT','D8_COMPETENCE','D8_INVALID_AMOUNT']);
function mount(router,{db,authenticate,authorize,upload,processor}){
 const handle=fn=>async(req,res)=>{
  res.set('Cache-Control','no-store');
  try{return res.json({success:true,data:await fn(req)});}
  catch(e){
   const native=/^D8_(?:ARQUIVO_VAZIO|LIMITE_EXCEDIDO|CODIFICACAO_INVALIDA|TERMINADOR_INVALIDO|COMPETENCIA_INVALIDA|LEIAUTE_INVALIDO|LARGURA_INVALIDA|CAMPO_INVALIDO_[a-z]+|NOME_VAZIO|UF_INVALIDA|TOTAL_FORA_DO_LIMITE)$/.test(e?.code||e?.message||'');
   const code=native?(e.code||e.message):e.message;
   const status=native||INPUT.has(code)?400:CONFLICTS.has(code)?409:500;
   return res.status(status).json({success:false,code:status===500?'OPERATIONAL_FAILED':code,...(native&&Number.isInteger(e.line)?{line:e.line}:{})});
  }
 };
 router.post('/operacional/importar/:competencia',authenticate,authorize,enabled,
  (req,res,next)=>upload(req,res,e=>e?res.status(e.code==='LIMIT_FILE_SIZE'?413:400).json({success:false,code:'DOCUMENT_UPLOAD_INVALID'}):next()),
  handle(async req=>{
   const month=req.params.competencia;
   if(!validMonth(month))throw Error('INVALID_CONTEXT');
   const result=await processor(db,req.files,{includeReviewContext:true,operational:true,
    competence:month.slice(5)+'/'+month.slice(0,4),
    allowNativeOperational:process.env.CONCILIACAO_D8_NATIVE_OPERATIONAL==='true'});
   return register(db,result,month,req.user.id,req.query.referencia||null);
  }));
 router.get('/operacional/d8-revisoes/:competencia',authenticate,authorize,enabled,handle(req=>listD8Reviews(db,req.params.competencia)));
 router.post('/operacional/d8-revisoes/:competencia/:modelo',authenticate,authorize,enabled,handle(req=>decideD8(db,req.params.modelo,req.params.competencia,req.user.id,req.body)));
 router.get('/operacional/pendencias',authenticate,authorize,enabled,handle(()=>list(db)));
 router.post('/operacional/pendencias/:id/aplicar',authenticate,authorize,enabled,handle(req=>apply(db,req.params.id,req.user.id)));
}
module.exports={mount};
