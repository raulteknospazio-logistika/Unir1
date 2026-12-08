import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calculator,
  Copy,
  ExternalLink,
  FolderOpen,
  MessageCircle,
  Paperclip,
  Plus,
  Send,
} from 'lucide-react';
import { Quote, UserProfile } from '../../types';
import { CrmActivity, CrmClient, CrmLead, CrmOpportunity } from '../../types/crm';
import {
  clientCompleteness,
  CrmSnapshot,
  displayName,
  shortDate,
  todayOffset,
} from '../../utils/crmApi';
import { formatMoneyRounded } from '../../utils/storage';
import { STORAGE_BUCKET, supabase } from '../../utils/supabase';

interface CrmContactFileViewProps {
  user: UserProfile;
  snapshot: CrmSnapshot;
  quotes: Quote[];
  contactRef: { kind: 'lead' | 'client'; id: string };
  onBack: () => void;
  onOpenOppFile: (oppId: string) => void;
  onOpenQuote: (quoteId: string) => void;
  onOpenQuoteFromContact: (payload: {
    kind: 'lead' | 'client';
    id: string;
    name: string;
    phone: string;
    address: string;
    branchId: number;
  }) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const CrmContactFileView: React.FC<CrmContactFileViewProps> = ({
  user,
  snapshot,
  quotes,
  contactRef,
  onBack,
  onOpenOppFile,
  onOpenQuote,
  onOpenQuoteFromContact,
  onRefresh,
  onToast,
}) => {
  const [actKind, setActKind] = useState<'contacto' | 'agenda' | 'nota'>('contacto');
  const [actChannel, setActChannel] = useState('WhatsApp');
  const [actOutcome, setActOutcome] = useState('Interesado');
  const [actDate, setActDate] = useState(todayOffset(1));
  const [actNotes, setActNotes] = useState('');
  const [savingAct, setSavingAct] = useState(false);

  // R25 Docs in Storage
  const [docCategory, setDocCategory] = useState<'Cotizacion' | 'Proyecto' | 'Pago' | 'Otro'>(
    'Cotizacion'
  );
  const [docs, setDocs] = useState<{ name: string; path: string; signedUrl: string }[]>([]);
  const [uploadingDoc, setUploadingDoc] = useState(false);

  const contact: CrmLead | CrmClient | undefined = useMemo(() => {
    if (contactRef.kind === 'client') {
      return snapshot.clients.find((c) => c.id === contactRef.id);
    }
    return snapshot.leads.find((l) => l.id === contactRef.id);
  }, [snapshot, contactRef]);

  const linkedOpps = useMemo(() => {
    return snapshot.opportunities.filter((o) =>
      contactRef.kind === 'client'
        ? o.client_id === contactRef.id
        : o.lead_id === contactRef.id
    );
  }, [snapshot.opportunities, contactRef]);

  const linkedQuotes = useMemo(() => {
    return quotes.filter((q) =>
      contactRef.kind === 'client'
        ? q.client_id === contactRef.id
        : q.lead_id === contactRef.id
    );
  }, [quotes, contactRef]);

  const activities = useMemo(() => {
    return snapshot.activities.filter((a: CrmActivity) =>
      contactRef.kind === 'client'
        ? a.client_id === contactRef.id
        : a.lead_id === contactRef.id
    );
  }, [snapshot.activities, contactRef]);

  const loadStorageDocs = async () => {
    if (!supabase || !contact) return;
    const prefix = `${contactRef.kind}/${contactRef.id}`;
    const cats = ['Cotizacion', 'Proyecto', 'Pago', 'Otro'];
    const found: { name: string; path: string; signedUrl: string }[] = [];
    for (const cat of cats) {
      const folder = `${prefix}/${cat}`;
      const { data } = await supabase.storage.from(STORAGE_BUCKET).list(folder, { limit: 30 });
      if (Array.isArray(data)) {
        for (const f of data) {
          if (!f.name || f.name.startsWith('.')) continue;
          const path = `${folder}/${f.name}`;
          const { data: signed } = await supabase.storage
            .from(STORAGE_BUCKET)
            .createSignedUrl(path, 3600);
          found.push({
            name: `${cat} · ${f.name}`,
            path,
            signedUrl: signed?.signedUrl || '',
          });
        }
      }
    }
    setDocs(found);
  };

  useEffect(() => {
    loadStorageDocs();
  }, [contactRef.kind, contactRef.id]);

  if (!contact) {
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
          Contacto no disponible en tu ámbito.
        </div>
      </div>
    );
  }

