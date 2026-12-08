import { supabase } from './supabase';
import {
  CrmActivity,
  CrmBranch,
  CrmCampaign,
  CrmCase,
  CrmClient,
  CrmLead,
  CrmOpportunity,
  CrmProfile,
  CrmR20Event,
  CrmR24Goal,
  CrmR24Sale,
  CrmR26Entry,
  CrmTask,
  PipelineKey,
  PIPELINES,
} from '../types/crm';
import { UserRole } from '../types';

export function todayOffset(days = 0): string {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + days);
  return (
    d.getFullYear() +
    '-' +
    String(d.getMonth() + 1).padStart(2, '0') +
    '-' +
    String(d.getDate()).padStart(2, '0')
  );
}

export function dateOnly(ts?: string | null): string {
  return ts ? String(ts).slice(0, 10) : '';
}

export function shortDate(value?: string | null): string {
  if (!value) return 'Sin fecha';
  const bits = String(value).slice(0, 10).split('-');
  return bits.length === 3 ? `${bits[2]}/${bits[1]}/${bits[0]}` : String(value);
}

export function mxnDateKey(value?: string | null): string {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(+d)) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

export function dateTimeAtNoon(date: string): string {
  return new Date(`${date}T12:00:00`).toISOString();
}

export function cleanPhone10(v: string): string {
  const d = String(v || '').replace(/\D/g, '');
  return /^(52|521)\d{10}$/.test(d) ? d.slice(-10) : d;
}

export function cleanRFC(v?: string | null): string | null {
  const r = String(v || '')
    .toUpperCase()
    .replace(/[\s-]/g, '');
  if (!r) return null;
  if (!/^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/.test(r)) {
    throw new Error('El RFC debe tener 12 o 13 caracteres válidos.');
  }
  return r;
}

