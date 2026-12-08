import React, { useMemo, useState } from 'react';
import {
  Calculator,
  CheckCircle2,
  FolderOpen,
  Plus,
  Search,
  X,
  XCircle,
} from 'lucide-react';
import { Quote, UserProfile } from '../../types';
import {
  CrmOpportunity,
  PIPELINE_NAMES,
  PipelineKey,
  PIPELINES,
  SEGMENTS,
} from '../../types/crm';
import {
  canWriteRecord,
  CrmSnapshot,
  dateTimeAtNoon,
  shortDate,
  todayOffset,
} from '../../utils/crmApi';
import { formatMoneyRounded } from '../../utils/storage';
import { supabase } from '../../utils/supabase';

interface CrmOpportunitiesViewProps {
  user: UserProfile;
  snapshot: CrmSnapshot;
  quotes: Quote[];
  branchFilter: string;
  onOpenOppFile: (oppId: string) => void;
  onOpenQuoteFromOpp: (opp: CrmOpportunity) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const CrmOpportunitiesView: React.FC<CrmOpportunitiesViewProps> = ({
  user,
  snapshot,
  quotes,
  branchFilter,
  onOpenOppFile,
  onOpenQuoteFromOpp,
  onRefresh,
  onToast,
}) => {
  const [pipeline, setPipeline] = useState<PipelineKey>('materiales');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusView, setStatusView] = useState<'open' | 'won' | 'lost'>('open');
  const [dragOppId, setDragOppId] = useState<string | null>(null);

  // Create Opp Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [contactType, setContactType] = useState<'lead' | 'client'>('lead');
  const [contactId, setContactId] = useState('');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [nextDate, setNextDate] = useState(todayOffset(2));
  const [folio, setFolio] = useState('');
  const [segment, setSegment] = useState('Cliente final');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  // R12 Close Won Modal
  const [wonModalOpp, setWonModalOpp] = useState<CrmOpportunity | null>(null);
  const [wonFolio, setWonFolio] = useState('');
  const [wonPaid, setWonPaid] = useState(false);

  // Lost Reason Modal
  const [lostModalOpp, setLostModalOpp] = useState<CrmOpportunity | null>(null);
  const [lostReason, setLostReason] = useState('');

  const canCreate = ['director', 'manager', 'seller'].includes(user.role);
  const branchScope =
    branchFilter !== 'all' && /^\d+$/.test(branchFilter) ? Number(branchFilter) : null;

  const stages = PIPELINES[pipeline];

  const quoteCountByOpp = useMemo(() => {
    const map = new Map<string, number>();
    quotes.forEach((q) => {
      if (q.opportunity_id) {
        map.set(q.opportunity_id, (map.get(q.opportunity_id) || 0) + 1);
      }
    });
    return map;
  }, [quotes]);

