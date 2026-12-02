import { Suspense, lazy, useEffect, useState } from 'react';
import { BarChart3, Map, Network, ArrowRight, Building2, ShieldCheck, ExternalLink } from 'lucide-react';

const PresupuestoApp = lazy(() => import('./presupuesto/PresupuestoApp'));
const MapaApp = lazy(() => import('./mapa/MapaApp'));
const GrafoApp = lazy(() => import('./grafo/GrafoApp'));

type RouteView = 'home' | 'presupuesto' | 'mapa' | 'grafo';

function parseHash(): RouteView {
  const h = window.location.hash.replace(/^#\/?/, '').split('?')[0].toLowerCase();
  if (h === 'presupuesto') return 'presupuesto';
  if (h === 'mapa') return 'mapa';
  if (h === 'grafo') return 'grafo';
  return 'home';
}

export default function App() {
  const [route, setRoute] = useState<RouteView>(parseHash);

  useEffect(() => {
    const onHash = () => setRoute(parseHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const navigate = (next: RouteView) => {
    window.location.hash = next === 'home' ? '#/' : `#/${next}`;
    setRoute(next);
  };

  if (route === 'home') {
    return (
      <div className="min-h-screen bg-[#0b0f14] text-slate-100 flex flex-col">
        {/* Subtle grid background */}
        <div
          className="fixed inset-0 pointer-events-none opacity-[0.04]"
          style={{
            backgroundImage:
              'linear-gradient(to right, #94a3b8 1px, transparent 1px), linear-gradient(to bottom, #94a3b8 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />

        <header className="relative z-10 border-b border-slate-800/80 bg-[#0b0f14]/90 backdrop-blur">
          <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-400/30 flex items-center justify-center">
                <Building2 className="w-4 h-4 text-sky-400" />
              </div>
              <div>
                <div className="text-base font-semibold tracking-tight text-white">
                  Río Cuarto · Proyecto de Gobierno
                </div>
                <div className="text-[13px] text-slate-300">
                  Plataforma de Análisis Fiscal y Cartografía Territorial
                </div>
              </div>
            </div>
            <div className="hidden sm:flex items-center gap-2 text-[13px] text-slate-300 font-mono-num">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>Datos oficiales 2026 · SIG Municipal · IDECOR</span>
            </div>
          </div>
        </header>

        <main className="relative z-10 flex-1 max-w-6xl w-full mx-auto px-6 py-14 flex flex-col justify-center">
          <div className="max-w-2xl mb-12">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-900 border border-slate-800 text-[13px] text-sky-300 mb-5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              Tres módulos independientes · Basados en fuentes primarias verificadas
            </div>
            <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-white leading-[1.1] mb-4">
              Diagnóstico real para una municipalidad autosuficiente.
            </h1>
            <p className="text-slate-300 text-base sm:text-lg leading-relaxed">
              Elegí el módulo de trabajo. Cada herramienta funciona de forma autónoma: auditoría y simulación del presupuesto municipal, cartografía interactiva de infraestructura y problemáticas barriales, y un grafo navegable con todas las notas y fuentes del proyecto.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Project 1: Presupuesto */}
            <button
              onClick={() => navigate('presupuesto')}
              className="group text-left rounded-2xl bg-[#111824] border border-slate-700/80 hover:border-sky-500/50 p-7 transition-all duration-200 hover:bg-[#131b26] flex flex-col justify-between shadow-lg shadow-black/30"
            >
              <div>
                <div className="flex items-center justify-between mb-6">
                  <div className="w-12 h-12 rounded-xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center">
                    <BarChart3 className="w-6 h-6 text-sky-400" />
                  </div>
                  <span className="text-xs font-mono-num px-2.5 py-1 rounded-md bg-slate-900 border border-slate-700/80 text-slate-200">
                    PROYECTO 01
                  </span>
                </div>
                <h2 className="text-2xl font-bold text-white mb-2.5 group-hover:text-sky-300 transition-colors">
                  Presupuesto Municipal 2026
                </h2>
                <p className="text-[15px] text-slate-300 leading-relaxed mb-6">
                  Desglose forense de los <span className="text-white font-mono-num">$236.829M</span> vigentes y ejecutados al 3° trimestre (22 jurisdicciones, programas, partidas y CAIF) + simulador interactivo de reasignación y autosuficiencia para financiar obras propias.
                </p>
                <div className="grid grid-cols-3 gap-3 pt-4 border-t border-slate-800/80 mb-6">
                  <div>
                    <div className="text-xs text-slate-400 uppercase tracking-wide">Vigente 2026</div>
                    <div className="text-[15px] font-mono-num font-semibold text-slate-200">$236.829M</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400 uppercase tracking-wide">Obra ejec. 9M</div>
                    <div className="text-[15px] font-mono-num font-semibold text-amber-400">3,4% ($5.463M)</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400 uppercase tracking-wide">Reconciliación</div>
                    <div className="text-[15px] font-mono-num font-semibold text-emerald-400">$0,00 diff</div>
                  </div>
                </div>
              </div>
              <div className="inline-flex items-center gap-2 text-sm font-semibold text-sky-400 group-hover:gap-3 transition-all">
                Abrir Análisis y Simulador Fiscal
                <ArrowRight className="w-4 h-4" />
              </div>
            </button>

            {/* Project 2: Mapa */}
            <button
              onClick={() => navigate('mapa')}
              className="group text-left rounded-2xl bg-[#111824] border border-slate-700/80 hover:border-emerald-500/50 p-7 transition-all duration-200 hover:bg-[#131b26] flex flex-col justify-between shadow-lg shadow-black/30"
            >
              <div>
                <div className="flex items-center justify-between mb-6">
                  <div className="w-12 h-12 rounded-xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center">
                    <Map className="w-6 h-6 text-emerald-400" />
                  </div>
                  <span className="text-xs font-mono-num px-2.5 py-1 rounded-md bg-slate-900 border border-slate-700/80 text-slate-200">
                    PROYECTO 02
                  </span>
                </div>
                <h2 className="text-2xl font-bold text-white mb-2.5 group-hover:text-emerald-300 transition-colors">
                  Mapa Interactivo de Río Cuarto
                </h2>
                <p className="text-[15px] text-slate-300 leading-relaxed mb-6">
                  Explorador cartográfico real por lentes temáticos sobre las <span className="text-white font-mono-num">63 vecinales</span> oficiales: 2.470 cuadras sin pavimentar, redes oficiales de agua, cloacas, gas y luminarias, salud, escuelas, espacios verdes, 9 comisarías y capa editable para relevar delincuencia, baches y falta de servicios.
                </p>
                <div className="grid grid-cols-3 gap-3 pt-4 border-t border-slate-800/80 mb-6">
                  <div>
                    <div className="text-xs text-slate-400 uppercase tracking-wide">Vecinales</div>
                    <div className="text-[15px] font-mono-num font-semibold text-slate-200">63 oficiales</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400 uppercase tracking-wide">Calles</div>
                    <div className="text-[15px] font-mono-num font-semibold text-amber-400">2.470 calles s/pav.</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400 uppercase tracking-wide">Redes oficiales</div>
                    <div className="text-[15px] font-mono-num font-semibold text-emerald-400">Agua · Cloacas · Gas · Luz</div>
                  </div>
                </div>
              </div>
              <div className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-400 group-hover:gap-3 transition-all">
                Abrir Mapa Cartográfico por Lentes
                <ArrowRight className="w-4 h-4" />
              </div>
            </button>

            {/* Project 3: Grafo de conocimiento */}
            <button
              onClick={() => navigate('grafo')}
              className="group text-left rounded-2xl bg-[#111824] border border-slate-700/80 hover:border-violet-500/50 p-7 transition-all duration-200 hover:bg-[#131b26] flex flex-col justify-between shadow-lg shadow-black/30"
            >
              <div>
                <div className="flex items-center justify-between mb-6">
                  <div className="w-12 h-12 rounded-xl bg-violet-500/15 border border-violet-400/30 flex items-center justify-center">
                    <Network className="w-6 h-6 text-violet-400" />
                  </div>
                  <span className="text-xs font-mono-num px-2.5 py-1 rounded-md bg-slate-900 border border-slate-700/80 text-slate-200">
                    PROYECTO 03
                  </span>
                </div>
                <h2 className="text-2xl font-bold text-white mb-2.5 group-hover:text-violet-300 transition-colors">
                  Grafo y Fuentes
                </h2>
                <p className="text-[15px] text-slate-300 leading-relaxed mb-6">
                  Grafo interactivo estilo Obsidian con las <span className="text-white font-mono-num">112 notas</span> de la base de conocimiento: plan de gobierno, hallazgos, presupuesto, fuentes oficiales y los 63 barrios. Buscá en todo el texto, leé cada nota y compartí un enlace directo.
                </p>
                <div className="grid grid-cols-3 gap-3 pt-4 border-t border-slate-800/80 mb-6">
                  <div>
                    <div className="text-xs text-slate-400 uppercase tracking-wide">Notas</div>
                    <div className="text-[15px] font-mono-num font-semibold text-slate-200">112</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400 uppercase tracking-wide">Enlaces</div>
                    <div className="text-[15px] font-mono-num font-semibold text-amber-400">637</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400 uppercase tracking-wide">Fuentes</div>
                    <div className="text-[15px] font-mono-num font-semibold text-violet-400">Oficiales</div>
                  </div>
                </div>
              </div>
              <div className="inline-flex items-center gap-2 text-sm font-semibold text-violet-400 group-hover:gap-3 transition-all">
                Explorar el Grafo de Conocimiento
                <ArrowRight className="w-4 h-4" />
              </div>
            </button>
          </div>
        </main>

        <footer className="relative z-10 border-t border-slate-800/70 py-5 px-6 text-[13px] text-slate-400">
          <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
            <span>Fuentes: Secretaría de Economía e Innovación de Río Cuarto (Ord. 307/25 y Ejecución 3T 2026) · SIG Municipal (mapas.riocuarto.gob.ar) · IDECOR Córdoba · OpenStreetMap.</span>
            <a
              href="https://economiariocuarto.gob.ar/transparencia/informacion-economica-financiera"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-slate-300 hover:text-white"
            >
              Portal Oficial <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </footer>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0b0f14] text-slate-100 flex flex-col">
      {/* Compact persistent top switcher bar so both projects remain cleanly separated */}
      <header className="sticky top-0 z-40 h-13 border-b border-slate-800/90 bg-[#0b0f14]/95 backdrop-blur px-4 flex items-center justify-between gap-3">
        <button
          onClick={() => navigate('home')}
          className="flex items-center gap-2.5 text-left hover:opacity-90 transition-opacity"
        >
          <div className="w-7 h-7 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center">
            <Building2 className="w-3.5 h-3.5 text-sky-400" />
          </div>
          <span className="text-[15px] font-semibold text-slate-100 hidden sm:inline">
            Río Cuarto
          </span>
        </button>

        <nav className="flex items-center gap-1 bg-[#111722] p-1 rounded-lg border border-slate-800">
          <button
            onClick={() => navigate('presupuesto')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[13px] font-medium transition-colors ${
              route === 'presupuesto'
                ? 'bg-sky-500/20 text-sky-300 border border-sky-500/35'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            Presupuesto y Simulador
          </button>
          <button
            onClick={() => navigate('mapa')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[13px] font-medium transition-colors ${
              route === 'mapa'
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Map className="w-3.5 h-3.5" />
            Mapa Territorial
          </button>
          <button
            onClick={() => navigate('grafo')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[13px] font-medium transition-colors ${
              route === 'grafo'
                ? 'bg-violet-500/20 text-violet-300 border border-violet-500/35'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Network className="w-3.5 h-3.5" />
            Grafo y Fuentes
          </button>
        </nav>

        <div className="text-xs font-mono-num text-slate-300 hidden md:block">
          {route === 'presupuesto'
            ? 'Ord. 307/25 · 3T 2026'
            : route === 'mapa'
              ? 'SIG Municipal + IDECOR · 63 Vecinales'
              : '112 notas · 637 enlaces'}
        </div>
      </header>

      <div className="flex-1 min-h-0">
        <Suspense
          fallback={
            <div className="h-[calc(100vh-3.25rem)] flex items-center justify-center text-[15px] text-slate-300 font-mono-num">
              Cargando módulo...
            </div>
          }
        >
          {route === 'presupuesto' ? <PresupuestoApp /> : route === 'mapa' ? <MapaApp /> : <GrafoApp />}
        </Suspense>
      </div>
    </div>
  );
}
