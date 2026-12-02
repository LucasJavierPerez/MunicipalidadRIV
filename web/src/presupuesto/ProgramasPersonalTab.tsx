import { memo, useCallback, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  HardHat,
  Lock,
  RotateCcw,
  Search,
  ShieldAlert,
  Users,
} from 'lucide-react';
import type { PresupuestoData } from '../types/presupuesto';
import { fmtM, fmtNum, fmtPct, normalizeText } from './formatters';
import {
  ACCIONES,
  ACCIONES_ORDEN,
  APROVECHAMIENTO_MAX,
  APROVECHAMIENTO_MIN,
  CAPACIDAD_OPERATIVA_MIN,
  CAPACIDAD_TENSA_MIN,
  CRITICIDAD_LABEL,
  CRITICIDAD_ORDEN,
  ESTADO_LABEL,
  LOCK_LABEL,
  PRESETS,
  accionDe,
  buildCsvMatrix,
  buildMarkdownPlan,
  buildPresetAcciones,
  computeEscenario,
  costosObraDesdeData,
  detectPreset,
  efectoPrograma,
  isLocked,
  type AccionPrograma,
  type AccionesMap,
  type Criticidad,
  type EstadoCapacidad,
  type Programa,
  type ResultadoEscenario,
} from './programasEngine';
import { Callout, Card, Kpi, Pill, ProgressBar, SectionTitle, type Tone } from './ui';

/* ------------------------------ helpers ------------------------------ */

/** "$1.234 M" for big amounts, one decimal under $10 M so small programs do not show "$0 M". */
const fmtMA = (pesos: number): string => fmtM(pesos, Math.abs(pesos) < 10e6 && pesos !== 0 ? 1 : 0);

const CRIT_TONE: Record<Criticidad, Tone> = {
  discrecional: 'amber',
  gestion: 'slate',
  operativo: 'sky',
  esencial: 'emerald',
  financiero: 'slate',
};

const ESTADO_TONE: Record<EstadoCapacidad, Tone> = { operativa: 'emerald', tensa: 'amber', comprometida: 'rose' };
const ESTADO_BAR: Record<EstadoCapacidad, string> = {
  operativa: 'bg-emerald-400',
  tensa: 'bg-amber-400',
  comprometida: 'bg-rose-400',
};
const ESTADO_TEXT: Record<EstadoCapacidad, string> = {
  operativa: 'text-emerald-400',
  tensa: 'text-amber-400',
  comprometida: 'text-rose-400',
};

const ACCION_ACTIVE: Record<AccionPrograma, string> = {
  mantener: 'bg-slate-600/40 text-slate-100 border-slate-400/50',
  eficiencia: 'bg-sky-400/15 text-sky-300 border-sky-400/50',
  fusionar: 'bg-amber-400/15 text-amber-300 border-amber-400/50',
  cerrar: 'bg-rose-400/15 text-rose-300 border-rose-400/50',
};

type SortKey = 'modificado' | 'personal' | 'pct_personal' | 'temporario' | 'ahorro';
const SORTS: Array<{ id: SortKey; label: string }> = [
  { id: 'modificado', label: 'Presupuesto vigente' },
  { id: 'personal', label: 'Personal total' },
  { id: 'pct_personal', label: '% Personal' },
  { id: 'temporario', label: 'Personal temporario' },
  { id: 'ahorro', label: 'Ahorro generado' },
];

const PAGE = 40;

function downloadText(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
}

/* ------------------------------ composition bar ------------------------------ */

const SEGMENTS = [
  { key: 'perm', label: 'Planta Permanente', bar: 'bg-sky-400', dot: 'bg-sky-400', text: 'text-sky-300' },
  { key: 'temp', label: 'Temporario / Contratado', bar: 'bg-amber-400', dot: 'bg-amber-400', text: 'text-amber-300' },
  { key: 'oper', label: 'Operativo / Servicios', bar: 'bg-violet-400', dot: 'bg-violet-400', text: 'text-violet-300' },
  { key: 'cap', label: 'Capital / Obra', bar: 'bg-emerald-400', dot: 'bg-emerald-400', text: 'text-emerald-300' },
  { key: 'deu', label: 'Deuda / Figurativos', bar: 'bg-slate-500', dot: 'bg-slate-500', text: 'text-slate-300' },
] as const;