  const filteredOpps = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return snapshot.opportunities.filter((o) => {
      if (o.pipeline !== pipeline) return false;
      if (o.status !== statusView) return false;
      if (branchScope != null && o.branch_id !== branchScope) return false;
      if (q) {
        const hay = `${o.title} ${o.clientName} ${o.ownerName} ${o.microsip_folio}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [snapshot.opportunities, pipeline, statusView, branchScope, searchTerm]);

  const handleStageChange = async (opp: CrmOpportunity, targetStage: string) => {
    if (!supabase) return;
    if (targetStage === 'Resultado') {
      setWonModalOpp(opp);
      setWonFolio(opp.microsip_folio || '');
      setWonPaid(false);
      return;
    }

    const stageIdx = stages.indexOf(targetStage);
    const nextProb = Math.min(90, Math.max(15, (stageIdx + 1) * 18));

    const { error } = await supabase
      .from('crm_opportunities')
      .update({
        stage: targetStage,
        probability: nextProb,
      })
      .eq('id', opp.id);

    if (error) {
      onToast(error.message, 'error');
      return;
    }
    onToast(`Etapa actualizada a "${targetStage}"`, 'success');
    await onRefresh();
  };

  const handleCreateOpp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    if (!contactId || !title.trim() || !description.trim()) {
      onToast('Selecciona contacto, título y detalle comercial.', 'error');
      return;
    }
    setSaving(true);
    try {
      const targetBranch =
        branchScope ?? user.branch_id ?? snapshot.branches[0]?.id ?? 1;

      if (contactType === 'lead') {
        const { error } = await supabase.rpc('crm_r315_create_lead_opportunity', {
          p_lead: contactId,
          p_title: title.trim(),
          p_branch: targetBranch,
          p_owner: user.id,
          p_pipeline: pipeline,
          p_amount: Number(amount || 0),
          p_next: dateTimeAtNoon(nextDate),
          p_folio: folio.trim() || null,
          p_segment: segment || null,
          p_description: description.trim(),
        });
        if (error) throw new Error(error.message);
      } else {
        const { error } = await supabase.rpc('crm_r315_create_client_opportunity', {
          p_client: contactId,
          p_title: title.trim(),
          p_branch: targetBranch,
          p_owner: user.id,
          p_pipeline: pipeline,
          p_amount: Number(amount || 0),
          p_next: dateTimeAtNoon(nextDate),
          p_folio: folio.trim() || null,
          p_description: description.trim(),
        });
        if (error) throw new Error(error.message);
      }

      onToast('Oportunidad creada con seguimiento agendado', 'success');
      setCreateOpen(false);
      setTitle('');
      setAmount('');
      setFolio('');
      setDescription('');
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Error al crear oportunidad', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCloseWon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !wonModalOpp) return;
    if (!wonPaid || !wonFolio.trim()) {
      onToast('Confirma que el pago fue recibido e ingresa el folio Microsip.', 'error');
      return;
    }
    const { error } = await supabase.rpc('crm_r12_close_paid', {
      p_opp: wonModalOpp.id,
      p_folio: wonFolio.trim(),
      p_paid: true,
    });
    if (error) {
      onToast(error.message, 'error');
      return;
    }
    onToast('Venta pagada confirmada y cliente consolidado en cartera', 'success');
    setWonModalOpp(null);
    await onRefresh();
  };

  const handleCloseLost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !lostModalOpp) return;
    if (lostReason.trim().length < 3) {
      onToast('Indica el motivo de pérdida.', 'error');
      return;
    }
    const { error } = await supabase
      .from('crm_opportunities')
      .update({
        status: 'lost',
        stage: 'Resultado',
        probability: 0,
        loss_reason: lostReason.trim(),
      })
      .eq('id', lostModalOpp.id);
    if (error) {
      onToast(error.message, 'error');
      return;
    }
    onToast('Oportunidad marcada como perdida', 'info');
    setLostModalOpp(null);
    setLostReason('');
    await onRefresh();
  };

  const totalAmount = useMemo(
    () => filteredOpps.reduce((s, o) => s + (o.amount_mxn || 0), 0),
    [filteredOpps]
  );

  return (
    <div className="p-6 max-w-[1400px] mx-auto space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-slate-900 tracking-tight">
            Oportunidades
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {PIPELINE_NAMES[pipeline]} · {filteredOpps.length} registros ·{' '}
            <span className="font-semibold text-slate-800 tabular-nums">
              {formatMoneyRounded(totalAmount)}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Pipeline Tabs */}
          <div className="flex rounded-lg border border-slate-200 bg-white overflow-hidden text-xs">
            {(Object.keys(PIPELINE_NAMES) as PipelineKey[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setPipeline(key)}
                className={`px-3 py-1.5 font-semibold whitespace-nowrap ${
                  pipeline === key
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                {PIPELINE_NAMES[key]}
              </button>
            ))}
          </div>

          {canCreate && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Nueva oportunidad
            </button>
          )}
        </div>
      </div>

