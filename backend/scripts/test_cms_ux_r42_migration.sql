\set ON_ERROR_STOP on
-- Synthetic disposable PostgreSQL 17 database ONLY. Never point at production.

CREATE TABLE noticias (
  id UUID PRIMARY KEY,
  titulo TEXT NOT NULL,
  subtitulo TEXT,
  conteudo TEXT NOT NULL,
  status TEXT NOT NULL,
  autor_id UUID,
  capa_url TEXT,
  destaque BOOLEAN DEFAULT false,
  data_noticia TIMESTAMPTZ DEFAULT NOW(),
  status_editorial TEXT NOT NULL,
  is_editable BOOLEAN NOT NULL DEFAULT true,
  sort_date TIMESTAMPTZ DEFAULT NOW(),
  published_at TIMESTAMPTZ,
  archived_at TIMESTAMPTZ,
  public_ref TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE informes (
  id UUID PRIMARY KEY,
  titulo TEXT NOT NULL,
  subtitulo TEXT,
  conteudo TEXT NOT NULL,
  status TEXT NOT NULL,
  autor_id UUID,
  capa_url TEXT,
  capa_midia_id UUID,
  destaque BOOLEAN DEFAULT false,
  data_informe TIMESTAMPTZ DEFAULT NOW(),
  status_editorial TEXT NOT NULL,
  is_editable BOOLEAN NOT NULL DEFAULT true,
  sort_date TIMESTAMPTZ DEFAULT NOW(),
  published_at TIMESTAMPTZ,
  archived_at TIMESTAMPTZ,
  public_ref TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX ux_noticias_r3_publicada_atual
  ON noticias ((1)) WHERE status_editorial = 'ATUAL' AND status = 'PUBLICADA';
CREATE UNIQUE INDEX ux_informes_r3_publicada_atual
  ON informes ((1)) WHERE status_editorial = 'ATUAL' AND status = 'PUBLICADA';

-- Synthetic pre-existing rows (must receive baseline revision without invented author).
INSERT INTO noticias (id, titulo, subtitulo, conteudo, status, autor_id, capa_url, data_noticia, status_editorial, is_editable, public_ref)
VALUES
  ('00000000-0000-4000-8000-000000000101', 'Noticia Publicada', 'Sub pub', 'Corpo publicado', 'PUBLICADA', '00000000-0000-4000-8000-000000009001', 'https://example.invalid/capa-n.png', '2026-12-01T15:00:00Z', 'ATUAL', true, '20261201-noticia-01'),
  ('00000000-0000-4000-8000-000000000102', 'Noticia Rascunho', 'Sub rasc', 'Corpo rascunho', 'RASCUNHO', '00000000-0000-4000-8000-000000009001', NULL, '2026-12-02T15:00:00Z', 'ATUAL', true, NULL),
  ('00000000-0000-4000-8000-000000000103', 'Noticia Arquivada', NULL, 'Corpo arquivado', 'PUBLICADA', '00000000-0000-4000-8000-000000009001', NULL, '2026-11-01T15:00:00Z', 'ARQUIVADA', false, '20261101-noticia-01');

INSERT INTO informes (id, titulo, subtitulo, conteudo, status, autor_id, capa_url, data_informe, status_editorial, is_editable, public_ref)
VALUES
  ('00000000-0000-4000-8000-000000000201', 'Informe Publicado', 'Sub inf pub', 'Texto interno publicado', 'PUBLICADA', '00000000-0000-4000-8000-000000009002', 'https://example.invalid/capa-i.png', '2026-12-01T12:00:00Z', 'ATUAL', true, '20261201-informe-01'),
  ('00000000-0000-4000-8000-000000000202', 'Informe Rascunho', 'Sub inf rasc', 'Texto interno rascunho', 'RASCUNHO', '00000000-0000-4000-8000-000000009002', NULL, '2026-12-02T12:00:00Z', 'ATUAL', true, NULL);

-- Execute migration twice to validate idempotency.
\ir migration_cms_ux_r42.sql
\ir migration_cms_ux_r42.sql

-- 1. Verify baseline rows, no invented authorship, intact parent rows, intact R3 indexes.
DO $$
BEGIN
  IF (SELECT count(*) FROM noticias_revisoes) <> 3 THEN
    RAISE EXCEPTION 'Expected 3 baseline revisions for noticias';
  END IF;
  IF (SELECT count(*) FROM informes_revisoes) <> 2 THEN
    RAISE EXCEPTION 'Expected 2 baseline revisions for informes';
  END IF;
  IF EXISTS (SELECT 1 FROM noticias_revisoes WHERE origem <> 'BASELINE' OR revisao_numero <> 1 OR editor_ref IS NOT NULL) THEN
    RAISE EXCEPTION 'Invalid noticias baseline metadata or leaked authorship';
  END IF;
  IF EXISTS (SELECT 1 FROM informes_revisoes WHERE origem <> 'BASELINE' OR revisao_numero <> 1 OR editor_ref IS NOT NULL) THEN
    RAISE EXCEPTION 'Invalid informes baseline metadata or leaked authorship';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM noticias WHERE id='00000000-0000-4000-8000-000000000101' AND public_ref='20261201-noticia-01' AND status='PUBLICADA' AND status_editorial='ATUAL') THEN
    RAISE EXCEPTION 'Existing noticia altered';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM informes WHERE id='00000000-0000-4000-8000-000000000201' AND public_ref='20261201-informe-01' AND status='PUBLICADA' AND status_editorial='ATUAL') THEN
    RAISE EXCEPTION 'Existing informe altered';
  END IF;
  -- R3 uniqueness indexes must remain active.
  BEGIN
    INSERT INTO noticias (id, titulo, conteudo, status, status_editorial, public_ref)
    VALUES ('00000000-0000-4000-8000-000000000199', 'Duplicada', 'Corpo', 'PUBLICADA', 'ATUAL', '20261230-noticia-99');
    RAISE EXCEPTION 'ux_noticias_r3_publicada_atual missing';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO informes (id, titulo, conteudo, status, status_editorial, public_ref)
    VALUES ('00000000-0000-4000-8000-000000000299', 'Duplicado', 'Corpo', 'PUBLICADA', 'ATUAL', '20261230-informe-99');
    RAISE EXCEPTION 'ux_informes_r3_publicada_atual missing';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
