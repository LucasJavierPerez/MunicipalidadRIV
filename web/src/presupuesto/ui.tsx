import type { ReactNode } from 'react';

export const COLORS = {
  sky: '#38bdf8',
  emerald: '#34d399',
  amber: '#fbbf24',
  rose: '#fb7185',
  slate: '#64748b',
  slateLight: '#94a3b8',
  grid: '#1e293b',
  tick: '#cbd5e1',
} as const;

export type Tone = 'sky' | 'emerald' | 'amber' | 'rose' | 'slate';

const TEXT_TONE: Record<Tone, string> = {
  sky: 'text-sky-400',
  emerald: 'text-emerald-400',
  amber: 'text-amber-400',
  rose: 'text-rose-400',
  slate: 'text-slate-300',
};

const PILL_TONE: Record<Tone, string> = {
  sky: 'bg-sky-400/10 text-sky-300 border-sky-400/30',
  emerald: 'bg-emerald-400/10 text-emerald-300 border-emerald-400/30',
  amber: 'bg-amber-400/10 text-amber-300 border-amber-400/30',
  rose: 'bg-rose-400/10 text-rose-300 border-rose-400/30',
  slate: 'bg-slate-700/30 text-slate-300 border-slate-600/50',
};

const BAR_TONE: Record<Tone, string> = {
  sky: 'bg-sky-400',
  emerald: 'bg-emerald-400',
  amber: 'bg-amber-400',
  rose: 'bg-rose-400',
  slate: 'bg-slate-500',
};

const BORDER_TONE: Record<Tone, string> = {
  sky: 'border-sky-400/30',
  emerald: 'border-emerald-400/30',
  amber: 'border-amber-400/30',
  rose: 'border-rose-400/30',
  slate: 'border-slate-700/80',
};

export const toneText = (t: Tone) => TEXT_TONE[t];
export const toneBorder = (t: Tone) => BORDER_TONE[t];

export function Card({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-xl border border-slate-700/80 bg-[#111824] ${className}`}>
      {children}
    </section>
  );
}

export function SectionTitle({
  icon,
  title,
  subtitle,
  right,
}: {
  icon?: ReactNode;
  title: string;
  subtitle?: string;
  right?: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3 px-4 sm:px-5 pt-4 pb-3">
      <div className="flex items-start gap-2.5 min-w-0">
        {icon && <div className="mt-0.5 text-sky-400 shrink-0">{icon}</div>}
        <div className="min-w-0">
          <h3 className="text-[15px] font-semibold text-slate-100 tracking-tight">{title}</h3>
          {subtitle && <p className="text-[15px] text-slate-300 mt-0.5 leading-relaxed">{subtitle}</p>}
        </div>
      </div>
      {right && <div className="shrink-0">{right}</div>}
    </div>
  );
}

export function Pill({
  tone = 'slate',
  children,
  className = '',
}: {
  tone?: Tone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-xs font-semibold uppercase tracking-wide whitespace-nowrap ${PILL_TONE[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function ProgressBar({
  pct,
  tone = 'sky',
  marker,
  height = 'h-1.5',
}: {
  pct: number;
  tone?: Tone;
  /** Optional reference position (0-100) drawn as a thin tick. */
  marker?: number;
  height?: string;
}) {
  const w = Math.max(0, Math.min(100, pct));
  return (
    <div className={`relative w-full ${height} rounded-full bg-slate-800 overflow-hidden`}>
      <div className={`h-full rounded-full ${BAR_TONE[tone]}`} style={{ width: `${w}%` }} />
      {marker !== undefined && (
        <div
          className="absolute top-0 bottom-0 w-px bg-slate-200/70"
          style={{ left: `${Math.max(0, Math.min(100, marker))}%` }}
        />
      )}
    </div>
  );
}

export function Kpi({
  label,
  value,
  sub,
  tone = 'sky',
  icon,
  footer,
  className = '',
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: Tone;
  icon?: ReactNode;
  footer?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-xl border bg-[#111824] p-5 flex flex-col gap-2 min-w-0 ${BORDER_TONE[tone]} ${className}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs uppercase tracking-wider text-slate-300 font-medium leading-tight">
          {label}
        </span>
        {icon && <span className={`${TEXT_TONE[tone]} shrink-0`}>{icon}</span>}
      </div>
      <div className={`font-mono-num text-2xl font-semibold leading-tight ${TEXT_TONE[tone]}`}>
        {value}
      </div>
      {sub && <div className="text-[13px] text-slate-300 leading-relaxed">{sub}</div>}
      {footer}
    </div>
  );
}

interface TooltipEntry {
  name?: string | number;
  value?: number | string;
  color?: string;
  payload?: Record<string, unknown>;
}

export function ChartTooltip({
  active,
  payload,
  label,
  fmt,
  labelFmt,
}: {
  active?: boolean;
  payload?: TooltipEntry[];
  label?: string | number;
  fmt: (v: number, name: string) => string;
  labelFmt?: (l: string) => string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const title = label !== undefined ? String(label) : '';
  return (
    <div className="rounded-lg border border-slate-700/80 bg-[#0b0f14]/95 px-3 py-2 shadow-xl backdrop-blur text-[13px] max-w-[280px]">
      {title && (
        <div className="text-slate-100 font-medium mb-1.5 leading-snug">
          {labelFmt ? labelFmt(title) : title}
        </div>
      )}
      <div className="space-y-1">
        {payload.map((p, i) => (
          <div key={i} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-slate-300">
              <span className="w-2 h-2 rounded-sm" style={{ background: p.color }} />
              {String(p.name ?? '')}
            </span>
            <span className="font-mono-num text-slate-100">
              {fmt(Number(p.value ?? 0), String(p.name ?? ''))}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function Callout({
  tone = 'sky',
  icon,
  children,
  className = '',
}: {
  tone?: Tone;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const bg: Record<Tone, string> = {
    sky: 'bg-sky-400/5',
    emerald: 'bg-emerald-400/5',
    amber: 'bg-amber-400/5',
    rose: 'bg-rose-400/5',
    slate: 'bg-slate-800/30',
  };
  return (
    <div
      className={`flex gap-2.5 rounded-lg border px-3.5 py-3 text-[14px] leading-relaxed text-slate-300 ${bg[tone]} ${BORDER_TONE[tone]} ${className}`}
    >
      {icon && <span className={`${TEXT_TONE[tone]} mt-0.5 shrink-0`}>{icon}</span>}
      <div className="min-w-0">{children}</div>
    </div>
  );
}
