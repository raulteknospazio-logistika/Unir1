/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BudgetPhoto,
  CatalogItem,
  MaterialItem,
  Quote,
  QuoteStatus,
  Room,
  RoomPhoto,
  Store,
  UserProfile,
} from './types';
import { AppView, CrmOpportunity } from './types/crm';
import {
  createUniqueId,
  createUuid,
  generateNextFolio,
  getCachedCatalog,
  saveCachedCatalog,
} from './utils/storage';
import {
  clearCloudCatalog,
  deleteCloudCatalogItem,
  deleteCloudQuote,
  fetchAuthUserProfile,
  fetchCloudBranches,
  fetchCloudCatalog,
  fetchCloudQuotes,
  saveCloudQuote,
  signOutUser,
  supabase,
  uploadQuotePhotoToStorage,
  upsertCloudCatalog,
} from './utils/supabase';
import { CrmSnapshot, displayName, loadCrmSnapshot } from './utils/crmApi';
import { AuthModal } from './components/AuthModal';
import { Sidebar } from './components/Sidebar';
import { QuoteWorkflowBar } from './components/QuoteWorkflowBar';
import { TabClient } from './components/TabClient';
import { TabQuotation } from './components/TabQuotation';
import { TabBudget } from './components/TabBudget';
import { TabCatalog } from './components/TabCatalog';
import { AdminPanel } from './components/AdminPanel';
import { PhotoViewerModal } from './components/PhotoViewerModal';
import { ToastContainer, ToastMessage } from './components/ToastContainer';

import { CrmDashboardView } from './components/crm/CrmDashboardView';
import { CrmLeadsView } from './components/crm/CrmLeadsView';
import { CrmClientsView } from './components/crm/CrmClientsView';
import { CrmOpportunitiesView } from './components/crm/CrmOpportunitiesView';
import { CrmContactFileView } from './components/crm/CrmContactFileView';
import { CrmOpportunityFileView } from './components/crm/CrmOpportunityFileView';
import { CrmTasksCasesView } from './components/crm/CrmTasksCasesView';
import { CrmReportsView } from './components/crm/CrmReportsView';
import { CrmRhTeamView } from './components/crm/CrmRhTeamView';

const EMPTY_SNAPSHOT: CrmSnapshot = {
  branches: [],
  profiles: [],
  clients: [],
  leads: [],
  opportunities: [],
  tasks: [],
  cases: [],
  campaigns: [],
  activities: [],
  activitiesError: '',
  r20Events: [],
  r20Unread: 0,
  r24Goals: [],
  r24Sales: [],
  r24Ready: false,
};

