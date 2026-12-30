\set ON_ERROR_STOP on
-- Synthetic disposable database ONLY, never point this file at production.
CREATE TABLE noticias(id int primary key,status text,status_editorial text,public_ref text unique);
CREATE TABLE informes(id int primary key,status text,status_editorial text,public_ref text unique);
CREATE UNIQUE INDEX ux_informes_single_atual ON informes ((1)) WHERE status_editorial='ATUAL';
INSERT INTO noticias VALUES (1,'PUBLICADA','ATUAL','news-existing'),(2,'PUBLICADA','ARQUIVADA','news-archive');
INSERT INTO informes VALUES (1,'PUBLICADA','ATUAL','internal-existing'),(2,'PUBLICADA','ARQUIVADA','internal-archive');
\ir migration_cms_ux_r3.sql
INSERT INTO noticias VALUES (3,'RASCUNHO','ATUAL',NULL),(4,'RASCUNHO','ATUAL',NULL);
INSERT INTO informes VALUES (3,'RASCUNHO','ATUAL',NULL),(4,'RASCUNHO','ATUAL',NULL);
DO $$
BEGIN
  IF (SELECT count(*) FROM noticias WHERE status='RASCUNHO') <> 2 OR
     (SELECT count(*) FROM informes WHERE status='RASCUNHO') <> 2 THEN
    RAISE EXCEPTION 'Draft isolation failed';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM noticias WHERE id=1 AND status='PUBLICADA' AND status_editorial='ATUAL' AND public_ref='news-existing')
    OR NOT EXISTS (SELECT 1 FROM informes WHERE id=1 AND status='PUBLICADA' AND status_editorial='ATUAL' AND public_ref='internal-existing') THEN
    RAISE EXCEPTION 'Current content altered';
  END IF;
  BEGIN
    INSERT INTO noticias VALUES (5,'PUBLICADA','ATUAL','new');
    RAISE EXCEPTION 'Published uniqueness absent';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO informes VALUES (5,'PUBLICADA','ATUAL','new');
    RAISE EXCEPTION 'Published uniqueness absent';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
END $$;
SELECT 'POSTGRES_MIGRATION_SYNTHETIC=PASS';
