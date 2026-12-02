import { Fragment } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertTriangle, Banknote, Landmark, Receipt, ShieldAlert } from 'lucide-react';
import type { PresupuestoData } from '../types/presupuesto';
import { fmtM, fmtMSigned, fmtNum, fmtPct, fmtUSD } from './formatters';
import { COLORS, Callout, Card, ChartTooltip, Kpi, Pill, ProgressBar, SectionTitle, type Tone } from './ui';

const SHORT_TRIB: Record<string, string> = {
  '01.01.01.01.02.00.00.00': 'Comercio e Industria',
  '01.01.01.01.13.00.00.00': 'EMOS (agua y cloacas)',
  '01.01.01.01.01.00.00.00': 'Inmuebles',
  '01.01.03.01.00.00.00.00': 'F.O.P.',
  '01.01.01.01.03.00.00.00': 'Automotores',
  '01.01.01.01.09.00.00.00': 'Energía eléctrica',
  '01.01.03.02.00.00.00.00': 'F.O.D.I.S.',
  '01.01.02.00.00.00.00.00': 'Tasas municipales',
  '01.01.99': 'Otras contribuciones',
};

const ORIGEN: Record<string, { label: string; tone: Tone }> = {
  propio: { label: 'Propio', tone: 'emerald' },
  externo: { label: 'Externo', tone: 'sky' },
  capital: { label: 'Capital', tone: 'amber' },
  financiamiento: { label: 'Financiamiento', tone: 'rose' },
};

/** Year share elapsed at the 3T cut (9 of 12 months). */
const AVANCE_ANIO = 75;

function toneForRecaudo(p: number): Tone {
  if (p >= AVANCE_ANIO) return 'emerald';
  if (p >= 65) return 'amber';
  return 'rose';
}

/* ------------------------------ CAIF ------------------------------ */

type CaifRow =
  | { kind: 'line'; label: string; value: number; sign?: '+' | '-'; sub?: boolean; note?: string }
  | { kind: 'subtotal'; label: string; value: number; tone?: Tone; note?: string }
  | { kind: 'memo'; label: string; value: number; note?: string }
  | { kind: 'section'; label: string };

