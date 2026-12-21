'use strict';
const {pilotAllows}=require('./pilot.access');
function allows(user,env=process.env){
 if(env.CONCILIACAO_ENABLED!=='true')return false;
 if(env.CONCILIACAO_OPERATIONAL_ENABLED!=='true')return pilotAllows(user,env);
 return Boolean(user?.id && (user.perfil_acesso==='FUNCIONARIO'||pilotAllows(user,env)));
}
function authorize(req,res,next){res.set('Cache-Control','no-store');if(!allows(req.user))return res.status(403).json({success:false,code:'CONCILIACAO_ACCESS_DENIED'});return next();}
function enabled(req,res,next){if(process.env.CONCILIACAO_OPERATIONAL_ENABLED!=='true')return res.status(403).json({success:false,code:'CONCILIACAO_OPERATIONAL_DISABLED'});return next();}
module.exports={allows,authorize,enabled};
