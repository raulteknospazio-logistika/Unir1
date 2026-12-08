import React, { useMemo, useState } from 'react';
import { BarChart3, Download, Target, Upload } from 'lucide-react';
import { Quote, UserProfile } from '../../types';
import { PIPELINE_NAMES, PipelineKey } from '../../types/crm';
import { CrmSnapshot, mxnDateKey } from '../../utils/crmApi';
import { formatMoneyRounded } from '../../utils/storage';
import { supabase } from '../../utils/supabase';

interface CrmReportsViewProps {
  user: UserProfile;
  snapshot: CrmSnapshot;
  quotes: Quote[];
  branchFilter: string;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const CrmReportsView: React.FC<CrmReportsViewProps> = ({
  user,
  snapshot,
  quotes,
  branchFilter,
  onRefresh,
  onToast,
}) => {
  const currentMonth = new Date().toISOString().slice(0, 7);
  const [month, setMonth] = useState(currentMonth);
  const [tab, setTab] = useState<'general' | 'r24'>(
    user.role === 'director' ? 'r24' : 'general'
  );

  // R24 Goals editor
  const [goalBranchId, setGoalBranchId] = useState<number>(snapshot.branches[0]?.id || 1);
  const [goalAmount, setGoalAmount] = useState('');
  const [savingGoal, setSavingGoal] = useState(false);

  // R25 Microsip CSV import
  const [importingCsv, setImportingCsv] = useState(false);

  const branchScope =
    branchFilter !== 'all' && /^\d+$/.test(branchFilter) ? Number(branchFilter) : null;

  const filteredOpps = useMemo(
    () =>
      snapshot.opportunities.filter((o) =>
        branchScope != null ? o.branch_id === branchScope : true
      ),
    [snapshot.opportunities, branchScope]
  );

  const pipelineStats = useMemo(() => {
    return (Object.keys(PIPELINE_NAMES) as PipelineKey[]).map((key) => {
      const items = filteredOpps.filter((o) => o.pipeline === key);
      const open = items.filter((o) => o.status === 'open');
      const won = items.filter((o) => o.status === 'won');
      const lost = items.filter((o) => o.status === 'lost');
      return {
        key,
        name: PIPELINE_NAMES[key],
        openCount: open.length,
        openSum: open.reduce((s, o) => s + o.amount_mxn, 0),
        wonCount: won.length,
        wonSum: won.reduce((s, o) => s + o.amount_mxn, 0),
        lostCount: lost.length,
      };
    });
  }, [filteredOpps]);

  // R24 Executive Monthly KPIs
  const r24Stats = useMemo(() => {
    const monthPrefix = `${month}-`;
    const salesMap = new Map<string, number>();
    snapshot.r24Sales.forEach((s) => salesMap.set(s.opportunity_id, Number(s.amount || 0)));

    const wonInMonth = filteredOpps.filter(
      (o) =>
        o.status === 'won' &&
        mxnDateKey(o.payment_confirmed_at || o.created_at).startsWith(monthPrefix)
    );
    const lostInMonth = filteredOpps.filter(
      (o) =>
        o.status === 'lost' &&
        mxnDateKey(o.r24_lost_at || o.created_at).startsWith(monthPrefix)
    );

    const salesTotal = wonInMonth.reduce(
      (sum, o) => sum + (salesMap.get(o.id) ?? o.amount_mxn ?? 0),
      0
    );

    const branchGoals = snapshot.r24Goals.filter(
      (g) => g.month === `${month}-01` && g.scope === 'branch'
    );
    const totalGoal = branchGoals.reduce((s, g) => s + Number(g.amount || 0), 0);

    const byBranch = snapshot.branches.map((b) => {
      const bWon = wonInMonth.filter((o) => o.branch_id === b.id);
      const bAmount = bWon.reduce(
        (s, o) => s + (salesMap.get(o.id) ?? o.amount_mxn ?? 0),
        0
      );
      const bGoal = Number(
        branchGoals.find((g) => g.branch_id === b.id)?.amount || 0
      );
      return {
        branch: b,
        wonCount: bWon.length,
        sales: bAmount,
        goal: bGoal,
        pct: bGoal > 0 ? Math.round((bAmount / bGoal) * 100) : 0,
      };
    });

    return {
      wonCount: wonInMonth.length,
      lostCount: lostInMonth.length,
      salesTotal,
      totalGoal,
      achievementPct: totalGoal > 0 ? Math.round((salesTotal / totalGoal) * 100) : 0,
      byBranch,
    };
  }, [filteredOpps, month, snapshot.r24Sales, snapshot.r24Goals, snapshot.branches]);

  const handleSaveBranchGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !goalAmount) return;
    setSavingGoal(true);
    try {
      const { error } = await supabase.from('crm_r24_goals').upsert({
        month: `${month}-01`,
        branch_id: goalBranchId,
        scope: 'branch',
        target_key: String(goalBranchId),
        amount: Number(goalAmount),
      });
      if (error) throw new Error(error.message);
      onToast('Meta mensual actualizada', 'success');
      setGoalAmount('');
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Error al guardar meta', 'error');
    } finally {
      setSavingGoal(false);
    }
  };

  const handleImportMicrosipCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !supabase) return;
    setImportingCsv(true);
    try {
      const text = await file.text();
      const lines = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      const rows = lines
        .slice(1)
        .map((line) => {
          const [folio, amountStr, dateStr] = line.split(',').map((s) => s.trim());
          return {
            folio,
            amount: Number(String(amountStr || '0').replace(/[^0-9.]/g, '')),
            date: dateStr || null,
          };
        })
        .filter((r) => r.folio && r.amount >= 0)
        .slice(0, 200);

      if (rows.length === 0) {
        onToast('El CSV no contiene filas válidas (formato: folio,monto,fecha).', 'error');
        return;
      }
      const { data, error } = await supabase.rpc('crm_r25_import', { p_rows: rows });
      if (error) throw new Error(error.message);
      onToast(`Conciliación Microsip completada: ${data || 0} ventas actualizadas`, 'success');
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Error al importar CSV', 'error');
    } finally {
      setImportingCsv(false);
      e.target.value = '';
    }
  };

  const handleExportCsv = () => {
    const headers = ['Oportunidad', 'Cliente', 'Sucursal', 'Responsable', 'Pipeline', 'Etapa', 'Estado', 'Monto_MXN', 'Folio_Microsip'];
    const rows = filteredOpps.map((o) =>
      [
        `"${(o.title || '').replace(/"/g, '""')}"`,
        `"${(o.clientName || '').replace(/"/g, '""')}"`,
        `"${o.branchName}"`,
        `"${o.ownerName}"`,
        o.pipeline,
        o.stage,
        o.status,
        o.amount_mxn,
        o.microsip_folio || '',
      ].join(',')
    );
    const blob = new Blob([[headers.join(','), ...rows].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `teknospazio_reporte_${month}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const quoteTotalMxn = useMemo(
    () => quotes.reduce((s, q) => s + (q.total_mxn || 0), 0),
    [quotes]
  );

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-slate-900">
            Informes e Inteligencia Comercial
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Desempeño por embudo, metas R24 y cotizaciones técnicas
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {user.role === 'director' && (
            <div className="flex rounded-lg border border-slate-200 bg-white overflow-hidden">
              <button
                type="button"
                onClick={() => setTab('r24')}
                className={`px-3 py-1.5 font-semibold ${
                  tab === 'r24' ? 'bg-slate-900 text-white' : 'text-slate-600'
                }`}
              >
                Inteligencia R24
              </button>
              <button
                type="button"
                onClick={() => setTab('general')}
                className={`px-3 py-1.5 font-semibold ${
                  tab === 'general' ? 'bg-slate-900 text-white' : 'text-slate-600'
                }`}
              >
                Embudos y Cotizador
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> Exportar CSV
          </button>
        </div>
      </div>

      {tab === 'r24' && user.role === 'director' ? (
        <div className="space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="flex items-center gap-2">
              <label className="font-semibold text-slate-700">Mes de análisis:</label>
              <input
                type="month"
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                className="px-3 py-1.5 border border-slate-200 rounded-lg"
              />
            </div>
            <label className="px-3.5 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 font-semibold cursor-pointer flex items-center gap-1.5">
              <Upload className="w-3.5 h-3.5" />
              {importingCsv ? 'Conciliando...' : 'Conciliar CSV Microsip (R25)'}
              <input
                type="file"
                accept=".csv"
                disabled={importingCsv}
                onChange={handleImportMicrosipCsv}
                className="hidden"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <p className="text-xs text-slate-500">Ventas pagadas del mes</p>
              <p className="text-2xl font-display font-bold text-slate-900 mt-1 tabular-nums">
                {formatMoneyRounded(r24Stats.salesTotal)}
              </p>
              <p className="text-xs text-slate-500 mt-1">{r24Stats.wonCount} operaciones</p>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <p className="text-xs text-slate-500">Meta global del mes</p>
              <p className="text-2xl font-display font-bold text-slate-900 mt-1 tabular-nums">
                {formatMoneyRounded(r24Stats.totalGoal)}
              </p>
              <p className="text-xs text-slate-500 mt-1">Avance {r24Stats.achievementPct}%</p>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <p className="text-xs text-slate-500">Oportunidades perdidas</p>
              <p className="text-2xl font-display font-bold text-slate-900 mt-1 tabular-nums">
                {r24Stats.lostCount}
              </p>
              <p className="text-xs text-slate-500 mt-1">Cerradas sin venta</p>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <p className="text-xs text-slate-500">Cotizador Express total</p>
              <p className="text-2xl font-display font-bold text-slate-900 mt-1 tabular-nums">
                {formatMoneyRounded(quoteTotalMxn)}
              </p>
              <p className="text-xs text-slate-500 mt-1">{quotes.length} proyectos técnicos</p>
            </div>
          </div>

          {/* Branch table & Goal editor */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                    <th className="py-3 px-4 font-semibold">Sucursal</th>
                    <th className="py-3 px-4 font-semibold text-right">Cierres</th>
                    <th className="py-3 px-4 font-semibold text-right">Venta real</th>
                    <th className="py-3 px-4 font-semibold text-right">Meta mensual</th>
                    <th className="py-3 px-4 font-semibold text-right">Cumplimiento</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {r24Stats.byBranch.map((row) => (
                    <tr key={row.branch.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-semibold text-slate-900">
                        {row.branch.name}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums">{row.wonCount}</td>
                      <td className="py-3 px-4 text-right font-semibold tabular-nums">
                        {formatMoneyRounded(row.sales)}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-slate-600">
                        {formatMoneyRounded(row.goal)}
                      </td>
                      <td className="py-3 px-4 text-right font-bold tabular-nums text-slate-900">
                        {row.pct}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <form
              onSubmit={handleSaveBranchGoal}
              className="bg-white rounded-xl border border-slate-200 p-5 space-y-3 text-xs"
            >
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Target className="w-4 h-4 text-slate-500" />
                Configurar Meta ({month})
              </h2>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Sucursal</label>
                <select
                  value={goalBranchId}
                  onChange={(e) => setGoalBranchId(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {snapshot.branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Meta MXN</label>
                <input
                  type="number"
                  min="0"
                  required
                  value={goalAmount}
                  onChange={(e) => setGoalAmount(e.target.value)}
                  placeholder="Ej. 250000"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
              <button
                type="submit"
                disabled={savingGoal}
                className="w-full py-2 rounded-lg bg-slate-900 text-white font-semibold hover:bg-slate-800"
              >
                {savingGoal ? 'Guardando...' : 'Guardar meta'}
              </button>
            </form>
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex items-center gap-2 text-sm font-bold text-slate-900">
            <BarChart3 className="w-4 h-4 text-slate-500" />
            Resumen por Proceso Comercial
          </div>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                <th className="py-3 px-4 font-semibold">Proceso / Pipeline</th>
                <th className="py-3 px-4 font-semibold text-right">Abiertas</th>
                <th className="py-3 px-4 font-semibold text-right">Monto abierto</th>
                <th className="py-3 px-4 font-semibold text-right">Ganadas</th>
                <th className="py-3 px-4 font-semibold text-right">Monto ganado</th>
                <th className="py-3 px-4 font-semibold text-right">Perdidas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pipelineStats.map((st) => (
                <tr key={st.key} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4 font-semibold text-slate-900">{st.name}</td>
                  <td className="py-3 px-4 text-right tabular-nums">{st.openCount}</td>
                  <td className="py-3 px-4 text-right font-semibold tabular-nums">
                    {formatMoneyRounded(st.openSum)}
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums text-emerald-700 font-semibold">
                    {st.wonCount}
                  </td>
                  <td className="py-3 px-4 text-right font-semibold tabular-nums text-emerald-700">
                    {formatMoneyRounded(st.wonSum)}
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums text-slate-500">
                    {st.lostCount}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
