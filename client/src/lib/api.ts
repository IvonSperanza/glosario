export const API_BASE = import.meta.env.VITE_API_URL || '';

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(options.headers || {}),
    },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as any)?.error || `Error ${res.status}`);
  }
  return data as T;
}

export type MeetingStatus = 'pending' | 'processing' | 'completed' | 'error' | 'failed';

export interface Meeting {
  id: number;
  title: string;
  meeting_date: string | null;
  modules: string[];
  tags: string[];
  notes: string | null;
  original_filename: string | null;
  queries_filename: string | null;
  status: MeetingStatus;
  summary: string | null;
  transcript: { start: number; end: number; text: string }[] | null;
  transcript_text: string | null;
  error_message: string | null;
  created_at: string;
  updated_at: string;
  procedure_count?: number;
  glossary_count?: number;
}

export interface Procedure {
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

export interface GlossaryTerm {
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

export interface ChatResponse {
  answer: string;
  sources: ChatSource[];
  meta: { used_sources: number; has_context: boolean };
}

export const api = {
  getMeetings: () => request<{ meetings: Meeting[] }>('/api/meetings'),
  getMeetingMeta: () => request<{ modules: string[]; tags: string[] }>('/api/meetings/meta'),
  getMeeting: (id: number) => request<{ meeting: Meeting; procedures: Procedure[]; glossary_terms: GlossaryTerm[]; queries_content: string | null }>(`/api/meetings/${id}`),
  uploadMeeting: async (form: FormData) => {
    const res = await fetch(`${API_BASE}/api/meetings`, { method: 'POST', body: form });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((data as any)?.error || 'Error al subir');
    return data as { meeting: Meeting };
  },
  reprocessMeeting: (id: number) => request<{ ok: boolean }>(`/api/meetings/${id}/reprocess`, { method: 'POST' }),
  deleteMeeting: (id: number) => request<{ ok: boolean }>(`/api/meetings/${id}`, { method: 'DELETE' }),

  getProcedures: (params: { search?: string; module?: string; tag?: string } = {}) => {
    const q = new URLSearchParams();
    if (params.search) q.set('search', params.search);
    if (params.module) q.set('module', params.module);
    if (params.tag) q.set('tag', params.tag);
    const qs = q.toString();
    return request<{ procedures: Procedure[] }>(`/api/procedures${qs ? `?${qs}` : ''}`);
  },
  getProcedureModules: () => request<{ modules: string[] }>('/api/procedures/meta/modules'),
  updateProcedure: (id: number, payload: Partial<Procedure>) =>
    request<{ procedure: Procedure }>(`/api/procedures/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteProcedure: (id: number) => request<{ ok: boolean }>(`/api/procedures/${id}`, { method: 'DELETE' }),

  getGlossary: (params: { search?: string; module?: string; tag?: string } = {}) => {
    const q = new URLSearchParams();
    if (params.search) q.set('search', params.search);
    if (params.module) q.set('module', params.module);
    if (params.tag) q.set('tag', params.tag);
    const qs = q.toString();
    return request<{ terms: GlossaryTerm[] }>(`/api/glossary${qs ? `?${qs}` : ''}`);
  },
  getGlossaryModules: () => request<{ modules: string[] }>('/api/glossary/meta/modules'),
  createGlossaryTerm: (payload: Partial<GlossaryTerm>) =>
    request<{ term: GlossaryTerm }>('/api/glossary', { method: 'POST', body: JSON.stringify(payload) }),
  updateGlossaryTerm: (id: number, payload: Partial<GlossaryTerm>) =>
    request<{ term: GlossaryTerm }>(`/api/glossary/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteGlossaryTerm: (id: number) => request<{ ok: boolean }>(`/api/glossary/${id}`, { method: 'DELETE' }),

  chat: (message: string) => request<ChatResponse>('/api/chat', { method: 'POST', body: JSON.stringify({ message }) }),
};


