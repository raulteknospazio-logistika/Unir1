export type PipelineKey = 'materiales' | 'instala' | 'proyectos';

export interface CrmBranch {
  id: number;
  name: string;
  address?: string;
  phone?: string;
  active: boolean;
  created_at?: string;
}

export interface CrmProfile {
  user_id: string;
  full_name: string;
  role: string;
  branch_id: number | null;
  active: boolean;
  email?: string;
}

export interface CrmClient {
  id: string;
  full_name: string;
  phone: string;
  email: string;
  rfc: string;
  company: string;
  segment: string;
  source: string;
  source_branch_id: number | null;
  branchName: string;
  created_by: string | null;
  r29_owner_id: string | null;
  ownerId: string | null;
  referred_by_client_id: string | null;
  referred_by_name: string | null;
  treatment: string;
  secondary_phone: string;
  job_title: string;
  region: string;
  municipality: string;
  postal_code: string;
  address: string;
  website: string;
  instagram: string;
  birthday: string;
  preferred_channel: string;
  commercial_potential: string;
  notes: string;
  r319_cancelled_at: string | null;
  r319_archived_at: string | null;
  r3114_expo: string | null;
  r3114_products: string[];
  r3114_services: string[];
  created_at: string;
  updated_at: string;
}

export interface CrmLead {
  id: string;
  full_name: string;
  phone: string;
  email: string;
  rfc: string;
  company: string;
  segment: string;
  source: string;
  branch_id: number;
  branchName: string;
  assigned_to: string;
  status: string;
  client_id: string | null;
  referred_by_client_id: string | null;
  referred_by_name: string | null;
  treatment: string;
  secondary_phone: string;
  job_title: string;
  region: string;
  municipality: string;
  postal_code: string;
  address: string;
  website: string;
  instagram: string;
  birthday: string;
  preferred_channel: string;
  commercial_potential: string;
  notes: string;
  r3110_archived_at: string | null;
  r3114_expo: string | null;
  r3114_products: string[];
  r3114_services: string[];
  created_at: string;
}

export interface CrmOpportunity {
  id: string;
  title: string;
  description: string;
  lead_id: string | null;
  client_id: string | null;
  clientName: string;
  branch_id: number;
  branchName: string;
  owner_id: string;
  ownerName: string;
  pipeline: PipelineKey;
  stage: string;
  stageIndex: number;
  status: 'open' | 'won' | 'lost';
  amount_mxn: number;
  probability: number;
  microsip_folio: string;
  next_follow_up_at: string | null;
  dueDate: string;
  last_contact_at: string | null;
  specified: boolean;
  loss_reason: string | null;
  microsip_sale_confirmed: boolean;
  payment_confirmed_at: string | null;
  r31_stage_at: string | null;
  r24_lost_at: string | null;
  created_at: string;
}

export interface CrmTask {
  id: string;
  title: string;
  branch_id: number | null;
  branchName: string;
  assigned_to: string;
  ownerName: string;
  opportunity_id: string | null;
  client_id: string | null;
  due_at: string;
  dueDate: string;
  priority: 'Alta' | 'Media' | 'Baja';
  status: 'Pendiente' | 'En proceso' | 'Terminada' | 'Bloqueada';
  description: string;
  finished_at: string | null;
  contact_result: string | null;
  contact_channel: string | null;
  r315_evidence: string[];
  r315_contact_author: string | null;
}

export interface CrmCase {
  id: string;
  title: string;
  client_id: string;
  clientName: string;
  branch_id: number;
  branchName: string;
  owner_id: string;
  ownerName: string;
  category: string;
  due_at: string;
  dueDate: string;
  status: string;
  description: string;
}

export interface CrmCampaign {
  id: string;
  name: string;
  channel: string;
  status: string;
  budget_mxn: number;
  leads_count: number;
  notes: string;
}

export interface CrmActivity {
  id: string;
  lead_id: string | null;
  client_id: string | null;
  author_id: string | null;
  kind: 'contacto' | 'agenda' | 'nota' | 'consentimiento';
  channel: string | null;
  outcome: string | null;
  notes: string;
  due_date: string | null;
  created_at: string;
}

export interface CrmR26Entry {
  id: string;
  opportunity_id: string;
  author_id: string | null;
  created_at: string;
  kind: 'nota' | 'superficie' | 'visita' | 'etapa' | 'contacto';
  title: string;
  notes: string;
  visit_date: string | null;
  material: string | null;
  width_m: number | null;
  height_m: number | null;
  deduction_m2: number | null;
  waste_pct: number | null;
}

