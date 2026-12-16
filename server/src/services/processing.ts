import fs from 'fs/promises';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { query, withTransaction } from '../db/pool.js';
import { embedTexts, extractKnowledge, transcribeMedia, formatTimestamp } from './ai.js';
import type { MeetingExtraction, TranscriptSegment } from '../types/index.js';

const execFileAsync = promisify(execFile);

function transcriptToText(segments: TranscriptSegment[]): string {
  return segments
    .map((s) => `[${formatTimestamp(s.start) ?? '0:00'} - ${formatTimestamp(s.end) ?? '0:00'}] ${s.text}`)
    .join('\n');
}

function chunkTranscript(segments: TranscriptSegment[], maxChars = 1200): { content: string; start: number; end: number }[] {
  const chunks: { content: string; start: number; end: number }[] = [];
  let current = '';
  let start = segments[0]?.start ?? 0;
  let end = start;
  for (const seg of segments) {
    const line = `[${formatTimestamp(seg.start) ?? '0:00'}] ${seg.text}\n`;
    if (current && (current.length + line.length) > maxChars) {
      chunks.push({ content: current.trim(), start, end });
      current = '';
      start = seg.start;
    }
    if (!current) start = seg.start;
    current += line;
    end = seg.end ?? seg.start;
  }
  if (current.trim()) chunks.push({ content: current.trim(), start, end });
  return chunks;
}

async function extractAudioIfPossible(filePath: string, mimeType: string): Promise<{ path: string; mimeType: string; cleanup: () => Promise<void> } | null> {
  // If it's already audio, no need.
  if (mimeType.startsWith('audio/')) return null;
  const outPath = filePath.replace(/\.[^.]+$/, '') + '.transcribe.mp3';
  try {
    await execFileAsync('ffmpeg', ['-y', '-i', filePath, '-vn', '-ac', '1', '-ar', '16000', '-b:a', '64k', outPath], {
      timeout: 10 * 60 * 1000,
      windowsHide: true,
    });
    await fs.access(outPath);
    return {
      path: outPath,
      mimeType: 'audio/mpeg',
      cleanup: async () => { try { await fs.unlink(outPath); } catch { /* ignore */ } },
    };
  } catch {
    // ffmpeg not available or failed; fall back to original file
    try { await fs.unlink(outPath); } catch { /* ignore */ }
    return null;
  }
}

