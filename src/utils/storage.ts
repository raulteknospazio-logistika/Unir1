import { CatalogItem, Quote, Room } from '../types';

const CATALOG_KEY = 'teknospazio_catalog_cache_v3';

export function getCachedCatalog(): CatalogItem[] {
  try {
    const raw = localStorage.getItem(CATALOG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Ignore storage cache errors
  }
  return [];
}

export function saveCachedCatalog(catalog: CatalogItem[]): void {
  try {
    localStorage.setItem(CATALOG_KEY, JSON.stringify(catalog));
  } catch {
    // Ignore quota errors on optional catalog cache
  }
}

export function generateNextFolio(quotes: Quote[]): string {
  const currentYear = new Date().getFullYear();
  const prefix = `TK-${currentYear}-`;
  let maxNum = 0;
  quotes.forEach((q) => {
    if (q.folio && q.folio.startsWith(prefix)) {
      const numPart = parseInt(q.folio.replace(prefix, ''), 10);
      if (!Number.isNaN(numPart) && numPart > maxNum) {
        maxNum = numPart;
      }
    }
  });
  const nextNum = (maxNum + 1).toString().padStart(3, '0');
  return `${prefix}${nextNum}`;
}

export function formatMXN(amount: number): string {
  return (amount || 0).toLocaleString('es-MX', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatMoneyRounded(amount: number): string {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    maximumFractionDigits: 0,
  }).format(Number(amount) || 0);
}

export function createUniqueId(prefix: string): string {
  if (prefix === 'quote' && typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
}

export function createUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function calculateQuoteTotalMXN(rooms: Room[]): number {
  return (rooms || []).reduce((acc, room) => {
    const l = typeof room.length === 'number' ? room.length : 0;
    const w = typeof room.width === 'number' ? room.width : 0;
    const waste = typeof room.wastePct === 'number' ? room.wastePct : 10;
    const areaGross = l * w * (1 + waste / 100);
    const roomSum = (room.materials || []).reduce((mSum, m) => {
      const y = typeof m.yield === 'number' ? m.yield : 0;
      const p = typeof m.price === 'number' ? m.price : 0;
      const hasManualPcs = m.pieces !== '' && m.pieces !== null && m.pieces !== undefined;
      const qty = hasManualPcs
        ? typeof m.pieces === 'number'
          ? m.pieces
          : 0
        : y > 0 && areaGross > 0
        ? Math.ceil(areaGross / y)
        : 0;
      const gross = qty * p;
      const disc = Math.min(100, Math.max(0, m.discountPct || 0));
      return mSum + (gross - (gross * disc) / 100);
    }, 0);
    return acc + roomSum;
  }, 0);
}
