import { query } from '../db/pool.js';
import { embedTexts, formatTimestamp } from './ai.js';
import type { ChatSource } from '../types/index.js';

interface ChunkRow {
  id: number;
  meeting_id: number;
  source_type: 'transcript' | 'procedure' | 'glossary';
  source_id: number | null;
  content: string;
  metadata: any;
  meeting_title: string;
  semantic_score: number;
  keyword_score: number;
  score: number;
}

export async function hybridSearch(question: string, limit = 8): Promise<ChatSource[]> {
  const [embedding] = await embedTexts([question]);

  // Hybrid: combine cosine similarity with ts_rank / ILIKE keyword match.
  // Uses cosine_similarity(float4[], float4[]) function (portable fallback) when pgvector operator is unavailable.
  const sql = `
    WITH scored AS (
      SELECT
        c.id,
        c.meeting_id,
        c.source_type,
        c.source_id,
        c.content,
        c.metadata,
        m.title AS meeting_title,
        cosine_similarity(c.embedding, $1::float4[]) AS semantic_score,
        ts_rank_cd(c.search_text, plainto_tsquery('spanish', $2)) AS keyword_score,
        CASE
          WHEN c.content ILIKE '%' || $2 || '%' THEN 0.15
          ELSE 0
        END AS ilike_boost
      FROM document_chunks c
      JOIN meetings m ON m.id = c.meeting_id
      WHERE m.status = 'completed'
    )
    SELECT *,
      (
        (COALESCE(semantic_score, 0) * 0.75) +
        (LEAST(COALESCE(keyword_score, 0), 1) * 0.20) +
        ilike_boost +
        CASE WHEN source_type = 'procedure' THEN 0.05 ELSE 0 END
      ) AS score
    FROM scored
    WHERE semantic_score > 0.15 OR keyword_score > 0 OR ilike_boost > 0
    ORDER BY score DESC
    LIMIT $3
  `;

  const res = await query<ChunkRow>(sql, [embedding, question, limit]);
  return res.rows.map((r) => {
    const meta = r.metadata || {};
    const ts = typeof meta.timestamp_sec === 'number' ? meta.timestamp_sec : null;
    return {
      meeting_id: r.meeting_id,
      meeting_title: r.meeting_title || meta.meeting_title || 'Reunión',
      timestamp_sec: ts,
      timestamp_label: formatTimestamp(ts),
      source_type: r.source_type,
      title: meta.title || (r.source_type === 'transcript' ? 'Transcripción' : 'Fuente'),
      excerpt: r.content.length > 700 ? r.content.slice(0, 700) + '…' : r.content,
      score: Number(r.score) || 0,
    };
  });
}

export function buildContext(sources: ChatSource[]): string {
  return sources
    .map((s, i) => {
      const header = `[Fuente ${i + 1}] tipo=${s.source_type} | reunión="${s.meeting_title}" | minuto=${s.timestamp_label ?? 'N/D'} | titulo="${s.title}"`;
      return `${header}\n${s.excerpt}`;
    })
    .join('\n\n---\n\n');
}
