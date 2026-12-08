import React, { useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Building2,
  Calculator,
  Calendar,
  CheckSquare,
  FileSpreadsheet,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  Ruler,
  ShieldAlert,
  UserCheck,
  UserCog,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { Quote, Store, UserProfile } from '../types';
import { AppView } from '../types/crm';

interface SidebarProps {
  user: UserProfile;
  stores: Store[];
  activeView: AppView;
  activeQuote: Quote | null;
  branchFilter: string;
  r20Unread: number;
  onChangeBranchFilter: (branchId: string) => void;
  onSelectView: (view: AppView) => void;
  onLogout: () => void;
}

const ROLE_LABELS: Record<string, string> = {
  director: 'Dirección General',
  manager: 'Gerente de Sucursal',
  seller: 'Asesor Comercial',
  coordinator: 'Coordinación',
  marketing: 'Marketing',
  technician: 'Técnico de Obra',
  master_technician: 'Técnico Master',
};

export const Sidebar: React.FC<SidebarProps> = ({
  user,
  stores,
  activeView,
  activeQuote,
  branchFilter,
  r20Unread,
  onChangeBranchFilter,
  onSelectView,
  onLogout,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);

  const isCrmUser = ['director', 'manager', 'seller', 'coordinator'].includes(user.role);
  const isMarketing = user.role === 'marketing';
  const isTechnician = user.role === 'technician' || user.role === 'master_technician';
  const canSeeCatalog = ['director', 'manager', 'master_technician'].includes(user.role);
  const canFilterBranch = ['director', 'coordinator', 'master_technician'].includes(user.role);
  const canSeeBudget = !isTechnician && !isMarketing;

  const navigate = (view: AppView) => {
    onSelectView(view);
    setMobileOpen(false);
  };

  const navBtn = (view: AppView, label: string, Icon: React.ComponentType<any>, badge?: number) => {
    const active = activeView === view;
    return (
      <button
        key={view}
        type="button"
        onClick={() => navigate(view)}
        className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition whitespace-nowrap shrink-0 ${
          active
            ? 'bg-white/12 text-white font-semibold'
            : 'text-slate-300 hover:bg-white/6 hover:text-white'
        }`}
      >
        <span className="flex items-center gap-2.5 truncate">
          <Icon className="w-4 h-4 shrink-0 text-slate-400" />
          <span className="truncate">{label}</span>
        </span>
        {badge != null && badge > 0 && (
          <span className="px-1.5 py-0.5 rounded bg-blue-600 text-white text-[10px] font-bold tabular-nums">
            {badge}
          </span>
        )}
      </button>
    );
  };

  const sidebarBody = (
    <div className="flex flex-col h-full bg-slate-950 text-slate-100 w-64 border-r border-slate-800/80">
      {/* Brand */}
      <div className="p-4 border-b border-slate-800/80 flex items-center justify-between">
        <img
          src="/assets/aistudio/logo-Tekno-Spazio-blanco-png_e3d30b93.png"
          alt="Tekno Spazio"
          className="h-8 object-contain"
        />
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1 text-slate-400 hover:text-white"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* User Summary + Branch Scope */}
      <div className="p-4 border-b border-slate-800/80 space-y-3">
        <div>
          <p className="text-xs font-bold text-white truncate">{user.display_name}</p>
          <p className="text-[11px] text-slate-400 mt-0.5 truncate">
            {user.job_title?.trim()
              ? user.job_title.trim()
              : `${ROLE_LABELS[user.role] || user.role} · ${user.store_name}`}
          </p>
        </div>

        {canFilterBranch && stores.length > 0 && (
          <div>
            <label className="block text-[10px] uppercase tracking-wider text-slate-400 mb-1">
              Sucursal en pantalla
            </label>
            <select
              value={branchFilter}
              onChange={(e) => onChangeBranchFilter(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100 focus:outline-none"
            >
              <option value="all">Todas las sucursales</option>
              {stores
                .filter((s) => s.active)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </select>
          </div>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto p-3 space-y-5">
        {isCrmUser && (
          <div className="space-y-1">
            <p className="px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
              CRM Comercial
            </p>
            {navBtn('dashboard', 'Resumen', LayoutDashboard, r20Unread)}
            {navBtn('leads', 'Prospectos', UserPlus)}
            {navBtn('clients', 'Clientes', Users)}
            {navBtn('opportunities', 'Oportunidades', FolderKanban)}
            {navBtn('tasks', 'Tareas', CheckSquare)}
            {navBtn('calendar', 'Agenda', Calendar)}
            {navBtn('cases', 'Posventa', ShieldAlert)}
            {user.role !== 'seller' && navBtn('campaigns', 'Campañas', Megaphone)}
            {navBtn('reports', 'Informes', BarChart3)}
          </div>
        )}

        {isMarketing && (
          <div className="space-y-1">
            <p className="px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
              Marketing
            </p>
            {navBtn('campaigns', 'Campañas', Megaphone)}
          </div>
        )}

        {!isMarketing && (
          <div className="space-y-1">
            <p className="px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
              Cotizador Express
            </p>
            {navBtn('cliente', 'Proyectos y Solicitudes', FileSpreadsheet)}
            {activeQuote && navBtn('cotizador', 'Levantamiento y Cálculo', Ruler)}
            {activeQuote && canSeeBudget && navBtn('presupuesto', 'Presupuesto Formal', Calculator)}
            {canSeeCatalog && navBtn('catalogo', 'Catálogo de Productos', BookOpen)}
          </div>
        )}

        {user.role === 'director' && (
          <div className="space-y-1">
            <p className="px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
              Administración
            </p>
            {navBtn('admin', 'Equipo y Sucursales', Building2)}
            {navBtn('rhteam', 'Equipo RH', UserCheck)}
          </div>
        )}
      </nav>

      {/* Footer Logout */}
      <div className="p-3 border-t border-slate-800/80">
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold text-slate-300 hover:bg-white/8 hover:text-white transition"
        >
          <LogOut className="w-4 h-4 text-slate-400" />
          Cerrar sesión
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile Header Bar */}
      <div className="lg:hidden no-print bg-slate-950 text-white px-4 py-3 flex items-center justify-between border-b border-slate-800">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="p-1.5 rounded-lg bg-white/10 text-white"
          >
            <Menu className="w-5 h-5" />
          </button>
          <img
            src="/assets/aistudio/logo-Tekno-Spazio-blanco-png_e3d30b93.png"
            alt="Tekno Spazio"
            className="h-6 object-contain"
          />
        </div>
        <span className="text-xs text-slate-300 truncate max-w-[140px]">
          {user.display_name}
        </span>
      </div>

      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:block no-print shrink-0">{sidebarBody}</aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 h-full">{sidebarBody}</div>
        </div>
      )}
    </>
  );
};
