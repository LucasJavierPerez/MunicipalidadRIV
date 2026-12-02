import { useEffect, useMemo, useRef, useState } from 'react';
import { MapPin, Pencil, Trash2, X } from 'lucide-react';
import type { CategoriaRelevamiento, ReporteTerritorial, SeveridadRelevamiento } from '../types/mapa';
import { CATEGORIAS, CATEGORIA_BY_ID, FUENTES_SUGERIDAS, SEVERIDADES } from './lenses';
import { findVecinalAt, type VecinalFeature } from './geoUtils';
import { newId, todayISO } from './relevamientoStore';
import { fmtFecha } from './format';

/* ------------------------------------------------------------------ form */

interface ModalProps {
  /** Existing report when editing; otherwise only the clicked coordinates. */
  initial: Partial<ReporteTerritorial> & { lat: number; lng: number };
  editing: boolean;
  vecinales: VecinalFeature[];
  onSave: (r: ReporteTerritorial) => void;
  onCancel: () => void;
}

const inputCls =
  'w-full bg-[#0b0f14] border border-slate-700 rounded-md px-2.5 py-1.5 text-sm text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-sky-500/70 focus:ring-1 focus:ring-sky-500/40';
const labelCls = 'block text-xs font-medium text-slate-300 mb-1';

