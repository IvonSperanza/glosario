import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Search, Pencil, Trash2, X, Save, Plus, Loader2, BookText, Wrench, Clock, Copy, Check } from 'lucide-react';
import { api, type Procedure, type GlossaryTerm } from '../lib/api';
import { cn, formatDate, formatTimestamp } from '../lib/utils';

type Tab = 'procedures' | 'glossary';

export function GlossaryPage() {
  const [tab, setTab] = useState<Tab>('procedures');
  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState('');
  const [tagFilter, setTagFilter] = useState('');
  const [modules, setModules] = useState<string[]>([]);
  const [tags, setTags] = useState<string[]>([]);

  const [procedures, setProcedures] = useState<Procedure[]>([]);
  const [terms, setTerms] = useState<GlossaryTerm[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [editingProcedure, setEditingProcedure] = useState<Procedure | null>(null);
  const [editingTerm, setEditingTerm] = useState<GlossaryTerm | null>(null);
  const [creatingTerm, setCreatingTerm] = useState(false);

  async function loadMeta() {
    try {
      const res = await api.getMeetingMeta();
      setModules(res.modules || []);
      setTags(res.tags || []);
    } catch {
      // ignore
    }
  }

  async function load() {
    setLoading(true);
    setError(null);
    try {
      if (tab === 'procedures') {
        const res = await api.getProcedures({ search: search || undefined, module: moduleFilter || undefined, tag: tagFilter || undefined });
        setProcedures(res.procedures);
      } else {
        const res = await api.getGlossary({ search: search || undefined, module: moduleFilter || undefined, tag: tagFilter || undefined });
        setTerms(res.terms);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cargar datos.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void loadMeta(); }, []);
  useEffect(() => { void load(); }, [tab, moduleFilter, tagFilter]); // search handled by submit/debounce

  // debounce search
  useEffect(() => {
    const t = setTimeout(() => { void load(); }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const counts = useMemo(() => ({ procedures: procedures.length, terms: terms.length }), [procedures.length, terms.length]);

  async function handleDeleteProcedure(p: Procedure) {
    if (!confirm(`¿Eliminar el procedimiento "${p.title}"?`)) return;
    try {
      await api.deleteProcedure(p.id);
      setProcedures((prev) => prev.filter((x) => x.id !== p.id));
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Error al eliminar');
    }
  }

  async function handleDeleteTerm(t: GlossaryTerm) {
    if (!confirm(`¿Eliminar el término "${t.term}"?`)) return;
    try {
      await api.deleteGlossaryTerm(t.id);
      setTerms((prev) => prev.filter((x) => x.id !== t.id));
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Error al eliminar');
    }
  }

  return (
    <div className="p-6">
      <div className="max-w-6xl mx-auto">
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Glosario y Wiki de Procedimientos</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              Explorá procedimientos extraídos de reuniones y términos técnicos. Podés editar runbooks manualmente.
            </p>
          </div>
          {tab === 'glossary' && (
            <button onClick={() => { setCreatingTerm(true); setEditingTerm({ id: 0, meeting_id: null, term: '', definition: '', module: '', tags: [], created_at: '', updated_at: '' }); }} className="btn-primary">
              <Plus size={16} /> Nuevo término
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 mb-4">
          <button
            onClick={() => setTab('procedures')}
            className={cn('btn', tab === 'procedures' ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900' : 'btn-secondary')}
          >
            <Wrench size={15} /> Procedimientos (Runbooks)
          </button>
          <button
            onClick={() => setTab('glossary')}
            className={cn('btn', tab === 'glossary' ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900' : 'btn-secondary')}
          >
            <BookText size={15} /> Glosario de Términos
          </button>
        </div>

        <div className="card p-4 mb-4">
          <div className="flex flex-col md:flex-row gap-3">
            <div className="relative flex-1">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tab === 'procedures' ? 'Buscar por título, problema, query...' : 'Buscar término o definición...'}
                className="input pl-9"
              />
            </div>
            <select value={moduleFilter} onChange={(e) => setModuleFilter(e.target.value)} className="input md:w-56">
              <option value="">Todos los módulos</option>
              {modules.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
            <select value={tagFilter} onChange={(e) => setTagFilter(e.target.value)} className="input md:w-56">
              <option value="">Todas las etiquetas</option>
              {tags.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
        </div>

        {error && <div className="mb-4 text-sm text-rose-600 dark:text-rose-400">{error}</div>}

        {loading ? (
          <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400 py-10 justify-center">
            <Loader2 size={16} className="animate-spin" /> Cargando...
          </div>
        ) : tab === 'procedures' ? (
          <div className="space-y-3">
            {procedures.length === 0 ? (
              <EmptyState message="No hay procedimientos que coincidan con el filtro." />
            ) : (
              procedures.map((p) => (
                <ProcedureCard
                  key={p.id}
                  procedure={p}
                  onEdit={() => setEditingProcedure({ ...p, solution_steps: [...(p.solution_steps || [])], tags: [...(p.tags || [])] })}
                  onDelete={() => void handleDeleteProcedure(p)}
                />
              ))
            )}
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {terms.length === 0 ? (
              <div className="md:col-span-2"><EmptyState message="No hay términos que coincidan con el filtro." /></div>
            ) : (
              terms.map((t) => (
                <div key={t.id} className="card p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-semibold text-slate-900 dark:text-slate-100">{t.term}</h3>
                        {t.module && <span className="badge badge-blue">{t.module}</span>}
                        {t.tags?.map((tag) => <span key={tag} className="badge">{tag}</span>)}
                      </div>
                      <p className="text-sm text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">{t.definition}</p>
                      {t.meeting_title && (
                        <p className="text-xs text-slate-400 dark:text-slate-500 mt-2">Fuente: {t.meeting_title}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button onClick={() => { setCreatingTerm(false); setEditingTerm({ ...t }); }} className="p-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"><Pencil size={15} /></button>
                      <button onClick={() => void handleDeleteTerm(t)} className="p-2 rounded-md hover:bg-rose-50 dark:hover:bg-rose-950/30 text-slate-500 hover:text-rose-600"><Trash2 size={15} /></button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {editingProcedure && (
        <ProcedureEditor
          procedure={editingProcedure}
          onClose={() => setEditingProcedure(null)}
          onSaved={(saved) => {
            setProcedures((prev) => prev.map((p) => (p.id === saved.id ? { ...p, ...saved } : p)));
            setEditingProcedure(null);
            void loadMeta();
          }}
        />
      )}

      {editingTerm && (
        <TermEditor
          term={editingTerm}
          isNew={creatingTerm}
          onClose={() => { setEditingTerm(null); setCreatingTerm(false); }}
          onSaved={(saved, isNew) => {
            if (isNew) setTerms((prev) => [...prev, saved].sort((a, b) => a.term.localeCompare(b.term)));
            else setTerms((prev) => prev.map((t) => (t.id === saved.id ? saved : t)));
            setEditingTerm(null);
            setCreatingTerm(false);
            void loadMeta();
          }}
        />
      )}
    </div>
  );
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="card p-10 text-center text-sm text-slate-500 dark:text-slate-400">
      {message}
    </div>
  );
}

function ProcedureCard({
  procedure: p,
  onEdit,
  onDelete,
}: {
  procedure: Procedure;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="card overflow-hidden">
      <div className="p-4">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-semibold text-slate-900 dark:text-slate-100">{p.title}</h3>
              {p.module && <span className="badge badge-blue">{p.module}</span>}
              {p.tags?.map((t) => <span key={t} className="badge">{t}</span>)}
            </div>
            {p.problem && <p className="text-sm text-slate-600 dark:text-slate-300 mt-1.5">{p.problem}</p>}
            <div className="flex items-center gap-3 mt-2 text-xs text-slate-500 dark:text-slate-400 flex-wrap">
              <span>Fuente: {p.meeting_title || `Reunión #${p.meeting_id}`}</span>
              {p.start_timestamp_sec != null && (
                <span className="inline-flex items-center gap-1 text-brand-700 dark:text-blue-300">
                  <Clock size={12} /> {formatTimestamp(p.start_timestamp_sec)}
                </span>
              )}
              <span>Actualizado: {formatDate(p.updated_at)}</span>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button onClick={() => setOpen((v) => !v)} className="btn-ghost text-xs px-2">
              {open ? 'Ocultar' : 'Ver pasos'}
            </button>
            <button onClick={onEdit} className="p-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500" title="Editar">
              <Pencil size={15} />
            </button>
            <button onClick={onDelete} className="p-2 rounded-md hover:bg-rose-50 dark:hover:bg-rose-950/30 text-slate-500 hover:text-rose-600" title="Eliminar">
              <Trash2 size={15} />
            </button>
          </div>
        </div>

        {open && (
          <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">Pasos de solución</h4>
              {p.solution_steps?.length ? (
                <ol className="space-y-2">
                  {p.solution_steps.map((step, i) => (
                    <li key={i} className="flex gap-3 text-sm text-slate-700 dark:text-slate-300">
                      <span className="h-5 w-5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs flex items-center justify-center shrink-0 mt-0.5">
                        {i + 1}
                      </span>
                      <span className="leading-relaxed">{step}</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-sm text-slate-500">Sin pasos registrados.</p>
              )}
            </div>
            {p.queries_payloads && (
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Queries / Payloads</h4>
                  <CopyButton text={p.queries_payloads} />
                </div>
                <pre className="bg-slate-950 text-slate-100 rounded-lg p-3 overflow-x-auto text-[13px] font-mono whitespace-pre-wrap">
                  {p.queries_payloads}
                </pre>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function ProcedureEditor({
  procedure,
  onClose,
  onSaved,
}: {
  procedure: Procedure;
  onClose: () => void;
  onSaved: (p: Procedure) => void;
}) {
  const [form, setForm] = useState({
    title: procedure.title || '',
    module: procedure.module || '',
    problem: procedure.problem || '',
    solution_steps: (procedure.solution_steps || []).join('\n'),
    queries_payloads: procedure.queries_payloads || '',
    tags: (procedure.tags || []).join(', '),
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const payload = {
        title: form.title.trim(),
        module: form.module.trim() || null,
        problem: form.problem.trim() || null,
        solution_steps: form.solution_steps.split('\n').map((s) => s.trim()).filter(Boolean),
        queries_payloads: form.queries_payloads.trim() || null,
        tags: form.tags.split(',').map((t) => t.trim()).filter(Boolean),
      };
      const res = await api.updateProcedure(procedure.id, payload as any);
      onSaved(res.procedure);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al guardar.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title="Editar procedimiento" onClose={onClose}>
      <div className="space-y-4">
        <Field label="Título">
          <input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        </Field>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Módulo">
            <input className="input" value={form.module} onChange={(e) => setForm({ ...form, module: e.target.value })} placeholder="ERP, E-commerce, API..." />
          </Field>
          <Field label="Etiquetas (coma)">
            <input className="input" value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} />
          </Field>
        </div>
        <Field label="Problema / síntoma">
          <textarea className="input min-h-[80px]" value={form.problem} onChange={(e) => setForm({ ...form, problem: e.target.value })} />
        </Field>
        <Field label="Pasos de solución (uno por línea)">
          <textarea className="input min-h-[180px] font-mono text-[13px]" value={form.solution_steps} onChange={(e) => setForm({ ...form, solution_steps: e.target.value })} />
        </Field>
        <Field label="Queries / Payloads / comandos">
          <textarea className="input min-h-[140px] font-mono text-[13px]" value={form.queries_payloads} onChange={(e) => setForm({ ...form, queries_payloads: e.target.value })} />
        </Field>
        {error && <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}
        <div className="flex items-center justify-end gap-2 pt-2">
          <button onClick={onClose} className="btn-secondary">Cancelar</button>
          <button onClick={() => void save()} disabled={saving} className="btn-primary">
            {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
            Guardar
          </button>
        </div>
      </div>
    </Modal>
  );
}

function TermEditor({
  term,
  isNew,
  onClose,
  onSaved,
}: {
  term: GlossaryTerm;
  isNew: boolean;
  onClose: () => void;
  onSaved: (t: GlossaryTerm, isNew: boolean) => void;
}) {
  const [form, setForm] = useState({
    term: term.term || '',
    definition: term.definition || '',
    module: term.module || '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (!form.term.trim() || !form.definition.trim()) {
      setError('Término y definición son requeridos.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const payload = { term: form.term.trim(), definition: form.definition.trim(), module: form.module.trim() || null };
      const res = isNew ? await api.createGlossaryTerm(payload as any) : await api.updateGlossaryTerm(term.id, payload as any);
      onSaved(res.term, isNew);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al guardar.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title={isNew ? 'Nuevo término' : 'Editar término'} onClose={onClose}>
      <div className="space-y-4">
        <Field label="Término">
          <input className="input" value={form.term} onChange={(e) => setForm({ ...form, term: e.target.value })} />
        </Field>
        <Field label="Módulo">
          <input className="input" value={form.module} onChange={(e) => setForm({ ...form, module: e.target.value })} placeholder="ERP, E-commerce, API..." />
        </Field>
        <Field label="Definición">
          <textarea className="input min-h-[140px]" value={form.definition} onChange={(e) => setForm({ ...form, definition: e.target.value })} />
        </Field>
        {error && <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}
        <div className="flex items-center justify-end gap-2 pt-2">
          <button onClick={onClose} className="btn-secondary">Cancelar</button>
          <button onClick={() => void save()} disabled={saving} className="btn-primary">
            {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
            Guardar
          </button>
        </div>
      </div>
    </Modal>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-950/50" onClick={onClose} />
      <div className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto card p-5 shadow-xl">
        <div className="flex items-center justify-between gap-4 mb-4">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
          <button onClick={onClose} className="p-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500">
            <X size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-slate-700 dark:text-slate-300 block mb-1.5">{label}</span>
      {children}
    </label>
  );
}




function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { /* ignore */ }
  }
  return (
    <button onClick={() => void copy()} className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-700 dark:hover:text-slate-300" type="button">
      {copied ? <Check size={13} /> : <Copy size={13} />}
      {copied ? 'Copiado' : 'Copiar'}
    </button>
  );
}
