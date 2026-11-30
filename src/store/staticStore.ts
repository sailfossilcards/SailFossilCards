import type {
  ActiveDiscountInfo,
  CatalogResponse,
  CustomItemOverride,
  DiscountBaseScope,
  DiscountRuleOwnerView,
  DiscountRulePayload,
  FulfillmentMethod,
  ItemCondition,
  OrderReceipt,
  OwnerBackupSnapshot,
  OwnerDashboardResponse,
  PhotoTemplate,
  PrivateInventoryItem,
  PublicInventoryItem,
  ReceiptItem,
  ReceiptStatus,
  UploadedImageAsset,
} from '../types';
import {
  decryptVaultData,
  encryptVaultData,
  hashPasswordStatic,
  randomHex,
  verifyPasswordStatic,
  type EncryptedVaultPayload,
} from '../utils/cryptoClient';

export const DEFAULT_HERO_IMAGE_URL = '/assets/aistudio/Pfp_test_4f751b2c.png';
const LEGACY_HERO_IMAGE_URL = '/src/assets/images/hero_collectibles_showcase_1795421220070.jpg';

const ADMIN_DRAFT_STORAGE_KEY = 'sfc_admin_draft_v2';
const LEGACY_SNAPSHOT_KEY = 'sfc_owner_snapshot_v1';

export interface StoredCredential {
  salt: string;
  hash: string;
  iterations?: number;
  updatedAt: string;
}

export interface StoredPublicInventoryItem {
  id: string;
  sku: string;
  title: string;
  category: string;
  sellPrice: number;
  quantity: number;
  condition: ItemCondition;
  imageUrl: string;
  description: string;
  featured: boolean;
  createdAt: string;
}

export interface StoredPrivateInventoryItem extends StoredPublicInventoryItem {
  costPrice: number;
  soldCount: number;
  realizedRevenue: number;
  realizedCost: number;
}

export interface StoredDiscountRule {
  id: string;
  label: string;
  codeHint: string;
  passwordSalt: string;
  passwordHash: string;
  iterations?: number;
  active: boolean;
  baseScope?: DiscountBaseScope;
  discountType: 'percent' | 'fixed';
  discountValue: number;
  scope: 'all' | 'category' | 'custom';
  targetCategories: string[];
  customItemPrices: Record<string, number>;
  customItemOverrides?: Record<string, CustomItemOverride>;
  createdAt: string;
  usageCount: number;
}

interface EncryptedPrivateVaultContents {
  costByItemId: Record<string, number>;
  statsByItemId: Record<
    string,
    { soldCount: number; realizedRevenue: number; realizedCost: number }
  >;
  receipts: OrderReceipt[];
  photoTemplates: PhotoTemplate[];
  uploadedImages: UploadedImageAsset[];
}

export interface PublishedStoreDataFile {
  version: number;
  updatedAt: string;
  ownerCredential: StoredCredential | null;
  heroImageUrl: string;
  inventory: StoredPublicInventoryItem[];
  discountRules: StoredDiscountRule[];
  encryptedVault: EncryptedVaultPayload | null;
}

interface AdminWorkingDraft {
  updatedAt: string;
  basePublishedAt: string | null;
  dirty: boolean;
  ownerCredential: StoredCredential | null;
  heroImageUrl: string;
  inventory: StoredPrivateInventoryItem[];
  discountRules: StoredDiscountRule[];
  receipts: OrderReceipt[];
  photoTemplates: PhotoTemplate[];
  uploadedImages: UploadedImageAsset[];
}

// Held strictly in JS memory while Admin is signed in (never persisted in localStorage)
let activeAdminSession: {
  token: string;
  password: string;
  serverOwnerToken: string | null;
  draft: AdminWorkingDraft | null;
  lastFileSyncError: string | null;
} | null = null;

function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function sanitizeString(input: unknown, maxLen: number): string {
  if (typeof input !== 'string') return '';
  return input.trim().slice(0, maxLen);
}

function sanitizePositiveNumber(input: unknown, fallback = 0): number {
  const num = Number(input);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return roundCurrency(num);
}

function sanitizeInt(input: unknown, fallback = 0): number {
  const num = Math.floor(Number(input));
  if (!Number.isFinite(num) || num < 0) return fallback;
  return num;
}

