'use strict';
const { createHmac } = require('node:crypto');
const jwt = require('jsonwebtoken');
const roles = require('../../config/roles.config');
const { allows } = require('./operational006.access');

const audience = 'sinprfes:conciliacao';
function eligible(user, env = process.env) {
  return Boolean(user && !user.bloqueado && !user.arquivado_em &&
    user.perfil_acesso === 'FUNCIONARIO' && roles.FUNCIONARIO?.includes('EDIT_FILIADO') &&
    env.CONCILIACAO_OPERATIONAL_ENABLED === 'true' && allows(user, env));
}

// A separate signing key keeps a staff-only session out of ordinary portal routes.
function key(secret) {
  if (!secret) throw new Error('JWT_SECRET required');
  return createHmac('sha256', secret).update(audience).digest();
}
function issue(user) {
  if (!eligible(user)) throw new Error('access denied');
  return jwt.sign({ id: user.id }, key(process.env.JWT_SECRET),
    { algorithm: 'HS256', audience, expiresIn: '1h' });
}
function verify(token, secret) {
  try {
    return jwt.verify(token, secret, { algorithms: ['HS256'] });
  } catch {
    return jwt.verify(token, key(secret), { algorithms: ['HS256'], audience });
  }
}
module.exports = { eligible, issue, verify, audience };
