import React, { useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Megaphone,
  Paperclip,
  Plus,
  ShieldAlert,
  X,
} from 'lucide-react';
import { UserProfile } from '../../types';
import { CrmCase, CrmTask } from '../../types/crm';
import {
  canWriteRecord,
  CrmSnapshot,
  dateTimeAtNoon,
  shortDate,
  todayOffset,
} from '../../utils/crmApi';
import { createUuid, formatMoneyRounded } from '../../utils/storage';
import { STORAGE_BUCKET, supabase } from '../../utils/supabase';

interface CrmTasksCasesViewProps {
  mode: 'tasks' | 'calendar' | 'cases' | 'campaigns';
  user: UserProfile;
  snapshot: CrmSnapshot;
  branchFilter: string;
  onOpenOppFile: (oppId: string) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const CrmTasksCasesView: React.FC<CrmTasksCasesViewProps> = ({
  mode,
  user,
  snapshot,
  branchFilter,
  onOpenOppFile,
  onRefresh,
  onToast,
}) => {
  const [taskFilter, setTaskFilter] = useState<'pending' | 'done' | 'all'>('pending');
  const [newTaskOpen, setNewTaskOpen] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDue, setTaskDue] = useState(todayOffset(1));
  const [taskPriority, setTaskPriority] = useState<'Alta' | 'Media' | 'Baja'>('Media');
  const [taskDesc, setTaskDesc] = useState('');

  // R31.5 Followup completion modal
  const [followupTask, setFollowupTask] = useState<CrmTask | null>(null);
  const [fChannel, setFChannel] = useState('WhatsApp');
  const [fOutcome, setFOutcome] = useState('Cliente interesado');
  const [fNextDate, setFNextDate] = useState(todayOffset(2));
  const [fNotes, setFNotes] = useState('');
  const [fFiles, setFFiles] = useState<File[]>([]);
  const [fBusy, setFBusy] = useState(false);

  // Case modal
  const [newCaseOpen, setNewCaseOpen] = useState(false);
  const [caseTitle, setCaseTitle] = useState('');
  const [caseClientId, setCaseClientId] = useState('');
  const [caseCategory, setCaseCategory] = useState('Instalación');
  const [caseDue, setCaseDue] = useState(todayOffset(3));
  const [caseDesc, setCaseDesc] = useState('');

  const branchScope =
    branchFilter !== 'all' && /^\d+$/.test(branchFilter) ? Number(branchFilter) : null;

  const visibleTasks = useMemo(() => {
    return snapshot.tasks
      .filter((t) => {
        if (branchScope != null && t.branch_id !== branchScope) return false;
        if (taskFilter === 'pending' && t.status === 'Terminada') return false;
        if (taskFilter === 'done' && t.status !== 'Terminada') return false;
        return true;
      })
      .sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'));
  }, [snapshot.tasks, branchScope, taskFilter]);