function CompositionBar({ p }: { p: Programa }) {
  const vals: Record<(typeof SEGMENTS)[number]['key'], number> = {
    perm: p.personal_permanente_mod,
    temp: p.personal_temporario_mod,
    oper: p.operativo_mod,
    cap: p.capital_mod,
    deu: p.deuda_y_figurativos_mod,
  };
  const total = Object.values(vals).reduce((a, b) => a + Math.max(0, b), 0);
  const shown = SEGMENTS.filter((s) => vals[s.key] > 0);
  return (
    <div>
      <div
        className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-800"
        role="img"
        aria-label={`Composición del gasto: ${shown.map((s) => `${s.label} ${fmtMA(vals[s.key])}`).join(', ')}`}
      >
        {total > 0 &&
          shown.map((s) => (
            <div key={s.key} className={s.bar} style={{ width: `${(vals[s.key] / total) * 100}%` }} />
          ))}
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[13px] font-mono-num">
        {shown.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1.5 text-slate-300">
            <span className={`h-2 w-2 rounded-sm ${s.dot}`} />
            <span className="text-slate-400">{s.label}</span>
            <span className={`font-medium ${s.text}`}>{fmtMA(vals[s.key])}</span>
          </span>
        ))}
        {shown.length === 0 && <span className="text-slate-400">Sin crédito vigente</span>}
      </div>
    </div>
  );
}

/* ------------------------------ program row ------------------------------ */

