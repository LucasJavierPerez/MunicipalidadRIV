/** es-AR number formatting (hand-rolled so 4-digit numbers always group: "1.035"). */

const group = (intPart: string): string => intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');

export function fmtNum(n: number | null | undefined, d = 0): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  const fixed = Math.abs(n).toFixed(d);
  const [i, f] = fixed.split('.');
  const neg = n < 0 && Number(fixed) !== 0 ? '-' : '';
  return neg + group(i) + (f ? ',' + f : '');
}

export function fmtKm(n: number | null | undefined, d = 2): string {
  return n === null || n === undefined ? 'Sin dato' : `${fmtNum(n, d)} km`;
}

/** Pesos -> "$87.975 M" (millions of ARS). */
export function fmtPesosM(pesos: number, d = 0): string {
  if (!Number.isFinite(pesos)) return '—';
  return `$${fmtNum(pesos / 1e6, d)} M`;
}

/** Escapes text for safe insertion into HTML strings (popups / tooltips). */
export function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) =>
    c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '"' ? '&quot;' : '&#39;',
  );
}

/** Lowercase + strip diacritics, for accent-insensitive search. */
export function norm(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

export function fmtFecha(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}
