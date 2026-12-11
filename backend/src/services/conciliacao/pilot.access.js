"use strict";

// The authenticated database identity is the only identity accepted here.
// No default user, wildcard, profile bypass, client-supplied ID or fallback.
function pilotAllows(user, env = process.env) {
  if (env.CONCILIACAO_ENABLED !== "true") return false;
  const configured = env.CONCILIACAO_ALLOWED_USER_IDS;
  if (typeof configured !== "string") return false;
  // Initial pilot deliberately permits exactly one institutional account.
  const allowed = configured.trim();
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(allowed)) return false;
  const id = user?.id;
  if (typeof id !== "string" && !Number.isSafeInteger(id)) return false;
  return String(id) === allowed;
}

function requirePilotAccess(req, res, next) {
  res.set("Cache-Control", "no-store");
  if (!pilotAllows(req.user)) {
    return res.status(403).json({
      success: false,
      code: "CONCILIACAO_PILOT_NOT_AVAILABLE",
      message: "Conciliacao indisponivel para esta conta."
    });
  }
  return next();
}

module.exports = { pilotAllows, requirePilotAccess };
