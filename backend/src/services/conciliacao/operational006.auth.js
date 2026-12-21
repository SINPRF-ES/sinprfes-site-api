'use strict';
// Exclusively mounted on the cadastral reconciliation routes.
const session=require('./session006');
const {allows}=require('./operational006.access');
function makeAuthenticate(db,verify,env=process.env){return async(req,res,next)=>{
 res.set('Cache-Control','no-store');
 const deny=(status,code)=>res.status(status).json({success:false,code});
 try{
  const [scheme,token,...rest]=(req.headers.authorization||'').split(' ');
  if(scheme!=='Bearer'||!token||rest.length)return deny(401,'TOKEN_INVALIDO');
  const payload=verify(token,env.JWT_SECRET);if(!payload?.id)return deny(401,'TOKEN_INVALIDO');
  const {rows:[u]}=await db.query('SELECT id, cpf, nome, perfil_acesso, bloqueado, arquivado_em, situacao_sindical FROM filiados WHERE id = $1 LIMIT 1',[payload.id]);
  if(!u)return deny(401,'TOKEN_INVALIDO');
  if(u.bloqueado||u.arquivado_em)return deny(403,'CONCILIACAO_ACCESS_DENIED');
  const user={id:u.id,cpf:u.cpf,nome:u.nome,perfil_acesso:String(u.perfil_acesso||'FILIADO').toUpperCase(),situacao_sindical:u.situacao_sindical};
  if(payload.aud===session.audience && !session.eligible(user,env))return deny(403,'CONCILIACAO_ACCESS_DENIED');
  if(!allows(user,env))return deny(403,'CONCILIACAO_ACCESS_DENIED');
  if(u.situacao_sindical!=='FILIADO_SINPRF_ES'&&!(env.CONCILIACAO_OPERATIONAL_ENABLED==='true'&&user.perfil_acesso==='FUNCIONARIO'))return deny(403,'CONCILIACAO_ACCESS_DENIED');
  req.user=user;return next();
 }catch{return deny(401,'TOKEN_INVALIDO');}
};}
module.exports={makeAuthenticate,authenticate:(req,res,next)=>makeAuthenticate(require('../../config/db'),session.verify)(req,res,next)};