export function isSafeImageUrl(url: string): boolean {
  if (!url) return false;
  if (
    url.startsWith('/assets/aistudio/') ||
    url.startsWith('/src/assets/images/') ||
    url.startsWith('data:image/png;base64,') ||
    url.startsWith('data:image/jpeg;base64,') ||
    url.startsWith('data:image/webp;base64,')
  ) {
    return !url.includes('..');
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function maskPasswordHint(password: string): string {
  if (password.length <= 2) return '••';
  if (password.length <= 4) return `${password[0]}${'•'.repeat(password.length - 1)}`;
  return `${password.slice(0, 2)}${'•'.repeat(Math.min(6, password.length - 3))}${password.slice(-1)}`;
}

function getEffectiveBaseScope(rule: StoredDiscountRule): DiscountBaseScope {
  if (rule.baseScope === 'none' || rule.baseScope === 'all' || rule.baseScope === 'category') {
    return rule.baseScope;
  }
  return rule.scope === 'custom' ? 'none' : rule.scope;
}

function getEffectiveCustomOverrides(
  rule: StoredDiscountRule,
): Record<string, CustomItemOverride> {
  if (rule.customItemOverrides && Object.keys(rule.customItemOverrides).length > 0) {
    return rule.customItemOverrides;
  }
  const migrated: Record<string, CustomItemOverride> = {};
  for (const [itemId, price] of Object.entries(rule.customItemPrices || {})) {
    if (typeof price === 'number' && Number.isFinite(price) && price >= 0) {
      migrated[itemId] = { mode: 'price', value: price };
    }
  }
  return migrated;
}

function describeDiscountRule(rule: StoredDiscountRule): string {
  const baseScope = getEffectiveBaseScope(rule);
  const overrides = getEffectiveCustomOverrides(rule);
  const overrideCount = Object.keys(overrides).length;
  const parts: string[] = [];

  if (baseScope !== 'none') {
    const valueLabel =
      rule.discountType === 'percent'
        ? `${rule.discountValue}% off`
        : `$${rule.discountValue.toFixed(2)} off`;
    if (baseScope === 'all') {
      parts.push(`${valueLabel} entire catalog`);
    } else {
      parts.push(`${valueLabel} on ${rule.targetCategories.join(', ')}`);
    }
  }

  if (overrideCount > 0) {
    parts.push(
      baseScope === 'none'
        ? `Custom pricing on ${overrideCount} item${overrideCount === 1 ? '' : 's'}`
        : `+ ${overrideCount} custom item override${overrideCount === 1 ? '' : 's'}`,
    );
  }

  return parts.join(' · ') || rule.label;
}

function getAllCategories(items: { category: string }[]): string[] {
  const base = ['Manga', 'Funko', 'Figures', 'Trading Cards'];
  const extras = new Set<string>();
  for (const item of items) {
    if (!base.some((b) => b.toLowerCase() === item.category.toLowerCase())) {
      extras.add(item.category);
    }
  }
  return [...base, ...Array.from(extras).sort((a, b) => a.localeCompare(b))];
}

function computeItemWithDiscount(
  item: StoredPublicInventoryItem,
  rule: StoredDiscountRule | null,
): PublicInventoryItem {
  let effectivePrice = item.sellPrice;
  let discountAppliedLabel: string | null = null;

  if (rule && rule.active) {
    const overrides = getEffectiveCustomOverrides(rule);
    const customOverride = overrides[item.id];

    // Priority 1: Custom per-item override always wins and never combines with group discount
    if (
      customOverride &&
      typeof customOverride.value === 'number' &&
      Number.isFinite(customOverride.value)
    ) {
      if (customOverride.mode === 'percent') {
        const pct = Math.min(99, Math.max(0, customOverride.value));
        effectivePrice = roundCurrency(Math.max(0, item.sellPrice * (1 - pct / 100)));
      } else {
        effectivePrice = roundCurrency(Math.max(0, customOverride.value));
      }
      if (effectivePrice < item.sellPrice) {
        discountAppliedLabel = rule.label;
      }
    } else {
      // Priority 2: Base/group discount if applicable
      const baseScope = getEffectiveBaseScope(rule);
      const matchesBase =
        baseScope === 'all' ||
        (baseScope === 'category' &&
          rule.targetCategories.some((c) => c.toLowerCase() === item.category.toLowerCase()));

      if (matchesBase) {
        if (rule.discountType === 'percent') {
          effectivePrice = roundCurrency(
            Math.max(0, item.sellPrice * (1 - rule.discountValue / 100)),
          );
        } else {
          effectivePrice = roundCurrency(Math.max(0, item.sellPrice - rule.discountValue));
        }
        if (effectivePrice < item.sellPrice) {
          discountAppliedLabel = rule.label;
        }
      }
    }
  }

  return {
    id: item.id,
    sku: item.sku,
    title: item.title,
    category: item.category,
    sellPrice: item.sellPrice,
    effectivePrice,
    discountAppliedLabel,
    discountSavings: roundCurrency(Math.max(0, item.sellPrice - effectivePrice)),
    quantity: item.quantity,
    condition: item.condition,
    imageUrl: item.imageUrl,
    description: item.description,
    featured: item.featured,
    createdAt: item.createdAt,
  };
}

function createEmptyPublishedData(): PublishedStoreDataFile {
  return {
    version: 2,
    updatedAt: '',
    ownerCredential: null,
    heroImageUrl: DEFAULT_HERO_IMAGE_URL,
    inventory: [],
    discountRules: [],
    encryptedVault: null,
  };
}

function normalizePublishedData(raw: unknown): PublishedStoreDataFile {
  if (!raw || typeof raw !== 'object') return createEmptyPublishedData();
  const obj = raw as Record<string, unknown>;
  const heroRaw = sanitizeString(obj.heroImageUrl, 2_500_000);
  const heroImageUrl =
    heroRaw && heroRaw !== LEGACY_HERO_IMAGE_URL && isSafeImageUrl(heroRaw)
      ? heroRaw
      : DEFAULT_HERO_IMAGE_URL;
  const inventoryRaw = Array.isArray(obj.inventory) ? obj.inventory : [];
  const rulesRaw = Array.isArray(obj.discountRules) ? obj.discountRules : [];

  const inventory: StoredPublicInventoryItem[] = [];
  for (const entry of inventoryRaw) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;
    const title = sanitizeString(item.title, 140);
    if (!title) continue;
    const imgRaw = sanitizeString(item.imageUrl, 2_500_000);
    inventory.push({
      id: sanitizeString(item.id, 64) || `item-${randomHex(4)}`,
      sku: sanitizeString(item.sku, 40) || `ITM-${randomHex(2).toUpperCase()}`,
      title,
      category: sanitizeString(item.category, 60) || 'Figures',
      sellPrice: sanitizePositiveNumber(item.sellPrice, 0),
      quantity: sanitizeInt(item.quantity, 0),
      condition: sanitizeString(item.condition, 40),
      imageUrl: imgRaw && isSafeImageUrl(imgRaw) ? imgRaw : '',
      description: sanitizeString(item.description, 600),
      featured: Boolean(item.featured),
      createdAt: sanitizeString(item.createdAt, 40) || new Date().toISOString(),
    });
  }

  const discountRules: StoredDiscountRule[] = [];
  for (const entry of rulesRaw) {
    if (!entry || typeof entry !== 'object') continue;
    const r = entry as Record<string, unknown>;
    const id = sanitizeString(r.id, 64);
    const label = sanitizeString(r.label, 80);
    const passwordSalt = sanitizeString(r.passwordSalt, 128);
    const passwordHash = sanitizeString(r.passwordHash, 256);
    if (!id || !label || !passwordSalt || !passwordHash) continue;
    discountRules.push({
      id,
      label,
      codeHint: sanitizeString(r.codeHint, 32) || '•••',
      passwordSalt,
      passwordHash,
      iterations: typeof r.iterations === 'number' ? r.iterations : 10000,
      active: Boolean(r.active),
      baseScope:
        r.baseScope === 'none' || r.baseScope === 'all' || r.baseScope === 'category'
          ? r.baseScope
          : undefined,
      discountType: r.discountType === 'fixed' ? 'fixed' : 'percent',
      discountValue: sanitizePositiveNumber(r.discountValue, 0),
      scope:
        r.scope === 'all' || r.scope === 'category' || r.scope === 'custom'
          ? r.scope
          : 'custom',
      targetCategories: Array.isArray(r.targetCategories)
        ? r.targetCategories.map((c) => sanitizeString(c, 60)).filter(Boolean)
        : [],
      customItemPrices:
        r.customItemPrices && typeof r.customItemPrices === 'object'
          ? (r.customItemPrices as Record<string, number>)
          : {},
      customItemOverrides:
        r.customItemOverrides && typeof r.customItemOverrides === 'object'
          ? (r.customItemOverrides as Record<string, CustomItemOverride>)
          : undefined,
      createdAt: sanitizeString(r.createdAt, 40) || new Date().toISOString(),
      usageCount: sanitizeInt(r.usageCount, 0),
    });
  }

  let ownerCredential: StoredCredential | null = null;
  if (obj.ownerCredential && typeof obj.ownerCredential === 'object') {
    const cred = obj.ownerCredential as Record<string, unknown>;
    const salt = sanitizeString(cred.salt, 128);
    const hash = sanitizeString(cred.hash, 256);
    if (salt && hash) {
      ownerCredential = {
        salt,
        hash,
        iterations: typeof cred.iterations === 'number' ? cred.iterations : 10000,
        updatedAt: sanitizeString(cred.updatedAt, 40) || new Date().toISOString(),
      };
    }
  }

  let encryptedVault: EncryptedVaultPayload | null = null;
  if (obj.encryptedVault && typeof obj.encryptedVault === 'object') {
    const v = obj.encryptedVault as Record<string, unknown>;
    if (
      typeof v.salt === 'string' &&
      typeof v.iv === 'string' &&
      typeof v.ciphertext === 'string'
    ) {
      encryptedVault = {
        version: 1,
        salt: v.salt,
        iv: v.iv,
        ciphertext: v.ciphertext,
      };
    }
  }

  return {
    version: typeof obj.version === 'number' ? obj.version : 2,
    updatedAt: sanitizeString(obj.updatedAt, 40),
    ownerCredential,
    heroImageUrl,
    inventory,
    discountRules,
    encryptedVault,
  };
}

let cachedPublishedFetch: { data: PublishedStoreDataFile; fetchedAt: number } | null = null;

export async function loadPublishedStoreData(forceRefresh = false): Promise<PublishedStoreDataFile> {
  if (!forceRefresh && cachedPublishedFetch && Date.now() - cachedPublishedFetch.fetchedAt < 3000) {
    return cachedPublishedFetch.data;
  }

  const base = import.meta.env?.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const candidateUrls = Array.from(
    new Set([`${normalizedBase}store-data.json`, './store-data.json', '/store-data.json']),
  );

  for (const url of candidateUrls) {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) continue;
      const contentType = res.headers.get('content-type') || '';
      const text = await res.text();
      if (!text || text.trimStart().startsWith('<')) continue;
      if (contentType && !contentType.includes('json') && !text.trimStart().startsWith('{')) {
        continue;
      }
      const parsed = JSON.parse(text);
      const normalized = normalizePublishedData(parsed);
      cachedPublishedFetch = { data: normalized, fetchedAt: Date.now() };
      return normalized;
    } catch {
      // Never throw user-facing fetch errors on static storefront
    }
  }

  const empty = createEmptyPublishedData();
  cachedPublishedFetch = { data: empty, fetchedAt: Date.now() };
  return empty;
}

