import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import fsPromises from 'fs/promises';
import { query } from '../db/pool.js';
import { env } from '../lib/env.js';
import { startProcessingInBackground } from '../services/processing.js';
import { getKnownModules, getKnownTags } from '../services/meta.js';

const router = Router();

function ensureUploadDir() {
  if (!fs.existsSync(env.uploadDir)) fs.mkdirSync(env.uploadDir, { recursive: true });
}
ensureUploadDir();

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    ensureUploadDir();
    cb(null, env.uploadDir);
  },
  filename: (_req, file, cb) => {
    const safe = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    cb(null, `${stamp}-${safe}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: env.maxUploadMb * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.fieldname === 'queries_file') {
      const ok = /\.(sql|txt|md|json|csv)$/i.test(file.originalname);
      if (!ok) return cb(new Error('Archivo de queries no soportado. Usa .sql, .txt, .md, .json o .csv.'));
      return cb(null, true);
    }
    const ok = /^(video|audio)\//.test(file.mimetype) || /\.(mp4|webm|mkv|mov|mp3|wav|m4a)$/i.test(file.originalname);
    if (!ok) return cb(new Error('Tipo de archivo no soportado. Sube video o audio.'));
    cb(null, true);
  },
});

function parseList(input: unknown): string[] {
  if (Array.isArray(input)) return input.map((t) => String(t).trim()).filter(Boolean);
  if (typeof input === 'string') {
    const s = input.trim();
    if (!s) return [];
    if (s.startsWith('[')) {
      try { const arr = JSON.parse(s); if (Array.isArray(arr)) return arr.map((t) => String(t).trim()).filter(Boolean); } catch { /* fallthrough */ }
    }
    return s.split(',').map((t) => t.trim()).filter(Boolean);
  }
  return [];
}

// POST /api/meetings  (multipart form: file, queries_file?, title, meeting_date, modules, tags, notes)
router.post('/', upload.fields([{ name: 'file', maxCount: 1 }, { name: 'queries_file', maxCount: 1 }]), async (req, res) => {
  try {
    const files = req.files as Record<string, Express.Multer.File[]> | undefined;
    const file = files?.file?.[0];
    const queriesFile = files?.queries_file?.[0];
    if (!file) {
      res.status(400).json({ error: 'Archivo requerido (video o audio).' });
      return;
    }
    const title = String(req.body.title || '').trim() || path.parse(file.originalname).name;
    const meetingDate = req.body.meeting_date ? String(req.body.meeting_date) : null;
    const modules = parseList(req.body.modules);
    const tags = parseList(req.body.tags);
    const notes = String(req.body.notes || '').trim() || null;

    const result = await query(
      `INSERT INTO meetings (title, meeting_date, modules, tags, notes, original_filename, file_path, mime_type, queries_filename, queries_file_path, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'pending')
       RETURNING *`,
      [title, meetingDate || null, modules, tags, notes, file.originalname, file.path, file.mimetype, queriesFile?.originalname || null, queriesFile?.path || null],
    );
    const meeting = result.rows[0];
    startProcessingInBackground(meeting.id);
    res.status(201).json({ meeting });
  } catch (err) {
    console.error('[POST /meetings]', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Error al subir la reunión.' });
  }
});

// GET /api/meetings
router.get('/', async (_req, res) => {
  try {
    const result = await query(
      `SELECT m.*,
              (SELECT COUNT(*)::int FROM procedures p WHERE p.meeting_id = m.id) AS procedure_count,
              (SELECT COUNT(*)::int FROM glossary_terms g WHERE g.meeting_id = m.id) AS glossary_count
       FROM meetings m
       ORDER BY m.created_at DESC`,
    );
    res.json({ meetings: result.rows });
  } catch (err) {
    console.error('[GET /meetings]', err);
    res.status(500).json({ error: 'Error al listar reuniones.' });
  }
});

// GET /api/meetings/meta
router.get('/meta', async (_req, res) => {
  try {
    const [modules, tags] = await Promise.all([getKnownModules(), getKnownTags()]);
    res.json({ modules, tags });
  } catch (err) {
    console.error('[GET /meetings/meta]', err);
    res.status(500).json({ error: 'Error al obtener módulos y etiquetas.' });
  }
});

// GET /api/meetings/:id
router.get('/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const meetingRes = await query('SELECT * FROM meetings WHERE id = $1', [id]);
    if (meetingRes.rowCount === 0) {
      res.status(404).json({ error: 'Reunión no encontrada.' });
      return;
    }
    const proceduresRes = await query(
      'SELECT * FROM procedures WHERE meeting_id = $1 ORDER BY start_timestamp_sec ASC NULLS LAST, id ASC',
      [id],
    );
    const glossaryRes = await query(
      'SELECT * FROM glossary_terms WHERE meeting_id = $1 ORDER BY term ASC',
      [id],
    );
    let queriesContent: string | null = null;
    const qPath = meetingRes.rows[0].queries_file_path as string | null;
    if (qPath) {
      try { queriesContent = await fsPromises.readFile(qPath, 'utf8'); } catch { queriesContent = null; }
    }
    res.json({
      meeting: meetingRes.rows[0],
      procedures: proceduresRes.rows,
      glossary_terms: glossaryRes.rows,
      queries_content: queriesContent,
    });
  } catch (err) {
    console.error('[GET /meetings/:id]', err);
    res.status(500).json({ error: 'Error al obtener la reunión.' });
  }
});

// GET /api/meetings/:id/queries-file
router.get('/:id/queries-file', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const found = await query('SELECT queries_filename, queries_file_path FROM meetings WHERE id = $1', [id]);
    if (found.rowCount === 0 || !found.rows[0].queries_file_path) {
      res.status(404).json({ error: 'Archivo de queries no encontrado.' });
      return;
    }
    const { queries_filename, queries_file_path } = found.rows[0] as { queries_filename: string | null; queries_file_path: string };
    res.download(queries_file_path, queries_filename || 'queries.txt');
  } catch (err) {
    console.error('[GET /meetings/:id/queries-file]', err);
    res.status(500).json({ error: 'Error al descargar el archivo de queries.' });
  }
});

// POST /api/meetings/:id/reprocess
router.post('/:id/reprocess', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const exists = await query('SELECT id, file_path FROM meetings WHERE id = $1', [id]);
    if (exists.rowCount === 0) {
      res.status(404).json({ error: 'Reunión no encontrada.' });
      return;
    }
    if (!exists.rows[0].file_path) {
      res.status(400).json({ error: 'La reunión no tiene archivo para reprocesar.' });
      return;
    }
    await query("UPDATE meetings SET status = 'pending', error_message = NULL WHERE id = $1", [id]);
    startProcessingInBackground(id);
    res.json({ ok: true, message: 'Reprocesamiento iniciado.' });
  } catch (err) {
    console.error('[POST /meetings/:id/reprocess]', err);
    res.status(500).json({ error: 'Error al reprocesar la reunión.' });
  }
});

// DELETE /api/meetings/:id
router.delete('/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const found = await query('SELECT file_path, queries_file_path FROM meetings WHERE id = $1', [id]);
    if (found.rowCount === 0) {
      res.status(404).json({ error: 'Reunión no encontrada.' });
      return;
    }
    const { file_path, queries_file_path } = found.rows[0] as { file_path: string | null; queries_file_path: string | null };
    await query('DELETE FROM meetings WHERE id = $1', [id]);
    for (const p of [file_path, queries_file_path]) {
      if (p) { try { await fsPromises.unlink(p); } catch { /* ignore missing file */ } }
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('[DELETE /meetings/:id]', err);
    res.status(500).json({ error: 'Error al eliminar la reunión.' });
  }
});

export default router;

