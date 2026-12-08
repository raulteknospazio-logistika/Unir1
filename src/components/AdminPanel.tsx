import React, { useEffect, useState } from 'react';
import {
  ArrowRightLeft,
  Building2,
  Database,
  Edit3,
  Eye,
  EyeOff,
  KeyRound,
  Plus,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
  X,
} from 'lucide-react';
import { Quote, Store, UserProfile, UserRole } from '../types';
import { CrmSnapshot } from '../utils/crmApi';
import { formatMoneyRounded } from '../utils/storage';
import {
  createCloudBranch,
  isSupabaseConfigured,
  STORAGE_BUCKET,
  supabase,
  updateCloudBranch,
} from '../utils/supabase';

interface AdminPanelProps {
  user: UserProfile;
  stores: Store[];
  quotes: Quote[];
  snapshot: CrmSnapshot;
  onRefreshAll: () => Promise<void>;
  onDeleteQuote: (quoteId: string) => Promise<void>;
  onReassignQuote: (quoteId: string, newSellerId: string, newTechId: string) => Promise<void>;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

interface AdminStaffRow {
  user_id: string;
  full_name: string;
  email: string;
  job_title?: string;
  role: UserRole;
  branch_id: number | null;
  active: boolean;
  created_at?: string;
}

const ASSIGNABLE_ROLES: { value: UserRole; label: string; requiresBranch: boolean }[] = [
  { value: 'director', label: 'Dirección General', requiresBranch: false },
  { value: 'seller', label: 'Asesor Comercial', requiresBranch: true },
  { value: 'manager', label: 'Gerente de Sucursal', requiresBranch: true },
  { value: 'coordinator', label: 'Coordinación', requiresBranch: false },
  { value: 'marketing', label: 'Marketing', requiresBranch: false },
  { value: 'technician', label: 'Técnico de Obra', requiresBranch: false },
  { value: 'master_technician', label: 'Técnico Master', requiresBranch: false },
];

export const AdminPanel: React.FC<AdminPanelProps> = ({
  user,
  stores,
  quotes,
  snapshot,
  onRefreshAll,
  onDeleteQuote,
  onReassignQuote,
  onShowToast,
}) => {
  const [tab, setTab] = useState<'users' | 'branches' | 'transfers' | 'system'>('users');
  const [usersList, setUsersList] = useState<AdminStaffRow[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);

  // Create user modal
  const [createUserOpen, setCreateUserOpen] = useState(false);
  const [uName, setUName] = useState('');
  const [uEmail, setUEmail] = useState('');
  const [uPhone, setUPhone] = useState('');
  const [uRfc, setURfc] = useState('');
  const [uRole, setURole] = useState<UserRole>('seller');
  const [uBranch, setUBranch] = useState<string>(stores[0]?.name || '');
  const [uPassword, setUPassword] = useState('');
  const [uJobTitle, setUJobTitle] = useState('');
  const [showUPassword, setShowUPassword] = useState(false);
  const [savingUser, setSavingUser] = useState(false);

  // Edit user modal
  const [editTarget, setEditTarget] = useState<AdminStaffRow | null>(null);
  const [eName, setEName] = useState('');
  const [eEmail, setEEmail] = useState('');
  const [ePhone, setEPhone] = useState('');
  const [eRfc, setERfc] = useState('');
  const [eJobTitle, setEJobTitle] = useState('');
  const [eRole, setERole] = useState<UserRole>('seller');
  const [eBranch, setEBranch] = useState('');

  // Reset password modal
  const [pwdTarget, setPwdTarget] = useState<AdminStaffRow | null>(null);
  const [newPwd, setNewPwd] = useState('');
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [pwdConfirm, setPwdConfirm] = useState(false);

  // Branches form
  const [branchName, setBranchName] = useState('');
  const [branchAddr, setBranchAddr] = useState('');
  const [branchPhone, setBranchPhone] = useState('');

  // R29 CRM transfer form
  const [r29Branch, setR29Branch] = useState<number>(stores[0]?.branchId || 1);
  const [r29Kind, setR29Kind] = useState<'bulk_seller' | 'single_client' | 'single_lead'>('bulk_seller');
  const [r29RecordId, setR29RecordId] = useState('');
  const [r29SourceUser, setR29SourceUser] = useState('');
  const [r29TargetUser, setR29TargetUser] = useState('');
  const [r29Reason, setR29Reason] = useState('');

  const callUsersApi = async (payload: Record<string, unknown>) => {
    if (!supabase) throw new Error('Supabase no configurado.');
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const token = session?.access_token;
    if (!token) throw new Error('Sesión expirada. Inicia sesión nuevamente.');

    const res = await fetch('/api/users', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Supabase-Auth': token,
      },
      body: JSON.stringify(payload),
    });
    const rawText = await res.text().catch(() => '');
    let json: Record<string, any> = {};
    try {
      json = rawText ? (JSON.parse(rawText) as Record<string, any>) : {};
    } catch {
      json = {};
    }
    if (!res.ok) {
      const msg =
        typeof json.error === 'string' && json.error.trim()
          ? json.error
          : res.status === 403
            ? 'El proxy bloqueó la petición (HTTP 403). Recarga la página completa para renovar la sesión de la vista previa.'
            : `Error HTTP ${res.status}`;
      throw new Error(msg);
    }
    return json;
  };

  const loadUsersDirectory = async () => {
    if (!supabase) return;
    setLoadingUsers(true);
    try {
      const data = await callUsersApi({ action: 'list' });
      if (Array.isArray(data.sellers)) {
        setUsersList(data.sellers as AdminStaffRow[]);
      }
    } catch (err) {
      // Fallback to visible crm_profiles if service role key is not configured yet
      setUsersList(
        snapshot.profiles.map((p) => ({
          user_id: p.user_id,
          full_name: p.full_name,
          email: p.email || '',
          job_title: p.user_id === user.id ? user.job_title || '' : '',
          role: p.role as UserRole,
          branch_id: p.branch_id,
          active: p.active,
        }))
      );
      onShowToast(
        err instanceof Error ? err.message : 'Mostrando perfiles locales de lectura.',
        'warning'
      );
    } finally {
      setLoadingUsers(false);
    }
  };

  useEffect(() => {
    loadUsersDirectory();
  }, []);

  if (user.role !== 'director') {
    return (
      <div className="p-6 max-w-4xl mx-auto">
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
          Acceso restringido a Dirección General.
        </div>
      </div>
    );
  }

  const branchNameById = (id: number | null) =>
    stores.find((s) => s.branchId === id)?.name || 'General';

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (uPassword.length < 12) {
      onShowToast('La contraseña debe tener al menos 12 caracteres.', 'error');
      return;
    }
    setSavingUser(true);
    try {
      await callUsersApi({
        action: 'create',
        name: uName.trim(),
        email: uEmail.trim().toLowerCase(),
        phone: uPhone.trim(),
        rfc: uRfc.trim(),
        job_title: uJobTitle.trim(),
        role: uRole,
        branch: uBranch || 'General',
        password: uPassword,
      });
      onShowToast('Colaborador dado de alta en Auth y CRM', 'success');
      setCreateUserOpen(false);
      setUName('');
      setUEmail('');
      setUPhone('');
      setURfc('');
      setUJobTitle('');
      setUPassword('');
      setShowUPassword(false);
      await Promise.all([loadUsersDirectory(), onRefreshAll()]);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Error creando colaborador', 'error');
    } finally {
      setSavingUser(false);
    }
  };

  const openEditUser = async (row: AdminStaffRow) => {
    setEditTarget(row);
    setEName(row.full_name);
    setEEmail(row.email || '');
    setEPhone('');
    setERfc('');
    setEJobTitle(row.job_title || '');
    setERole(row.role);
    setEBranch(branchNameById(row.branch_id));
    try {
      const details = await callUsersApi({ action: 'details', user_id: row.user_id });
      setEName(details.name || row.full_name);
      setEEmail(details.email || row.email || '');
      setEPhone(details.phone || '');
      setERfc(details.rfc || '');
      setEJobTitle(details.job_title || '');
      setERole(details.role || row.role);
      setEBranch(branchNameById(details.branch_id ?? row.branch_id));
    } catch {
      // keep fallback row values
    }
  };

  const handleSaveEditUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setSavingUser(true);
    try {
      await callUsersApi({
        action: 'edit',
        user_id: editTarget.user_id,
        name: eName.trim(),
        email: eEmail.trim().toLowerCase(),
        phone: ePhone.trim(),
        rfc: eRfc.trim(),
        job_title: eJobTitle.trim(),
        role: eRole,
        branch: eBranch || 'General',
      });
      onShowToast('Datos del colaborador actualizados', 'success');
      setEditTarget(null);
      await Promise.all([loadUsersDirectory(), onRefreshAll()]);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Error actualizando usuario', 'error');
    } finally {
      setSavingUser(false);
    }
  };

  const handleToggleUserStatus = async (row: AdminStaffRow) => {
    try {
      await callUsersApi({
        action: 'status',
        user_id: row.user_id,
        active: !row.active,
      });
      onShowToast(row.active ? 'Acceso desactivado' : 'Acceso reactivado', 'success');
      await Promise.all([loadUsersDirectory(), onRefreshAll()]);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Error cambiando estado', 'error');
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pwdTarget) return;
    if (!pwdConfirm || newPwd.length < 12) {
      onShowToast('Confirma la casilla y usa mínimo 12 caracteres.', 'error');
      return;
    }
    try {
      await callUsersApi({
        action: 'reset-password',
        user_id: pwdTarget.user_id,
        password: newPwd,
        confirmed: true,
      });
      onShowToast('Contraseña restablecida correctamente', 'success');
      setPwdTarget(null);
      setNewPwd('');
      setShowNewPwd(false);
      setPwdConfirm(false);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Error cambiando contraseña', 'error');
    }
  };

  const handleCreateBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!branchName.trim()) return;
    const res = await createCloudBranch({
      name: branchName.trim(),
      address: branchAddr.trim(),
      phone: branchPhone.trim(),
    });
    if (!res.ok) {
      onShowToast(res.error || 'No se pudo crear la sucursal', 'error');
      return;
    }
    onShowToast('Sucursal registrada', 'success');
    setBranchName('');
    setBranchAddr('');
    setBranchPhone('');
    await onRefreshAll();
  };

  const handleToggleBranch = async (b: Store) => {
    if (b.branchId == null) return;
    const res = await updateCloudBranch(b.branchId, { active: !b.active });
    if (!res.ok) {
      onShowToast(res.error || 'Error actualizando sucursal', 'error');
      return;
    }
    onShowToast(b.active ? 'Sucursal inactivada' : 'Sucursal activada', 'success');
    await onRefreshAll();
  };

  const handleR29Transfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !r29TargetUser || r29Reason.trim().length < 3) {
      onShowToast('Completa el responsable destino y el motivo.', 'error');
      return;
    }
    const { error } = await supabase.rpc('crm_r29_transfer', {
      p_branch: r29Branch,
      p_kind: r29Kind,
      p_id: r29Kind === 'bulk_seller' ? null : r29RecordId || null,
      p_source: r29Kind === 'bulk_seller' ? r29SourceUser || null : null,
      p_target: r29TargetUser,
      p_reason: r29Reason.trim(),
    });
    if (error) {
      onShowToast(error.message, 'error');
      return;
    }
    onShowToast('Reasignación de cartera completada y auditada', 'success');
    setR29Reason('');
    await onRefreshAll();
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-slate-900">
            Administración · Equipo y Sucursales
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Cuentas de acceso Supabase Auth, sucursales CRM y reasignaciones de cartera
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 text-xs">
          {(
            [
              ['users', 'Colaboradores'],
              ['branches', 'Sucursales'],
              ['transfers', 'Reasignaciones'],
              ['system', 'Estado Supabase'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`px-3.5 py-2 rounded-lg font-semibold whitespace-nowrap shrink-0 ${
                tab === k
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* USERS TAB */}
      {tab === 'users' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <p className="text-xs text-slate-500">
              {usersList.length} colaboradores registrados en la plataforma
            </p>
            <button
              type="button"
              onClick={() => {
                setUBranch(stores[0]?.name || '');
                setShowUPassword(false);
                setCreateUserOpen(true);
              }}
              className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 flex items-center gap-1.5"
            >
              <UserPlus className="w-4 h-4" /> Alta de colaborador
            </button>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            {loadingUsers ? (
              <div className="p-8 text-center text-xs text-slate-500">Cargando directorio...</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                      <th className="py-3 px-4 font-semibold">Nombre</th>
                      <th className="py-3 px-4 font-semibold">Correo</th>
                      <th className="py-3 px-4 font-semibold">Rol</th>
                      <th className="py-3 px-4 font-semibold">Sucursal</th>
                      <th className="py-3 px-4 font-semibold">Estado</th>
                      <th className="py-3 px-4 font-semibold text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {usersList.map((u) => (
                      <tr key={u.user_id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-semibold text-slate-900">{u.full_name}</td>
                        <td className="py-3 px-4 text-slate-600">{u.email || '—'}</td>
                        <td className="py-3 px-4 font-medium text-slate-800">
                          {u.job_title ? (
                            <>
                              <span className="font-semibold text-slate-900">{u.job_title}</span>
                              <span className="block text-[10px] text-slate-400">
                                Permisos: {u.role}
                              </span>
                            </>
                          ) : (
                            u.role
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-700">{branchNameById(u.branch_id)}</td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                              u.active
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-slate-100 text-slate-500 border border-slate-200'
                            }`}
                          >
                            {u.active ? 'Activo' : 'Inactivo'}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          {u.role !== 'director' && u.user_id !== user.id ? (
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditUser(u)}
                                title="Editar datos"
                                className="p-1.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-100"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setPwdTarget(u);
                                  setNewPwd('');
                                  setShowNewPwd(false);
                                  setPwdConfirm(false);
                                }}
                                title="Restablecer contraseña"
                                className="p-1.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-100"
                              >
                                <KeyRound className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleUserStatus(u)}
                                title={u.active ? 'Desactivar' : 'Reactivar'}
                                className="p-1.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-100"
                              >
                                {u.active ? (
                                  <UserX className="w-3.5 h-3.5 text-rose-600" />
                                ) : (
                                  <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
                                )}
                              </button>
                            </div>
                          ) : u.user_id === user.id ? (
                            <div className="flex items-center justify-end gap-2">
                              <span className="text-[11px] text-slate-400">Rol protegido</span>
                              <button
                                type="button"
                                onClick={() => openEditUser(u)}
                                title="Editar mi nombre y área visible"
                                className="p-1.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-100"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400">Dirección protegida</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* BRANCHES TAB */}
      {tab === 'branches' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 text-xs">
          <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 overflow-hidden">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                  <th className="py-3 px-4 font-semibold">Sucursal</th>
                  <th className="py-3 px-4 font-semibold">Dirección y teléfono</th>
                  <th className="py-3 px-4 font-semibold text-right">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {stores.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-semibold text-slate-900 flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-slate-400" />
                      {s.name}
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      <p>{s.address || 'Sin dirección'}</p>
                      <p className="text-[11px] text-slate-400">{s.phone || 'Sin teléfono'}</p>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => handleToggleBranch(s)}
                        className={`px-2.5 py-1 rounded border font-semibold ${
                          s.active
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-slate-100 text-slate-500 border-slate-200'
                        }`}
                      >
                        {s.active ? 'Activa' : 'Inactiva'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <form
            onSubmit={handleCreateBranch}
            className="bg-white rounded-xl border border-slate-200 p-5 space-y-3"
          >
            <h2 className="text-sm font-bold text-slate-900">Nueva Sucursal</h2>
            <input
              type="text"
              required
              value={branchName}
              onChange={(e) => setBranchName(e.target.value)}
              placeholder="Nombre (Ej. Tekno Polanco) *"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              value={branchAddr}
              onChange={(e) => setBranchAddr(e.target.value)}
              placeholder="Dirección física"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              value={branchPhone}
              onChange={(e) => setBranchPhone(e.target.value)}
              placeholder="Teléfono"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
            <button
              type="submit"
              className="w-full py-2 rounded-lg bg-slate-900 text-white font-semibold hover:bg-slate-800 flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Registrar sucursal
            </button>
          </form>
        </div>
      )}

      {/* TRANSFERS TAB */}
      {tab === 'transfers' && (
        <div className="space-y-6 text-xs">
          <form
            onSubmit={handleR29Transfer}
            className="bg-white rounded-xl border border-slate-200 p-5 space-y-4"
          >
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <ArrowRightLeft className="w-4 h-4 text-slate-500" />
              Reasignación de Cartera CRM (R29)
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Sucursal</label>
                <select
                  value={r29Branch}
                  onChange={(e) => setR29Branch(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {stores.map((s) => (
                    <option key={s.id} value={s.branchId}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tipo de traspaso</label>
                <select
                  value={r29Kind}
                  onChange={(e) => setR29Kind(e.target.value as any)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="bulk_seller">Cartera completa de vendedor</option>
                  <option value="single_client">Cliente específico</option>
                  <option value="single_lead">Prospecto específico</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nuevo responsable *</label>
                <select
                  required
                  value={r29TargetUser}
                  onChange={(e) => setR29TargetUser(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Selecciona destino...</option>
                  {usersList
                    .filter((u) => u.active && ['seller', 'manager'].includes(u.role))
                    .map((u) => (
                      <option key={u.user_id} value={u.user_id}>
                        {u.full_name} ({branchNameById(u.branch_id)})
                      </option>
                    ))}
                </select>
              </div>
            </div>

            {r29Kind === 'bulk_seller' ? (
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Vendedor origen *</label>
                <select
                  required
                  value={r29SourceUser}
                  onChange={(e) => setR29SourceUser(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Selecciona origen...</option>
                  {usersList
                    .filter((u) => ['seller', 'manager'].includes(u.role))
                    .map((u) => (
                      <option key={u.user_id} value={u.user_id}>
                        {u.full_name} ({u.active ? 'Activo' : 'Inactivo'})
                      </option>
                    ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {r29Kind === 'single_client' ? 'Cliente *' : 'Prospecto *'}
                </label>
                <select
                  required
                  value={r29RecordId}
                  onChange={(e) => setR29RecordId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Selecciona registro...</option>
                  {r29Kind === 'single_client'
                    ? snapshot.clients.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.full_name} · {c.branchName}
                        </option>
                      ))
                    : snapshot.leads.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.full_name} · {l.branchName}
                        </option>
                      ))}
                </select>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                required
                value={r29Reason}
                onChange={(e) => setR29Reason(e.target.value)}
                placeholder="Motivo de reasignación (mínimo 3 caracteres) *"
                className="flex-1 px-3 py-2 border border-slate-200 rounded-lg"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold hover:bg-slate-800"
              >
                Ejecutar reasignación
              </button>
            </div>
          </form>

          {/* Cotizador Quotes Reassignment */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-200">
              <h2 className="text-sm font-bold text-slate-900">
                Cotizaciones Express ({quotes.length})
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                    <th className="py-2.5 px-4 font-semibold">Folio y cliente</th>
                    <th className="py-2.5 px-4 font-semibold">Asesor</th>
                    <th className="py-2.5 px-4 font-semibold">Técnico</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Total</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Eliminar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {quotes.slice(0, 40).map((q) => (
                    <tr key={q.id}>
                      <td className="py-2.5 px-4">
                        <p className="font-semibold text-slate-900">
                          {q.folio} · {q.client_name}
                        </p>
                        <p className="text-[11px] text-slate-500">{q.store}</p>
                      </td>
                      <td className="py-2.5 px-4">
                        <select
                          value={q.seller_id || ''}
                          onChange={(e) => onReassignQuote(q.id, e.target.value, q.technician_id || '')}
                          className="px-2 py-1 border border-slate-200 rounded bg-white"
                        >
                          <option value="">Sin asesor</option>
                          {usersList
                            .filter((u) => ['seller', 'manager', 'director'].includes(u.role))
                            .map((u) => (
                              <option key={u.user_id} value={u.user_id}>
                                {u.full_name}
                              </option>
                            ))}
                        </select>
                      </td>
                      <td className="py-2.5 px-4">
                        <select
                          value={q.technician_id || ''}
                          onChange={(e) => onReassignQuote(q.id, q.seller_id || '', e.target.value)}
                          className="px-2 py-1 border border-slate-200 rounded bg-white"
                        >
                          <option value="">Sin técnico</option>
                          {usersList
                            .filter((u) => ['technician', 'master_technician'].includes(u.role))
                            .map((u) => (
                              <option key={u.user_id} value={u.user_id}>
                                {u.full_name}
                              </option>
                            ))}
                        </select>
                      </td>
                      <td className="py-2.5 px-4 text-right font-semibold tabular-nums">
                        {formatMoneyRounded(q.total_mxn || 0)}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => onDeleteQuote(q.id)}
                          className="p-1.5 rounded border border-slate-200 text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SYSTEM TAB */}
      {tab === 'system' && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4 text-xs">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Database className="w-4 h-4 text-slate-500" />
            Estado de Infraestructura Unificada
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-3.5 rounded-lg border border-slate-200">
              <p className="text-slate-400">Conexión Supabase</p>
              <p className="font-bold text-slate-900 mt-1">
                {isSupabaseConfigured() ? 'Activa (Auth + RLS)' : 'Pendiente de .env'}
              </p>
            </div>
            <div className="p-3.5 rounded-lg border border-slate-200">
              <p className="text-slate-400">Bucket Privado</p>
              <p className="font-bold text-slate-900 mt-1 font-mono">{STORAGE_BUCKET}</p>
            </div>
            <div className="p-3.5 rounded-lg border border-slate-200">
              <p className="text-slate-400">Sucursales / Perfiles</p>
              <p className="font-bold text-slate-900 mt-1 tabular-nums">
                {stores.length} / {usersList.length}
              </p>
            </div>
            <div className="p-3.5 rounded-lg border border-slate-200">
              <p className="text-slate-400">Esquema SQL</p>
              <p className="font-bold text-slate-900 mt-1 font-mono">
                supabase/schema_unificado.sql
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Create User Modal */}
      {createUserOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-lg p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Alta de Colaborador</h3>
              <button
                type="button"
                onClick={() => setCreateUserOpen(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateUser} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={uName}
                  onChange={(e) => setUName(e.target.value)}
                  placeholder="Nombre completo *"
                  className="px-3 py-2 border border-slate-200 rounded-lg"
                />
                <input
                  type="email"
                  required
                  value={uEmail}
                  onChange={(e) => setUEmail(e.target.value)}
                  placeholder="Correo corporativo *"
                  className="px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="tel"
                  value={uPhone}
                  onChange={(e) => setUPhone(e.target.value)}
                  placeholder="Teléfono"
                  className="px-3 py-2 border border-slate-200 rounded-lg"
                />
                <input
                  type="text"
                  value={uRfc}
                  onChange={(e) => setURfc(e.target.value.toUpperCase())}
                  placeholder="RFC (opcional)"
                  className="px-3 py-2 border border-slate-200 rounded-lg uppercase"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  value={uRole}
                  onChange={(e) => {
                    const roleVal = e.target.value as UserRole;
                    setURole(roleVal);
                    if (roleVal === 'director') setUBranch('General');
                  }}
                  className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {ASSIGNABLE_ROLES.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
                <select
                  value={uBranch}
                  onChange={(e) => setUBranch(e.target.value)}
                  className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="General">General (corporativo)</option>
                  {stores.map((s) => (
                    <option key={s.id} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <input
                  type="text"
                  maxLength={80}
                  value={uJobTitle}
                  onChange={(e) => setUJobTitle(e.target.value)}
                  placeholder="Área / Puesto visible (opcional, ej. Departamento TI)"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Contraseña inicial (mínimo 12 caracteres) *
                </label>
                <div className="relative">
                  <input
                    type={showUPassword ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    minLength={12}
                    maxLength={72}
                    value={uPassword}
                    onChange={(e) => setUPassword(e.target.value)}
                    className="w-full px-3 pr-10 py-2 border border-slate-200 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => setShowUPassword((prev) => !prev)}
                    aria-label={showUPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    title={showUPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 rounded"
                  >
                    {showUPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateUserOpen(false)}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingUser}
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold"
                >
                  {savingUser ? 'Creando...' : 'Crear cuenta'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit User Modal */}
      {editTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-lg p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editTarget.user_id === user.id ? 'Editar Mi Perfil' : 'Editar Colaborador'}
              </h3>
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEditUser} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={eName}
                  onChange={(e) => setEName(e.target.value)}
                  placeholder="Nombre completo *"
                  className="px-3 py-2 border border-slate-200 rounded-lg"
                />
                <input
                  type="email"
                  required
                  value={eEmail}
                  onChange={(e) => setEEmail(e.target.value)}
                  placeholder="Correo corporativo *"
                  className="px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="tel"
                  value={ePhone}
                  onChange={(e) => setEPhone(e.target.value)}
                  placeholder="Teléfono"
                  className="px-3 py-2 border border-slate-200 rounded-lg"
                />
                <input
                  type="text"
                  value={eRfc}
                  onChange={(e) => setERfc(e.target.value.toUpperCase())}
                  placeholder="RFC"
                  className="px-3 py-2 border border-slate-200 rounded-lg uppercase"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Área / Puesto visible en menú (opcional)
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={eJobTitle}
                  onChange={(e) => setEJobTitle(e.target.value)}
                  placeholder="Ej. Departamento TI (dejar vacío para usar rol y sucursal)"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  value={eRole}
                  disabled={editTarget.user_id === user.id}
                  onChange={(e) => setERole(e.target.value as UserRole)}
                  className="px-3 py-2 border border-slate-200 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-500"
                >
                  {ASSIGNABLE_ROLES.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
                <select
                  value={eBranch}
                  onChange={(e) => setEBranch(e.target.value)}
                  className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="General">General</option>
                  {stores.map((s) => (
                    <option key={s.id} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              {editTarget.user_id === user.id && (
                <p className="text-[11px] text-slate-500">
                  Tus permisos internos de <code className="font-mono">director</code> se mantienen intactos; el campo <strong>Área / Puesto visible</strong> cambia únicamente cómo se muestra en pantalla.
                </p>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditTarget(null)}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingUser}
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold"
                >
                  Guardar cambios
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {pwdTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-md p-6 space-y-4 text-xs">
            <h3 className="text-base font-bold text-slate-900">
              Restablecer contraseña · {pwdTarget.full_name}
            </h3>
            <form onSubmit={handleResetPassword} className="space-y-3">
              <div className="relative">
                <input
                  type={showNewPwd ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  minLength={12}
                  maxLength={72}
                  value={newPwd}
                  onChange={(e) => setNewPwd(e.target.value)}
                  placeholder="Nueva contraseña (12 a 72 caracteres)"
                  className="w-full px-3 pr-10 py-2 border border-slate-200 rounded-lg"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPwd((prev) => !prev)}
                  aria-label={showNewPwd ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  title={showNewPwd ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 rounded"
                >
                  {showNewPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <label className="flex items-center gap-2 text-slate-700">
                <input
                  type="checkbox"
                  checked={pwdConfirm}
                  onChange={(e) => setPwdConfirm(e.target.checked)}
                />
                Confirmo el cambio inmediato de contraseña para este usuario.
              </label>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPwdTarget(null)}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold"
                >
                  Actualizar contraseña
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
