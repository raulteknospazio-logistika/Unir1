import React, { useMemo, useState } from 'react';
import {
  Archive,
  Calculator,
  Check,
  Edit3,
  FileText,
  Plus,
  RotateCcw,
  Search,
  Share2,
  X,
} from 'lucide-react';
import { UserProfile } from '../../types';
import {
  CrmLead,
  PIPELINE_NAMES,
  PipelineKey,
  R3114_PRODUCTS,
  R3114_SERVICES,
  R3114_STATES,
  SEGMENTS,
  SOURCES,
} from '../../types/crm';
import {
  canWriteRecord,
  cleanPhone10,
  cleanRFC,
  CrmSnapshot,
  dateTimeAtNoon,
  displayName,
  shortDate,
  todayOffset,
} from '../../utils/crmApi';
import { supabase } from '../../utils/supabase';

interface CrmLeadsViewProps {
  user: UserProfile;
  snapshot: CrmSnapshot;
  branchFilter: string;
  onOpenContactFile: (kind: 'lead' | 'client', id: string) => void;
  onOpenQuoteFromContact: (payload: {
    kind: 'lead';
    id: string;
    name: string;
    phone: string;
    address: string;
    branchId: number;
  }) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

interface LookupResultItem {
  id: string;
  kind: 'lead' | 'client';
  name: string;
  branch_id: number;
  branch: string;
  owner: string;
  verified: boolean;
  segment: string;
  r319_archived?: boolean;
  r319_cancelled?: boolean;
  open: {
    id: string;
    branch: string;
    owner: string;
    pipeline: string;
    stage: string;
  }[];
}

export const CrmLeadsView: React.FC<CrmLeadsViewProps> = ({
  user,
  snapshot,
  branchFilter,
  onOpenContactFile,
  onOpenQuoteFromContact,
  onRefresh,
  onToast,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [showArchived, setShowArchived] = useState(false);

  // R17 Global Lookup
  const [lookupQuery, setLookupQuery] = useState('');
  const [lookupResults, setLookupResults] = useState<LookupResultItem[] | null>(null);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [r20ModalTarget, setR20ModalTarget] = useState<LookupResultItem | null>(null);
  const [r20Action, setR20Action] = useState<'atencion' | 'nueva' | 'transferencia'>('atencion');
  const [r20Title, setR20Title] = useState('');
  const [r20Pipeline, setR20Pipeline] = useState<PipelineKey>('materiales');
  const [r20Amount, setR20Amount] = useState('25000');
  const [r20NextDate, setR20NextDate] = useState(todayOffset(2));
  const [r20Segment, setR20Segment] = useState('Cliente final');
  const [r20Channel, setR20Channel] = useState('WhatsApp');
  const [r20Result, setR20Result] = useState('Interesado');
  const [r20Notes, setR20Notes] = useState('');

  // R18 shared summary
  const [sharedList, setSharedList] = useState<
    { name: string; branch: string; kind: string; last_at: string }[] | null
  >(null);

  // Create / Edit Lead Modal (R31.14)
  const [leadModalOpen, setLeadModalOpen] = useState(false);
  const [editingLead, setEditingLead] = useState<CrmLead | null>(null);
  const [saving, setSaving] = useState(false);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [rfc, setRfc] = useState('');
  const [company, setCompany] = useState('');
  const [segment, setSegment] = useState('');
  const [source, setSource] = useState('WhatsApp');
  const [expoName, setExpoName] = useState('');
  const [branchId, setBranchId] = useState<number>(
    user.branch_id || snapshot.branches[0]?.id || 1
  );
  const [assignedTo, setAssignedTo] = useState<string>(user.id);
  const [referredById, setReferredById] = useState<string>('');
  const [treatment, setTreatment] = useState('');
  const [stateRegion, setStateRegion] = useState('');
  const [municipality, setMunicipality] = useState('');
  const [address, setAddress] = useState('');
  const [selectedProducts, setSelectedProducts] = useState<string[]>([]);
  const [selectedServices, setSelectedServices] = useState<string[]>([]);
  const [notes, setNotes] = useState('');

  // R31.10 Archive Reason
  const [archiveTarget, setArchiveTarget] = useState<CrmLead | null>(null);
  const [archiveReason, setArchiveReason] = useState('');

  const canCreate = ['director', 'manager', 'seller'].includes(user.role);
  const branchScope =
    branchFilter !== 'all' && /^\d+$/.test(branchFilter) ? Number(branchFilter) : null;

  const ownerMap = useMemo(() => {
    const map = new Map<string, string>();
    snapshot.profiles.forEach((p) => map.set(p.user_id, p.full_name));
    return map;
  }, [snapshot.profiles]);

  const assignableProfiles = useMemo(() => {
    return snapshot.profiles.filter(
      (p) =>
        p.active &&
        (p.role === 'director'
          ? user.role === 'director'
          : ['manager', 'seller'].includes(p.role) && p.branch_id === branchId)
    );
  }, [snapshot.profiles, branchId, user.role]);

  const visibleLeads = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return snapshot.leads.filter((l) => {
      if (!showArchived && l.r3110_archived_at) return false;
      if (showArchived && !l.r3110_archived_at) return false;
      if (branchScope != null && l.branch_id !== branchScope) return false;
      if (sourceFilter !== 'all' && l.source !== sourceFilter) return false;
      if (q) {
        const hay = `${l.full_name} ${l.phone} ${l.email} ${l.company} ${l.branchName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [snapshot.leads, showArchived, branchScope, sourceFilter, searchTerm]);

  const openCreateModal = () => {
    const defaultBranch = branchScope ?? user.branch_id ?? snapshot.branches[0]?.id ?? 1;
    setEditingLead(null);
    setFullName('');
    setPhone('');
    setEmail('');
    setRfc('');
    setCompany('');
    setSegment('');
    setSource('WhatsApp');
    setExpoName('');
    setBranchId(defaultBranch);
    setAssignedTo(user.id);
    setReferredById('');
    setTreatment('');
    setStateRegion('');
    setMunicipality('');
    setAddress('');
    setSelectedProducts([]);
    setSelectedServices([]);
    setNotes('');
    setLeadModalOpen(true);
  };

  const openEditModal = (lead: CrmLead) => {
    setEditingLead(lead);
    setFullName(lead.full_name);
    setPhone(lead.phone);
    setEmail(lead.email);
    setRfc(lead.rfc || '');
    setCompany(lead.company || '');
    setSegment(lead.segment || '');
    setSource(lead.source || 'WhatsApp');
    setExpoName(lead.r3114_expo || '');
    setBranchId(lead.branch_id);
    setAssignedTo(lead.assigned_to);
    setReferredById(lead.referred_by_client_id || '');
    setTreatment(lead.treatment || '');
    setStateRegion(lead.region || '');
    setMunicipality(lead.municipality || '');
    setAddress(lead.address || '');
    setSelectedProducts(lead.r3114_products || []);
    setSelectedServices(lead.r3114_services || []);
    setNotes(lead.notes || '');
    setLeadModalOpen(true);
  };

  const toggleArr = (list: string[], value: string, setter: (v: string[]) => void) => {
    setter(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
  };

  const handleSaveLead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    try {
      const cleanedPhone = cleanPhone10(phone);
      if (cleanedPhone.length !== 10) {
        onToast('El teléfono debe tener exactamente 10 dígitos.', 'error');
        return;
      }
      if (!/^\S+\s+\S+/.test(fullName.trim())) {
        onToast('Captura nombre y al menos un apellido.', 'error');
        return;
      }
      if (source === 'Expo / evento' && !expoName.trim()) {
        onToast('Indica el nombre de la exposición o evento.', 'error');
        return;
      }
      const validRfc = cleanRFC(rfc);
      const refClient = referredById
        ? snapshot.clients.find((c) => c.id === referredById)
        : undefined;

      setSaving(true);
      const payload = {
        full_name: fullName.trim(),
        phone: cleanedPhone,
        email: email.trim().toLowerCase(),
        rfc: validRfc,
        company: company.trim(),
        segment: segment || null,
        source,
        r3114_expo: source === 'Expo / evento' ? expoName.trim() : null,
        r3114_products: selectedProducts,
        r3114_services: selectedServices,
        referred_by_client_id: refClient?.id || null,
        referred_by_name: refClient?.full_name || null,
        treatment: treatment.trim(),
        region: stateRegion,
        municipality: municipality.trim(),
        address: address.trim(),
        notes: notes.trim(),
      };

      if (editingLead) {
        const { error } = await supabase
          .from('crm_leads')
          .update(payload)
          .eq('id', editingLead.id);
        if (error) throw new Error(error.message);
        onToast('Prospecto actualizado', 'success');
      } else {
        const { error } = await supabase.from('crm_leads').insert({
          ...payload,
          branch_id: branchId,
          assigned_to: assignedTo || user.id,
          status: 'Nuevo',
        });
        if (error) throw new Error(error.message);
        onToast('Prospecto registrado con seguimiento inicial automático', 'success');
      }
      setLeadModalOpen(false);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Error al guardar prospecto', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleGlobalLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || lookupQuery.trim().length < 3) {
      onToast('Ingresa al menos 3 caracteres (nombre completo, teléfono, correo o RFC).', 'info');
      return;
    }
    setLookupBusy(true);
    try {
      const { data, error } = await supabase.rpc('crm_r319_lookup', {
        p_query: lookupQuery.trim(),
      });
      if (error) throw new Error(error.message);
      setLookupResults(Array.isArray(data) ? (data as LookupResultItem[]) : []);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Error en búsqueda global', 'error');
    } finally {
      setLookupBusy(false);
    }
  };

  const handleLoadShared = async () => {
    if (!supabase) return;
    const { data, error } = await supabase.rpc('crm_r18_shared');
    if (error) {
      onToast(error.message, 'error');
      return;
    }
    setSharedList(Array.isArray(data) ? data : []);
  };

  const handleSubmitR20 = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !r20ModalTarget) return;
    try {
      const targetBranch = user.branch_id || snapshot.branches[0]?.id || 1;
      const { error } = await supabase.rpc('crm_r20_action', {
        p_query: lookupQuery.trim(),
        p_id: r20ModalTarget.id,
        p_kind: r20ModalTarget.kind,
        p_action: r20Action,
        p_branch: targetBranch,
        p_owner: user.id,
        p_opp: r20ModalTarget.open[0]?.id || null,
        p_notes: r20Notes.trim(),
        p_title: r20Action === 'nueva' ? r20Title.trim() : null,
        p_pipeline: r20Action === 'nueva' ? r20Pipeline : null,
        p_amount: r20Action === 'nueva' ? Number(r20Amount || 0) : null,
        p_next: dateTimeAtNoon(r20NextDate),
        p_segment: r20Action === 'nueva' ? r20Segment : null,
        p_channel: r20Channel,
        p_result: r20Result,
      });
      if (error) throw new Error(error.message);
      onToast('Atención inter-sucursal registrada y notificada', 'success');
      setR20ModalTarget(null);
      setR20Notes('');
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Error al registrar atención', 'error');
    }
  };

  const handleArchiveToggle = async () => {
    if (!supabase || !archiveTarget) return;
    if (archiveReason.trim().length < 3) {
      onToast('Escribe un motivo de al menos 3 caracteres.', 'error');
      return;
    }
    const { error } = await supabase.rpc('crm_r3110_lead_status', {
      p_id: archiveTarget.id,
      p_restore: Boolean(archiveTarget.r3110_archived_at),
      p_reason: archiveReason.trim(),
    });
    if (error) {
      onToast(error.message, 'error');
      return;
    }
    onToast(
      archiveTarget.r3110_archived_at
        ? 'Prospecto restaurado correctamente'
        : 'Prospecto enviado a papelera',
      'success'
    );
    setArchiveTarget(null);
    setArchiveReason('');
    await onRefresh();
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-slate-900 tracking-tight">
            Prospectos
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Verificación antiduplicados global y seguimiento comercial ({visibleLeads.length})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleLoadShared}
            className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Share2 className="w-3.5 h-3.5" />
            Compartidos
          </button>

          {user.role === 'director' && (
            <button
              type="button"
              onClick={() => setShowArchived((v) => !v)}
              className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                showArchived
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Archive className="w-3.5 h-3.5" />
              {showArchived ? 'Ver activos' : 'Papelera'}
            </button>
          )}

          {canCreate && (
            <button
              type="button"
              onClick={openCreateModal}
              className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Nuevo prospecto
            </button>
          )}
        </div>
      </div>

      {/* R17 Global Anti-duplicate Lookup */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
        <form onSubmit={handleGlobalLookup} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={lookupQuery}
              onChange={(e) => setLookupQuery(e.target.value)}
              placeholder="Consulta global antiduplicados: teléfono 10 dígitos, correo, RFC o nombre completo..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400"
            />
          </div>
          <button
            type="submit"
            disabled={lookupBusy}
            className="px-4 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-800 whitespace-nowrap shrink-0"
          >
            {lookupBusy ? 'Buscando...' : 'Verificar en todas las sucursales'}
          </button>
        </form>

        {lookupResults && (
          <div className="border-t border-slate-100 pt-3">
            {lookupResults.length === 0 ? (
              <p className="text-xs text-emerald-700 font-medium">
                Sin coincidencias en otras sucursales. Puedes registrar el prospecto con seguridad.
              </p>
            ) : (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-700">
                  Coincidencias globales encontradas ({lookupResults.length}):
                </p>
                {lookupResults.map((item) => (
                  <div
                    key={`${item.kind}_${item.id}`}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-lg border border-slate-200 bg-slate-50/70 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-slate-900">
                        {item.name} · {item.kind === 'client' ? 'Cliente' : 'Prospecto'} ·{' '}
                        {item.branch}
                      </p>
                      <p className="text-slate-500 mt-0.5">
                        Responsable: {item.owner} ·{' '}
                        {item.verified ? 'Identidad verificada' : 'Coincidencia de nombre'}
                        {item.r319_cancelled || item.r319_archived ? ' · Baja registrada' : ''}
                      </p>
                    </div>
                    {item.verified && canCreate && (
                      <button
                        type="button"
                        onClick={() => {
                          setR20ModalTarget(item);
                          setR20Action(item.open.length > 0 ? 'atencion' : 'nueva');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-semibold hover:bg-slate-800 whitespace-nowrap shrink-0"
                      >
                        Registrar atención / oportunidad
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {sharedList && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-slate-900">
              Contactos atendidos en otras sucursales ({sharedList.length})
            </h3>
            <button
              type="button"
              onClick={() => setSharedList(null)}
              className="text-xs text-slate-500 hover:text-slate-800"
            >
              Cerrar
            </button>
          </div>
          {sharedList.length === 0 ? (
            <p className="text-xs text-slate-500">Sin registros compartidos.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 text-xs">
              {sharedList.map((s, idx) => (
                <div key={idx} className="p-2.5 rounded-lg border border-slate-200">
                  <p className="font-semibold text-slate-900 truncate">{s.name}</p>
                  <p className="text-slate-500">
                    Origen: {s.branch} · {s.kind} · {shortDate(s.last_at)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Local Filters & Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filtrar prospectos visibles..."
              className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400"
            />
          </div>
          <div className="flex items-center gap-2">
            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
            >
              <option value="all">Todas las fuentes</option>
              {SOURCES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                <th className="py-3 px-4 font-semibold">Prospecto</th>
                <th className="py-3 px-4 font-semibold">Contacto</th>
                <th className="py-3 px-4 font-semibold">Fuente e interés</th>
                <th className="py-3 px-4 font-semibold">Sucursal y responsable</th>
                <th className="py-3 px-4 font-semibold">Estado</th>
                <th className="py-3 px-4 font-semibold text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleLeads.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    No hay prospectos en esta vista.
                  </td>
                </tr>
              ) : (
                visibleLeads.map((l) => {
                  const canEdit = canWriteRecord(
                    user.role,
                    user.store_name,
                    user.id,
                    l.branchName,
                    l.assigned_to
                  );
                  return (
                    <tr key={l.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => onOpenContactFile('lead', l.id)}
                          className="font-semibold text-slate-900 hover:text-blue-700 text-left"
                        >
                          {displayName(l)}
                        </button>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {l.company || l.segment || 'Sin empresa'} · {shortDate(l.created_at)}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        <p className="tabular-nums font-medium">{l.phone || '—'}</p>
                        <p className="text-[11px] text-slate-500 truncate max-w-[180px]">
                          {l.email || 'Sin correo'}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        <p className="font-medium">
                          {l.source || '—'}
                          {l.r3114_expo ? ` · ${l.r3114_expo}` : ''}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate max-w-[200px]">
                          {l.r3114_products.slice(0, 2).join(', ') || 'Sin producto especificado'}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        <p className="font-medium">{l.branchName}</p>
                        <p className="text-[11px] text-slate-500">
                          {ownerMap.get(l.assigned_to) || 'Asesor'}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[11px] font-semibold ${
                            l.client_id
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : l.r3110_archived_at
                              ? 'bg-slate-100 text-slate-600 border border-slate-200'
                              : 'bg-blue-50 text-blue-700 border border-blue-200'
                          }`}
                        >
                          {l.client_id ? 'Convertido' : l.r3110_archived_at ? 'Archivado' : l.status}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenContactFile('lead', l.id)}
                            title="Abrir Expediente"
                            className="p-1.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-100"
                          >
                            <FileText className="w-3.5 h-3.5" />
                          </button>
                          {canEdit && !l.r3110_archived_at && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditModal(l)}
                                title="Editar"
                                className="p-1.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-100"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenQuoteFromContact({
                                    kind: 'lead',
                                    id: l.id,
                                    name: displayName(l),
                                    phone: l.phone,
                                    address: l.address || l.municipality || '',
                                    branchId: l.branch_id,
                                  })
                                }
                                title="Cotizar en Express"
                                className="px-2 py-1 rounded border border-slate-200 bg-slate-900 text-white hover:bg-slate-800 flex items-center gap-1 font-semibold"
                              >
                                <Calculator className="w-3 h-3" />
                                Cotizar
                              </button>
                            </>
                          )}
                          {user.role === 'director' && (
                            <button
                              type="button"
                              onClick={() => {
                                setArchiveTarget(l);
                                setArchiveReason('');
                              }}
                              title={l.r3110_archived_at ? 'Restaurar' : 'Enviar a papelera'}
                              className="p-1.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-100"
                            >
                              {l.r3110_archived_at ? (
                                <RotateCcw className="w-3.5 h-3.5" />
                              ) : (
                                <Archive className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create/Edit Lead Modal */}
      {leadModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-display font-bold text-slate-900">
                {editingLead ? 'Editar prospecto' : 'Nuevo prospecto'}
              </h2>
              <button
                type="button"
                onClick={() => setLeadModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveLead} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Tratamiento</label>
                  <input
                    type="text"
                    value={treatment}
                    onChange={(e) => setTreatment(e.target.value)}
                    placeholder="Arq., Ing., Lic..."
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Nombre y apellido *
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Ej. Carlos Mendoza"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Teléfono (10 dígitos) *
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="5512345678"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Correo electrónico</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="cliente@correo.com"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">RFC (opcional)</label>
                  <input
                    type="text"
                    value={rfc}
                    onChange={(e) => setRfc(e.target.value.toUpperCase())}
                    placeholder="XAXX010101000"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg uppercase"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Empresa</label>
                  <input
                    type="text"
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Segmento</label>
                  <select
                    value={segment}
                    onChange={(e) => setSegment(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">Selecciona segmento</option>
                    {SEGMENTS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Fuente *</label>
                  <select
                    value={source}
                    onChange={(e) => setSource(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {SOURCES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {source === 'Expo / evento' && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Nombre de la exposición / evento *
                  </label>
                  <input
                    type="text"
                    required
                    value={expoName}
                    onChange={(e) => setExpoName(e.target.value)}
                    placeholder="Ej. Expo CIHAC 2026"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              )}

              {!editingLead && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Sucursal</label>
                    <select
                      value={branchId}
                      disabled={user.role !== 'director'}
                      onChange={(e) => setBranchId(Number(e.target.value))}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white disabled:bg-slate-50"
                    >
                      {snapshot.branches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Responsable</label>
                    <select
                      value={assignedTo}
                      disabled={user.role === 'seller'}
                      onChange={(e) => setAssignedTo(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white disabled:bg-slate-50"
                    >
                      <option value={user.id}>{user.display_name}</option>
                      {assignableProfiles
                        .filter((p) => p.user_id !== user.id)
                        .map((p) => (
                          <option key={p.user_id} value={p.user_id}>
                            {p.full_name} ({p.role})
                          </option>
                        ))}
                    </select>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Estado</label>
                  <select
                    value={stateRegion}
                    onChange={(e) => setStateRegion(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">Selecciona estado</option>
                    {R3114_STATES.filter(Boolean).map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Municipio / Alcaldía</label>
                  <input
                    type="text"
                    value={municipality}
                    onChange={(e) => setMunicipality(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Referido por cliente</label>
                  <select
                    value={referredById}
                    onChange={(e) => setReferredById(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">Ninguno</option>
                    {snapshot.clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.full_name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Dirección de obra / entrega</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">Productos de interés</label>
                <div className="flex flex-wrap gap-1.5">
                  {R3114_PRODUCTS.map((prod) => {
                    const active = selectedProducts.includes(prod);
                    return (
                      <button
                        key={prod}
                        type="button"
                        onClick={() => toggleArr(selectedProducts, prod, setSelectedProducts)}
                        className={`px-2.5 py-1 rounded-md border text-[11px] font-medium flex items-center gap-1 ${
                          active
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {active && <Check className="w-3 h-3" />}
                        {prod}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">Servicios solicitados</label>
                <div className="flex flex-wrap gap-1.5">
                  {R3114_SERVICES.map((srv) => {
                    const active = selectedServices.includes(srv);
                    return (
                      <button
                        key={srv}
                        type="button"
                        onClick={() => toggleArr(selectedServices, srv, setSelectedServices)}
                        className={`px-2.5 py-1 rounded-md border text-[11px] font-medium flex items-center gap-1 ${
                          active
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {active && <Check className="w-3 h-3" />}
                        {srv}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Notas iniciales</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setLeadModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 font-semibold text-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold hover:bg-slate-800 disabled:opacity-60"
                >
                  {saving ? 'Guardando...' : editingLead ? 'Guardar cambios' : 'Registrar prospecto'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* R20 Inter-branch Action Modal */}
      {r20ModalTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-lg p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-display font-bold text-slate-900">
                Atención Multisucursal · {r20ModalTarget.name}
              </h2>
              <button
                type="button"
                onClick={() => setR20ModalTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmitR20} className="space-y-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Acción</label>
                <select
                  value={r20Action}
                  onChange={(e) => setR20Action(e.target.value as any)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="atencion">Registrar atención informativa a sucursal origen</option>
                  <option value="nueva">Abrir nueva oportunidad en mi sucursal</option>
                  <option value="transferencia">Solicitar transferencia de cartera</option>
                </select>
              </div>

              {r20Action === 'nueva' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-slate-700 mb-1">Título de oportunidad *</label>
                    <input
                      type="text"
                      required
                      value={r20Title}
                      onChange={(e) => setR20Title(e.target.value)}
                      className="w-full px-3 py-1.5 border border-slate-200 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Pipeline</label>
                    <select
                      value={r20Pipeline}
                      onChange={(e) => setR20Pipeline(e.target.value as PipelineKey)}
                      className="w-full px-3 py-1.5 border border-slate-200 rounded-lg bg-white"
                    >
                      {Object.entries(PIPELINE_NAMES).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Monto estimado MXN</label>
                    <input
                      type="number"
                      min="0"
                      value={r20Amount}
                      onChange={(e) => setR20Amount(e.target.value)}
                      className="w-full px-3 py-1.5 border border-slate-200 rounded-lg bg-white"
                    />
                  </div>
                  {!r20ModalTarget.segment && (
                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-slate-700 mb-1">Segmento</label>
                      <select
                        value={r20Segment}
                        onChange={(e) => setR20Segment(e.target.value)}
                        className="w-full px-3 py-1.5 border border-slate-200 rounded-lg bg-white"
                      >
                        {SEGMENTS.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Medio</label>
                  <select
                    value={r20Channel}
                    onChange={(e) => setR20Channel(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {['Llamada', 'WhatsApp', 'Visita', 'Correo', 'Otro'].map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Resultado</label>
                  <select
                    value={r20Result}
                    onChange={(e) => setR20Result(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {[
                      'Interesado',
                      'Solicita cotización',
                      'Agendó visita',
                      'Sin respuesta',
                      'Consulta resuelta',
                      'Otro',
                    ].map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Próxima fecha</label>
                  <input
                    type="date"
                    required
                    value={r20NextDate}
                    onChange={(e) => setR20NextDate(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Notas obligatorias *</label>
                <textarea
                  rows={3}
                  required
                  value={r20Notes}
                  onChange={(e) => setR20Notes(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setR20ModalTarget(null)}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 font-semibold text-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold hover:bg-slate-800"
                >
                  Confirmar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Archive Lead Reason Modal */}
      {archiveTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-md p-6 space-y-4 text-xs">
            <h3 className="text-base font-bold text-slate-900">
              {archiveTarget.r3110_archived_at
                ? 'Restaurar prospecto'
                : 'Enviar prospecto a papelera'}
            </h3>
            <p className="text-slate-600">{archiveTarget.full_name}</p>
            <textarea
              rows={3}
              value={archiveReason}
              onChange={(e) => setArchiveReason(e.target.value)}
              placeholder="Motivo obligatorio (mínimo 3 caracteres)..."
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setArchiveTarget(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 font-semibold"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleArchiveToggle}
                className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold"
              >
                Confirmar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
