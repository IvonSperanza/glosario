import fs from 'fs/promises';
import path from 'path';
import { env } from '../lib/env.js';
import type { MeetingExtraction, TranscriptSegment } from '../types/index.js';

const EMBED_DIM = env.embeddingDimensions;

function ensureProviderConfigured() {
  if (env.aiProvider === 'gemini' && !env.geminiApiKey) {
    throw new Error('GEMINI_API_KEY no está configurada.');
  }
  if (env.aiProvider === 'openai' && !env.openaiApiKey) {
    throw new Error('OPENAI_API_KEY no está configurada.');
  }
}

function safeJsonParse<T>(text: string): T {
  // Strip code fences if present
  const cleaned = text
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  return JSON.parse(cleaned) as T;
}

function normalizeTimestamp(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.floor(value));
  if (typeof value === 'string') {
    const s = value.trim();
    // "HH:MM:SS" or "MM:SS"
    const parts = s.split(':').map((p) => Number(p));
    if (parts.every((p) => Number.isFinite(p))) {
      if (parts.length === 3) return Math.floor(parts[0] * 3600 + parts[1] * 60 + parts[2]);
      if (parts.length === 2) return Math.floor(parts[0] * 60 + parts[1]);
    }
    const n = Number(s);
    if (Number.isFinite(n)) return Math.max(0, Math.floor(n));
  }
  return null;
}

function normalizeTranscript(raw: unknown): TranscriptSegment[] {
  if (!Array.isArray(raw)) return [];
  const out: TranscriptSegment[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const text = String(r.text ?? r.transcript ?? '').trim();
    if (!text) continue;
    const start = normalizeTimestamp(r.start ?? r.start_time ?? r.from ?? r.offset) ?? 0;
    let end = normalizeTimestamp(r.end ?? r.end_time ?? r.to);
    if (end === null) end = start;
    out.push({ start, end: Math.max(start, end), text });
  }
  return out.sort((a, b) => a.start - b.start);
}

export function formatTimestamp(seconds: number | null | undefined): string | null {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return null;
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

// ===================== GEMINI =====================
async function geminiGenerateContent(params: {
  model: string;
  system?: string;
  contents: unknown[];
  json?: boolean;
}): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${params.model}:generateContent?key=${env.geminiApiKey}`;
  const body: Record<string, unknown> = {
    contents: params.contents,
    generationConfig: {
      temperature: 0.2,
      ...(params.json ? { responseMimeType: 'application/json' } : {}),
    },
  };
  if (params.system) {
    body.systemInstruction = { parts: [{ text: params.system }] };
  }
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Gemini error ${res.status}: ${err.slice(0, 500)}`);
  }
  const data = (await res.json()) as any;
  const text = data?.candidates?.[0]?.content?.parts?.map((p: any) => p.text || '').join('') || '';
  if (!text) throw new Error('Gemini no devolvió contenido.');
  return text;
}

async function geminiEmbed(texts: string[]): Promise<number[][]> {
  const model = env.geminiEmbeddingModel;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:batchEmbedContents?key=${env.geminiApiKey}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      requests: texts.map((text) => ({
        model: `models/${model}`,
        content: { parts: [{ text }] },
        outputDimensionality: EMBED_DIM,
      })),
    }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Gemini embeddings error ${res.status}: ${err.slice(0, 500)}`);
  }
  const data = (await res.json()) as any;
  const embeddings = (data?.embeddings || []).map((e: any) => e.values as number[]);
  if (embeddings.length !== texts.length) throw new Error('Gemini devolvió cantidad inesperada de embeddings.');
  return embeddings;
}

async function geminiTranscribe(filePath: string, mimeType: string): Promise<TranscriptSegment[]> {
  const buffer = await fs.readFile(filePath);
  // Gemini inline data limit is ~20MB; for larger files we warn but attempt.
  const base64 = buffer.toString('base64');
  const prompt = `Transcribe este audio/video de una reunión técnica de soporte (ERP/E-commerce) en español.