function readLocalAdminDraft(): AdminWorkingDraft | null {
  try {
    const raw = localStorage.getItem(ADMIN_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AdminWorkingDraft;
    if (!parsed || !Array.isArray(parsed.inventory)) return null;
    if (parsed.heroImageUrl === LEGACY_HERO_IMAGE_URL) {
      parsed.heroImageUrl = DEFAULT_HERO_IMAGE_URL;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeLocalAdminDraft(draft: AdminWorkingDraft): void {
  try {
    localStorage.setItem(ADMIN_DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // If base64 uploadedImages push localStorage past 5MB quota, persist core inventory/rules/templates without the upload cache
    try {
      const compact: AdminWorkingDraft = { ...draft, uploadedImages: [] };
      localStorage.setItem(ADMIN_DRAFT_STORAGE_KEY, JSON.stringify(compact));
    } catch {
      // ignore storage quota errors gracefully — activeAdminSession.draft remains authoritative in memory
    }
  }
}

function clearLocalAdminDraft(): void {
  try {
    localStorage.removeItem(ADMIN_DRAFT_STORAGE_KEY);
  } catch {
    // ignore
  }
}

function readLegacySnapshot(): OwnerBackupSnapshot | null {
  try {
    const raw = localStorage.getItem(LEGACY_SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as OwnerBackupSnapshot;
    if (!parsed || !Array.isArray(parsed.items)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function assertAdminSession(token: string): {
  token: string;
  password: string;
  serverOwnerToken: string | null;
  draft: AdminWorkingDraft | null;
  lastFileSyncError: string | null;
} {
  if (!activeAdminSession || activeAdminSession.token !== token) {
    const err = new Error('Session expired or invalid. Please sign in again.') as Error & {
      status?: number;
    };
    err.status = 401;
    throw err;
  }
  return activeAdminSession;
}

async function tryLoginServerOwner(
  password: string,
): Promise<{ token: string | null; isServerAvailable: boolean; error?: string }> {
  try {
    const res = await fetch('/api/owner/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('json')) {
      return { token: null, isServerAvailable: false };
    }
    const data = (await res.json()) as { token?: unknown; error?: unknown };
    if (!res.ok) {
      return {
        token: null,
        isServerAvailable: true,
        error: typeof data?.error === 'string' ? data.error : `Login failed (${res.status})`,
      };
    }
    return {
      token: typeof data?.token === 'string' && data.token.length > 0 ? data.token : null,
      isServerAvailable: true,
    };
  } catch {
    return { token: null, isServerAvailable: false };
  }
}

async function hydrateDraftFromPublished(
  published: PublishedStoreDataFile,
  password: string,
): Promise<AdminWorkingDraft> {
  let costByItemId: Record<string, number> = {};
  let statsByItemId: Record<
    string,
    { soldCount: number; realizedRevenue: number; realizedCost: number }
  > = {};
  let receipts: OrderReceipt[] = [];
  let photoTemplates: PhotoTemplate[] = [];
  let uploadedImages: UploadedImageAsset[] = [];

  if (published.encryptedVault) {
    try {
      const decrypted = await decryptVaultData<EncryptedPrivateVaultContents>(
        password,
        published.encryptedVault,
      );
      costByItemId = decrypted.costByItemId || {};
      statsByItemId = decrypted.statsByItemId || {};
      receipts = Array.isArray(decrypted.receipts) ? decrypted.receipts : [];
      photoTemplates = Array.isArray(decrypted.photoTemplates) ? decrypted.photoTemplates : [];
      uploadedImages = Array.isArray(decrypted.uploadedImages) ? decrypted.uploadedImages : [];
    } catch {
      // If vault couldn't be decrypted (e.g. password changed separately), fall back cleanly
    }
  }

  const inventory: StoredPrivateInventoryItem[] = published.inventory.map((pub) => {
    const stats = statsByItemId[pub.id] ?? { soldCount: 0, realizedRevenue: 0, realizedCost: 0 };
    return {
      ...pub,
      costPrice: typeof costByItemId[pub.id] === 'number' ? costByItemId[pub.id] : 0,
      soldCount: stats.soldCount,
      realizedRevenue: stats.realizedRevenue,
      realizedCost: stats.realizedCost,
    };
  });

  // If published store-data.json is blank and user has an earlier legacy local backup, carry it forward
  const publishedIsBlank =
    inventory.length === 0 &&
    receipts.length === 0 &&
    photoTemplates.length === 0 &&
    published.heroImageUrl === DEFAULT_HERO_IMAGE_URL;

  let dirty = false;
  if (publishedIsBlank) {
    const legacy = readLegacySnapshot();
    if (
      legacy &&
      !legacy.explicitlyEmpty &&
      (legacy.items.length > 0 ||
        legacy.receipts.length > 0 ||
        (legacy.photoTemplates?.length ?? 0) > 0 ||
        (legacy.heroImageUrl && legacy.heroImageUrl !== DEFAULT_HERO_IMAGE_URL))
    ) {
      dirty = true;
      for (const item of legacy.items) {
        inventory.push({
          id: item.id,
          sku: item.sku,
          title: item.title,
          category: item.category,
          sellPrice: item.sellPrice,
          costPrice: item.costPrice ?? 0,
          quantity: item.quantity,
          condition: item.condition ?? '',
          imageUrl: isSafeImageUrl(item.imageUrl) ? item.imageUrl : '',
          description: item.description ?? '',
          featured: Boolean(item.featured),
          createdAt: item.createdAt || new Date().toISOString(),
          soldCount: item.soldCount ?? 0,
          realizedRevenue: item.realizedRevenue ?? 0,
          realizedCost: item.realizedCost ?? 0,
        });
      }
      receipts = legacy.receipts || [];
      photoTemplates = legacy.photoTemplates || [];
      if (legacy.heroImageUrl && isSafeImageUrl(legacy.heroImageUrl)) {
        published = { ...published, heroImageUrl: legacy.heroImageUrl };
      }
    }
  }

  return {
    updatedAt: published.updatedAt || new Date().toISOString(),
    basePublishedAt: published.updatedAt || null,
    dirty,
    ownerCredential: published.ownerCredential,
    heroImageUrl: published.heroImageUrl || DEFAULT_HERO_IMAGE_URL,
    inventory,
    discountRules: published.discountRules,
    receipts,
    photoTemplates,
    uploadedImages,
  };
}

async function getWorkingDraft(token: string): Promise<AdminWorkingDraft> {
  const session = assertAdminSession(token);
  if (session.draft) {
    return session.draft;
  }

  const published = await loadPublishedStoreData();
  const existing = readLocalAdminDraft();

  if (existing) {
    // If a newer store-data.json was deployed since our draft was saved and draft has no unsaved edits,
    // adopt the newly deployed store-data.json automatically.
    const publishedTime = published.updatedAt ? Date.parse(published.updatedAt) || 0 : 0;
    const draftBaseTime = existing.basePublishedAt ? Date.parse(existing.basePublishedAt) || 0 : 0;
    if (!existing.dirty && publishedTime > draftBaseTime) {
      const fresh = await hydrateDraftFromPublished(published, session.password);
      session.draft = fresh;
      writeLocalAdminDraft(fresh);
      return fresh;
    }
    session.draft = existing;
    return existing;
  }

  const hydrated = await hydrateDraftFromPublished(published, session.password);
  session.draft = hydrated;
  writeLocalAdminDraft(hydrated);
  return hydrated;
}

function saveWorkingDraft(draft: AdminWorkingDraft, markDirty = true): AdminWorkingDraft {
  const next: AdminWorkingDraft = {
    ...draft,
    updatedAt: new Date().toISOString(),
    dirty: markDirty ? true : draft.dirty,
  };
  if (activeAdminSession) {
    activeAdminSession.draft = next;
  }
  writeLocalAdminDraft(next);
  return next;
}

export async function fetchCatalogStatic(discountToken: string | null): Promise<CatalogResponse> {
  const published = await loadPublishedStoreData();
  const localDraft = activeAdminSession ? activeAdminSession.draft ?? readLocalAdminDraft() : null;

  const sourceInventory: StoredPublicInventoryItem[] = localDraft
    ? localDraft.inventory
    : published.inventory;
  const sourceRules: StoredDiscountRule[] = localDraft
    ? localDraft.discountRules
    : published.discountRules;
  const heroImageUrl = localDraft
    ? localDraft.heroImageUrl || DEFAULT_HERO_IMAGE_URL
    : published.heroImageUrl || DEFAULT_HERO_IMAGE_URL;

  const activeRule = discountToken
    ? sourceRules.find((r) => r.id === discountToken && r.active) ?? null
    : null;

  const publicItems = sourceInventory.map((item) => computeItemWithDiscount(item, activeRule));
  const totalRetailValue = roundCurrency(
    publicItems.reduce((sum, item) => sum + item.sellPrice * item.quantity, 0),
  );
  const totalUnits = publicItems.reduce((sum, item) => sum + item.quantity, 0);

  let activeDiscount: ActiveDiscountInfo | null = null;
  if (activeRule) {
    const matchedCount = publicItems.filter((i) => i.discountAppliedLabel !== null).length;
    activeDiscount = {
      id: activeRule.id,
      label: activeRule.label,
      summary: describeDiscountRule(activeRule),
      matchedCount,
    };
  }

  return {
    items: publicItems,
    categories: getAllCategories(sourceInventory),
    totalRetailValue,
    totalUnits,
    activeDiscount,
    heroImageUrl,
  };
}

export async function unlockDiscountPasswordStatic(password: string): Promise<{
  discountToken: string;
  discount: ActiveDiscountInfo;
}> {
  const clean = sanitizeString(password, 128);
  if (!clean) {
    throw new Error('Please enter a discount password.');
  }

  const published = await loadPublishedStoreData();
  const localDraft = activeAdminSession ? activeAdminSession.draft ?? readLocalAdminDraft() : null;
  const rules = localDraft ? localDraft.discountRules : published.discountRules;
  const items = localDraft ? localDraft.inventory : published.inventory;

  const matchedRule = rules.find(
    (rule) =>
      rule.active &&
      verifyPasswordStatic(clean, rule.passwordSalt, rule.passwordHash, rule.iterations ?? 10000),
  );

  if (!matchedRule) {
    throw new Error('Invalid or inactive discount password.');
  }

  const matchedCount = items
    .map((item) => computeItemWithDiscount(item, matchedRule))
    .filter((i) => i.discountAppliedLabel !== null).length;

  return {
    discountToken: matchedRule.id,
    discount: {
      id: matchedRule.id,
      label: matchedRule.label,
      summary: describeDiscountRule(matchedRule),
      matchedCount,
    },
  };
}

export async function generateOrderReceiptStatic(
  payload: {
    buyerName: string;
    buyerContact: string;
    fulfillmentMethod: FulfillmentMethod;
    notes: string;
    items: { itemId: string; quantity: number }[];
  },
  discountToken: string | null,
): Promise<{ receipt: OrderReceipt }> {
  const published = await loadPublishedStoreData();
  const localDraft = activeAdminSession ? activeAdminSession.draft ?? readLocalAdminDraft() : null;
  const sourceInventory = localDraft ? localDraft.inventory : published.inventory;
  const sourceRules = localDraft ? localDraft.discountRules : published.discountRules;

  const activeRule = discountToken
    ? sourceRules.find((r) => r.id === discountToken && r.active) ?? null
    : null;

  const receiptItems: ReceiptItem[] = [];
  const requestedTotalsById = new Map<string, number>();

  for (const entry of payload.items || []) {
    const itemId = sanitizeString(entry.itemId, 64);
    const qty = sanitizeInt(entry.quantity, 0);
    if (!itemId || qty <= 0) {
      throw new Error('Invalid cart item quantity.');
    }
    requestedTotalsById.set(itemId, (requestedTotalsById.get(itemId) ?? 0) + qty);
  }

  if (requestedTotalsById.size === 0) {
    throw new Error('Your cart is empty.');
  }

  for (const [itemId, qty] of requestedTotalsById.entries()) {
    const inv = sourceInventory.find((i) => i.id === itemId);
    if (!inv) {
      throw new Error('One or more items in your cart are no longer available.');
    }
    if (inv.quantity < qty) {
      throw new Error(`Only ${inv.quantity} unit(s) of "${inv.title}" remain in stock.`);
    }
    const priced = computeItemWithDiscount(inv, activeRule);
    const lineTotal = roundCurrency(priced.effectivePrice * qty);
    const lineSavings = roundCurrency((priced.sellPrice - priced.effectivePrice) * qty);
    receiptItems.push({
      itemId: inv.id,
      sku: inv.sku,
      title: inv.title,
      category: inv.category,
      condition: inv.condition,
      quantity: qty,
      unitRegularPrice: priced.sellPrice,
      unitFinalPrice: priced.effectivePrice,
      lineTotal,
      lineSavings,
    });
  }

  const regularSubtotal = roundCurrency(
    receiptItems.reduce((sum, line) => sum + line.unitRegularPrice * line.quantity, 0),
  );
  const discountSavings = roundCurrency(
    receiptItems.reduce((sum, line) => sum + line.lineSavings, 0),
  );
  const totalAmount = roundCurrency(
    receiptItems.reduce((sum, line) => sum + line.lineTotal, 0),
  );

  const usedDiscount = discountSavings > 0 && activeRule ? activeRule : null;

  const receipt: OrderReceipt = {
    id: `RCP-${randomHex(3).toUpperCase()}`,
    createdAt: new Date().toISOString(),
    buyerName: sanitizeString(payload.buyerName, 80) || 'Walk-In Collector',
    buyerContact: sanitizeString(payload.buyerContact, 120),
    fulfillmentMethod:
      payload.fulfillmentMethod === 'Shipping Inquiry' ? 'Shipping Inquiry' : 'Local Pickup',
    notes: sanitizeString(payload.notes, 500),
    discountLabel: usedDiscount ? usedDiscount.label : null,
    items: receiptItems,
    regularSubtotal,
    discountSavings,
    totalAmount,
    status: 'Pending',
  };

  if (localDraft) {
    if (usedDiscount) {
      const rule = localDraft.discountRules.find((r) => r.id === usedDiscount.id);
      if (rule) rule.usageCount += 1;
    }
    localDraft.receipts.unshift(receipt);
    saveWorkingDraft(localDraft, true);
  }

  return { receipt };
}

export async function fetchOwnerStatusStatic(): Promise<{
  configured: boolean;
  envManaged: boolean;
}> {
  const published = await loadPublishedStoreData(true);
  const localDraft = readLocalAdminDraft();
  const cred = localDraft?.ownerCredential ?? published.ownerCredential;
  return {
    configured: cred !== null,
    envManaged: false,
  };
}

export async function setupOwnerPasswordStatic(password: string): Promise<{ token: string }> {
  const clean = sanitizeString(password, 128);
  if (clean.length < 6) {
    throw new Error('Owner password must be at least 6 characters.');
  }
  const published = await loadPublishedStoreData(true);
  const existingDraft = readLocalAdminDraft();
  if (published.ownerCredential || existingDraft?.ownerCredential) {
    throw new Error('Admin password is already configured.');
  }

  const cred = hashPasswordStatic(clean);
  const ownerCredential: StoredCredential = {
    salt: cred.salt,
    hash: cred.hash,
    iterations: cred.iterations,
    updatedAt: new Date().toISOString(),
  };

  const token = `adm-${randomHex(24)}`;
  const serverLogin = await tryLoginServerOwner(clean);
  activeAdminSession = {
    token,
    password: clean,
    serverOwnerToken: serverLogin.token,
    draft: null,
    lastFileSyncError: serverLogin.error ?? null,
  };

  const draft = await hydrateDraftFromPublished(published, clean);
  draft.ownerCredential = ownerCredential;
  const saved = saveWorkingDraft(draft, true);
  await syncToSiteFileStatic(token, saved);
  return { token };
}

export async function loginOwnerStatic(password: string): Promise<{ token: string }> {
  const clean = sanitizeString(password, 128);
  if (!clean) {
    throw new Error('Password is required.');
  }

  const published = await loadPublishedStoreData(true);
  const existingDraft = readLocalAdminDraft();
  const cred = existingDraft?.ownerCredential ?? published.ownerCredential;

  if (!cred) {
    throw new Error('Admin access has not been set up yet.');
  }

  const ok = verifyPasswordStatic(clean, cred.salt, cred.hash, cred.iterations ?? 10000);
  if (!ok) {
    throw new Error('Incorrect admin password.');
  }

  const token = `adm-${randomHex(24)}`;
  const serverLogin = await tryLoginServerOwner(clean);
  activeAdminSession = {
    token,
    password: clean,
    serverOwnerToken: serverLogin.token,
    draft: null,
    lastFileSyncError: serverLogin.error ?? null,
  };

  // Ensure draft is hydrated if none exists yet or if published store-data.json is newer and draft isn't dirty
  if (!existingDraft) {
    const hydrated = await hydrateDraftFromPublished(published, clean);
    activeAdminSession.draft = hydrated;
    writeLocalAdminDraft(hydrated);
  } else {
    const publishedTime = published.updatedAt ? Date.parse(published.updatedAt) || 0 : 0;
    const draftBaseTime = existingDraft.basePublishedAt
      ? Date.parse(existingDraft.basePublishedAt) || 0
      : 0;
    if (!existingDraft.dirty && publishedTime > draftBaseTime) {
      const hydrated = await hydrateDraftFromPublished(published, clean);
      activeAdminSession.draft = hydrated;
      writeLocalAdminDraft(hydrated);
    } else {
      activeAdminSession.draft = existingDraft;
    }
  }

  return { token };
}

export function logoutOwnerStatic(): void {
  activeAdminSession = null;
}

export async function changeOwnerPasswordStatic(
  token: string,
  currentPassword: string,
  newPassword: string,
): Promise<{ ok: boolean }> {
  const draft = await getWorkingDraft(token);
  const cred = draft.ownerCredential;
  if (
    !cred ||
    !verifyPasswordStatic(currentPassword, cred.salt, cred.hash, cred.iterations ?? 10000)
  ) {
    throw new Error('Current password is incorrect.');
  }
  const cleanNew = sanitizeString(newPassword, 128);
  if (cleanNew.length < 6) {
    throw new Error('New password must be at least 6 characters.');
  }

  const nextCred = hashPasswordStatic(cleanNew);
  draft.ownerCredential = {
    salt: nextCred.salt,
    hash: nextCred.hash,
    iterations: nextCred.iterations,
    updatedAt: new Date().toISOString(),
  };
  const saved = saveWorkingDraft(draft, true);
  if (activeAdminSession) {
    activeAdminSession.password = cleanNew;
  }
  await syncToSiteFileStatic(token, saved);
  if (activeAdminSession) {
    const refreshed = await tryLoginServerOwner(cleanNew);
    if (refreshed.token) {
      activeAdminSession.serverOwnerToken = refreshed.token;
    }
  }
  return { ok: true };
}

export async function fetchOwnerDashboardStatic(token: string): Promise<OwnerDashboardResponse> {
  const session = assertAdminSession(token);
  const draft = await getWorkingDraft(token);
  const published = await loadPublishedStoreData(true);

  const items: PrivateInventoryItem[] = draft.inventory.map((item) => ({
    ...computeItemWithDiscount(item, null),
    costPrice: item.costPrice,
    soldCount: item.soldCount,
    realizedRevenue: item.realizedRevenue,
    realizedCost: item.realizedCost,
  }));

  const totalRetailValue = roundCurrency(
    items.reduce((sum, i) => sum + i.sellPrice * i.quantity, 0),
  );
  const totalCostBasis = roundCurrency(
    items.reduce((sum, i) => sum + i.costPrice * i.quantity, 0),
  );
  const totalProjectedProfit = roundCurrency(totalRetailValue - totalCostBasis);
  const overallMarginPercent =
    totalRetailValue > 0 ? roundCurrency((totalProjectedProfit / totalRetailValue) * 100) : 0;
  const totalUnits = items.reduce((sum, i) => sum + i.quantity, 0);

  const realizedRevenue = roundCurrency(items.reduce((sum, i) => sum + i.realizedRevenue, 0));
  const realizedCost = roundCurrency(items.reduce((sum, i) => sum + i.realizedCost, 0));
  const realizedProfit = roundCurrency(realizedRevenue - realizedCost);

  const discountRules: DiscountRuleOwnerView[] = draft.discountRules.map((rule) => ({
    id: rule.id,
    label: rule.label,
    codeHint: rule.codeHint,
    active: rule.active,
    baseScope: getEffectiveBaseScope(rule),
    discountType: rule.discountType,
    discountValue: rule.discountValue,
    scope: rule.scope,
    targetCategories: rule.targetCategories,
    customItemPrices: rule.customItemPrices,
    customItemOverrides: getEffectiveCustomOverrides(rule),
    createdAt: rule.createdAt,
    usageCount: rule.usageCount,
  }));

  return {
    items,
    categories: getAllCategories(draft.inventory),
    summary: {
      totalRetailValue,
      totalCostBasis,
      totalProjectedProfit,
      overallMarginPercent,
      totalUnits,
      uniqueSkus: items.length,
      realizedRevenue,
      realizedCost,
      realizedProfit,
    },
    discountRules,
    receipts: draft.receipts,
    envManaged: false,
    heroImageUrl: draft.heroImageUrl || DEFAULT_HERO_IMAGE_URL,
    photoTemplates: draft.photoTemplates,
    hasUnpublishedChanges: draft.dirty,
    publishedUpdatedAt: published.updatedAt || null,
    publishedItemCount: published.inventory.length,
    fileSyncAvailable: Boolean(session.serverOwnerToken),
    lastFileSyncError: session.lastFileSyncError,
  };
}

export async function fetchOwnerUploadsStatic(
  token: string,
): Promise<{ images: UploadedImageAsset[] }> {
  const draft = await getWorkingDraft(token);
  return { images: draft.uploadedImages || [] };
}

export async function recordUploadedImageStatic(token: string, dataUrl: string): Promise<string> {
  const draft = await getWorkingDraft(token);
  if (!isSafeImageUrl(dataUrl)) {
    throw new Error('Invalid image format.');
  }
  const existing = draft.uploadedImages || [];
  if (!existing.some((img) => img.url === dataUrl)) {
    existing.unshift({
      filename: `photo-${existing.length + 1}.jpg`,
      url: dataUrl,
      uploadedAt: new Date().toISOString(),
    });
    draft.uploadedImages = existing.slice(0, 40);
    saveWorkingDraft(draft, true);
  }
  return dataUrl;
}

export async function updateStorefrontHeroImageStatic(
  token: string,
  heroImageUrl: string,
): Promise<{ heroImageUrl: string }> {
  const draft = await getWorkingDraft(token);
  const nextUrl = sanitizeString(heroImageUrl, 2_500_000) || DEFAULT_HERO_IMAGE_URL;
  if (!isSafeImageUrl(nextUrl)) {
    throw new Error('Hero image must be an uploaded photo or valid https:// URL.');
  }
  draft.heroImageUrl = nextUrl;
  const saved = saveWorkingDraft(draft, true);
  await syncToSiteFileStatic(token, saved);
  return { heroImageUrl: nextUrl };
}

export async function createPhotoTemplateStatic(
  token: string,
  payload: { name: string; imageUrl: string },
): Promise<{ template: PhotoTemplate }> {
  const draft = await getWorkingDraft(token);
  const name = sanitizeString(payload.name, 80);
  const imageUrl = sanitizeString(payload.imageUrl, 2_500_000);
  if (!name) throw new Error('Template name is required.');
  if (!imageUrl || !isSafeImageUrl(imageUrl)) {
    throw new Error('Upload a photo or enter a valid image URL for the template.');
  }
  const created: PhotoTemplate = {
    id: `tpl-${randomHex(4)}`,
    name,
    imageUrl,
    createdAt: new Date().toISOString(),
  };
  draft.photoTemplates.unshift(created);
  const saved = saveWorkingDraft(draft, true);
  await syncToSiteFileStatic(token, saved);
  return { template: created };
}

export async function deletePhotoTemplateStatic(
  token: string,
  id: string,
): Promise<{ ok: boolean }> {
  const draft = await getWorkingDraft(token);
  const idx = draft.photoTemplates.findIndex((t) => t.id === id);
  if (idx === -1) throw new Error('Photo template not found.');
  draft.photoTemplates.splice(idx, 1);
  const saved = saveWorkingDraft(draft, true);
  await syncToSiteFileStatic(token, saved);
  return { ok: true };
}

export async function createInventoryItemStatic(
  token: string,
  payload: {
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
  },
): Promise<{ item: StoredPrivateInventoryItem }> {
  const draft = await getWorkingDraft(token);
  const title = sanitizeString(payload.title, 140);
  const category = sanitizeString(payload.category, 60) || 'Figures';
  const skuInput = sanitizeString(payload.sku, 40);
  const sellPrice = sanitizePositiveNumber(payload.sellPrice, -1);
  const costPrice = sanitizePositiveNumber(payload.costPrice, -1);
  const quantity = sanitizeInt(payload.quantity, -1);
  const condition = sanitizeString(payload.condition, 40);
  const imageUrlInput = sanitizeString(payload.imageUrl, 2_500_000);
  const description = sanitizeString(payload.description, 600);
  const featured = Boolean(payload.featured);

  if (!title) throw new Error('Item title is required.');
  if (sellPrice < 0 || costPrice < 0) {
    throw new Error('Sell price and amount paid must be valid non-negative numbers.');
  }
  if (quantity < 0) throw new Error('Quantity must be 0 or greater.');
  if (imageUrlInput && !isSafeImageUrl(imageUrlInput)) {
    throw new Error('Image URL must be an uploaded photo or valid https:// URL.');
  }

  const sku =
    skuInput ||
    `${category.slice(0, 3).toUpperCase().replace(/[^A-Z0-9]/g, 'X')}-${randomHex(2).toUpperCase()}`;

  const created: StoredPrivateInventoryItem = {
    id: `item-${randomHex(4)}`,
    sku,
    title,
    category,
    sellPrice,
    costPrice,
    quantity,
    condition,
    imageUrl: imageUrlInput,
    description,
    featured,
    createdAt: new Date().toISOString(),
    soldCount: 0,
    realizedRevenue: 0,
    realizedCost: 0,
  };

  draft.inventory.unshift(created);
  const saved = saveWorkingDraft(draft, true);
  await syncToSiteFileStatic(token, saved);
  return { item: created };
}

export async function updateInventoryItemStatic(
  token: string,
  id: string,
  payload: Partial<{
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
  }>,
): Promise<{ item: StoredPrivateInventoryItem }> {
  const draft = await getWorkingDraft(token);
  const existing = draft.inventory.find((i) => i.id === id);
  if (!existing) throw new Error('Inventory item not found.');

  if (payload.title !== undefined) {
    const t = sanitizeString(payload.title, 140);
    if (!t) throw new Error('Item title cannot be empty.');
    existing.title = t;
  }
  if (payload.category !== undefined) {
    const c = sanitizeString(payload.category, 60);
    if (c) existing.category = c;
  }
  if (payload.sku !== undefined) {
    const s = sanitizeString(payload.sku, 40);
    if (s) existing.sku = s;
  }
  if (payload.sellPrice !== undefined) {
    const v = sanitizePositiveNumber(payload.sellPrice, -1);
    if (v < 0) throw new Error('Sell price must be non-negative.');
    existing.sellPrice = v;
  }
  if (payload.costPrice !== undefined) {
    const v = sanitizePositiveNumber(payload.costPrice, -1);
    if (v < 0) throw new Error('Cost paid must be non-negative.');
    existing.costPrice = v;
  }
  if (payload.quantity !== undefined) {
    const q = sanitizeInt(payload.quantity, -1);
    if (q < 0) throw new Error('Quantity must be 0 or greater.');
    existing.quantity = q;
  }
  if (payload.condition !== undefined) {
    existing.condition = sanitizeString(payload.condition, 40);
  }
  if (payload.description !== undefined) {
    existing.description = sanitizeString(payload.description, 600);
  }
  if (payload.featured !== undefined) {
    existing.featured = Boolean(payload.featured);
  }
  if (payload.imageUrl !== undefined) {
    const url = sanitizeString(payload.imageUrl, 2_500_000);
    if (url && !isSafeImageUrl(url)) {
      throw new Error('Image URL must be an uploaded photo or valid https:// URL.');
    }
    existing.imageUrl = url;
  }

  const saved = saveWorkingDraft(draft, true);
  await syncToSiteFileStatic(token, saved);
  return { item: existing };
}

export async function deleteInventoryItemStatic(
  token: string,
  id: string,
): Promise<{ ok: boolean }> {
  const draft = await getWorkingDraft(token);
  const idx = draft.inventory.findIndex((i) => i.id === id);
  if (idx === -1) throw new Error('Inventory item not found.');
  draft.inventory.splice(idx, 1);

  for (const rule of draft.discountRules) {
    if (id in rule.customItemPrices) delete rule.customItemPrices[id];
    if (rule.customItemOverrides && id in rule.customItemOverrides) {
      delete rule.customItemOverrides[id];
    }
  }

  const saved = saveWorkingDraft(draft, true);
  await syncToSiteFileStatic(token, saved);
  return { ok: true };
}

function validateAndBuildDiscountFieldsStatic(
  draft: AdminWorkingDraft,
  payload: DiscountRulePayload,
  requirePassword: boolean,
  excludeRuleId?: string,
) {
  const label = sanitizeString(payload.label, 80);
  const password = sanitizeString(payload.password, 128);
  const baseScope: DiscountBaseScope =
    payload.baseScope === 'all' || payload.baseScope === 'category' ? payload.baseScope : 'none';
  const discountType: 'percent' | 'fixed' = payload.discountType === 'fixed' ? 'fixed' : 'percent';
  const discountValue = sanitizePositiveNumber(payload.discountValue, 0);

  if (!label) throw new Error('Discount label is required.');
  if (requirePassword && password.length < 3) {
    throw new Error('Discount password must be at least 3 characters.');
  }
  if (!requirePassword && password.length > 0 && password.length < 3) {
    throw new Error('New discount password must be at least 3 characters.');
  }

  if (password.length > 0) {
    const duplicate = draft.discountRules.some(
      (r) =>
        r.id !== excludeRuleId &&
        verifyPasswordStatic(password, r.passwordSalt, r.passwordHash, r.iterations ?? 10000),
    );
    if (duplicate) {
      throw new Error('Another discount rule already uses that password.');
    }
  }

  const targetCategories: string[] = [];
  if (baseScope === 'category') {
    for (const c of payload.targetCategories || []) {
      const clean = sanitizeString(c, 60);
      if (clean) targetCategories.push(clean);
    }
    if (targetCategories.length === 0) {
      throw new Error('Select at least one product type for the category discount.');
    }
  }

  if (baseScope !== 'none') {
    if (discountType === 'percent' && (discountValue <= 0 || discountValue > 95)) {
      throw new Error('Percentage discount must be between 1% and 95%.');
    }
    if (discountType === 'fixed' && discountValue <= 0) {
      throw new Error('Fixed dollar discount must be greater than $0.');
    }
  }

  const customItemOverrides: Record<string, CustomItemOverride> = {};
  const customItemPrices: Record<string, number> = {};

  for (const [itemId, entry] of Object.entries(payload.customItemOverrides || {})) {
    const inv = draft.inventory.find((i) => i.id === itemId);
    if (!inv || !entry) continue;
    const mode: 'price' | 'percent' = entry.mode === 'percent' ? 'percent' : 'price';
    const val = sanitizePositiveNumber(entry.value, -1);
    if (mode === 'percent') {
      if (val > 0 && val <= 99) {
        customItemOverrides[itemId] = { mode: 'percent', value: val };
        customItemPrices[itemId] = roundCurrency(Math.max(0, inv.sellPrice * (1 - val / 100)));
      }
    } else if (val >= 0 && val < inv.sellPrice) {
      customItemOverrides[itemId] = { mode: 'price', value: val };
      customItemPrices[itemId] = val;
    }
  }

  if (baseScope === 'none' && Object.keys(customItemOverrides).length === 0) {
    throw new Error('Configure a store/category discount or select at least one custom item override.');
  }

  return {
    label,
    password,
    baseScope,
    scope: (baseScope === 'none' ? 'custom' : baseScope) as 'all' | 'category' | 'custom',
    discountType,
    discountValue: baseScope === 'none' ? 0 : discountValue,
    targetCategories,
    customItemOverrides,
    customItemPrices,
  };
}

export async function createDiscountRuleStatic(
  token: string,
  payload: DiscountRulePayload,
): Promise<{ rule: DiscountRuleOwnerView }> {
  const draft = await getWorkingDraft(token);
  const parsed = validateAndBuildDiscountFieldsStatic(draft, payload, true);
  const hashed = hashPasswordStatic(parsed.password);

  const created: StoredDiscountRule = {
    id: `disc-${randomHex(4)}`,
    label: parsed.label,
    codeHint: maskPasswordHint(parsed.password),
    passwordSalt: hashed.salt,
    passwordHash: hashed.hash,
    iterations: hashed.iterations,
    active: true,
    baseScope: parsed.baseScope,
    discountType: parsed.discountType,
    discountValue: parsed.discountValue,
    scope: parsed.scope,
    targetCategories: parsed.targetCategories,
    customItemPrices: parsed.customItemPrices,
    customItemOverrides: parsed.customItemOverrides,
    createdAt: new Date().toISOString(),
    usageCount: 0,
  };

  draft.discountRules.unshift(created);
  const saved = saveWorkingDraft(draft, true);
  await syncToSiteFileStatic(token, saved);
  return { rule: created as unknown as DiscountRuleOwnerView };
}

export async function updateDiscountRuleStatic(
  token: string,
  id: string,
  payload: DiscountRulePayload,
): Promise<{ rule: DiscountRuleOwnerView }> {
  const draft = await getWorkingDraft(token);
  const rule = draft.discountRules.find((r) => r.id === id);
  if (!rule) throw new Error('Discount rule not found.');

  const parsed = validateAndBuildDiscountFieldsStatic(draft, payload, false, id);
  rule.label = parsed.label;
  rule.baseScope = parsed.baseScope;
  rule.scope = parsed.scope;
  rule.discountType = parsed.discountType;
  rule.discountValue = parsed.discountValue;
  rule.targetCategories = parsed.targetCategories;
  rule.customItemOverrides = parsed.customItemOverrides;
  rule.customItemPrices = parsed.customItemPrices;

  if (parsed.password) {
    const hashed = hashPasswordStatic(parsed.password);
    rule.passwordSalt = hashed.salt;
    rule.passwordHash = hashed.hash;
    rule.iterations = hashed.iterations;
    rule.codeHint = maskPasswordHint(parsed.password);
  }

  const saved = saveWorkingDraft(draft, true);
  await syncToSiteFileStatic(token, saved);
  return { rule: rule as unknown as DiscountRuleOwnerView };
}

export async function toggleDiscountRuleStatic(
  token: string,
  id: string,
  active: boolean,
): Promise<{ ok: boolean; active: boolean }> {
  const draft = await getWorkingDraft(token);
  const rule = draft.discountRules.find((r) => r.id === id);
  if (!rule) throw new Error('Discount rule not found.');
  rule.active = Boolean(active);
  const saved = saveWorkingDraft(draft, true);
  await syncToSiteFileStatic(token, saved);
  return { ok: true, active: rule.active };
}

export async function deleteDiscountRuleStatic(
  token: string,
  id: string,
): Promise<{ ok: boolean }> {
  const draft = await getWorkingDraft(token);
  const idx = draft.discountRules.findIndex((r) => r.id === id);
  if (idx === -1) throw new Error('Discount rule not found.');
  draft.discountRules.splice(idx, 1);
  const saved = saveWorkingDraft(draft, true);
  await syncToSiteFileStatic(token, saved);
  return { ok: true };
}

export async function updateReceiptStatusStatic(
  token: string,
  id: string,
  status: ReceiptStatus,
  deductStock: boolean,
): Promise<{ receipt: OrderReceipt }> {
  const draft = await getWorkingDraft(token);
  const receipt = draft.receipts.find((r) => r.id === id);
  if (!receipt) throw new Error('Receipt not found.');

  if (receipt.status !== 'Completed' && status === 'Completed' && deductStock) {
    for (const line of receipt.items) {
      const inv = draft.inventory.find((i) => i.id === line.itemId);
      if (inv) {
        const fulfilledQty = Math.min(inv.quantity, line.quantity);
        inv.quantity = Math.max(0, inv.quantity - fulfilledQty);
        inv.soldCount += fulfilledQty;
        inv.realizedRevenue = roundCurrency(
          inv.realizedRevenue + line.unitFinalPrice * fulfilledQty,
        );
        inv.realizedCost = roundCurrency(inv.realizedCost + inv.costPrice * fulfilledQty);
      }
    }
  }

  receipt.status = status;
  const saved = saveWorkingDraft(draft, true);
  await syncToSiteFileStatic(token, saved);
  return { receipt };
}

async function createPublishablePayloadStatic(
  password: string,
  draft: AdminWorkingDraft,
  timestamp: string,
): Promise<PublishedStoreDataFile> {
  const costByItemId: Record<string, number> = {};
  const statsByItemId: Record<
    string,
    { soldCount: number; realizedRevenue: number; realizedCost: number }
  > = {};

  const publicInventory: StoredPublicInventoryItem[] = draft.inventory.map((item) => {
    costByItemId[item.id] = item.costPrice;
    statsByItemId[item.id] = {
      soldCount: item.soldCount,
      realizedRevenue: item.realizedRevenue,
      realizedCost: item.realizedCost,
    };
    return {
      id: item.id,
      sku: item.sku,
      title: item.title,
      category: item.category,
      sellPrice: item.sellPrice,
      quantity: item.quantity,
      condition: item.condition,
      imageUrl: item.imageUrl,
      description: item.description,
      featured: item.featured,
      createdAt: item.createdAt,
    };
  });

  const privateVault: EncryptedPrivateVaultContents = {
    costByItemId,
    statsByItemId,
    receipts: draft.receipts,
    photoTemplates: draft.photoTemplates,
    uploadedImages: draft.uploadedImages,
  };

  const encryptedVault = await encryptVaultData(password, privateVault);

  return {
    version: 2,
    updatedAt: timestamp,
    ownerCredential: draft.ownerCredential,
    heroImageUrl: draft.heroImageUrl || DEFAULT_HERO_IMAGE_URL,
    inventory: publicInventory,
    discountRules: draft.discountRules,
    encryptedVault,
  };
}

export async function syncToSiteFileStatic(
  token: string,
  explicitDraft?: AdminWorkingDraft,
): Promise<{ writtenToFile: boolean; updatedAt: string; itemCount: number; errorReason?: string }> {
  const session = assertAdminSession(token);
  const draft = explicitDraft ?? (await getWorkingDraft(token));
  session.draft = draft;
  const now = new Date().toISOString();
  const payload = await createPublishablePayloadStatic(session.password, draft, now);

  cachedPublishedFetch = null;

  const postPayload = async (bearerToken: string) =>
    fetch('/api/owner/store-data', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bearerToken}`,
      },
      body: JSON.stringify(payload),
    });

  let serverToken = session.serverOwnerToken;
  let serverReachable = Boolean(serverToken);
  if (!serverToken) {
    const loginAttempt = await tryLoginServerOwner(session.password);
    serverReachable = loginAttempt.isServerAvailable;
    if (loginAttempt.token) {
      serverToken = loginAttempt.token;
      if (activeAdminSession) {
        activeAdminSession.serverOwnerToken = loginAttempt.token;
      }
    } else if (loginAttempt.isServerAvailable && loginAttempt.error) {
      session.lastFileSyncError = loginAttempt.error;
      throw new Error(`Could not write to public/store-data.json: ${loginAttempt.error}`);
    }
  }

  if (serverToken) {
    let res: Response;
    try {
      res = await postPayload(serverToken);
      if (res.status === 401) {
        const refreshed = await tryLoginServerOwner(session.password);
        if (refreshed.token && activeAdminSession) {
          activeAdminSession.serverOwnerToken = refreshed.token;
          res = await postPayload(refreshed.token);
        }
      }
    } catch {
      const msg = 'Network error contacting the workspace server to write public/store-data.json.';
      session.lastFileSyncError = msg;
      throw new Error(msg);
    }

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('json')) {
      const msg =
        'Workspace file server was not found at this URL. Open the AI Studio preview workspace to write directly to public/store-data.json.';
      session.lastFileSyncError = msg;
      return {
        writtenToFile: false,
        updatedAt: now,
        itemCount: payload.inventory.length,
        errorReason: msg,
      };
    }

    const data = (await res.json()) as { ok?: boolean; error?: string; itemCount?: number };
    if (!res.ok || !data?.ok) {
      const errMsg = data?.error || `Server returned status ${res.status}`;
      session.lastFileSyncError = errMsg;
      throw new Error(`Failed to write public/store-data.json: ${errMsg}`);
    }

    draft.basePublishedAt = now;
    draft.dirty = false;
    session.draft = draft;
    session.lastFileSyncError = null;
    writeLocalAdminDraft(draft);
    return {
      writtenToFile: true,
      updatedAt: now,
      itemCount: typeof data.itemCount === 'number' ? data.itemCount : payload.inventory.length,
    };
  }

  const staticMsg = serverReachable
    ? 'Unable to authenticate with the workspace file server.'
    : 'You are viewing the static deployed site where files cannot be edited directly. Open the AI Studio preview workspace to add items and push to GitHub.';
  session.lastFileSyncError = staticMsg;
  return {
    writtenToFile: false,
    updatedAt: now,
    itemCount: payload.inventory.length,
    errorReason: staticMsg,
  };
}

export async function buildPublishableStoreDataStatic(
  token: string,
): Promise<PublishedStoreDataFile> {
  const session = assertAdminSession(token);
  const draft = await getWorkingDraft(token);
  const now = new Date().toISOString();
  const payload = await createPublishablePayloadStatic(session.password, draft, now);

  // Mark local draft cleanly synced with this export timestamp
  draft.basePublishedAt = now;
  draft.dirty = false;
  writeLocalAdminDraft(draft);

  return payload;
}

export async function importStoreOrBackupFileStatic(
  token: string,
  parsedRaw: unknown,
): Promise<{ restoredItems: number }> {
  const session = assertAdminSession(token);
  const draft = await getWorkingDraft(token);

  if (!parsedRaw || typeof parsedRaw !== 'object') {
    throw new Error('Invalid JSON file.');
  }

  const obj = parsedRaw as Record<string, unknown>;

  // Case 1: Full store-data.json file (version 2 with encryptedVault)
  if (Array.isArray(obj.inventory)) {
    const normalized = normalizePublishedData(obj);
    let costByItemId: Record<string, number> = {};
    let statsByItemId: Record<
      string,
      { soldCount: number; realizedRevenue: number; realizedCost: number }
    > = {};
    let receipts: OrderReceipt[] = [];
    let photoTemplates: PhotoTemplate[] = [];
    let uploadedImages: UploadedImageAsset[] = [];

    if (normalized.encryptedVault) {
      try {
        const decrypted = await decryptVaultData<EncryptedPrivateVaultContents>(
          session.password,
          normalized.encryptedVault,
        );
        costByItemId = decrypted.costByItemId || {};
        statsByItemId = decrypted.statsByItemId || {};
        receipts = Array.isArray(decrypted.receipts) ? decrypted.receipts : [];
        photoTemplates = Array.isArray(decrypted.photoTemplates) ? decrypted.photoTemplates : [];
        uploadedImages = Array.isArray(decrypted.uploadedImages) ? decrypted.uploadedImages : [];
      } catch {
        throw new Error(
          'This store-data.json private vault was encrypted with a different Admin password.',
        );
      }
    }

    draft.heroImageUrl = normalized.heroImageUrl || DEFAULT_HERO_IMAGE_URL;
    draft.inventory = normalized.inventory.map((pub) => {
      const stats = statsByItemId[pub.id] ?? { soldCount: 0, realizedRevenue: 0, realizedCost: 0 };
      return {
        ...pub,
        costPrice: typeof costByItemId[pub.id] === 'number' ? costByItemId[pub.id] : 0,
        soldCount: stats.soldCount,
        realizedRevenue: stats.realizedRevenue,
        realizedCost: stats.realizedCost,
      };
    });
    if (normalized.discountRules.length > 0) {
      draft.discountRules = normalized.discountRules;
    }
    draft.receipts = receipts;
    draft.photoTemplates = photoTemplates;
    draft.uploadedImages = uploadedImages;
    const saved = saveWorkingDraft(draft, true);
    await syncToSiteFileStatic(token, saved);
    return { restoredItems: draft.inventory.length };
  }

  // Case 2: Legacy backup snapshot JSON (`{ items: [...], heroImageUrl, receipts, photoTemplates }`)
  if (Array.isArray(obj.items)) {
    const rawHero = sanitizeString(obj.heroImageUrl, 2_500_000);
    if (rawHero && isSafeImageUrl(rawHero)) {
      draft.heroImageUrl = rawHero;
    }
    const importedItems: StoredPrivateInventoryItem[] = [];
    for (const raw of obj.items) {
      if (!raw || typeof raw !== 'object') continue;
      const item = raw as Record<string, unknown>;
      const title = sanitizeString(item.title, 140);
      if (!title) continue;
      const imgRaw = sanitizeString(item.imageUrl, 2_500_000);
      importedItems.push({
        id: sanitizeString(item.id, 64) || `item-${randomHex(4)}`,
        sku: sanitizeString(item.sku, 40) || `ITM-${randomHex(2).toUpperCase()}`,
        title,
        category: sanitizeString(item.category, 60) || 'Figures',
        sellPrice: sanitizePositiveNumber(item.sellPrice, 0),
        costPrice: sanitizePositiveNumber(item.costPrice, 0),
        quantity: sanitizeInt(item.quantity, 0),
        condition: sanitizeString(item.condition, 40),
        imageUrl: imgRaw && isSafeImageUrl(imgRaw) ? imgRaw : '',
        description: sanitizeString(item.description, 600),
        featured: Boolean(item.featured),
        createdAt: sanitizeString(item.createdAt, 40) || new Date().toISOString(),
        soldCount: sanitizeInt(item.soldCount, 0),
        realizedRevenue: sanitizePositiveNumber(item.realizedRevenue, 0),
        realizedCost: sanitizePositiveNumber(item.realizedCost, 0),
      });
    }
    draft.inventory = importedItems;
    if (Array.isArray(obj.receipts)) {
      draft.receipts = obj.receipts as OrderReceipt[];
    }
    if (Array.isArray(obj.photoTemplates)) {
      draft.photoTemplates = (obj.photoTemplates as PhotoTemplate[]).filter(
        (t) => t && typeof t.name === 'string' && isSafeImageUrl(t.imageUrl),
      );
    }
    const saved = saveWorkingDraft(draft, true);
    await syncToSiteFileStatic(token, saved);
    return { restoredItems: draft.inventory.length };
  }

  throw new Error('Unrecognized file format. Choose a store-data.json or backup JSON file.');
}

export async function resetDraftToPublishedStatic(token: string): Promise<void> {
  const session = assertAdminSession(token);
  clearLocalAdminDraft();
  const published = await loadPublishedStoreData(true);
  const hydrated = await hydrateDraftFromPublished(published, session.password);
  session.draft = hydrated;
  session.lastFileSyncError = null;
  writeLocalAdminDraft(hydrated);
}
