import React, { useEffect, useState } from 'react';
import { Link2, Unlink, Users } from 'lucide-react';
import { RhCandidate, RhMetric, RhTeamRow } from '../../types/crm';
import { formatMoneyRounded } from '../../utils/storage';
import { supabase } from '../../utils/supabase';

interface CrmRhTeamViewProps {
  onToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const CrmRhTeamView: React.FC<CrmRhTeamViewProps> = ({ onToast }) => {
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [rows, setRows] = useState<RhTeamRow[]>([]);
  const [candidates, setCandidates] = useState<RhCandidate[]>([]);
  const [metrics, setMetrics] = useState<Map<string, RhMetric>>(new Map());
  const [loading, setLoading] = useState(true);
  const [selectedCandidate, setSelectedCandidate] = useState<Record<string, string>>({});

  const loadRhData = async () => {
    if (!supabase) return;
    setLoading(true);
    try {
      const [teamRes, candRes, metRes] = await Promise.all([
        supabase.rpc('crm_rh_team_v1'),
        supabase.rpc('crm_rh_candidates_r3117'),
        supabase.rpc('crm_rh_metrics_r3117', { p_month: `${month}-01` }),
      ]);

      if (!teamRes.error && Array.isArray(teamRes.data)) {
        setRows(teamRes.data as RhTeamRow[]);
      }
      if (!candRes.error && Array.isArray(candRes.data)) {
        setCandidates(candRes.data as RhCandidate[]);
      }
      if (!metRes.error && Array.isArray(metRes.data)) {
        const map = new Map<string, RhMetric>();
        (metRes.data as RhMetric[]).forEach((m) => map.set(m.usuario_crm, m));
        setMetrics(map);
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Error cargando módulo RH', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRhData();
  }, [month]);

  const handleLink = async (rhId: string) => {
    const uid = selectedCandidate[rhId];
    if (!supabase || !uid) return;
    const cand = candidates.find((c) => c.rh_id === rhId && c.usuario_crm === uid);
    const { error } = await supabase.rpc('crm_rh_link_r3117', {
      p_rh_id: rhId,
      p_user_id: uid,
      p_confirm_branch: Boolean(cand?.sucursal_distinta),
    });
    if (error) {
      onToast(error.message, 'error');
      return;
    }
    onToast('Colaborador vinculado al usuario del sistema', 'success');
    await loadRhData();
  };

  const handleUnlink = async (rhId: string, uid: string) => {
    if (!supabase) return;
    const { error } = await supabase.rpc('crm_rh_unlink_r3117', {
      p_rh_id: rhId,
      p_user_id: uid,
    });
    if (error) {
      onToast(error.message, 'error');
      return;
    }
    onToast('Vínculo eliminado', 'info');
    await loadRhData();
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-slate-900">
            Equipo RH y Desempeño
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Vinculación del directorio de Recursos Humanos con métricas comerciales (R31.17)
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <label className="font-semibold text-slate-700">Mes:</label>
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="px-3 py-1.5 border border-slate-200 rounded-lg bg-white"
          />
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-xs text-slate-500">
            Cargando equipo de Recursos Humanos...
          </div>
        ) : rows.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500 space-y-2">
            <Users className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="font-semibold text-slate-700">
              Aún no hay registros sincronizados en el directorio RH.
            </p>
            <p>
              Cuando el servicio de Recursos Humanos sincronice colaboradores hacia Supabase, aparecerán aquí para su vinculación.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                  <th className="py-3 px-4 font-semibold">Colaborador RH</th>
                  <th className="py-3 px-4 font-semibold">Sucursal y puesto</th>
                  <th className="py-3 px-4 font-semibold">Usuario CRM vinculado</th>
                  <th className="py-3 px-4 font-semibold text-right">Prospectos / Abiertas</th>
                  <th className="py-3 px-4 font-semibold text-right">Ventas mes</th>
                  <th className="py-3 px-4 font-semibold text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => {
                  const m = r.usuario_crm ? metrics.get(r.usuario_crm) : undefined;
                  const rowCands = candidates.filter((c) => c.rh_id === r.rh_id);

                  return (
                    <tr key={r.rh_id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900">{r.nombre}</p>
                        <p className="text-[11px] text-slate-500">
                          {r.activo ? 'Activo en RH' : 'Inactivo en RH'}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        <p>{r.sucursal}</p>
                        <p className="text-[11px] text-slate-500">{r.puesto || 'Sin puesto'}</p>
                      </td>
                      <td className="py-3 px-4">
                        {r.usuario_crm ? (
                          <div>
                            <p className="font-semibold text-slate-900">{r.nombre_crm}</p>
                            <p className="text-[11px] text-slate-500">
                              {r.rol_crm} · {r.sucursal_crm || 'General'}
                            </p>
                          </div>
                        ) : (
                          <span className="text-slate-400">Sin vincular</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums">
                        {m ? `${m.prospectos} / ${m.abiertas}` : '—'}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums font-semibold">
                        {m ? formatMoneyRounded(m.importe_registrado) : '—'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {r.usuario_crm ? (
                          <button
                            type="button"
                            onClick={() => handleUnlink(r.rh_id, r.usuario_crm!)}
                            className="px-2.5 py-1 rounded border border-slate-200 text-rose-700 hover:bg-rose-50 font-semibold inline-flex items-center gap-1"
                          >
                            <Unlink className="w-3 h-3" /> Desvincular
                          </button>
                        ) : (
                          <div className="flex items-center justify-end gap-1.5">
                            <select
                              value={selectedCandidate[r.rh_id] || ''}
                              onChange={(e) =>
                                setSelectedCandidate((prev) => ({
                                  ...prev,
                                  [r.rh_id]: e.target.value,
                                }))
                              }
                              className="px-2 py-1 border border-slate-200 rounded bg-white text-[11px]"
                            >
                              <option value="">Elegir usuario...</option>
                              {rowCands.map((c) => (
                                <option key={c.usuario_crm} value={c.usuario_crm}>
                                  {c.nombre_crm} ({c.rol_crm})
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              disabled={!selectedCandidate[r.rh_id]}
                              onClick={() => handleLink(r.rh_id)}
                              className="px-2.5 py-1 rounded bg-slate-900 text-white font-semibold disabled:opacity-40 inline-flex items-center gap-1"
                            >
                              <Link2 className="w-3 h-3" /> Vincular
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