export function plainName(v: string): string {
  return String(v || '')
    .replace(/\b(?:SR\.?|SRA\.?|SRTA\.?|ARQ\.?|ING\.?|LIC\.?|DR\.?|DRA\.?|MTRO\.?|MTRA\.?)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function displayName(item: { treatment?: string; full_name?: string }): string {
  const name = plainName(item.full_name || '');
  const t = String(item.treatment || '').trim();
  return t && t.toUpperCase() !== 'SIN TRATAMIENTO' ? `${t} ${name}` : name;
}

export function clientCompleteness(c: CrmClient): number {
  const fields = [
    c.full_name,
    c.phone,
    c.email,
    c.rfc,
    c.company,
    c.segment,
    c.source,
    c.region,
    c.municipality,
    c.address,
  ];
  const filled = fields.filter((v) => Boolean(String(v || '').trim())).length;
  return Math.round((filled / fields.length) * 100);
}

export function isCrmRole(role: UserRole): boolean {
  return ['director', 'manager', 'seller', 'coordinator', 'marketing'].includes(role);
}

export function canWriteRecord(
  role: UserRole,
  userBranch: string,
  userId: string,
  recordBranch: string,
  ownerId: string | null | undefined
): boolean {
  if (role === 'director') return true;
  if (role === 'manager' && userBranch === recordBranch) return true;
  if (role === 'seller' && userBranch === recordBranch && ownerId === userId) return true;
  return false;
}

async function fetchPagedTable<T = Record<string, unknown>>(
  table: string,
  orderCol = 'id'
): Promise<T[]> {
  if (!supabase) return [];
  const rows: T[] = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await supabase
      .from(table)
      .select('*')
      .order(orderCol)
      .range(from, from + 499);
    if (error) throw new Error(`${table}: ${error.message}`);
    const chunk = (data || []) as T[];
    rows.push(...chunk);
    if (chunk.length < 500) break;
  }
  return rows;
}

export interface CrmSnapshot {
  branches: CrmBranch[];
  profiles: CrmProfile[];
  clients: CrmClient[];
  leads: CrmLead[];
  opportunities: CrmOpportunity[];
  tasks: CrmTask[];
  cases: CrmCase[];
  campaigns: CrmCampaign[];
  activities: CrmActivity[];
  activitiesError: string;
  r20Events: CrmR20Event[];
  r20Unread: number;
  r24Goals: CrmR24Goal[];
  r24Sales: CrmR24Sale[];
  r24Ready: boolean;
}

export async function loadCrmSnapshot(
  userId: string,
  role: UserRole
): Promise<CrmSnapshot> {
  if (!supabase) {
    return {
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
  }

  const [branches, rawProfiles] = await Promise.all([
    fetchPagedTable<CrmBranch>('crm_branches', 'id'),
    fetchPagedTable<CrmProfile>('crm_profiles', 'user_id'),
  ]);

  let profiles = rawProfiles;
  if (['director', 'manager', 'seller', 'coordinator', 'master_technician'].includes(role)) {
    const dirRes = await supabase.rpc('crm_r291_directory');
    if (!dirRes.error && Array.isArray(dirRes.data)) {
      const merged = new Map(profiles.map((p) => [p.user_id, p]));
      for (const u of dirRes.data as CrmProfile[]) {
        merged.set(u.user_id, { ...merged.get(u.user_id), ...u });
      }
      profiles = Array.from(merged.values());
    }
  }

  const branchName = (id?: number | null) =>
    branches.find((b) => b.id === id)?.name || 'General';
  const profileName = (uid?: string | null) =>
    profiles.find((p) => p.user_id === uid)?.full_name ||
    (uid ? 'Responsable no visible' : 'Sin asignar');

  // Technicians only use Cotizador tables
  if (role === 'technician' || role === 'master_technician') {
    return {
      branches,
      profiles,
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
  }

  if (role === 'marketing') {
    const campaigns = await fetchPagedTable<CrmCampaign>('crm_campaigns', 'id');
    return {
      branches,
      profiles,
      clients: [],
      leads: [],
      opportunities: [],
      tasks: [],
      cases: [],
      campaigns,
      activities: [],
      activitiesError: '',
      r20Events: [],
      r20Unread: 0,
      r24Goals: [],
      r24Sales: [],
      r24Ready: false,
    };
  }

  const [rawClients, rawLeads, rawOpps, rawTasks, rawCases, campaignsRes] = await Promise.all([
    fetchPagedTable<Record<string, any>>('crm_clients', 'id'),
    fetchPagedTable<Record<string, any>>('crm_leads', 'id'),
    fetchPagedTable<Record<string, any>>('crm_opportunities', 'id'),
    fetchPagedTable<Record<string, any>>('crm_tasks', 'id'),
    fetchPagedTable<Record<string, any>>('crm_cases', 'id'),
    fetchPagedTable<CrmCampaign>('crm_campaigns', 'id').catch(() => [] as CrmCampaign[]),
  ]);

  let r17Names: Record<string, string> = {};
  const r17Res = await supabase.rpc('crm_r17_my_contacts');
  if (!r17Res.error && r17Res.data) {
    r17Names = r17Res.data as Record<string, string>;
  }

  const clients: CrmClient[] = rawClients.map((c) => ({
    id: c.id,
    full_name: c.full_name || '',
    phone: c.phone || '',
    email: c.email || '',
    rfc: c.rfc || '',
    company: c.company || '',
    segment: c.segment || '',
    source: c.source || '',
    source_branch_id: c.source_branch_id,
    branchName: branchName(c.source_branch_id),
    created_by: c.created_by,
    r29_owner_id: c.r29_owner_id,
    ownerId: c.r29_owner_id || c.created_by || null,
    referred_by_client_id: c.referred_by_client_id || null,
    referred_by_name: c.referred_by_name || null,
    treatment: c.treatment || '',
    secondary_phone: c.secondary_phone || '',
    job_title: c.job_title || '',
    region: c.region || '',
    municipality: c.municipality || '',
    postal_code: c.postal_code || '',
    address: c.address || '',
    website: c.website || '',
    instagram: c.instagram || '',
    birthday: c.birthday || '',
    preferred_channel: c.preferred_channel || '',
    commercial_potential: c.commercial_potential || '',
    notes: c.notes || '',
    r319_cancelled_at: c.r319_cancelled_at || null,
    r319_archived_at: c.r319_archived_at || null,
    r3114_expo: c.r3114_expo || null,
    r3114_products: Array.isArray(c.r3114_products) ? c.r3114_products : [],
    r3114_services: Array.isArray(c.r3114_services) ? c.r3114_services : [],
    created_at: c.created_at,
    updated_at: c.updated_at,
  }));

  const leads: CrmLead[] = rawLeads.map((l) => ({
    id: l.id,
    full_name: l.full_name || '',
    phone: l.phone || '',
    email: l.email || '',
    rfc: l.rfc || '',
    company: l.company || '',
    segment: l.segment || '',
    source: l.source || '',
    branch_id: l.branch_id,
    branchName: branchName(l.branch_id),
    assigned_to: l.assigned_to,
    status: l.status || 'Nuevo',
    client_id: l.client_id || null,
    referred_by_client_id: l.referred_by_client_id || null,
    referred_by_name: l.referred_by_name || null,
    treatment: l.treatment || '',
    secondary_phone: l.secondary_phone || '',
    job_title: l.job_title || '',
    region: l.region || '',
    municipality: l.municipality || '',
    postal_code: l.postal_code || '',
    address: l.address || '',
    website: l.website || '',
    instagram: l.instagram || '',
    birthday: l.birthday || '',
    preferred_channel: l.preferred_channel || '',
    commercial_potential: l.commercial_potential || '',
    notes: l.notes || '',
    r3110_archived_at: l.r3110_archived_at || null,
    r3114_expo: l.r3114_expo || null,
    r3114_products: Array.isArray(l.r3114_products) ? l.r3114_products : [],
    r3114_services: Array.isArray(l.r3114_services) ? l.r3114_services : [],
    created_at: l.created_at,
  }));

  const clientMap = new Map(clients.map((c) => [c.id, c]));
  const leadMap = new Map(leads.map((l) => [l.id, l]));

  const opportunities: CrmOpportunity[] = rawOpps.map((o) => {
    const c = o.client_id ? clientMap.get(o.client_id) : undefined;
    const l = o.lead_id ? leadMap.get(o.lead_id) : undefined;
    const pipeline = (o.pipeline || 'materiales') as PipelineKey;
    const stages = PIPELINES[pipeline] || PIPELINES.materiales;
    return {
      id: o.id,
      title: o.title || '',
      description: o.r315_description || '',
      lead_id: o.lead_id || null,
      client_id: o.client_id || null,
      clientName: c
        ? displayName(c)
        : l
        ? `${displayName(l)} (prospecto)`
        : r17Names[o.id] || 'Contacto no visible',
      branch_id: o.branch_id,
      branchName: branchName(o.branch_id),
      owner_id: o.owner_id,
      ownerName: profileName(o.owner_id),
      pipeline,
      stage: o.stage || stages[0],
      stageIndex: Math.max(0, stages.indexOf(o.stage)),
      status: o.status || 'open',
      amount_mxn: Number(o.amount_mxn || 0),
      probability: Number(o.probability || 0),
      microsip_folio: o.microsip_folio || '',
      next_follow_up_at: o.next_follow_up_at || null,
      dueDate: dateOnly(o.next_follow_up_at),
      last_contact_at: o.last_contact_at || null,
      specified: Boolean(o.specified),
      loss_reason: o.loss_reason || null,
      microsip_sale_confirmed: o.microsip_sale_confirmed === true,
      payment_confirmed_at: o.payment_confirmed_at || null,
      r31_stage_at: o.r31_stage_at || null,
      r24_lost_at: o.r24_lost_at || null,
      created_at: o.created_at,
    };
  });

  const tasks: CrmTask[] = rawTasks.map((t) => ({
    id: t.id,
    title: t.title || '',
    branch_id: t.branch_id ?? null,
    branchName: t.branch_id != null ? branchName(t.branch_id) : 'General',
    assigned_to: t.assigned_to,
    ownerName: profileName(t.assigned_to),
    opportunity_id: t.opportunity_id || null,
    client_id: t.client_id || null,
    due_at: t.due_at,
    dueDate: dateOnly(t.due_at),
    priority: t.priority || 'Media',
    status: t.status || 'Pendiente',
    description: t.description || '',
    finished_at: t.finished_at || null,
    contact_result: t.contact_result || null,
    contact_channel: t.contact_channel || null,
    r315_evidence: Array.isArray(t.r315_evidence) ? t.r315_evidence : [],
    r315_contact_author: t.r315_contact_author || null,
  }));

  const cases: CrmCase[] = rawCases.map((c) => {
    const cust = clientMap.get(c.client_id);
    return {
      id: c.id,
      title: c.title || '',
      client_id: c.client_id,
      clientName: cust ? displayName(cust) : 'Cliente',
      branch_id: c.branch_id,
      branchName: branchName(c.branch_id),
      owner_id: c.owner_id,
      ownerName: profileName(c.owner_id),
      category: c.category || 'Producto',
      due_at: c.due_at,
      dueDate: dateOnly(c.due_at),
      status: c.status || 'Abierta',
      description: c.description || '',
    };
  });

  // Activities R13
  let activities: CrmActivity[] = [];
  let activitiesError = '';
  const actRes = await supabase
    .from('crm_r13_activities')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(1000);
  if (!actRes.error && actRes.data) {
    activities = actRes.data as CrmActivity[];
  } else if (actRes.error) {
    activitiesError = actRes.error.message;
  }

  // Events R20
  let r20Events: CrmR20Event[] = [];
  let r20Unread = 0;
  if (['director', 'manager', 'seller'].includes(role)) {
    const r20Res = await supabase.rpc('crm_r20_events');
    if (!r20Res.error && r20Res.data) {
      const payload = r20Res.data as { rows?: CrmR20Event[]; unread?: number };
      r20Events = payload.rows || [];
      r20Unread = Number(payload.unread || 0);
    }
  }

  // Executive R24 Goals & Sales (director only)
  let r24Goals: CrmR24Goal[] = [];
  let r24Sales: CrmR24Sale[] = [];
  let r24Ready = false;
  if (role === 'director') {
    try {
      const [goals, sales] = await Promise.all([
        fetchPagedTable<CrmR24Goal>('crm_r24_goals', 'month'),
        fetchPagedTable<CrmR24Sale>('crm_r24_sales', 'opportunity_id'),
      ]);
      r24Goals = goals;
      r24Sales = sales;
      r24Ready = true;
    } catch {
      r24Ready = false;
    }
  }

  void userId;

  return {
    branches,
    profiles,
    clients,
    leads,
    opportunities,
    tasks,
    cases,
    campaigns: campaignsRes,
    activities,
    activitiesError,
    r20Events,
    r20Unread,
    r24Goals,
    r24Sales,
    r24Ready,
  };
}
