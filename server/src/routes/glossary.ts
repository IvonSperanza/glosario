import { Router } from 'express';
import { query } from '../db/pool.js';

const router = Router();

// GET /api/glossary?search=&module=
router.get('/', async (req, res) => {
  try {
    const search = String(req.query.search || '').trim();
    const moduleFilter = String(req.query.module || '').trim();

    const conditions: string[] = [];
    const params: unknown[] = [];
    if (search) {
      params.push(search);
      const idx = params.length;
      conditions.push(`(
        g.search_text @@ plainto_tsquery('spanish', $${idx})
        OR g.term ILIKE '%' || $${idx} || '%'
        OR g.definition ILIKE '%' || $${idx} || '%'
      )`);
    }
    if (moduleFilter) {
      params.push(moduleFilter);
      conditions.push(`g.module = $${params.length}`);
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await query(
      `SELECT g.*, m.title AS meeting_title
       FROM glossary_terms g
       LEFT JOIN meetings m ON m.id = g.meeting_id
       ${where}
       ORDER BY g.term ASC
       LIMIT 300`,
      params,
    );
    res.json({ terms: result.rows });
  } catch (err) {
    console.error('[GET /glossary]', err);
    res.status(500).json({ error: 'Error al listar términos.' });
  }
});

// GET /api/glossary/meta/modules
router.get('/meta/modules', async (_req, res) => {
  try {
    const result = await query(
      `SELECT DISTINCT module FROM glossary_terms WHERE module IS NOT NULL AND module <> '' ORDER BY module ASC`,
    );
    res.json({ modules: result.rows.map((r) => r.module) });
  } catch (err) {
    res.status(500).json({ error: 'Error al obtener módulos.' });
  }
});

// POST /api/glossary
router.post('/', async (req, res) => {
  try {
    const { term, definition, module, tags } = req.body || {};
    if (!term || !definition) {
      res.status(400).json({ error: 'term y definition son requeridos.' });
      return;
    }
    const cleanTags = Array.isArray(tags) ? tags.map((t: unknown) => String(t).trim()).filter(Boolean) : [];
    const result = await query(
      `INSERT INTO glossary_terms (term, definition, module, tags)
       VALUES ($1,$2,$3,$4) RETURNING *`,
      [String(term).trim(), String(definition).trim(), module ? String(module).trim() : null, cleanTags],
    );
    res.status(201).json({ term: result.rows[0] });
  } catch (err) {
    console.error('[POST /glossary]', err);
    res.status(500).json({ error: 'Error al crear término.' });
  }
});

// PUT /api/glossary/:id
router.put('/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { term, definition, module, tags } = req.body || {};
    const cleanTags = Array.isArray(tags) ? tags.map((t: unknown) => String(t).trim()).filter(Boolean) : [];
    const result = await query(
      `UPDATE glossary_terms
       SET term = COALESCE($2, term),
           definition = COALESCE($3, definition),
           module = $4,
           tags = $5,
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [id, term ? String(term).trim() : null, definition ? String(definition).trim() : null, module ? String(module).trim() : null, cleanTags],
    );
    if (result.rowCount === 0) {
      res.status(404).json({ error: 'Término no encontrado.' });
      return;
    }
    res.json({ term: result.rows[0] });
  } catch (err) {
    console.error('[PUT /glossary/:id]', err);
    res.status(500).json({ error: 'Error al actualizar término.' });
  }
});

// DELETE /api/glossary/:id
router.delete('/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    await query('DELETE FROM document_chunks WHERE source_type = $1 AND source_id = $2', ['glossary', id]);
    const result = await query('DELETE FROM glossary_terms WHERE id = $1 RETURNING id', [id]);
    if (result.rowCount === 0) {
      res.status(404).json({ error: 'Término no encontrado.' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('[DELETE /glossary/:id]', err);
    res.status(500).json({ error: 'Error al eliminar término.' });
  }
});

export default router;
