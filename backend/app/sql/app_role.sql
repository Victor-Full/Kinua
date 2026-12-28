-- Permissões do sistema em uso. Roda no fim de todo `alembic upgrade`, e por isso
-- também conserta as permissões depois de restaurar um backup.
DO $$
DECLARE esquema text := current_schema();
BEGIN
  IF to_regrole('kinua_app') IS NULL THEN
    BEGIN
      CREATE ROLE kinua_app NOLOGIN;
    EXCEPTION WHEN duplicate_object OR unique_violation THEN NULL;
    END;
  END IF;
  -- Do PostgreSQL 16 em diante, criar um papel não dá o direito de usá-lo.
  IF NOT pg_has_role(current_user, 'kinua_app',
    CASE WHEN current_setting('server_version_num')::int >= 160000
      THEN 'SET' ELSE 'MEMBER' END) THEN
    EXECUTE format('GRANT kinua_app TO %I', current_user);
  END IF;
  EXECUTE format('GRANT USAGE ON SCHEMA %I TO kinua_app', esquema);
  EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA %I FROM kinua_app', esquema);
  EXECUTE format('GRANT SELECT ON ALL TABLES IN SCHEMA %I TO kinua_app', esquema);
END $$;

-- Só leitura: catálogo de protocolos, regras e versão da estrutura.
GRANT INSERT, UPDATE ON
  clinics, users, clinic_members, sessions, login_attempts, emails, account_links, recovery_codes, video_turns, pulses, failures,
  patients, assessments, processing_jobs, attention_findings,
  rom_sessions, assessment_protocols, assessment_step_results
TO kinua_app;
-- Emitido não muda.
GRANT INSERT ON
  audit_logs, assessment_media, analyses, reports, professional_reviews,
  pose_frames, biomechanical_measurements, rom_measurements
TO kinua_app;
-- Dado de paciente nunca é apagado pelo sistema em uso.
GRANT DELETE ON
  sessions, login_attempts, emails, account_links, recovery_codes, failures,
  clinic_members
TO kinua_app;