  const visibleCases = useMemo(() => {
    return snapshot.cases.filter((c) =>
      branchScope != null ? c.branch_id === branchScope : true
    );
  }, [snapshot.cases, branchScope]);

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !taskTitle.trim()) return;
    const { error } = await supabase.from('crm_tasks').insert({
      title: taskTitle.trim(),
      branch_id: branchScope ?? user.branch_id ?? null,
      assigned_to: user.id,
      due_at: dateTimeAtNoon(taskDue),
      priority: taskPriority,
      status: 'Pendiente',
      description: taskDesc.trim(),
    });
    if (error) {
      onToast(error.message, 'error');
      return;
    }
    onToast('Tarea agendada', 'success');
    setNewTaskOpen(false);
    setTaskTitle('');
    setTaskDesc('');
    await onRefresh();
  };

  const handleCompleteSimpleTask = async (t: CrmTask) => {
    if (!supabase) return;
    if (t.opportunity_id) {
      setFollowupTask(t);
      setFNotes('');
      setFFiles([]);
      return;
    }
    const { error } = await supabase
      .from('crm_tasks')
      .update({ status: 'Terminada', finished_at: new Date().toISOString() })
      .eq('id', t.id);
    if (error) {
      onToast(error.message, 'error');
      return;
    }
    onToast('Tarea marcada como terminada', 'success');
    await onRefresh();
  };

  const handleSubmitFollowup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !followupTask || !followupTask.opportunity_id) return;
    if (!fNotes.trim()) {
      onToast('Los comentarios del seguimiento son obligatorios.', 'error');
      return;
    }
    setFBusy(true);
    try {
      const evidencePaths: string[] = [];
      for (const file of fFiles.slice(0, 5)) {
        const safe = file.name.replace(/[^a-zA-Z0-9_.-]/g, '_');
        const path = `opportunity/${followupTask.opportunity_id}/Seguimiento/${followupTask.id}_${Date.now()}_${safe}`;
        const { error: upErr } = await supabase.storage
          .from(STORAGE_BUCKET)
          .upload(path, file, { contentType: file.type, upsert: true });
        if (upErr) throw new Error(upErr.message);
        evidencePaths.push(path);
      }

      const { error } = await supabase.rpc('crm_r315_followup', {
        p_id: createUuid(),
        p_opp: followupTask.opportunity_id,
        p_channel: fChannel,
        p_outcome: fOutcome,
        p_notes: fNotes.trim(),
        p_next: dateTimeAtNoon(fNextDate),
        p_evidence: evidencePaths,
      });
      if (error) throw new Error(error.message);

      onToast('Seguimiento guardado y próxima acción reprogramada', 'success');
      setFollowupTask(null);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Error al cerrar seguimiento', 'error');
    } finally {
      setFBusy(false);
    }
  };

  const handleCreateCase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !caseClientId || !caseTitle.trim()) return;
    const targetClient = snapshot.clients.find((c) => c.id === caseClientId);
    const { error } = await supabase.from('crm_cases').insert({
      title: caseTitle.trim(),
      client_id: caseClientId,
      branch_id: targetClient?.source_branch_id || user.branch_id || 1,
      owner_id: user.id,
      category: caseCategory,
      due_at: dateTimeAtNoon(caseDue),
      status: 'Abierta',
      description: caseDesc.trim(),
    });
    if (error) {
      onToast(error.message, 'error');
      return;
    }
    onToast('Incidencia posventa abierta', 'success');
    setNewCaseOpen(false);
    setCaseTitle('');
    setCaseDesc('');
    await onRefresh();
  };

  const handleCaseStatusChange = async (c: CrmCase, status: string) => {
    if (!supabase) return;
    const { error } = await supabase.from('crm_cases').update({ status }).eq('id', c.id);
    if (error) {
      onToast(error.message, 'error');
      return;
    }
    onToast(`Incidencia actualizada a ${status}`, 'success');
    await onRefresh();
  };

  if (mode === 'campaigns') {
    return (
      <div className="p-6 max-w-6xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-display font-bold text-slate-900">Campañas</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Inversión, canales de adquisición y captación ({snapshot.campaigns.length})
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                <th className="py-3 px-4 font-semibold">Campaña</th>
                <th className="py-3 px-4 font-semibold">Canal</th>
                <th className="py-3 px-4 font-semibold">Estado</th>
                <th className="py-3 px-4 font-semibold text-right">Presupuesto</th>
                <th className="py-3 px-4 font-semibold text-right">Prospectos</th>
                <th className="py-3 px-4 font-semibold">Notas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {snapshot.campaigns.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    Sin campañas registradas en base de datos.
                  </td>
                </tr>
              ) : (
                snapshot.campaigns.map((camp) => (
                  <tr key={camp.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-semibold text-slate-900 flex items-center gap-2">
                      <Megaphone className="w-3.5 h-3.5 text-slate-400" />
                      {camp.name}
                    </td>
                    <td className="py-3 px-4 text-slate-700">{camp.channel}</td>
                    <td className="py-3 px-4 text-slate-700">{camp.status}</td>
                    <td className="py-3 px-4 text-right font-semibold tabular-nums">
                      {formatMoneyRounded(camp.budget_mxn)}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums">{camp.leads_count}</td>
                    <td className="py-3 px-4 text-slate-500">{camp.notes || '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (mode === 'cases') {
    return (
      <div className="p-6 max-w-6xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-display font-bold text-slate-900">
              Posventa e Incidencias
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Garantías, ajustes de instalación y satisfacción ({visibleCases.length})
            </p>
          </div>
          {['director', 'manager', 'seller'].includes(user.role) && (
            <button
              type="button"
              onClick={() => setNewCaseOpen(true)}
              className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Nueva incidencia
            </button>
          )}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                <th className="py-3 px-4 font-semibold">Incidencia</th>
                <th className="py-3 px-4 font-semibold">Cliente</th>
                <th className="py-3 px-4 font-semibold">Categoría</th>
                <th className="py-3 px-4 font-semibold">Sucursal y responsable</th>
                <th className="py-3 px-4 font-semibold">Compromiso</th>
                <th className="py-3 px-4 font-semibold text-right">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleCases.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    Sin incidencias posventa registradas.
                  </td>
                </tr>
              ) : (
                visibleCases.map((c) => {
                  const editable = canWriteRecord(
                    user.role,
                    user.store_name,
                    user.id,
                    c.branchName,
                    c.owner_id
                  );
                  return (
                    <tr key={c.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                          <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
                          {c.title}
                        </p>
                        {c.description && (
                          <p className="text-[11px] text-slate-500 mt-0.5">{c.description}</p>
                        )}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-800">{c.clientName}</td>
                      <td className="py-3 px-4 text-slate-700">{c.category}</td>
                      <td className="py-3 px-4 text-slate-700">
                        {c.branchName} · {c.ownerName}
                      </td>
                      <td className="py-3 px-4 tabular-nums text-slate-600">
                        {shortDate(c.dueDate)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <select
                          disabled={!editable}
                          value={c.status}
                          onChange={(e) => handleCaseStatusChange(c, e.target.value)}
                          className="px-2.5 py-1 border border-slate-200 rounded-lg bg-white text-xs font-semibold disabled:opacity-60"
                        >
                          {['Abierta', 'En diagnóstico', 'En visita', 'Resuelta', 'Cerrada'].map(
                            (st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            )
                          )}
                        </select>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {newCaseOpen && (
          <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-md p-6 space-y-4 text-xs">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900">Nueva Incidencia Posventa</h3>
                <button
                  type="button"
                  onClick={() => setNewCaseOpen(false)}
                  className="text-slate-400 hover:text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleCreateCase} className="space-y-3">
                <select
                  required
                  value={caseClientId}
                  onChange={(e) => setCaseClientId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Selecciona cliente...</option>
                  {snapshot.clients.map((cl) => (
                    <option key={cl.id} value={cl.id}>
                      {cl.full_name} · {cl.branchName}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  value={caseTitle}
                  onChange={(e) => setCaseTitle(e.target.value)}
                  placeholder="Título del caso *"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={caseCategory}
                    onChange={(e) => setCaseCategory(e.target.value)}
                    className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {['Instalación', 'Producto', 'Facturación', 'Garantía', 'Otro'].map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                  <input
                    type="date"
                    required
                    value={caseDue}
                    onChange={(e) => setCaseDue(e.target.value)}
                    className="px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <textarea
                  rows={3}
                  value={caseDesc}
                  onChange={(e) => setCaseDesc(e.target.value)}
                  placeholder="Descripción del detalle..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setNewCaseOpen(false)}
                    className="px-3.5 py-2 rounded-lg border border-slate-200 font-semibold"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold"
                  >
                    Abrir caso
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  // TASKS OR CALENDAR
  const today = todayOffset(0);

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-slate-900">
            {mode === 'calendar' ? 'Agenda Comercial' : 'Tareas y Seguimientos'}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Compromisos de seguimiento con cierre auditado ({visibleTasks.length})
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex rounded-lg border border-slate-200 bg-white overflow-hidden text-xs">
            {(
              [
                ['pending', 'Pendientes'],
                ['done', 'Terminadas'],
                ['all', 'Todas'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setTaskFilter(k)}
                className={`px-3 py-1.5 font-semibold ${
                  taskFilter === k ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setNewTaskOpen(true)}
            className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" /> Nueva tarea
          </button>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 text-xs">
        {visibleTasks.length === 0 ? (
          <p className="p-10 text-center text-slate-400">No hay tareas para mostrar.</p>
        ) : (
          visibleTasks.map((t) => {
            const isOverdue = t.status !== 'Terminada' && t.dueDate && t.dueDate < today;
            return (
              <div
                key={t.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <Calendar
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isOverdue ? 'text-rose-600' : 'text-slate-400'
                      }`}
                    />
                    <span className="font-bold text-slate-900">{t.title}</span>
                    <span
                      className={`text-[11px] font-semibold tabular-nums ${
                        isOverdue ? 'text-rose-600' : 'text-slate-500'
                      }`}
                    >
                      {shortDate(t.dueDate)}
                    </span>
                  </div>
                  <p className="text-slate-500">
                    {t.branchName} · {t.ownerName} · Prioridad {t.priority}
                    {t.contact_channel ? ` · ${t.contact_channel} (${t.contact_result})` : ''}
                  </p>
                  {t.description && <p className="text-slate-700">{t.description}</p>}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {t.opportunity_id && (
                    <button
                      type="button"
                      onClick={() => onOpenOppFile(t.opportunity_id!)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      Ver proyecto
                    </button>
                  )}
                  {t.status !== 'Terminada' ? (
                    <button
                      type="button"
                      onClick={() => handleCompleteSimpleTask(t)}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-semibold hover:bg-slate-800 flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {t.opportunity_id ? 'Registrar seguimiento' : 'Completar'}
                    </button>
                  ) : (
                    <span className="text-emerald-700 font-semibold">Terminada</span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Create General Task Modal */}
      {newTaskOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-md p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Nueva Tarea</h3>
              <button
                type="button"
                onClick={() => setNewTaskOpen(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateTask} className="space-y-3">
              <input
                type="text"
                required
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="Título de la tarea *"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  required
                  value={taskDue}
                  onChange={(e) => setTaskDue(e.target.value)}
                  className="px-3 py-2 border border-slate-200 rounded-lg"
                />
                <select
                  value={taskPriority}
                  onChange={(e) => setTaskPriority(e.target.value as any)}
                  className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="Alta">Alta</option>
                  <option value="Media">Media</option>
                  <option value="Baja">Baja</option>
                </select>
              </div>
              <textarea
                rows={3}
                value={taskDesc}
                onChange={(e) => setTaskDesc(e.target.value)}
                placeholder="Notas adicionales..."
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setNewTaskOpen(false)}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold"
                >
                  Agendar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* R31.5 Followup with Evidence Modal */}
      {followupTask && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-lg p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Registrar Seguimiento Comercial (R31.5)
              </h3>
              <button
                type="button"
                onClick={() => setFollowupTask(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-slate-600">{followupTask.title}</p>
            <form onSubmit={handleSubmitFollowup} className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Medio</label>
                  <select
                    value={fChannel}
                    onChange={(e) => setFChannel(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {['WhatsApp', 'Llamada', 'Correo', 'Visita'].map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Resultado</label>
                  <select
                    value={fOutcome}
                    onChange={(e) => setFOutcome(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {[
                      'Cliente interesado',
                      'Solicita seguimiento',
                      'Solicita cotización',
                      'Cotización enviada',
                      'En negociación',
                      'Visita programada',
                      'No contestó',
                      'No interesado',
                    ].map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Próxima acción</label>
                  <input
                    type="date"
                    required
                    value={fNextDate}
                    onChange={(e) => setFNextDate(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Comentarios obligatorios *
                </label>
                <textarea
                  rows={3}
                  required
                  value={fNotes}
                  onChange={(e) => setFNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Evidencias opcionales (máx 5 imágenes o PDFs)
                </label>
                <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 cursor-pointer font-semibold">
                  <Paperclip className="w-3.5 h-3.5" />
                  Seleccionar archivos ({fFiles.length})
                  <input
                    type="file"
                    multiple
                    accept="image/*,.pdf"
                    onChange={(e) => setFFiles(Array.from(e.target.files || []).slice(0, 5))}
                    className="hidden"
                  />
                </label>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setFollowupTask(null)}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={fBusy}
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold"
                >
                  {fBusy ? 'Guardando...' : 'Registrar seguimiento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
