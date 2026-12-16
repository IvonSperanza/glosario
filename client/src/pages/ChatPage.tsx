import { useEffect, useRef, useState, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import { Send, Loader2, BookMarked, Clock, AlertCircle, Sparkles, Copy, Check, Trash2 } from 'lucide-react';
import { api, type ChatSource } from '../lib/api';
import { cn } from '../lib/utils';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sources?: ChatSource[];
  error?: boolean;
}

const starterPrompts = [
  '¿Cómo se resuelve un error de sincronización de stock entre ERP y e-commerce?',
  'Un pedido quedó en estado pendiente y no bajó al ERP, ¿qué reviso?',
  '¿Qué pasos seguir cuando falla la autenticación de la API de integración?',
];

function CodeBlock({ children, className }: { children?: ReactNode; className?: string }) {
  const [copied, setCopied] = useState(false);
  const text = String(children ?? '').replace(/\n$/, '');
  const isBlock = /language-/.test(className || '') || text.includes('\n');
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { /* ignore */ }
  }
  if (!isBlock) return <code className={className}>{children}</code>;
  return (
    <div className="relative group my-2">
      <button
        onClick={() => void copy()}
        className="absolute right-2 top-2 p-1.5 rounded-md bg-slate-800 text-slate-300 hover:text-white hover:bg-slate-700 opacity-0 group-hover:opacity-100 transition-opacity"
        title="Copiar código"
        type="button"
      >
        {copied ? <Check size={14} /> : <Copy size={14} />}
      </button>
      <pre className="bg-slate-950 text-slate-100 rounded-lg p-3 pr-10 overflow-x-auto text-[13px]">
        <code className={className}>{children}</code>
      </pre>
    </div>
  );
}

export function ChatPage() {
  const welcome: Message = {
    id: 'welcome',
    role: 'assistant',
    content:
      'Hola. Soy el asistente de **SoporteKB**.\n\nPegá el detalle de un ticket o hacé una pregunta técnica y voy a buscar en las reuniones procesadas para responder con **diagnóstico, pasos y fuentes** (reunión y minuto exacto). Si no encuentro evidencia en la base, te lo voy a indicar.',
  };
  const [messages, setMessages] = useState<Message[]>([welcome]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  async function send(text?: string) {
    const question = (text ?? input).trim();
    if (!question || loading) return;
    setInput('');

    const userMsg: Message = { id: crypto.randomUUID(), role: 'user', content: question };
    setMessages((prev) => [...prev, userMsg]);
    setLoading(true);

    try {
      const res = await api.chat(question);
      const assistantMsg: Message = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: res.answer,
        sources: res.sources,
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error inesperado';
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: `No pude resolver la consulta.\n\n**Detalle:** ${msg}`,
          error: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  async function copyMessage(m: Message) {
    try {
      await navigator.clipboard.writeText(m.content);
      setCopiedId(m.id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch { /* ignore */ }
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void send();
    }
  }

  return (
    <div className="h-[calc(100vh-56px)] flex flex-col">
      <div className="px-6 pt-4 max-w-4xl mx-auto w-full flex justify-end">
        <button
          onClick={() => setMessages([welcome])}
          className="btn-ghost text-xs text-slate-500"
          title="Limpiar conversación"
        >
          <Trash2 size={14} /> Limpiar chat
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-4">
        <div className="max-w-4xl mx-auto space-y-5">
          {messages.length === 1 && (
            <div className="mb-2">
              <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400 mb-3">
                <Sparkles size={15} />
                <span>Ejemplos para empezar</span>
              </div>
              <div className="grid gap-2 md:grid-cols-3">
                {starterPrompts.map((p) => (
                  <button
                    key={p}
                    onClick={() => void send(p)}
                    className="text-left text-sm p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-brand-300 dark:hover:border-brand-700 hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-colors text-slate-700 dark:text-slate-300"
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m) => (
            <div key={m.id} className={cn('flex', m.role === 'user' ? 'justify-end' : 'justify-start')}>
              <div
                className={cn(
                  'max-w-[85%] rounded-2xl px-4 py-3',
                  m.role === 'user'
                    ? 'bg-brand-600 text-white rounded-br-md'
                    : cn(
                        'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-bl-md shadow-sm',
                        m.error && 'border-rose-200 dark:border-rose-900/60',
                      ),
                )}
              >
                {m.role === 'user' ? (
                  <p className="text-sm whitespace-pre-wrap leading-relaxed">{m.content}</p>
                ) : (
                  <>
                    <div className="prose-chat text-sm text-slate-700 dark:text-slate-300">
                      {m.error && (
                        <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400 mb-2 font-medium">
                          <AlertCircle size={16} />
                          <span>Error</span>
                        </div>
                      )}
                      <ReactMarkdown
                        components={{
                          pre: ({ children }) => <>{children}</>,
                          code: ({ className, children, ...props }) => (
                            <CodeBlock className={className}>{children}</CodeBlock>
                          ),
                        }}
                      >
                        {m.content}
                      </ReactMarkdown>
                    </div>
                    {m.id !== 'welcome' && !m.error && (
                      <div className="mt-3 pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-end">
                        <button
                          onClick={() => void copyMessage(m)}
                          className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
                          type="button"
                        >
                          {copiedId === m.id ? <Check size={13} /> : <Copy size={13} />}
                          {copiedId === m.id ? 'Copiado' : 'Copiar respuesta'}
                        </button>
                      </div>
                    )}
                  </>
                )}

                {m.sources && m.sources.length > 0 && (
                  <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800">
                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2 flex items-center gap-1.5">
                      <BookMarked size={13} />
                      Fuentes consultadas ({m.sources.length})
                    </div>
                    <div className="space-y-2">
                      {m.sources.map((s, idx) => (
                        <div
                          key={`${m.id}-src-${idx}`}
                          className="rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 px-3 py-2"
                        >
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                              {s.meeting_title}
                            </span>
                            {s.timestamp_label && (
                              <span className="inline-flex items-center gap-1 text-[11px] text-brand-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 px-1.5 py-0.5 rounded">
                                <Clock size={11} />
                                {s.timestamp_label}
                              </span>
                            )}
                            <span className="badge text-[10px]">{s.source_type}</span>
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                            {s.title}: {s.excerpt}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ))}

          {loading && (
            <div className="flex justify-start">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl rounded-bl-md px-4 py-3 shadow-sm flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                <Loader2 size={16} className="animate-spin" />
                Buscando en la base de conocimiento...
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>
      </div>

      <div className="border-t border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/60 backdrop-blur px-6 py-4">
        <div className="max-w-4xl mx-auto">
          <div className="flex items-end gap-3">
            <div className="flex-1">
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={onKeyDown}
                placeholder="Pegá el ticket o describí el problema técnico... (Enter para enviar, Shift+Enter para salto de línea)"
                rows={3}
                className="input resize-none"
                disabled={loading}
              />
            </div>
            <button onClick={() => void send()} disabled={loading || !input.trim()} className="btn-primary h-10 px-4">
              {loading ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
              Enviar
            </button>
          </div>
          <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-2">
            Las respuestas se generan solo con contexto recuperado de reuniones procesadas.
          </p>
        </div>
      </div>
    </div>
  );
}