const ProgramaRow = memo(function ProgramaRow({
  p,
  accion,
  aprovechamientoPct,
  onChange,
}: {
  p: Programa;
  accion: AccionPrograma;
  aprovechamientoPct: number;
  onChange: (code: string, a: AccionPrograma) => void;
}) {
  const locked = isLocked(p);
  const e = efectoPrograma(p, accion);
  const ahorroPlanta = e.permanenteAlPool * (aprovechamientoPct / 100);
  const ahorro = e.ahorroDirecto + ahorroPlanta;
  const modified = accion !== 'mantener';
  const warn = !locked && (accion === 'fusionar' || accion === 'cerrar') && (p.criticidad === 'esencial' || p.criticidad === 'operativo');
  const warnTone = p.criticidad === 'esencial' ? 'rose' : 'amber';

  return (
    <article
      className={`rounded-xl border bg-[#111824] p-4 ${
        modified ? 'border-sky-400/40' : 'border-slate-700/80'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-code text-[13px] text-slate-300">{p.code}</span>
            <Pill tone={CRIT_TONE[p.criticidad]}>{CRITICIDAD_LABEL[p.criticidad]}</Pill>
            <Pill tone="slate">{p.funcion_grupo}</Pill>
          </div>
          <h4 className="mt-1.5 text-[15px] font-semibold leading-snug text-slate-100">{p.name}</h4>
          <p className="mt-0.5 text-[13px] leading-snug text-slate-300">
            {p.area_name}
            {p.subarea_name && p.subarea_name !== p.area_name ? ` · ${p.subarea_name}` : ''}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <div className="font-mono-num text-lg font-semibold text-slate-100">{fmtMA(p.modificado)}</div>
          <div className="text-xs text-slate-400">
            vigente · <span className="font-mono-num">{fmtPct(p.pct_personal, 0)}</span> personal
          </div>
        </div>
      </div>

      <div className="mt-3">
        <CompositionBar p={p} />
      </div>

      {p.top_partidas.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Partidas con mayor ejecución">
          {p.top_partidas.slice(0, 3).map((t, i) => (
            <span
              key={`${t.code}-${i}`}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-700/80 bg-slate-800/40 px-2 py-0.5 text-xs text-slate-300"
              title={`${t.code} · ${t.name} · ejecutado 3T ${fmtM(t.ejecutado, 1)}`}
            >
              <span className="max-w-[210px] truncate">{t.name.toLowerCase()}</span>
              <span className="font-mono-num text-slate-100">{fmtMA(t.ejecutado)}</span>
            </span>
          ))}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-3">
        {locked ? (
          <div className="inline-flex items-center gap-2 text-[13px] text-slate-300">
            <Lock className="h-3.5 w-3.5 text-slate-400" />
            {LOCK_LABEL}
          </div>
        ) : (
          <div role="radiogroup" aria-label={`Acción para ${p.name}`} className="inline-flex gap-1 rounded-lg bg-[#0b0f14] p-1">
            {ACCIONES_ORDEN.map((a) => {
              const active = a === accion;
              return (
                <button
                  key={a}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  title={ACCIONES[a].descripcion}
                  onClick={() => onChange(p.code, a)}
                  className={`rounded-md border px-2.5 py-1 text-[13px] font-medium transition-colors ${
                    active
                      ? ACCION_ACTIVE[a]
                      : 'border-transparent text-slate-300 hover:bg-slate-800/60 hover:text-slate-100'
                  }`}
                >
                  {ACCIONES[a].label}
                </button>
              );
            })}
          </div>
        )}
        {modified && (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 font-mono-num text-[13px]">
            <span className="text-slate-300">
              Ahorro anual <span className="font-semibold text-emerald-400">{ahorro > 0 ? `-${fmtMA(ahorro)}` : '$0 M'}</span>
            </span>
            {e.permanenteAlPool > 0 && (
              <span className="text-slate-300">
                Planta al Pool <span className="font-semibold text-sky-300">{fmtMA(e.permanenteAlPool)}</span>
              </span>
            )}
            <span className="text-slate-300">
              Capacidad <span className="font-semibold text-slate-100">{fmtPct(e.capacidad * 100, 0)}</span>
            </span>
          </div>
        )}
      </div>

      {modified && (e.ahorroOperativo > 0 || e.ahorroTemporario > 0) && (
        <p className="mt-1.5 text-xs text-slate-400 font-mono-num">
          Operativo {fmtMA(e.ahorroOperativo)} + temporarios {fmtMA(e.ahorroTemporario)}
          {ahorroPlanta > 0 ? ` + planta aprovechada ${fmtMA(ahorroPlanta)}` : ''}
        </p>
      )}

      {warn && (
        <Callout tone={warnTone} icon={<AlertTriangle className="h-4 w-4" />} className="mt-3">
          <strong className="text-slate-100">
            {accion === 'cerrar' ? 'Cierre' : 'Fusión'} de un servicio {p.criticidad === 'esencial' ? 'esencial' : 'operativo'}:
          </strong>{' '}
          {p.impacto_cierre}
        </Callout>
      )}
    </article>
  );
});

/* ------------------------------ main ------------------------------ */

export default function ProgramasPersonalTab({ data }: { data: PresupuestoData }) {
  const programas = data.programas_operativos;
  const costos = useMemo(() => costosObraDesdeData(data), [data]);

  const [acciones, setAcciones] = useState<AccionesMap>({});
  const [aprov, setAprov] = useState(0);
  const [query, setQuery] = useState('');
  const [crit, setCrit] = useState<Criticidad | 'todos'>('todos');
  const [soloPersonal, setSoloPersonal] = useState(false);
  const [soloModificados, setSoloModificados] = useState(false);
  const [funcion, setFuncion] = useState('todas');
  const [sort, setSort] = useState<SortKey>('modificado');
  const [visible, setVisible] = useState(PAGE);
  const [copied, setCopied] = useState<'idle' | 'ok' | 'error'>('idle');

  const r: ResultadoEscenario = useMemo(
    () => computeEscenario(programas, acciones, aprov, costos),
    [programas, acciones, aprov, costos],
  );
  const preset = useMemo(() => detectPreset(acciones, programas), [acciones, programas]);
  const presetNombre = preset ? (PRESETS.find((x) => x.id === preset)?.nombre ?? null) : null;

  const totales = useMemo(
    () => ({
      modificado: programas.reduce((a, p) => a + p.modificado, 0),
      personal: programas.reduce((a, p) => a + p.personal_mod, 0),
    }),
    [programas],
  );

  const conteoCrit = useMemo(() => {
    const c: Record<string, number> = { todos: programas.length };
    for (const p of programas) c[p.criticidad] = (c[p.criticidad] ?? 0) + 1;
    return c;
  }, [programas]);

  const funciones = useMemo(
    () => [...new Set(programas.map((p) => p.funcion_grupo))].sort((a, b) => a.localeCompare(b, 'es')),
    [programas],
  );

  const indexado = useMemo(
    () =>
      programas.map((p) => ({
        p,
        haystack: normalizeText(`${p.code} ${p.name} ${p.area_name} ${p.subarea_name} ${p.finalidad}`),
      })),
    [programas],
  );

  const filtrados = useMemo(() => {
    const q = normalizeText(query.trim());
    const out = indexado
      .filter(({ p, haystack }) => {
        if (crit !== 'todos' && p.criticidad !== crit) return false;
        if (funcion !== 'todas' && p.funcion_grupo !== funcion) return false;
        if (soloPersonal && p.pct_personal <= 70) return false;
        if (soloModificados && accionDe(acciones, p) === 'mantener') return false;
        if (q && !haystack.includes(q)) return false;
        return true;
      })
      .map(({ p }) => p);
    const key = (p: Programa): number => {
      switch (sort) {
        case 'personal':
          return p.personal_mod;
        case 'pct_personal':
          return p.pct_personal;
        case 'temporario':
          return p.personal_temporario_mod;
        case 'ahorro': {
          const e = r.efectos[p.code];
          return e ? e.ahorroDirecto + e.permanenteAlPool * (aprov / 100) : 0;
        }
        default:
          return p.modificado;
      }
    };
    return out.sort((a, b) => key(b) - key(a) || b.modificado - a.modificado);
  }, [indexado, crit, funcion, soloPersonal, soloModificados, query, sort, acciones, r.efectos, aprov]);

  const filtradosEditables = useMemo(() => filtrados.filter((p) => !isLocked(p)), [filtrados]);

  const resetVisible = () => setVisible(PAGE);

  const setAccion = useCallback((code: string, a: AccionPrograma) => {
    setAcciones((prev) => {
      const next = { ...prev };
      if (a === 'mantener') delete next[code];
      else next[code] = a;
      return next;
    });
  }, []);

  const aplicarFiltrados = (a: AccionPrograma) => {
    setAcciones((prev) => {
      const next = { ...prev };
      for (const p of filtradosEditables) {
        if (a === 'mantener') delete next[p.code];
        else next[p.code] = a;
      }
      return next;
    });
  };

  const aplicarPreset = (id: (typeof PRESETS)[number]['id']) => {
    setAcciones(buildPresetAcciones(id, programas));
  };

  const handleCopy = async () => {
    const ok = await copyText(buildMarkdownPlan(programas, acciones, r, presetNombre, costos));
    setCopied(ok ? 'ok' : 'error');
    setTimeout(() => setCopied('idle'), 2200);
  };
  const handleCsv = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    downloadText(`matriz-programas-personal-${stamp}.csv`, buildCsvMatrix(programas, acciones), 'text/csv;charset=utf-8');
  };

  const funcionesOrden = useMemo(() => [...r.funciones].sort((a, b) => b.presupuesto - a.presupuesto), [r.funciones]);
  const alertasPrograma = r.alertas.filter((a) => a.tipo === 'programa');
  const alertasFuncion = r.alertas.filter((a) => a.tipo === 'funcion');
  const ahorroPct = r.presupuestoBase > 0 ? (r.ahorroTotal / r.presupuestoBase) * 100 : 0;

  return (
    <div className="space-y-5">
      <Callout tone="sky" icon={<Users className="h-4 w-4" />}>
        <strong className="text-slate-100">Personal y programas van juntos.</strong> Cerrar o fusionar un programa ahorra su gasto
        operativo y su personal temporario; la planta permanente no se despide: pasa a un pool reasignable y solo cuenta como ahorro
        el porcentaje que vos declares (retiros o sustitución de contratos). Recortar servicios esenciales baja la capacidad operativa real.
        Base: {programas.length} programas · <span className="font-mono-num">{fmtM(totales.modificado)}</span> vigente ·{' '}
        <span className="font-mono-num">{fmtM(totales.personal)}</span> en personal.
      </Callout>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start">
        {/* ------------------------------ left: matrix ------------------------------ */}
        <div className="min-w-0 space-y-4">
          <Card>
            <SectionTitle
              title="Escenarios con un clic"
              subtitle="Cada escenario reemplaza las acciones actuales. Después podés ajustar programa por programa."
              right={
                <button
                  type="button"
                  onClick={() => setAcciones({})}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 px-2.5 py-1.5 text-[13px] text-slate-300 hover:bg-slate-800/60 hover:text-slate-100"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Restablecer
                </button>
              }
            />
            <div className="grid gap-2 px-4 pb-4 sm:grid-cols-2 sm:px-5 xl:grid-cols-4">
              {PRESETS.map((pr) => {
                const active = preset === pr.id;
                const tone: Record<string, string> = {
                  slate: 'border-slate-400/50 bg-slate-700/30',
                  emerald: 'border-emerald-400/50 bg-emerald-400/10',
                  sky: 'border-sky-400/50 bg-sky-400/10',
                  rose: 'border-rose-400/50 bg-rose-400/10',
                };
                return (
                  <button
                    key={pr.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => aplicarPreset(pr.id)}
                    className={`flex flex-col items-start justify-start rounded-lg border p-3 text-left transition-colors ${
                      active ? tone[pr.tone] : 'border-slate-700/80 hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-[14px] font-semibold text-slate-100">
                      {pr.tone === 'rose' && <ShieldAlert className="h-4 w-4 text-rose-400" />}
                      {pr.nombre}
                    </div>
                    <p className="mt-1 text-[13px] leading-snug text-slate-300">{pr.descripcion}</p>
                  </button>
                );
              })}
            </div>
          </Card>

          <Card className="p-4 sm:p-5">
            <div className="flex flex-col gap-3">
              <label className="relative block">
                <span className="sr-only">Buscar programa</span>
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    resetVisible();
                  }}
                  placeholder="Buscar por código, programa, secretaría, subsecretaría o finalidad…"
                  className="w-full rounded-lg border border-slate-700 bg-[#0b0f14] py-2 pl-9 pr-3 text-[15px] text-slate-100 placeholder:text-slate-400 focus:border-sky-400/60 focus:outline-none"
                />
              </label>

              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar por criticidad">
                {(['todos', ...CRITICIDAD_ORDEN] as const).map((c) => {
                  const active = crit === c;
                  return (
                    <button
                      key={c}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setCrit(c);
                        resetVisible();
                      }}
                      className={`rounded-full border px-3 py-1 text-[13px] font-medium transition-colors ${
                        active
                          ? 'border-sky-400/50 bg-sky-400/15 text-sky-300'
                          : 'border-slate-700/80 text-slate-300 hover:bg-slate-800/60 hover:text-slate-100'
                      }`}
                    >
                      {c === 'todos' ? 'Todos' : CRITICIDAD_LABEL[c]} ({conteoCrit[c] ?? 0})
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] text-slate-300">
                <label className="inline-flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={soloPersonal}
                    onChange={(e) => {
                      setSoloPersonal(e.target.checked);
                      resetVisible();
                    }}
                    className="h-4 w-4 accent-sky-400"
                  />
                  Solo &gt;70% en Personal
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={soloModificados}
                    onChange={(e) => {
                      setSoloModificados(e.target.checked);
                      resetVisible();
                    }}
                    className="h-4 w-4 accent-sky-400"
                  />
                  Solo modificados
                </label>
                <label className="inline-flex items-center gap-2">
                  <span className="text-slate-400">Función</span>
                  <select
                    value={funcion}
                    onChange={(e) => {
                      setFuncion(e.target.value);
                      resetVisible();
                    }}
                    className="rounded-lg border border-slate-700 bg-[#0b0f14] px-2 py-1 text-[13px] text-slate-100 focus:border-sky-400/60 focus:outline-none"
                  >
                    <option value="todas">Todas</option>
                    {funciones.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="inline-flex items-center gap-2 sm:ml-auto">
                  <span className="text-slate-400">Ordenar por</span>
                  <select
                    value={sort}
                    onChange={(e) => setSort(e.target.value as SortKey)}
                    className="rounded-lg border border-slate-700 bg-[#0b0f14] px-2 py-1 text-[13px] text-slate-100 focus:border-sky-400/60 focus:outline-none"
                  >
                    {SORTS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2 border-t border-slate-800/80 pt-3">
                <span className="text-[13px] text-slate-300">
                  Aplicar a los <strong className="font-mono-num text-slate-100">{filtradosEditables.length}</strong> filtrados:
                </span>
                {ACCIONES_ORDEN.map((a) => (
                  <button
                    key={a}
                    type="button"
                    disabled={filtradosEditables.length === 0}
                    onClick={() => aplicarFiltrados(a)}
                    title={ACCIONES[a].descripcion}
                    className="rounded-md border border-slate-700/80 px-2.5 py-1 text-[13px] font-medium text-slate-200 transition-colors hover:bg-slate-800/60 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {ACCIONES[a].label}
                  </button>
                ))}
                <span className="ml-auto text-[13px] text-slate-400 font-mono-num">
                  {filtrados.length} de {programas.length} programas
                </span>
              </div>
            </div>
          </Card>

          <div className="space-y-3">
            {filtrados.slice(0, visible).map((p) => (
              <ProgramaRow
                key={p.code}
                p={p}
                accion={accionDe(acciones, p)}
                aprovechamientoPct={aprov}
                onChange={setAccion}
              />
            ))}
            {filtrados.length === 0 && (
              <Card className="px-5 py-10 text-center text-[15px] text-slate-300">
                Ningún programa coincide con los filtros.
              </Card>
            )}
            {filtrados.length > visible && (
              <button
                type="button"
                onClick={() => setVisible((v) => v + PAGE)}
                className="w-full rounded-xl border border-slate-700/80 bg-[#111824] py-2.5 text-[15px] font-medium text-sky-300 hover:bg-slate-800/50"
              >
                Mostrar {Math.min(PAGE, filtrados.length - visible)} más ({filtrados.length - visible} restantes)
              </button>
            )}
          </div>
        </div>

        {/* ------------------------------ right: sticky impact ------------------------------ */}
        <aside className="space-y-4 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto lg:pr-1" aria-label="Impacto fiscal y capacidad operativa">
          <Kpi
            label="Ahorro total anual proyectado"
            tone="emerald"
            value={r.ahorroTotal > 0 ? `-${fmtM(r.ahorroTotal)}` : '$0 M'}
            sub={
              <>
                {fmtPct(ahorroPct, 2)} del presupuesto vigente · {r.modificados} de {programas.length} programas modificados
                {preset ? ` · ${presetNombre}` : ''}
              </>
            }
            footer={
              <div className="mt-1 space-y-1.5 border-t border-slate-800/80 pt-3 text-[13px]">
                {[
                  ['Gasto operativo / servicios / transferencias', r.ahorroOperativo],
                  ['Personal temporario / contratado vinculado', r.ahorroTemporario],
                  [`Aprovechamiento de planta liberada (${fmtNum(r.aprovechamientoPct, 0)}%)`, r.ahorroPlanta],
                ].map(([label, v]) => (
                  <div key={label as string} className="flex items-baseline justify-between gap-3">
                    <span className="text-slate-300">{label}</span>
                    <span className="font-mono-num font-medium text-slate-100">{fmtMA(v as number)}</span>
                  </div>
                ))}
                <div className="flex items-start gap-2 pt-2 text-slate-300">
                  <HardHat className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  <span>
                    Equivale a <strong className="font-mono-num text-emerald-300">{fmtNum(r.cuadrasPavimento, 1)}</strong> cuadras de
                    pavimento ({fmtM(costos.pavimento)}) o{' '}
                    <strong className="font-mono-num text-emerald-300">{fmtNum(r.cuadrasAguaCloacas, 1)}</strong> cuadras de agua/cloacas
                    ({fmtM(costos.cloacasAgua)}).
                  </span>
                </div>
              </div>
            }
          />

          <Card className="p-4">
            <label htmlFor="aprov-planta" className="text-[14px] font-medium leading-snug text-slate-100">
              Aprovechamiento de Planta Permanente liberada (sustitución de contratos / retiros)
            </label>
            <div className="mt-2 flex items-center gap-3">
              <input
                id="aprov-planta"
                type="range"
                min={APROVECHAMIENTO_MIN}
                max={APROVECHAMIENTO_MAX}
                step={5}
                value={aprov}
                onChange={(e) => setAprov(Number(e.target.value))}
                className="h-1.5 flex-1 cursor-pointer accent-sky-400"
              />
              <span className="w-12 text-right font-mono-num text-[15px] font-semibold text-sky-300">{aprov}%</span>
            </div>
            <div className="mt-1 flex justify-between text-xs text-slate-400 font-mono-num">
              <span>{APROVECHAMIENTO_MIN}%</span>
              <span>{APROVECHAMIENTO_MAX}%</span>
            </div>
            <p className="mt-2 text-[13px] leading-relaxed text-slate-300">
              {aprov === 0
                ? 'Conservador: se reubica el 100% de la planta liberada y no se cuenta ahorro salarial extra.'
                : `Se cuenta el ${aprov}% de la planta liberada como ahorro neto por desgaste natural o reemplazo de contratos en áreas esenciales: ${fmtMA(r.ahorroPlanta)}/año.`}
            </p>
          </Card>

          <Card className="p-4">
            <div className="flex items-center gap-2 text-[15px] font-semibold text-slate-100">
              <Users className="h-4 w-4 text-sky-400" /> Pool de Planta Permanente Reasignable
            </div>
            <div className="mt-2 font-mono-num text-2xl font-semibold text-sky-300">{fmtM(r.poolPlanta)}<span className="ml-1 text-[13px] font-normal text-slate-300">/ año</span></div>
            <p className="mt-1 text-[13px] leading-relaxed text-slate-300">
              {r.poolPlanta > 0 ? (
                <>
                  Equivale al <strong className="font-mono-num text-slate-100">{fmtPct(r.poolPctTemporarioEsencial, 0)}</strong> del personal
                  temporario actual en áreas esenciales (Salud, Obras y Seguridad: {fmtM(r.temporarioEsencialActual)}). Es personal que se
                  puede reubicar donde hoy se contrata gente temporaria.
                </>
              ) : (
                'Sin programas fusionados o cerrados: no hay planta liberada para reasignar.'
              )}
            </p>
          </Card>

          <Card className="p-4">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-[15px] font-semibold text-slate-100">Semáforo de capacidad operativa</h3>
              <span className="text-[13px] text-slate-300">
                Global <strong className="font-mono-num text-slate-100">{fmtPct(r.capacidadGlobalPct, 0)}</strong>
              </span>
            </div>
            <ul className="mt-3 space-y-3">
              {funcionesOrden.map((f) => (
                <li key={f.funcion}>
                  <div className="flex items-center justify-between gap-2 text-[13px]">
                    <span className="min-w-0 truncate text-slate-100" title={f.funcion}>
                      {f.funcion}
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      <span className={`font-mono-num font-semibold ${ESTADO_TEXT[f.estado]}`}>{fmtPct(f.capacidadPct, 0)}</span>
                      <Pill tone={ESTADO_TONE[f.estado]}>{ESTADO_LABEL[f.estado]}</Pill>
                    </span>
                  </div>
                  <div className="mt-1">
                    <div className="relative h-2 w-full overflow-hidden rounded-full bg-slate-800">
                      <div className={`h-full rounded-full ${ESTADO_BAR[f.estado]}`} style={{ width: `${Math.max(0, Math.min(100, f.capacidadPct))}%` }} />
                      <div className="absolute inset-y-0 w-px bg-slate-200/60" style={{ left: `${CAPACIDAD_OPERATIVA_MIN}%` }} />
                      <div className="absolute inset-y-0 w-px bg-slate-200/30" style={{ left: `${CAPACIDAD_TENSA_MIN}%` }} />
                    </div>
                  </div>
                  <div className="mt-0.5 text-xs text-slate-400 font-mono-num">
                    {f.modificados}/{f.programas} programas modificados · {fmtM(f.presupuesto)}
                  </div>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-slate-400">
              ≥{CAPACIDAD_OPERATIVA_MIN}% Operativa · {CAPACIDAD_TENSA_MIN}–{CAPACIDAD_OPERATIVA_MIN - 1}% Tensa · &lt;{CAPACIDAD_TENSA_MIN}% Comprometida.
              Promedio ponderado por presupuesto. Excluye Deuda y Tesoro.
            </p>
          </Card>

          <Card className={`p-4 ${r.alertas.length > 0 ? 'border-rose-400/40' : ''}`}>
            <div className="flex items-center gap-2 text-[15px] font-semibold text-slate-100">
              <ShieldAlert className={`h-4 w-4 ${r.alertas.length > 0 ? 'text-rose-400' : 'text-emerald-400'}`} />
              Alertas de servicio comprometido
              {r.alertas.length > 0 && <Pill tone="rose">{r.alertas.length}</Pill>}
            </div>
            {r.alertas.length === 0 ? (
              <p className="mt-2 text-[13px] leading-relaxed text-slate-300">
                Ningún programa esencial está fusionado o cerrado y ninguna función esencial cae por debajo de {CAPACIDAD_OPERATIVA_MIN}%.
              </p>
            ) : (
              <ul className="mt-3 max-h-80 space-y-2.5 overflow-y-auto pr-1">
                {[...alertasFuncion, ...alertasPrograma].map((a, i) => (
                  <li key={`${a.tipo}-${a.code ?? a.funcion}-${i}`} className="rounded-lg border border-rose-400/30 bg-rose-400/5 px-3 py-2">
                    <div className="text-[13px] font-semibold leading-snug text-rose-300">{a.titulo}</div>
                    <div className="mt-0.5 text-xs text-slate-400">{a.funcion}</div>
                    <p className="mt-1 text-[13px] leading-snug text-slate-300">{a.detalle}</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="p-4">
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-sky-400/40 bg-sky-400/10 px-3 py-2 text-[14px] font-medium text-sky-300 hover:bg-sky-400/20"
              >
                {copied === 'ok' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied === 'ok' ? 'Copiado' : copied === 'error' ? 'No se pudo copiar' : 'Copiar plan en Markdown'}
              </button>
              <button
                type="button"
                onClick={handleCsv}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700/80 px-3 py-2 text-[14px] font-medium text-slate-100 hover:bg-slate-800/60"
              >
                <Download className="h-4 w-4" /> Exportar matriz CSV
              </button>
            </div>
          </Card>
        </aside>
      </div>
    </div>
  );
}