END $$;

-- 2. Test editorial update with explicit actor, no-op update, non-editorial update, and GUC isolation.
BEGIN;
SELECT set_config('app.editorial_actor_id', 'actor-test-01', true);
UPDATE noticias
   SET titulo = 'Noticia Rascunho v2',
       conteudo = 'Corpo rascunho atualizado'
 WHERE id = '00000000-0000-4000-8000-000000000102';
SELECT set_config('app.editorial_actor_id', 'actor-test-02', true);
UPDATE informes
   SET titulo = 'Informe Rascunho v2'
 WHERE id = '00000000-0000-4000-8000-000000000202';
COMMIT;

-- No-op update (identical 4 editorial fields) must NOT create duplicate revision.
UPDATE noticias
   SET titulo = 'Noticia Rascunho v2',
       subtitulo = 'Sub rasc',
       conteudo = 'Corpo rascunho atualizado',
       data_noticia = '2026-12-02T15:00:00Z'
 WHERE id = '00000000-0000-4000-8000-000000000102';

-- Non-editorial update (capa_url / destaque) must NOT create revision.
UPDATE noticias
   SET capa_url = 'https://example.invalid/nova-capa.png',
       destaque = true
 WHERE id = '00000000-0000-4000-8000-000000000102';

-- Subsequent update without local GUC must record editor_ref IS NULL (no leakage from previous tx).
UPDATE noticias
   SET conteudo = 'Corpo rascunho v3'
 WHERE id = '00000000-0000-4000-8000-000000000102';

-- 3. Test INSERT trigger creates CRIACAO revision with revision_numero = 1.
INSERT INTO noticias (id, titulo, subtitulo, conteudo, status, autor_id, status_editorial)
VALUES ('00000000-0000-4000-8000-000000000104', 'Novo Rascunho', 'Sub novo', 'Corpo novo', 'RASCUNHO', '00000000-0000-4000-8000-000000009001', 'ATUAL');

-- 4. Test transactional rollback removes both content update and revision row atomically.
BEGIN;
UPDATE noticias
   SET titulo = 'Alteracao revertida'
 WHERE id = '00000000-0000-4000-8000-000000000102';
ROLLBACK;

