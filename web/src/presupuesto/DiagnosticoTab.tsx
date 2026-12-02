import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertOctagon,
  AlertTriangle,
  BookOpenCheck,
  ExternalLink,
  FileText,
  Gauge,
  HardHat,
  Info,
  Scale,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import type { PresupuestoData } from '../types/presupuesto';
import { fmtM, fmtMSigned, fmtNum, fmtPct, fmtPctSigned, prettyName, truncate } from './formatters';
import { COLORS, Callout, Card, ChartTooltip, Kpi, Pill, SectionTitle, type Tone } from './ui';

const INCISO_SHORT: Record<string, string> = {
  '01': 'Personal',
  '02': 'Bienes de consumo',
  '03': 'Servicios no personales',
  '04': 'Bienes de capital',
  '05': 'Transferencias',
  '06': 'Activos financieros',
  '07': 'Servicio de la deuda',
  '08': 'Otros gastos',
  '09': 'Gastos figurativos',
  '10': 'Crédito adic. refuerzo',
};

const SEVERIDAD: Record<'critico' | 'alto' | 'medio', { label: string; tone: Tone; border: string }> = {
  critico: { label: 'Crítico', tone: 'rose', border: 'border-l-rose-400' },
  alto: { label: 'Alto', tone: 'amber', border: 'border-l-amber-400' },
  medio: { label: 'Medio', tone: 'sky', border: 'border-l-sky-400' },
};

interface TickProps {
  x?: number;
  y?: number;
  payload?: { value: string };
}

function IncisoTick({ x = 0, y = 0, payload }: TickProps) {
  const text = payload?.value ?? '';
  const key = text.slice(0, 2);
  const color = key === '04' ? COLORS.rose : key === '03' ? COLORS.amber : COLORS.tick;
  const bold = key === '04' || key === '03';
  return (
    <g transform={`translate(${x},${y})`}>
      <text x={-6} y={0} dy={4} textAnchor="end" fill={color} fontSize={12} fontWeight={bold ? 700 : 400}>
        {text}
      </text>
    </g>
  );
}

function partidaColor(code: string, inciso: string): string {
  if (code === '05.07.05') return COLORS.rose; // Fundaciones (hallazgo)
  if (inciso === '04') return COLORS.amber; // capital / obra pública
  if (inciso === '09') return COLORS.slate; // figurativos
  return COLORS.sky;
}

