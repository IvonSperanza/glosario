import { Router } from 'express';
import { query } from '../db/pool.js';
import { getKnownModules, getKnownTags } from '../services/meta.js';

const router = Router();

// GET /api/procedures?search=&module=&tag=
router.get('/', async (req, res) => {
  try {
    const search = String(req.query.search || '').trim();
    const moduleFilter = String(req.query.module || '').trim();
    const tag = String(req.query.tag || '').trim();

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (search) {
      params.push(search);
      const idx = params.length;
      conditions.push(`(
        p.search_text @@ plainto_tsquery('spanish', $${idx})
        OR p.title ILIKE '%' || $${idx} || '%'
        OR p.problem ILIKE '%' || $${idx} || '%'
        OR COALESCE(p.queries_payloads,'') ILIKE '%' || $${idx} || '%'
      )`);
    }
    if (moduleFilter) {
      params.push(moduleFilter);
      const idx = params.length;
      conditions.push(`(p.module = $${idx} OR $${idx} = ANY(COALESCE(m.modules, '{}'::text[])))`);
    }
    if (tag) {
      params.push(tag);
      const idx = params.length;
      conditions.push(`($${idx} = ANY(COALESCE(p.tags, '{}'::text[])) OR $${idx} = ANY(COALESCE(m.tags, '{}'::text[])))`);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const sql = `
      SELECT p.*, m.title AS meeting_title, m.meeting_date
      FROM procedures p
      JOIN meetings m ON m.id = p.meeting_id
      ${where}
      ORDER BY p.updated_at DESC
      LIMIT 200
    `;
    const result = await query(sql, params);
    res.json({ procedures: result.rows });
  } catch (err) {
    console.error('[GET /procedures]', err);
    res.status(500).json({ error: 'Error al listar procedimientos.' });
  }
});

// GET /api/procedures/meta/modules
router.get('/meta/modules', async (_req, res) => {
  try {
    res.json({ modules: await getKnownModules() });
  } catch (err) {
    res.status(500).json({ error: 'Error al obtener módulos.' });
  }
});

// GET /api/procedures/meta/tags
router.get('/meta/tags', async (_req, res) => {
  try {
    res.json({ tags: await getKnownTags() });
  } catch (err) {
    res.status(500).json({ error: 'Error al obtener etiquetas.' });
  }
});

// GET /api/procedures/:id
router.get('/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const result = await query(
      `SELECT p.*, m.title AS meeting_title, m.meeting_date
       FROM procedures p JOIN meetings m ON m.id = p.meeting_id
       WHERE p.id = $1`,
      [id],
    );
    if (result.rowCount === 0) {
      res.status(404).json({ error: 'Procedimiento no encontrado.' });
      return;
    }
    res.json({ procedure: result.rows[0] });
  } catch (err) {
    console.error('[GET /procedures/:id]', err);
    res.status(500).json({ error: 'Error al obtener el procedimiento.' });
  }
});

// PUT /api/procedures/:id
router.put('/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { title, module, problem, solution_steps, queries_payloads, tags } = req.body || {};

    const existing = await query('SELECT id FROM procedures WHERE id = $1', [id]);
    if (existing.rowCount === 0) {
      res.status(404).json({ error: 'Procedimiento no encontrado.' });
      return;
    }

    const steps = Array.isArray(solution_steps)
      ? solution_steps.map((s: unknown) => String(s).trim()).filter(Boolean)
      : [];
    const cleanTags = Array.isArray(tags) ? tags.map((t: unknown) => String(t).trim()).filter(Boolean) : [];

    const result = await query(
      `UPDATE procedures
       SET title = COALESCE($2, title),
           module = $3,
           problem = $4,
           solution_steps = $5::jsonb,
           queries_payloads = $6,
           tags = $7,
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [
        id,
        title ? String(title).trim() : null,
        module ? String(module).trim() : null,
        problem ? String(problem).trim() : null,
        JSON.stringify(steps),
        queries_payloads ? String(queries_payloads) : null,
        cleanTags,
      ],
    );
    res.json({ procedure: result.rows[0] });
  } catch (err) {
    console.error('[PUT /procedures/:id]', err);
    res.status(500).json({ error: 'Error al actualizar el procedimiento.' });
  }
});

// DELETE /api/procedures/:id
router.delete('/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    await query('DELETE FROM document_chunks WHERE source_type = $1 AND source_id = $2', ['procedure', id]);
    const result = await query('DELETE FROM procedures WHERE id = $1 RETURNING id', [id]);
    if (result.rowCount === 0) {
      res.status(404).json({ error: 'Procedimiento no encontrado.' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('[DELETE /procedures/:id]', err);
    res.status(500).json({ error: 'Error al eliminar el procedimiento.' });
  }
});

export default router;
