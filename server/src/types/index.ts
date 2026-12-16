export type MeetingStatus = 'pending' | 'processing' | 'completed' | 'error';

export interface TranscriptSegment {
  start: number; // seconds
  end: number;   // seconds
  text: string;
}

export interface ExtractedProcedure {
  title: string;
  module: string | null;
  problem: string;
  solution_steps: string[];
  queries_payloads: string | null;
  start_timestamp_sec: number | null;
  end_timestamp_sec?: number | null;
  tags?: string[];
}

export interface ExtractedGlossaryTerm {
  term: string;
  definition: string;
  module: string | null;
}

export interface MeetingExtraction {
  summary: string;
  procedures: ExtractedProcedure[];
  glossary_terms: ExtractedGlossaryTerm[];
}

export interface MeetingRow {
  id: number;
  title: string;
  meeting_date: string | null;
  modules: string[];
  tags: string[];
  original_filename: string | null;
  file_path: string | null;
  mime_type: string | null;
  status: MeetingStatus;
  summary: string | null;
  transcript: TranscriptSegment[] | null;
  transcript_text: string | null;
  error_message: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProcedureRow {
  id: number;
  meeting_id: number;
  title: string;
  module: string | null;
  problem: string | null;
  solution_steps: string[];
  queries_payloads: string | null;
  start_timestamp_sec: number | null;
  end_timestamp_sec: number | null;
  tags: string[];
  created_at: string;
  updated_at: string;
  meeting_title?: string;
  meeting_date?: string | null;
}

export interface GlossaryRow {
  id: number;
  meeting_id: number | null;
  term: string;
  definition: string;
  module: string | null;
  tags: string[];
  created_at: string;
  updated_at: string;
  meeting_title?: string | null;
}

export interface ChatSource {
  meeting_id: number;
  meeting_title: string;
  timestamp_sec: number | null;
  timestamp_label: string | null;
  source_type: 'procedure' | 'transcript' | 'glossary';
  title: string;
  excerpt: string;
  score: number;
}
