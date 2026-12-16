import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { BookOpen, MessageSquareText, Upload, Video, Moon, Sun, Database } from 'lucide-react';
import { useEffect, useState } from 'react';
import { cn } from '../lib/utils';

const navItems = [
  { to: '/chat', label: 'Asistente', icon: MessageSquareText, description: 'Resolver tickets' },
  { to: '/upload', label: 'Subir reunión', icon: Upload, description: 'Ingesta de videos' },
  { to: '/glossary', label: 'Glosario & Runbooks', icon: BookOpen, description: 'Conocimiento' },
  { to: '/meetings', label: 'Reuniones', icon: Video, description: 'Historial' },
];

export function Layout() {
  const location = useLocation();
  const [dark, setDark] = useState(() => {
    const saved = localStorage.getItem('soportekb-theme');
    if (saved) return saved === 'dark';
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    localStorage.setItem('soportekb-theme', dark ? 'dark' : 'light');
  }, [dark]);

  const current = navItems.find((n) => location.pathname.startsWith(n.to));

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <div className="flex min-h-screen">
        {/* Sidebar */}
        <aside className="w-64 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 backdrop-blur flex flex-col">
          <div className="px-5 py-5 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-3">
              <div className="h-9 w-9 rounded-lg bg-brand-600 text-white flex items-center justify-center">
                <Database size={18} />
              </div>
              <div>
                <div className="font-semibold leading-tight">SoporteKB</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Base de conocimiento L3</div>
              </div>
            </div>
          </div>

          <nav className="p-3 space-y-1 flex-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors',
                      isActive
                        ? 'bg-brand-50 text-brand-700 dark:bg-brand-600/15 dark:text-blue-300'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100',
                    )
                  }
                >
                  <Icon size={18} />
                  <span className="font-medium">{item.label}</span>
                </NavLink>
              );
            })}
          </nav>

          <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <button
              onClick={() => setDark((v) => !v)}
              className="w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 transition-colors"
            >
              {dark ? <Sun size={18} /> : <Moon size={18} />}
              <span>{dark ? 'Modo claro' : 'Modo oscuro'}</span>
            </button>
            <div className="px-3 pb-1 text-[11px] text-slate-400 dark:text-slate-500 leading-relaxed">
              Respuestas basadas en reuniones internas. Verificá siempre antes de aplicar en producción.
            </div>
          </div>
        </aside>

        {/* Main */}
        <div className="flex-1 min-w-0 flex flex-col">
          <header className="h-14 border-b border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/60 backdrop-blur px-6 flex items-center justify-between sticky top-0 z-10">
            <div>
              <h1 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {current?.label || 'SoporteKB'}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {current?.description || 'Base de conocimiento inteligente'}
              </p>
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              ERP ↔ E-commerce · Soporte L3
            </div>
          </header>

          <main className="flex-1 min-h-0">
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  );
}