DO $$
BEGIN
  IF (SELECT count(*) FROM noticias_revisoes WHERE noticia_id = '00000000-0000-4000-8000-000000000102') <> 3 THEN
    RAISE EXCEPTION 'Expected exactly 3 revisions for noticia 102 (baseline + v2 + v3)';
  END IF;
  IF (SELECT editor_ref FROM noticias_revisoes WHERE noticia_id = '00000000-0000-4000-8000-000000000102' AND revisao_numero = 2) <> 'actor-test-01' THEN
    RAISE EXCEPTION 'Missing actor attribution for v2';
  END IF;
  IF (SELECT editor_ref FROM noticias_revisoes WHERE noticia_id = '00000000-0000-4000-8000-000000000102' AND revisao_numero = 3) IS NOT NULL THEN
    RAISE EXCEPTION 'Actor leaked across transactions into v3';
  END IF;
  IF (SELECT count(*) FROM noticias_revisoes WHERE noticia_id = '00000000-0000-4000-8000-000000000104' AND origem = 'CRIACAO' AND revisao_numero = 1) <> 1 THEN
    RAISE EXCEPTION 'Expected CRIACAO revision for new draft 104';
  END IF;
  IF (SELECT count(*) FROM noticias_revisoes WHERE noticia_id = '00000000-0000-4000-8000-000000000101') <> 1 THEN
    RAISE EXCEPTION 'Revision isolation broken for noticia 101';
  END IF;
  IF (SELECT count(*) FROM informes_revisoes WHERE informe_id = '00000000-0000-4000-8000-000000000202') <> 2 THEN
    RAISE EXCEPTION 'Expected 2 revisions for informe 202';
  END IF;
  IF (SELECT editor_ref FROM informes_revisoes WHERE informe_id = '00000000-0000-4000-8000-000000000202' AND revisao_numero = 2) <> 'actor-test-02' THEN
    RAISE EXCEPTION 'Missing actor attribution for informe v2';
  END IF;
  IF EXISTS (SELECT 1 FROM noticias_revisoes WHERE titulo = 'Alteracao revertida') THEN
    RAISE EXCEPTION 'Rollback did not revert revision row';
  END IF;

  -- Append-only enforcement: direct UPDATE and DELETE must fail while parent exists.
  DECLARE
    v_blocked BOOLEAN;
  BEGIN
    v_blocked := false;
    BEGIN
      UPDATE noticias_revisoes SET titulo = 'Adulterado' WHERE noticia_id = '00000000-0000-4000-8000-000000000102';
    EXCEPTION WHEN raise_exception THEN
      v_blocked := true;
    END;
    IF NOT v_blocked THEN
      RAISE EXCEPTION 'Append-only UPDATE check failed for noticias';
    END IF;

    v_blocked := false;
    BEGIN
      DELETE FROM noticias_revisoes WHERE noticia_id = '00000000-0000-4000-8000-000000000102';
    EXCEPTION WHEN raise_exception THEN
      v_blocked := true;
    END;
    IF NOT v_blocked THEN
      RAISE EXCEPTION 'Append-only DELETE check failed for noticias';
    END IF;

    v_blocked := false;
    BEGIN
      UPDATE informes_revisoes SET titulo = 'Adulterado' WHERE informe_id = '00000000-0000-4000-8000-000000000202';
    EXCEPTION WHEN raise_exception THEN
      v_blocked := true;
    END;
    IF NOT v_blocked THEN
      RAISE EXCEPTION 'Append-only UPDATE check failed for informes';
    END IF;

    v_blocked := false;
    BEGIN
      DELETE FROM informes_revisoes WHERE informe_id = '00000000-0000-4000-8000-000000000202';
    EXCEPTION WHEN raise_exception THEN
      v_blocked := true;
    END;
    IF NOT v_blocked THEN
      RAISE EXCEPTION 'Append-only DELETE check failed for informes';
    END IF;
  END;
END $$;

-- 5. Draft deletion policy preserved (parent DELETE cascades revisions).
DELETE FROM noticias WHERE id = '00000000-0000-4000-8000-000000000104' AND status = 'RASCUNHO' AND status_editorial = 'ATUAL';
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM noticias_revisoes WHERE noticia_id = '00000000-0000-4000-8000-000000000104') THEN
    RAISE EXCEPTION 'Cascade cleanup failed for deleted draft';
  END IF;
END $$;

-- Test cascade on the other table as well, with an existing multi-revision draft.
DELETE FROM informes WHERE id = '00000000-0000-4000-8000-000000000202' AND status = 'RASCUNHO' AND status_editorial = 'ATUAL';
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM informes WHERE id = '00000000-0000-4000-8000-000000000202')
     OR EXISTS (SELECT 1 FROM informes_revisoes WHERE informe_id = '00000000-0000-4000-8000-000000000202') THEN
    RAISE EXCEPTION 'Cascade cleanup failed for deleted informe draft';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM informes_revisoes WHERE informe_id = '00000000-0000-4000-8000-000000000201')
     OR NOT EXISTS (SELECT 1 FROM noticias_revisoes WHERE noticia_id = '00000000-0000-4000-8000-000000000102') THEN
    RAISE EXCEPTION 'Cascade deleted an unrelated revision';
  END IF;
END $$;

SELECT 'POSTGRES_R42_MIGRATION_SYNTHETIC=PASS';