Devuelve SOLO un JSON válido con esta forma exacta:
{
  "segments": [
    {"start": <segundos_numero>, "end": <segundos_numero>, "text": "..."}
  ]
}
Reglas:
- Incluye marcas de tiempo reales en segundos desde el inicio.
- No inventes contenido inaudible; si algo no se entiende, marca "[inaudible]".
- Conserva nombres técnicos, códigos de error, endpoints, nombres de módulos y queries tal como se escuchan.
- Si no puedes determinar timestamps exactos, aproxima de forma razonable y consistente.`;

  const text = await geminiGenerateContent({
    model: env.geminiModel,
    contents: [
      {
        role: 'user',
        parts: [
          { inlineData: { mimeType, data: base64 } },
          { text: prompt },
        ],
      },
    ],
    json: true,
  });
  const parsed = safeJsonParse<{ segments?: unknown[] }>(text);
  const segments = normalizeTranscript(parsed.segments);
  if (segments.length === 0) {
    // Fallback: treat whole text as one segment
    return [{ start: 0, end: 0, text: text.slice(0, 20000) }];
  }
  return segments;
}

async function geminiExtract(transcriptText: string, meetingTitle: string): Promise<MeetingExtraction> {
  const system = `Eres un analista técnico senior de soporte nivel 3 especializado en integraciones ERP <-> E-commerce.
Tu tarea es extraer conocimiento accionable de transcripciones de reuniones internas.
Respondes ÚNICAMENTE con JSON válido. No inventes información que no esté en la transcripción.`;
  const prompt = `Reunión: "${meetingTitle}"

TRANSCRIPCIÓN (con marcas de tiempo):
${transcriptText.slice(0, 120000)}

Extrae y devuelve SOLO este JSON:
{
  "summary": "Resumen ejecutivo claro y técnico de la reunión (5-10 líneas)",
  "procedures": [
    {
      "title": "Nombre corto del procedimiento/caso",
      "module": "Módulo al que pertenece el caso según la reunión (o null si no se menciona)",
      "problem": "Descripción del problema, error o síntoma",
      "solution_steps": ["Paso 1...", "Paso 2..."],
      "queries_payloads": "Queries SQL, payloads JSON, endpoints o comandos mencionados (o null)",
      "start_timestamp_sec": 123,
      "end_timestamp_sec": 456,
      "tags": ["tag1", "tag2"]
    }
  ],
  "glossary_terms": [
    {
      "term": "Término técnico",
      "definition": "Definición según lo explicado en la reunión",
      "module": "Módulo al que pertenece el término según la reunión (o null si no se menciona)"
    }
  ]
}

Reglas estrictas:
- Solo incluye procedimientos y términos que se expliquen realmente en la transcripción.
- Los pasos deben ser concretos y ejecutables por un analista de soporte.
- Conserva queries/payloads literalmente cuando aparezcan.
- start_timestamp_sec debe ser el segundo aproximado donde se empieza a explicar el caso.
- Si no hay procedimientos o glosario, devuelve arrays vacíos.`;

  const text = await geminiGenerateContent({
    model: env.geminiModel,
    system,
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    json: true,
  });
  return normalizeExtraction(safeJsonParse<MeetingExtraction>(text));
}

async function geminiAnswer(question: string, context: string): Promise<string> {
  const system = `Eres "PistasL3", un asistente técnico interno de soporte nivel 3 para integraciones ERP <-> E-commerce.
REGLA CRÍTICA: Responde EXCLUSIVAMENTE usando la información del CONTEXTO proporcionado.
- No inventes pasos, causas, queries ni configuraciones.
- Si el contexto no contiene la información necesaria, dilo claramente y sugiere qué dato o reunión haría falta.
- Sé preciso, técnico y accionable.`;

  const prompt = `CONTEXTO RECUPERADO (fuente de verdad):
${context || '(Sin resultados relevantes en la base de conocimiento)'}

PREGUNTA / TICKET DEL USUARIO:
${question}

Responde en Markdown con esta estructura EXACTA:
## Diagnóstico
(qué está pasando o cuál es la causa probable, según el contexto)

## Pasos de resolución
(lista numerada, concreta y accionable)

## Datos / Queries / Payloads
(incluye queries SQL, payloads, endpoints o snippets solo si aparecen en el contexto; si no hay, escribe "No hay queries/payloads en las fuentes consultadas.")

