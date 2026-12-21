'use strict';
const {enabled}=require('./operational006.access');
const {register,apply,list}=require('./operational006');
function mount(router,{db,authenticate,authorize,upload,processor}){
 const handle=fn=>async(req,res)=>{res.set('Cache-Control','no-store');try{return res.json({success:true,data:await fn(req)});}catch(e){const known=['INVALID_CONTEXT','COMPETENCE_MISMATCH','DOCUMENT_METADATA_CONFLICT','INELIGIBLE_OCCURRENCE','STALE_CADASTRO'].includes(e.message);return res.status(known?409:500).json({success:false,code:known?e.message:'OPERATIONAL_FAILED'});}};
 router.post('/operacional/importar/:competencia',authenticate,authorize,enabled,upload,handle(async req=>register(db,await processor(db,req.files,{includeReviewContext:true}),req.params.competencia,req.user.id,req.query.referencia||null)));
 router.get('/operacional/pendencias',authenticate,authorize,enabled,handle(()=>list(db)));
 router.post('/operacional/pendencias/:id/aplicar',authenticate,authorize,enabled,handle(req=>apply(db,req.params.id,req.user.id)));
}
module.exports={mount};
