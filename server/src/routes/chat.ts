import { Router } from 'express';
import { hybridSearch, buildContext } from '../services/search.js';
import { answerWithContext } from '../services/ai.js';

const router = Router();

router.post('/', async (req, res) => {
  try {
    const message = String(req.body?.message || '').trim();
    if (!message) {
      res.status(400).json({ error: 'El mensaje es requerido.' });
      return;
    }

    const sources = await hybridSearch(message, 8);
    const context = buildContext(sources);
    const answer = await answerWithContext(message, context);

    res.json({
      answer,
      sources,
      meta: {
        used_sources: sources.length,
        has_context: sources.length > 0,
      },
    });
  } catch (err) {
    console.error('[POST /chat]', err);
    const message = err instanceof Error ? err.message : 'Error al procesar la consulta.';
    res.status(500).json({ error: message });
  }
});

export default router;
