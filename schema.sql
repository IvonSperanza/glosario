-- PistasL3 - PostgreSQL schema
-- Requires PostgreSQL 14+ and the pgvector extension.
-- Run: psql "$DATABASE_URL" -f schema.sql

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'vector') THEN
    CREATE EXTENSION IF NOT EXISTS vector;
    RAISE NOTICE 'pgvector extension habilitada';
  ELSE
    RAISE NOTICE 'pgvector no disponible: se usa embedding float4[] + cosine_similarity portable';
  END IF;
END
$$;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ============ MEETINGS ============
CREATE TABLE IF NOT EXISTS meetings (
  id              BIGSERIAL PRIMARY KEY,
  title           TEXT NOT NULL,
  meeting_date    DATE,
  modules         TEXT[] NOT NULL DEFAULT '{}',
  tags            TEXT[] NOT NULL DEFAULT '{}',
  notes           TEXT,
  original_filename TEXT,
  file_path       TEXT,
  mime_type       TEXT,
  queries_filename TEXT,
  queries_file_path TEXT,
  status          TEXT NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'processing', 'completed', 'error', 'failed')),
  summary         TEXT,
  transcript      JSONB, -- [{start: seconds, end: seconds, text: "..."}]
  transcript_text TEXT,  -- flattened transcript for full-text/keyword search
  error_message   TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Idempotent upgrades for existing DBs
ALTER TABLE meetings ADD COLUMN IF NOT EXISTS modules TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE meetings ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE meetings ADD COLUMN IF NOT EXISTS queries_filename TEXT;
ALTER TABLE meetings ADD COLUMN IF NOT EXISTS queries_file_path TEXT;
ALTER TABLE meetings DROP CONSTRAINT IF EXISTS meetings_status_check;
ALTER TABLE meetings ADD CONSTRAINT meetings_status_check
  CHECK (status IN ('pending', 'processing', 'completed', 'error', 'failed'));

