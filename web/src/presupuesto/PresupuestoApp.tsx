import { useEffect, useState } from 'react';
import { AlertTriangle, Calculator, Gauge, Landmark, ListTree, Loader2, Users } from 'lucide-react';
import type { PresupuestoData } from '../types/presupuesto';
import DiagnosticoTab from './DiagnosticoTab';
import DesgloseTab from './DesgloseTab';
import IngresosDeudaTab from './IngresosDeudaTab';
import SimuladorTab from './SimuladorTab';
import ProgramasPersonalTab from './ProgramasPersonalTab';

type TabId = 'diagnostico' | 'desglose' | 'ingresos' | 'simulador' | 'programas';

const TABS: Array<{ id: TabId; label: string; short: string; icon: typeof Gauge }> = [
  { id: 'diagnostico', label: 'Diagnóstico y Hallazgos', short: 'Diagnóstico', icon: Gauge },
  { id: 'desglose', label: 'Desglose Exhaustivo', short: 'Desglose', icon: ListTree },
  { id: 'ingresos', label: 'Ingresos, CAIF y Deuda', short: 'Ingresos y Deuda', icon: Landmark },
  { id: 'simulador', label: 'Simulador de Autosuficiencia', short: 'Simulador', icon: Calculator },
  { id: 'programas', label: 'Programas y Personal', short: 'Programas', icon: Users },
];

export default function PresupuestoApp() {
  const [data, setData] = useState<PresupuestoData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabId>('diagnostico');

  useEffect(() => {
    const ctrl = new AbortController();
    fetch('./data/presupuesto_web.json', { signal: ctrl.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<PresupuestoData>;
      })
      .then(setData)
      .catch((e: unknown) => {
        if (e instanceof DOMException && e.name === 'AbortError') return;
        setError(e instanceof Error ? e.message : 'Error desconocido');
      });
    return () => ctrl.abort();
  }, []);

  if (error) {
    return (
      <div className="max-w-xl mx-auto px-6 py-16 text-center">
        <AlertTriangle className="w-8 h-8 text-rose-400 mx-auto mb-3" />
        <h2 className="text-base font-semibold text-slate-100 mb-1">No se pudieron cargar los datos del presupuesto</h2>
        <p className="text-[15px] text-slate-300">
          Error: <span className="font-mono-num">{error}</span>. Verificá que <span className="font-mono-num">data/presupuesto_web.json</span> esté disponible.
        </p>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex items-center justify-center gap-2.5 py-24 text-[15px] text-slate-300">
        <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
        Cargando presupuesto municipal 2026…
      </div>
    );
  }

  return (
    <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-6 sm:py-8">
      <header className="mb-5">
        <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-sky-400 font-medium mb-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
          Módulo 1 · {data.metadata.ordenanza} · corte {data.metadata.corte_ejecucion}
        </div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
          Presupuesto Municipal {data.metadata.ejercicio} y Simulador de Autosuficiencia
        </h1>
        <p className="text-[15px] text-slate-300 mt-1 max-w-3xl leading-relaxed">
          {data.metadata.municipio}. Auditoría de la ejecución al 3T y simulación de cuánta obra pública puede financiar
          el Municipio con recursos propios.
        </p>
      </header>

      <nav
        role="tablist"
        aria-label="Secciones del presupuesto"
        className="mb-6 flex gap-1 overflow-x-auto rounded-xl border border-slate-700/80 bg-[#111824] p-1"
      >
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              role="tab"
              type="button"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              className={`flex-1 min-w-fit inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg px-3.5 py-2 text-[15px] font-medium transition-colors ${
                active
                  ? 'bg-sky-400/15 text-sky-300 border border-sky-400/30'
                  : 'text-slate-300 border border-transparent hover:text-slate-100 hover:bg-slate-800/50'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="hidden md:inline">{t.label}</span>
              <span className="md:hidden">{t.short}</span>
            </button>
          );
        })}
      </nav>

      <div role="tabpanel">
        {tab === 'diagnostico' && <DiagnosticoTab data={data} />}
        {tab === 'desglose' && <DesgloseTab data={data} />}
        {tab === 'ingresos' && <IngresosDeudaTab data={data} />}
        {tab === 'simulador' && <SimuladorTab data={data} />}
        {tab === 'programas' && <ProgramasPersonalTab data={data} />}
      </div>
    </div>
  );
}
