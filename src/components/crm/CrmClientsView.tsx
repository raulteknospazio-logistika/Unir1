import React, { useMemo, useState } from 'react';
import {
  Archive,
  Calculator,
  Edit3,
  FileText,
  GitBranch,
  Plus,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { UserProfile } from '../../types';
import { CrmClient, R3114_STATES, SEGMENTS, SOURCES } from '../../types/crm';
import {
  canWriteRecord,
  cleanPhone10,
  cleanRFC,
  clientCompleteness,
  CrmSnapshot,
  displayName,
  shortDate,
} from '../../utils/crmApi';
import { formatMoneyRounded } from '../../utils/storage';
import { supabase } from '../../utils/supabase';

interface CrmClientsViewProps {
  user: UserProfile;
  snapshot: CrmSnapshot;
  branchFilter: string;
  onOpenContactFile: (kind: 'lead' | 'client', id: string) => void;
  onOpenQuoteFromContact: (payload: {
    kind: 'client';
    id: string;
    name: string;
    phone: string;
    address: string;
    branchId: number;
  }) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const CrmClientsView: React.FC<CrmClientsViewProps> = ({
  user,
  snapshot,
  branchFilter,
  onOpenContactFile,
  onOpenQuoteFromContact,
  onRefresh,
  onToast,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [segmentFilter, setSegmentFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [stateFilter, setStateFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'active' | 'cancelled' | 'archived'>('active');
  const [sortBy, setSortBy] = useState<'name' | 'completeness' | 'sales'>('name');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<CrmClient | null>(null);
  const [saving, setSaving] = useState(false);

  const [fullName, setFullName] = useState('');
  const [treatment, setTreatment] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [rfc, setRfc] = useState('');
  const [company, setCompany] = useState('');
  const [segment, setSegment] = useState('Cliente final');
  const [source, setSource] = useState('Tienda');
  const [branchId, setBranchId] = useState<number>(user.branch_id || snapshot.branches[0]?.id || 1);
  const [region, setRegion] = useState('');
  const [municipality, setMunicipality] = useState('');
  const [address, setAddress] = useState('');
  const [referredById, setReferredById] = useState('');
  const [notes, setNotes] = useState('');

  // R31.9 Status action modal
  const [statusTarget, setStatusTarget] = useState<{
    client: CrmClient;
    action: 'cancel' | 'archive' | 'restore';
  } | null>(null);
  const [statusReason, setStatusReason] = useState('');

  // R4 Referral Modal
  const [referralClient, setReferralClient] = useState<CrmClient | null>(null);

  const branchScope =
    branchFilter !== 'all' && /^\d+$/.test(branchFilter) ? Number(branchFilter) : null;
  const canCreate = ['director', 'manager', 'seller'].includes(user.role);

  const ownerMap = useMemo(() => {
    const map = new Map<string, string>();
    snapshot.profiles.forEach((p) => map.set(p.user_id, p.full_name));
    return map;
  }, [snapshot.profiles]);

  const wonByClient = useMemo(() => {
    const map = new Map<string, { count: number; total: number }>();
    snapshot.opportunities
      .filter((o) => o.status === 'won' && o.client_id)
      .forEach((o) => {
        const curr = map.get(o.client_id!) || { count: 0, total: 0 };
        curr.count += 1;
        curr.total += o.amount_mxn || 0;
        map.set(o.client_id!, curr);
      });
    return map;
  }, [snapshot.opportunities]);

  const referralsByClient = useMemo(() => {
    const map = new Map<string, number>();
    snapshot.clients.forEach((c) => {
      if (c.referred_by_client_id) {
        map.set(c.referred_by_client_id, (map.get(c.referred_by_client_id) || 0) + 1);
      }
    });
    snapshot.leads.forEach((l) => {
      if (!l.client_id && l.referred_by_client_id) {
        map.set(l.referred_by_client_id, (map.get(l.referred_by_client_id) || 0) + 1);
      }
    });
    return map;
  }, [snapshot.clients, snapshot.leads]);

  const visibleClients = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = snapshot.clients.filter((c) => {
      if (statusFilter === 'active' && (c.r319_archived_at || c.r319_cancelled_at)) return false;
      if (statusFilter === 'cancelled' && (!c.r319_cancelled_at || c.r319_archived_at))
        return false;
      if (statusFilter === 'archived' && !c.r319_archived_at) return false;
      if (branchScope != null && c.source_branch_id !== branchScope) return false;
      if (segmentFilter !== 'all' && c.segment !== segmentFilter) return false;
      if (sourceFilter !== 'all' && c.source !== sourceFilter) return false;
      if (stateFilter !== 'all' && c.region !== stateFilter) return false;
      if (q) {
        const hay = `${c.full_name} ${c.phone} ${c.email} ${c.rfc} ${c.company} ${c.branchName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return list.sort((a, b) => {
      if (sortBy === 'completeness') return clientCompleteness(b) - clientCompleteness(a);
      if (sortBy === 'sales') {
        return (wonByClient.get(b.id)?.total || 0) - (wonByClient.get(a.id)?.total || 0);
      }
      return a.full_name.localeCompare(b.full_name, 'es');
    });
  }, [
    snapshot.clients,
    statusFilter,
    branchScope,
    segmentFilter,
    sourceFilter,
    stateFilter,
    searchTerm,
    sortBy,
    wonByClient,
  ]);

  const openCreateModal = () => {
    setEditingClient(null);
    setFullName('');
    setTreatment('');
    setPhone('');
    setEmail('');
    setRfc('');
    setCompany('');
    setSegment('Cliente final');
    setSource('Tienda');
    setBranchId(branchScope ?? user.branch_id ?? snapshot.branches[0]?.id ?? 1);
    setRegion('');
    setMunicipality('');
    setAddress('');
    setReferredById('');
    setNotes('');
    setModalOpen(true);
  };

  const openEditModal = (c: CrmClient) => {
    setEditingClient(c);
    setFullName(c.full_name);
    setTreatment(c.treatment);
    setPhone(c.phone);
    setEmail(c.email);
    setRfc(c.rfc);
    setCompany(c.company);
    setSegment(c.segment || 'Cliente final');
    setSource(c.source || 'Tienda');
    setBranchId(c.source_branch_id || user.branch_id || 1);
    setRegion(c.region);
    setMunicipality(c.municipality);
    setAddress(c.address);
    setReferredById(c.referred_by_client_id || '');
    setNotes(c.notes);
    setModalOpen(true);
  };

  const handleSaveClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    try {
      const cleanedPhone = cleanPhone10(phone);
      if (cleanedPhone.length < 10) {
        onToast('Ingresa un teléfono de 10 dígitos.', 'error');
        return;
      }
      const validRfc = cleanRFC(rfc);
      const refClient = referredById
        ? snapshot.clients.find((c) => c.id === referredById)
        : undefined;

      setSaving(true);
      const payload = {
        full_name: fullName.trim(),
        treatment: treatment.trim(),
        phone: cleanedPhone,
        email: email.trim().toLowerCase(),
        rfc: validRfc,
        company: company.trim(),
        segment,
        source,
        region,
        municipality: municipality.trim(),
        address: address.trim(),
        referred_by_client_id: refClient?.id || null,
        referred_by_name: refClient?.full_name || null,
        notes: notes.trim(),
        updated_at: new Date().toISOString(),
      };

      if (editingClient) {
        const { error } = await supabase
          .from('crm_clients')
          .update(payload)
          .eq('id', editingClient.id);
        if (error) throw new Error(error.message);
        onToast('Cliente actualizado', 'success');
      } else {
        const { error } = await supabase.from('crm_clients').insert({
          ...payload,
          source_branch_id: branchId,
          created_by: user.id,
          r29_owner_id: user.id,
        });
        if (error) throw new Error(error.message);
        onToast('Cliente registrado en cartera', 'success');
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Error al guardar cliente', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleR319Action = async () => {
    if (!supabase || !statusTarget) return;
    if (statusReason.trim().length < 3) {
      onToast('Ingresa un motivo válido.', 'error');
      return;
    }
    const { error } = await supabase.rpc('crm_r319_status', {
      p_id: statusTarget.client.id,
      p_action: statusTarget.action,
      p_reason: statusReason.trim(),
    });
    if (error) {
      onToast(error.message, 'error');
      return;
    }
    onToast('Estado del cliente actualizado', 'success');
    setStatusTarget(null);
    setStatusReason('');
    await onRefresh();
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-slate-900 tracking-tight">
            Clientes
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Cartera activa, historial comercial, referidos e integridad de expediente ({visibleClients.length})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {['director', 'manager'].includes(user.role) && (
            <div className="flex rounded-lg border border-slate-200 bg-white overflow-hidden text-xs">
              {(
                [
                  ['active', 'Activos'],
                  ['cancelled', 'Bajas'],
                  ['archived', 'Archivo'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setStatusFilter(k)}
                  className={`px-3 py-1.5 font-semibold whitespace-nowrap ${
                    statusFilter === k ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {canCreate && (
            <button
              type="button"
              onClick={openCreateModal}
              className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Nuevo cliente
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap gap-3 items-center justify-between">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar cliente por nombre, RFC, empresa, teléfono o correo..."
            className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={segmentFilter}
            onChange={(e) => setSegmentFilter(e.target.value)}
            className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-slate-700"
          >
            <option value="all">Segmento: Todos</option>
            {SEGMENTS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-slate-700"
          >
            <option value="all">Fuente: Todas</option>
            {SOURCES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            value={stateFilter}
            onChange={(e) => setStateFilter(e.target.value)}
            className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-slate-700"
          >
            <option value="all">Estado: Todos</option>
            {R3114_STATES.filter(Boolean).map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-slate-700"
          >
            <option value="name">Orden: Alfabético</option>
            <option value="sales">Orden: Mayor venta</option>
            <option value="completeness">Orden: Expediente %</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                <th className="py-3 px-4 font-semibold">Cliente</th>
                <th className="py-3 px-4 font-semibold">Contacto / RFC</th>
                <th className="py-3 px-4 font-semibold">Segmento y origen</th>
                <th className="py-3 px-4 font-semibold">Sucursal y dueño</th>
                <th className="py-3 px-4 font-semibold text-right">Compras / Expediente</th>
                <th className="py-3 px-4 font-semibold text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleClients.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    No se encontraron clientes con estos filtros.
                  </td>
                </tr>
              ) : (
                visibleClients.map((c) => {
                  const pct = clientCompleteness(c);
                  const sales = wonByClient.get(c.id) || { count: 0, total: 0 };
                  const refs = referralsByClient.get(c.id) || 0;
                  const canEdit = canWriteRecord(
                    user.role,
                    user.store_name,
                    user.id,
                    c.branchName,
                    c.ownerId
                  );

                  return (
                    <tr key={c.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => onOpenContactFile('client', c.id)}
                          className="font-semibold text-slate-900 hover:text-blue-700 text-left"
                        >
                          {displayName(c)}
                        </button>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {c.company || c.municipality || 'Particular'} · Alta {shortDate(c.created_at)}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        <p className="tabular-nums font-medium">{c.phone || '—'}</p>
                        <p className="text-[11px] text-slate-500">
                          {c.rfc || 'Sin RFC'} · {c.email || 'Sin correo'}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        <p className="font-medium">{c.segment || '—'}</p>
                        <p className="text-[11px] text-slate-500">{c.source || '—'}</p>
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        <p className="font-medium">{c.branchName}</p>
                        <p className="text-[11px] text-slate-500">
                          {c.ownerId ? ownerMap.get(c.ownerId) || 'Asesor' : 'Sin asignar'}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums">
                        <p className="font-semibold text-slate-900">
                          {formatMoneyRounded(sales.total)} ({sales.count})
                        </p>
                        <p className="text-[11px] text-slate-500">Expediente {pct}%</p>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          {refs > 0 && (
                            <button
                              type="button"
                              onClick={() => setReferralClient(c)}
                              title="Ver referidos"
                              className="px-2 py-1 rounded border border-slate-200 text-slate-700 hover:bg-slate-100 flex items-center gap-1 tabular-nums"
                            >
                              <GitBranch className="w-3 h-3" />
                              {refs}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenContactFile('client', c.id)}
                            title="Expediente 360"
                            className="p-1.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-100"
                          >
                            <FileText className="w-3.5 h-3.5" />
                          </button>
                          {canEdit && statusFilter === 'active' && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditModal(c)}
                                title="Editar cliente"
                                className="p-1.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-100"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenQuoteFromContact({
                                    kind: 'client',
                                    id: c.id,
                                    name: displayName(c),
                                    phone: c.phone,
                                    address: c.address || c.municipality || '',
                                    branchId: c.source_branch_id || user.branch_id || 1,
                                  })
                                }
                                title="Cotizar en Express"
                                className="px-2 py-1 rounded bg-slate-900 text-white hover:bg-slate-800 flex items-center gap-1 font-semibold"
                              >
                                <Calculator className="w-3 h-3" />
                                Cotizar
                              </button>
                            </>
                          )}
                          {['director', 'manager'].includes(user.role) && statusFilter === 'active' && (
                            <button
                              type="button"
                              onClick={() => {
                                setStatusTarget({ client: c, action: 'cancel' });
                                setStatusReason('');
                              }}
                              title="Dar de baja"
                              className="p-1.5 rounded border border-slate-200 text-slate-600 hover:bg-rose-50 hover:text-rose-700"
                            >
                              <Archive className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {user.role === 'director' && statusFilter !== 'active' && (
                            <button
                              type="button"
                              onClick={() => {
                                setStatusTarget({ client: c, action: 'restore' });
                                setStatusReason('');
                              }}
                              title="Reactivar cliente"
                              className="p-1.5 rounded border border-slate-200 text-slate-600 hover:bg-emerald-50 hover:text-emerald-700"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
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

      {/* Create/Edit Client Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-display font-bold text-slate-900">
                {editingClient ? 'Editar cliente' : 'Nuevo cliente en cartera'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveClient} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Tratamiento</label>
                  <input
                    type="text"
                    value={treatment}
                    onChange={(e) => setTreatment(e.target.value)}
                    placeholder="Arq., Ing..."
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Nombre completo *</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Teléfono (10 dígitos) *</label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Correo electrónico</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">RFC</label>
                  <input
                    type="text"
                    value={rfc}
                    onChange={(e) => setRfc(e.target.value.toUpperCase())}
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
                  <label className="block font-semibold text-slate-700 mb-1">Segmento *</label>
                  <select
                    value={segment}
                    onChange={(e) => setSegment(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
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

              {!editingClient && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Sucursal origen</label>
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
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Estado</label>
                  <select
                    value={region}
                    onChange={(e) => setRegion(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">Selecciona</option>
                    {R3114_STATES.filter(Boolean).map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Municipio</label>
                  <input
                    type="text"
                    value={municipality}
                    onChange={(e) => setMunicipality(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Referido por</label>
                  <select
                    value={referredById}
                    onChange={(e) => setReferredById(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">Ninguno</option>
                    {snapshot.clients
                      .filter((c) => c.id !== editingClient?.id)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.full_name}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Dirección fiscal / obra</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Notas</label>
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
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 font-semibold text-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold hover:bg-slate-800 disabled:opacity-60"
                >
                  {saving ? 'Guardando...' : 'Guardar cliente'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* R4 Referrals Modal */}
      {referralClient && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-md p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Referidos de {displayName(referralClient)}
              </h3>
              <button
                type="button"
                onClick={() => setReferralClient(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {snapshot.clients
                .filter((c) => c.referred_by_client_id === referralClient.id)
                .map((c) => (
                  <div key={c.id} className="p-2.5 rounded-lg border border-slate-200">
                    <p className="font-semibold text-slate-900">{displayName(c)} (Cliente)</p>
                    <p className="text-slate-500">{c.branchName} · {c.phone}</p>
                  </div>
                ))}
              {snapshot.leads
                .filter((l) => !l.client_id && l.referred_by_client_id === referralClient.id)
                .map((l) => (
                  <div key={l.id} className="p-2.5 rounded-lg border border-slate-200">
                    <p className="font-semibold text-slate-900">{displayName(l)} (Prospecto)</p>
                    <p className="text-slate-500">{l.branchName} · {l.status}</p>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* R31.9 Status Modal */}
      {statusTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-md p-6 space-y-4 text-xs">
            <h3 className="text-base font-bold text-slate-900">
              {statusTarget.action === 'restore'
                ? 'Reactivar cliente'
                : 'Registrar baja de cliente'}
            </h3>
            <p className="text-slate-600">{displayName(statusTarget.client)}</p>
            <textarea
              rows={3}
              value={statusReason}
              onChange={(e) => setStatusReason(e.target.value)}
              placeholder="Motivo obligatorio..."
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setStatusTarget(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 font-semibold"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleR319Action}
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