function CaifTable({ data }: { data: PresupuestoData }) {
  const c = data.caif_3t_2026;
  const rows: CaifRow[] = [
    { kind: 'section', label: 'Cuenta corriente' },
    { kind: 'line', label: 'Ingresos corrientes', value: c.ingresos_corrientes, sign: '+' },
    { kind: 'line', label: 'Gastos corrientes', value: c.gastos_corrientes, sign: '-' },
    { kind: 'subtotal', label: 'Resultado Económico (ahorro)', value: c.resultado_economico, tone: 'emerald' },

    { kind: 'section', label: 'Cuenta de capital' },
    { kind: 'line', label: 'Recursos de capital', value: c.recursos_capital, sign: '+' },
    { kind: 'line', label: 'Gastos de capital', value: c.gastos_capital, sign: '-' },
    { kind: 'line', label: 'de los cuales: Inversión Real Directa (obra)', value: c.inversion_real_directa, sub: true },
    { kind: 'memo', label: 'Ingresos totales / Gastos totales', value: c.ingresos_totales, note: `vs. ${fmtM(c.gastos_totales)}` },
    { kind: 'subtotal', label: 'Resultado Financiero', value: c.resultado_financiero, tone: 'sky' },
    { kind: 'memo', label: 'Resultado Primario (antes de intereses)', value: c.resultado_primario },

    { kind: 'section', label: 'Financiamiento' },
    { kind: 'line', label: 'Fuentes financieras', value: c.fuentes_financieras, sign: '+' },
    { kind: 'line', label: 'de las cuales: colocación de deuda / Letras', value: c.colocacion_deuda, sub: true },
    { kind: 'line', label: 'Aplicaciones financieras (amortizaciones y otros)', value: c.aplicaciones_financieras, sign: '-' },
    { kind: 'subtotal', label: 'Financiamiento Neto', value: c.financiamiento_neto, tone: 'amber' },
    { kind: 'subtotal', label: 'Resultado Final con Financiamiento', value: c.resultado_final_con_financiamiento, tone: 'rose' },

    { kind: 'section', label: 'Compromisos pendientes' },
    { kind: 'memo', label: 'Cheques diferidos a vencer', value: c.cheques_diferidos_vencer },
    { kind: 'memo', label: 'Deuda flotante a pagar', value: c.deuda_flotante_a_pagar },
  ];

  const toneBg: Record<Tone, string> = {
    sky: 'bg-sky-400/5 border-sky-400/25',
    emerald: 'bg-emerald-400/5 border-emerald-400/25',
    amber: 'bg-amber-400/5 border-amber-400/25',
    rose: 'bg-rose-400/5 border-rose-400/25',
    slate: 'bg-slate-800/30 border-slate-700/50',
  };
  const toneTxt: Record<Tone, string> = {
    sky: 'text-sky-400',
    emerald: 'text-emerald-400',
    amber: 'text-amber-400',
    rose: 'text-rose-400',
    slate: 'text-slate-100',
  };

  return (
    <div className="px-3 sm:px-4 pb-4">
      <div className="space-y-0.5">
        {rows.map((r, i) => {
          if (r.kind === 'section')
            return (
              <div key={i} className="pt-3 pb-1 text-xs uppercase tracking-wider text-slate-400 font-medium">
                {r.label}
              </div>
            );
          if (r.kind === 'subtotal') {
            const tone = r.tone ?? 'slate';
            const t = r.value < 0 && tone === 'emerald' ? 'rose' : tone;
            return (
              <div
                key={i}
                className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 my-1 ${toneBg[t]}`}
              >
                <span className="text-[15px] font-semibold text-slate-100">{r.label}</span>
                <span className={`font-mono-num text-[15px] font-semibold ${toneTxt[t]}`}>{fmtMSigned(r.value)}</span>
              </div>
            );
          }
          if (r.kind === 'memo')
            return (
              <div key={i} className="flex items-center justify-between gap-3 px-3 py-1.5 text-[13px]">
                <span className="text-slate-300">{r.label}</span>
                <span className="font-mono-num text-slate-100">
                  {fmtM(r.value)}
                  {r.note && <span className="text-slate-400"> · {r.note}</span>}
                </span>
              </div>
            );
          return (
            <div
              key={i}
              className={`flex items-center justify-between gap-3 px-3 py-1.5 text-[13px] ${r.sub ? 'pl-8 text-slate-400' : ''}`}
            >
              <span className={r.sub ? 'text-slate-400' : 'text-slate-300'}>
                {r.sign && <span className="font-mono-num text-slate-400 mr-2">({r.sign})</span>}
                {r.label}
              </span>
              <span className={`font-mono-num ${r.sub ? 'text-slate-300' : 'text-slate-100'}`}>{fmtM(r.value)}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------ main ------------------------------ */

export default function IngresosDeudaTab({ data }: { data: PresupuestoData }) {
  const c = data.caif_3t_2026;
  const d = data.deuda_y_solvencia;

  const grupos = [
    { id: 'corrientes', label: 'Ingresos corrientes', rows: data.recursos_resumen.filter((r) => r.code.startsWith('01')) },
    { id: 'capital', label: 'Recursos de capital', rows: data.recursos_resumen.filter((r) => r.code.startsWith('02')) },
    { id: 'fin', label: 'Fuentes financieras', rows: data.recursos_resumen.filter((r) => r.code.startsWith('03')) },
  ];
  const sum = (rows: typeof data.recursos_resumen, k: 'original' | 'vigente' | 'recaudado_3t') =>
    rows.reduce((a, r) => a + r[k], 0);

  const trib = data.tributarios_propios_detalle.map((t) => ({
    name: SHORT_TRIB[t.code] ?? t.name,
    Vigente: t.vigente / 1e6,
    'Recaudado 3T': t.recaudado_3t / 1e6,
    pct: (t.recaudado_3t / t.vigente) * 100,
  }));
  const tribTotalVig = data.tributarios_propios_detalle.reduce((a, t) => a + t.vigente, 0);
  const tribTotalRec = data.tributarios_propios_detalle.reduce((a, t) => a + t.recaudado_3t, 0);

  const letrasPct = (c.colocacion_deuda / (d.programa_letras_autorizado_millones * 1e6)) * 100;

  return (
    <div className="space-y-6">
      {/* Recursos */}
      <Card className="overflow-hidden">
        <SectionTitle
          icon={<Receipt className="w-4 h-4" />}
          title="Recursos 2026: vigente y recaudación al 3T"
          subtitle="Ingresos corrientes, de capital y fuentes financieras (Anexo I). % recaudado sobre vigente; referencia de tiempo: 75% del año."
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-[13px]">
            <thead>
              <tr className="text-xs uppercase tracking-wider text-slate-400 border-t border-slate-700/80 bg-[#0b0f14]">
                <th className="text-left font-medium px-4 py-2">Concepto</th>
                <th className="text-left font-medium px-2 py-2">Origen</th>
                <th className="text-right font-medium px-2 py-2">Original</th>
                <th className="text-right font-medium px-2 py-2">Vigente</th>
                <th className="text-right font-medium px-2 py-2">Recaudado 3T</th>
                <th className="text-left font-medium px-4 py-2 w-44">% recaudado</th>
              </tr>
            </thead>
            <tbody>
              {grupos.map((g) => {
                const vig = sum(g.rows, 'vigente');
                const rec = sum(g.rows, 'recaudado_3t');
                const p = (rec / vig) * 100;
                return (
                  <Fragment key={g.id}>
                    <tr className="border-t border-slate-700/80 bg-slate-800/20">
                      <td className="px-4 py-2 font-semibold text-slate-100" colSpan={2}>
                        {g.label}
                      </td>
                      <td className="px-2 py-2 text-right font-mono-num text-slate-300">{fmtM(sum(g.rows, 'original'))}</td>
                      <td className="px-2 py-2 text-right font-mono-num text-slate-100">{fmtM(vig)}</td>
                      <td className="px-2 py-2 text-right font-mono-num text-slate-100">{fmtM(rec)}</td>
                      <td className="px-4 py-2 font-mono-num text-slate-100">{fmtPct(p)}</td>
                    </tr>
                    {g.rows.map((r) => {
                      const rp = (r.recaudado_3t / r.vigente) * 100;
                      const o = ORIGEN[r.origen];
                      return (
                        <tr key={r.code} className="border-t border-slate-800/60">
                          <td className="px-4 py-2 pl-8 text-slate-300">{r.name}</td>
                          <td className="px-2 py-2">
                            <Pill tone={o.tone}>{o.label}</Pill>
                          </td>
                          <td className="px-2 py-2 text-right font-mono-num text-slate-300">{fmtM(r.original)}</td>
                          <td className="px-2 py-2 text-right font-mono-num text-slate-100">{fmtM(r.vigente)}</td>
                          <td className="px-2 py-2 text-right font-mono-num text-slate-100">{fmtM(r.recaudado_3t)}</td>
                          <td className="px-4 py-2">
                            <div className="flex items-center gap-2">
                              <div className="flex-1">
                                <ProgressBar pct={Math.min(rp, 100)} tone={toneForRecaudo(rp)} marker={AVANCE_ANIO} />
                              </div>
                              <span className="font-mono-num text-slate-100 w-14 text-right">{fmtPct(rp)}</span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Tributarios */}
      <Card>
        <SectionTitle
          icon={<Banknote className="w-4 h-4" />}
          title="Tributarios propios: vigente vs. recaudado al 3T"
          subtitle={`Total ${fmtM(tribTotalVig)} vigentes, ${fmtM(tribTotalRec)} recaudados (${fmtPct(
            (tribTotalRec / tribTotalVig) * 100,
          )}). Millones de pesos.`}
        />
        <div className="grid grid-cols-1 xl:grid-cols-5 gap-2 px-2 sm:px-4 pb-4">
          <div className="xl:col-span-3 overflow-x-auto">
            <div style={{ minWidth: 520, height: 400 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart layout="vertical" data={trib} margin={{ top: 4, right: 24, bottom: 4, left: 8 }} barCategoryGap={8}>
                  <CartesianGrid stroke={COLORS.grid} horizontal={false} />
                  <XAxis
                    type="number"
                    tick={{ fill: COLORS.tick, fontSize: 12 }}
                    tickFormatter={(v: number) => fmtNum(v)}
                    stroke={COLORS.grid}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={150}
                    tick={{ fill: COLORS.tick, fontSize: 12 }}
                    stroke={COLORS.grid}
                    interval={0}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(148,163,184,0.06)' }}
                    content={<ChartTooltip fmt={(v) => `$${fmtNum(v)} M`} />}
                  />
                  <Legend wrapperStyle={{ fontSize: 12, color: COLORS.tick }} />
                  <Bar dataKey="Vigente" fill={COLORS.slate} barSize={10} radius={[0, 3, 3, 0]} />
                  <Bar dataKey="Recaudado 3T" fill={COLORS.emerald} barSize={10} radius={[0, 3, 3, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="xl:col-span-2 self-center space-y-2.5 px-1">
            <div className="text-xs uppercase tracking-wider text-slate-400">% recaudado al 3T (marca = 75% del año)</div>
            {trib.map((t) => (
              <div key={t.name}>
                <div className="flex justify-between text-[13px] mb-1">
                  <span className="text-slate-300">{t.name}</span>
                  <span className="font-mono-num text-slate-100">{fmtPct(t.pct)}</span>
                </div>
                <ProgressBar pct={Math.min(t.pct, 100)} tone={toneForRecaudo(t.pct)} marker={AVANCE_ANIO} />
              </div>
            ))}
          </div>
        </div>
      </Card>

      {/* CAIF + Deuda */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <Card>
          <SectionTitle
            icon={<Landmark className="w-4 h-4" />}
            title="Cuenta Ahorro-Inversión-Financiamiento (CAIF)"
            subtitle={c.periodo}
          />
          <CaifTable data={data} />
        </Card>

        <Card>
          <SectionTitle
            icon={<ShieldAlert className="w-4 h-4" />}
            title="Deuda pública 3T 2026 y calificación FIX SCR"
            subtitle="Informe de Indicadores de la Deuda Municipal + informe integral FIX SCR"
          />
          <div className="px-4 sm:px-5 pb-5 space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <Kpi label="Stock de deuda" tone="amber" value={fmtM(d.stock_total_ars_millones * 1e6)} sub="Total en pesos equivalentes" />
              <Kpi
                label="Apalancamiento"
                tone="sky"
                value={fmtPct(d.apalancamiento_deuda_ingresos_pct)}
                sub={
                  <>
                    Deuda / ingresos · <span className="font-mono-num text-slate-100">{fmtNum(d.meses_ingresos_para_cubrir, 1)}</span>{' '}
                    meses de ingresos
                  </>
                }
              />
            </div>

            <div>
              <div className="flex justify-between text-[13px] mb-1.5">
                <span className="text-slate-300">Composición por moneda</span>
                <span className="font-mono-num text-slate-300">
                  {fmtPct(d.deuda_en_pesos_pct, 0)} ARS · {fmtPct(d.deuda_en_dolares_pct, 0)} USD
                </span>
              </div>
              <div className="flex h-2.5 rounded-full overflow-hidden bg-slate-800">
                <div className="bg-sky-400" style={{ width: `${d.deuda_en_pesos_pct}%` }} />
                <div className="bg-amber-400" style={{ width: `${d.deuda_en_dolares_pct}%` }} />
              </div>
              <div className="flex justify-between text-xs mt-1.5 text-slate-300">
                <span>
                  <span className="inline-block w-2 h-2 rounded-sm bg-sky-400 mr-1.5" />
                  En pesos <span className="font-mono-num text-slate-100">{fmtM(d.deuda_en_pesos_millones * 1e6)}</span>
                </span>
                <span>
                  <span className="inline-block w-2 h-2 rounded-sm bg-amber-400 mr-1.5" />
                  En dólares (BID) <span className="font-mono-num text-slate-100">{fmtUSD(d.deuda_en_dolares_usd)}</span>
                </span>
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-3 text-[13px]">
              <div className="rounded-lg border border-slate-700/80 bg-[#0b0f14] p-3">
                <dt className="text-slate-300 mb-1">Calificación largo plazo</dt>
                <dd className="font-mono-num text-[15px] font-semibold text-amber-400">{d.calificacion_largo_plazo}</dd>
              </div>
              <div className="rounded-lg border border-slate-700/80 bg-[#0b0f14] p-3">
                <dt className="text-slate-300 mb-1">Letras (corto plazo)</dt>
                <dd className="font-mono-num text-[15px] font-semibold text-sky-400">{d.calificacion_letras_corto_plazo}</dd>
              </div>
              <div className="rounded-lg border border-slate-700/80 bg-[#0b0f14] p-3">
                <dt className="text-slate-300 mb-1">Autonomía fiscal</dt>
                <dd className="font-mono-num text-[15px] font-semibold text-emerald-400">{fmtPct(d.autonomia_fiscal_pct, 0)}</dd>
              </div>
              <div className="rounded-lg border border-slate-700/80 bg-[#0b0f14] p-3">
                <dt className="text-slate-300 mb-1">Programa de Letras</dt>
                <dd className="font-mono-num text-[15px] font-semibold text-slate-100">
                  {fmtM(c.colocacion_deuda)} <span className="text-slate-400 font-normal">/ {fmtM(d.programa_letras_autorizado_millones * 1e6)}</span>
                </dd>
                <div className="mt-1.5">
                  <ProgressBar pct={letrasPct} tone="amber" />
                </div>
                <div className="text-xs text-slate-400 mt-1">{fmtPct(letrasPct, 0)} colocado en 9 meses</div>
              </div>
            </dl>

            <Callout tone="rose" icon={<AlertTriangle className="w-3.5 h-3.5" />}>
              <strong className="text-rose-300">Alerta de liquidez (FIX SCR):</strong> {d.alerta_fix_liquidez}
            </Callout>
          </div>
        </Card>
      </div>
    </div>
  );
}
