import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calculator,
  Edit3,
  ExternalLink,
  Paperclip,
  Plus,
  Ruler,
  Upload,
} from 'lucide-react';
import { Quote, UserProfile } from '../../types';
import { CrmR26Entry, PIPELINE_NAMES } from '../../types/crm';
import { canWriteRecord, CrmSnapshot, shortDate } from '../../utils/crmApi';
import { formatMoneyRounded } from '../../utils/storage';
import { compressImageToBlob, STORAGE_BUCKET, supabase } from '../../utils/supabase';

interface CrmOpportunityFileViewProps {
  user: UserProfile;
  snapshot: CrmSnapshot;
  quotes: Quote[];
  oppId: string;
  onBack: () => void;
  onOpenQuote: (quoteId: string) => void;
  onOpenQuoteFromOpp: (oppId: string) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const CrmOpportunityFileView: React.FC<CrmOpportunityFileViewProps> = ({
  user,
  snapshot,
  quotes,
  oppId,
  onBack,
  onOpenQuote,
  onOpenQuoteFromOpp,
  onToast,
}) => {
  const [tab, setTab] = useState<'summary' | 'surfaces' | 'docs' | 'notes'>('summary');
  const [entries, setEntries] = useState<CrmR26Entry[]>([]);
  const [docs, setDocs] = useState<{ name: string; path: string; signedUrl: string }[]>([]);
  const [surfaceUrls, setSurfaceUrls] = useState<Record<string, string>>({});
  const [loadingEntries, setLoadingEntries] = useState(false);

  // Add/Edit Surface
  const [editingSurfaceId, setEditingSurfaceId] = useState<string | null>(null);
  const [surfTitle, setSurfTitle] = useState('');
  const [surfMaterial, setSurfMaterial] = useState('');
  const [surfWidth, setSurfWidth] = useState('');
  const [surfHeight, setSurfHeight] = useState('');
  const [surfDeduction, setSurfDeduction] = useState('0');
  const [surfWaste, setSurfWaste] = useState('10');
  const [surfNotes, setSurfNotes] = useState('');

  // Add Note / Visit
  const [noteKind, setNoteKind] = useState<'nota' | 'visita'>('nota');
  const [noteTitle, setNoteTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [visitDate, setVisitDate] = useState('');

  // Doc upload
  const [docKind, setDocKind] = useState<
    'Cotizacion' | 'Render' | 'Foto' | 'Plano' | 'Levantamiento' | 'Contrato' | 'Pago' | 'Ficha' | 'Otro'
  >('Plano');
  const [uploading, setUploading] = useState(false);

  const opp = useMemo(
    () => snapshot.opportunities.find((o) => o.id === oppId),
    [snapshot.opportunities, oppId]
  );

  const linkedQuotes = useMemo(
    () => quotes.filter((q) => q.opportunity_id === oppId),
    [quotes, oppId]
  );

  const loadExpediente = async () => {
    if (!supabase || !oppId) return;
    setLoadingEntries(true);
    try {
      const { data: entData } = await supabase
        .from('crm_r26_entries')
        .select('*')
        .eq('opportunity_id', oppId)
        .order('created_at', { ascending: false });

      const rows = (entData || []) as CrmR26Entry[];
      setEntries(rows);

      // Load docs
      const docKinds = [
        'Cotizacion',
        'Render',
        'Foto',
        'Plano',
        'Levantamiento',
        'Contrato',
        'Pago',
        'Ficha',
        'Otro',
        'Seguimiento',
      ];
      const loadedDocs: { name: string; path: string; signedUrl: string }[] = [];
      for (const dk of docKinds) {
        const prefix = `opportunity/${oppId}/${dk}`;
        const { data: files } = await supabase.storage.from(STORAGE_BUCKET).list(prefix, { limit: 30 });
        if (Array.isArray(files)) {
          for (const f of files) {
            if (!f.name || f.name.startsWith('.')) continue;
            const path = `${prefix}/${f.name}`;
            const { data: signed } = await supabase.storage
              .from(STORAGE_BUCKET)
              .createSignedUrl(path, 3600);
            loadedDocs.push({
              name: `${dk} · ${f.name}`,
              path,
              signedUrl: signed?.signedUrl || '',
            });
          }
        }
      }
      setDocs(loadedDocs);

      // Load surface photos (antes/1..5, render/1, despues/1)
      const surfaceIds = rows.filter((r) => r.kind === 'superficie').map((r) => r.id);
      const urlDict: Record<string, string> = {};
      for (const sid of surfaceIds) {
        const slots = ['antes/1', 'antes/2', 'antes/3', 'render/1', 'despues/1'];
        const paths = slots.map((s) => `surface/${sid}/${s}`);
        const { data: signedList } = await supabase.storage
          .from(STORAGE_BUCKET)
          .createSignedUrls(paths, 3600);
        if (Array.isArray(signedList)) {
          signedList.forEach((item) => {
            if (item.path && item.signedUrl) {
              urlDict[item.path] = item.signedUrl;
            }
          });
        }
      }
      setSurfaceUrls(urlDict);
    } finally {
      setLoadingEntries(false);
    }
  };

  useEffect(() => {
    loadExpediente();
  }, [oppId]);

  if (!opp) {
    return (
      <div className="p-6 max-w-5xl mx-auto space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="text-xs font-semibold text-slate-600 hover:text-slate-900 flex items-center gap-1"
        >
          <ArrowLeft className="w-4 h-4" /> Volver
        </button>
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
          Oportunidad no encontrada en tu ámbito.
        </div>
      </div>
    );
  }

  const editable = canWriteRecord(
    user.role,
    user.store_name,
    user.id,
    opp.branchName,
    opp.owner_id
  );

  const handleSaveSurface = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !surfTitle.trim()) return;
    const w = Number(surfWidth || 0);
    const h = Number(surfHeight || 0);
    const ded = Number(surfDeduction || 0);
    const waste = Number(surfWaste || 10);

    try {
      if (editingSurfaceId) {
        const { error } = await supabase.rpc('crm_r28_edit_surface', {
          p_id: editingSurfaceId,
          p_title: surfTitle.trim(),
          p_material: surfMaterial.trim(),
          p_width: w,
          p_height: h,
          p_deduction: ded,
          p_waste: waste,
          p_notes: surfNotes.trim(),
        });
        if (error) throw new Error(error.message);
        onToast('Superficie actualizada', 'success');
      } else {
        const { error } = await supabase.from('crm_r26_entries').insert({
          opportunity_id: oppId,
          kind: 'superficie',
          title: surfTitle.trim(),
          material: surfMaterial.trim(),
          width_m: w,
          height_m: h,
          deduction_m2: ded,
          waste_pct: waste,
          notes: surfNotes.trim(),
        });
        if (error) throw new Error(error.message);
        onToast('Superficie agregada al levantamiento', 'success');
      }

      setEditingSurfaceId(null);
      setSurfTitle('');
      setSurfMaterial('');
      setSurfWidth('');
      setSurfHeight('');
      setSurfDeduction('0');
      setSurfWaste('10');
      setSurfNotes('');
      await loadExpediente();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Error al guardar superficie', 'error');
    }
  };