export function ReporteModal({ initial, editing, vecinales, onSave, onCancel }: ModalProps) {
  const [titulo, setTitulo] = useState(initial.titulo ?? '');
  const [categoria, setCategoria] = useState<CategoriaRelevamiento>(initial.categoria ?? 'calle_deteriorada');
  const [severidad, setSeveridad] = useState<SeveridadRelevamiento>(initial.severidad ?? 'media');
  const [descripcion, setDescripcion] = useState(initial.descripcion ?? '');
  const [fuente, setFuente] = useState(initial.fuente ?? 'Relevamiento vecinal');
  const [fecha, setFecha] = useState(initial.fecha ?? todayISO());
  const [lat, setLat] = useState(initial.lat.toFixed(6));
  const [lng, setLng] = useState(initial.lng.toFixed(6));
  const tituloRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    tituloRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  const latN = Number(lat.replace(',', '.'));
  const lngN = Number(lng.replace(',', '.'));
  const coordsOk = Number.isFinite(latN) && Number.isFinite(lngN) && Math.abs(latN) <= 90 && Math.abs(lngN) <= 180;
  const vecinal = useMemo(() => (coordsOk ? findVecinalAt(lngN, latN, vecinales) : null), [coordsOk, lngN, latN, vecinales]);
  const canSave = coordsOk && titulo.trim().length > 0;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave) return;
    onSave({
      id: initial.id ?? newId(),
      titulo: titulo.trim(),
      categoria,
      severidad,
      descripcion: descripcion.trim(),
      vecinalId: vecinal?.properties.id,
      vecinalNombre: vecinal?.properties.nombre,
      lat: latN,
      lng: lngN,
      fecha,
      fuente: fuente.trim() || 'Sin especificar',
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={editing ? 'Editar reporte' : 'Registrar problema'}
    >
      <form
        onSubmit={submit}
        className="w-full max-w-lg max-h-[calc(100vh-1.5rem)] overflow-y-auto rounded-xl border border-slate-700/80 bg-[#0d1219] shadow-2xl shadow-black/60"
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800">
          <div>
            <div className="text-sm font-semibold text-slate-100">{editing ? 'Editar reporte' : 'Registrar problema en el mapa'}</div>
            <div className="text-xs text-slate-300">Relevamiento propio · se guarda solo en este navegador</div>
          </div>
          <button type="button" onClick={onCancel} className="p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-slate-800" aria-label="Cerrar">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div className="rounded-lg bg-[#0b0f14] border border-slate-800 px-3 py-2 flex items-start gap-2">
            <MapPin className="w-4 h-4 text-sky-400 mt-0.5 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-[13px] text-slate-300">
                {coordsOk ? (
                  vecinal ? (
                    <>
                      Vecinal detectada: <span className="font-semibold text-emerald-300">{vecinal.properties.nombre}</span>{' '}
                      <span className="text-slate-300 font-mono-num">#{vecinal.properties.codvec}</span>
                    </>
                  ) : (
                    <span className="text-amber-300">Fuera de las 63 vecinales oficiales (se guarda sin vecinal)</span>
                  )
                ) : (
                  <span className="text-red-300">Coordenadas inválidas</span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2 mt-2">
                <div>
                  <label className={labelCls} htmlFor="rep-lat">Latitud</label>
                  <input id="rep-lat" className={inputCls + ' font-mono-num'} value={lat} onChange={(e) => setLat(e.target.value)} inputMode="decimal" />
                </div>
                <div>
                  <label className={labelCls} htmlFor="rep-lng">Longitud</label>
                  <input id="rep-lng" className={inputCls + ' font-mono-num'} value={lng} onChange={(e) => setLng(e.target.value)} inputMode="decimal" />
                </div>
              </div>
            </div>
          </div>

          <div>
            <label className={labelCls} htmlFor="rep-titulo">Título</label>
            <input
              id="rep-titulo"
              ref={tituloRef}
              className={inputCls}
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              placeholder="Ej.: Bache profundo en esquina"
              maxLength={120}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls} htmlFor="rep-cat">Categoría</label>
              <select id="rep-cat" className={inputCls} value={categoria} onChange={(e) => setCategoria(e.target.value as CategoriaRelevamiento)}>
                {CATEGORIAS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <span className={labelCls}>Severidad</span>
              <div className="grid grid-cols-3 gap-1 p-0.5 rounded-md bg-[#0b0f14] border border-slate-700">
                {SEVERIDADES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSeveridad(s.id)}
                    className={`py-1 rounded text-[13px] font-medium transition-colors ${
                      severidad === s.id
                        ? s.id === 'alta'
                          ? 'bg-red-500/25 text-red-200'
                          : s.id === 'media'
                            ? 'bg-amber-500/25 text-amber-200'
                            : 'bg-sky-500/25 text-sky-200'
                        : 'text-slate-300 hover:text-slate-200'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className={labelCls} htmlFor="rep-desc">Descripción</label>
            <textarea
              id="rep-desc"
              className={inputCls + ' resize-y min-h-[72px]'}
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
              placeholder="Qué pasa, desde cuándo, a cuánta gente afecta…"
              maxLength={1000}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls} htmlFor="rep-fuente">Fuente</label>
              <input id="rep-fuente" className={inputCls} value={fuente} onChange={(e) => setFuente(e.target.value)} list="rep-fuentes" maxLength={120} />
              <datalist id="rep-fuentes">
                {FUENTES_SUGERIDAS.map((f) => (
                  <option key={f} value={f} />
                ))}
              </datalist>
            </div>
            <div>
              <label className={labelCls} htmlFor="rep-fecha">Fecha</label>
              <input id="rep-fecha" type="date" className={inputCls + ' font-mono-num'} value={fecha} onChange={(e) => setFecha(e.target.value)} />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-slate-800">
          <button type="button" onClick={onCancel} className="px-3 py-1.5 rounded-md text-[13px] font-medium text-slate-300 hover:bg-slate-800">
            Cancelar
          </button>
          <button
            type="submit"
            disabled={!canSave}
            className="px-3.5 py-1.5 rounded-md text-[13px] font-semibold bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {editing ? 'Guardar cambios' : 'Guardar reporte'}
          </button>
        </div>
      </form>
    </div>
  );
}

/* ---------------------------------------------------------------- detail */

interface DetalleProps {
  reporte: ReporteTerritorial;
  onEdit: () => void;
  onDelete: () => void;
  onClose: () => void;
}

const SEV_STYLE: Record<SeveridadRelevamiento, string> = {
  alta: 'bg-red-500/20 text-red-200 border-red-500/40',
  media: 'bg-amber-500/20 text-amber-200 border-amber-500/40',
  baja: 'bg-sky-500/20 text-sky-200 border-sky-500/40',
};

export function ReporteDetalle({ reporte, onEdit, onDelete, onClose }: DetalleProps) {
  const [confirm, setConfirm] = useState(false);
  const cat = CATEGORIA_BY_ID[reporte.categoria];
  useEffect(() => setConfirm(false), [reporte.id]);

  return (
    <div className="rounded-xl border border-slate-700/85 bg-[#0e141e]/[0.98] shadow-2xl shadow-black/60 w-[min(22rem,calc(100vw-1.5rem))] [transform:translateZ(0)] [backface-visibility:hidden]">
      <div className="flex items-start gap-2 px-3.5 pt-3">
        <span className="mt-1 w-2.5 h-2.5 rounded-full shrink-0 ring-2 ring-white/80" style={{ background: cat.color }} />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold text-slate-100 leading-snug">{reporte.titulo}</div>
          <div className="text-xs text-slate-300">{cat.label}</div>
        </div>
        <button onClick={onClose} className="p-1 rounded-md text-slate-300 hover:text-white hover:bg-slate-800" aria-label="Cerrar">
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="px-3.5 py-2.5 space-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={`px-2 py-0.5 rounded-full border text-xs font-semibold uppercase tracking-wide ${SEV_STYLE[reporte.severidad]}`}>
            Severidad {reporte.severidad}
          </span>
          <span className="text-xs font-mono-num text-slate-300">{fmtFecha(reporte.fecha)}</span>
        </div>
        {reporte.descripcion && <p className="text-[13px] text-slate-300 leading-relaxed whitespace-pre-wrap">{reporte.descripcion}</p>}
        <dl className="text-xs grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
          <dt className="text-slate-300">Vecinal</dt>
          <dd className="text-slate-200">{reporte.vecinalNombre ?? 'Fuera de vecinales oficiales'}</dd>
          <dt className="text-slate-300">Fuente</dt>
          <dd className="text-slate-200">{reporte.fuente}</dd>
          <dt className="text-slate-300">Coord.</dt>
          <dd className="text-slate-300 font-mono-num">
            {reporte.lat.toFixed(5)}, {reporte.lng.toFixed(5)}
          </dd>
        </dl>
      </div>
      <div className="flex items-center justify-end gap-1.5 px-3.5 py-2.5 border-t border-slate-800">
        <button onClick={onEdit} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[13px] text-slate-200 hover:bg-slate-800">
          <Pencil className="w-3 h-3" /> Editar
        </button>
        {confirm ? (
          <>
            <button onClick={() => setConfirm(false)} className="px-2.5 py-1 rounded-md text-[13px] text-slate-300 hover:bg-slate-800">
              No
            </button>
            <button onClick={onDelete} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[13px] font-semibold bg-red-500/90 text-white hover:bg-red-500">
              <Trash2 className="w-3 h-3" /> Confirmar borrado
            </button>
          </>
        ) : (
          <button onClick={() => setConfirm(true)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[13px] text-red-300 hover:bg-red-500/15">
            <Trash2 className="w-3 h-3" /> Eliminar
          </button>
        )}
      </div>
    </div>
  );
}
