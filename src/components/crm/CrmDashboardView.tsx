import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Bell,
  Building2,
  CalendarClock,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  TrendingUp,
  UserPlus,
  Users,
} from 'lucide-react';
import { UserProfile, Quote } from '../../types';
import {
  AppView,
  CrmActivity,
  CrmBranch,
  CrmLead,
  CrmOpportunity,
  CrmProfile,
  CrmR20Event,
  CrmTask,
} from '../../types/crm';
import { CrmSnapshot, mxnDateKey, shortDate, todayOffset } from '../../utils/crmApi';
import { formatMoneyRounded } from '../../utils/storage';
import { supabase } from '../../utils/supabase';

interface CrmDashboardViewProps {
  user: UserProfile;
  snapshot: CrmSnapshot;
  quotes: Quote[];
  branchFilter: string;
  onNavigate: (view: AppView) => void;
  onOpenContactFile: (kind: 'lead' | 'client', id: string) => void;
  onOpenOppFile: (oppId: string) => void;
  onOpenQuote: (quoteId: string) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const CrmDashboardView: React.FC<CrmDashboardViewProps> = ({
  user,
  snapshot,
  quotes,
  branchFilter,
  onNavigate,
  onOpenContactFile,
  onOpenOppFile,
  onOpenQuote,
  onRefresh,
  onToast,
}) => {
  const [drawerTab, setDrawerTab] = useState<'none' | 'alerts' | 'r20' | 'exec'>('none');
  const [execDrillFilter, setExecDrillFilter] = useState<'all' | 'active' | 'risk' | 'overdue'>('all');

  const today = todayOffset(0);
  const plus3 = todayOffset(3);
  const branchScope =
    branchFilter !== 'all' && /^\d+$/.test(branchFilter) ? Number(branchFilter) : null;

  const filteredOpps = useMemo(() => {
    return snapshot.opportunities.filter((o) =>
      branchScope != null ? o.branch_id === branchScope : true
    );
  }, [snapshot.opportunities, branchScope]);

  const filteredLeads = useMemo(() => {
    return snapshot.leads.filter(
      (l) => !l.r3110_archived_at && (branchScope != null ? l.branch_id === branchScope : true)
    );
  }, [snapshot.leads, branchScope]);

  const filteredTasks = useMemo(() => {
    return snapshot.tasks.filter((t) =>
      branchScope != null ? t.branch_id === branchScope : true
    );
  }, [snapshot.tasks, branchScope]);

  const filteredClients = useMemo(() => {
    return snapshot.clients.filter(
      (c) =>
        !c.r319_archived_at &&
        (branchScope != null ? c.source_branch_id === branchScope : true)
    );
  }, [snapshot.clients, branchScope]);

  const openOpps = useMemo(() => filteredOpps.filter((o) => o.status === 'open'), [filteredOpps]);
  const wonOpps = useMemo(() => filteredOpps.filter((o) => o.status === 'won'), [filteredOpps]);

  const pipelineValue = useMemo(
    () => openOpps.reduce((sum, o) => sum + (o.amount_mxn || 0), 0),
    [openOpps]
  );
  const wonValue = useMemo(
    () => wonOpps.reduce((sum, o) => sum + (o.amount_mxn || 0), 0),
    [wonOpps]
  );

  // R31 Alerts Engine
  const alerts = useMemo(() => {
    const now = Date.now();
    const minAge = (iso?: string | null) =>
      iso ? Math.floor((now - new Date(iso).getTime()) / 60000) : 0;

    const leadActivityMap = new Map<string, CrmActivity[]>();
    snapshot.activities.forEach((a) => {
      if (!a.lead_id) return;
      const list = leadActivityMap.get(a.lead_id) || [];
      list.push(a);
      leadActivityMap.set(a.lead_id, list);
    });

    const staleLeads15: CrmLead[] = [];
    const staleLeads60: CrmLead[] = [];
    filteredLeads
      .filter((l) => !l.client_id)
      .forEach((l) => {
        const acts = (leadActivityMap.get(l.id) || []).filter((a) => a.kind === 'contacto');
        if (acts.length > 0) return;
        const age = minAge(l.created_at);
        if (age >= 60) staleLeads60.push(l);
        else if (age >= 15) staleLeads15.push(l);
      });

    const overdueOpps = openOpps.filter((o) => o.dueDate && o.dueDate < today);
    const quoteNoFollowup = openOpps.filter(
      (o) =>
        ['Cotizado en Microsip', 'Propuesta'].includes(o.stage) &&
        (!o.dueDate || o.dueDate <= today)
    );
    const stagnantOpps = openOpps.filter((o) => minAge(o.r31_stage_at || o.created_at) >= 14 * 1440);
    const inactiveOwnerIds = new Set(
      snapshot.profiles.filter((p) => !p.active).map((p) => p.user_id)
    );
    const inactivePortfolio = openOpps.filter((o) => inactiveOwnerIds.has(o.owner_id));

    return {
      staleLeads15,
      staleLeads60,
      overdueOpps,
      quoteNoFollowup,
      stagnantOpps,
      inactivePortfolio,
      totalCount:
        staleLeads60.length +
        staleLeads15.length +
        overdueOpps.length +
        quoteNoFollowup.length +
        inactivePortfolio.length,
    };
  }, [filteredLeads, openOpps, snapshot.activities, snapshot.profiles, today]);

  // R31.6 Priority Buckets
  const buckets = useMemo(() => {
    const myOnly =
      user.role === 'seller'
        ? (ownerId: string) => ownerId === user.id
        : () => true;

    const overdueTasks = filteredTasks.filter(
      (t) => t.status !== 'Terminada' && t.dueDate && t.dueDate < today && myOnly(t.assigned_to)
    );
    const todayTasks = filteredTasks.filter(
      (t) => t.status !== 'Terminada' && t.dueDate === today && myOnly(t.assigned_to)
    );
    const soonTasks = filteredTasks.filter(
      (t) =>
        t.status !== 'Terminada' &&
        t.dueDate &&
        t.dueDate > today &&
        t.dueDate <= plus3 &&
        myOnly(t.assigned_to)
    );
    const noDateOpps = openOpps.filter((o) => !o.dueDate && myOnly(o.owner_id));

    return { overdueTasks, todayTasks, soonTasks, noDateOpps };
  }, [filteredTasks, openOpps, today, plus3, user]);

  // R23 Jornada
  const r23Stats = useMemo(() => {
    const todayKey = mxnDateKey(new Date().toISOString());
    const mine = (uid?: string | null) =>
      user.role === 'seller' ? uid === user.id : true;

    const contactsToday = snapshot.activities.filter(
      (a) =>
        a.kind === 'contacto' &&
        mxnDateKey(a.created_at) === todayKey &&
        mine(a.author_id)
    ).length;

    const tasksDoneToday = filteredTasks.filter(
      (t) =>
        t.status === 'Terminada' &&
        mxnDateKey(t.finished_at) === todayKey &&
        mine(t.assigned_to)
    ).length;

    const pendingToday = filteredTasks.filter(
      (t) =>
        t.status !== 'Terminada' &&
        t.dueDate &&
        t.dueDate <= today &&
        mine(t.assigned_to)
    ).length;

    return { contactsToday, tasksDoneToday, pendingToday };
  }, [snapshot.activities, filteredTasks, today, user]);

  // R31.3 Branch summary
  const branchSummary = useMemo(() => {
    return snapshot.branches
      .filter((b) => (branchScope != null ? b.id === branchScope : true))
      .map((b: CrmBranch) => {
        const leads = snapshot.leads.filter((l) => l.branch_id === b.id && !l.r3110_archived_at);
        const opps = snapshot.opportunities.filter((o) => o.branch_id === b.id);
        const open = opps.filter((o) => o.status === 'open');
        const won = opps.filter((o) => o.status === 'won');
        const overdue = open.filter((o) => o.dueDate && o.dueDate < today);
        return {
          branch: b,
          leadsCount: leads.length,
          openCount: open.length,
          openAmount: open.reduce((s, o) => s + o.amount_mxn, 0),
          wonCount: won.length,
          wonAmount: won.reduce((s, o) => s + o.amount_mxn, 0),
          overdueCount: overdue.length,
        };
      });
  }, [snapshot, branchScope, today]);

  const handleMarkR20Read = async (eventId: string) => {
    if (!supabase) return;
    const { error } = await supabase.rpc('crm_r20_read', { p_event: eventId });
    if (error) {
      onToast(error.message, 'error');
      return;
    }
    onToast('Notificación marcada como leída', 'success');
    await onRefresh();
  };

  const recentQuotes = useMemo(() => quotes.slice(0, 5), [quotes]);

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-slate-900 tracking-tight">
            Resumen Comercial
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {user.display_name} · {user.store_name} · {shortDate(today)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setDrawerTab(drawerTab === 'alerts' ? 'none' : 'alerts')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition flex items-center gap-2 whitespace-nowrap shrink-0 ${
              alerts.totalCount > 0
                ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            Alertas ({alerts.totalCount})
          </button>

          {['director', 'manager', 'seller'].includes(user.role) && (
            <button
              type="button"
              onClick={() => setDrawerTab(drawerTab === 'r20' ? 'none' : 'r20')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition flex items-center gap-2 whitespace-nowrap shrink-0 ${
                snapshot.r20Unread > 0
                  ? 'bg-blue-50 text-blue-800 border-blue-200 hover:bg-blue-100'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Bell className="w-3.5 h-3.5" />
              Multisucursal {snapshot.r20Unread > 0 ? `(${snapshot.r20Unread})` : ''}
            </button>
          )}

          {user.role === 'director' && (
            <button
              type="button"
              onClick={() => setDrawerTab(drawerTab === 'exec' ? 'none' : 'exec')}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 transition flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <Building2 className="w-3.5 h-3.5" />
              Vista Ejecutiva
            </button>
          )}
        </div>
      </div>

      {/* Collapsible Alerts / R20 / Executive Panel */}
      {drawerTab === 'alerts' && (
        <div className="bg-white rounded-xl border border-amber-200 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              Centro de Alertas Operativas
            </h2>
            <button
              type="button"
              onClick={() => setDrawerTab('none')}
              className="text-xs font-semibold text-slate-500 hover:text-slate-800"
            >
              Cerrar
            </button>
          </div>
          {alerts.totalCount === 0 && alerts.stagnantOpps.length === 0 ? (
            <p className="text-sm text-emerald-700">
              Sin alertas críticas pendientes en tu ámbito actual.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/70">
                <p className="font-semibold text-slate-900">
                  Prospectos sin contacto &gt; 60 min ({alerts.staleLeads60.length})
                </p>
                <p className="text-slate-500 mt-1">
                  Requieren atención inmediata del asesor asignado.
                </p>
                <div className="mt-2 space-y-1">
                  {alerts.staleLeads60.slice(0, 4).map((l) => (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => onOpenContactFile('lead', l.id)}
                      className="block text-left text-blue-700 hover:underline truncate w-full"
                    >
                      {l.full_name} · {l.branchName}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/70">
                <p className="font-semibold text-slate-900">
                  Seguimientos vencidos ({alerts.overdueOpps.length})
                </p>
                <p className="text-slate-500 mt-1">
                  Oportunidades abiertas con próxima fecha pasada.
                </p>
                <div className="mt-2 space-y-1">
                  {alerts.overdueOpps.slice(0, 4).map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => onOpenOppFile(o.id)}
                      className="block text-left text-blue-700 hover:underline truncate w-full"
                    >
                      {o.title} · {shortDate(o.dueDate)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/70">
                <p className="font-semibold text-slate-900">
                  Cotizadas sin seguimiento ({alerts.quoteNoFollowup.length})
                </p>
                <p className="text-slate-500 mt-1">
                  En propuesta o Microsip sin fecha futura vigente.
                </p>
                <div className="mt-2 space-y-1">
                  {alerts.quoteNoFollowup.slice(0, 4).map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => onOpenOppFile(o.id)}
                      className="block text-left text-blue-700 hover:underline truncate w-full"
                    >
                      {o.title} · {o.clientName}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {drawerTab === 'r20' && (
        <div className="bg-white rounded-xl border border-blue-200 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              Actividad Multisucursal ({snapshot.r20Events.length})
            </h2>
            <button
              type="button"
              onClick={() => setDrawerTab('none')}
              className="text-xs font-semibold text-slate-500 hover:text-slate-800"
            >
              Cerrar
            </button>
          </div>
          {snapshot.r20Events.length === 0 ? (
            <p className="text-sm text-slate-500">Sin avisos inter-sucursal registrados.</p>
          ) : (
            <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
              {snapshot.r20Events.slice(0, 20).map((ev: CrmR20Event) => (
                <div key={ev.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">
                      {ev.contact_name} · {ev.kind}
                    </p>
                    <p className="text-slate-500 mt-0.5">
                      {ev.actor_name} ({ev.actor_branch_name}) · {shortDate(ev.created_at)}
                    </p>
                    {ev.notes && <p className="text-slate-700 mt-1">{ev.notes}</p>}
                  </div>
                  {ev.incoming && !ev.read_at && (
                    <button
                      type="button"
                      onClick={() => handleMarkR20Read(ev.id)}
                      className="px-2.5 py-1 rounded-md border border-blue-200 bg-blue-50 text-blue-700 font-semibold hover:bg-blue-100 whitespace-nowrap shrink-0"
                    >
                      Marcar leído
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {drawerTab === 'exec' && user.role === 'director' && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-slate-900">
              Comparativo Ejecutivo por Sucursal
            </h2>
            <div className="flex items-center gap-1.5 text-xs">
              {(['all', 'active', 'overdue'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setExecDrillFilter(k)}
                  className={`px-2.5 py-1 rounded-md border font-medium ${
                    execDrillFilter === k
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {k === 'all' ? 'Todas' : k === 'active' ? 'Con abiertas' : 'Con atrasos'}
                </button>
              ))}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-4 font-semibold">Sucursal</th>
                  <th className="py-2 pr-4 font-semibold text-right">Prospectos</th>
                  <th className="py-2 pr-4 font-semibold text-right">Abiertas</th>
                  <th className="py-2 pr-4 font-semibold text-right">Pipeline</th>
                  <th className="py-2 pr-4 font-semibold text-right">Ganadas</th>
                  <th className="py-2 pr-4 font-semibold text-right">Vencidas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {branchSummary
                  .filter((row) =>
                    execDrillFilter === 'active'
                      ? row.openCount > 0
                      : execDrillFilter === 'overdue'
                      ? row.overdueCount > 0
                      : true
                  )
                  .map((row) => (
                    <tr key={row.branch.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pr-4 font-semibold text-slate-900">
                        {row.branch.name}
                      </td>
                      <td className="py-2.5 pr-4 text-right tabular-nums text-slate-700">
                        {row.leadsCount}
                      </td>
                      <td className="py-2.5 pr-4 text-right tabular-nums text-slate-700">
                        {row.openCount}
                      </td>
                      <td className="py-2.5 pr-4 text-right tabular-nums font-semibold text-slate-900">
                        {formatMoneyRounded(row.openAmount)}
                      </td>
                      <td className="py-2.5 pr-4 text-right tabular-nums font-semibold text-emerald-700">
                        {row.wonCount} · {formatMoneyRounded(row.wonAmount)}
                      </td>
                      <td className="py-2.5 pr-4 text-right tabular-nums text-amber-700 font-semibold">
                        {row.overdueCount}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Pipeline activo</span>
            <TrendingUp className="w-4 h-4 text-slate-400" />
          </div>
          <p className="text-2xl font-display font-bold text-slate-900 mt-2 tabular-nums">
            {formatMoneyRounded(pipelineValue)}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {openOpps.length} oportunidades abiertas
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Ventas pagadas</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-display font-bold text-slate-900 mt-2 tabular-nums">
            {formatMoneyRounded(wonValue)}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {wonOpps.length} cierres confirmados
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Prospectos y clientes</span>
            <Users className="w-4 h-4 text-slate-400" />
          </div>
          <p className="text-2xl font-display font-bold text-slate-900 mt-2 tabular-nums">
            {filteredLeads.filter((l) => !l.client_id).length} / {filteredClients.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Prospectos activos · Clientes cartera
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Jornada de hoy</span>
            <Clock className="w-4 h-4 text-slate-400" />
          </div>
          <p className="text-2xl font-display font-bold text-slate-900 mt-2 tabular-nums">
            {r23Stats.contactsToday} · {r23Stats.tasksDoneToday}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            Contactos hoy · Tareas cerradas ({r23Stats.pendingToday} pendientes)
          </p>
        </div>
      </div>

      {/* Main Split: Priority Buckets + Recent Cotizador Express */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Prioridades de Seguimiento
              </h2>
              <p className="text-xs text-slate-500">
                Agenda operativa ordenada por urgencia
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('tasks')}
              className="text-xs font-semibold text-blue-700 hover:underline flex items-center gap-1"
            >
              Ver todas las tareas <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-lg border border-slate-200 p-3.5">
              <div className="flex items-center justify-between text-xs font-semibold text-rose-700 mb-2">
                <span>Vencidas ({buckets.overdueTasks.length})</span>
                <CalendarClock className="w-3.5 h-3.5" />
              </div>
              {buckets.overdueTasks.length === 0 ? (
                <p className="text-xs text-slate-400">Sin tareas vencidas</p>
              ) : (
                <ul className="space-y-1.5 text-xs">
                  {buckets.overdueTasks.slice(0, 5).map((t: CrmTask) => (
                    <li key={t.id} className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          t.opportunity_id ? onOpenOppFile(t.opportunity_id) : onNavigate('tasks')
                        }
                        className="text-left text-slate-800 hover:text-blue-700 truncate"
                      >
                        {t.title}
                      </button>
                      <span className="text-rose-600 tabular-nums shrink-0">
                        {shortDate(t.dueDate)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-lg border border-slate-200 p-3.5">
              <div className="flex items-center justify-between text-xs font-semibold text-blue-700 mb-2">
                <span>Para hoy ({buckets.todayTasks.length})</span>
                <Clock className="w-3.5 h-3.5" />
              </div>
              {buckets.todayTasks.length === 0 ? (
                <p className="text-xs text-slate-400">Sin pendientes para hoy</p>
              ) : (
                <ul className="space-y-1.5 text-xs">
                  {buckets.todayTasks.slice(0, 5).map((t: CrmTask) => (
                    <li key={t.id} className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          t.opportunity_id ? onOpenOppFile(t.opportunity_id) : onNavigate('tasks')
                        }
                        className="text-left text-slate-800 hover:text-blue-700 truncate"
                      >
                        {t.title}
                      </button>
                      <span className="text-slate-500 shrink-0">{t.ownerName}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-lg border border-slate-200 p-3.5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-700 mb-2">
                <span>Próximos 3 días ({buckets.soonTasks.length})</span>
              </div>
              {buckets.soonTasks.length === 0 ? (
                <p className="text-xs text-slate-400">Sin agenda próxima</p>
              ) : (
                <ul className="space-y-1.5 text-xs">
                  {buckets.soonTasks.slice(0, 4).map((t: CrmTask) => (
                    <li key={t.id} className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          t.opportunity_id ? onOpenOppFile(t.opportunity_id) : onNavigate('tasks')
                        }
                        className="text-left text-slate-800 hover:text-blue-700 truncate"
                      >
                        {t.title}
                      </button>
                      <span className="text-slate-500 tabular-nums shrink-0">
                        {shortDate(t.dueDate)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-lg border border-slate-200 p-3.5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-700 mb-2">
                <span>Abiertas sin fecha ({buckets.noDateOpps.length})</span>
              </div>
              {buckets.noDateOpps.length === 0 ? (
                <p className="text-xs text-slate-400">Todas tienen próxima acción</p>
              ) : (
                <ul className="space-y-1.5 text-xs">
                  {buckets.noDateOpps.slice(0, 4).map((o) => (
                    <li key={o.id} className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenOppFile(o.id)}
                        className="text-left text-slate-800 hover:text-blue-700 truncate"
                      >
                        {o.title}
                      </button>
                      <span className="text-slate-500 shrink-0">{o.ownerName}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>

        {/* Right: Quick Actions + Cotizador Express */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Cotizador Express</h2>
              <button
                type="button"
                onClick={() => onNavigate('cliente')}
                className="text-xs font-semibold text-blue-700 hover:underline"
              >
                Abrir módulo
              </button>
            </div>

            {recentQuotes.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">
                Aún no hay cotizaciones técnicas registradas en este ámbito.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {recentQuotes.map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => onOpenQuote(q.id)}
                    className="w-full py-2.5 text-left hover:bg-slate-50 rounded-lg px-2 transition flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {q.folio} · {q.client_name || 'Sin cliente'}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {q.store} · {q.status}
                      </p>
                    </div>
                    <span className="text-xs font-bold text-slate-900 tabular-nums shrink-0">
                      {formatMoneyRounded(q.total_mxn || 0)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-slate-100 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onNavigate('leads')}
              className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center justify-center gap-1.5"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Nuevo prospecto
            </button>
            <button
              type="button"
              onClick={() => onNavigate('cliente')}
              className="px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 flex items-center justify-center gap-1.5"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Nueva cotización
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
