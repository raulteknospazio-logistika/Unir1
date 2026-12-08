import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { CatalogItem, Quote, Room, Store, UserProfile, UserRole } from '../types';
import { calculateQuoteTotalMXN } from './storage';

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const SUPABASE_KEY = (
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  ''
).trim();

export const STORAGE_BUCKET = 'crm-r25-docs';

export const isSupabaseConfigured = (): boolean => Boolean(SUPABASE_URL && SUPABASE_KEY);

export const supabase: SupabaseClient | null = isSupabaseConfigured()
  ? createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

export async function isSupabaseConnected(): Promise<boolean> {
  if (!supabase) return false;
  try {
    const { error } = await supabase
      .from('crm_branches')
      .select('id', { count: 'exact', head: true });
    return !error;
  } catch {
    return false;
  }
}

export async function fetchAuthUserProfileDetailed(
  userId: string,
  email?: string,
  jobTitle?: string
): Promise<{ profile: UserProfile | null; error?: string }> {
  if (!supabase) return { profile: null, error: 'Supabase no configurado' };
  try {
    const { data: profile, error } = await supabase
      .from('crm_profiles')
      .select('user_id, full_name, role, branch_id, active')
      .eq('user_id', userId)
      .maybeSingle();

    if (error) {
      return { profile: null, error: error.message };
    }
    if (!profile) {
      return { profile: null };
    }

    let resolvedJobTitle = typeof jobTitle === 'string' ? jobTitle.trim() : '';
    if (jobTitle === undefined) {
      const { data: authData } = await supabase.auth.getUser();
      if (authData?.user?.id === userId) {
        const metaTitle = (authData.user.user_metadata as Record<string, unknown> | undefined)
          ?.crm_job_title;
        if (typeof metaTitle === 'string') resolvedJobTitle = metaTitle.trim();
      }
    }

    let branchName = 'General';
    if (profile.branch_id != null) {
      const { data: branch } = await supabase
        .from('crm_branches')
        .select('name')
        .eq('id', profile.branch_id)
        .maybeSingle();
      if (branch?.name) branchName = branch.name;
    }

    return {
      profile: {
        id: profile.user_id,
        display_name: profile.full_name,
        email: email || '',
        role: profile.role as UserRole,
        job_title: resolvedJobTitle || undefined,
        branch_id: profile.branch_id,
        store_id: profile.branch_id != null ? String(profile.branch_id) : 'general',
        store_name: branchName,
        store: branchName,
        active: profile.active === true,
      },
    };
  } catch (err) {
    return {
      profile: null,
      error: err instanceof Error ? err.message : 'Error consultando perfil CRM',
    };
  }
}

export async function fetchAuthUserProfile(
  userId: string,
  email?: string,
  jobTitle?: string
): Promise<UserProfile | null> {
  const { profile } = await fetchAuthUserProfileDetailed(userId, email, jobTitle);
  return profile;
}

export async function signInUser(email: string, password: string) {
  if (!supabase) return { data: null, error: new Error('Supabase no configurado') };
  return supabase.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });
}

export async function signOutUser() {
  if (!supabase) return;
  await supabase.auth.signOut();
}

// BRANCHES / STORES
export async function fetchCloudBranches(): Promise<Store[]> {
  if (!supabase) return [];
  try {
    const { data, error } = await supabase
      .from('crm_branches')
      .select('id, name, address, phone, active, created_at')
      .order('id', { ascending: true });

    if (error || !data) return [];
    return data.map((s) => ({
      id: String(s.id),
      branchId: s.id,
      name: s.name,
      address: s.address || '',
      phone: s.phone || '',
      active: s.active !== false,
      created_at: s.created_at,
    }));
  } catch {
    return [];
  }
}

