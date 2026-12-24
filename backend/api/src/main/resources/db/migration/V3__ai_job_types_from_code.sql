-- The list of AI job types lives in one place, the Java enum AiJobType, which rejects unknown types before a row
-- is written. Without this second copy, a new AI feature needs no migration.
ALTER TABLE ai_jobs DROP CONSTRAINT ai_jobs_type_check;