      {/* Filter Row */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar proyecto, cliente o folio Microsip..."
            className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-200 rounded-lg bg-white"
          />
        </div>

        <div className="flex items-center gap-1.5 text-xs">
          {(
            [
              ['open', 'Abiertas (Kanban)'],
              ['won', 'Ganadas'],
              ['lost', 'Perdidas'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setStatusView(k)}
              className={`px-3 py-1.5 rounded-lg border font-semibold whitespace-nowrap ${
                statusView === k
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Kanban Board (for open) or Table (for won/lost) */}
      {statusView === 'open' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3.5">
          {stages.map((stageName) => {
            const colOpps = filteredOpps.filter((o) => o.stage === stageName);
            const colSum = colOpps.reduce((s, o) => s + (o.amount_mxn || 0), 0);

            return (
              <div
                key={stageName}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (!dragOppId) return;
                  const target = filteredOpps.find((o) => o.id === dragOppId);
                  setDragOppId(null);
                  if (target && target.stage !== stageName) {
                    handleStageChange(target, stageName);
                  }
                }}
                className="bg-slate-100/80 rounded-xl border border-slate-200 p-3 flex flex-col min-h-[340px]"
              >
                <div className="flex items-center justify-between mb-3 px-0.5">
                  <div className="min-w-0">
                    <h3 className="text-xs font-bold text-slate-900 truncate">{stageName}</h3>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      {colOpps.length} · {formatMoneyRounded(colSum)}
                    </p>
                  </div>
                </div>

                <div className="space-y-2.5 flex-1">
                  {colOpps.map((o) => {
                    const editable = canWriteRecord(
                      user.role,
                      user.store_name,
                      user.id,
                      o.branchName,
                      o.owner_id
                    );
                    const qCount = quoteCountByOpp.get(o.id) || 0;

                    return (
                      <div
                        key={o.id}
                        draggable={editable}
                        onDragStart={() => setDragOppId(o.id)}
                        className="bg-white rounded-lg border border-slate-200 p-3 space-y-2 cursor-grab active:cursor-grabbing"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenOppFile(o.id)}
                            className="text-xs font-bold text-slate-900 hover:text-blue-700 text-left leading-snug"
                          >
                            {o.title}
                          </button>
                        </div>

                        <p className="text-[11px] text-slate-600 truncate">{o.clientName}</p>

                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-bold text-slate-900 tabular-nums">
                            {formatMoneyRounded(o.amount_mxn)}
                          </span>
                          <span className="text-slate-500 tabular-nums">
                            {shortDate(o.dueDate)}
                          </span>
                        </div>

                        <p className="text-[10px] text-slate-400 truncate">
                          {o.branchName} · {o.ownerName}
                          {qCount > 0 ? ` · ${qCount} cot.` : ''}
                        </p>

                        <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenOppFile(o.id)}
                            className="px-2 py-1 rounded border border-slate-200 text-[10px] font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-1"
                          >
                            <FolderOpen className="w-3 h-3" />
                            Expediente
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenQuoteFromOpp(o)}
                            className="px-2 py-1 rounded bg-slate-900 text-white text-[10px] font-semibold hover:bg-slate-800 flex items-center gap-1"
                          >
                            <Calculator className="w-3 h-3" />
                            Cotizar
                          </button>
                          {editable && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setWonModalOpp(o);
                                  setWonFolio(o.microsip_folio || '');
                                  setWonPaid(false);
                                }}
                                title="Cerrar venta pagada"
                                className="p-1 rounded border border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setLostModalOpp(o);
                                  setLostReason('');
                                }}
                                title="Marcar pérdida"
                                className="p-1 rounded border border-rose-200 text-rose-700 hover:bg-rose-50"
                              >
                                <XCircle className="w-3 h-3" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                <th className="py-3 px-4 font-semibold">Oportunidad</th>
                <th className="py-3 px-4 font-semibold">Cliente / Prospecto</th>
                <th className="py-3 px-4 font-semibold">Sucursal y responsable</th>
                <th className="py-3 px-4 font-semibold">Folio / Motivo</th>
                <th className="py-3 px-4 font-semibold text-right">Importe MXN</th>
                <th className="py-3 px-4 font-semibold text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredOpps.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    Sin oportunidades registradas en este estado.
                  </td>
                </tr>
              ) : (
                filteredOpps.map((o) => (
                  <tr key={o.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-semibold text-slate-900">{o.title}</td>
                    <td className="py-3 px-4 text-slate-700">{o.clientName}</td>
                    <td className="py-3 px-4 text-slate-700">
                      {o.branchName} · {o.ownerName}
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      {o.status === 'won'
                        ? o.microsip_folio || 'Sin folio'
                        : o.loss_reason || 'Sin motivo'}
                    </td>
                    <td className="py-3 px-4 text-right font-bold tabular-nums text-slate-900">
                      {formatMoneyRounded(o.amount_mxn)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onOpenOppFile(o.id)}
                        className="px-2.5 py-1 rounded border border-slate-200 font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        Expediente
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Create Opportunity Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-lg p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-display font-bold text-slate-900">
                Nueva Oportunidad · {PIPELINE_NAMES[pipeline]}
              </h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateOpp} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setContactType('lead');
                    setContactId('');
                  }}
                  className={`py-2 rounded-lg border font-semibold ${
                    contactType === 'lead'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  Desde Prospecto
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setContactType('client');
                    setContactId('');
                  }}
                  className={`py-2 rounded-lg border font-semibold ${
                    contactType === 'client'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  Desde Cliente
                </button>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {contactType === 'lead' ? 'Prospecto *' : 'Cliente *'}
                </label>
                <select
                  required
                  value={contactId}
                  onChange={(e) => setContactId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Selecciona un contacto...</option>
                  {contactType === 'lead'
                    ? snapshot.leads
                        .filter((l) => !l.client_id && !l.r3110_archived_at)
                        .map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.full_name} · {l.branchName}
                          </option>
                        ))
                    : snapshot.clients
                        .filter((c) => !c.r319_archived_at && !c.r319_cancelled_at)
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.full_name} · {c.branchName}
                          </option>
                        ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Título del proyecto *</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ej. Suministro e instalación muro fachada"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Monto MXN *</label>
                  <input
                    type="number"
                    required
                    min="0"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Próxima acción *</label>
                  <input
                    type="date"
                    required
                    value={nextDate}
                    onChange={(e) => setNextDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Folio Microsip</label>
                  <input
                    type="text"
                    value={folio}
                    onChange={(e) => setFolio(e.target.value)}
                    placeholder="Opcional"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              {contactType === 'lead' && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Segmento</label>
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
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Detalle de necesidad / alcance *
                </label>
                <textarea
                  rows={3}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold"
                >
                  {saving ? 'Creando...' : 'Crear oportunidad'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* R12 Close Won Modal */}
      {wonModalOpp && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-md p-6 space-y-4 text-xs">
            <h3 className="text-base font-bold text-slate-900">Confirmar Venta Pagada (R12)</h3>
            <p className="text-slate-600">{wonModalOpp.title}</p>
            <form onSubmit={handleCloseWon} className="space-y-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Folio Microsip de remisión / factura *
                </label>
                <input
                  type="text"
                  required
                  value={wonFolio}
                  onChange={(e) => setWonFolio(e.target.value)}
                  placeholder="Ej. FAC-4821"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <label className="flex items-center gap-2 p-3 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={wonPaid}
                  onChange={(e) => setWonPaid(e.target.checked)}
                />
                <span className="font-semibold text-slate-800">
                  Confirmo que el pago está liquidado en Microsip y deseo convertir al contacto en cliente.
                </span>
              </label>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setWonModalOpp(null)}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-emerald-700 text-white font-semibold hover:bg-emerald-800"
                >
                  Confirmar cierre pagado
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Lost Reason Modal */}
      {lostModalOpp && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-md p-6 space-y-4 text-xs">
            <h3 className="text-base font-bold text-slate-900">Registrar Oportunidad Perdida</h3>
            <p className="text-slate-600">{lostModalOpp.title}</p>
            <form onSubmit={handleCloseLost} className="space-y-3">
              <textarea
                rows={3}
                required
                value={lostReason}
                onChange={(e) => setLostReason(e.target.value)}
                placeholder="Motivo de pérdida (precio, tiempo de entrega, competencia, cancelación...)"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setLostModalOpp(null)}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-rose-700 text-white font-semibold hover:bg-rose-800"
                >
                  Marcar perdida
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
