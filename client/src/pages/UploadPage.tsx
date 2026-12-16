import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { UploadCloud, FileVideo, X, Loader2, CheckCircle2, AlertCircle, Tag, ArrowRight } from 'lucide-react';
import { cn } from '../lib/utils';

const SUGGESTED_TAGS = ['ERP', 'E-commerce', 'API', 'SQL', 'Pedidos', 'Inventario', 'Facturación', 'Tickets'];

export function UploadPage() {
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [meetingDate, setMeetingDate] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [notes, setNotes] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState<'idle' | 'uploading' | 'queued' | 'done' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [createdMeetingId, setCreatedMeetingId] = useState<number | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  function onFiles(files: FileList | null) {
    const f = files?.[0];
    if (!f) return;
    setFile(f);
    if (!title) {
      const base = f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
      setTitle(base);
    }
    setError(null);
    setSuccess(null);
    setStage('idle');
    setProgress(0);
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragOver(false);
    onFiles(e.dataTransfer.files);
  }

  function toggleTag(tag: string) {
    const parts = tagsInput.split(',').map((t) => t.trim()).filter(Boolean);
    if (parts.includes(tag)) {
      setTagsInput(parts.filter((t) => t !== tag).join(', '));
    } else {
      setTagsInput([...parts, tag].join(', '));
    }
  }

  const selectedTags = tagsInput.split(',').map((t) => t.trim()).filter(Boolean);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!file || uploading) return;
    setUploading(true);
    setError(null);
    setSuccess(null);
    setCreatedMeetingId(null);
    setProgress(0);
    setStage('uploading');

    try {
      const form = new FormData();
      form.append('file', file);
      form.append('title', title.trim() || file.name);
      if (meetingDate) form.append('meeting_date', meetingDate);
      if (tagsInput.trim()) form.append('tags', tagsInput);
      if (notes.trim()) form.append('notes', notes.trim());

      const result = await new Promise<{ meeting: { id: number; title: string } }>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', '/api/meetings');
        xhr.upload.onprogress = (evt) => {
          if (evt.lengthComputable) {
            const pct = Math.round((evt.loaded / evt.total) * 100);
            setProgress(pct);
          }
        };
        xhr.onload = () => {
          try {
            const data = JSON.parse(xhr.responseText || '{}');
            if (xhr.status >= 200 && xhr.status < 300) resolve(data);
            else reject(new Error(data?.error || `Error ${xhr.status}`));
          } catch {
            reject(new Error('Respuesta inválida del servidor.'));
          }
        };
        xhr.onerror = () => reject(new Error('Error de red al subir el archivo.'));
        xhr.send(form);
      });

      setStage('done');
      setProgress(100);
      setCreatedMeetingId(result.meeting.id);
      setSuccess(`Reunión "${result.meeting.title}" subida (ID #${result.meeting.id}). El procesamiento comenzó en segundo plano.`);
      setFile(null);
      setTitle('');
      setMeetingDate('');
      setTagsInput('');
      setNotes('');
      if (inputRef.current) inputRef.current.value = '';
    } catch (err) {
      setStage('error');
      setError(err instanceof Error ? err.message : 'Error al subir el archivo.');
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="p-6">
      <div className="max-w-3xl mx-auto">
        <div className="mb-6">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Ingesta de reunión técnica</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Subí una grabación de reunión (video o audio). El sistema la transcribe, extrae procedimientos y términos, y los indexa para búsqueda.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={onDrop}
            onClick={() => inputRef.current?.click()}
            className={cn(
              'card border-2 border-dashed p-8 text-center cursor-pointer transition-colors',
              dragOver
                ? 'border-brand-500 bg-blue-50/50 dark:bg-blue-950/20'
                : 'border-slate-300 dark:border-slate-700 hover:border-brand-400 hover:bg-slate-50 dark:hover:bg-slate-800/50',
            )}
          >
            <input
              ref={inputRef}
              type="file"
              accept="video/*,audio/*,.mp4,.webm,.mkv,.mov,.mp3,.wav,.m4a"
              className="hidden"
              onChange={(e) => onFiles(e.target.files)}
            />
            {file ? (
              <div className="flex items-center justify-center gap-3">
                <div className="h-10 w-10 rounded-lg bg-brand-50 dark:bg-brand-600/15 text-brand-600 dark:text-blue-300 flex items-center justify-center">
                  <FileVideo size={20} />
                </div>
                <div className="text-left">
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100">{file.name}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {(file.size / (1024 * 1024)).toFixed(1)} MB
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); setFile(null); if (inputRef.current) inputRef.current.value = ''; }}
                  className="ml-2 p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
                  aria-label="Quitar archivo"
                >
                  <X size={16} />
                </button>
              </div>
            ) : (
              <>
                <div className="mx-auto h-12 w-12 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center mb-3">
                  <UploadCloud size={24} />
                </div>
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  Arrastrá un video o audio acá, o hacé clic para seleccionar
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Formatos: .mp4, .webm, .mkv, .mov, .mp3, .wav, .m4a
                </p>
              </>
            )}
          </div>

          <div className="card p-5 space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <label className="block">
                <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Título de la reunión</span>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ej: Incidente sync stock ERP → TiendaNube"
                  className="input mt-1.5"
                />
              </label>
              <label className="block">
                <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Fecha de la reunión</span>
                <input
                  type="date"
                  value={meetingDate}
                  onChange={(e) => setMeetingDate(e.target.value)}
                  className="input mt-1.5"
                />
              </label>
            </div>

            <label className="block">
              <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Etiquetas / módulos</span>
              <input
                type="text"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="ERP, E-commerce, API, SQL, Tickets (separadas por coma)"
                className="input mt-1.5"
              />
              <div className="flex flex-wrap gap-2 mt-2">
                {SUGGESTED_TAGS.map((tag) => {
                  const active = selectedTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleTag(tag)}
                      className={cn(
                        'inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs border transition-colors',
                        active
                          ? 'bg-brand-50 text-brand-700 border-brand-200 dark:bg-brand-600/15 dark:text-blue-300 dark:border-brand-700/50'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-400 dark:border-slate-700 dark:hover:bg-slate-800',
                      )}
                    >
                      <Tag size={11} />
                      {tag}
                    </button>
                  );
                })}
              </div>
            </label>

            <label className="block">
              <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Notas breves (opcional)</span>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Contexto rápido: cliente, módulo afectado, referencia de ticket, etc."
                className="input mt-1.5 min-h-[80px]"
              />
            </label>
          </div>

          {(uploading || stage === 'done' || stage === 'error') && (
            <div className="card p-4">
              <div className="flex items-center justify-between text-sm mb-2">
                <span className="text-slate-700 dark:text-slate-300 font-medium">
                  {stage === 'uploading' && 'Subiendo archivo...'}
                  {stage === 'done' && 'Subida completa. Procesamiento en segundo plano.'}
                  {stage === 'error' && 'Error en la subida.'}
                </span>
                <span className="text-slate-500 dark:text-slate-400">{progress}%</span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className={cn('h-full rounded-full transition-all', stage === 'error' ? 'bg-rose-500' : 'bg-brand-600')}
                  style={{ width: `${progress}%` }}
                />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
                {stage === 'uploading' && 'No cierres esta pestaña hasta completar la subida.'}
                {stage === 'done' && 'La transcripción y extracción se ejecutan en background. Podés seguir el estado en Reuniones.'}
              </p>
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300 px-4 py-3 text-sm flex items-start gap-2">
              <AlertCircle size={16} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          {success && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300 px-4 py-3 text-sm flex items-start justify-between gap-3">
              <div className="flex items-start gap-2">
                <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
                <span>{success}</span>
              </div>
              {createdMeetingId && (
                <Link to="/meetings" className="inline-flex items-center gap-1 font-medium underline underline-offset-2 shrink-0">
                  Ver en Reuniones <ArrowRight size={14} />
                </Link>
              )}
            </div>
          )}

          <div className="flex items-center gap-3">
            <button type="submit" disabled={!file || uploading} className="btn-primary">
              {uploading ? <Loader2 size={16} className="animate-spin" /> : <UploadCloud size={16} />}
              {uploading ? 'Subiendo...' : 'Subir y procesar'}
            </button>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              El procesamiento (transcripción + extracción) se ejecuta en segundo plano.
            </p>
          </div>
        </form>
      </div>
    </div>
  );
}