export default function DiagnosticoTab({ data }: { data: PresupuestoData }) {
  const t = data.totales_gastos;
  const c = data.caif_3t_2026;
  const d = data.deuda_y_solvencia;
  const sb = data.simulador_base;
  const m = data.metadata;

  const inc04 = data.incisos_resumen.find((i) => i.inciso === '04');
  const inc03 = data.incisos_resumen.find((i) => i.inciso === '03');
  const pctEjec = (t.ejecutado_3t / t.modificado) * 100;
  const obraEjec = inc04?.ejecutado_3t ?? c.inversion_real_directa;
  const obraOriginal = inc04?.original ?? 0;
  const obraModif = inc04?.modificado ?? 0;
  const obraPctGasto = (obraEjec / t.ejecutado_3t) * 100;
  const obraCutPct = obraOriginal > 0 ? ((obraModif - obraOriginal) / obraOriginal) * 100 : 0;
  const cutBienesCapital = (inc04?.modificado ?? 0) - (inc04?.original ?? 0);
  const upServicios = (inc03?.modificado ?? 0) - (inc03?.original ?? 0);

  const incData = data.incisos_resumen.map((i) => ({
    label: `${i.inciso} ${INCISO_SHORT[i.inciso] ?? prettyName(i.name)}`,
    Original: i.original / 1e6,
    Modificado: i.modificado / 1e6,
    'Ejecutado 3T': i.ejecutado_3t / 1e6,
  }));

  const top15 = data.top_partidas.slice(0, 15).map((p) => ({
    label: `${p.code} ${truncate(prettyName(p.name), 30)}`,
    full: `${p.code} · ${prettyName(p.name)}`,
    value: p.ejecutado_3t / 1e6,
    anual: p.anualizado_est / 1e6,
    inciso: p.inciso,
    code: p.code,
  }));

  const ref = m.proyecto_2027_referencia;

  return (
    <div className="space-y-6">
      {/* KPI strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3">
        <Kpi
          label="Presupuesto vigente bruto"
          icon={<Wallet className="w-4 h-4" />}
          tone="sky"
          value={fmtM(t.modificado)}
          sub={
            <>
              Neto sin figurativos:{' '}
              <span className="font-mono-num text-slate-100">{fmtM(sb.presupuesto_neto_vigente)}</span>
              <br />
              Original {fmtM(t.original)} ({fmtPctSigned(((t.modificado - t.original) / t.original) * 100)})
            </>
          }
        />
        <Kpi
          label="Ejecutado al 3T (30/09)"
          icon={<Gauge className="w-4 h-4" />}
          tone="sky"
          value={fmtM(t.ejecutado_3t)}
          sub={
            <>
              <span className="font-mono-num text-slate-100">{fmtPct(pctEjec)}</span> del vigente · 75% del año
              transcurrido
            </>
          }
        />
        <Kpi
          label="Obra pública real ejecutada 9M"
          icon={<HardHat className="w-4 h-4" />}
          tone="amber"
          value={fmtM(obraEjec)}
          sub={
            <>
              <span className="font-mono-num text-slate-100">{fmtPct(obraPctGasto)}</span> del gasto ejecutado ·
              original {fmtM(obraOriginal)}{' '}
              <span className="font-mono-num text-rose-400 font-semibold">({fmtPctSigned(obraCutPct)} recorte)</span>
            </>
          }
        />
        <Kpi
          label="Resultado final c/ financiamiento"
          icon={<Scale className="w-4 h-4" />}
          tone={c.resultado_final_con_financiamiento < 0 ? 'rose' : 'emerald'}
          value={fmtMSigned(c.resultado_final_con_financiamiento)}
          sub={
            <>
              Resultado financiero:{' '}
              <span className="font-mono-num text-emerald-400">{fmtMSigned(c.resultado_financiero)}</span> · antes de
              amortizaciones y Letras
            </>
          }
        />
        <Kpi
          label="Autonomía fiscal (FIX SCR)"
          icon={<TrendingUp className="w-4 h-4" />}
          tone="emerald"
          value={fmtPct(d.autonomia_fiscal_pct, 0)}
          sub={
            <>
              Calificación <span className="text-slate-100">{d.calificacion_largo_plazo}</span>
            </>
          }
        />
      </div>

      {/* Chart 1 */}
      <Card>
        <SectionTitle
          icon={<AlertOctagon className="w-4 h-4" />}
          title="Original vs. Modificado vs. Ejecutado 3T, por inciso"
          subtitle="Millones de pesos. El presupuesto se reasignó hacia servicios y se recortó la obra."
        />
        <div className="px-4 sm:px-5 pb-1 flex flex-wrap gap-2">
          <div className="inline-flex items-center gap-2 rounded-lg border border-rose-400/30 bg-rose-400/5 px-3 py-1.5 text-[13px]">
            <TrendingDown className="w-3.5 h-3.5 text-rose-400" />
            <span className="text-slate-300">Bienes de Capital</span>
            <span className="font-mono-num font-semibold text-rose-400">{fmtMSigned(cutBienesCapital)}</span>
          </div>
          <div className="inline-flex items-center gap-2 rounded-lg border border-amber-400/30 bg-amber-400/5 px-3 py-1.5 text-[13px]">
            <TrendingUp className="w-3.5 h-3.5 text-amber-400" />
            <span className="text-slate-300">Servicios No Personales</span>
            <span className="font-mono-num font-semibold text-amber-400">{fmtMSigned(upServicios)}</span>
          </div>
        </div>
        <div className="overflow-x-auto px-2 sm:px-3 pb-4">
          <div style={{ minWidth: 620, height: 470 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                layout="vertical"
                data={incData}
                margin={{ top: 8, right: 24, bottom: 8, left: 8 }}
                barCategoryGap={7}
              >
                <CartesianGrid stroke={COLORS.grid} horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fill: COLORS.tick, fontSize: 12 }}
                  tickFormatter={(v: number) => fmtNum(v)}
                  stroke={COLORS.grid}
                />
                <YAxis type="category" dataKey="label" width={190} tick={<IncisoTick />} stroke={COLORS.grid} interval={0} />
                <Tooltip
                  cursor={{ fill: 'rgba(148,163,184,0.06)' }}
                  content={<ChartTooltip fmt={(v) => `$${fmtNum(v)} M`} />}
                />
                <Legend wrapperStyle={{ fontSize: 12, color: COLORS.tick }} />
                <Bar dataKey="Original" fill={COLORS.slate} barSize={8} radius={[0, 3, 3, 0]} />
                <Bar dataKey="Modificado" fill={COLORS.sky} barSize={8} radius={[0, 3, 3, 0]} />
                <Bar dataKey="Ejecutado 3T" fill={COLORS.emerald} barSize={8} radius={[0, 3, 3, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </Card>

      {/* Chart 2 */}
      <Card>
        <SectionTitle
          icon={<BookOpenCheck className="w-4 h-4" />}
          title="Top 15 partidas parciales ejecutadas al 3T 2026"
          subtitle="Millones de pesos ejecutados en 9 meses. Obra pública real en ámbar; fundaciones en rojo; figurativos en gris."
        />
        <div className="overflow-x-auto px-2 sm:px-3 pb-4">
          <div style={{ minWidth: 620, height: 520 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart layout="vertical" data={top15} margin={{ top: 4, right: 28, bottom: 4, left: 8 }} barCategoryGap={5}>
                <CartesianGrid stroke={COLORS.grid} horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fill: COLORS.tick, fontSize: 12 }}
                  tickFormatter={(v: number) => fmtNum(v)}
                  stroke={COLORS.grid}
                />
                <YAxis
                  type="category"
                  dataKey="label"
                  width={250}
                  tick={{ fill: COLORS.tick, fontSize: 12 }}
                  stroke={COLORS.grid}
                  interval={0}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(148,163,184,0.06)' }}
                  content={
                    <ChartTooltip
                      fmt={(v) => `$${fmtNum(v)} M`}
                      labelFmt={(l) => top15.find((p) => p.label === l)?.full ?? l}
                    />
                  }
                />
                <Bar dataKey="value" name="Ejecutado 3T" radius={[0, 3, 3, 0]} barSize={14}>
                  {top15.map((p) => (
                    <Cell key={p.code + p.label} fill={partidaColor(p.code, p.inciso)} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </Card>

      {/* Findings */}
      <div>
        <div className="flex items-center gap-2 mb-3">
          <AlertTriangle className="w-4 h-4 text-rose-400" />
          <h3 className="text-[15px] font-semibold text-slate-100">Hallazgos forenses del presupuesto</h3>
          <span className="text-[13px] text-slate-400">{data.hallazgos_clave.length} hallazgos</span>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {data.hallazgos_clave.map((h, idx) => {
            const sev = SEVERIDAD[h.severidad];
            return (
              <article
                key={h.id}
                className={`rounded-xl border border-slate-700/80 border-l-4 ${sev.border} bg-[#111824] p-4 flex flex-col gap-2.5`}
              >
                <div className="flex items-start justify-between gap-3">
                  <h4 className="text-[15px] font-semibold text-slate-100 leading-snug">
                    <span className="font-mono-num text-slate-400 mr-1.5">{String(idx + 1).padStart(2, '0')}</span>
                    {h.titulo}
                  </h4>
                  <Pill tone={sev.tone}>{sev.label}</Pill>
                </div>
                <div className="rounded-md bg-slate-900/70 border border-slate-700/80 px-3 py-2 font-mono-num text-[13px] text-slate-100 leading-relaxed">
                  {h.dato_principal}
                </div>
                <p className="text-[15px] text-slate-300 leading-relaxed">{h.detalle}</p>
                {h.fuentes && h.fuentes.length > 0 && (
                  <div className="mt-auto pt-3 border-t border-slate-800/90 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-400">
                      <FileText className="w-3.5 h-3.5 text-sky-400" />
                      Respaldo documental oficial
                    </div>
                    {h.fuentes.map((src, sIdx) => (
                      <div key={sIdx} className="text-[13px] leading-snug text-slate-300">
                        <a
                          href={src.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-sky-300 hover:text-sky-200 underline underline-offset-2 decoration-sky-500/40"
                        >
                          {src.documento}
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                        <span className="text-slate-400"> — {src.referencia}</span>
                      </div>
                    ))}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </div>

      {/* Footer: sources + 2027 */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <Card className="lg:col-span-2">
          <SectionTitle
            icon={<Info className="w-4 h-4" />}
            title="Fuentes oficiales"
            subtitle={`${m.municipio} · ${m.ordenanza} · corte ${m.corte_ejecucion}`}
          />
          <ul className="px-4 sm:px-5 pb-4 space-y-2.5">
            {m.fuentes_links && m.fuentes_links.length > 0
              ? m.fuentes_links.map((fl, i) => (
                  <li key={i} className="flex items-start gap-2.5 text-[14px] leading-relaxed">
                    <span className="font-mono-num text-sky-400 shrink-0">[{i + 1}]</span>
                    <a
                      href={fl.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-slate-200 hover:text-sky-300 underline underline-offset-2 decoration-slate-600 hover:decoration-sky-400 transition-colors"
                    >
                      <span>{fl.titulo}</span>
                      <ExternalLink className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                    </a>
                  </li>
                ))
              : m.fuentes.map((f, i) => (
                  <li key={i} className="flex gap-2.5 text-[13px] text-slate-300 leading-relaxed">
                    <span className="font-mono-num text-sky-400 shrink-0">[{i + 1}]</span>
                    <span>{f}</span>
                  </li>
                ))}
          </ul>
        </Card>
        <Card className="border-sky-400/20">
          <SectionTitle
            icon={<TrendingUp className="w-4 h-4" />}
            title="Referencia: Proyecto Presupuesto 2027"
            subtitle="Elevado en noviembre de 2026"
          />
          <div className="px-4 sm:px-5 pb-4 space-y-3">
            <div>
              <div className="font-mono-num text-2xl font-semibold text-sky-400">{fmtM(ref.total_millones * 1e6)}</div>
              <div className="text-[13px] text-slate-300">
                <span className="font-mono-num text-amber-400">{fmtPctSigned(ref.variacion_nominal_pct)}</span> nominal vs.
                2026
              </div>
            </div>
            <dl className="space-y-1.5 text-[13px]">
              <div className="flex justify-between gap-3">
                <dt className="text-slate-300">Inversión social</dt>
                <dd className="font-mono-num text-slate-100">{fmtM(ref.inversion_social_millones * 1e6)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-300">Obras municipales</dt>
                <dd className="font-mono-num text-slate-100">{fmtM(ref.obras_municipales_millones * 1e6)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-300">Obras con Provincia</dt>
                <dd className="font-mono-num text-slate-100">{fmtM(ref.obras_con_provincia_millones * 1e6)}</dd>
              </div>
            </dl>
            <Callout tone="slate" icon={<Info className="w-3.5 h-3.5" />}>
              Dato de referencia del proyecto elevado; no forma parte de la ejecución 2026 analizada en este módulo.
            </Callout>
          </div>
        </Card>
      </div>
    </div>
  );
}
