import { query } from '../db/pool.js';

/**
 * Valores ya guardados en la base de datos, usados para sugerencias y filtros.
 * Se unen las reuniones con procedimientos y términos para no perder valores
 * que todavía no fueron extraídos por la IA.
 */
export async function getKnownModules(): Promise<string[]> {
  const result = await query<{ value: string }>(
    `WITH all_values AS (
       SELECT unnest(modules) AS value FROM meetings
       UNION ALL
       SELECT module AS value FROM procedures WHERE module IS NOT NULL AND module <> ''
       UNION ALL
       SELECT module AS value FROM glossary_terms WHERE module IS NOT NULL AND module <> ''
     )
     SELECT DISTINCT trim(value) AS value
     FROM all_values
     WHERE trim(value) <> ''
     ORDER BY value ASC`,
  );
  return uniqueValues(result.rows.map((r) => r.value));
}

function uniqueValues(values: string[]): string[] {
  const seen = new Set<string>();
  return values.filter((value) => {
    const key = value.toLocaleLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export async function getKnownTags(): Promise<string[]> {
  const result = await query<{ value: string }>(
    `WITH all_values AS (
       SELECT unnest(tags) AS value FROM meetings
       UNION ALL
       SELECT unnest(tags) AS value FROM procedures
       UNION ALL
       SELECT unnest(tags) AS value FROM glossary_terms
     )
     SELECT DISTINCT trim(value) AS value
     FROM all_values
     WHERE trim(value) <> ''
     ORDER BY value ASC`,
  );
  return uniqueValues(result.rows.map((r) => r.value));
}