  const handleSurfacePhotoUpload = async (
    surfaceId: string,
    slotPath: string,
    file: File
  ) => {
    if (!supabase) return;
    try {
      const { blob, contentType } = await compressImageToBlob(file);
      const fullPath = `surface/${surfaceId}/${slotPath}`;
      const { error } = await supabase.storage
        .from(STORAGE_BUCKET)
        .upload(fullPath, blob, { upsert: true, contentType });
      if (error) throw new Error(error.message);
      onToast('Fotografía de superficie guardada', 'success');
      await loadExpediente();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Error al subir foto', 'error');
    }
  };

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !noteTitle.trim()) return;
    try {
      const { error } = await supabase.from('crm_r26_entries').insert({
        opportunity_id: oppId,
        kind: noteKind,
        title: noteTitle.trim(),
        notes: noteBody.trim(),
        visit_date: noteKind === 'visita' && visitDate ? visitDate : null,
      });
      if (error) throw new Error(error.message);
      setNoteTitle('');
      setNoteBody('');
      setVisitDate('');
      onToast('Entrada agregada al expediente', 'success');
      await loadExpediente();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Error al guardar nota', 'error');
    }
  };

  const handleUploadDoc = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !supabase) return;
    setUploading(true);
    try {
      const safeName = file.name.replace(/[^a-zA-Z0-9_.-]/g, '_');
      const fullPath = `opportunity/${oppId}/${docKind}/${Date.now()}_${safeName}`;
      const { error } = await supabase.storage
        .from(STORAGE_BUCKET)
        .upload(fullPath, file, { upsert: true, contentType: file.type });
      if (error) throw new Error(error.message);
      onToast('Archivo subido al expediente del proyecto', 'success');
      await loadExpediente();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Error al subir documento', 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const surfaces = entries.filter((e) => e.kind === 'superficie');
  const notesList = entries.filter((e) => e.kind !== 'superficie');

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <button
            type="button"
            onClick={onBack}
            className="text-xs font-semibold text-slate-500 hover:text-slate-900 flex items-center gap-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Volver a oportunidades
          </button>
          <h1 className="text-2xl font-display font-bold text-slate-900">{opp.title}</h1>
          <p className="text-xs text-slate-500">
            {opp.clientName} · {PIPELINE_NAMES[opp.pipeline]} · Etapa: {opp.stage} ·{' '}
            {opp.branchName} ·{' '}
            <span className="font-bold text-slate-800 tabular-nums">
              {formatMoneyRounded(opp.amount_mxn)}
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={() => onOpenQuoteFromOpp(opp.id)}
          className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Calculator className="w-4 h-4" />
          Cotizar en Express
        </button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-3 text-xs">
        {(
          [
            ['summary', 'Resumen y Cotizaciones'],
            ['surfaces', `Superficies (${surfaces.length})`],
            ['docs', `Documentos (${docs.length})`],
            ['notes', `Historial y Notas (${notesList.length})`],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`px-3.5 py-2 rounded-lg font-semibold whitespace-nowrap ${
              tab === k
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loadingEntries && (
        <p className="text-xs text-slate-500">Cargando expediente de proyecto...</p>
      )}

      {tab === 'summary' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-xs">
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900">Detalle Comercial</h2>
            <p className="text-slate-700 leading-relaxed">
              {opp.description || 'Sin descripción de alcance.'}
            </p>
            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
              <div>
                <p className="text-slate-400">Responsable</p>
                <p className="font-semibold text-slate-800">{opp.ownerName}</p>
              </div>
              <div>
                <p className="text-slate-400">Próximo seguimiento</p>
                <p className="font-semibold text-slate-800">{shortDate(opp.dueDate)}</p>
              </div>
              <div>
                <p className="text-slate-400">Folio Microsip</p>
                <p className="font-semibold text-slate-800">{opp.microsip_folio || '—'}</p>
              </div>
              <div>
                <p className="text-slate-400">Estado</p>
                <p className="font-semibold text-slate-800 uppercase">{opp.status}</p>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">
                Cotizaciones Express Vinculadas ({linkedQuotes.length})
              </h2>
            </div>
            {linkedQuotes.length === 0 ? (
              <p className="text-slate-400 py-4">
                No hay cotizaciones técnicas enlazadas a esta oportunidad todavía. Usa el botón "Cotizar en Express".
              </p>
            ) : (
              <div className="space-y-2">
                {linkedQuotes.map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => onOpenQuote(q.id)}
                    className="w-full p-3 rounded-lg border border-slate-200 hover:bg-slate-50 text-left flex items-center justify-between"
                  >
                    <div>
                      <p className="font-bold text-slate-900">{q.folio}</p>
                      <p className="text-[11px] text-slate-500">
                        {q.rooms.length} áreas · {q.status}
                      </p>
                    </div>
                    <span className="font-bold text-slate-900 tabular-nums">
                      {formatMoneyRounded(q.total_mxn || 0)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'surfaces' && (
        <div className="space-y-5 text-xs">
          {editable && (
            <form
              onSubmit={handleSaveSurface}
              className="bg-white rounded-xl border border-slate-200 p-5 space-y-3"
            >
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Ruler className="w-4 h-4 text-slate-500" />
                {editingSurfaceId ? 'Editar superficie' : 'Agregar superficie medida (R28)'}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  value={surfTitle}
                  onChange={(e) => setSurfTitle(e.target.value)}
                  placeholder="Ej. Muro sala principal *"
                  className="px-3 py-2 border border-slate-200 rounded-lg"
                />
                <input
                  type="text"
                  value={surfMaterial}
                  onChange={(e) => setSurfMaterial(e.target.value)}
                  placeholder="Material propuesto (Ej. Lambrín WPC)"
                  className="px-3 py-2 border border-slate-200 rounded-lg sm:col-span-2"
                />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Ancho (m)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={surfWidth}
                    onChange={(e) => setSurfWidth(e.target.value)}
                    className="w-full px-3 py-1.5 border border-slate-200 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Alto / Largo (m)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={surfHeight}
                    onChange={(e) => setSurfHeight(e.target.value)}
                    className="w-full px-3 py-1.5 border border-slate-200 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Descuentos (m²)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={surfDeduction}
                    onChange={(e) => setSurfDeduction(e.target.value)}
                    className="w-full px-3 py-1.5 border border-slate-200 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Merma (%)
                  </label>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    value={surfWaste}
                    onChange={(e) => setSurfWaste(e.target.value)}
                    className="w-full px-3 py-1.5 border border-slate-200 rounded-lg tabular-nums"
                  />
                </div>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={surfNotes}
                  onChange={(e) => setSurfNotes(e.target.value)}
                  placeholder="Observaciones técnicas (bastidor, contactos, zoclo...)"
                  className="flex-1 px-3 py-2 border border-slate-200 rounded-lg"
                />
                {editingSurfaceId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingSurfaceId(null);
                      setSurfTitle('');
                    }}
                    className="px-3 py-2 rounded-lg border border-slate-200 font-semibold"
                  >
                    Cancelar
                  </button>
                )}
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold hover:bg-slate-800"
                >
                  {editingSurfaceId ? 'Guardar edición' : 'Agregar superficie'}
                </button>
              </div>
            </form>
          )}

          {surfaces.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-slate-400">
              Sin superficies registradas aún.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {surfaces.map((s) => {
                const netM2 = Math.max(
                  0,
                  (s.width_m || 0) * (s.height_m || 0) - (s.deduction_m2 || 0)
                );
                const grossM2 = netM2 * (1 + (s.waste_pct || 0) / 100);
                return (
                  <div key={s.id} className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">{s.title}</h3>
                        <p className="text-slate-500">
                          {s.material || 'Material por definir'} · {s.width_m || 0}m ×{' '}
                          {s.height_m || 0}m ·{' '}
                          <span className="font-semibold text-slate-800 tabular-nums">
                            {grossM2.toFixed(2)} m² c/merma
                          </span>
                        </p>
                      </div>
                      {editable && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingSurfaceId(s.id);
                            setSurfTitle(s.title);
                            setSurfMaterial(s.material || '');
                            setSurfWidth(String(s.width_m || ''));
                            setSurfHeight(String(s.height_m || ''));
                            setSurfDeduction(String(s.deduction_m2 || '0'));
                            setSurfWaste(String(s.waste_pct || '10'));
                            setSurfNotes(s.notes || '');
                          }}
                          className="p-1.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-50"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    {s.notes && <p className="text-slate-600">{s.notes}</p>}

                    {/* Photos: antes/1, render/1, despues/1 */}
                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100">
                      {[
                        ['antes/1', 'Antes'],
                        ['render/1', 'Render'],
                        ['despues/1', 'Después'],
                      ].map(([slot, label]) => {
                        const key = `surface/${s.id}/${slot}`;
                        const url = surfaceUrls[key];
                        return (
                          <div key={slot} className="space-y-1">
                            <p className="text-[11px] font-semibold text-slate-600">{label}</p>
                            {url ? (
                              <a href={url} target="_blank" rel="noreferrer" className="block">
                                <img
                                  src={url}
                                  alt={label}
                                  className="w-full h-20 object-cover rounded-lg border border-slate-200"
                                />
                              </a>
                            ) : (
                              <div className="w-full h-20 rounded-lg border border-dashed border-slate-200 bg-slate-50 flex items-center justify-center text-[10px] text-slate-400">
                                Sin foto
                              </div>
                            )}
                            {editable && (
                              <label className="block text-center py-1 rounded border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer text-[10px] font-semibold">
                                <Upload className="w-3 h-3 inline mr-1" /> Subir
                                <input
                                  type="file"
                                  accept="image/*"
                                  className="hidden"
                                  onChange={(ev) => {
                                    const f = ev.target.files?.[0];
                                    if (f) handleSurfacePhotoUpload(s.id, slot, f);
                                    ev.target.value = '';
                                  }}
                                />
                              </label>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'docs' && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 text-xs">
          {editable && (
            <div className="flex flex-wrap items-center gap-2 pb-3 border-b border-slate-100">
              <select
                value={docKind}
                onChange={(e) => setDocKind(e.target.value as any)}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                {[
                  'Cotizacion',
                  'Render',
                  'Foto',
                  'Plano',
                  'Levantamiento',
                  'Contrato',
                  'Pago',
                  'Ficha',
                  'Otro',
                ].map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
              <label className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold cursor-pointer hover:bg-slate-800 flex items-center gap-1.5">
                <Paperclip className="w-3.5 h-3.5" />
                {uploading ? 'Subiendo archivo...' : 'Adjuntar documento al proyecto'}
                <input
                  type="file"
                  accept="image/*,.pdf"
                  disabled={uploading}
                  onChange={handleUploadDoc}
                  className="hidden"
                />
              </label>
            </div>
          )}
          {docs.length === 0 ? (
            <p className="text-slate-400 py-6 text-center">Sin documentos en Storage aún.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {docs.map((d) => (
                <div key={d.path} className="py-2.5 flex items-center justify-between gap-3">
                  <span className="font-medium text-slate-800 truncate">{d.name}</span>
                  {d.signedUrl && (
                    <a
                      href={d.signedUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-blue-700 hover:underline font-semibold flex items-center gap-1 shrink-0"
                    >
                      Abrir <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'notes' && (
        <div className="space-y-4 text-xs">
          {editable && (
            <form
              onSubmit={handleSaveNote}
              className="bg-white rounded-xl border border-slate-200 p-4 space-y-3"
            >
              <div className="flex flex-wrap gap-2">
                <select
                  value={noteKind}
                  onChange={(e) => setNoteKind(e.target.value as any)}
                  className="px-3 py-1.5 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="nota">Nota de obra / proyecto</option>
                  <option value="visita">Registro de visita técnica</option>
                </select>
                {noteKind === 'visita' && (
                  <input
                    type="date"
                    value={visitDate}
                    onChange={(e) => setVisitDate(e.target.value)}
                    className="px-3 py-1.5 border border-slate-200 rounded-lg"
                  />
                )}
                <input
                  type="text"
                  required
                  value={noteTitle}
                  onChange={(e) => setNoteTitle(e.target.value)}
                  placeholder="Título breve *"
                  className="flex-1 min-w-[200px] px-3 py-1.5 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={noteBody}
                  onChange={(e) => setNoteBody(e.target.value)}
                  placeholder="Detalles..."
                  className="flex-1 px-3 py-2 border border-slate-200 rounded-lg"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Guardar
                </button>
              </div>
            </form>
          )}

          <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
            {notesList.length === 0 ? (
              <p className="p-6 text-center text-slate-400">Sin entradas históricas.</p>
            ) : (
              notesList.map((n) => (
                <div key={n.id} className="p-4 flex items-start justify-between gap-3">
                  <div>
                    <p className="font-bold text-slate-900">
                      {n.kind.toUpperCase()} · {n.title}
                    </p>
                    {n.notes && <p className="text-slate-700 mt-1">{n.notes}</p>}
                  </div>
                  <span className="text-[11px] text-slate-400 shrink-0">
                    {shortDate(n.visit_date || n.created_at)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
