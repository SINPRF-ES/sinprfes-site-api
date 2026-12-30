/* Editorial workspace (R4.2). Markdown remains the canonical storage format. */
(function (global) {
  'use strict';

  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  const safeUrl = value => {
    const raw = String(value ?? '').trim();
    if (!raw || /[\x00-\x1f\x7f]/.test(raw)) return '';
    try {
      const u = new URL(raw);
      return ['https:', 'http:'].includes(u.protocol) ? u.href : '';
    } catch {
      return '';
    }
  };

  const safeLinkUrl = value => {
    const raw = String(value ?? '').trim();
    if (!raw || /[\x00-\x1f\x7f]/.test(raw)) return '';
    try {
      const u = new URL(raw);
      return ['https:', 'http:', 'mailto:'].includes(u.protocol) ? u.href : '';
    } catch {
      return '';
    }
  };

  const encodeMdUrl = url => String(url ?? '').replace(/\(/g, '%28').replace(/\)/g, '%29');

  const formatPlainPaste = value => String(value ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '');

  function decodeHtmlEntities(input) {
    const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
    return String(input ?? '').replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (match, entity) => {
      if (entity[0] === '#') {
        const isHex = entity[1] === 'x' || entity[1] === 'X';
        const code = parseInt(entity.slice(isHex ? 2 : 1), isHex ? 16 : 10);
        if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return '';
        try { return String.fromCodePoint(code); } catch { return ''; }
      }
      const key = entity.toLowerCase();
      return Object.prototype.hasOwnProperty.call(named, key) ? named[key] : match;
    });
  }

  function hasUnsafeInlineSyntax(text) {
    return /`|<[a-zA-Z!/]|&(?:[a-zA-Z]+|#\d+|#x[0-9a-fA-F]+);|\\|\*\*\*|~~|__|(?:^|\s)_[^_\s]|!\s*\[|\]\[/.test(text);
  }

  function parseInlineTokens(line) {
    const tokens = [];
    let i = 0;
    while (i < line.length) {
      if (line[i] === '[') {
        const closeLabel = line.indexOf(']', i + 1);
        if (closeLabel !== -1 && line[closeLabel + 1] === '(') {
          const closeUrl = line.indexOf(')', closeLabel + 2);
          if (closeUrl !== -1) {
            const label = line.slice(i + 1, closeLabel);
            const rawUrl = line.slice(closeLabel + 2, closeUrl).trim();
            const url = safeLinkUrl(rawUrl);
            if (!label || /[\[\]*]/.test(label) || !url) return null;
            tokens.push({ type: 'link', text: label, url });
            i = closeUrl + 1;
            continue;
          }
        }
        return null;
      }
      if (line.startsWith('**', i)) {
        const end = line.indexOf('**', i + 2);
        if (end === -1 || end === i + 2) return null;
        const inner = line.slice(i + 2, end);
        if (inner.includes('*') || inner.includes('[') || inner.includes(']')) return null;
        tokens.push({ type: 'bold', text: inner });
        i = end + 2;
        continue;
      }
      if (line[i] === '*') {
        const end = line.indexOf('*', i + 1);
        if (end === -1 || end === i + 1) return null;
        const inner = line.slice(i + 1, end);
        if (inner.includes('*') || inner.includes('[') || inner.includes(']')) return null;
        tokens.push({ type: 'italic', text: inner });
        i = end + 1;
        continue;
      }
      if (line[i] === ']') return null;
      let next = i + 1;
      while (next < line.length && line[next] !== '[' && line[next] !== ']' && line[next] !== '*') next++;
      tokens.push({ type: 'text', text: line.slice(i, next) });
      i = next;
    }
    return tokens;
  }

  function parseSafeMarkdownBlocks(markdown) {
    const normalized = String(markdown ?? '').replace(/\r\n?/g, '\n');
    if (normalized === '') return [];
    const lines = normalized.split('\n');
    const blocks = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];
      if (/^[ \t]*$/.test(line)) {
        if (line.length > 0) return null;
        i++;
        continue;
      }
      if (/^#{4,}\s/.test(line) || /^>/.test(line) || /^(?:```|~~~)/.test(line) || /^(?:[ \t]{2,})/.test(line)) {
        return null;
      }
      if (/^(?:---+|\*\*\*+|___+)\s*$/.test(line)) return null;
      if (line.includes('|')) return null;

      const headingMatch = line.match(/^(#{1,3}) (.+)$/);
      if (headingMatch) {
        const level = headingMatch[1].length;
        const text = headingMatch[2];
        if (/#\s*$/.test(text) || hasUnsafeInlineSyntax(text)) return null;
        const inline = parseInlineTokens(text);
        if (!inline) return null;
        blocks.push({ type: 'heading', level, inline });
        i++;
        continue;
      }

      if (/^[-*] /.test(line)) {
        const items = [];
        while (i < lines.length && /^[-*] /.test(lines[i])) {
          const itemText = lines[i].slice(2);
          if (hasUnsafeInlineSyntax(itemText) || itemText.includes('|')) return null;
          const inline = parseInlineTokens(itemText);
          if (!inline) return null;
          items.push(inline);
          i++;
        }
        if (i < lines.length && /^(?:[ \t]{2,})/.test(lines[i])) return null;
        blocks.push({ type: 'ul', items });
        continue;
      }

      if (/^\d+\. /.test(line)) {
        const items = [];
        while (i < lines.length && /^\d+\. /.test(lines[i])) {
          const itemText = lines[i].replace(/^\d+\. /, '');
          if (hasUnsafeInlineSyntax(itemText) || itemText.includes('|')) return null;
          const inline = parseInlineTokens(itemText);
          if (!inline) return null;
          items.push(inline);
          i++;
        }
        if (i < lines.length && /^(?:[ \t]{2,})/.test(lines[i])) return null;
        blocks.push({ type: 'ol', items });
        continue;
      }

      if (/^\[[^\]]+\]:/.test(line)) return null;

      const paraLines = [];
      while (
        i < lines.length &&
        lines[i] !== '' &&
        !/^(#{1,3}) /.test(lines[i]) &&
        !/^[-*] /.test(lines[i]) &&
        !/^\d+\. /.test(lines[i])
      ) {
        const pLine = lines[i];
        if (
          /^#{4,}\s/.test(pLine) || /^>/.test(pLine) || /^(?:```|~~~)/.test(pLine) ||
          /^(?:[ \t]{2,})/.test(pLine) || /^(?:---+|\*\*\*+|___+)\s*$/.test(pLine) ||
          pLine.includes('|') || /^\[[^\]]+\]:/.test(pLine) || hasUnsafeInlineSyntax(pLine)
        ) {
          return null;
        }
        const inline = parseInlineTokens(pLine);
        if (!inline) return null;
        paraLines.push(inline);
        i++;
      }
      blocks.push({ type: 'p', lines: paraLines });
    }
    return blocks;
  }

  function canRoundtripMarkdown(markdown) {
    return parseSafeMarkdownBlocks(markdown) !== null;
  }

  function renderInlineTokensHtml(tokens) {
    return tokens.map(tok => {
      if (tok.type === 'bold') return `<strong>${esc(tok.text)}</strong>`;
      if (tok.type === 'italic') return `<em>${esc(tok.text)}</em>`;
      if (tok.type === 'link') {
        const href = safeLinkUrl(tok.url);
        return href ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(tok.text)}</a>` : esc(tok.text);
      }
      return esc(tok.text);
    }).join('');
  }

  function markdownToSafeVisualHtml(markdown) {
    const blocks = parseSafeMarkdownBlocks(markdown);
    if (!blocks) return null;
    if (blocks.length === 0) return '<p><br></p>';
    return blocks.map(block => {
      if (block.type === 'heading') {
        return `<h${block.level}>${renderInlineTokensHtml(block.inline)}</h${block.level}>`;
      }
      if (block.type === 'ul') {
        return `<ul>${block.items.map(it => `<li>${renderInlineTokensHtml(it)}</li>`).join('')}</ul>`;
      }
      if (block.type === 'ol') {
        return `<ol>${block.items.map(it => `<li>${renderInlineTokensHtml(it)}</li>`).join('')}</ol>`;
      }
      return `<p>${block.lines.map(renderInlineTokensHtml).join('<br>')}</p>`;
    }).join('');
  }

  function renderSafeMarkdownFallback(markdown) {
    const visual = markdownToSafeVisualHtml(markdown);
    if (visual !== null) return visual;
    const paragraphs = formatPlainPaste(markdown).split(/\n{2,}/);
    return paragraphs.map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
  }

  const DROP_CONTENT_TAGS = new Set(['script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'noscript', 'template', 'head', 'title']);

  function sanitizeRichHtmlToMarkdown(rawHtml) {
    let html = String(rawHtml ?? '');
    html = html.replace(/<!--[\s\S]*?-->/g, '');
    for (const tag of DROP_CONTENT_TAGS) {
      const pairRe = new RegExp(`<${tag}(?:\\s[^>]*)?>[\\s\\S]*?<\\/${tag}\\s*>`, 'gi');
      html = html.replace(pairRe, '');
      const unclosedRe = new RegExp(`<${tag}(?:\\s[^>]*)?>[\\s\\S]*$`, 'gi');
      html = html.replace(unclosedRe, '');
    }

    const tokens = html.match(/<\/?[a-zA-Z][a-zA-Z0-9:-]*(?:\s+(?:[^>"']|"[^"]*"|'[^']*')*)?\/?>|[^<]+|</g) || [];
    const blocks = [];
    let current = '';
    const linkStack = [];
    const listStack = [];
    let boldDepth = 0;
    let italicDepth = 0;
    let headingDepth = 0;

    const flushBlock = () => {
      const cleaned = current.replace(/[ \t]+\n/g, '\n').replace(/\n[ \t]+/g, '\n').trim();
      if (cleaned) blocks.push(cleaned);
      current = '';
    };

    const appendText = raw => {
      const text = formatPlainPaste(decodeHtmlEntities(raw)).replace(/[ \t]{2,}/g, ' ');
      if (!text) return;
      if (linkStack.length > 0) {
        linkStack[linkStack.length - 1].text += text;
      } else {
        current += text;
      }
    };

    const emitInlineMarker = marker => {
      if (linkStack.length > 0) {
        linkStack[linkStack.length - 1].text += marker;
      } else {
        current += marker;
      }
    };

    for (const tok of tokens) {
      if (!tok.startsWith('<') || tok === '<') {
        appendText(tok);
        continue;
      }
      const tagMatch = tok.match(/^<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)([\s\S]*?)(\/?)>$/);
      if (!tagMatch) continue;
      const isClose = tagMatch[1] === '/';
      const tag = tagMatch[2].toLowerCase();
      const attrStr = tagMatch[3] || '';
      const selfClosing = tagMatch[4] === '/' || tag === 'br' || tag === 'hr';

      if (DROP_CONTENT_TAGS.has(tag)) continue;

      if (tag === 'br') {
        if (linkStack.length > 0) linkStack[linkStack.length - 1].text += '\n';
        else current += '\n';
        continue;
      }
      if (tag === 'hr') {
        flushBlock();
        continue;
      }
      if (tag === 'strong' || tag === 'b') {
        if (!isClose) { boldDepth++; emitInlineMarker('**'); }
        else if (boldDepth > 0) { boldDepth--; emitInlineMarker('**'); }
        continue;
      }
      if (tag === 'em' || tag === 'i') {
        if (!isClose) { italicDepth++; emitInlineMarker('*'); }
        else if (italicDepth > 0) { italicDepth--; emitInlineMarker('*'); }
        continue;
      }
      if (tag === 'a') {
        if (!isClose) {
          const hrefMatch = attrStr.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i);
          const rawHref = hrefMatch ? decodeHtmlEntities(hrefMatch[1] ?? hrefMatch[2] ?? hrefMatch[3] ?? '') : '';
          linkStack.push({ url: safeLinkUrl(rawHref), text: '' });
        } else if (linkStack.length > 0) {
          const link = linkStack.pop();
          const label = link.text.trim();
          const formatted = link.url && label ? `[${label}](${encodeMdUrl(link.url)})` : link.text;
          if (linkStack.length > 0) linkStack[linkStack.length - 1].text += formatted;
          else current += formatted;
        }
        continue;
      }
      if (/^h[1-6]$/.test(tag)) {
        if (!isClose) {
          flushBlock();
          const level = Math.min(3, parseInt(tag[1], 10));
          headingDepth++;
          current += '#'.repeat(level) + ' ';
        } else if (headingDepth > 0) {
          headingDepth--;
          flushBlock();
        }
        continue;
      }
      if (tag === 'ul' || tag === 'ol') {
        if (!isClose) {
          flushBlock();
          listStack.push({ type: tag, index: 1 });
        } else {
          flushBlock();
          listStack.pop();
        }
        continue;
      }
      if (tag === 'li') {
        if (!isClose) {
          if (current.trim()) {
            current = current.replace(/\n+$/, '') + '\n';
          } else {
            current = '';
          }
          const activeList = listStack[listStack.length - 1];
          if (activeList?.type === 'ol') {
            current += `${activeList.index++}. `;
          } else {
            current += '- ';
          }
        } else {
          if (current && !current.endsWith('\n')) current += '\n';
        }
        continue;
      }
      if (!selfClosing && ['p', 'div', 'section', 'article', 'header', 'footer', 'blockquote', 'tr'].includes(tag)) {
        if (listStack.length === 0) {
          flushBlock();
        } else if (!isClose && current && !current.endsWith('\n') && !/^(?:- |\d+\. )$/.test(current.split('\n').pop() || '')) {
          current += ' ';
        }
      }
    }

    while (linkStack.length > 0) {
      const link = linkStack.pop();
      const label = link.text.trim();
      current += link.url && label ? `[${label}](${encodeMdUrl(link.url)})` : link.text;
    }
    flushBlock();

    return blocks
      .join('\n\n')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function visualNodeToMarkdown(root) {
    if (!root) return '';
    const blocks = [];

    function serializeInline(node) {
      if (!node) return '';
      if (node.nodeType === 3) {
        return formatPlainPaste(node.nodeValue || '');
      }
      if (node.nodeType !== 1) return '';
      const tag = String(node.tagName || '').toLowerCase();
      if (DROP_CONTENT_TAGS.has(tag)) return '';
      if (tag === 'br') return '\n';
      const inner = Array.from(node.childNodes || []).map(serializeInline).join('');
      if (tag === 'strong' || tag === 'b') return inner ? `**${inner}**` : '';
      if (tag === 'em' || tag === 'i') return inner ? `*${inner}*` : '';
      if (tag === 'a') {
        const href = safeLinkUrl(node.getAttribute?.('href') || '');
        const label = inner.trim();
        return href && label ? `[${label}](${encodeMdUrl(href)})` : inner;
      }
      return inner;
    }

    function pushLines(text) {
      const cleaned = formatPlainPaste(text).replace(/\n+$/g, '').trim();
      if (cleaned) blocks.push(cleaned);
    }

    function walkBlock(node) {
      if (!node) return;
      if (node.nodeType === 3) {
        pushLines(node.nodeValue || '');
        return;
      }
      if (node.nodeType !== 1) return;
      const tag = String(node.tagName || '').toLowerCase();
      if (DROP_CONTENT_TAGS.has(tag)) return;
      if (/^h[1-6]$/.test(tag)) {
        const level = Math.min(3, parseInt(tag[1], 10));
        const text = serializeInline(node).replace(/\n+/g, ' ').trim();
        if (text) blocks.push(`${'#'.repeat(level)} ${text}`);
        return;
      }
      if (tag === 'ul' || tag === 'ol') {
        const items = [];
        let idx = 1;
        for (const child of Array.from(node.children || [])) {
          if (String(child.tagName || '').toLowerCase() !== 'li') continue;
          const text = serializeInline(child).replace(/\n+/g, ' ').trim();
          if (text) items.push(tag === 'ol' ? `${idx++}. ${text}` : `- ${text}`);
        }
        if (items.length) blocks.push(items.join('\n'));
        return;
      }
      if (tag === 'p' || tag === 'div') {
        const hasBlockChild = Array.from(node.children || []).some(c =>
          ['p', 'div', 'ul', 'ol', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'].includes(String(c.tagName || '').toLowerCase())
        );
        if (hasBlockChild) {
          Array.from(node.childNodes || []).forEach(walkBlock);
        } else {
          const text = serializeInline(node).replace(/^\n+|\n+$/g, '');
          if (text.trim()) blocks.push(text);
        }
        return;
      }
      pushLines(serializeInline(node));
    }

    Array.from(root.childNodes || []).forEach(walkBlock);
    return blocks.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  function computeLineDiff(oldText, newText) {
    const a = formatPlainPaste(oldText).split('\n');
    const b = formatPlainPaste(newText).split('\n');
    if (a.length * b.length > 40000) {
      return [
        ...a.map(text => ({ type: 'removed', text })),
        ...b.map(text => ({ type: 'added', text }))
      ];
    }
    const m = a.length, n = b.length;
    const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        dp[i][j] = a[i] === b[j] ? 1 + dp[i + 1][j + 1] : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    const out = [];
    let i = 0, j = 0;
    while (i < m && j < n) {
      if (a[i] === b[j]) { out.push({ type: 'same', text: a[i] }); i++; j++; }
      else if (dp[i + 1][j] >= dp[i][j + 1]) { out.push({ type: 'removed', text: a[i] }); i++; }
      else { out.push({ type: 'added', text: b[j] }); j++; }
    }
    while (i < m) out.push({ type: 'removed', text: a[i++] });
    while (j < n) out.push({ type: 'added', text: b[j++] });
    return out;
  }

  function formatRevisionDate(value) {
    if (!value) return 'Data não informada';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return String(value);
    try {
      return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
    } catch {
      return d.toISOString();
    }
  }

  function origemLabel(origem) {
    if (origem === 'BASELINE') return 'Baseline';
    if (origem === 'CRIACAO') return 'Criação';
    return 'Atualização';
  }

  const instances = new WeakMap();
  const workspaces = new Set();
  global.addEventListener('beforeunload', event => {
    if ([...workspaces].some(w => w.active() && w.pending())) {
      event.preventDefault();
      event.returnValue = '';
    }
  });

  const configs = {
    noticias: {
      name: 'Notícia',
      audience: 'Público — site institucional',
      date: 'data_noticia',
      link: ref => '/noticia.html?ref=' + encodeURIComponent(ref)
    },
    informes: {
      name: 'Informe',
      audience: 'Restrito aos filiados autenticados',
      date: 'data_informe',
      link: ref => '/area-filiado/informes/' + encodeURIComponent(ref)
    }
  };

  function mount(root, kind) {
    const cfg = configs[kind];
    if (!cfg) return;
    const previous = instances.get(root);
    if (previous?.active()) return previous.refresh();
    for (const item of workspaces) if (!item.active()) workspaces.delete(item);

    const api = '/api/' + kind;
    let record = null, dirty = false, busy = false, timer, blockedCreate = false;
    let readOnly = false, restoredHold = false, conflictHold = false;
    let editorMode = 'markdown';
    let lastSavedSnapshot = null;
    let restoredDateRef = null;
    let revision = 0, generation = 0, records = [], queue = [];
    let historyPage = 1, historyTotalPages = 1, historyItems = [], selectedRevision = null;
    let editorSession = 0, historyListRequest = 0, historyDetailRequest = 0;

    root.innerHTML = `<section class="ui-card" data-editorial-r3>
      <h2>${cfg.name === 'Notícia' ? 'Notícias do site' : 'Informes internos'}</h2>
      <p>${cfg.audience}</p>
      <button type="button" class="ui-button ui-button-secondary" data-new>+ Novo rascunho</button>
      <p role="status" data-list-status></p><div data-editor></div><div data-list></div>
      <button type="button" class="ui-button ui-button-outline" data-refresh>Atualizar lista</button>
    </section>`;

    const panel = root.querySelector('[data-editorial-r3]');
    const active = () => panel.isConnected && root.contains(panel);
    const $ = selector => panel.querySelector(selector);
    const listStatus = msg => { $('[data-list-status]').textContent = msg; };

    async function req(path, options) {
      const r = await global.Api.apiFetch(path, options);
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        const err = Error(data.message || data.error || 'Não foi possível concluir a operação.');
        err.status = r.status;
        err.code = data.code;
        throw err;
      }
      return data;
    }

    async function refresh() {
      const gen = ++generation;
      try {
        const data = await req(api);
        if (!active() || generation !== gen) return;
        if (!Array.isArray(data)) throw Error('Resposta editorial inesperada.');
        records = data;
        const list = $('[data-list]');
        list.innerHTML = ['Rascunhos', 'Publicados', 'Arquivados'].map((group, i) => {
          const items = records.filter(n =>
            i === 0 ? n.status === 'RASCUNHO'
              : i === 1 ? n.status === 'PUBLICADA' && n.status_editorial === 'ATUAL'
                : n.status === 'PUBLICADA' && n.status_editorial === 'ARQUIVADA'
          );
          return `<h3>${group} (${items.length})</h3><div style="display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(min(240px,100%),1fr));">${items.map(n => `<article class="section-box" style="padding:14px;overflow-wrap:anywhere"><strong>${esc(n.titulo)}</strong><p>${esc(n.subtitulo || '')}</p>
            ${n.is_editable && n.status_editorial === 'ATUAL' ? `<button type="button" class="ui-button ui-button-outline" data-edit="${esc(n.id)}">Editar</button>` : ''}
            ${n.status === 'PUBLICADA' && n.status_editorial === 'ARQUIVADA' ? `<button type="button" class="ui-button ui-button-outline" data-history="${esc(n.id)}">Ver histórico</button>` : ''}
            ${n.status === 'PUBLICADA' && n.public_ref ? `<a href="${esc(cfg.link(n.public_ref))}" target="_blank" rel="noopener noreferrer">Visualizar publicado</a>` : ''}
            </article>`).join('') || '<p>Nenhum conteúdo.</p>'}</div>`;
        }).join('');
        list.querySelectorAll('[data-edit]').forEach(btn => btn.onclick = () => open(btn.dataset.edit));
        list.querySelectorAll('[data-history]').forEach(btn => btn.onclick = () => open(btn.dataset.history, { readOnly: true }));
        listStatus('');
      } catch (e) { if (active()) listStatus(e.message); }
    }

    function mayLeave() {
      return !busy && (readOnly || !(dirty || queue.length) || global.confirm('Há alterações ou mídias não enviadas. Deseja descartá-las?'));
    }

    function status(msg) { const node = $('[data-save-status]'); if (node) node.textContent = msg; }
    function historyStatus(msg) { const node = $('[data-history-status]'); if (node) node.textContent = msg; }
    function modeStatus(msg) { const node = $('[data-editor-mode-status]'); if (node) node.textContent = msg; }

    function datePayloadValue(dateInputVal) {
      if (!dateInputVal) return null;
      if (kind !== 'noticias') return dateInputVal;
      if (restoredDateRef && String(restoredDateRef).slice(0, 10) === dateInputVal) return restoredDateRef;
      if (String(record?.[cfg.date] || '').slice(0, 10) === dateInputVal) return record[cfg.date];
      return dateInputVal + 'T12:00:00-03:00';
    }

    function payload() {
      return {
        titulo: $('[name=titulo]').value.trim(),
        subtitulo: $('[name=subtitulo]').value,
        conteudo: $('[name=conteudo]').value,
        ...(kind === 'noticias' ? { capa_url: $('[name=capa_url]').value.trim() } : {}),
        [cfg.date]: datePayloadValue($('[name=data]').value)
      };
    }

    function snapshotCurrent() {
      return JSON.stringify({
        titulo: $('[name=titulo]')?.value.trim() || '',
        subtitulo: $('[name=subtitulo]')?.value || '',
        conteudo: $('[name=conteudo]')?.value || '',
        data: $('[name=data]')?.value || '',
        ...(kind === 'noticias' ? { capa_url: $('[name=capa_url]')?.value.trim() || '' } : {})
      });
    }

    function coverUrl() {
      return safeUrl(kind === 'noticias' ? $('[name=capa_url]')?.value : record?.capa_url);
    }

    function mountSafePreview(container, markdown) {
      if (!container) return;
      if (global.InformesRenderer?.mountRenderedMarkdown) {
        global.InformesRenderer.mountRenderedMarkdown(container, markdown);
      } else {
        container.innerHTML = renderSafeMarkdownFallback(markdown);
      }
    }

    function renderPreview() {
      const node = $('[data-preview]');
      if (!node) return;
      $('[data-preview-title]').textContent = $('[name=titulo]').value || 'Título da matéria';
      $('[data-preview-subtitle]').textContent = $('[name=subtitulo]').value;
      $('[data-preview-date]').textContent = $('[name=data]').value;
      const cover = coverUrl();
      $('[data-preview-cover]').innerHTML = cover
        ? `<img alt="Capa da matéria" src="${esc(cover)}" style="display:block;width:100%;max-height:300px;object-fit:cover;border-radius:8px">`
        : '';
      mountSafePreview($('[data-preview-body]'), $('[name=conteudo]').value);
      $('[data-preview-gallery]').innerHTML = (record?.midias || []).map(m => {
        const url = safeUrl(m.url);
        if (!url || url === cover) return '';
        return m.tipo === 'IMAGEM'
          ? `<img loading="lazy" alt="Imagem anexada" src="${esc(url)}" style="width:100%;max-height:240px;object-fit:contain">`
          : `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">Vídeo anexado</a>`;
      }).join('');
    }

    function syncVisualToMarkdown() {
      const visual = $('[data-visual-editor]');
      const textarea = $('[name=conteudo]');
      if (!visual || !textarea) return;
      textarea.value = visualNodeToMarkdown(visual);
    }

    function setEditorMode(mode, { silent = false } = {}) {
      const textarea = $('[name=conteudo]');
      const visual = $('[data-visual-editor]');
      if (!textarea || !visual) return false;

      if (mode === 'visual') {
        if (readOnly) return false;
        const currentMd = textarea.value;
        if (!canRoundtripMarkdown(currentMd)) {
          editorMode = 'markdown';
          textarea.hidden = false;
          visual.hidden = true;
          updateModeButtons();
          if (!silent) {
            modeStatus('Este texto contém elementos avançados ou HTML literal; o modo Markdown foi mantido para evitar perda de conteúdo.');
          }
          return false;
        }
        visual.innerHTML = markdownToSafeVisualHtml(currentMd) || '<p><br></p>';
        textarea.hidden = true;
        visual.hidden = false;
        editorMode = 'visual';
        updateModeButtons();
        if (!silent) modeStatus('Modo visual ativo (Markdown continua sendo o formato salvo).');
        return true;
      }

      if (editorMode === 'visual') {
        syncVisualToMarkdown();
      }
      textarea.hidden = false;
      visual.hidden = true;
      editorMode = 'markdown';
      updateModeButtons();
      if (!silent) {
        modeStatus(
          canRoundtripMarkdown(textarea.value)
            ? 'Modo Markdown ativo.'
            : 'Modo Markdown ativo (conteúdo avançado/literal preservado integralmente).'
        );
      }
      return true;
    }

    function updateModeButtons() {
      panel.querySelectorAll('[data-editor-mode]').forEach(btn => {
        const isCurrent = btn.dataset.editorMode === editorMode;
        btn.setAttribute('aria-pressed', isCurrent ? 'true' : 'false');
      });
    }

    function changed() {
      if (readOnly) return;
      dirty = true;
      revision++;
      renderPreview();
      if (selectedRevision) renderRevisionDetail(selectedRevision);
      clearTimeout(timer);
      if (conflictHold) {
        status('Alterações locais preservadas. Resolva o conflito antes de salvar.');
        return;
      }
      if (restoredHold) {
        status('Alterações pendentes (salvamento automático pausado até gravação explícita).');
        return;
      }
      if (record?.status === 'RASCUNHO') {
        status('Alterações pendentes…');
        timer = setTimeout(() => { if (dirty && !busy && active() && !restoredHold && !conflictHold) save(true); }, 1200);
      } else {
        status('Alterações não salvas.');
      }
    }

    function lock(value) {
      busy = value;
      panel.querySelectorAll('button,input,textarea').forEach(b => {
        if (readOnly && b.closest('[data-editor]') && !b.hasAttribute('data-close') && !b.closest('[data-history-panel]') && !b.hasAttribute('data-device')) {
          b.disabled = true;
          return;
        }
        b.disabled = value;
      });
      const visual = $('[data-visual-editor]');
      if (visual) visual.setAttribute('contenteditable', value || readOnly ? 'false' : 'true');
      if (!value && !readOnly && $('[data-upload-send]')) {
        $('[data-upload-send]').disabled = !queue.some(item => !item.uncertain);
      }
      if (!value && $('[data-history-prev]')) {
        $('[data-history-prev]').disabled = historyPage <= 1;
      }
      if (!value && $('[data-history-next]')) {
        $('[data-history-next]').disabled = historyPage >= historyTotalPages;
      }
    }

    async function save(auto = false) {
      if (!active() || busy || readOnly || blockedCreate || (auto && (record?.status !== 'RASCUNHO' || restoredHold || conflictHold))) return false;
      clearTimeout(timer);
      if (editorMode === 'visual') syncVisualToMarkdown();
      if (auto && lastSavedSnapshot !== null && snapshotCurrent() === lastSavedSnapshot) {
        dirty = false;
        status('Sem alterações para salvar.');
        return false;
      }
      const data = payload();
      if (!data.titulo || !data.conteudo.trim()) { status('Preencha título e conteúdo para salvar.'); return false; }
      if (data.capa_url && !safeUrl(data.capa_url)) { status('Use um endereço de capa HTTP ou HTTPS.'); return false; }
      if (record?.status === 'PUBLICADA' && !global.confirm('Atualizar o texto publicado agora?')) return false;

      const wasNew = !record?.id;
      const version = revision;
      const body = wasNew ? data : {
        ...data,
        expected_status: record.status,
        ...(record.versao_conteudo ? { expected_versao: record.versao_conteudo } : {})
      };

      lock(true);
      status('Salvando…');
      try {
        const saved = await req(wasNew ? api : api + '/' + encodeURIComponent(record.id), {
          method: wasNew ? 'POST' : 'PUT',
          body
        });
        if (!saved.id || saved.status !== (wasNew ? 'RASCUNHO' : record.status) || (!wasNew && saved.id !== record.id)) {
          throw Error('Resposta não confirmada. Confira a lista.');
        }
        record = { ...record, ...saved };
        restoredHold = false;
        conflictHold = false;
        restoredDateRef = null;
        lastSavedSnapshot = snapshotCurrent();
        renderMedia();
        dirty = revision !== version;
        status('Salvo no servidor.');
        $('[data-publish]').hidden = record.status !== 'RASCUNHO';
        $('[data-archive]').hidden = record.status !== 'PUBLICADA';
        const historyPanel = $('[data-history-panel]');
        if (historyPanel) historyPanel.hidden = false;
        await refresh();
        return true;
      } catch (e) {
        if (wasNew) blockedCreate = true;
        if (e.status === 409) {
          conflictHold = true;
          dirty = true;
          status(e.message + ' Suas alterações locais foram preservadas; o salvamento automático foi pausado até recarregar ou conferir o histórico.');
        } else {
          status(e.message + (wasNew ? ' Confira a lista antes de iniciar outro rascunho; o envio pode ter sido recebido.' : ' Suas alterações continuam na edição.'));
        }
        return false;
      } finally {
        lock(false);
      }
    }

    function renderMedia() {
      const area = $('[data-media]');
      if (!area) return;
      const items = record?.midias || [];
      area.innerHTML = items.map(m => {
        const url = safeUrl(m.url);
        if (!url) return '';
        const image = m.tipo === 'IMAGEM';
        const selected = image && url === coverUrl();
        return `<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          ${image ? `<img alt="" src="${esc(url)}" style="width:84px;height:64px;object-fit:cover">` : `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">Vídeo</a>`}
          ${!readOnly && image ? `<button type="button" class="ui-button ui-button-outline" data-cover="${esc(m.id)}">${selected ? 'Capa selecionada' : 'Definir capa'}</button>` : ''}
          ${!readOnly ? `<button type="button" class="ui-button ui-button-outline" data-remove="${esc(m.id)}">Remover</button>` : ''}
        </div>`;
      }).join('') || '<p>Nenhuma mídia anexada.</p>';
      if (!readOnly) {
        area.querySelectorAll('[data-remove]').forEach(btn => btn.onclick = async () => {
          if (busy || !record?.id || !global.confirm('Remover esta mídia do conteúdo?')) return;
          const media = items.find(m => String(m.id) === btn.dataset.remove);
          if (!media) return;
          if (kind === 'noticias' && [safeUrl(record.capa_url), coverUrl()].includes(safeUrl(media.url))) {
            status('Retire ou altere a capa e salve antes de remover esta imagem.');
            return;
          }
          lock(true);
          try {
            await req(api + '/midias/' + encodeURIComponent(media.id), { method: 'DELETE' });
            record.midias = items.filter(m => m.id !== media.id);
            if (kind === 'informes' && (media.id === record.capa_midia_id || safeUrl(media.url) === coverUrl())) {
              record.capa_midia_id = null;
              record.capa_url = null;
            }
            renderMedia();
            status('Mídia removida.');
          } catch (e) { status(e.message); }
          finally { lock(false); }
        });
        area.querySelectorAll('[data-cover]').forEach(btn => btn.onclick = async () => {
          if (busy || !record?.id) return;
          const media = items.find(m => String(m.id) === btn.dataset.cover);
          if (!media) return;
          if (kind === 'noticias') { $('[name=capa_url]').value = media.url; changed(); renderMedia(); return; }
          await setInformeCover(media.id);
        });
      }
      renderPreview();
    }

    async function setInformeCover(id) {
      if (busy || readOnly || !record?.id) return;
      if (record.status === 'PUBLICADA' && !global.confirm('Alterar a capa publicada agora?')) return;
      lock(true);
      try {
        const saved = await req(api + '/' + encodeURIComponent(record.id) + '/capa', {
          method: 'PUT',
          body: { coverMediaId: id }
        });
        if (!saved.success || saved.capa_midia_id !== id) throw Error('Capa não confirmada; confira o conteúdo.');
        record.capa_url = saved.capa_url;
        record.capa_midia_id = saved.capa_midia_id;
        renderMedia();
        status(id ? 'Capa definida.' : 'Capa retirada.');
      } catch (e) { status(e.message); }
      finally { lock(false); }
    }

    function renderQueue() {
      const area = $('[data-upload-queue]');
      if (!area) return;
      area.innerHTML = queue.map((item, i) => `<li style="margin:6px 0;overflow-wrap:anywhere">${esc(item.file.name)} · ${(item.file.size / 1048576).toFixed(1)} MB
        ${item.uncertain ? ' — envio não confirmado; confira a galeria antes de selecionar novamente.' : ''}
        <button type="button" class="ui-button ui-button-outline" data-queue-remove="${i}">Retirar da fila</button></li>`).join('');
      area.querySelectorAll('[data-queue-remove]').forEach(btn => btn.onclick = () => {
        if (!busy) { queue.splice(Number(btn.dataset.queueRemove), 1); renderQueue(); }
      });
      $('[data-upload-send]').disabled = busy || readOnly || !queue.some(item => !item.uncertain);
    }

    function enqueue(files) {
      if (busy || readOnly || !active()) return;
      let skipped = 0;
      for (const file of files) {
        if (queue.length >= 10 || !/^(image|video)\//.test(file.type) || !file.size || file.size > 50 * 1048576) { skipped++; continue; }
        if (queue.some(item => item.file.name === file.name && item.file.size === file.size && item.file.lastModified === file.lastModified)) { skipped++; continue; }
        queue.push({ file, uncertain: false });
      }
      renderQueue();
      status(skipped ? `${skipped} arquivo(s) ignorado(s): duplicado, formato inválido, acima de 50 MB ou limite de 10 por fila.` : 'Mídias selecionadas. Envie quando estiver pronto.');
    }

    async function uploadQueue() {
      if (busy || readOnly || !active() || !queue.some(item => !item.uncertain)) return;
      if ((!record?.id || (dirty && record.status === 'RASCUNHO' && !restoredHold && !conflictHold)) && !(await save())) return;
      if (record.status === 'PUBLICADA' && !global.confirm('Adicionar mídias ao conteúdo publicado agora?')) return;
      const id = record.id;
      const batch = queue.filter(item => !item.uncertain);
      lock(true);
      let done = 0;
      try {
        for (const item of batch) {
          status(`Enviando ${done + 1} de ${batch.length}: ${item.file.name}…`);
          try {
            const fd = new FormData();
            fd.append('file', item.file);
            fd.append('tipo', item.file.type.startsWith('video/') ? 'VIDEO' : 'IMAGEM');
            const media = await req(api + '/' + encodeURIComponent(id) + '/midias', { method: 'POST', body: fd });
            if (!media.id || !safeUrl(media.url)) throw Error('Envio não confirmado.');
            record.midias = [...(record.midias || []), media];
            queue = queue.filter(entry => entry !== item);
            done++;
            renderMedia();
            renderQueue();
            lock(true);
          } catch (e) {
            item.uncertain = true;
            try {
              const latest = await req(api + '/' + encodeURIComponent(id));
              if (latest.id === id && Array.isArray(latest.midias)) {
                record.midias = latest.midias;
                record.capa_url = latest.capa_url;
                record.capa_midia_id = latest.capa_midia_id;
              }
            } catch {}
            renderMedia();
            renderQueue();
            status(`${done} mídia(s) enviada(s). ${e.message} Confira a galeria; o arquivo incerto não será reenviado automaticamente.`);
            return;
          }
        }
        status(`${done} mídia(s) anexada(s). Conteúdo não publicado automaticamente.`);
      } finally {
        lock(false);
      }
    }

    async function transition(action) {
      if (busy || readOnly || !record?.id || dirty || queue.length) {
        status('Salve as alterações e resolva a fila de mídias antes de continuar.');
        return;
      }
      const text = action === 'publicar'
        ? 'Publicar este rascunho? A publicação atual anterior irá para o acervo, sem alterar outros rascunhos.'
        : 'Arquivar a publicação atual? Ela permanecerá no acervo.';
      if (!global.confirm(text)) return;
      lock(true);
      try {
        await req(api + '/' + encodeURIComponent(record.id) + '/' + action, { method: 'POST' });
        close();
        await refresh();
        listStatus('Operação concluída.');
      } catch (e) {
        status(e.message + ' Confira a lista antes de repetir.');
      } finally {
        lock(false);
      }
    }

    function renderHistoryList() {
      const list = $('[data-history-list]');
      const pageLabel = $('[data-history-page]');
      if (!list) return;
      if (pageLabel) pageLabel.textContent = `Página ${historyPage} de ${historyTotalPages}`;
      if ($('[data-history-prev]')) $('[data-history-prev]').disabled = busy || historyPage <= 1;
      if ($('[data-history-next]')) $('[data-history-next]').disabled = busy || historyPage >= historyTotalPages;

      if (!historyItems.length) {
        list.innerHTML = '<p>Nenhuma revisão registrada.</p>';
        return;
      }
      list.innerHTML = historyItems.map(item => {
        const badge = origemLabel(item.origem);
        const autoria = item.autoria_registrada ? 'Autoria registrada' : 'Autoria não registrada';
        const isSelected = selectedRevision && selectedRevision.id === item.id;
        return `<div style="border:1px solid ${isSelected ? '#1f6fb2' : '#dbe3ed'};border-radius:8px;padding:10px;display:grid;gap:4px">
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
            <strong>Revisão #${esc(item.revisao_numero)}</strong>
            <span>${esc(badge)}</span>
            <small>${esc(formatRevisionDate(item.criado_em))}</small>
            <small>${esc(autoria)}</small>
            <small>${esc(item.conteudo_tamanho)} caractere(s)</small>
          </div>
          <div style="overflow-wrap:anywhere"><strong>${esc(item.titulo || '')}</strong></div>
          <div style="color:#475569;overflow-wrap:anywhere">${esc(item.resumo || '(sem texto)')}</div>
          <div>
            <button type="button" class="ui-button ui-button-outline" data-revision-view="${esc(item.id)}">Visualizar / Comparar</button>
          </div>
        </div>`;
      }).join('');
      list.querySelectorAll('[data-revision-view]').forEach(btn => {
        btn.onclick = () => viewRevision(btn.dataset.revisionView);
      });
    }

    function renderRevisionDetail(rev) {
      const container = $('[data-revision-detail]');
      if (!container) return;
      if (!rev) {
        container.replaceChildren();
        return;
      }
      const revDate = String(rev[cfg.date] || '').slice(0, 10);
      const currentTitle = $('[name=titulo]')?.value || '';
      const currentSubtitle = $('[name=subtitulo]')?.value || '';
      const currentDate = $('[name=data]')?.value || '';
      const currentBody = $('[name=conteudo]')?.value || '';
      const diff = computeLineDiff(currentBody, rev.conteudo || '');
      const diffHtml = diff.map(line => {
        const prefix = line.type === 'added' ? '+ ' : line.type === 'removed' ? '- ' : '  ';
        const bg = line.type === 'added' ? '#ecfdf5' : line.type === 'removed' ? '#fef2f2' : 'transparent';
        return `<div style="background:${bg};white-space:pre-wrap;overflow-wrap:anywhere">${esc(prefix + line.text)}</div>`;
      }).join('');
      const autoria = rev.autoria_registrada ? 'Autoria registrada' : 'Autoria não registrada';
      const canRestore = !readOnly && record?.is_editable && record.status_editorial === 'ATUAL';

      container.innerHTML = `<div style="border:1px solid #cbd5e1;border-radius:8px;padding:12px;display:grid;gap:8px;margin-top:8px">
        <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center">
          <strong>Comparação — Revisão #${esc(rev.revisao_numero)} (${esc(origemLabel(rev.origem))})</strong>
          <small>${esc(formatRevisionDate(rev.criado_em))} · ${esc(autoria)}</small>
        </div>
        <p style="margin:0"><strong>Título:</strong> ${esc(rev.titulo)} <small>(${rev.titulo === currentTitle ? 'Sem alteração' : 'Alterado'})</small></p>
        <p style="margin:0"><strong>Subtítulo:</strong> ${esc(rev.subtitulo || '—')} <small>(${(rev.subtitulo || '') === currentSubtitle ? 'Sem alteração' : 'Alterado'})</small></p>
        <p style="margin:0"><strong>Data:</strong> ${esc(revDate || '—')} <small>(${revDate === currentDate ? 'Sem alteração' : 'Alterado'})</small></p>
        <div>
          <strong>Diferenças no texto</strong> <small>(- formulário atual / + revisão selecionada)</small>
          <pre style="margin:4px 0;padding:8px;border:1px solid #e2e8f0;border-radius:6px;max-height:220px;overflow:auto;font-family:monospace;font-size:0.85rem">${diffHtml}</pre>
        </div>
        <div>
          <strong>Prévia segura da revisão</strong>
          <div class="markdown-body" data-revision-preview style="border:1px solid #e2e8f0;border-radius:6px;padding:10px;overflow-wrap:anywhere"></div>
        </div>
        ${canRestore ? '<div><button type="button" class="ui-button ui-button-secondary" data-revision-restore>Carregar campos no formulário</button> <small>Não salva, não publica e não altera capa ou mídias.</small></div>' : ''}
      </div>`;

      mountSafePreview($('[data-revision-preview]'), rev.conteudo || '');
      const restoreBtn = $('[data-revision-restore]');
      if (restoreBtn) {
        restoreBtn.onclick = () => restoreRevisionToForm(rev);
      }
    }

    async function loadHistory(page = 1) {
      if (!active() || !record?.id) return;
      const session = editorSession, request = ++historyListRequest;
      const current = () => active() && editorSession === session && historyListRequest === request;
      historyStatus('Carregando histórico…');
      try {
        const data = await req(`${api}/${encodeURIComponent(record.id)}/revisoes?pagina=${encodeURIComponent(page)}&limite=10`);
        if (!current()) return;
        historyItems = Array.isArray(data.items) ? data.items : [];
        historyPage = Number(data.pagination?.page || page);
        historyTotalPages = Math.max(1, Number(data.pagination?.totalPages || 1));
        historyStatus('');
        renderHistoryList();
      } catch (e) {
        if (current()) historyStatus(e.message);
      }
    }

    async function viewRevision(revisaoId) {
      if (!active() || !record?.id || !revisaoId) return;
      const session = editorSession, request = ++historyDetailRequest;
      const current = () => active() && editorSession === session && historyDetailRequest === request;
      historyStatus('Carregando revisão selecionada…');
      try {
        const rev = await req(`${api}/${encodeURIComponent(record.id)}/revisoes/${encodeURIComponent(revisaoId)}`);
        if (!current()) return;
        if (rev.id !== revisaoId || rev[kind === 'noticias' ? 'noticia_id' : 'informe_id'] !== record.id) {
          throw Error('Revisão não corresponde ao conteúdo aberto.');
        }
        selectedRevision = rev;
        historyStatus('');
        renderHistoryList();
        renderRevisionDetail(rev);
      } catch (e) {
        if (current()) historyStatus(e.message);
      }
    }

    function restoreRevisionToForm(rev) {
      if (readOnly || busy || !record?.is_editable || record.status_editorial !== 'ATUAL') return;
      if (dirty && !global.confirm('Há alterações pendentes no formulário. Substituir título, subtítulo, texto e data pelos dados desta revisão? Nada será salvo ou publicado automaticamente.')) {
        return;
      }
      clearTimeout(timer);
      $('[name=titulo]').value = rev.titulo ?? '';
      $('[name=subtitulo]').value = rev.subtitulo ?? '';
      $('[name=conteudo]').value = rev.conteudo ?? '';
      const revDateRaw = rev[cfg.date] || '';
      restoredDateRef = revDateRaw || null;
      $('[name=data]').value = revDateRaw ? String(revDateRaw).slice(0, 10) : '';

      if (editorMode === 'visual') {
        if (!setEditorMode('visual', { silent: true })) {
          modeStatus('Revisão carregada em modo Markdown para preservar integralmente o conteúdo.');
        }
      } else {
        modeStatus(
          canRoundtripMarkdown($('[name=conteudo]').value)
            ? 'Modo Markdown ativo.'
            : 'Modo Markdown ativo (conteúdo avançado/literal preservado integralmente).'
        );
      }

      // Hold autosave until an explicit Save action. Do not touch status, cover, media or versao_conteudo.
      restoredHold = true;
      dirty = true;
      revision++;
      renderPreview();
      renderRevisionDetail(rev);
      status(`Revisão #${rev.revisao_numero} carregada no formulário (não salva). Clique em '${record.status === 'PUBLICADA' ? 'Atualizar publicado' : 'Salvar rascunho'}' para gravar. O salvamento automático está pausado até uma gravação explícita.`);
    }

    function applyFormat(format) {
      if (readOnly || busy) return;
      if (editorMode === 'visual') {
        const visual = $('[data-visual-editor]');
        if (!visual) return;
        visual.focus();
        if (format === 'link') {
          const u = safeLinkUrl(global.prompt('Endereço do link (HTTP/HTTPS/mailto):') || '');
          if (!u) return;
          const sel = global.getSelection?.();
          const label = (sel && sel.rangeCount && visual.contains(sel.anchorNode) ? sel.toString() : '') || 'texto';
          const a = global.document.createElement('a');
          a.setAttribute('href', u);
          a.setAttribute('target', '_blank');
          a.setAttribute('rel', 'noopener noreferrer');
          a.textContent = label;
          if (sel && sel.rangeCount && visual.contains(sel.anchorNode)) {
            const range = sel.getRangeAt(0);
            range.deleteContents();
            range.insertNode(a);
            range.setStartAfter(a);
            range.collapse(true);
            sel.removeAllRanges();
            sel.addRange(range);
          } else {
            visual.appendChild(a);
          }
        } else if (format === 'bold') {
          global.document.execCommand('bold', false, null);
        } else if (format === 'italic') {
          global.document.execCommand('italic', false, null);
        } else if (format === 'heading') {
          global.document.execCommand('formatBlock', false, 'h2');
        } else if (format === 'ordered-list') {
          global.document.execCommand('insertOrderedList', false, null);
        } else {
          global.document.execCommand('insertUnorderedList', false, null);
        }
        syncVisualToMarkdown();
        changed();
        return;
      }

      const el = $('[name=conteudo]');
      const start = el.selectionStart, end = el.selectionEnd;
      const selected = el.value.slice(start, end) || 'texto';
      let out;
      if (format === 'link') {
        const u = safeLinkUrl(global.prompt('Endereço do link (HTTP/HTTPS/mailto):') || '');
        if (!u) return;
        out = '[' + selected + '](' + encodeMdUrl(u) + ')';
      } else if (format === 'bold') out = '**' + selected + '**';
      else if (format === 'italic') out = '*' + selected + '*';
      else if (format === 'heading') out = '\n## ' + selected + '\n';
      else if (format === 'ordered-list') out = '\n1. ' + selected + '\n';
      else out = '\n- ' + selected + '\n';
      el.setRangeText(out, start, end, 'end');
      el.focus();
      changed();
    }

    function appendInlineNodes(parent, tokens) {
      const doc = global.document;
      for (const tok of tokens) {
        if (tok.type === 'bold') {
          const el = doc.createElement('strong');
          el.textContent = tok.text;
          parent.appendChild(el);
        } else if (tok.type === 'italic') {
          const el = doc.createElement('em');
          el.textContent = tok.text;
          parent.appendChild(el);
        } else if (tok.type === 'link') {
          const href = safeLinkUrl(tok.url);
          if (href) {
            const a = doc.createElement('a');
            a.setAttribute('href', href);
            a.setAttribute('target', '_blank');
            a.setAttribute('rel', 'noopener noreferrer');
            a.textContent = tok.text;
            parent.appendChild(a);
          } else {
            parent.appendChild(doc.createTextNode(tok.text));
          }
        } else {
          parent.appendChild(doc.createTextNode(tok.text));
        }
      }
    }

    function insertTextInVisualEditor(visual, text, { richMarkdown = false } = {}) {
      const clean = formatPlainPaste(text);
      if (!clean) return;
      const doc = global.document;
      const sel = global.getSelection?.();
      const blocks = richMarkdown ? parseSafeMarkdownBlocks(clean) : null;
      let nodeToInsert;

      if (blocks && blocks.length > 0 && doc.createDocumentFragment) {
        const frag = doc.createDocumentFragment();
        const singleInline = blocks.length === 1 && blocks[0].type === 'p' && blocks[0].lines.length === 1;
        if (singleInline) {
          appendInlineNodes(frag, blocks[0].lines[0]);
        } else {
          for (const block of blocks) {
            if (block.type === 'heading') {
              const h = doc.createElement('h' + block.level);
              appendInlineNodes(h, block.inline);
              frag.appendChild(h);
            } else if (block.type === 'ul' || block.type === 'ol') {
              const list = doc.createElement(block.type);
              for (const item of block.items) {
                const li = doc.createElement('li');
                appendInlineNodes(li, item);
                list.appendChild(li);
              }
              frag.appendChild(list);
            } else {
              const p = doc.createElement('p');
              block.lines.forEach((lineTokens, idx) => {
                if (idx > 0) p.appendChild(doc.createElement('br'));
                appendInlineNodes(p, lineTokens);
              });
              frag.appendChild(p);
            }
          }
        }
        nodeToInsert = frag;
      } else {
        nodeToInsert = doc.createTextNode(clean);
      }

      if (sel && sel.rangeCount && visual.contains(sel.anchorNode)) {
        const range = sel.getRangeAt(0);
        range.deleteContents();
        range.insertNode(nodeToInsert);
        range.collapse(false);
        sel.removeAllRanges();
        sel.addRange(range);
      } else {
        visual.appendChild(nodeToInsert);
      }
    }

    function close() {
      ++editorSession;
      clearTimeout(timer);
      record = null;
      dirty = false;
      blockedCreate = false;
      readOnly = false;
      restoredHold = false;
      conflictHold = false;
      editorMode = 'markdown';
      lastSavedSnapshot = null;
      restoredDateRef = null;
      historyPage = 1;
      historyTotalPages = 1;
      historyItems = [];
      selectedRevision = null;
      queue = [];
      $('[data-editor]').replaceChildren();
    }

    async function open(id, options = {}) {
      if (!mayLeave()) return;
      close();
      lock(true);
      try {
        record = id ? await req(api + '/' + encodeURIComponent(id)) : null;
        const isArchived = Boolean(record && (record.status_editorial === 'ARQUIVADA' || !record.is_editable));
        readOnly = Boolean(options.readOnly || isArchived);
        if (id && !readOnly && (!record?.is_editable || record.status_editorial !== 'ATUAL')) {
          throw Error('Conteúdo não editável.');
        }

        const n = record || {};
        const headingText = readOnly
          ? 'Consultar conteúdo arquivado (somente leitura)'
          : (n.status === 'PUBLICADA' ? 'Editar publicado' : 'Editar rascunho');

        $('[data-editor]').innerHTML = `<div class="section-box" style="margin:16px 0;padding:16px;display:grid;gap:12px">
          <h3>${headingText}</h3>
          ${readOnly ? '<p role="note">Conteúdo arquivado — somente leitura. O histórico pode ser consultado e comparado, sem edição ou restauração.</p>' : ''}
          <label>Título<input class="ui-input" name="titulo" maxlength="255" value="${esc(n.titulo)}" ${readOnly ? 'disabled' : ''}></label>
          <label>Subtítulo<input class="ui-input" name="subtitulo" maxlength="255" value="${esc(n.subtitulo)}" ${readOnly ? 'disabled' : ''}></label>
          <label>Data<input class="ui-input" name="data" type="date" value="${esc(String(n[cfg.date] || '').slice(0, 10))}" ${readOnly ? 'disabled' : ''}></label>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center" aria-label="Modo de edição">
            <button type="button" data-editor-mode="markdown" aria-pressed="true" class="ui-button ui-button-outline" ${readOnly ? 'disabled' : ''}>Markdown</button>
            <button type="button" data-editor-mode="visual" aria-pressed="false" class="ui-button ui-button-outline" ${readOnly ? 'disabled' : ''}>Editor visual</button>
            <small data-editor-mode-status role="status"></small>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap" aria-label="Formatação">
            <button type="button" data-format="bold" class="ui-button ui-button-outline" ${readOnly ? 'disabled' : ''}>Negrito</button>
            <button type="button" data-format="italic" class="ui-button ui-button-outline" ${readOnly ? 'disabled' : ''}>Itálico</button>
            <button type="button" data-format="heading" class="ui-button ui-button-outline" ${readOnly ? 'disabled' : ''}>Título</button>
            <button type="button" data-format="list" class="ui-button ui-button-outline" ${readOnly ? 'disabled' : ''}>Lista</button>
            <button type="button" data-format="ordered-list" class="ui-button ui-button-outline" ${readOnly ? 'disabled' : ''}>Lista numerada</button>
            <button type="button" data-format="link" class="ui-button ui-button-outline" ${readOnly ? 'disabled' : ''}>Link</button>
          </div>
          <label>Texto<textarea class="ui-textarea" name="conteudo" rows="9" ${readOnly ? 'disabled' : ''}>${esc(n.conteudo)}</textarea></label>
          <div data-visual-editor contenteditable="${readOnly ? 'false' : 'true'}" hidden aria-label="Editor visual formatado" style="min-height:180px;border:1px solid #cbd5e1;border-radius:8px;padding:12px;background:#fff;overflow-wrap:anywhere"></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap"><strong>Prévia formatada</strong><button type="button" data-device="desktop" class="ui-button ui-button-outline">Computador</button><button type="button" data-device="mobile" class="ui-button ui-button-outline">Celular</button></div>
          <div data-preview style="border:1px solid #dbe3ed;padding:16px;overflow-wrap:anywhere;width:100%;box-sizing:border-box;margin:auto"><h2 data-preview-title></h2><p data-preview-subtitle></p><small data-preview-date></small><div data-preview-cover></div><div class="markdown-body" data-preview-body></div><div data-preview-gallery style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(160px,100%),1fr));gap:10px;margin-top:12px"></div></div>
          ${kind === 'noticias' ? `<label>Endereço da capa<input class="ui-input" name="capa_url" value="${esc(n.capa_url)}" ${readOnly ? 'disabled' : ''}></label>` : ''}
          <section aria-label="Mídias da matéria" style="border:1px solid #dbe3ed;border-radius:10px;padding:14px;display:grid;gap:10px">
            <h3>Imagens e vídeos</h3><p>Selecione ou arraste até 10 arquivos por vez (máximo 50 MB por arquivo). O envio é feito para esta matéria, sem publicá-la.</p>
            <div data-drop style="border:2px dashed #a5b4c5;padding:16px;border-radius:8px" ${readOnly ? 'hidden' : ''}>
              <label>Selecionar arquivos<input type="file" data-upload accept="image/*,video/*" multiple></label>
            </div><ul data-upload-queue aria-label="Arquivos selecionados" ${readOnly ? 'hidden' : ''}></ul>
            <button type="button" class="ui-button ui-button-secondary" data-upload-send disabled ${readOnly ? 'hidden' : ''}>Enviar selecionados</button>
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap"><strong>Galeria da matéria</strong>${!readOnly ? '<button type="button" class="ui-button ui-button-outline" data-clear-cover>Retirar capa</button>' : ''}</div>
            <div data-media style="display:grid;gap:10px"></div>
          </section>
          <section data-history-panel aria-label="Histórico de revisões" ${!n.id ? 'hidden' : ''} style="border:1px solid #dbe3ed;border-radius:10px;padding:14px;display:grid;gap:10px">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
              <h3 style="margin:0">Histórico de revisões</h3>
              <button type="button" class="ui-button ui-button-outline" data-history-load>Carregar / atualizar histórico</button>
            </div>
            <small>Somente campos editoriais (título, subtítulo, texto e data). Capa e mídias não são restauradas. Selecionar uma revisão não salva nem publica automaticamente.</small>
            <p role="status" data-history-status style="margin:0"></p>
            <div data-history-list style="display:grid;gap:8px"></div>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
              <button type="button" class="ui-button ui-button-outline" data-history-prev disabled>Anterior</button>
              <small data-history-page>Página 1 de 1</small>
              <button type="button" class="ui-button ui-button-outline" data-history-next disabled>Próxima</button>
            </div>
            <div data-revision-detail></div>
          </section>
          ${!readOnly ? '<p>Salve o primeiro rascunho. Depois, as alterações do rascunho são salvas automaticamente. Alterações em publicados exigem confirmação.</p>' : ''}
          <div style="display:flex;flex-wrap:wrap;gap:8px">
            ${!readOnly ? `<button class="ui-button ui-button-secondary" type="button" data-save>${n.status === 'PUBLICADA' ? 'Atualizar publicado' : 'Salvar rascunho'}</button>` : ''}
            <button class="ui-button ui-button-outline" type="button" data-publish ${readOnly || n.status !== 'RASCUNHO' ? 'hidden' : ''}>Publicar</button>
            <button class="ui-button ui-button-outline" type="button" data-archive ${readOnly || n.status !== 'PUBLICADA' ? 'hidden' : ''}>Arquivar</button>
            <button class="ui-button ui-button-outline" type="button" data-close>Fechar editor</button>
          </div>
          <p role="status" aria-live="polite" data-save-status></p>
        </div>`;

        lastSavedSnapshot = snapshotCurrent();

        $('[data-editor]').oninput = event => {
          if (readOnly) return;
          if (event.target.matches('[data-visual-editor]')) {
            syncVisualToMarkdown();
            changed();
            return;
          }
          if (event.target.matches('textarea,input:not([type=file])')) changed();
        };

        const textarea = $('[name=conteudo]');
        textarea.onpaste = event => {
          if (readOnly) return;
          const plain = event.clipboardData?.getData('text/plain');
          if (typeof plain !== 'string') return;
          const cleaned = formatPlainPaste(plain);
          if (cleaned !== plain) {
            event.preventDefault();
            textarea.setRangeText(cleaned, textarea.selectionStart, textarea.selectionEnd, 'end');
            changed();
          }
        };

        const visual = $('[data-visual-editor]');
        visual.onpaste = event => {
          if (readOnly) return;
          event.preventDefault();
          const html = event.clipboardData?.getData('text/html') || '';
          const plain = event.clipboardData?.getData('text/plain') || '';
          const mdToInsert = html ? sanitizeRichHtmlToMarkdown(html) : formatPlainPaste(plain);
          if (!mdToInsert) return;
          insertTextInVisualEditor(visual, mdToInsert, { richMarkdown: Boolean(html) });
          syncVisualToMarkdown();
          changed();
        };

        if (!readOnly) {
          $('[data-upload]').onchange = event => { enqueue(event.target.files || []); event.target.value = ''; };
          $('[data-drop]').ondragover = event => { event.preventDefault(); };
          $('[data-drop]').ondrop = event => { event.preventDefault(); enqueue(event.dataTransfer?.files || []); };
          $('[data-upload-send]').onclick = uploadQueue;
          const clearCoverBtn = $('[data-clear-cover]');
          if (clearCoverBtn) {
            clearCoverBtn.onclick = () => {
              if (busy || !coverUrl()) return;
              if (kind === 'noticias') { $('[name=capa_url]').value = ''; changed(); renderMedia(); }
              else setInformeCover(null);
            };
          }
          $('[data-save]').onclick = () => save();
          $('[data-publish]').onclick = () => transition('publicar');
          $('[data-archive]').onclick = () => transition('arquivar');
        }

        renderMedia();
        renderQueue();
        $('[data-close]').onclick = () => { if (mayLeave()) close(); };
        panel.querySelectorAll('[data-format]').forEach(btn => btn.onclick = () => applyFormat(btn.dataset.format));
        panel.querySelectorAll('[data-editor-mode]').forEach(btn => btn.onclick = () => setEditorMode(btn.dataset.editorMode));
        panel.querySelectorAll('[data-device]').forEach(btn => btn.onclick = () => {
          $('[data-preview]').style.maxWidth = btn.dataset.device === 'mobile' ? '375px' : 'none';
        });

        $('[data-history-load]').onclick = () => loadHistory(1);
        $('[data-history-prev]').onclick = () => { if (historyPage > 1) loadHistory(historyPage - 1); };
        $('[data-history-next]').onclick = () => { if (historyPage < historyTotalPages) loadHistory(historyPage + 1); };

        modeStatus(
          canRoundtripMarkdown(textarea.value)
            ? 'Modo Markdown ativo.'
            : 'Modo Markdown ativo (conteúdo avançado/literal preservado integralmente).'
        );
        renderPreview();
        if (readOnly && n.id) await loadHistory(1);
      } catch (e) {
        listStatus(e.message);
        close();
      } finally {
        lock(false);
      }
    }

    $('[data-new]').onclick = () => open(null);
    $('[data-refresh]').onclick = refresh;
    const workspace = {
      active,
      refresh,
      pending: () => !readOnly && (busy || dirty || queue.length > 0),
      mayLeave,
      close
    };
    instances.set(root, workspace);
    workspaces.add(workspace);
    return refresh();
  }

  global.EditorialR3 = {
    mount,
    canLeave: () => {
      const active = [...workspaces].filter(w => w.active());
      if (!active.every(w => w.mayLeave())) return false;
      active.forEach(w => w.close());
      return true;
    },
    utils: Object.freeze({
      safeUrl,
      safeLinkUrl,
      formatPlainPaste,
      decodeHtmlEntities,
      canRoundtripMarkdown,
      markdownToSafeVisualHtml,
      renderSafeMarkdownFallback,
      sanitizeRichHtmlToMarkdown,
      visualNodeToMarkdown,
      computeLineDiff
    })
  };
})(window);
