/**
 * Argentine (es-AR) number formatting helpers.
 * Implemented by hand (not Intl) so that 4-digit numbers are always grouped
 * ("5.463", not "5463") regardless of the engine's minimumGroupingDigits.
 */

const group = (intPart: string): string => intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/** 1234567.891 -> "1.234.567,89" (d = decimals). */
export function fmtNum(n: number, d = 0): string {
  if (!Number.isFinite(n)) return '—';
  const abs = Math.abs(n);
  const fixed = abs.toFixed(d);
  const [i, f] = fixed.split('.');
  const isZero = Number(fixed) === 0;
  const sign = n < 0 && !isZero ? '-' : '';
  return sign + group(i) + (f ? ',' + f : '');
}

/** Pesos -> "$236.829 M" (input in ARS, output in millions). */
export function fmtM(pesos: number, d = 0): string {
  if (!Number.isFinite(pesos)) return '—';
  const m = pesos / 1e6;
  const body = fmtNum(Math.abs(m), d);
  const isZero = Number(Math.abs(m).toFixed(d)) === 0;
  return (m < 0 && !isZero ? '-' : '') + '$' + body + ' M';
}

/** Same as fmtM but always shows the sign: "+$7.328 M" / "-$1.935 M". */
export function fmtMSigned(pesos: number, d = 0): string {
  if (!Number.isFinite(pesos)) return '—';
  const m = pesos / 1e6;
  const isZero = Number(Math.abs(m).toFixed(d)) === 0;
  const sign = isZero ? '' : m < 0 ? '-' : '+';
  return sign + '$' + fmtNum(Math.abs(m), d) + ' M';
}

/** Value already expressed in millions -> "$1.234 M". */
export function fmtMillones(m: number, d = 0): string {
  return fmtM(m * 1e6, d);
}

export function fmtPct(n: number, d = 1): string {
  if (!Number.isFinite(n)) return '—';
  return fmtNum(n, d) + '%';
}

export function fmtPctSigned(n: number, d = 1): string {
  if (!Number.isFinite(n)) return '—';
  const isZero = Number(Math.abs(n).toFixed(d)) === 0;
  return (isZero ? '' : n < 0 ? '-' : '+') + fmtNum(Math.abs(n), d) + '%';
}

export function fmtUSD(n: number): string {
  return 'US$' + fmtNum(n, 0);
}

/** Units with adaptive precision: 3,4 / 12,8 / 1.204. */
export function fmtUnits(n: number): string {
  if (!Number.isFinite(n)) return '—';
  if (n >= 100) return fmtNum(n, 0);
  if (n >= 10) return fmtNum(n, 1);
  return fmtNum(n, 2);
}

/** "SERVICIOS NO PERSONALES" -> "Servicios no personales". */
export function prettyName(s: string): string {
  const lower = s.toLowerCase().trim();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

export function truncate(s: string, max: number): string {
  return s.length > max ? s.slice(0, max - 1).trimEnd() + '…' : s;
}

/** Lowercase + strip accents for accent-insensitive search. */
export function normalizeText(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

/** Annualisation factor for 9-month (3T) executed figures. */
export const ANUALIZACION = 4 / 3;