export interface CrmR20Event {
  id: string;
  kind: string;
  lead_id: string | null;
  client_id: string | null;
  opportunity_id: string | null;
  contact_name: string;
  actor_name: string;
  actor_branch_name: string;
  contact_channel: string | null;
  contact_result: string | null;
  notes: string;
  next_follow_up_at: string | null;
  incoming: boolean;
  read_at: string | null;
  created_at: string;
}

export interface CrmR24Goal {
  month: string;
  branch_id: number;
  scope: 'branch' | 'person';
  target_key: string;
  amount: number;
}

export interface CrmR24Sale {
  opportunity_id: string;
  amount: number;
  recorded_at?: string;
}

export interface RhTeamRow {
  rh_id: string;
  nombre: string;
  puesto: string | null;
  sucursal: string;
  activo: boolean;
  presente_en_origen: boolean;
  recibido_at: string;
  usuario_crm: string | null;
  nombre_crm: string | null;
  rol_crm: string | null;
  sucursal_crm: string | null;
  acceso_crm_activo: boolean | null;
}

export interface RhCandidate {
  rh_id: string;
  usuario_crm: string;
  nombre_crm: string;
  rol_crm: string;
  sucursal_crm: string | null;
  sucursal_distinta: boolean;
}

export interface RhMetric {
  usuario_crm: string;
  prospectos: number;
  abiertas: number;
  ganadas: number;
  perdidas: number;
  ventas_registradas: number;
  importe_registrado: number;
  meta: number | null;
}

export type AppView =
  | 'dashboard'
  | 'leads'
  | 'clients'
  | 'opportunities'
  | 'tasks'
  | 'calendar'
  | 'cases'
  | 'campaigns'
  | 'reports'
  | 'file360'
  | 'oppfile'
  | 'rhteam'
  | 'cliente'
  | 'cotizador'
  | 'presupuesto'
  | 'catalogo'
  | 'admin';

export const PIPELINES: Record<PipelineKey, string[]> = {
  materiales: [
    'Nuevo',
    'Contactado',
    'Necesidad identificada',
    'Cotizado en Microsip',
    'Seguimiento',
    'Resultado',
  ],
  instala: ['Solicitud', 'Visita / medición', 'Propuesta', 'Negociación', 'Resultado'],
  proyectos: [
    'Proyecto detectado',
    'Contacto con responsable',
    'En diseño',
    'Producto especificado',
    'Seguimiento de obra',
    'Resultado',
  ],
};

export const PIPELINE_NAMES: Record<PipelineKey, string> = {
  materiales: 'Venta de materiales',
  instala: 'TeknoSpazio Instala',
  proyectos: 'Proyectos y especificaciones',
};

export const SEGMENTS = [
  'Decorador',
  'Contratista',
  'Comerciante',
  'Hotel / Restaurante',
  'Empresa corporativa',
  'Gobierno / Institución',
  'Otro',
  'Arquitecto / despacho',
  'Diseñador de interiores',
  'Constructora / desarrollador',
  'Instalador',
  'Distribuidor',
  'Cliente final',
];

export const SOURCES = [
  'WhatsApp',
  'Facebook',
  'Instagram',
  'Google Ads',
  'Google Maps',
  'Sitio web',
  'Tienda',
  'Llamada',
  'Referido',
  'Grupos locales',
  'Expo / evento',
  'Otro',
];

export const R3114_PRODUCTS = [
  'Lambrín interior',
  'Lambrín exterior',
  'Placas PVC tipo mármol',
  'Piedra PU',
  'Piedra flexible',
  'Pisos SPC',
  'Pisos laminados',
  'Pisos autoadheribles',
  'Deck',
  'Wall Cladding',
  'Plafón PVC',
  'Vigas WPC / PVC',
  'Regaderas',
  'Accesorios',
  'Otro',
];

export const R3114_SERVICES = [
  'Suministro de productos',
  'Instalación',
  'Diseño / especificación',
  'Levantamiento físico',
];

export const R3114_STATES = [
  '',
  'Aguascalientes',
  'Baja California',
  'Baja California Sur',
  'Campeche',
  'Chiapas',
  'Chihuahua',
  'Ciudad de México',
  'Coahuila',
  'Colima',
  'Durango',
  'Estado de México',
  'Guanajuato',
  'Guerrero',
  'Hidalgo',
  'Jalisco',
  'Michoacán',
  'Morelos',
  'Nayarit',
  'Nuevo León',
  'Oaxaca',
  'Puebla',
  'Querétaro',
  'Quintana Roo',
  'San Luis Potosí',
  'Sinaloa',
  'Sonora',
  'Tabasco',
  'Tamaulipas',
  'Tlaxcala',
  'Veracruz',
  'Yucatán',
  'Zacatecas',
  'Otro',
];