function defaultViewForRole(role: UserProfile['role']): AppView {
  if (role === 'marketing') return 'campaigns';
  if (role === 'technician' || role === 'master_technician') return 'cliente';
  return 'dashboard';
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [activeView, setActiveView] = useState<AppView>('dashboard');
  const [branchFilter, setBranchFilter] = useState<string>('all');

  const [stores, setStores] = useState<Store[]>([]);
  const [catalog, setCatalog] = useState<CatalogItem[]>(() => getCachedCatalog());
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [snapshot, setSnapshot] = useState<CrmSnapshot>(EMPTY_SNAPSHOT);
  const [syncing, setSyncing] = useState(false);

  // Selected CRM deep-links
  const [contactFileRef, setContactFileRef] = useState<{
    kind: 'lead' | 'client';
    id: string;
    returnView: AppView;
  } | null>(null);
  const [oppFileRef, setOppFileRef] = useState<{
    oppId: string;
    returnView: AppView;
  } | null>(null);

  // Cotizador active quote state
  const [activeQuote, setActiveQuote] = useState<Quote | null>(null);
  const [activeRoomId, setActiveRoomId] = useState<string>('');
  const [selectedTechId, setSelectedTechId] = useState<string>('');
  const [selectedTechName, setSelectedTechName] = useState<string>('');
  const saveTimerRef = useRef<number | null>(null);

  const [viewerPhoto, setViewerPhoto] = useState<{ url: string; title: string } | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const showToast = useCallback(
    (message: string, type: 'success' | 'info' | 'warning' | 'error' = 'info') => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, { id, message, type }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  const loadWorkspaceData = useCallback(async (loggedUser: UserProfile) => {
    setSyncing(true);
    try {
      const [branchesData, snapData, catalogData] = await Promise.all([
        fetchCloudBranches(),
        loadCrmSnapshot(loggedUser.id, loggedUser.role),
        fetchCloudCatalog(),
      ]);

      setStores(branchesData);
      setSnapshot(snapData);
      if (catalogData.length > 0) {
        setCatalog(catalogData);
        saveCachedCatalog(catalogData);
      }

      const cloudQuotes = await fetchCloudQuotes(
        branchesData,
        snapData.profiles.map((p) => ({ user_id: p.user_id, full_name: p.full_name }))
      );
      setQuotes(cloudQuotes);
    } catch (err) {
      console.error('Error loading workspace:', err);
    } finally {
      setSyncing(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    const init = async () => {
      if (!supabase) {
        setAuthReady(true);
        return;
      }
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (session?.user && mounted) {
        const metaTitle =
          typeof (session.user.user_metadata as Record<string, unknown> | undefined)
            ?.crm_job_title === 'string'
            ? String((session.user.user_metadata as Record<string, unknown>).crm_job_title)
            : '';
        const prof = await fetchAuthUserProfile(session.user.id, session.user.email, metaTitle);
        if (prof && prof.active && mounted) {
          setUser(prof);
          setActiveView(defaultViewForRole(prof.role));
          await loadWorkspaceData(prof);
        }
      }
      if (mounted) setAuthReady(true);
    };

    init();

    const sub = supabase?.auth.onAuthStateChange(async (event) => {
      if (event === 'SIGNED_OUT' && mounted) {
        setUser(null);
        setSnapshot(EMPTY_SNAPSHOT);
        setQuotes([]);
        setActiveQuote(null);
      }
    });

    return () => {
      mounted = false;
      sub?.data.subscription.unsubscribe();
    };
  }, [loadWorkspaceData]);

  const handleLogin = async (loggedUser: UserProfile) => {
    setUser(loggedUser);
    setBranchFilter('all');
    setActiveView(defaultViewForRole(loggedUser.role));
    await loadWorkspaceData(loggedUser);
  };

  const handleLogout = async () => {
    await signOutUser();
    setUser(null);
    setActiveQuote(null);
    setSnapshot(EMPTY_SNAPSHOT);
    setQuotes([]);
  };

  const staffList: UserProfile[] = useMemo(() => {
    const branchMap = new Map(stores.map((s) => [s.branchId, s.name]));
    return snapshot.profiles.map((p) => ({
      id: p.user_id,
      display_name: p.full_name,
      email: p.email || '',
      role: p.role as UserProfile['role'],
      branch_id: p.branch_id,
      store_id: p.branch_id != null ? String(p.branch_id) : 'general',
      store_name: (p.branch_id != null ? branchMap.get(p.branch_id) : '') || 'General',
      store: (p.branch_id != null ? branchMap.get(p.branch_id) : '') || 'General',
      active: p.active,
    }));
  }, [snapshot.profiles, stores]);

  // Helper to persist activeQuote (debounced for typing inputs)
  const scheduleQuoteSave = useCallback(
    (nextQuote: Quote) => {
      setQuotes((prev) => {
        const exists = prev.some((q) => q.id === nextQuote.id);
        return exists ? prev.map((q) => (q.id === nextQuote.id ? nextQuote : q)) : [nextQuote, ...prev];
      });

      if (!user) return;
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(async () => {
        const saved = await saveCloudQuote(nextQuote, user.id);
        if (saved) {
          setQuotes((prev) => prev.map((q) => (q.id === saved.id ? saved : q)));
        }
      }, 650);
    },
    [user]
  );

  const createBlankQuote = useCallback(
    (opts: {
      name: string;
      phone: string;
      address: string;
      branchId?: number;
      opportunityId?: string | null;
      clientId?: string | null;
      leadId?: string | null;
    }): Quote => {
      const targetBranchId = opts.branchId ?? user?.branch_id ?? stores[0]?.branchId ?? 1;
      const branchObj = stores.find((s) => s.branchId === targetBranchId);
      const roomId = createUniqueId('room');
      const newQuote: Quote = {
        id: createUuid(),
        folio: generateNextFolio(quotes),
        branch_id: targetBranchId,
        store_id: String(targetBranchId),
        store: branchObj?.name || user?.store_name || 'Sucursal',
        opportunity_id: opts.opportunityId || null,
        client_id: opts.clientId || null,
        lead_id: opts.leadId || null,
        seller_id: user?.id || '',
        seller_name: user?.display_name || 'Asesor',
        created_by: user?.id || '',
        technician_id: selectedTechId || '',
        technician_name: selectedTechName || '',
        client_name: opts.name,
        client_phone: opts.phone,
        project_address: opts.address,
        status: 'requested',
        created_at: new Date().toISOString(),
        profitMargin: 0,
        rooms: [
          {
            id: roomId,
            name: 'Área 1',
            length: '',
            width: '',
            wastePct: 10,
            notes: '',
            workDuration: '',
            workStartTime: '09:00',
            workEndTime: '18:00',
            workStartDate: '',
            materials: [],
            photos: [],
          },
        ],
      };
      return newQuote;
    },
    [user, stores, quotes, selectedTechId, selectedTechName]
  );

  // CRM -> Cotizador Bridge (from Opportunity)
  const handleOpenQuoteFromOpp = async (oppOrId: CrmOpportunity | string) => {
    const opp =
      typeof oppOrId === 'string'
        ? snapshot.opportunities.find((o) => o.id === oppOrId)
        : oppOrId;
    if (!opp || !user) return;

    const existing = quotes.find((q) => q.opportunity_id === opp.id);
    if (existing) {
      setActiveQuote(existing);
      setActiveRoomId(existing.rooms[0]?.id || '');
      setActiveView('cotizador');
      return;
    }

    const linkedClient = opp.client_id
      ? snapshot.clients.find((c) => c.id === opp.client_id)
      : undefined;
    const linkedLead = opp.lead_id
      ? snapshot.leads.find((l) => l.id === opp.lead_id)
      : undefined;

    const draft = createBlankQuote({
      name: linkedClient
        ? displayName(linkedClient)
        : linkedLead
        ? displayName(linkedLead)
        : opp.clientName,
      phone: linkedClient?.phone || linkedLead?.phone || '',
      address: linkedClient?.address || linkedLead?.address || opp.title,
      branchId: opp.branch_id,
      opportunityId: opp.id,
      clientId: opp.client_id,
      leadId: opp.lead_id,
    });

    setActiveQuote(draft);
    setActiveRoomId(draft.rooms[0]?.id || '');
    setQuotes((prev) => [draft, ...prev]);
    const saved = await saveCloudQuote(draft, user.id);
    if (saved) {
      showToast(`Cotización ${saved.folio} enlazada a "${opp.title}"`, 'success');
    }
    setActiveView('cotizador');
  };

  // CRM -> Cotizador Bridge (from Lead or Client)
  const handleOpenQuoteFromContact = async (payload: {
    kind: 'lead' | 'client';
    id: string;
    name: string;
    phone: string;
    address: string;
    branchId: number;
  }) => {
    if (!user) return;
    const existing = quotes.find((q) =>
      payload.kind === 'client' ? q.client_id === payload.id : q.lead_id === payload.id
    );
    if (existing) {
      setActiveQuote(existing);
      setActiveRoomId(existing.rooms[0]?.id || '');
      setActiveView('cotizador');
      return;
    }

    const draft = createBlankQuote({
      name: payload.name,
      phone: payload.phone,
      address: payload.address,
      branchId: payload.branchId,
      clientId: payload.kind === 'client' ? payload.id : null,
      leadId: payload.kind === 'lead' ? payload.id : null,
    });

    setActiveQuote(draft);
    setActiveRoomId(draft.rooms[0]?.id || '');
    setQuotes((prev) => [draft, ...prev]);
    await saveCloudQuote(draft, user.id);
    showToast(`Cotización ${draft.folio} creada para ${payload.name}`, 'success');
    setActiveView('cotizador');
  };

  // TabClient direct handlers
  const handleStartNewQuoteWithClient = async (name: string, phone: string, address: string) => {
    if (!user) return;
    const draft = createBlankQuote({ name, phone, address });
    setActiveQuote(draft);
    setActiveRoomId(draft.rooms[0]?.id || '');
    setQuotes((prev) => [draft, ...prev]);
    await saveCloudQuote(draft, user.id);
    showToast(`Proyecto ${draft.folio} creado`, 'success');
    setActiveView('cotizador');
  };

  const handleOpenQuote = (quoteId: string) => {
    const found = quotes.find((q) => q.id === quoteId);
    if (!found) return;
    setActiveQuote(found);
    setActiveRoomId(found.rooms[0]?.id || '');
    setActiveView('cotizador');
  };

  const handleUpdateClientDetails = async (
    quoteId: string,
    updates: { client_name: string; client_phone: string; project_address: string }
  ) => {
    const target = quotes.find((q) => q.id === quoteId);
    if (!target || !user) return;
    const updated = { ...target, ...updates };
    if (activeQuote?.id === quoteId) setActiveQuote(updated);
    setQuotes((prev) => prev.map((q) => (q.id === quoteId ? updated : q)));
    await saveCloudQuote(updated, user.id);
    showToast('Datos del cliente actualizados', 'success');
  };

  const handleDeleteQuote = async (quoteId: string) => {
    const ok = await deleteCloudQuote(quoteId);
    if (!ok) {
      showToast('Solo Dirección General puede eliminar cotizaciones en nube.', 'error');
      return;
    }
    setQuotes((prev) => prev.filter((q) => q.id !== quoteId));
    if (activeQuote?.id === quoteId) setActiveQuote(null);
    showToast('Cotización eliminada', 'info');
  };

  const handleReassignQuote = async (quoteId: string, newSellerId: string, newTechId: string) => {
    if (!user) return;
    const target = quotes.find((q) => q.id === quoteId);
    if (!target) return;
    const sellerObj = staffList.find((s) => s.id === newSellerId);
    const techObj = staffList.find((s) => s.id === newTechId);
    const updated: Quote = {
      ...target,
      seller_id: newSellerId || target.seller_id,
      seller_name: sellerObj?.display_name || target.seller_name,
      technician_id: newTechId || '',
      technician_name: techObj?.display_name || '',
      reassigned_by: user.display_name,
    };
    setQuotes((prev) => prev.map((q) => (q.id === quoteId ? updated : q)));
    if (activeQuote?.id === quoteId) setActiveQuote(updated);
    await saveCloudQuote(updated, user.id);
    showToast('Cotización reasignada', 'success');
  };

  // Room & Material mutators on activeQuote
  const updateActiveQuote = (mutator: (prev: Quote) => Quote) => {
    setActiveQuote((prev) => {
      if (!prev) return prev;
      const next = mutator(prev);
      scheduleQuoteSave(next);
      return next;
    });
  };

  const handleAddRoom = (name = '') => {
    const newId = createUniqueId('room');
    updateActiveQuote((prev) => ({
      ...prev,
      rooms: [
        ...prev.rooms,
        {
          id: newId,
          name: name || `Área ${prev.rooms.length + 1}`,
          length: '',
          width: '',
          wastePct: 10,
          notes: '',
          workDuration: '',
          workStartTime: '09:00',
          workEndTime: '18:00',
          workStartDate: '',
          materials: [],
          photos: [],
        },
      ],
    }));
    setActiveRoomId(newId);
  };

  const handleRemoveRoom = (roomId: string) => {
    updateActiveQuote((prev) => {
      const nextRooms = prev.rooms.filter((r) => r.id !== roomId);
      if (activeRoomId === roomId && nextRooms[0]) {
        setActiveRoomId(nextRooms[0].id);
      }
      return { ...prev, rooms: nextRooms };
    });
  };

  const handleUpdateRoomField = (roomId: string, field: keyof Room, value: any) => {
    updateActiveQuote((prev) => ({
      ...prev,
      rooms: prev.rooms.map((r) => (r.id === roomId ? { ...r, [field]: value } : r)),
    }));
  };

  const handleAddMaterial = (roomId: string, item?: Partial<MaterialItem>) => {
    const newMat: MaterialItem = {
      id: createUniqueId('mat'),
      sku: item?.sku || '',
      name: item?.name || '',
      description: item?.description || '',
      photoUrl: item?.photoUrl || '',
      productUrl: item?.productUrl || '',
      pieces: item?.pieces ?? '',
      yield: item?.yield ?? '',
      price: item?.price ?? '',
      discountPct: item?.discountPct ?? 0,
      showInBudget: item?.showInBudget ?? true,
    };
    updateActiveQuote((prev) => ({
      ...prev,
      rooms: prev.rooms.map((r) =>
        r.id === roomId ? { ...r, materials: [...r.materials, newMat] } : r
      ),
    }));
  };

  const handleRemoveMaterial = (roomId: string, materialId: string) => {
    updateActiveQuote((prev) => ({
      ...prev,
      rooms: prev.rooms.map((r) =>
        r.id === roomId
          ? { ...r, materials: r.materials.filter((m) => m.id !== materialId) }
          : r
      ),
    }));
  };

  const handleUpdateMaterialField = (
    roomId: string,
    materialId: string,
    field: keyof MaterialItem,
    value: any
  ) => {
    updateActiveQuote((prev) => ({
      ...prev,
      rooms: prev.rooms.map((r) =>
        r.id === roomId
          ? {
              ...r,
              materials: r.materials.map((m) =>
                m.id === materialId ? { ...m, [field]: value } : m
              ),
            }
          : r
      ),
    }));
  };

  const handleUpdateMaterialFields = (
    roomId: string,
    materialId: string,
    patch: Partial<MaterialItem>
  ) => {
    updateActiveQuote((prev) => ({
      ...prev,
      rooms: prev.rooms.map((r) =>
        r.id === roomId
          ? {
              ...r,
              materials: r.materials.map((m) =>
                m.id === materialId ? { ...m, ...patch } : m
              ),
            }
          : r
      ),
    }));
  };

  const handleAddRoomPhoto = async (roomId: string, files: FileList) => {
    if (!activeQuote) return;
    const uploaded: RoomPhoto[] = [];
    for (const file of Array.from(files)) {
      const storageRes = await uploadQuotePhotoToStorage(
        activeQuote.id,
        `rooms/${roomId}`,
        file
      );
      if (storageRes) {
        uploaded.push({
          id: createUniqueId('photo'),
          roomId,
          name: file.name,
          url: storageRes.signedUrl,
          storagePath: storageRes.storagePath,
          createdAt: new Date().toISOString(),
        });
      } else {
        showToast(`No se pudo subir "${file.name}" a Storage.`, 'error');
      }
    }
    if (uploaded.length > 0) {
      updateActiveQuote((prev) => ({
        ...prev,
        rooms: prev.rooms.map((r) =>
          r.id === roomId ? { ...r, photos: [...(r.photos || []), ...uploaded] } : r
        ),
      }));
      showToast(`${uploaded.length} foto(s) guardada(s) en Storage`, 'success');
    }
  };

  const handleRemoveRoomPhoto = (roomId: string, photoId: string) => {
    updateActiveQuote((prev) => ({
      ...prev,
      rooms: prev.rooms.map((r) =>
        r.id === roomId
          ? { ...r, photos: (r.photos || []).filter((p) => p.id !== photoId) }
          : r
      ),
    }));
  };

  const handleSetBudgetPhoto = async (
    roomId: string,
    slot: 'actual' | 'proposal',
    source: File | { name: string; url: string; storagePath?: string }
  ) => {
    if (!activeQuote) return;
    let photo: BudgetPhoto | null = null;
    if (source instanceof File) {
      const storageRes = await uploadQuotePhotoToStorage(
        activeQuote.id,
        `budget/${roomId}/${slot}`,
        source
      );
      if (!storageRes) {
        showToast('No se pudo subir la foto comparativa a Storage.', 'error');
        return;
      }
      photo = {
        id: createUniqueId('bphoto'),
        roomId,
        slot,
        name: source.name,
        url: storageRes.signedUrl,
        storagePath: storageRes.storagePath,
        createdAt: new Date().toISOString(),
      };
    } else {
      photo = {
        id: createUniqueId('bphoto'),
        roomId,
        slot,
        name: source.name,
        url: source.url,
        storagePath: source.storagePath,
        createdAt: new Date().toISOString(),
      };
    }

    updateActiveQuote((prev) => ({
      ...prev,
      rooms: prev.rooms.map((r) =>
        r.id === roomId
          ? {
              ...r,
              budgetPhotos: {
                ...(r.budgetPhotos || {}),
                [slot]: photo,
              },
            }
          : r
      ),
    }));
    showToast(`Foto "${slot === 'actual' ? 'Antes' : 'Después'}" actualizada`, 'success');
  };

  const handleRemoveBudgetPhoto = (roomId: string, slot: 'actual' | 'proposal') => {
    updateActiveQuote((prev) => ({
      ...prev,
      rooms: prev.rooms.map((r) =>
        r.id === roomId
          ? {
              ...r,
              budgetPhotos: {
                ...(r.budgetPhotos || {}),
                [slot]: null,
              },
            }
          : r
      ),
    }));
  };

  // Catalog mutators
  const handleUpdateCatalog = async (
    nextCatalog: CatalogItem[],
    changedItems?: CatalogItem[]
  ) => {
    setCatalog(nextCatalog);
    saveCachedCatalog(nextCatalog);

    if (nextCatalog.length === 0) {
      await clearCloudCatalog();
    } else if (changedItems && changedItems.length > 0) {
      await upsertCloudCatalog(changedItems);
    } else if (nextCatalog.length < catalog.length) {
      const nextIds = new Set(nextCatalog.map((i) => i.id));
      for (const old of catalog) {
        if (!nextIds.has(old.id)) {
          await deleteCloudCatalogItem(old.id);
        }
      }
    } else {
      await upsertCloudCatalog(nextCatalog);
    }
  };

  // Workflow handlers
  const handleSelectTechnician = (techId: string, techName: string) => {
    setSelectedTechId(techId);
    setSelectedTechName(techName);
    if (!activeQuote) return;
    updateActiveQuote((prev) => ({
      ...prev,
      technician_id: techId,
      technician_name: techName,
      status: prev.status === 'requested' && techId ? 'in_progress' : prev.status,
    }));
  };

  const handleSaveRequest = async () => {
    if (!activeQuote || !user) return;
    const updated: Quote = { ...activeQuote, status: 'requested' };
    setActiveQuote(updated);
    const saved = await saveCloudQuote(updated, user.id);
    if (saved) {
      setQuotes((prev) => prev.map((q) => (q.id === saved.id ? saved : q)));
      showToast(`Solicitud enviada · Folio ${saved.folio}`, 'success');
    }
  };

  const handleTechSaveProgress = async (completed: boolean) => {
    if (!activeQuote || !user) return;
    const nextStatus: QuoteStatus = completed ? 'ready_for_review' : 'in_progress';
    const updated: Quote = { ...activeQuote, status: nextStatus };
    setActiveQuote(updated);
    const saved = await saveCloudQuote(updated, user.id);
    if (saved) {
      setQuotes((prev) => prev.map((q) => (q.id === saved.id ? saved : q)));
      showToast(
        completed
          ? 'Cotización marcada como Lista para Revisión'
          : 'Avances guardados en Supabase',
        'success'
      );
    }
  };

  const handleSetSellerStatus = async (status: QuoteStatus) => {
    if (!activeQuote || !user) return;
    const updated: Quote = { ...activeQuote, status };
    setActiveQuote(updated);
    const saved = await saveCloudQuote(updated, user.id);
    if (saved) {
      setQuotes((prev) => prev.map((q) => (q.id === saved.id ? saved : q)));
      showToast('Estado de cotización actualizado', 'success');
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-xs text-slate-400">
        Verificando sesión TeknoSpazio...
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <AuthModal onLogin={handleLogin} />
        <ToastContainer toasts={toasts} />
      </>
    );
  }

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-slate-50 text-slate-900">
      <Sidebar
        user={user}
        stores={stores}
        activeView={activeView}
        activeQuote={activeQuote}
        branchFilter={branchFilter}
        r20Unread={snapshot.r20Unread}
        onChangeBranchFilter={setBranchFilter}
        onSelectView={(view) => {
          setActiveView(view);
        }}
        onLogout={handleLogout}
      />

      <main className="flex-1 min-w-0 overflow-y-auto">
        {syncing && (
          <div className="no-print bg-slate-900 text-white text-[11px] font-medium px-6 py-1.5 text-center">
            Sincronizando datos con Supabase...
          </div>
        )}

        {/* CRM VIEWS */}
        {activeView === 'dashboard' && (
          <CrmDashboardView
            user={user}
            snapshot={snapshot}
            quotes={quotes}
            branchFilter={branchFilter}
            onNavigate={setActiveView}
            onOpenContactFile={(kind, id) => {
              setContactFileRef({ kind, id, returnView: 'dashboard' });
              setActiveView('file360');
            }}
            onOpenOppFile={(oppId) => {
              setOppFileRef({ oppId, returnView: 'dashboard' });
              setActiveView('oppfile');
            }}
            onOpenQuote={handleOpenQuote}
            onRefresh={() => loadWorkspaceData(user)}
            onToast={(m, t) => showToast(m, t)}
          />
        )}

        {activeView === 'leads' && (
          <CrmLeadsView
            user={user}
            snapshot={snapshot}
            branchFilter={branchFilter}
            onOpenContactFile={(kind, id) => {
              setContactFileRef({ kind, id, returnView: 'leads' });
              setActiveView('file360');
            }}
            onOpenQuoteFromContact={handleOpenQuoteFromContact}
            onRefresh={() => loadWorkspaceData(user)}
            onToast={(m, t) => showToast(m, t)}
          />
        )}

        {activeView === 'clients' && (
          <CrmClientsView
            user={user}
            snapshot={snapshot}
            branchFilter={branchFilter}
            onOpenContactFile={(kind, id) => {
              setContactFileRef({ kind, id, returnView: 'clients' });
              setActiveView('file360');
            }}
            onOpenQuoteFromContact={handleOpenQuoteFromContact}
            onRefresh={() => loadWorkspaceData(user)}
            onToast={(m, t) => showToast(m, t)}
          />
        )}

        {activeView === 'opportunities' && (
          <CrmOpportunitiesView
            user={user}
            snapshot={snapshot}
            quotes={quotes}
            branchFilter={branchFilter}
            onOpenOppFile={(oppId) => {
              setOppFileRef({ oppId, returnView: 'opportunities' });
              setActiveView('oppfile');
            }}
            onOpenQuoteFromOpp={handleOpenQuoteFromOpp}
            onRefresh={() => loadWorkspaceData(user)}
            onToast={(m, t) => showToast(m, t)}
          />
        )}

        {activeView === 'file360' && contactFileRef && (
          <CrmContactFileView
            user={user}
            snapshot={snapshot}
            quotes={quotes}
            contactRef={contactFileRef}
            onBack={() => setActiveView(contactFileRef.returnView)}
            onOpenOppFile={(oppId) => {
              setOppFileRef({ oppId, returnView: 'file360' });
              setActiveView('oppfile');
            }}
            onOpenQuote={handleOpenQuote}
            onOpenQuoteFromContact={handleOpenQuoteFromContact}
            onRefresh={() => loadWorkspaceData(user)}
            onToast={(m, t) => showToast(m, t)}
          />
        )}

        {activeView === 'oppfile' && oppFileRef && (
          <CrmOpportunityFileView
            user={user}
            snapshot={snapshot}
            quotes={quotes}
            oppId={oppFileRef.oppId}
            onBack={() => setActiveView(oppFileRef.returnView)}
            onOpenQuote={handleOpenQuote}
            onOpenQuoteFromOpp={handleOpenQuoteFromOpp}
            onRefresh={() => loadWorkspaceData(user)}
            onToast={(m, t) => showToast(m, t)}
          />
        )}

        {(activeView === 'tasks' ||
          activeView === 'calendar' ||
          activeView === 'cases' ||
          activeView === 'campaigns') && (
          <CrmTasksCasesView
            mode={activeView}
            user={user}
            snapshot={snapshot}
            branchFilter={branchFilter}
            onOpenOppFile={(oppId) => {
              setOppFileRef({ oppId, returnView: activeView });
              setActiveView('oppfile');
            }}
            onRefresh={() => loadWorkspaceData(user)}
            onToast={(m, t) => showToast(m, t)}
          />
        )}

        {activeView === 'reports' && (
          <CrmReportsView
            user={user}
            snapshot={snapshot}
            quotes={quotes}
            branchFilter={branchFilter}
            onRefresh={() => loadWorkspaceData(user)}
            onToast={(m, t) => showToast(m, t)}
          />
        )}

        {activeView === 'rhteam' && user.role === 'director' && (
          <CrmRhTeamView onToast={(m, t) => showToast(m, t)} />
        )}

        {/* COTIZADOR EXPRESS VIEWS */}
        {activeView === 'cliente' && (
          <div className="p-6 max-w-7xl mx-auto">
            <TabClient
              quote={activeQuote}
              user={user}
              stores={stores}
              staff={staffList}
              quotes={quotes}
              onUpdateClientDetails={handleUpdateClientDetails}
              onStartNewQuoteWithClient={handleStartNewQuoteWithClient}
              onOpenQuote={handleOpenQuote}
              onDeleteQuote={user.role === 'director' ? handleDeleteQuote : undefined}
              onGoToCotizador={() => setActiveView('cotizador')}
              onShowToast={showToast}
            />
          </div>
        )}

        {activeView === 'cotizador' && activeQuote && (
          <div className="p-6 max-w-7xl mx-auto">
            <QuoteWorkflowBar
              quote={activeQuote}
              user={user}
              staff={staffList}
              selectedTechnicianId={selectedTechId}
              onSelectTechnician={handleSelectTechnician}
              onSaveRequest={handleSaveRequest}
              onAssignTechnician={() => {}}
              onTechSaveProgress={handleTechSaveProgress}
              onSetSellerStatus={handleSetSellerStatus}
              onReturnToDashboard={() => setActiveView('cliente')}
            />
            <TabQuotation
              quote={activeQuote}
              user={user}
              catalog={catalog}
              activeRoomId={activeRoomId}
              onSelectRoom={setActiveRoomId}
              onAddRoom={handleAddRoom}
              onRemoveRoom={handleRemoveRoom}
              onUpdateRoomField={handleUpdateRoomField}
              onAddMaterial={handleAddMaterial}
              onRemoveMaterial={handleRemoveMaterial}
              onUpdateMaterialField={handleUpdateMaterialField}
              onUpdateMaterialFields={handleUpdateMaterialFields}
              onAddRoomPhoto={handleAddRoomPhoto}
              onRemoveRoomPhoto={handleRemoveRoomPhoto}
              onSetBudgetPhoto={handleSetBudgetPhoto}
              onRemoveBudgetPhoto={handleRemoveBudgetPhoto}
              onOpenPhotoViewer={(url, title) => setViewerPhoto({ url, title })}
            />
          </div>
        )}

        {activeView === 'presupuesto' && activeQuote && (
          <div className="p-6 max-w-6xl mx-auto">
            <TabBudget
              quote={activeQuote}
              catalog={catalog}
              onShowToast={showToast}
            />
          </div>
        )}

        {activeView === 'catalogo' && (
          <div className="p-6 max-w-7xl mx-auto">
            <TabCatalog
              catalog={catalog}
              onUpdateCatalog={handleUpdateCatalog}
              onShowToast={showToast}
            />
          </div>
        )}

        {/* DIRECTOR ADMIN PANEL */}
        {activeView === 'admin' && (
          <AdminPanel
            user={user}
            stores={stores}
            quotes={quotes}
            snapshot={snapshot}
            onRefreshAll={async () => {
              if (supabase) {
                await supabase.auth.refreshSession().catch(() => undefined);
                const { data } = await supabase.auth.getUser().catch(() => ({ data: { user: null } }));
                if (data?.user) {
                  const metaTitle =
                    typeof (data.user.user_metadata as Record<string, unknown> | undefined)
                      ?.crm_job_title === 'string'
                      ? String((data.user.user_metadata as Record<string, unknown>).crm_job_title)
                      : '';
                  const refreshed = await fetchAuthUserProfile(
                    data.user.id,
                    data.user.email || user.email,
                    metaTitle
                  );
                  if (refreshed && refreshed.active) {
                    setUser(refreshed);
                    await loadWorkspaceData(refreshed);
                    return;
                  }
                }
              }
              await loadWorkspaceData(user);
            }}
            onDeleteQuote={handleDeleteQuote}
            onReassignQuote={handleReassignQuote}
            onShowToast={showToast}
          />
        )}
      </main>

      <PhotoViewerModal
        url={viewerPhoto?.url || null}
        title={viewerPhoto?.title || ''}
        onClose={() => setViewerPhoto(null)}
      />
      <ToastContainer toasts={toasts} />
    </div>
  );
}