## Fuentes
(lista de fuentes usadas: "Nombre de reunión — minuto MM:SS" o "Procedimiento: ..." )
Si no hay evidencia suficiente, en Diagnóstico indícalo claramente y en Pasos de resolución escribe qué información falta. No inventes pasos.`;

  return geminiGenerateContent({
    model: env.geminiModel,
    system,
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
  });
}

// ===================== OPENAI (compatible) =====================
async function openaiChat(params: {
  system?: string;
  user: string;
  json?: boolean;
}): Promise<string> {
  const res = await fetch(`${env.openaiBaseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.openaiApiKey}`,
    },
    body: JSON.stringify({
      model: env.openaiChatModel,
      temperature: 0.2,
      ...(params.json ? { response_format: { type: 'json_object' } } : {}),
      messages: [
        ...(params.system ? [{ role: 'system', content: params.system }] : []),
        { role: 'user', content: params.user },
      ],
    }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`OpenAI chat error ${res.status}: ${err.slice(0, 500)}`);
  }
  const data = (await res.json()) as any;
  const text = data?.choices?.[0]?.message?.content || '';
  if (!text) throw new Error('OpenAI no devolvió contenido.');
  return text;
}

async function openaiEmbed(texts: string[]): Promise<number[][]> {
  const res = await fetch(`${env.openaiBaseUrl}/embeddings`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.openaiApiKey}`,
    },
    body: JSON.stringify({
      model: env.openaiEmbeddingModel,
      input: texts,
      dimensions: EMBED_DIM,
    }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`OpenAI embeddings error ${res.status}: ${err.slice(0, 500)}`);
  }
  const data = (await res.json()) as any;
  const embeddings = (data?.data || [])
    .sort((a: any, b: any) => a.index - b.index)
    .map((e: any) => e.embedding as number[]);
  if (embeddings.length !== texts.length) throw new Error('OpenAI devolvió cantidad inesperada de embeddings.');
  return embeddings;
}

async function openaiTranscribe(filePath: string, mimeType: string): Promise<TranscriptSegment[]> {
  const buffer = await fs.readFile(filePath);
  const filename = path.basename(filePath);
  const form = new FormData();
  form.append('file', new Blob([buffer], { type: mimeType }), filename);
  form.append('model', env.openaiTranscriptionModel);
  // whisper-1 supports verbose_json with segments; groq also supports it.
  form.append('response_format', 'verbose_json');
  form.append('timestamp_granularities[]', 'segment');

  const res = await fetch(`${env.openaiBaseUrl}/audio/transcriptions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.openaiApiKey}` },
    body: form,
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`OpenAI transcription error ${res.status}: ${err.slice(0, 500)}`);
  }
  const data = (await res.json()) as any;
  const segments = normalizeTranscript(data?.segments);
  if (segments.length > 0) return segments;
  const text = String(data?.text || '').trim();
  if (text) return [{ start: 0, end: 0, text }];
  throw new Error('La transcripción no devolvió contenido.');
}

async function openaiExtract(transcriptText: string, meetingTitle: string): Promise<MeetingExtraction> {
  const system = `Eres un analista técnico senior de soporte nivel 3 especializado en integraciones ERP <-> E-commerce.
Tu tarea es extraer conocimiento accionable de transcripciones de reuniones internas.
Respondes ÚNICAMENTE con JSON válido. No inventes información que no esté en la transcripción.`;
  const prompt = `Reunión: "${meetingTitle}"

TRANSCRIPCIÓN (con marcas de tiempo):
${transcriptText.slice(0, 120000)}

Extrae y devuelve SOLO este JSON:
{
  "summary": "Resumen ejecutivo claro y técnico de la reunión (5-10 líneas)",
  "procedures": [
    {
      "title": "Nombre corto del procedimiento/caso",
      "module": "Módulo al que pertenece el caso según la reunión (o null si no se menciona)",
      "problem": "Descripción del problema, error o síntoma",
      "solution_steps": ["Paso 1...", "Paso 2..."],
      "queries_payloads": "Queries SQL, payloads JSON, endpoints o comandos mencionados (o null)",
      "start_timestamp_sec": 123,
      "end_timestamp_sec": 456,
      "tags": ["tag1", "tag2"]
    }
  ],
  "glossary_terms": [
    {
      "term": "Término técnico",
      "definition": "Definición según lo explicado en la reunión",
      "module": "Módulo al que pertenece el término según la reunión (o null si no se menciona)"
    }
  ]
}

Reglas estrictas:
- Solo incluye procedimientos y términos que se expliquen realmente en la transcripción.
- Los pasos deben ser concretos y ejecutables por un analista de soporte.
- Conserva queries/payloads literalmente cuando aparezcan.
- start_timestamp_sec debe ser el segundo aproximado donde se empieza a explicar el caso.
- Si no hay procedimientos o glosario, devuelve arrays vacíos.`;

  const text = await openaiChat({ system, user: prompt, json: true });
  return normalizeExtraction(safeJsonParse<MeetingExtraction>(text));
}