async function persistExtraction(
  meetingId: number,
  meetingTitle: string,
  extraction: MeetingExtraction,
  segments: TranscriptSegment[],
  meetingModules: string[] = [],
  meetingTags: string[] = [],
) {
  const transcriptText = transcriptToText(segments);
  const fallbackModule = meetingModules[0] || null;
  const withMeetingTags = (tags: string[] = []) => Array.from(new Set([...tags, ...meetingTags]));

  await withTransaction(async (client) => {
    await client.query('DELETE FROM document_chunks WHERE meeting_id = $1', [meetingId]);
    await client.query('DELETE FROM procedures WHERE meeting_id = $1', [meetingId]);
    await client.query('DELETE FROM glossary_terms WHERE meeting_id = $1', [meetingId]);

    const procedureIds: number[] = [];
    for (const p of extraction.procedures) {
      const res = await client.query<{ id: number }>(
        `INSERT INTO procedures
          (meeting_id, title, module, problem, solution_steps, queries_payloads, start_timestamp_sec, end_timestamp_sec, tags)
         VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9)
         RETURNING id`,
        [
          meetingId,
          p.title,
          p.module?.trim() || fallbackModule,
          p.problem,
          JSON.stringify(p.solution_steps || []),
          p.queries_payloads,
          p.start_timestamp_sec,
          p.end_timestamp_sec ?? null,
          withMeetingTags(p.tags || []),
        ],
      );
      procedureIds.push(res.rows[0].id);
    }

    const glossaryIds: number[] = [];
    for (const g of extraction.glossary_terms) {
      const res = await client.query<{ id: number }>(
        `INSERT INTO glossary_terms (meeting_id, term, definition, module, tags)
         VALUES ($1,$2,$3,$4,$5) RETURNING id`,
        [meetingId, g.term, g.definition, g.module?.trim() || fallbackModule, withMeetingTags()],
      );
      glossaryIds.push(res.rows[0].id);
    }

    // Build chunks for embeddings
    const chunkRows: {
      source_type: 'transcript' | 'procedure' | 'glossary';
      source_id: number | null;
      content: string;
      metadata: Record<string, unknown>;
    }[] = [];

    // Procedure chunks (highest value for retrieval)
    extraction.procedures.forEach((p, idx) => {
      const content = [
        `Procedimiento: ${p.title}`,
        p.module ? `Módulo: ${p.module}` : null,
        p.problem ? `Problema: ${p.problem}` : null,
        p.solution_steps?.length ? `Pasos:\n${p.solution_steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}` : null,
        p.queries_payloads ? `Queries/Payloads:\n${p.queries_payloads}` : null,
        p.start_timestamp_sec != null ? `Timestamp: ${formatTimestamp(p.start_timestamp_sec)}` : null,
      ]
        .filter(Boolean)
        .join('\n');
      chunkRows.push({
        source_type: 'procedure',
        source_id: procedureIds[idx],
        content,
        metadata: {
          meeting_title: meetingTitle,
          title: p.title,
          module: p.module?.trim() || fallbackModule,
          tags: withMeetingTags(p.tags || []),
          timestamp_sec: p.start_timestamp_sec,
        },
      });
    });

    // Glossary chunks
    extraction.glossary_terms.forEach((g, idx) => {
      chunkRows.push({
        source_type: 'glossary',
        source_id: glossaryIds[idx],
        content: `Término: ${g.term}\nDefinición: ${g.definition}${g.module ? `\nMódulo: ${g.module}` : ''}`,
        metadata: {
          meeting_title: meetingTitle,
          title: g.term,
          module: g.module?.trim() || fallbackModule,
          tags: withMeetingTags(),
        },
      });
    });

    // Transcript chunks
    for (const c of chunkTranscript(segments)) {
      chunkRows.push({
        source_type: 'transcript',
        source_id: null,
        content: c.content,
        metadata: { meeting_title: meetingTitle, title: 'Transcripción', timestamp_sec: c.start, end_sec: c.end },
      });
    }

    // Embed and insert
    const embeddings = await embedTexts(chunkRows.map((c) => c.content));
    for (let i = 0; i < chunkRows.length; i++) {
      const c = chunkRows[i];
      const embedding = embeddings[i];
      await client.query(
        `INSERT INTO document_chunks (meeting_id, source_type, source_id, content, metadata, embedding)
         VALUES ($1,$2,$3,$4,$5::jsonb,$6::float4[])`,
        [meetingId, c.source_type, c.source_id, c.content, JSON.stringify(c.metadata), embedding],
      );
    }

    await client.query(
      `UPDATE meetings
       SET summary = $2, transcript = $3::jsonb, transcript_text = $4, status = 'completed', error_message = NULL, updated_at = NOW()
       WHERE id = $1`,
      [meetingId, extraction.summary, JSON.stringify(segments), transcriptText],
    );
  });
}

export async function processMeeting(meetingId: number): Promise<void> {
  const res = await query<{
    id: number;
    title: string;
    file_path: string | null;
    mime_type: string | null;
    modules: string[];
    tags: string[];
  }>(
    'SELECT id, title, file_path, mime_type, modules, tags FROM meetings WHERE id = $1',
    [meetingId],
  );
  const meeting = res.rows[0];
  if (!meeting) throw new Error(`Meeting ${meetingId} no encontrada.`);
  if (!meeting.file_path) throw new Error('La reunión no tiene archivo asociado.');

  await query("UPDATE meetings SET status = 'processing', error_message = NULL, updated_at = NOW() WHERE id = $1", [meetingId]);

  let audioTemp: { path: string; mimeType: string; cleanup: () => Promise<void> } | null = null;
  try {
    const mimeType = meeting.mime_type || 'video/mp4';
    audioTemp = await extractAudioIfPossible(meeting.file_path, mimeType);
    const sourcePath = audioTemp?.path || meeting.file_path;
    const sourceMime = audioTemp?.mimeType || mimeType;

    const segments = await transcribeMedia(sourcePath, sourceMime);
    const transcriptText = transcriptToText(segments);
    const extraction = await extractKnowledge(transcriptText, meeting.title);
    await persistExtraction(meetingId, meeting.title, extraction, segments, meeting.modules || [], meeting.tags || []);
    console.log(`[processing] meeting ${meetingId} completed (${segments.length} segments, ${extraction.procedures.length} procedures)`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[processing] meeting ${meetingId} failed:`, message);
    await query(
      "UPDATE meetings SET status = 'failed', error_message = $2, updated_at = NOW() WHERE id = $1",
      [meetingId, message.slice(0, 4000)],
    );
  } finally {
    if (audioTemp) await audioTemp.cleanup();
  }
}

export function startProcessingInBackground(meetingId: number) {
  // Fire-and-forget; status is tracked in DB.
  void processMeeting(meetingId);
}