CREATE INDEX IF NOT EXISTS idx_meetings_status ON meetings(status);
CREATE INDEX IF NOT EXISTS idx_meetings_created_at ON meetings(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_meetings_modules ON meetings USING GIN(modules);
CREATE INDEX IF NOT EXISTS idx_meetings_tags ON meetings USING GIN(tags);

-- ============ PROCEDURES (Runbooks / Casos Resueltos) ============
CREATE TABLE IF NOT EXISTS procedures (
  id                  BIGSERIAL PRIMARY KEY,
  meeting_id          BIGINT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
  title               TEXT NOT NULL,
  module              TEXT, -- e.g. ERP, E-commerce, API, SQL, Pedidos
  problem             TEXT,
  solution_steps      JSONB NOT NULL DEFAULT '[]', -- ["paso 1", "paso 2", ...]
  queries_payloads    TEXT, -- SQL queries, payloads, snippets mentioned
  start_timestamp_sec INTEGER, -- seconds from start of meeting
  end_timestamp_sec   INTEGER,
  tags                TEXT[] NOT NULL DEFAULT '{}',
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_procedures_meeting_id ON procedures(meeting_id);
CREATE INDEX IF NOT EXISTS idx_procedures_module ON procedures(module);
CREATE INDEX IF NOT EXISTS idx_procedures_tags ON procedures USING GIN(tags);
CREATE INDEX IF NOT EXISTS idx_procedures_problem_trgm ON procedures USING GIN(problem gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_procedures_title_trgm ON procedures USING GIN(title gin_trgm_ops);

-- Full-text search helper over procedures
ALTER TABLE procedures ADD COLUMN IF NOT EXISTS search_text TSVECTOR
  GENERATED ALWAYS AS (
    to_tsvector('spanish',
      coalesce(title,'') || ' ' ||
      coalesce(module,'') || ' ' ||
      coalesce(problem,'') || ' ' ||
      coalesce(queries_payloads,'')
    )
  ) STORED;
CREATE INDEX IF NOT EXISTS idx_procedures_search_text ON procedures USING GIN(search_text);

-- ============ GLOSSARY TERMS ============
CREATE TABLE IF NOT EXISTS glossary_terms (
  id          BIGSERIAL PRIMARY KEY,
  meeting_id  BIGINT REFERENCES meetings(id) ON DELETE SET NULL,
  term        TEXT NOT NULL,
  definition  TEXT NOT NULL,
  module      TEXT,
  tags        TEXT[] NOT NULL DEFAULT '{}',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_glossary_term ON glossary_terms(term);
CREATE INDEX IF NOT EXISTS idx_glossary_module ON glossary_terms(module);
CREATE INDEX IF NOT EXISTS idx_glossary_term_trgm ON glossary_terms USING GIN(term gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_glossary_definition_trgm ON glossary_terms USING GIN(definition gin_trgm_ops);

ALTER TABLE glossary_terms ADD COLUMN IF NOT EXISTS search_text TSVECTOR
  GENERATED ALWAYS AS (
    to_tsvector('spanish', coalesce(term,'') || ' ' || coalesce(definition,'') || ' ' || coalesce(module,''))
  ) STORED;
CREATE INDEX IF NOT EXISTS idx_glossary_search_text ON glossary_terms USING GIN(search_text);

-- ============ DOCUMENT CHUNKS (for semantic search / RAG) ============
-- embedding dimension 1536 (logical). Stored as float4[] for portability.
-- Gemini gemini-embedding-001 se configura con outputDimensionality=1536.
CREATE TABLE IF NOT EXISTS document_chunks (
  id          BIGSERIAL PRIMARY KEY,
  meeting_id  BIGINT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
  source_type TEXT NOT NULL CHECK (source_type IN ('transcript', 'procedure', 'glossary')),
  source_id   BIGINT, -- id of the procedure/glossary row (NULL for transcript chunks)
  content     TEXT NOT NULL,
  metadata    JSONB NOT NULL DEFAULT '{}', -- {title, module, timestamp_sec, ...}
  embedding   float4[],
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chunks_meeting_id ON document_chunks(meeting_id);
CREATE INDEX IF NOT EXISTS idx_chunks_source ON document_chunks(source_type, source_id);

-- Cosine similarity helper for hybrid semantic search
CREATE OR REPLACE FUNCTION cosine_similarity(a float4[], b float4[]) RETURNS float8 AS $fn$
DECLARE
  dot float8 := 0;
  norm_a float8 := 0;
  norm_b float8 := 0;
  i int;
BEGIN
  IF a IS NULL OR b IS NULL OR array_length(a,1) IS NULL OR array_length(b,1) IS NULL THEN
    RETURN 0;
  END IF;
  FOR i IN 1..LEAST(array_length(a,1), array_length(b,1)) LOOP
    dot := dot + (a[i] * b[i]);
    norm_a := norm_a + (a[i] * a[i]);
    norm_b := norm_b + (b[i] * b[i]);
  END LOOP;
  IF norm_a = 0 OR norm_b = 0 THEN RETURN 0; END IF;
  RETURN dot / (sqrt(norm_a) * sqrt(norm_b));
END;
$fn$ LANGUAGE plpgsql IMMUTABLE;

-- Nota: si se usa pgvector, se puede migrar embedding a vector(1536) y crear índices HNSW/IVFFlat.

-- Full-text search over chunk content for hybrid retrieval
ALTER TABLE document_chunks ADD COLUMN IF NOT EXISTS search_text TSVECTOR
  GENERATED ALWAYS AS (to_tsvector('spanish', coalesce(content,''))) STORED;
CREATE INDEX IF NOT EXISTS idx_chunks_search_text ON document_chunks USING GIN(search_text);

-- ============ updated_at trigger ============
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_meetings_updated_at ON meetings;
CREATE TRIGGER trg_meetings_updated_at BEFORE UPDATE ON meetings
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_procedures_updated_at ON procedures;
CREATE TRIGGER trg_procedures_updated_at BEFORE UPDATE ON procedures
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_glossary_updated_at ON glossary_terms;
CREATE TRIGGER trg_glossary_updated_at BEFORE UPDATE ON glossary_terms
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();



