import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  Calculator,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  HardHat,
  Info,
  RotateCcw,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  XCircle,
} from 'lucide-react';
import type { PresupuestoData } from '../types/presupuesto';
import { fmtM, fmtMSigned, fmtNum, fmtPct, fmtPctSigned, fmtUnits } from './formatters';
import {
  CUADRAS_TIERRA_MAPA,
  PRESETS,
  buildInitialState,
  buildMarkdownSummary,
  buildPresetLevers,
  buildScenarioJson,
  computeScenario,
  computeTranslator,
  detectPreset,
  pluralUnidad,
  tierraBenchmark,
  type PresetId,
  type ScenarioState,
} from './simulador';
import { COLORS, Callout, Card, ChartTooltip, Kpi, Pill, ProgressBar, SectionTitle, type Tone } from './ui';

/* ---------------------------- small inputs ---------------------------- */

function RangeRow({
  label,
  code,
  hint,
  valueLabel,
  valueTone = 'slate',
  min,
  max,
  step = 1,
  value,
  onChange,
  description,
  suggested,
  onSuggest,
}: {
  label: string;
  code?: string;
  hint?: string;
  valueLabel: string;
  valueTone?: Tone;
  min: number;
  max: number;
  step?: number;
  value: number;
  onChange: (v: number) => void;
  description?: string;
  suggested?: number;
  onSuggest?: () => void;
}) {
  const tone: Record<Tone, string> = {
    slate: 'text-slate-300',
    sky: 'text-sky-400',
    emerald: 'text-emerald-400',
    amber: 'text-amber-400',
    rose: 'text-rose-400',
  };
  return (
    <div className="py-3 border-t border-slate-800/70 first:border-t-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[15px] text-slate-100 leading-snug">{label}</div>
          {code && <div className="font-mono-num text-xs text-slate-400">{code}</div>}
        </div>
        <div className={`font-mono-num text-[13px] text-right shrink-0 ${tone[valueTone]}`}>{valueLabel}</div>
      </div>
      <div className="mt-2 flex items-center gap-3">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          aria-label={label}
          className="flex-1 accent-sky-400 h-1.5 cursor-pointer"
        />
        <span className="font-mono-num text-[13px] text-slate-100 w-12 text-right">{fmtPctSigned(value, 0)}</span>
      </div>
      <div className="mt-1 flex items-center justify-between gap-2 text-xs text-slate-400 font-mono-num">
        <span>{min}%</span>
        {suggested !== undefined && onSuggest && (
          <button
            type="button"
            onClick={onSuggest}
            className="text-sky-400/80 hover:text-sky-300 underline-offset-2 hover:underline"
          >
            sugerido {fmtPctSigned(suggested, 0)}
          </button>
        )}
        <span>+{max}%</span>
      </div>
      {(description || hint) && <p className="mt-1 text-[15px] text-slate-300 leading-relaxed">{description ?? hint}</p>}
    </div>
  );
}

