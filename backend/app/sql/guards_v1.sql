-- Regras que valem mesmo se o código errar. Usado pela migração b12220260003 e pelos testes.
-- Não edite depois de publicado: crie guards_v2.sql e uma migração nova.

CREATE OR REPLACE FUNCTION kinua_demo_clinic(alvo text) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT coalesce((SELECT is_demo FROM clinics WHERE id = alvo), false)
$$;

-- Resultado emitido não muda: laudo, medida, pontos, revisão e auditoria.
CREATE OR REPLACE FUNCTION kinua_immutable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'KINUA: registros de % não podem ser alterados', TG_TABLE_NAME
    USING ERRCODE = 'restrict_violation';
END $$;

-- Só a clínica de demonstração pode ter registros apagados.
CREATE OR REPLACE FUNCTION kinua_keep_clinic_row() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF kinua_demo_clinic(OLD.clinic_id) THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'KINUA: registros de % não podem ser apagados', TG_TABLE_NAME
    USING ERRCODE = 'restrict_violation';
END $$;

CREATE OR REPLACE FUNCTION kinua_keep_assessment_row() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF kinua_demo_clinic(
    (SELECT clinic_id FROM assessments WHERE id = OLD.assessment_id)
  ) THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'KINUA: registros de % não podem ser apagados', TG_TABLE_NAME
    USING ERRCODE = 'restrict_violation';
END $$;

-- Avaliação concluída não muda, nem recebe foto, vídeo ou análise nova.
CREATE OR REPLACE FUNCTION kinua_completed_assessment() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'completed' THEN
    RAISE EXCEPTION 'KINUA: avaliação concluída não pode ser alterada'
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION kinua_open_assessment() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF (SELECT status FROM assessments WHERE id = NEW.assessment_id) = 'completed' THEN
    RAISE EXCEPTION 'KINUA: avaliação concluída não recebe registros novos'
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION kinua_open_finding() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF (
    SELECT s.status FROM analyses a JOIN assessments s ON s.id = a.assessment_id
    WHERE a.id = NEW.analysis_id
  ) = 'completed' THEN
    RAISE EXCEPTION 'KINUA: avaliação concluída não pode ser alterada'
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END $$;

-- Virar "demonstração" liberaria apagar: a marca é definida só na criação.
CREATE TRIGGER demo_mark_is_final BEFORE UPDATE ON clinics
  FOR EACH ROW WHEN (OLD.is_demo IS DISTINCT FROM NEW.is_demo)
  EXECUTE FUNCTION kinua_immutable();
CREATE TRIGGER completed_is_final BEFORE UPDATE ON assessments
  FOR EACH ROW EXECUTE FUNCTION kinua_completed_assessment();
CREATE TRIGGER completed_is_final BEFORE UPDATE ON attention_findings
  FOR EACH ROW EXECUTE FUNCTION kinua_open_finding();

DO $$
DECLARE tabela text;
BEGIN
  FOREACH tabela IN ARRAY ARRAY['assessment_media', 'analyses', 'processing_jobs'] LOOP
    EXECUTE format('CREATE TRIGGER open_assessment BEFORE INSERT ON %I
      FOR EACH ROW EXECUTE FUNCTION kinua_open_assessment()', tabela);
  END LOOP;
  FOREACH tabela IN ARRAY ARRAY['analyses', 'pose_frames', 'pose_landmarks',
    'biomechanical_measurements', 'rom_measurements', 'professional_reviews',
    'reports', 'audit_logs'] LOOP
    -- `pose_landmarks` deixou de existir na migração b12230260003.
    CONTINUE WHEN tabela = 'pose_landmarks' AND to_regclass(tabela) IS NULL;
    EXECUTE format('CREATE TRIGGER immutable BEFORE UPDATE OR TRUNCATE ON %I
      FOR EACH STATEMENT EXECUTE FUNCTION kinua_immutable()', tabela);
  END LOOP;
  FOREACH tabela IN ARRAY ARRAY['patients', 'assessments', 'audit_logs'] LOOP
    EXECUTE format('CREATE TRIGGER keep BEFORE DELETE ON %I
      FOR EACH ROW EXECUTE FUNCTION kinua_keep_clinic_row()', tabela);
  END LOOP;
  FOREACH tabela IN ARRAY ARRAY['assessment_media', 'analyses', 'reports'] LOOP
    EXECUTE format('CREATE TRIGGER keep BEFORE DELETE ON %I
      FOR EACH ROW EXECUTE FUNCTION kinua_keep_assessment_row()', tabela);
  END LOOP;
END $$;