async function openaiAnswer(question: string, context: string): Promise<string> {
  const system = `Eres "PistasL3", un asistente técnico interno de soporte nivel 3 para integraciones ERP <-> E-commerce.
REGLA CRÍTICA: Responde EXCLUSIVAMENTE usando la información del CONTEXTO proporcionado.
- No inventes pasos, causas, queries ni configuraciones.
- Si el contexto no contiene la información necesaria, dilo claramente y sugiere qué dato o reunión haría falta.
- Sé preciso, técnico y accionable.`;
  const prompt = `CONTEXTO RECUPERADO (fuente de verdad):
${context || '(Sin resultados relevantes en la base de conocimiento)'}

PREGUNTA / TICKET DEL USUARIO:
${question}

Responde en Markdown con esta estructura EXACTA:
## Diagnóstico
(qué está pasando o cuál es la causa probable, según el contexto)

## Pasos de resolución
(lista numerada, concreta y accionable)

## Datos / Queries / Payloads
(incluye queries SQL, payloads, endpoints o snippets solo si aparecen en el contexto; si no hay, escribe "No hay queries/payloads en las fuentes consultadas.")

## Fuentes
(lista de fuentes usadas: "Nombre de reunión — minuto MM:SS" o "Procedimiento: ..." )
Si no hay evidencia suficiente, en Diagnóstico indícalo claramente y en Pasos de resolución escribe qué información falta. No inventes pasos.`;
  return openaiChat({ system, user: prompt });
}

// ===================== NORMALIZATION & PUBLIC API =====================
function normalizeExtraction(raw: MeetingExtraction): MeetingExtraction {
  const summary = String(raw?.summary || '').trim();
  const procedures = Array.isArray(raw?.procedures)
    ? raw.procedures.map((p) => ({
        title: String(p.title || 'Procedimiento sin título').trim(),
        module: p.module ? String(p.module).trim() : null,
        problem: String(p.problem || '').trim(),
        solution_steps: Array.isArray(p.solution_steps)
          ? p.solution_steps.map((s) => String(s).trim()).filter(Boolean)
          : [],
        queries_payloads: p.queries_payloads ? String(p.queries_payloads).trim() : null,
        start_timestamp_sec: normalizeTimestamp(p.start_timestamp_sec),
        end_timestamp_sec: normalizeTimestamp(p.end_timestamp_sec),
        tags: Array.isArray(p.tags) ? p.tags.map((t) => String(t).trim()).filter(Boolean) : [],
      }))
    : [];
  const glossary_terms = Array.isArray(raw?.glossary_terms)
    ? raw.glossary_terms
        .map((g) => ({
          term: String(g.term || '').trim(),
          definition: String(g.definition || '').trim(),
          module: g.module ? String(g.module).trim() : null,
        }))
        .filter((g) => g.term && g.definition)
    : [];
  return { summary, procedures, glossary_terms };
}

export async function transcribeMedia(filePath: string, mimeType: string): Promise<TranscriptSegment[]> {
  ensureProviderConfigured();
  if (env.aiProvider === 'gemini') return geminiTranscribe(filePath, mimeType);
  return openaiTranscribe(filePath, mimeType);
}

export async function extractKnowledge(transcriptText: string, meetingTitle: string): Promise<MeetingExtraction> {
  ensureProviderConfigured();
  if (env.aiProvider === 'gemini') return geminiExtract(transcriptText, meetingTitle);
  return openaiExtract(transcriptText, meetingTitle);
}

export async function embedTexts(texts: string[]): Promise<number[][]> {
  ensureProviderConfigured();
  const clean = texts.map((t) => t.replace(/\s+/g, ' ').trim().slice(0, 8000));
  if (clean.length === 0) return [];
  // batch in chunks to respect API limits
  const batchSize = 32;
  const out: number[][] = [];
  for (let i = 0; i < clean.length; i += batchSize) {
    const batch = clean.slice(i, i + batchSize);
    const vectors = env.aiProvider === 'gemini' ? await geminiEmbed(batch) : await openaiEmbed(batch);
    out.push(...vectors);
  }
  return out;
}

export async function answerWithContext(question: string, context: string): Promise<string> {
  ensureProviderConfigured();
  if (env.aiProvider === 'gemini') return geminiAnswer(question, context);
  return openaiAnswer(question, context);
}