function CostInput({ value, onCommit }: { value: number; onCommit: (v: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? String(Number((value / 1e6).toFixed(2))).replace('.', ',');
  return (
    <div className="inline-flex items-center rounded-md border border-slate-700 bg-[#0b0f14] focus-within:border-sky-400/60 overflow-hidden">
      <span className="pl-2 text-xs text-slate-400 font-mono-num">$</span>
      <input
        inputMode="decimal"
        value={shown}
        onChange={(e) => {
          const txt = e.target.value;
          setDraft(txt);
          const n = Number(txt.replace(',', '.'));
          if (Number.isFinite(n) && n > 0) onCommit(n * 1e6);
        }}
        onBlur={() => setDraft(null)}
        aria-label="Costo unitario en millones de pesos"
        className="w-16 bg-transparent px-1 py-1 text-[13px] font-mono-num text-slate-100 text-right focus:outline-none"
      />
      <span className="pr-2 text-xs text-slate-400 font-mono-num">M</span>
    </div>
  );
}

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

/* ------------------------------ main ------------------------------ */

export default function SimuladorTab({ data }: { data: PresupuestoData }) {
  const sb = data.simulador_base;
  const [state, setState] = useState<ScenarioState>(() => buildInitialState(data));
  const [copied, setCopied] = useState<'idle' | 'ok' | 'error'>('idle');

  const preset = useMemo(() => detectPreset(data, state), [data, state]);
  const presetName = preset ? (PRESETS.find((p) => p.id === preset)?.nombre ?? null) : null;
  const r = useMemo(() => computeScenario(data, state), [data, state]);
  const translator = useMemo(() => computeTranslator(data, state, r.obraNueva), [data, state, r.obraNueva]);
  const bench = useMemo(() => tierraBenchmark(translator), [translator]);

  const applyPreset = (id: PresetId) => setState((s) => ({ ...s, ...buildPresetLevers(data, id) }));
  const setGasto = (id: string, v: number) => setState((s) => ({ ...s, gasto: { ...s.gasto, [id]: v } }));
  const patch = (p: Partial<ScenarioState>) => setState((s) => ({ ...s, ...p }));

  const weightSum = sb.costos_unitarios_obra.reduce((a, c) => a + Math.max(0, state.pesos[c.id] ?? 0), 0);
  const normalizeWeights = () =>
    setState((s) => {
      const total = sb.costos_unitarios_obra.reduce((a, c) => a + Math.max(0, s.pesos[c.id] ?? 0), 0);
      if (total <= 0) return s;
      const pesos: Record<string, number> = {};
      for (const c of sb.costos_unitarios_obra) pesos[c.id] = Math.round(((s.pesos[c.id] ?? 0) / total) * 100);
      return { ...s, pesos };
    });
  const resetAllocation = () => {
    const fresh = buildInitialState(data);
    setState((s) => ({ ...s, pesos: fresh.pesos, costos: fresh.costos }));
  };

  const handleCopy = async () => {
    const ok = await copyText(buildMarkdownSummary(data, state, r, translator, presetName));
    setCopied(ok ? 'ok' : 'error');
    setTimeout(() => setCopied('idle'), 2200);
  };
  const handleExport = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    downloadText(`escenario-rio-cuarto-${stamp}.json`, buildScenarioJson(data, state, r, translator, presetName), 'application/json');
  };

  const chartData = [
    { name: 'Gasto corriente', Actual: r.gastoCorrienteBase / 1e6, Simulado: r.gastoCorrienteSim / 1e6 },
    { name: 'Obra pública', Actual: r.obraBase / 1e6, Simulado: r.obraNueva / 1e6 },
  ];

  const fopTone: Tone = !r.blindarFop ? 'slate' : r.fopCumple ? 'emerald' : 'rose';

  return (
    <div className="space-y-5">
      {/* Presets */}
      <div>
        <div className="flex items-center gap-2 mb-2.5">
          <Sparkles className="w-4 h-4 text-sky-400" />
          <h3 className="text-[15px] font-semibold text-slate-100">Escenarios predefinidos</h3>
          <span className="text-[13px] text-slate-400">un clic aplica todas las palancas</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
          {PRESETS.map((p) => {
            const active = preset === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p.id)}
                aria-pressed={active}
                className={`text-left rounded-xl border p-3.5 transition-colors ${
                  active
                    ? 'border-sky-400/60 bg-sky-400/10'
                    : 'border-slate-700/80 bg-[#111824] hover:border-slate-600 hover:bg-slate-800/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-[15px] font-semibold leading-snug ${active ? 'text-sky-300' : 'text-slate-100'}`}>
                    {p.nombre}
                  </span>
                  {active && <Check className="w-4 h-4 text-sky-400 shrink-0" />}
                </div>
                <p className="text-[15px] text-slate-300 mt-1 leading-relaxed">{p.descripcion}</p>
              </button>
            );
          })}
        </div>
        {!preset && (
          <p className="text-[13px] text-amber-400/90 mt-2">Escenario personalizado: ajustaste palancas respecto de un predefinido.</p>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,480px)] gap-5 items-start">
        {/* ------------------------- LEFT ------------------------- */}
        <div className="space-y-5 min-w-0">
          <Card>
            <SectionTitle
              icon={<Calculator className="w-4 h-4" />}
              title="Palancas de gasto (8, no se superponen)"
              subtitle="Cada una actúa sobre una partida distinta del presupuesto vigente; el ahorro anual se calcula sobre su base anual."
              right={
                <div className="text-right">
                  <div className="text-xs uppercase tracking-wider text-slate-400">Ahorro total</div>
                  <div className={`font-mono-num text-[15px] font-semibold ${r.ahorroCorriente >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {fmtMSigned(r.ahorroCorriente)}/año
                  </div>
                </div>
              }
            />
            <div className="px-4 sm:px-5 pb-3">
              {sb.palancas_gasto.map((p) => {
                const item = r.gastoItems.find((g) => g.id === p.id)!;
                const tone: Tone = item.delta < 0 ? 'emerald' : item.delta > 0 ? 'rose' : 'slate';
                return (
                  <RangeRow
                    key={p.id}
                    label={p.nombre}
                    code={`${p.codigo} · base ${fmtM(p.base_anual)}/año`}
                    valueLabel={`${item.delta === 0 ? '$0 M' : fmtMSigned(item.delta)}/año`}
                    valueTone={tone}
                    min={p.min_pct}
                    max={p.max_pct}
                    value={state.gasto[p.id] ?? 0}
                    onChange={(v) => setGasto(p.id, v)}
                    description={p.descripcion}
                    suggested={p.sugerido_autosuficiencia_pct}
                    onSuggest={() => setGasto(p.id, p.sugerido_autosuficiencia_pct)}
                  />
                );
              })}
            </div>
          </Card>

          <Card>
            <SectionTitle
              icon={<Calculator className="w-4 h-4" />}
              title="Ingresos y regla fiscal"
              subtitle="Cobrabilidad y alícuota sobre tributarios propios; coparticipación como prueba de estrés."
              right={
                <div className="text-right">
                  <div className="text-xs uppercase tracking-wider text-slate-400">Δ ingresos</div>
                  <div className={`font-mono-num text-[15px] font-semibold ${r.deltaIngresosTotal >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {fmtMSigned(r.deltaIngresosTotal)}/año
                  </div>
                </div>
              }
            />
            <div className="px-4 sm:px-5 pb-3">
              <RangeRow
                label="Mejora de cobrabilidad / baja de morosidad"
                code={`sobre Tributarios Propios · base ${fmtM(sb.ingresos_propios_tributarios_vig)}`}
                valueLabel={`${fmtMSigned(r.deltaCobrabilidad)}/año`}
                valueTone={r.deltaCobrabilidad > 0 ? 'emerald' : 'slate'}
                min={0}
                max={20}
                value={state.cobrabilidad}
                onChange={(v) => patch({ cobrabilidad: v })}
                description="Se aplica sobre los tributarios propios ya ajustados por la alícuota de Comercio e Industria (sin doble conteo)."
              />
              <RangeRow
                label="Modificación Contribución Comercio e Industria"
                code={`base ${fmtM(sb.comercio_industria_vig)}/año`}
                valueLabel={`${fmtMSigned(r.deltaComercio)}/año`}
                valueTone={r.deltaComercio > 0 ? 'emerald' : r.deltaComercio < 0 ? 'rose' : 'slate'}
                min={-25}
                max={15}
                value={state.comercio}
                onChange={(v) => patch({ comercio: v })}
                description="Alivio comercial (negativo) reduce recaudación; un aumento la sube. Efecto lineal sobre la base vigente."
              />
              <RangeRow
                label="Stress test: Coparticipación"
                code={`base ${fmtM(sb.coparticipacion_vig)}/año`}
                valueLabel={`${fmtMSigned(r.deltaCopart)}/año`}
                valueTone={r.deltaCopart > 0 ? 'emerald' : r.deltaCopart < 0 ? 'rose' : 'slate'}
                min={-35}
                max={15}
                value={state.copart}
                onChange={(v) => patch({ copart: v })}
                description="Variación de los fondos coparticipados (recurso externo, no controlado por el Municipio)."
              />

              {/* FOP shield */}
              <div className={`mt-2 rounded-xl border p-3.5 ${fopTone === 'emerald' ? 'border-emerald-400/30 bg-emerald-400/5' : fopTone === 'rose' ? 'border-rose-400/30 bg-rose-400/5' : 'border-slate-700/80 bg-[#0b0f14]'}`}>
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={state.blindarFop}
                    onChange={(e) => patch({ blindarFop: e.target.checked })}
                    className="mt-0.5 w-4 h-4 accent-emerald-400 shrink-0"
                  />
                  <span className="text-[15px] text-slate-100 leading-snug">
                    Blindar 100% del F.O.P. ({fmtM(sb.fop_vigente)}) exclusivamente a Obra Pública real
                  </span>
                </label>
                <p className="mt-2 text-[15px] text-slate-300 leading-relaxed">
                  Hoy la obra real anualizada es {fmtM(r.obraBase)}: unos{' '}
                  <span className="font-mono-num text-amber-400">{fmtM(r.fopDesviado)}</span> del F.O.P. (
                  <span className="font-mono-num">max(0, FOP − obra anualizada)</span>) financian gasto corriente. El
                  blindaje <strong className="text-slate-100">no crea plata nueva</strong>: ese dinero sólo puede volver a
                  obra si se libera con recortes o más recaudación. Por eso, al activarlo, el excedente neto cubre{' '}
                  <em>primero</em> esa brecha antes de formar reserva fiscal, y se verifica que la obra proyectada sea ≥ F.O.P.
                </p>
              </div>

              <div className="pt-3">
                <RangeRow
                  label="Destino del excedente neto a obra pública"
                  code="resto = reserva fiscal / menor déficit"
                  valueLabel={`${fmtM(r.obraExtra)} a obra · ${fmtM(r.reservaFiscal)} reserva`}
                  valueTone="sky"
                  min={0}
                  max={100}
                  step={5}
                  value={state.destinoObra}
                  onChange={(v) => patch({ destinoObra: v })}
                  description="Por defecto el 100% del excedente que queda tras cerrar la brecha de caja va a obra. Bajalo para dejar colchón fiscal."
                />
              </div>
            </div>
          </Card>

          {/* Audit trail */}
          <Card>
            <SectionTitle
              icon={<FileText className="w-4 h-4" />}
              title="Cuenta auditable, paso a paso"
              subtitle="Cómo se llega al Nuevo Fondo Anual de Obra Pública (ARS anuales)."
            />
            <div className="px-4 sm:px-5 pb-4">
              <table className="w-full text-[13px]">
                <tbody>
                  <AuditRow n="A" label="Obra pública real hoy (Bienes de Capital ejecutado, anualizado ×4/3)" value={fmtM(r.obraBase)} />
                  <AuditRow n="B" label="+ Ahorro en gasto corriente (8 palancas)" value={fmtMSigned(r.ahorroCorriente)} tone={r.ahorroCorriente >= 0 ? 'emerald' : 'rose'} />
                  <AuditRow n="C1" label="+ Comercio e Industria" value={fmtMSigned(r.deltaComercio)} sub />
                  <AuditRow n="C2" label="+ Cobrabilidad (sobre propios ajustados)" value={fmtMSigned(r.deltaCobrabilidad)} sub />
                  <AuditRow n="C3" label="+ Coparticipación (stress)" value={fmtMSigned(r.deltaCopart)} sub />
                  <AuditRow n="D" label="= Excedente bruto liberado (B + C)" value={fmtMSigned(r.excedenteBruto)} strong />
                  <AuditRow
                    n="E"
                    label="− Brecha de caja actual: (Letras colocadas 9M + déficit final 9M) ×4/3"
                    value={`-${fmtM(r.brechaCajaBase)}`}
                    tone="rose"
                  />
                  <AuditRow n="F" label="= Excedente neto (D − E)" value={fmtMSigned(r.excedenteNeto)} strong tone={r.excedenteNeto >= 0 ? 'emerald' : 'rose'} />
                  <AuditRow
                    n="G"
                    label={`Obra adicional = ${fmtNum(state.destinoObra, 0)}% del excedente positivo${r.blindarFop ? ' (mín. brecha F.O.P.)' : ''}`}
                    value={fmtMSigned(r.obraExtra)}
                  />
                  <AuditRow n="H" label="= Nuevo Fondo Anual de Obra Pública (A + G)" value={fmtM(r.obraNueva)} strong tone="emerald" />
                </tbody>
              </table>
              <p className="text-xs text-slate-400 mt-3 leading-relaxed">{sb.nota_metodologica}</p>
            </div>
          </Card>
        </div>

        {/* ------------------------- RIGHT (sticky) ------------------------- */}
        <aside className="space-y-4 min-w-0 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto lg:pr-1">
          <div className="grid grid-cols-2 gap-3">
            <Kpi
              className="col-span-2"
              label="Nuevo fondo anual de obra pública"
              icon={<HardHat className="w-4 h-4" />}
              tone={r.obraNueva > r.obraBase + 1 ? 'emerald' : 'amber'}
              value={fmtM(r.obraNueva)}
              sub={
                <>
                  <span className="font-mono-num text-slate-100 font-semibold">{fmtNum(r.multiplicador, 1)}×</span> vs. hoy{' '}
                  <span className="font-mono-num">{fmtM(r.obraBase)}</span> anualizados
                </>
              }
            />
            <Kpi
              label="Ahorro corriente liberado"
              tone={r.ahorroCorriente > 0 ? 'emerald' : r.ahorroCorriente < 0 ? 'rose' : 'slate'}
              value={fmtMSigned(r.ahorroCorriente)}
              sub={`${fmtPct((r.ahorroCorriente / r.gastoCorrienteBase) * 100)} del gasto corriente anual`}
            />
            <Kpi
              label="Resultado fiscal proyectado"
              tone={r.resultadoSim >= 0 ? 'emerald' : 'rose'}
              value={fmtMSigned(r.resultadoSim)}
              sub={
                <>
                  Antes de Letras · hoy{' '}
                  <span className="font-mono-num text-rose-400">{fmtMSigned(r.resultadoBase)}</span>
                </>
              }
            />
            <Kpi
              label="Autonomía real (propios / gasto neto)"
              tone={r.autonomiaSim >= r.autonomiaBase ? 'emerald' : 'amber'}
              value={fmtPct(r.autonomiaSim)}
              sub={
                <>
                  Hoy <span className="font-mono-num">{fmtPct(r.autonomiaBase)}</span> · FIX SCR{' '}
                  <span className="font-mono-num">{fmtPct(data.deuda_y_solvencia.autonomia_fiscal_pct, 0)}</span>
                </>
              }
            />
            <Kpi
              label="Dependencia de Letras del Tesoro"
              tone={r.letrasEliminadas ? 'emerald' : 'rose'}
              value={
                <span className="text-lg">{r.letrasEliminadas ? 'Eliminada' : 'Persiste'}</span>
              }
              sub={
                <>
                  {fmtM(r.letrasColocadas9m)} colocados en 9M
                  {!r.letrasEliminadas && (
                    <>
                      {' '}
                      · faltan <span className="font-mono-num text-rose-400">{fmtM(r.faltanteLetras)}</span>/año
                    </>
                  )}
                </>
              }
            />
          </div>

          {/* FOP compliance */}
          <div
            className={`rounded-xl border p-3.5 flex items-start gap-3 ${
              fopTone === 'emerald'
                ? 'border-emerald-400/30 bg-emerald-400/5'
                : fopTone === 'rose'
                  ? 'border-rose-400/30 bg-rose-400/5'
                  : 'border-slate-700/80 bg-[#111824]'
            }`}
          >
            <span className={fopTone === 'emerald' ? 'text-emerald-400' : fopTone === 'rose' ? 'text-rose-400' : 'text-slate-400'}>
              {fopTone === 'emerald' ? <ShieldCheck className="w-5 h-5" /> : fopTone === 'rose' ? <XCircle className="w-5 h-5" /> : <ShieldOff className="w-5 h-5" />}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[13px] text-slate-300">
                  Obra proyectada <span className="font-mono-num text-slate-100">{fmtM(r.obraNueva)}</span> ≥ F.O.P.{' '}
                  <span className="font-mono-num text-slate-100">{fmtM(r.fop)}</span>
                </span>
                <Pill tone={fopTone === 'slate' ? 'slate' : fopTone}>
                  {!r.blindarFop ? (r.fopCumple ? 'Se cumpliría' : 'Blindaje inactivo') : r.fopCumple ? 'Cumple' : 'No cumple'}
                </Pill>
              </div>
              <div className="mt-2">
                <ProgressBar pct={(r.obraNueva / r.fop) * 100} tone={r.fopCumple ? 'emerald' : 'rose'} marker={100} height="h-2" />
              </div>
              <p className="text-xs text-slate-300 mt-1.5">
                {r.fopCumple
                  ? `Toda la recaudación del F.O.P. queda cubierta por obra real (${fmtPct((r.obraNueva / r.fop) * 100, 0)}).`
                  : `Faltan ${fmtM(r.fopFaltante)} de obra para igualar el F.O.P.`}
                {!r.blindarFop && ' Activá el blindaje para darle prioridad.'}
              </p>
            </div>
          </div>

          {/* Before/after chart */}
          <Card>
            <SectionTitle title="Antes vs. después (ARS anuales)" subtitle="Millones de pesos. Gasto corriente anualizado del CAIF." />
            <div className="px-2 pb-3" style={{ height: 230 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 12, bottom: 4, left: 4 }} barCategoryGap="28%">
                  <CartesianGrid stroke={COLORS.grid} vertical={false} />
                  <XAxis dataKey="name" tick={{ fill: COLORS.tick, fontSize: 12 }} stroke={COLORS.grid} />
                  <YAxis tick={{ fill: COLORS.tick, fontSize: 12 }} tickFormatter={(v: number) => fmtNum(v)} stroke={COLORS.grid} width={70} />
                  <Tooltip cursor={{ fill: 'rgba(148,163,184,0.06)' }} content={<ChartTooltip fmt={(v) => `$${fmtNum(v)} M`} />} />
                  <Bar dataKey="Actual" fill={COLORS.slate} radius={[3, 3, 0, 0]} />
                  <Bar dataKey="Simulado" radius={[3, 3, 0, 0]}>
                    {chartData.map((d) => (
                      <Cell key={d.name} fill={d.name === 'Obra pública' ? COLORS.amber : COLORS.sky} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="flex gap-4 px-4 pb-3 text-xs text-slate-300">
              <span><span className="inline-block w-2 h-2 rounded-sm mr-1.5" style={{ background: COLORS.slate }} />Actual</span>
              <span><span className="inline-block w-2 h-2 rounded-sm mr-1.5" style={{ background: COLORS.sky }} />Simulado (gasto)</span>
              <span><span className="inline-block w-2 h-2 rounded-sm mr-1.5" style={{ background: COLORS.amber }} />Simulado (obra)</span>
            </div>
          </Card>

          {/* Translator */}
          <Card>
            <SectionTitle
              icon={<HardHat className="w-4 h-4" />}
              title="Traductor a obras reales"
              subtitle={`Repartí ${fmtM(r.obraNueva)} entre tipos de obra. Los pesos se normalizan a 100% automáticamente; el costo unitario es editable.`}
              right={
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={normalizeWeights}
                    className="rounded-md border border-slate-700 px-2 py-1 text-xs text-slate-300 hover:border-sky-400/50 hover:text-sky-300"
                  >
                    Normalizar
                  </button>
                  <button
                    type="button"
                    onClick={resetAllocation}
                    aria-label="Restablecer reparto y costos"
                    className="rounded-md border border-slate-700 px-1.5 py-1 text-slate-300 hover:border-sky-400/50 hover:text-sky-300"
                  >
                    <RotateCcw className="w-3 h-3" />
                  </button>
                </div>
              }
            />
            <div className="px-4 pb-4 space-y-3.5">
              {translator.map((t) => (
                <div key={t.id} className="rounded-lg border border-slate-700/80 bg-[#0b0f14] p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-slate-100 leading-snug">{t.nombre}</div>
                      <div className="text-xs text-slate-400">{t.nota}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono-num text-lg font-semibold text-amber-400 leading-none">{fmtUnits(t.unidades)}</div>
                      <div className="text-xs text-slate-300 mt-0.5">{pluralUnidad(t.unidad, t.unidades)}</div>
                    </div>
                  </div>
                  <div className="mt-2.5 flex items-center gap-3">
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={state.pesos[t.id] ?? 0}
                      onChange={(e) => setState((s) => ({ ...s, pesos: { ...s.pesos, [t.id]: Number(e.target.value) } }))}
                      aria-label={`Peso de ${t.nombre}`}
                      className="flex-1 accent-amber-400 h-1.5 cursor-pointer"
                    />
                    <span className="font-mono-num text-[13px] text-slate-100 w-10 text-right">{fmtNum(t.share, 0)}%</span>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2 text-xs text-slate-300">
                    <span className="font-mono-num">{fmtM(t.monto)}</span>
                    <span className="inline-flex items-center gap-1.5">
                      costo por {t.unidad}
                      <CostInput value={t.costo} onCommit={(v) => setState((s) => ({ ...s, costos: { ...s.costos, [t.id]: v } }))} />
                    </span>
                  </div>
                </div>
              ))}
              <div className="flex justify-between text-xs text-slate-400 px-1">
                <span>Suma de pesos: <span className="font-mono-num text-slate-300">{fmtNum(weightSum, 0)}</span> → se reparte como 100%</span>
              </div>

              <Callout tone="amber" icon={<Info className="w-3.5 h-3.5" />}>
                <strong className="text-amber-300">Referencia territorial:</strong> con este reparto se pavimentarían{' '}
                <span className="font-mono-num text-slate-100">{fmtUnits(bench.cuadras)}</span> cuadras por año, equivalente a
                cubrir el <span className="font-mono-num text-slate-100">{fmtPct(bench.pctCubierto)}</span> de las ~
                {CUADRAS_TIERRA_MAPA} cuadras de tierra relevadas en el Mapa de Río Cuarto
                {Number.isFinite(bench.aniosParaCubrir) && (
                  <>
                    {' '}
                    (<span className="font-mono-num text-slate-100">{fmtNum(bench.aniosParaCubrir, 1)}</span> años a este ritmo)
                  </>
                )}
                .
              </Callout>
            </div>
          </Card>

          {/* Actions */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-sky-500/15 border border-sky-400/40 px-3 py-2.5 text-[15px] font-medium text-sky-200 hover:bg-sky-500/25"
            >
              {copied === 'ok' ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
              {copied === 'ok' ? 'Copiado' : copied === 'error' ? 'No se pudo copiar' : 'Copiar resumen del proyecto'}
            </button>
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-[#111824] px-3 py-2.5 text-[15px] font-medium text-slate-100 hover:border-slate-500"
            >
              <Download className="w-4 h-4" />
              Exportar escenario JSON
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}

function AuditRow({
  n,
  label,
  value,
  tone = 'slate',
  strong,
  sub,
}: {
  n: string;
  label: string;
  value: string;
  tone?: Tone;
  strong?: boolean;
  sub?: boolean;
}) {
  const txt: Record<Tone, string> = {
    slate: 'text-slate-100',
    sky: 'text-sky-400',
    emerald: 'text-emerald-400',
    amber: 'text-amber-400',
    rose: 'text-rose-400',
  };
  return (
    <tr className={`border-t border-slate-800/70 ${strong ? 'bg-slate-800/30' : ''}`}>
      <td className="py-1.5 pl-2 pr-2 w-8 font-mono-num text-xs text-slate-400 align-top">{n}</td>
      <td className={`py-1.5 pr-3 leading-snug ${sub ? 'pl-4 text-slate-400' : strong ? 'text-slate-100 font-medium' : 'text-slate-300'}`}>
        {label}
      </td>
      <td className={`py-1.5 pr-2 text-right font-mono-num whitespace-nowrap ${txt[tone]} ${strong ? 'font-semibold' : ''}`}>{value}</td>
    </tr>
  );
}
