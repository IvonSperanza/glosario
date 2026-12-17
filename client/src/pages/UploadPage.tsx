import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { UploadCloud, FileVideo, Plus, X, Loader2, CheckCircle2, AlertCircle, Layers, Tag, ArrowRight, FileCode2 } from 'lucide-react';
import { api } from '../lib/api';
import { cn } from '../lib/utils';

interface TagInputProps {
  label: string;
  placeholder: string;
  values: string[];
  onChange: (values: string[]) => void;
  suggestions: string[];
  icon: typeof Layers;
}

function TagInput({ label, placeholder, values, onChange, suggestions, icon: Icon }: TagInputProps) {
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  function addValues(raw: string[]) {
    const next = [...values];
    const seen = new Set(next.map((v) => v.toLowerCase()));
    for (const item of raw) {
      const value = item.trim();
      if (value && !seen.has(value.toLowerCase())) {
        next.push(value);
        seen.add(value.toLowerCase());
      }
    }
    onChange(next);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addValues([draft]);
      setDraft('');
    } else if (e.key === 'Backspace' && !draft && values.length > 0) {
      onChange(values.slice(0, -1));
    }
  }

  function onInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    const text = e.target.value;
    if (!text.includes(',')) {
      setDraft(text);
      return;
    }
    const parts = text.split(',');
    addValues(parts.slice(0, -1));
    setDraft(parts[parts.length - 1].replace(/^\s+/, ''));
  }

  const available = suggestions.filter((s) => !values.some((v) => v.toLowerCase() === s.toLowerCase()));

  return (
    <div>
      <span className="text-sm font-medium text-slate-700 dark:text-slate-300">{label}</span>
      <div
        className="input mt-1.5 flex flex-wrap items-center gap-2 min-h-[42px] cursor-text"
        onClick={() => inputRef.current?.focus()}
      >
        {values.map((value) => (
          <span key={value} className="inline-flex items-center gap-1 rounded-md bg-brand-50 text-brand-700 dark:bg-brand-600/15 dark:text-blue-300 px-2 py-1 text-xs">
            {value}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChange(values.filter((v) => v !== value));
              }}
              className="rounded hover:bg-brand-100 dark:hover:bg-brand-600/30"
              aria-label={`Quitar ${value}`}
            >
              <X size={12} />
            </button>
          </span>
        ))}
        <input
          ref={inputRef}
          type="text"
          value={draft}
          onChange={onInputChange}
          onKeyDown={onKeyDown}
          placeholder={values.length > 0 ? '' : placeholder}
          className="flex-1 min-w-[180px] bg-transparent text-sm outline-none placeholder:text-slate-400 dark:text-slate-100 dark:placeholder:text-slate-500"
        />
        <button
          type="button"
          onClick={() => { addValues([draft]); setDraft(''); inputRef.current?.focus(); }}
          className="shrink-0 p-1.5 rounded-md text-brand-600 hover:bg-brand-50 dark:text-blue-300 dark:hover:bg-brand-600/15"
          aria-label={`Agregar ${label.toLowerCase()}`}
          title={`Agregar ${label.toLowerCase()}`}
        >
          <Plus size={16} />
        </button>
      </div>
      {available.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 mt-2">
          <span className="text-[11px] text-slate-400 dark:text-slate-500">Guardadas:</span>
          {available.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => addValues([value])}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-400 dark:border-slate-700 dark:hover:bg-slate-800 transition-colors"
            >
              <Icon size={11} />
              {value}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function UploadPage() {
  const [files, setFiles] = useState<File[]>([]);
  const [queriesFiles, setQueriesFiles] = useState<File[]>([]);
  const [title, setTitle] = useState('');
  const [meetingDate, setMeetingDate] = useState('');
  const [modules, setModules] = useState<string[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [knownModules, setKnownModules] = useState<string[]>([]);
  const [knownTags, setKnownTags] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState<'idle' | 'uploading' | 'queued' | 'done' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [createdMeetingId, setCreatedMeetingId] = useState<number | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const queriesRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    api.getMeetingMeta()
      .then((res) => {
        if (!active) return;
        setKnownModules(res.modules || []);
        setKnownTags(res.tags || []);
      })
      .catch(() => { /* sugerencias opcionales */ });
    return () => { active = false; };
  }, []);

  function onFiles(selected: FileList | null) {
    const incoming = Array.from(selected || []);
    if (incoming.length === 0) return;
    setFiles((prev) => {
      const key = (f: File) => `${f.name}:${f.size}:${f.lastModified}`;
      const seen = new Set(prev.map(key));
      return [
        ...prev,
        ...incoming.filter((f) => {
          const k = key(f);
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        }),
      ];
    });
    if (!title) {
      const base = incoming[0].name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
      setTitle(base);
    }
    setError(null);
    setSuccess(null);
    setStage('idle');
    setProgress(0);
  }

  function onQueriesFiles(selected: FileList | null) {
    const incoming = Array.from(selected || []);
    if (incoming.length === 0) return;
    setQueriesFiles((prev) => {
      const key = (f: File) => `${f.name}:${f.size}:${f.lastModified}`;
      const seen = new Set(prev.map(key));
      return [...prev, ...incoming.filter((f) => { const k = key(f); if (seen.has(k)) return false; seen.add(k); return true; })];
    });
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragOver(false);
    onFiles(e.dataTransfer.files);
  }

  function uploadOne(file: File, meetingTitle: string, queriesFile: File | null, onProgress: (fraction: number) => void) {
    const form = new FormData();
    form.append('file', file);
    form.append('title', meetingTitle);
    if (meetingDate) form.append('meeting_date', meetingDate);
    modules.forEach((module) => form.append('modules', module));
    tags.forEach((tag) => form.append('tags', tag));
    if (notes.trim()) form.append('notes', notes.trim());
    if (queriesFile) form.append('queries_file', queriesFile);

    return new Promise<{ meeting: { id: number; title: string } }>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/meetings');
      xhr.upload.onprogress = (evt) => {
        if (evt.lengthComputable) onProgress(evt.loaded / evt.total);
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
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (files.length === 0 || uploading) return;
    setUploading(true);
    setError(null);
    setSuccess(null);
    setCreatedMeetingId(null);
    setProgress(0);
    setStage('uploading');

    try {
      const total = files.length;
      const created: { id: number; title: string }[] = [];
      let completed = 0;

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const qFile = queriesFiles[i] || (files.length === 1 ? queriesFiles[0] : null) || null;
        const result = await uploadOne(file, title.trim() || file.name, qFile, (fraction) => {
          setProgress(Math.round(((completed + fraction) / total) * 100));
        });
        created.push(result.meeting);
        completed += 1;
        setProgress(Math.round((completed / total) * 100));
      }

      setStage('done');
      setCreatedMeetingId(created[0].id);
      setSuccess(
        total === 1
          ? `Reunión "${created[0].title}" subida (ID #${created[0].id}). El procesamiento comenzó en segundo plano.`
          : `${total} reuniones subidas (IDs #${created.map((m) => m.id).join(', #')}). El procesamiento comenzó en segundo plano.`,
      );
      setFiles([]);
      setQueriesFiles([]);
      setTitle('');
      setMeetingDate('');
      setModules([]);
      setTags([]);
      setNotes('');
      if (inputRef.current) inputRef.current.value = '';
      if (queriesRef.current) queriesRef.current.value = '';

      setKnownModules((prev) => Array.from(new Set([...prev, ...modules])).sort());
      setKnownTags((prev) => Array.from(new Set([...prev, ...tags])).sort());
    } catch (err) {
      setStage('error');
      setError(err instanceof Error ? err.message : 'Error al subir los archivos.');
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
              multiple
              accept="video/*,audio/*,.mp4,.webm,.mkv,.mov,.mp3,.wav,.m4a"
              className="hidden"
              onChange={(e) => { onFiles(e.target.files); e.target.value = ''; }}
            />
            {files.length > 0 ? (
              <div className="space-y-2 text-left">
                {files.map((file, idx) => (
                  <div key={`${file.name}-${file.lastModified}-${idx}`} className="flex items-center gap-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2">
                    <div className="h-9 w-9 rounded-lg bg-brand-50 dark:bg-brand-600/15 text-brand-600 dark:text-blue-300 flex items-center justify-center shrink-0">
                      <FileVideo size={18} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{file.name}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {(file.size / (1024 * 1024)).toFixed(1)} MB
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setFiles((prev) => prev.filter((_, i) => i !== idx));
                      }}
                      className="p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
                      aria-label={`Quitar ${file.name}`}
                    >
                      <X size={16} />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); inputRef.current?.click(); }}
                  className="inline-flex items-center gap-1.5 text-sm text-brand-600 dark:text-blue-300 font-medium px-2 py-1.5 rounded-md hover:bg-brand-50 dark:hover:bg-brand-600/15"
                >
                  <Plus size={16} /> Agregar otro archivo
                </button>
              </div>
            ) : (
              <>
                <div className="mx-auto h-12 w-12 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center mb-3">
                  <UploadCloud size={24} />
                </div>
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  Arrastrá uno o varios videos/audios acá, o hacé clic para seleccionar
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
                  placeholder="Nombre o tema de la reunión"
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

            <TagInput
              label="Módulos"
              placeholder="Agregar módulo y presionar Enter"
              values={modules}
              onChange={setModules}
              suggestions={knownModules}
              icon={Layers}
            />

            <TagInput
              label="Etiquetas"
              placeholder="Agregar etiqueta y presionar Enter"
              values={tags}
              onChange={setTags}
              suggestions={knownTags}
              icon={Tag}
            />

            <label className="block">
              <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Notas breves (opcional)</span>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Observaciones adicionales..."
                className="input mt-1.5 min-h-[80px]"
              />
            </label>

            <div>
              <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Archivo de queries (opcional)</span>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Adjuntá el .sql/.txt/.json con las consultas usadas en la reunión.</p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <input
                  ref={queriesRef}
                  type="file"
                  multiple
                  accept=".sql,.txt,.md,.json,.csv,text/plain,application/sql,application/json"
                  className="hidden"
                  onChange={(e) => { onQueriesFiles(e.target.files); e.target.value = ''; }}
                />
                <button type="button" onClick={() => queriesRef.current?.click()} className="btn-secondary text-xs">
                  <FileCode2 size={14} /> Adjuntar queries
                </button>
                {queriesFiles.map((f, idx) => (
                  <span key={`${f.name}-${idx}`} className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-1 text-xs text-slate-700 dark:text-slate-300">
                    {f.name}
                    <button type="button" onClick={() => setQueriesFiles((prev) => prev.filter((_, i) => i !== idx))} className="hover:text-rose-600"><X size={12} /></button>
                  </span>
                ))}
              </div>
            </div>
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
            <button type="submit" disabled={files.length === 0 || uploading} className="btn-primary">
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
