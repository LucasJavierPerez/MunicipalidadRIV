import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, Check, Link2, X } from 'lucide-react';
import { buildShareUrl } from './graphUtils';
import { GROUP_META, groupColor, withAlpha, type GrafoNode } from './types';

interface Props {
  node: GrafoNode;
  backlinks: GrafoNode[];
  resolve: (target: string) => GrafoNode | undefined;
  onNavigate: (id: string) => void;
  onClose: () => void;
}

/* ───────────────────────── inline rendering ───────────────────────── */

interface InlineCtx {
  resolve: (target: string) => GrafoNode | undefined;
  onNavigate: (id: string) => void;
}

function WikiPill({ target, alias, ctx }: { target: string; alias?: string; ctx: InlineCtx }) {
  const clean = target.split('#')[0].trim();
  const node = ctx.resolve(clean);
  const text = alias?.trim() || clean;
  if (!node) {
    return (
      <span
        className="inline-block px-1.5 py-px mx-px rounded-md border border-dashed border-slate-600 text-slate-300 text-[13px] align-baseline"
        title="Esta nota todavía no existe en el vault"
      >
        {text}
      </span>
    );
  }
  const color = groupColor(node.group);
  return (
    <button
      type="button"
      onClick={() => ctx.onNavigate(node.id)}
      title={`${GROUP_META[node.group].label} · ${node.degree} conexiones`}
      className="inline px-1.5 py-px mx-px rounded-md border text-[13px] leading-[1.7] text-left align-baseline hover:brightness-125 transition-[filter]"
      style={{
        color,
        borderColor: withAlpha(color, 0.45),
        background: withAlpha(color, 0.12),
      }}
    >
      {text}
    </button>
  );
}

const INLINE_RE =
  /\[\[([^\]]+)\]\]|\*\*(.+?)\*\*|`([^`]+)`|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g;

function renderInline(text: string, ctx: InlineCtx): ReactNode[] {
  const out: ReactNode[] = [];
  const re = new RegExp(INLINE_RE.source, 'g');
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const key = `i${i++}`;
    if (m[1] !== undefined) {
      const [target, alias] = m[1].split('|');
      out.push(<WikiPill key={key} target={target} alias={alias} ctx={ctx} />);
    } else if (m[2] !== undefined) {
      out.push(
        <strong key={key} className="font-semibold text-white">
          {renderInline(m[2], ctx)}
        </strong>,
      );
    } else if (m[3] !== undefined) {
      out.push(
        <code
          key={key}
          className="font-code px-1.5 py-px rounded bg-slate-900 border border-slate-700/80 text-sky-200 text-[13px]"
        >
          {m[3]}
        </code>,
      );
    } else {
      out.push(
        <a
          key={key}
          href={m[5]}
          target="_blank"
          rel="noreferrer"
          className="text-sky-300 underline underline-offset-2 hover:text-sky-200"
        >
          {m[4]}
        </a>,
      );
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/* ───────────────────────── block rendering ───────────────────────── */

/** Splits a table row on `|`, ignoring pipes inside `[[...]]` and `` `...` ``. */
function splitRow(line: string): string[] {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  const cells: string[] = [];
  let cur = '';
  let wiki = 0;
  let tick = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '[' && s[i + 1] === '[') wiki++;
    if (c === ']' && s[i + 1] === ']' && wiki > 0) wiki--;
    if (c === '`') tick = !tick;
    if (c === '|' && wiki === 0 && !tick) {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += c;
    }
  }
  cells.push(cur.trim());
  return cells;
}

const TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
const LIST_ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;

