/* SINPRF-SITE-UX-001 R1.2 */
(function () {
    'use strict';

    const normalize = value => String(value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLocaleLowerCase('pt-BR')
        .trim();

    const uncategorized = 'Sem categoria';

    function categoryOf(text) {
        const match = String(text || '').match(
            /(?:^|\n)\s*Categoria\s*:\s*([^\n\r]{1,60})/i
        );
        return match ? match[1].trim() : uncategorized;
    }

    function benefitOf(text) {
        const match = String(text || '').match(
            /(?:^|\n)\s*(?:Benefício|Beneficio|Vantagem|Desconto)\s*:\s*([^\n\r]{1,240})(?=\r?\n|$)/i
        );
        return match ? match[1].trim() : '';
    }

    function matches(name, category, query, selected) {
        return normalize(name).includes(normalize(query)) &&
            (!selected || normalize(category) === normalize(selected));
    }

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = {
            normalize, categoryOf, benefitOf, matches
        };
        return;
    }

    const mount = document.getElementById('cms-convenios-blocks');
    if (!mount) return;

    const create = (tag, cls, text) => {
        const el = document.createElement(tag);
        if (cls) el.className = cls;
        if (text) el.textContent = text;
        return el;
    };

    const hero = create('section', 'benefits-hero');
    hero.append(
        create('h2', '', 'Vantagens para filiados'),
        create('p', '', 'Consulte os benefícios oferecidos pelos nossos conveniados.')
    );

    const certificate = create(
        'a',
        'benefits-certificate',
        'Gerar comprovante de filiação'
    );

    certificate.href = '/area-filiado.html';
    hero.append(certificate);
    mount.before(hero);

    const toolbar = create('div', 'benefits-toolbar');
    const label = create('label', '', 'Buscar por nome');
    label.htmlFor = 'benefits-search';

    const search = create('input');
    search.id = 'benefits-search';
    search.type = 'search';
    search.placeholder = 'Nome do conveniado';
    search.autocomplete = 'off';

    const filters = create('div', 'benefits-filters');
    filters.setAttribute('role', 'group');
    filters.setAttribute('aria-label', 'Categorias');

    const count = create(
        'div',
        'benefits-count',
        'Aguardando carregamento dos convênios...'
    );

    count.setAttribute('role', 'status');
    count.setAttribute('aria-live', 'polite');

    toolbar.append(label, search, filters, count);
    mount.before(toolbar);

    let selected = '';
    let signature = '';

    const cards = () => [...mount.children].filter(
        el => el.matches('section')
    );

    function filter() {
        const all = cards();
        if (!all.length) return;

        let visible = 0;

        all.forEach(card => {
            const title = card.querySelector('h2');
            const category = card.dataset.benefitsCategory ||
                uncategorized;

            card.hidden = !matches(
                title?.textContent,
                category,
                search.value,
                selected
            );

            if (!card.hidden) visible++;
        });

        count.textContent = visible
            ? `${visible} de ${all.length} convênios`
            : 'Nenhum convênio corresponde à busca.';

        filters.querySelectorAll('button').forEach(button => {
            button.setAttribute(
                'aria-pressed',
                String(button.dataset.category === selected)
            );
        });
    }

    function rebuildFilters(all) {
        const map = new Map();

        all.forEach(card => {
            const value = card.dataset.benefitsCategory ||
                uncategorized;

            if (!map.has(normalize(value))) {
                map.set(normalize(value), value);
            }
        });

        const categories = [...map.values()].sort(
            (a, b) => a.localeCompare(b, 'pt-BR')
        );

        const nextSignature = JSON.stringify(categories);

        if (signature === nextSignature) return;
        signature = nextSignature;

        if (selected && !categories.includes(selected)) {
            selected = '';
        }

        filters.replaceChildren();

        ['', ...categories].forEach(category => {
            const button = create(
                'button', '', category || 'Todos'
            );

            button.type = 'button';
            button.dataset.category = category;

            button.addEventListener('click', () => {
                selected = category;
                filter();
            });

            filters.append(button);
        });
    }

    function missingImage(card, frame) {
        if (card.querySelector('.benefits-no-image')) return;

        const placeholder = create(
            'div', 'benefits-no-image', 'Imagem indisponível'
        );

        if (frame) {
            frame.replaceWith(placeholder);
        } else {
            const heading = card.querySelector('h2');
            if (heading) heading.after(placeholder);
            else card.prepend(placeholder);
        }
    }

    function enhance() {
        const all = cards();
        if (!all.length) return;

        mount.classList.add('benefits-grid');

        all.forEach(card => {
            if (card.dataset.benefitsEnhanced) return;

            const body = card.querySelector('.section-box');
            const original = body?.innerText || body?.textContent || '';
            const category = categoryOf(original);
            const benefit = benefitOf(original);

            card.dataset.benefitsCategory = category;

            const heading = card.querySelector('h2');
            const tag = create('span', 'benefits-category', category);

            if (heading) heading.after(tag);
            else card.prepend(tag);

            const image = card.querySelector(
                '.cms-convenio-media-frame img'
            );

            if (image) {
                image.loading = 'lazy';

                const fallback = () => missingImage(
                    card,
                    image.closest('.cms-convenio-media-frame') || image
                );

                image.addEventListener('error', fallback, { once: true });

                if (image.complete && !image.naturalWidth) {
                    fallback();
                }
            } else if (!card.querySelector('video')) {
                missingImage(card);
            }

            if (benefit && body) {
                body.before(create(
                    'p', 'benefits-highlight', benefit
                ));
            }

            if (body) {
                const details = create('details');
                const summary = create('summary', '', 'Ver detalhes e contatos');

                body.before(details);
                details.append(summary, body);

                if (!benefit && original.length <= 280) {
                    details.open = true;
                }
            }

            card.dataset.benefitsEnhanced = '1';
        });

        rebuildFilters(all);
        filter();
    }

    search.addEventListener('input', filter);

    const observer = new MutationObserver(enhance);
    observer.observe(mount, { childList: true });

    enhance();

    window.setTimeout(() => {
        if (!cards().length) {
            count.textContent =
                'Nenhum convênio disponível para exibição no momento.';
        }
    }, 12000);
})();