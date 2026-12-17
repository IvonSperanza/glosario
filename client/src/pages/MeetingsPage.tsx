import { useEffect, useState } from 'react';
import { RefreshCw, Trash2, Loader2, ChevronDown, ChevronUp, Clock, FileText, AlertCircle, RotateCcw, FileCode2, Download } from 'lucide-react';
import { api, type Meeting, type Procedure, type GlossaryTerm } from '../lib/api';
import { cn, formatDate, formatDateTime, formatTimestamp, statusLabel, statusTone } from '../lib/utils';

export function MeetingsPage() {
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const [detail, setDetail] = useState<{ meeting: Meeting; procedures: Procedure[]; glossary_terms: GlossaryTerm[]; queries_content: string | null } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getMeetings();
      setMeetings(res.meetings);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cargar reuniones.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, []);

  useEffect(() => {
    const hasActive = meetings.some((m) => m.status === 'pending' || m.status === 'processing');
    if (!hasActive) return;
    const t = setInterval(() => { void load(); }, 5000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meetings]);

  async function toggleDetail(id: number) {
    if (openId === id) {
      setOpenId(null);
      setDetail(null);
      return;
    }
    setOpenId(id);
    setDetailLoading(true);
    try {
      const res = await api.getMeeting(id);
      setDetail(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cargar detalle.');
    } finally {
      setDetailLoading(false);
    }
  }

  async function handleDelete(id: number, title: string) {
    if (!confirm(`¿Eliminar la reunión "${title}" y todo su conocimiento asociado?`)) return;
    try {
      await api.deleteMeeting(id);
      setMeetings((prev) => prev.filter((m) => m.id !== id));
      if (openId === id) { setOpenId(null); setDetail(null); }
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Error al eliminar.');
    }
  }

  async function handleReprocess(id: number) {
    try {
      await api.reprocessMeeting(id);
      await load();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Error al reprocesar.');
    }
  }

  return (
    <div className="p-6">
      <div className="max-w-6xl mx-auto">
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Historial de reuniones</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              Videos y audios procesados, su estado y la transcripción extraída.
            </p>
          </div>
          <button onClick={() => void load()} className="btn-secondary">
            <RefreshCw size={15} /> Actualizar
          </button>
        </div>

        {error && <div className="mb-4 text-sm text-rose-600 dark:text-rose-400">{error}</div>}

        {loading ? (
          <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400 py-10 justify-center">
            <Loader2 size={16} className="animate-spin" /> Cargando reuniones...
          </div>
        ) : meetings.length === 0 ? (
          <div className="card p-10 text-center">
            <p className="text-sm text-slate-600 dark:text-slate-300">No hay reuniones cargadas todavía.</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Subí una desde la sección "Subir reunión".</p>
          </div>
        ) : (
          <div className="space-y-3">
            {meetings.map((m) => {
              const isOpen = openId === m.id;
              return (
                <div key={m.id} className="card overflow-hidden">
                  <div className="p-4">
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-semibold text-slate-900 dark:text-slate-100">{m.title}</h3>
                          <span className={cn('badge', statusTone(m.status))}>{statusLabel(m.status)}</span>
                          {(m.modules || []).map((mod) => <span key={mod} className="badge badge-blue">{mod}</span>)}
                          {(m.tags || []).map((t) => <span key={t} className="badge">{t}</span>)}
                        </div>
                        <div className="flex items-center gap-3 mt-2 text-xs text-slate-500 dark:text-slate-400 flex-wrap">
                          <span>Fecha: {m.meeting_date ? formatDate(m.meeting_date) : 'Sin fecha'}</span>
                          <span>Subida: {formatDateTime(m.created_at)}</span>
                          {m.procedure_count != null && <span>{m.procedure_count} procedimientos</span>}
                          {m.glossary_count != null && <span>{m.glossary_count} términos</span>}
                          {m.original_filename && <span className="truncate max-w-[260px]">Archivo: {m.original_filename}</span>}
                          {m.queries_filename && <span className="inline-flex items-center gap-1 truncate max-w-[260px]"><FileCode2 size={12} /> Queries: {m.queries_filename}</span>}
                        </div>
                        {m.summary && (
                          <p className="text-sm text-slate-600 dark:text-slate-300 mt-3 line-clamp-2">{m.summary}</p>
                        )}
                        {(m.status === 'error' || m.status === 'failed') && m.error_message && (
                          <div className="mt-3 text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 rounded-md px-3 py-2 flex items-start gap-2">
                            <AlertCircle size={14} className="mt-0.5 shrink-0" />
                            <span>{m.error_message}</span>
                          </div>
                        )}
                        {m.status === 'processing' && (
                          <div className="mt-3 text-xs text-blue-700 dark:text-blue-300 flex items-center gap-2">
                            <Loader2 size={14} className="animate-spin" />
                            Transcribiendo y extrayendo conocimiento...
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {(m.status === 'error' || m.status === 'failed') && (
                          <button onClick={() => void handleReprocess(m.id)} className="btn-ghost text-xs px-2" title="Reprocesar">
                            <RotateCcw size={14} /> Reprocesar
                          </button>
                        )}
                        <button onClick={() => void toggleDetail(m.id)} className="btn-secondary text-xs">
                          {isOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                          {isOpen ? 'Cerrar' : 'Ver detalle'}
                        </button>
                        <button onClick={() => void handleDelete(m.id, m.title)} className="p-2 rounded-md hover:bg-rose-50 dark:hover:bg-rose-950/30 text-slate-500 hover:text-rose-600" title="Eliminar">
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  </div>

                  {isOpen && (
                    <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/30 p-4">
                      {detailLoading ? (
                        <div className="flex items-center gap-2 text-sm text-slate-500 py-4"><Loader2 size={15} className="animate-spin" /> Cargando detalle...</div>
                      ) : detail && detail.meeting.id === m.id ? (
                        <div className="space-y-5">
                          {detail.meeting.notes && (
                            <section>
                              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">Notas</h4>
                              <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">{detail.meeting.notes}</p>
                            </section>
                          )}
                          {detail.meeting.summary && (
                            <section>
                              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">Resumen ejecutivo</h4>
                              <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">{detail.meeting.summary}</p>
                            </section>
                          )}

                          <section>
                            <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
                              Procedimientos extraídos ({detail.procedures.length})
                            </h4>
                            {detail.procedures.length === 0 ? (
                              <p className="text-sm text-slate-500">Sin procedimientos extraídos.</p>
                            ) : (
                              <div className="space-y-2">
                                {detail.procedures.map((p) => (
                                  <div key={p.id} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2.5">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span className="text-sm font-medium text-slate-800 dark:text-slate-200">{p.title}</span>
                                      {p.module && <span className="badge badge-blue">{p.module}</span>}
                                      {p.start_timestamp_sec != null && (
                                        <span className="text-[11px] text-slate-500 inline-flex items-center gap-1"><Clock size={11} />{formatTimestamp(p.start_timestamp_sec)}</span>
                                      )}
                                    </div>
                                    {p.problem && <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{p.problem}</p>}
                                  </div>
                                ))}
                              </div>
                            )}
                          </section>

                          <section>
                            <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
                              Términos de glosario ({detail.glossary_terms.length})
                            </h4>
                            {detail.glossary_terms.length === 0 ? (
                              <p className="text-sm text-slate-500">Sin términos extraídos.</p>
                            ) : (
                              <div className="flex flex-wrap gap-2">
                                {detail.glossary_terms.map((t) => (
                                  <span key={t.id} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs">
                                    <span className="font-medium text-slate-800 dark:text-slate-200">{t.term}</span>
                                    {t.module && <span className="text-slate-400">· {t.module}</span>}
                                  </span>
                                ))}
                              </div>
                            )}
                          </section>

                          <section>
                            <div className="flex items-center justify-between gap-2 mb-2">
                              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 flex items-center gap-2">
                                <FileCode2 size={13} /> Queries de la reunión
                              </h4>
                              {detail.meeting.queries_filename && (
                                <a href={`/api/meetings/${detail.meeting.id}/queries-file`} className="inline-flex items-center gap-1 text-xs text-brand-600 dark:text-blue-300 hover:underline">
                                  <Download size={12} /> Descargar {detail.meeting.queries_filename}
                                </a>
                              )}
                            </div>
                            {detail.queries_content ? (
                              <pre className="max-h-80 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 text-xs font-mono whitespace-pre-wrap text-slate-700 dark:text-slate-300">
                                {detail.queries_content}
                              </pre>
                            ) : (
                              <p className="text-sm text-slate-500">{detail.meeting.queries_filename ? 'No se pudo leer el archivo de queries.' : 'Sin archivo de queries adjunto.'}</p>
                            )}
                          </section>

                          <section>
                            <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2 flex items-center gap-2">
                              <FileText size={13} /> Transcripción completa
                            </h4>
                            {detail.meeting.transcript?.length ? (
                              <div className="max-h-80 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
                                {detail.meeting.transcript.map((seg, i) => (
                                  <div key={i} className="px-3 py-2 flex gap-3 text-sm">
                                    <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500 w-14 shrink-0 pt-0.5">
                                      {formatTimestamp(seg.start)}
                                    </span>
                                    <span className="text-slate-700 dark:text-slate-300 leading-relaxed">{seg.text}</span>
                                  </div>
                                ))}
                              </div>
                            ) : detail.meeting.transcript_text ? (
                              <pre className="max-h-80 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 text-sm whitespace-pre-wrap text-slate-700 dark:text-slate-300">
                                {detail.meeting.transcript_text}
                              </pre>
                            ) : (
                              <p className="text-sm text-slate-500">
                                {detail.meeting.status === 'completed' ? 'Sin transcripción disponible.' : 'La transcripción estará disponible cuando termine el procesamiento.'}
                              </p>
                            )}
                          </section>
                        </div>
                      ) : null}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