export async function createCloudBranch(branch: {
  name: string;
  address?: string;
  phone?: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase no configurado.' };
  const { error } = await supabase.from('crm_branches').insert({
    name: branch.name.trim(),
    address: (branch.address || '').trim(),
    phone: (branch.phone || '').trim(),
    active: true,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function updateCloudBranch(
  branchId: number,
  patch: { name?: string; address?: string; phone?: string; active?: boolean }
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase no configurado.' };
  const { error } = await supabase.from('crm_branches').update(patch).eq('id', branchId);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

// CATALOG PRODUCTS SYNC
export async function fetchCloudCatalog(): Promise<CatalogItem[]> {
  if (!supabase) return [];
  try {
    const allRows: CatalogItem[] = [];
    const pageSize = 1000;
    let from = 0;

    while (true) {
      const { data, error } = await supabase
        .from('catalog_products')
        .select('*')
        .order('name', { ascending: true })
        .range(from, from + pageSize - 1);

      if (error || !data || data.length === 0) break;

      data.forEach((row) => {
        allRows.push({
          id: row.id,
          sku: row.sku || row.id,
          productId: row.product_id || undefined,
          name: row.name,
          regularPrice: row.regular_price != null ? Number(row.regular_price) : undefined,
          price: Number(row.price ?? 0),
          category: row.category || 'General',
          breadcrumbs: row.breadcrumbs || undefined,
          articleNumber: row.article_number || undefined,
          length: row.length || undefined,
          width: row.width || undefined,
          thickness: row.thickness || undefined,
          yieldPerM2:
            row.yield_per_m2 != null && Number(row.yield_per_m2) > 0
              ? Number(row.yield_per_m2)
              : '',
          yieldRaw: row.yield_raw || undefined,
          piecesPerBox: row.pieces_per_box || undefined,
          weightKg: row.weight_kg || undefined,
          warranty: row.warranty || undefined,
          photoUrl: row.photo_url || undefined,
          description: row.description || undefined,
          productUrl: row.product_url || undefined,
          lastExtracted: row.last_extracted || undefined,
          unit: row.unit || 'unidad',
        });
      });

      if (data.length < pageSize) break;
      from += pageSize;
    }

    return allRows;
  } catch {
    return [];
  }
}

export async function upsertCloudCatalog(items: CatalogItem[]): Promise<boolean> {
  if (!supabase || items.length === 0) return false;
  try {
    const chunkSize = 200;
    for (let i = 0; i < items.length; i += chunkSize) {
      const chunk = items.slice(i, i + chunkSize).map((it) => ({
        id: it.id,
        sku: it.sku || it.id,
        product_id: it.productId || null,
        name: it.name,
        regular_price: it.regularPrice ?? it.price ?? 0,
        price: it.price ?? 0,
        category: it.category || 'General',
        breadcrumbs: it.breadcrumbs || null,
        article_number: it.articleNumber || null,
        length: it.length || null,
        width: it.width || null,
        thickness: it.thickness || null,
        yield_per_m2:
          typeof it.yieldPerM2 === 'number' && it.yieldPerM2 > 0 ? it.yieldPerM2 : null,
        yield_raw: it.yieldRaw || null,
        pieces_per_box: it.piecesPerBox || null,
        weight_kg: it.weightKg || null,
        warranty: it.warranty || null,
        photo_url: it.photoUrl || null,
        description: it.description || null,
        product_url: it.productUrl || null,
        last_extracted: it.lastExtracted || null,
        unit: it.unit || 'unidad',
      }));

      const { error } = await supabase.from('catalog_products').upsert(chunk);
      if (error) {
        console.warn('Supabase catalog upsert error:', error);
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

export async function deleteCloudCatalogItem(id: string): Promise<boolean> {
  if (!supabase) return false;
  try {
    const { error } = await supabase.from('catalog_products').delete().eq('id', id);
    return !error;
  } catch {
    return false;
  }
}

export async function clearCloudCatalog(): Promise<boolean> {
  if (!supabase) return false;
  try {
    const { error } = await supabase.from('catalog_products').delete().neq('id', '__never__');
    return !error;
  } catch {
    return false;
  }
}

// STORAGE HELPERS FOR COTIZADOR PHOTOS (crm-r25-docs/quote/<quoteId>/...)
export async function compressImageToBlob(file: File): Promise<{ blob: Blob; contentType: string; ext: string }> {
  const allowed = new Set(['image/jpeg', 'image/png', 'image/webp']);
  if (file.size <= 350 * 1024 && allowed.has(file.type)) {
    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    return { blob: file, contentType: file.type, ext };
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 1440;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          resolve({ blob: file, contentType: file.type || 'image/jpeg', ext: 'jpg' });
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob(
          (out) => {
            URL.revokeObjectURL(objectUrl);
            if (out) {
              resolve({ blob: out, contentType: 'image/jpeg', ext: 'jpg' });
            } else {
              resolve({ blob: file, contentType: file.type || 'image/jpeg', ext: 'jpg' });
            }
          },
          'image/jpeg',
          0.84
        );
      } catch {
        URL.revokeObjectURL(objectUrl);
        resolve({ blob: file, contentType: file.type || 'image/jpeg', ext: 'jpg' });
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve({ blob: file, contentType: file.type || 'image/jpeg', ext: 'jpg' });
    };
    img.src = objectUrl;
  });
}

export async function uploadQuotePhotoToStorage(
  quoteId: string,
  folder: string,
  file: File
): Promise<{ storagePath: string; signedUrl: string } | null> {
  if (!supabase || !quoteId) return null;
  try {
    const { blob, contentType, ext } = await compressImageToBlob(file);
    if (blob.size > 10 * 1024 * 1024) {
      throw new Error('La imagen comprimida supera los 10 MB.');
    }
    const safeBase = file.name.replace(/[^a-zA-Z0-9_.-]/g, '_').slice(-60) || 'foto';
    const uid =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const storagePath = `quote/${quoteId}/${folder}/${uid}_${safeBase}.${ext}`;

    const { error } = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(storagePath, blob, { upsert: true, contentType });

    if (error) {
      console.error('Storage upload error:', error);
      return null;
    }

    const { data: signed } = await supabase.storage
      .from(STORAGE_BUCKET)
      .createSignedUrl(storagePath, 3600);

    return {
      storagePath,
      signedUrl: signed?.signedUrl || '',
    };
  } catch (err) {
    console.error('Upload quote photo error:', err);
    return null;
  }
}

async function resolveRoomsSignedUrls(rooms: Room[]): Promise<Room[]> {
  if (!supabase || !Array.isArray(rooms) || rooms.length === 0) return rooms || [];

  const paths = new Set<string>();
  for (const r of rooms) {
    for (const p of r.photos || []) {
      if (p.storagePath) paths.add(p.storagePath);
    }
    if (r.budgetPhotos?.actual?.storagePath) paths.add(r.budgetPhotos.actual.storagePath);
    if (r.budgetPhotos?.proposal?.storagePath) paths.add(r.budgetPhotos.proposal.storagePath);
  }

  if (paths.size === 0) return rooms;

  const urlMap = new Map<string, string>();
  const pathList = Array.from(paths);
  const { data } = await supabase.storage.from(STORAGE_BUCKET).createSignedUrls(pathList, 3600);
  if (Array.isArray(data)) {
    data.forEach((item) => {
      if (item.path && item.signedUrl) {
        urlMap.set(item.path, item.signedUrl);
      }
    });
  }

  return rooms.map((r) => ({
    ...r,
    photos: (r.photos || []).map((p) => ({
      ...p,
      url: p.storagePath ? urlMap.get(p.storagePath) || p.url : p.url,
    })),
    budgetPhotos: r.budgetPhotos
      ? {
          actual: r.budgetPhotos.actual
            ? {
                ...r.budgetPhotos.actual,
                url: r.budgetPhotos.actual.storagePath
                  ? urlMap.get(r.budgetPhotos.actual.storagePath) || r.budgetPhotos.actual.url
                  : r.budgetPhotos.actual.url,
              }
            : null,
          proposal: r.budgetPhotos.proposal
            ? {
                ...r.budgetPhotos.proposal,
                url: r.budgetPhotos.proposal.storagePath
                  ? urlMap.get(r.budgetPhotos.proposal.storagePath) || r.budgetPhotos.proposal.url
                  : r.budgetPhotos.proposal.url,
              }
            : null,
        }
      : undefined,
  }));
}

function stripSignedUrlsForStorage(rooms: Room[]): Room[] {
  return (rooms || []).map((r) => ({
    ...r,
    photos: (r.photos || []).map((p) => ({
      ...p,
      // Do not persist expiring signed URLs when storagePath is present
      url: p.storagePath ? '' : p.url,
    })),
    budgetPhotos: r.budgetPhotos
      ? {
          actual: r.budgetPhotos.actual
            ? {
                ...r.budgetPhotos.actual,
                url: r.budgetPhotos.actual.storagePath ? '' : r.budgetPhotos.actual.url,
              }
            : null,
          proposal: r.budgetPhotos.proposal
            ? {
                ...r.budgetPhotos.proposal,
                url: r.budgetPhotos.proposal.storagePath ? '' : r.budgetPhotos.proposal.url,
              }
            : null,
        }
      : undefined,
  }));
}

// QUOTES SYNC (crm_quotes)
export async function fetchCloudQuotes(
  branches: Store[],
  directory: { user_id: string; full_name: string }[]
): Promise<Quote[]> {
  if (!supabase) return [];
  try {
    const { data, error } = await supabase
      .from('crm_quotes')
      .select(
        'id, folio, branch_id, opportunity_id, client_id, lead_id, seller_id, created_by, technician_id, client_name, client_phone, project_address, status, rooms, profit_margin, total_mxn, reassigned_by, created_at'
      )
      .order('created_at', { ascending: false })
      .limit(300);

    if (error || !data) return [];

    const branchMap = new Map<number, Store>();
    branches.forEach((b) => {
      if (b.branchId != null) branchMap.set(b.branchId, b);
    });
    const nameMap = new Map<string, string>();
    directory.forEach((u) => nameMap.set(u.user_id, u.full_name));

    const quotes: Quote[] = await Promise.all(
      data.map(async (q) => {
        const b = branchMap.get(q.branch_id);
        const rawRooms: Room[] = Array.isArray(q.rooms) ? q.rooms : [];
        const resolvedRooms = await resolveRoomsSignedUrls(rawRooms);
        return {
          id: q.id,
          folio: q.folio || 'Sin folio',
          branch_id: q.branch_id,
          store_id: String(q.branch_id),
          store: b?.name || `Sucursal ${q.branch_id}`,
          opportunity_id: q.opportunity_id || null,
          client_id: q.client_id || null,
          lead_id: q.lead_id || null,
          seller_id: q.seller_id || q.created_by || '',
          seller_name: nameMap.get(q.seller_id) || 'Asesor',
          created_by: q.created_by || '',
          technician_id: q.technician_id || '',
          technician_name: q.technician_id ? nameMap.get(q.technician_id) || 'Técnico asignado' : '',
          client_name: q.client_name || '',
          client_phone: q.client_phone || '',
          project_address: q.project_address || '',
          status: q.status || 'requested',
          created_at: q.created_at,
          rooms: resolvedRooms,
          profitMargin: q.profit_margin != null ? Number(q.profit_margin) : 0,
          total_mxn: q.total_mxn != null ? Number(q.total_mxn) : 0,
          reassigned_by: q.reassigned_by || undefined,
        };
      })
    );

    return quotes;
  } catch (e) {
    console.warn('Supabase crm_quotes fetch error:', e);
    return [];
  }
}

export async function saveCloudQuote(quote: Quote, currentUserId: string): Promise<Quote | null> {
  if (!supabase || !quote.id) return null;
  try {
    const branchIdNum =
      quote.branch_id ??
      (quote.store_id && /^\d+$/.test(quote.store_id) ? Number(quote.store_id) : null);

    if (branchIdNum == null) {
      throw new Error('La cotización requiere una sucursal asignada.');
    }

    const totalMxn = Math.max(0, Number(calculateQuoteTotalMXN(quote.rooms).toFixed(2)));
    const record = {
      id: quote.id,
      folio: quote.folio,
      branch_id: branchIdNum,
      opportunity_id: quote.opportunity_id || null,
      client_id: quote.client_id || null,
      lead_id: quote.lead_id || null,
      seller_id: quote.seller_id || currentUserId,
      created_by: quote.created_by || currentUserId,
      technician_id: quote.technician_id || null,
      client_name: quote.client_name || '',
      client_phone: quote.client_phone || '',
      project_address: quote.project_address || '',
      status: quote.status || 'requested',
      rooms: stripSignedUrlsForStorage(quote.rooms || []),
      profit_margin: quote.profitMargin ?? 0,
      total_mxn: totalMxn,
      reassigned_by: quote.reassigned_by || null,
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await supabase.from('crm_quotes').upsert(record).select().single();
    if (error || !data) {
      console.warn('Supabase save crm_quotes error:', error);
      return null;
    }

    return {
      ...quote,
      id: data.id,
      folio: data.folio || quote.folio,
      branch_id: data.branch_id,
      status: data.status,
      total_mxn: Number(data.total_mxn ?? totalMxn),
    };
  } catch (e) {
    console.warn('Supabase save crm_quotes fallback:', e);
    return null;
  }
}

export async function deleteCloudQuote(quoteId: string): Promise<boolean> {
  if (!supabase || !quoteId) return false;
  try {
    const { error } = await supabase.from('crm_quotes').delete().eq('id', quoteId);
    return !error;
  } catch {
    return false;
  }
}
