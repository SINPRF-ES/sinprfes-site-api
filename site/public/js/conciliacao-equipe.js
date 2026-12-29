'use strict';
(async function () {
  const frame = document.querySelector('iframe');
  const open = document.querySelector('#abrir');
  const status = document.querySelector('#estado');
  const session = 'conciliacao006';
  function closeSession() {
    sessionStorage.removeItem(session);
    frame.remove();
    open.hidden = true;
    location.replace('/login.html');
  }
  document.querySelector('#sair').onclick = closeSession;
  const token = sessionStorage.getItem(session);
  if (!token) return closeSession();
  const root = '/api/filiados/conciliacao/';
  const base = new URL(window.Utils.resolveApiBase() || location.origin);
  window.Api.apiFetch = async (path, options = {}) => {
    const url = new URL(path, base);
    if (url.origin !== base.origin || !url.pathname.startsWith(root)) throw Error('Fora da conciliação');
    const headers = new Headers(options.headers);
    headers.set('Authorization', 'Bearer ' + token);
    const response = await fetch(url, { ...options, headers, cache:'no-store', redirect:'error' });
    if ([401,403].includes(response.status)) closeSession();
    return response;
  };
  window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
  try {
    const response = await window.Api.apiFetch(root+'acesso');
    if (!response.ok || (await response.json()).data?.available !== true) throw Error();
    status.textContent = 'Selecione Conciliação cadastral para enviar relatórios ou consultar pendências.';
    open.hidden = false;
    open.onclick = () => {
      if (!frame.hasAttribute('src')) frame.src = '/conciliacao-institucional.html?v=r53';
      frame.hidden = false;
      status.hidden = true;
      frame.focus();
    };
  } catch {
    status.textContent = 'Acesso indisponível. Entre novamente para tentar de novo.';
  }
})();