  const branchId =
    contactRef.kind === 'client'
      ? (contact as CrmClient).source_branch_id || user.branch_id || 1
      : (contact as CrmLead).branch_id;

  const handleSaveActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !actNotes.trim()) return;
    setSavingAct(true);
    try {
      const { error } = await supabase.from('crm_r13_activities').insert({
        lead_id: contactRef.kind === 'lead' ? contactRef.id : null,
        client_id: contactRef.kind === 'client' ? contactRef.id : null,
        kind: actKind,
        channel: actKind === 'contacto' ? actChannel : null,
        outcome: actKind === 'contacto' ? actOutcome : null,
        notes: actNotes.trim(),
        due_date: actKind === 'agenda' ? actDate : null,
      });
      if (error) throw new Error(error.message);
      setActNotes('');
      onToast('Actividad registrada en expediente', 'success');
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Error al registrar actividad', 'error');
    } finally {
      setSavingAct(false);
    }
  };

  const handleUploadDoc = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !supabase) return;
    setUploadingDoc(true);
    try {
      const safeName = file.name.replace(/[^a-zA-Z0-9_.-]/g, '_');
      const path = `${contactRef.kind}/${contactRef.id}/${docCategory}/${Date.now()}_${safeName}`;
      const { error } = await supabase.storage
        .from(STORAGE_BUCKET)
        .upload(path, file, { contentType: file.type, upsert: true });
      if (error) throw new Error(error.message);
      onToast('Documento subido al expediente privado', 'success');
      await loadStorageDocs();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Error al subir archivo', 'error');
    } finally {
      setUploadingDoc(false);
      e.target.value = '';
    }
  };

  const copyTemplate = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onToast('Plantilla copiada al portapapeles', 'success');
    } catch {
      onToast('No se pudo copiar el texto', 'error');
    }
  };

  const whatsappUrl = (() => {
    const digits = String(contact.phone || '').replace(/\D/g, '');
    if (digits.length < 10) return null;
    const msg = encodeURIComponent(
      `Hola ${displayName(contact)}, te saluda ${user.display_name} de TeknoSpazio (${user.store_name}). Con gusto damos seguimiento a tu proyecto.`
    );
    return `https://wa.me/52${digits.slice(-10)}?text=${msg}`;
  })();

  const completeness =
    contactRef.kind === 'client' ? clientCompleteness(contact as CrmClient) : null;

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <button
            type="button"
            onClick={onBack}
            className="text-xs font-semibold text-slate-500 hover:text-slate-900 flex items-center gap-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Volver a listado
          </button>
          <h1 className="text-2xl font-display font-bold text-slate-900">
            {displayName(contact)}
          </h1>
          <p className="text-xs text-slate-500">
            {contactRef.kind === 'client' ? 'Cliente de cartera' : 'Prospecto'} ·{' '}
            {contact.branchName} · {contact.phone || 'Sin teléfono'} ·{' '}
            {contact.email || 'Sin correo'}
            {completeness != null ? ` · Expediente ${completeness}%` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {whatsappUrl && (
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noreferrer"
              className="px-3.5 py-2 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-semibold hover:bg-emerald-100 flex items-center gap-1.5"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              WhatsApp
            </a>
          )}
          <button
            type="button"
            onClick={() =>
              onOpenQuoteFromContact({
                kind: contactRef.kind,
                id: contactRef.id,
                name: displayName(contact),
                phone: contact.phone,
                address: contact.address || contact.municipality || '',
                branchId,
              })
            }
            className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 flex items-center gap-1.5"
          >
            <Calculator className="w-4 h-4" />
            Nueva cotización Express
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Profile + Templates + Docs */}
        <div className="space-y-5">
          <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5 text-xs">
            <h2 className="font-bold text-slate-900 text-sm">Datos del Contacto</h2>
            <div className="grid grid-cols-2 gap-y-2 gap-x-3 pt-1">
              <div>
                <p className="text-slate-400">Empresa</p>
                <p className="font-medium text-slate-800">{contact.company || '—'}</p>
              </div>
              <div>
                <p className="text-slate-400">RFC</p>
                <p className="font-medium text-slate-800">{contact.rfc || '—'}</p>
              </div>
              <div>
                <p className="text-slate-400">Segmento</p>
                <p className="font-medium text-slate-800">{contact.segment || '—'}</p>
              </div>
              <div>
                <p className="text-slate-400">Fuente</p>
                <p className="font-medium text-slate-800">{contact.source || '—'}</p>
              </div>
              <div className="col-span-2">
                <p className="text-slate-400">Ubicación</p>
                <p className="font-medium text-slate-800">
                  {[contact.address, contact.municipality, contact.region]
                    .filter(Boolean)
                    .join(', ') || 'Sin dirección capturada'}
                </p>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 text-xs">
            <h2 className="font-bold text-slate-900 text-sm">Plantillas Rápidas</h2>
            <button
              type="button"
              onClick={() =>
                copyTemplate(
                  `Hola ${displayName(contact)}, te comparto información de nuestros recubrimientos arquitectónicos TeknoSpazio. ¿A qué hora podemos revisar medidas o muestras?`
                )
              }
              className="w-full p-2.5 rounded-lg border border-slate-200 text-left hover:bg-slate-50 flex items-center justify-between"
            >
              <span>Primer contacto comercial</span>
              <Copy className="w-3.5 h-3.5 text-slate-400" />
            </button>
            <button
              type="button"
              onClick={() =>
                copyTemplate(
                  `Hola ${displayName(contact)}, doy seguimiento a tu cotización TeknoSpazio. Quedo atento para resolver cualquier duda técnica o agendar instalación.`
                )
              }
              className="w-full p-2.5 rounded-lg border border-slate-200 text-left hover:bg-slate-50 flex items-center justify-between"
            >
              <span>Seguimiento de cotización</span>
              <Copy className="w-3.5 h-3.5 text-slate-400" />
            </button>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 text-xs">
            <h2 className="font-bold text-slate-900 text-sm">Documentos Privados (R25)</h2>
            <div className="flex items-center gap-2">
              <select
                value={docCategory}
                onChange={(e) => setDocCategory(e.target.value as any)}
                className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
              >
                <option value="Cotizacion">Cotización</option>
                <option value="Proyecto">Proyecto</option>
                <option value="Pago">Comprobante de pago</option>
                <option value="Otro">Otro</option>
              </select>
              <label className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-center font-semibold cursor-pointer">
                <Paperclip className="w-3.5 h-3.5 inline mr-1" />
                {uploadingDoc ? 'Subiendo...' : 'Subir PDF/Foto'}
                <input
                  type="file"
                  accept="image/*,.pdf"
                  disabled={uploadingDoc}
                  onChange={handleUploadDoc}
                  className="hidden"
                />
              </label>
            </div>
            {docs.length === 0 ? (
              <p className="text-slate-400">Sin documentos adjuntos.</p>
            ) : (
              <ul className="space-y-1.5">
                {docs.map((d) => (
                  <li key={d.path} className="flex items-center justify-between gap-2">
                    <span className="truncate text-slate-700">{d.name}</span>
                    {d.signedUrl && (
                      <a
                        href={d.signedUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-blue-700 hover:underline shrink-0 flex items-center gap-0.5"
                      >
                        Abrir <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Right: Opportunities + Quotes + Activities */}
        <div className="lg:col-span-2 space-y-5">
          {/* Opportunities & Express Quotes */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-slate-900 text-sm">
                  Oportunidades ({linkedOpps.length})
                </h2>
              </div>
              {linkedOpps.length === 0 ? (
                <p className="text-slate-400">Sin oportunidades registradas.</p>
              ) : (
                <div className="space-y-2">
                  {linkedOpps.map((o: CrmOpportunity) => (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => onOpenOppFile(o.id)}
                      className="w-full p-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-left flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">{o.title}</p>
                        <p className="text-[11px] text-slate-500">
                          {o.stage} · {o.status}
                        </p>
                      </div>
                      <span className="font-bold text-slate-900 tabular-nums shrink-0">
                        {formatMoneyRounded(o.amount_mxn)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-slate-900 text-sm">
                  Cotizaciones Express ({linkedQuotes.length})
                </h2>
              </div>
              {linkedQuotes.length === 0 ? (
                <p className="text-slate-400">Sin cotizaciones Express vinculadas.</p>
              ) : (
                <div className="space-y-2">
                  {linkedQuotes.map((q) => (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => onOpenQuote(q.id)}
                      className="w-full p-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-left flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">{q.folio}</p>
                        <p className="text-[11px] text-slate-500">
                          {q.status} · {shortDate(q.created_at)}
                        </p>
                      </div>
                      <span className="font-bold text-slate-900 tabular-nums shrink-0">
                        {formatMoneyRounded(q.total_mxn || 0)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Activity Logger & Timeline */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 text-xs">
            <h2 className="font-bold text-slate-900 text-sm">Bitácora de Actividades (R13)</h2>
            <form onSubmit={handleSaveActivity} className="space-y-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <div className="flex flex-wrap gap-2">
                {(['contacto', 'agenda', 'nota'] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setActKind(k)}
                    className={`px-3 py-1.5 rounded-lg border font-semibold ${
                      actKind === k
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200'
                    }`}
                  >
                    {k === 'contacto' ? 'Registrar contacto' : k === 'agenda' ? 'Agendar' : 'Nota interna'}
                  </button>
                ))}
              </div>

              {actKind === 'contacto' && (
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={actChannel}
                    onChange={(e) => setActChannel(e.target.value)}
                    className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                  >
                    {['WhatsApp', 'Llamada', 'Correo', 'Visita'].map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <select
                    value={actOutcome}
                    onChange={(e) => setActOutcome(e.target.value)}
                    className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                  >
                    {[
                      'Interesado',
                      'No contestó',
                      'Solicita cotización',
                      'Agendó visita',
                      'Seguimiento posterior',
                    ].map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {actKind === 'agenda' && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Fecha programada</label>
                  <input
                    type="date"
                    value={actDate}
                    onChange={(e) => setActDate(e.target.value)}
                    className="px-3 py-1.5 border border-slate-200 rounded-lg bg-white"
                  />
                </div>
              )}

              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  value={actNotes}
                  onChange={(e) => setActNotes(e.target.value)}
                  placeholder="Describe el contacto, acuerdo o nota..."
                  className="flex-1 px-3 py-2 border border-slate-200 rounded-lg bg-white"
                />
                <button
                  type="submit"
                  disabled={savingAct}
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold hover:bg-slate-800 flex items-center gap-1"
                >
                  <Send className="w-3.5 h-3.5" />
                  Guardar
                </button>
              </div>
            </form>

            <div className="divide-y divide-slate-100">
              {activities.length === 0 ? (
                <p className="text-slate-400 py-4 text-center">Sin actividades registradas aún.</p>
              ) : (
                activities.map((a) => (
                  <div key={a.id} className="py-3 flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold text-slate-900">
                        {a.kind.toUpperCase()}
                        {a.channel ? ` · ${a.channel}` : ''}
                        {a.outcome ? ` · ${a.outcome}` : ''}
                      </p>
                      <p className="text-slate-700 mt-1">{a.notes}</p>
                    </div>
                    <span className="text-[11px] text-slate-400 shrink-0">
                      {shortDate(a.due_date || a.created_at)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
