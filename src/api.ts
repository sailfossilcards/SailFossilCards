import type {
  ActiveDiscountInfo,
  CatalogResponse,
  FulfillmentMethod,
  ItemCondition,
  OrderReceipt,
  OwnerDashboardResponse,
  ReceiptStatus,
} from './types';

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const text = await res.text();
  let data: unknown = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      const statusLabel = res.status ? ` (HTTP ${res.status})` : '';
      const err = new Error(
        res.statusText
          ? `${res.statusText}${statusLabel}`
          : `Unexpected server response${statusLabel}.`,
      ) as Error & { status?: number };
      err.status = res.status;
      throw err;
    }
  }
  if (!res.ok) {
    const errMsg =
      typeof data === 'object' && data !== null && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed (${res.status})`;
    const err = new Error(errMsg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export async function fetchCatalog(discountToken: string | null): Promise<CatalogResponse> {
  const headers: Record<string, string> = {};
  if (discountToken) {
    headers['X-Discount-Token'] = discountToken;
  }
  const res = await fetch('/api/catalog', { headers });
  return parseJsonOrThrow<CatalogResponse>(res);
}

export async function unlockDiscountPassword(password: string): Promise<{
  discountToken: string;
  discount: ActiveDiscountInfo;
}> {
  const res = await fetch('/api/discounts/unlock', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  return parseJsonOrThrow(res);
}

export async function generateOrderReceipt(
  payload: {
    buyerName: string;
    buyerContact: string;
    fulfillmentMethod: FulfillmentMethod;
    notes: string;
    items: { itemId: string; quantity: number }[];
  },
  discountToken: string | null,
): Promise<{ receipt: OrderReceipt }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (discountToken) {
    headers['X-Discount-Token'] = discountToken;
  }
  const res = await fetch('/api/receipts', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res);
}

export async function fetchOwnerStatus(): Promise<{ configured: boolean; envManaged: boolean }> {
  const res = await fetch('/api/owner/status');
  return parseJsonOrThrow(res);
}

export async function setupOwnerPassword(password: string): Promise<{ token: string }> {
  const res = await fetch('/api/owner/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  return parseJsonOrThrow(res);
}

export async function loginOwner(password: string): Promise<{ token: string }> {
  const res = await fetch('/api/owner/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  return parseJsonOrThrow(res);
}

export async function changeOwnerPassword(
  token: string,
  currentPassword: string,
  newPassword: string,
): Promise<{ ok: boolean }> {
  const res = await fetch('/api/owner/change-password', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  return parseJsonOrThrow(res);
}

export async function fetchOwnerDashboard(token: string): Promise<OwnerDashboardResponse> {
  const res = await fetch('/api/owner/dashboard', {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJsonOrThrow(res);
}

export async function uploadProductImage(
  token: string,
  base64Data: string,
): Promise<{ imageUrl: string }> {
  const res = await fetch('/api/owner/upload-image', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ base64Data }),
  });
  return parseJsonOrThrow(res);
}

export async function updateStorefrontHeroImage(
  token: string,
  heroImageUrl: string,
): Promise<{ heroImageUrl: string }> {
  const res = await fetch('/api/owner/storefront', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ heroImageUrl }),
  });
  return parseJsonOrThrow(res);
}

export async function fetchOwnerUploads(
  token: string,
): Promise<{ images: import('./types').UploadedImageAsset[] }> {
  const res = await fetch('/api/owner/uploads', {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJsonOrThrow(res);
}

export async function fetchOwnerBackup(
  token: string,
): Promise<import('./types').OwnerBackupSnapshot> {
  const res = await fetch('/api/owner/backup', {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJsonOrThrow(res);
}

export async function createPhotoTemplate(
  token: string,
  payload: { name: string; imageUrl: string },
): Promise<{ template: import('./types').PhotoTemplate }> {
  const res = await fetch('/api/owner/photo-templates', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res);
}

export async function deletePhotoTemplate(
  token: string,
  id: string,
): Promise<{ ok: boolean }> {
  const res = await fetch(`/api/owner/photo-templates/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJsonOrThrow(res);
}

export async function restoreOwnerBackup(
  token: string,
  snapshot: {
    heroImageUrl?: string;
    items: unknown[];
    receipts?: unknown[];
    photoTemplates?: unknown[];
    mode?: 'replace' | 'merge';
  },
): Promise<{ ok: boolean; restoredItems: number; heroImageUrl: string }> {
  const res = await fetch('/api/owner/backup', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(snapshot),
  });
  return parseJsonOrThrow(res);
}

export interface InventoryItemPayload {
  title: string;
  category: string;
  sku: string;
  sellPrice: number;
  costPrice: number;
  quantity: number;
  condition: ItemCondition;
  imageUrl: string;
  description: string;
  featured: boolean;
}

export async function createInventoryItem(
  token: string,
  payload: InventoryItemPayload,
): Promise<{ item: unknown }> {
  const res = await fetch('/api/owner/inventory', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res);
}

export async function updateInventoryItem(
  token: string,
  id: string,
  payload: Partial<InventoryItemPayload>,
): Promise<{ item: unknown }> {
  const res = await fetch(`/api/owner/inventory/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res);
}

export async function deleteInventoryItem(token: string, id: string): Promise<{ ok: boolean }> {
  const res = await fetch(`/api/owner/inventory/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJsonOrThrow(res);
}

import type { DiscountRulePayload } from './types';

export async function createDiscountRule(
  token: string,
  payload: DiscountRulePayload,
): Promise<{ rule: unknown }> {
  const res = await fetch('/api/owner/discounts', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res);
}

export async function updateDiscountRule(
  token: string,
  id: string,
  payload: DiscountRulePayload,
): Promise<{ rule: unknown }> {
  const res = await fetch(`/api/owner/discounts/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res);
}

export async function toggleDiscountRule(
  token: string,
  id: string,
  active: boolean,
): Promise<{ ok: boolean; active: boolean }> {
  const res = await fetch(`/api/owner/discounts/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ active }),
  });
  return parseJsonOrThrow(res);
}

export async function deleteDiscountRule(token: string, id: string): Promise<{ ok: boolean }> {
  const res = await fetch(`/api/owner/discounts/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJsonOrThrow(res);
}

export async function updateReceiptStatus(
  token: string,
  id: string,
  status: ReceiptStatus,
  deductStock: boolean,
): Promise<{ receipt: OrderReceipt }> {
  const res = await fetch(`/api/owner/receipts/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ status, deductStock }),
  });
  return parseJsonOrThrow(res);
}