function renderMarkdown(src: string, ctx: InlineCtx): ReactNode[] {
  const lines = src.replace(/\r\n?/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;
  let key = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }

    // Headings.
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    if (h) {
      const level = h[1].length;
      const content = renderInline(h[2].trim(), ctx);
      if (level === 1) {
        blocks.push(
          <h1 key={key++} className="text-[22px] leading-tight font-bold text-white mb-3 mt-1">
            {content}
          </h1>,
        );
      } else if (level === 2) {
        blocks.push(
          <h2
            key={key++}
            className="text-[17px] leading-snug font-semibold text-slate-100 mt-6 mb-2.5 pb-1.5 border-b border-slate-700/80"
          >
            {content}
          </h2>,
        );
      } else {
        blocks.push(
          <h3 key={key++} className="text-[15px] font-semibold text-slate-100 mt-4 mb-2">
            {content}
          </h3>,
        );
      }
      i++;
      continue;
    }

    // Horizontal rule.
    if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
      blocks.push(<hr key={key++} className="my-5 border-slate-700/80" />);
      i++;
      continue;
    }

    // Table.
    if (line.trim().startsWith('|') && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1])) {
      const header = splitRow(line);
      const aligns = splitRow(lines[i + 1]).map((c) =>
        c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : 'left',
      );
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(splitRow(lines[i]));
        i++;
      }
      const alignClass = (idx: number) =>
        aligns[idx] === 'right' ? 'text-right' : aligns[idx] === 'center' ? 'text-center' : 'text-left';
      blocks.push(
        <div
          key={key++}
          className="my-3 overflow-x-auto rounded-lg border border-slate-700/80 bg-[#0b0f14]"
        >
          <table className="min-w-full text-[13px] font-mono-num border-collapse">
            <thead>
              <tr className="bg-slate-900">
                {header.map((c, ci) => (
                  <th
                    key={ci}
                    className={`px-3 py-2 font-semibold text-slate-100 whitespace-nowrap border-b border-slate-700/80 ${alignClass(ci)}`}
                  >
                    {renderInline(c, ctx)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri} className="border-b border-slate-800/80 last:border-b-0">
                  {header.map((_, ci) => (
                    <td
                      key={ci}
                      className={`px-3 py-1.5 text-slate-200 whitespace-nowrap ${alignClass(ci)}`}
                    >
                      {renderInline(r[ci] ?? '', ctx)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // Blockquote.
    if (/^\s*>/.test(line)) {
      const parts: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) {
        parts.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      blocks.push(
        <blockquote
          key={key++}
          className="my-3 pl-3.5 pr-3 py-2 border-l-[3px] border-sky-400/70 bg-slate-900/80 rounded-r-lg text-slate-200"
        >
          {parts
            .join('\n')
            .split(/\n{2,}/)
            .map((p, pi) => (
              <p key={pi} className="leading-relaxed">
                {renderInline(p.replace(/\n/g, ' ').trim(), ctx)}
              </p>
            ))}
        </blockquote>,
      );
      continue;
    }

    // Lists.
    if (LIST_ITEM.test(line)) {
      const items: { level: number; ordered: boolean; text: string }[] = [];
      while (i < lines.length) {
        const m = LIST_ITEM.exec(lines[i]);
        if (m) {
          items.push({
            level: Math.min(3, Math.floor(m[1].replace(/\t/g, '  ').length / 2)),
            ordered: /\d/.test(m[2]),
            text: m[3],
          });
          i++;
        } else if (lines[i].trim() && /^\s{2,}\S/.test(lines[i]) && items.length) {
          items[items.length - 1].text += ` ${lines[i].trim()}`; // wrapped continuation
          i++;
        } else break;
      }
      const ordered = items[0].ordered;
      const Tag = ordered ? 'ol' : 'ul';
      blocks.push(
        <Tag key={key++} className="my-2.5 space-y-1.5">
          {items.map((it, ii) => (
            <li
              key={ii}
              className={`leading-relaxed marker:text-slate-400 ${
                it.ordered ? 'list-decimal' : 'list-disc'
              }`}
              style={{ marginLeft: `${1.25 + it.level * 1.25}rem` }}
            >
              {renderInline(it.text, ctx)}
            </li>
          ))}
        </Tag>,
      );
      continue;
    }

    // Paragraph: consecutive plain lines.
    const para: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,4})\s/.test(lines[i]) &&
      !/^\s*>/.test(lines[i]) &&
      !LIST_ITEM.test(lines[i]) &&
      !(lines[i].trim().startsWith('|') && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1]))
    ) {
      para.push(lines[i].trim());
      i++;
    }
    if (para.length === 0) {
      i++; // safety: never loop forever
      continue;
    }
    blocks.push(
      <p key={key++} className="my-2.5 leading-relaxed">
        {renderInline(para.join(' '), ctx)}
      </p>,
    );
  }
  return blocks;
}

/* ───────────────────────── reader component ───────────────────────── */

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

export default function MarkdownNote({ node, backlinks, resolve, onNavigate, onClose }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState<'idle' | 'ok' | 'fail'>('idle');
  const meta = GROUP_META[node.group];

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
    setCopied('idle');
  }, [node.id]);

  useEffect(() => {
    if (copied === 'idle') return;
    const t = window.setTimeout(() => setCopied('idle'), 2200);
    return () => window.clearTimeout(t);
  }, [copied]);

  const ctx: InlineCtx = { resolve, onNavigate };

  const toMapa = node.group === '03_Territorio';
  const toPresupuesto = node.group === '02_Presupuesto' || node.tipo === 'hallazgo';

  const handleCopy = async () => {
    setCopied((await copyText(buildShareUrl(node.id))) ? 'ok' : 'fail');
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="flex items-start justify-between gap-3 px-4 pt-3.5 pb-3 border-b border-slate-700/80">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="inline-flex items-center gap-1.5 text-[12px] font-medium px-2 py-0.5 rounded-full border"
              style={{
                color: meta.color,
                borderColor: withAlpha(meta.color, 0.5),
                background: withAlpha(meta.color, 0.12),
              }}
            >
              <span className="w-2 h-2 rounded-full" style={{ background: meta.color }} />
              {meta.label}
            </span>
            <span className="text-[12px] text-slate-300 font-mono-num">
              {node.degree} {node.degree === 1 ? 'conexión' : 'conexiones'}
            </span>
          </div>
          <div className="mt-1.5 text-[12px] text-slate-400 break-all font-code">{node.path}</div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar nota"
          className="shrink-0 w-8 h-8 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-slate-800 border border-slate-700/80"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="px-4 py-2.5 border-b border-slate-700/80 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-medium bg-slate-800 border border-slate-600 text-slate-100 hover:bg-slate-700 transition-colors"
        >
          {copied === 'ok' ? (
            <Check className="w-3.5 h-3.5 text-emerald-400" />
          ) : (
            <Link2 className="w-3.5 h-3.5" />
          )}
          {copied === 'ok'
            ? '¡Enlace copiado!'
            : copied === 'fail'
              ? 'No se pudo copiar'
              : 'Copiar enlace a esta nota'}
        </button>
        {toMapa && (
          <button
            type="button"
            onClick={() => {
              window.location.hash = '#/mapa';
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-medium bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25 transition-colors"
          >
            Ver en Mapa Territorial <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
        {toPresupuesto && (
          <button
            type="button"
            onClick={() => {
              window.location.hash = '#/presupuesto';
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-medium bg-sky-500/15 border border-sky-500/40 text-sky-300 hover:bg-sky-500/25 transition-colors"
          >
            Ver en Presupuesto y Simulador <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto px-4 py-4 text-[14.5px] text-slate-200">
        {renderMarkdown(node.content, ctx).map((b, i) => (
          <Fragment key={i}>{b}</Fragment>
        ))}

        <section className="mt-7 pt-4 border-t border-slate-700/80">
          <h2 className="text-[15px] font-semibold text-slate-100 mb-2.5">
            Mencionado en <span className="font-mono-num">({backlinks.length})</span>
          </h2>
          {backlinks.length === 0 ? (
            <p className="text-[13px] text-slate-300">Ninguna otra nota enlaza a esta.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {backlinks.map((b) => {
                const color = groupColor(b.group);
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => onNavigate(b.id)}
                    className="px-2 py-0.5 rounded-md border text-[13px] text-left hover:brightness-125 transition-[filter]"
                    style={{
                      color,
                      borderColor: withAlpha(color, 0.45),
                      background: withAlpha(color, 0.12),
                    }}
                  >
                    {b.fullTitle}
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <p className="mt-6 mb-2 text-[12.5px] leading-relaxed text-slate-400 border-t border-slate-800/80 pt-3">
          Estas mismas notas en Markdown viven en la carpeta <span className="font-code">conocimiento/</span>{' '}
          para abrirlas localmente en Obsidian, y están indexadas en{' '}
          <span className="font-code">rag/conocimiento.db</span>.
        </p>
      </div>
    </div>
  );
}
