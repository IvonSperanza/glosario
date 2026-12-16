import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { env } from './lib/env.js';
import meetingsRouter from './routes/meetings.js';
import proceduresRouter from './routes/procedures.js';
import glossaryRouter from './routes/glossary.js';
import chatRouter from './routes/chat.js';

const app = express();

app.use(cors({ origin: env.clientOrigin, credentials: true }));
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));

// Ensure upload dir exists
if (!fs.existsSync(env.uploadDir)) {
  fs.mkdirSync(env.uploadDir, { recursive: true });
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'soportekb-server', provider: env.aiProvider });
});

app.use('/api/meetings', meetingsRouter);
app.use('/api/procedures', proceduresRouter);
app.use('/api/glossary', glossaryRouter);
app.use('/api/chat', chatRouter);

// Basic error handler (including multer errors)
// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[error]', err);
  const status = err?.code === 'LIMIT_FILE_SIZE' ? 413 : 500;
  const message =
    err?.code === 'LIMIT_FILE_SIZE'
      ? `El archivo excede el límite de ${env.maxUploadMb}MB.`
      : err?.message || 'Error interno del servidor.';
  res.status(status).json({ error: message });
});

app.listen(env.port, () => {
  console.log(`SoporteKB API escuchando en http://localhost:${env.port}`);
  console.log(`Proveedor IA: ${env.aiProvider}`);
  console.log(`Uploads: ${path.resolve(env.uploadDir)}`);
});
