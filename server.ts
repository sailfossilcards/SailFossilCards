import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import type {
  ActiveDiscountInfo,
  CustomItemOverride,
  DiscountBaseScope,
  DiscountRuleOwnerView,
  FulfillmentMethod,
  ItemCondition,
  OrderReceipt,
  PhotoTemplate,
  PrivateInventoryItem,
  PublicInventoryItem,
  ReceiptItem,
  ReceiptStatus,
} from './src/types.ts';

interface StoredInventoryItem {
  id: string;
  sku: string;
  title: string;
  category: string;
  sellPrice: number;
  costPrice: number;
  quantity: number;
  condition: ItemCondition;
  imageUrl: string;
  description: string;
  featured: boolean;
  createdAt: string;
  soldCount: number;
  realizedRevenue: number;
  realizedCost: number;
}

interface StoredDiscountRule {
  id: string;
  label: string;
  codeHint: string;
  passwordSalt: string;
  passwordHash: string;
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

interface StoredCredential {
  salt: string;
  hash: string;
  updatedAt: string;
}

interface VaultDatabase {
  revision?: number;
  lastModifiedAt?: string;
  ownerCredential: StoredCredential | null;
  heroImageUrl?: string;
  inventory: StoredInventoryItem[];
  discountRules: StoredDiscountRule[];
  receipts: OrderReceipt[];
  photoTemplates?: PhotoTemplate[];
}

const DEFAULT_HERO_IMAGE_URL = '/assets/aistudio/Pfp_test_4f751b2c.png';
const PORT = Number(process.env.PORT) || 3000;
const ROOT_DIR = process.cwd();
const PUBLIC_DIR = path.resolve(ROOT_DIR, 'public');
const PUBLIC_STORE_DATA_PATH = path.resolve(PUBLIC_DIR, 'store-data.json');
const SEED_DATA_DIR = path.resolve(ROOT_DIR, 'data');
const SEED_UPLOADS_DIR = path.resolve(SEED_DATA_DIR, 'uploads');
const IS_SERVERLESS = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);

function isDirectoryWritable(dirPath: string): boolean {
  try {
    fs.mkdirSync(dirPath, { recursive: true });
    const probe = path.resolve(
      dirPath,
      `.write-probe-${process.pid}-${crypto.randomBytes(4).toString('hex')}`,
    );
    fs.writeFileSync(probe, 'ok', 'utf8');
    fs.unlinkSync(probe);
    return true;
  } catch {
    return false;
  }
}

const DATA_DIR =
  !IS_SERVERLESS && isDirectoryWritable(SEED_DATA_DIR)
    ? SEED_DATA_DIR
    : path.resolve(os.tmpdir(), 'sail-fossil-data');
const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
const DB_PATH = path.resolve(DATA_DIR, 'vault.json');
const RUNTIME_DB_PATH = path.resolve(DATA_DIR, 'vault-runtime.json');
const BACKUP_DB_PATH = path.resolve(DATA_DIR, 'vault.backup.json');

const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function hashSecret(secret: string, salt?: string): { salt: string; hash: string } {
  const actualSalt = salt ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(secret, actualSalt, 64).toString('hex');
  return { salt: actualSalt, hash: derived };
}

function verifySecret(secret: string, salt: string, expectedHash: string): boolean {
  const derivedHex = crypto.scryptSync(secret, salt, 64).toString('hex');
  const a = Buffer.from(derivedHex, 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function verifyPbkdf2Secret(
  secret: string,
  salt: string,
  expectedHash: string,
  iterations = 10000,
): boolean {
  if (!secret || !salt || !expectedHash) return false;
  const safeIterations = Math.min(200000, Math.max(1000, Math.floor(iterations)));
  const derivedHex = crypto.pbkdf2Sync(secret, salt, safeIterations, 32, 'sha256').toString('hex');
  const a = Buffer.from(derivedHex, 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function constantTimeStringMatch(aStr: string, bStr: string): boolean {
  const aHash = crypto.createHash('sha256').update(aStr).digest();
  const bHash = crypto.createHash('sha256').update(bStr).digest();
  return crypto.timingSafeEqual(aHash, bHash);
}

function signToken(payload: Record<string, unknown>, ttlSeconds: number): string {
  const body = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    nonce: crypto.randomBytes(8).toString('hex'),
  };
  const encoded = Buffer.from(JSON.stringify(body), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken<T extends Record<string, unknown>>(token: string): T | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as T & {
      exp?: number;
    };
    if (typeof parsed.exp !== 'number' || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function createInitialSeedDatabase(): VaultDatabase {
  return {
    ownerCredential: null,
    heroImageUrl: DEFAULT_HERO_IMAGE_URL,
    inventory: [],
    discountRules: [],
    receipts: [],
    photoTemplates: [],
  };
}

function readDatabaseCandidate(filePath: string): { db: VaultDatabase; mtimeMs: number } | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const stat = fs.statSync(filePath);
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as VaultDatabase;
    if (!parsed || !Array.isArray(parsed.inventory)) return null;
    return { db: parsed, mtimeMs: stat.mtimeMs };
  } catch {
    return null;
  }
}

function hasCustomContent(db: VaultDatabase): boolean {
  return (
    db.inventory.length > 0 ||
    (Array.isArray(db.discountRules) && db.discountRules.length > 0) ||
    (Array.isArray(db.receipts) && db.receipts.length > 0) ||
    (Array.isArray(db.photoTemplates) && db.photoTemplates.length > 0) ||
    Boolean(db.heroImageUrl && db.heroImageUrl !== DEFAULT_HERO_IMAGE_URL)
  );
}

function writeAtomicJson(targetPath: string, payload: string): void {
  const tmpPath = `${targetPath}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, payload, 'utf8');
  fs.renameSync(tmpPath, targetPath);
}

function ensureStorage(): VaultDatabase {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });

  const candidatePaths = Array.from(
    new Set([
      RUNTIME_DB_PATH,
      DB_PATH,
      BACKUP_DB_PATH,
      path.resolve(SEED_DATA_DIR, 'vault-runtime.json'),
      path.resolve(SEED_DATA_DIR, 'vault.json'),
      path.resolve(SEED_DATA_DIR, 'vault.backup.json'),
    ]),
  );

  const candidates = candidatePaths
    .map((p) => readDatabaseCandidate(p))
    .filter((entry): entry is { db: VaultDatabase; mtimeMs: number } => entry !== null);

  if (candidates.length === 0) {
    const initial = createInitialSeedDatabase();
    saveDatabase(initial);
    return initial;
  }

  candidates.sort((a, b) => {
    const revA = typeof a.db.revision === 'number' ? a.db.revision : 0;
    const revB = typeof b.db.revision === 'number' ? b.db.revision : 0;
    if (revB !== revA) return revB - revA;

    const timeA = a.db.lastModifiedAt ? Date.parse(a.db.lastModifiedAt) || 0 : 0;
    const timeB = b.db.lastModifiedAt ? Date.parse(b.db.lastModifiedAt) || 0 : 0;
    if (timeB !== timeA) return timeB - timeA;

    const customA = hasCustomContent(a.db) ? 1 : 0;
    const customB = hasCustomContent(b.db) ? 1 : 0;
    if (customB !== customA) return customB - customA;

    return b.mtimeMs - a.mtimeMs;
  });

  const chosen = candidates[0].db;
  if (!chosen.ownerCredential) {
    const withCred = candidates.find((c) => c.db.ownerCredential !== null);
    if (withCred) {
      chosen.ownerCredential = withCred.db.ownerCredential;
    }
  }
  if (!Array.isArray(chosen.discountRules)) chosen.discountRules = [];
  if (!Array.isArray(chosen.receipts)) chosen.receipts = [];
  if (!Array.isArray(chosen.photoTemplates)) chosen.photoTemplates = [];
  if (!chosen.heroImageUrl || !isSafeImageUrl(chosen.heroImageUrl)) {
    chosen.heroImageUrl = DEFAULT_HERO_IMAGE_URL;
  }
  return chosen;
}

function saveDatabase(db: VaultDatabase): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  db.revision = (typeof db.revision === 'number' ? db.revision : 0) + 1;
  db.lastModifiedAt = new Date().toISOString();
  const serialized = JSON.stringify(db, null, 2);
  writeAtomicJson(RUNTIME_DB_PATH, serialized);
  writeAtomicJson(DB_PATH, serialized);
  if (hasCustomContent(db)) {
    writeAtomicJson(BACKUP_DB_PATH, serialized);
  }
}

let dbState = ensureStorage();

function isSafeImageUrl(url: string): boolean {
  if (!url) return false;
  if (
    url.startsWith('/assets/aistudio/') ||
    url.startsWith('/src/assets/images/') ||
    url.startsWith('/api/uploads/') ||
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

function computeItemWithDiscount(
  item: StoredInventoryItem,
  rule: StoredDiscountRule | null,
): PublicInventoryItem {
  let effectivePrice = item.sellPrice;
  let discountAppliedLabel: string | null = null;

  if (rule && rule.active) {
    const overrides = getEffectiveCustomOverrides(rule);
    const customOverride = overrides[item.id];

    // Priority 1: Custom per-item override always wins and is NEVER combined with group discount
    if (customOverride && typeof customOverride.value === 'number' && Number.isFinite(customOverride.value)) {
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
      // Priority 2: Fallback to base/group discount if applicable
      const baseScope = getEffectiveBaseScope(rule);
      const matchesBase =
        baseScope === 'all' ||
        (baseScope === 'category' &&
          rule.targetCategories.some((c) => c.toLowerCase() === item.category.toLowerCase()));

      if (matchesBase) {
        if (rule.discountType === 'percent') {
          effectivePrice = roundCurrency(Math.max(0, item.sellPrice * (1 - rule.discountValue / 100)));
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

function resolveActiveDiscountFromHeader(req: Request): StoredDiscountRule | null {
  const token = req.header('x-discount-token');
  if (!token) return null;
  const payload = verifyToken<{ role?: string; ruleId?: string }>(token);
  if (!payload || payload.role !== 'discount' || typeof payload.ruleId !== 'string') {
    return null;
  }
  const found = dbState.discountRules.find((r) => r.id === payload.ruleId && r.active);
  return found ?? null;
}

function describeDiscountRule(rule: StoredDiscountRule): string {
  const baseScope = getEffectiveBaseScope(rule);
  const overrides = getEffectiveCustomOverrides(rule);
  const overrideCount = Object.keys(overrides).length;
  const parts: string[] = [];

  if (baseScope !== 'none') {
    const valueLabel =
      rule.discountType === 'percent' ? `${rule.discountValue}% off` : `$${rule.discountValue.toFixed(2)} off`;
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

function getAllCategories(items: StoredInventoryItem[]): string[] {
  const base = ['Manga', 'Funko', 'Figures', 'Trading Cards'];
  const extras = new Set<string>();
  for (const item of items) {
    if (!base.some((b) => b.toLowerCase() === item.category.toLowerCase())) {
      extras.add(item.category);
    }
  }
  return [...base, ...Array.from(extras).sort((a, b) => a.localeCompare(b))];
}

function requireOwnerAuth(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.header('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Owner authentication required.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const payload = verifyToken<{ role?: string }>(token);
  if (!payload || payload.role !== 'owner') {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  next();
}

function detectImageExtension(buf: Buffer): { ext: '.png' | '.jpg' | '.webp'; mime: string } | null {
  if (buf.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ext: '.png', mime: 'image/png' };
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: '.jpg', mime: 'image/jpeg' };
  }
  // WEBP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: '.webp', mime: 'image/webp' };
  }
  return null;
}

const app = express();
const jsonParser = express.json({ limit: '25mb' });
app.use((req, res, next) => {
  if (req.body !== undefined) {
    if (typeof req.body === 'string' && req.headers['content-type']?.includes('application/json')) {
      try {
        req.body = JSON.parse(req.body);
      } catch {
        res.status(400).json({ error: 'Invalid JSON request body.' });
        return;
      }
    }
    next();
    return;
  }
  jsonParser(req, res, next);
});

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// Always serve public/store-data.json directly from disk with no caching
app.get('/store-data.json', (_req, res) => {
  if (!fs.existsSync(PUBLIC_STORE_DATA_PATH)) {
    res.status(404).json({ error: 'store-data.json not found.' });
    return;
  }
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.sendFile(PUBLIC_STORE_DATA_PATH);
});

// Serve safely confined uploaded images
app.get('/api/uploads/:filename', (req, res) => {
  const filename = req.params.filename;
  if (!/^[a-f0-9-]{8,64}\.(png|jpg|webp)$/i.test(filename)) {
    res.status(400).json({ error: 'Invalid image filename.' });
    return;
  }
  const searchDirs = UPLOADS_DIR === SEED_UPLOADS_DIR ? [UPLOADS_DIR] : [UPLOADS_DIR, SEED_UPLOADS_DIR];
  let foundPath: string | null = null;
  for (const dir of searchDirs) {
    const resolved = path.resolve(dir, filename);
    if (resolved.startsWith(dir + path.sep) && fs.existsSync(resolved)) {
      foundPath = resolved;
      break;
    }
  }
  if (!foundPath) {
    res.status(404).json({ error: 'Image not found.' });
    return;
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.sendFile(foundPath);
});

// Public catalog (NEVER exposes costPrice, profit, or secret discount passwords)
app.get('/api/catalog', (req, res) => {
  const activeRule = resolveActiveDiscountFromHeader(req);
  const publicItems = dbState.inventory.map((item) => computeItemWithDiscount(item, activeRule));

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

  res.json({
    items: publicItems,
    categories: getAllCategories(dbState.inventory),
    totalRetailValue,
    totalUnits,
    activeDiscount,
    heroImageUrl: dbState.heroImageUrl || DEFAULT_HERO_IMAGE_URL,
  });
});

// Customer VIP / Discount password unlock
app.post('/api/discounts/unlock', (req, res) => {
  const password = sanitizeString(req.body?.password, 128);
  if (!password) {
    res.status(400).json({ error: 'Please enter a discount password.' });
    return;
  }

  const matchedRule = dbState.discountRules.find(
    (rule) => rule.active && verifySecret(password, rule.passwordSalt, rule.passwordHash),
  );

  if (!matchedRule) {
    res.status(401).json({ error: 'Invalid or inactive discount password.' });
    return;
  }

  const discountToken = signToken({ role: 'discount', ruleId: matchedRule.id }, 60 * 60 * 12);
  const matchedCount = dbState.inventory
    .map((item) => computeItemWithDiscount(item, matchedRule))
    .filter((i) => i.discountAppliedLabel !== null).length;

  res.json({
    discountToken,
    discount: {
      id: matchedRule.id,
      label: matchedRule.label,
      summary: describeDiscountRule(matchedRule),
      matchedCount,
    },
  });
});

// Customer Cart -> Payment-Free Receipt Generation
app.post('/api/receipts', (req, res) => {
  const buyerName = sanitizeString(req.body?.buyerName, 80) || 'Walk-In Collector';
  const buyerContact = sanitizeString(req.body?.buyerContact, 120);
  const rawFulfillment = sanitizeString(req.body?.fulfillmentMethod, 40);
  const fulfillmentMethod: FulfillmentMethod =
    rawFulfillment === 'Shipping Inquiry' ? 'Shipping Inquiry' : 'Local Pickup';
  const notes = sanitizeString(req.body?.notes, 500);
  const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];

  if (rawItems.length === 0 || rawItems.length > 50) {
    res.status(400).json({ error: 'Cart must contain between 1 and 50 line items.' });
    return;
  }

  const activeRule = resolveActiveDiscountFromHeader(req);
  const receiptItems: ReceiptItem[] = [];
  const requestedTotalsById = new Map<string, number>();

  for (const entry of rawItems) {
    const itemId = sanitizeString(entry?.itemId, 64);
    const qty = sanitizeInt(entry?.quantity, 0);
    if (!itemId || qty <= 0) {
      res.status(400).json({ error: 'Invalid cart item quantity.' });
      return;
    }
    requestedTotalsById.set(itemId, (requestedTotalsById.get(itemId) ?? 0) + qty);
  }

  for (const [itemId, qty] of requestedTotalsById.entries()) {
    const inv = dbState.inventory.find((i) => i.id === itemId);
    if (!inv) {
      res.status(404).json({ error: 'One or more items in your cart are no longer available.' });
      return;
    }
    if (inv.quantity < qty) {
      res.status(409).json({
        error: `Only ${inv.quantity} unit(s) of "${inv.title}" remain in stock.`,
      });
      return;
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
  if (usedDiscount) {
    usedDiscount.usageCount += 1;
  }

  const receiptCode = `RCP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const receipt: OrderReceipt = {
    id: receiptCode,
    createdAt: new Date().toISOString(),
    buyerName,
    buyerContact,
    fulfillmentMethod,
    notes,
    discountLabel: usedDiscount ? usedDiscount.label : null,
    items: receiptItems,
    regularSubtotal,
    discountSavings,
    totalAmount,
    status: 'Pending',
  };

  dbState.receipts.unshift(receipt);
  if (dbState.receipts.length > 250) {
    dbState.receipts = dbState.receipts.slice(0, 250);
  }
  saveDatabase(dbState);

  res.status(201).json({ receipt });
});

// Owner Auth Status
app.get('/api/owner/status', (_req, res) => {
  const envPassword = (process.env.OWNER_PASSWORD ?? '').trim();
  const envManaged = envPassword.length > 0;
  const configured = envManaged || dbState.ownerCredential !== null;
  res.json({ configured, envManaged });
});

// First-run Owner Password Setup (only allowed if env override is unset and no credential exists yet)
app.post('/api/owner/setup', (req, res) => {
  const envPassword = (process.env.OWNER_PASSWORD ?? '').trim();
  if (envPassword.length > 0 || dbState.ownerCredential !== null) {
    res.status(409).json({ error: 'Owner password is already configured.' });
    return;
  }
  const password = sanitizeString(req.body?.password, 128);
  if (password.length < 6) {
    res.status(400).json({ error: 'Owner password must be at least 6 characters.' });
    return;
  }
  const { salt, hash } = hashSecret(password);
  dbState.ownerCredential = {
    salt,
    hash,
    updatedAt: new Date().toISOString(),
  };
  saveDatabase(dbState);

  const token = signToken({ role: 'owner' }, 60 * 60 * 8);
  res.status(201).json({ token });
});

// Owner Login
app.post('/api/owner/login', (req, res) => {
  const password = sanitizeString(req.body?.password, 128);
  if (!password) {
    res.status(400).json({ error: 'Password is required.' });
    return;
  }
  const envPassword = (process.env.OWNER_PASSWORD ?? '').trim();
  if (envPassword.length > 0) {
    if (!constantTimeStringMatch(password, envPassword)) {
      res.status(401).json({ error: 'Incorrect owner password.' });
      return;
    }
    const token = signToken({ role: 'owner' }, 60 * 60 * 8);
    res.json({ token });
    return;
  }

  // Prefer public/store-data.json PBKDF2 credential when present
  let verifiedAgainstStoreFile = false;
  try {
    if (fs.existsSync(PUBLIC_STORE_DATA_PATH)) {
      const rawStore = JSON.parse(fs.readFileSync(PUBLIC_STORE_DATA_PATH, 'utf8')) as {
        ownerCredential?: { salt?: string; hash?: string; iterations?: number } | null;
      };
      const cred = rawStore?.ownerCredential;
      if (cred?.salt && cred?.hash) {
        if (verifyPbkdf2Secret(password, cred.salt, cred.hash, cred.iterations ?? 10000)) {
          verifiedAgainstStoreFile = true;
        } else {
          res.status(401).json({ error: 'Incorrect owner password.' });
          return;
        }
      }
    }
  } catch {
    // Fall back to vault.json credential if store-data.json cannot be parsed
  }

  if (!verifiedAgainstStoreFile) {
    if (!dbState.ownerCredential) {
      res.status(409).json({ error: 'Owner vault has not been set up yet.' });
      return;
    }

    const ok = verifySecret(password, dbState.ownerCredential.salt, dbState.ownerCredential.hash);
    if (!ok) {
      res.status(401).json({ error: 'Incorrect owner password.' });
      return;
    }
  }

  const token = signToken({ role: 'owner' }, 60 * 60 * 8);
  res.json({ token });
});

// Write static storefront data directly to public/store-data.json (Owner Only)
app.post('/api/owner/store-data', requireOwnerAuth, (req, res) => {
  if (!PUBLIC_STORE_DATA_PATH.startsWith(PUBLIC_DIR + path.sep)) {
    res.status(400).json({ error: 'Invalid destination path.' });
    return;
  }
  if (!isDirectoryWritable(PUBLIC_DIR)) {
    res.status(503).json({ error: 'Site files are read-only in this environment.' });
    return;
  }

  const body = req.body as Record<string, unknown> | undefined;
  if (!body || typeof body !== 'object' || !Array.isArray(body.inventory)) {
    res.status(400).json({ error: 'Invalid store-data payload.' });
    return;
  }

  const heroRaw = sanitizeString(body.heroImageUrl, 2_500_000);
  const heroImageUrl = heroRaw && isSafeImageUrl(heroRaw) ? heroRaw : DEFAULT_HERO_IMAGE_URL;

  const cleanInventory = [];
  for (const raw of body.inventory) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const title = sanitizeString(item.title, 140);
    if (!title) continue;
    const imgRaw = sanitizeString(item.imageUrl, 2_500_000);
    cleanInventory.push({
      id: sanitizeString(item.id, 64) || `item-${crypto.randomUUID().slice(0, 8)}`,
      sku: sanitizeString(item.sku, 40) || `ITM-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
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

  const cleanRules = Array.isArray(body.discountRules) ? body.discountRules : [];
  const updatedAt = sanitizeString(body.updatedAt, 40) || new Date().toISOString();

  const sanitizedPayload = {
    version: typeof body.version === 'number' ? body.version : 2,
    updatedAt,
    ownerCredential:
      body.ownerCredential && typeof body.ownerCredential === 'object' ? body.ownerCredential : null,
    heroImageUrl,
    inventory: cleanInventory,
    discountRules: cleanRules,
    encryptedVault:
      body.encryptedVault && typeof body.encryptedVault === 'object' ? body.encryptedVault : null,
  };

  const serialized = JSON.stringify(sanitizedPayload, null, 2);
  fs.mkdirSync(PUBLIC_DIR, { recursive: true });
  writeAtomicJson(PUBLIC_STORE_DATA_PATH, serialized);

  const distDir = path.resolve(ROOT_DIR, 'dist');
  if (fs.existsSync(distDir) && isDirectoryWritable(distDir)) {
    writeAtomicJson(path.resolve(distDir, 'store-data.json'), serialized);
  }

  res.json({ ok: true, updatedAt, itemCount: cleanInventory.length });
});

// Change Owner Password
app.post('/api/owner/change-password', requireOwnerAuth, (req, res) => {
  const envPassword = (process.env.OWNER_PASSWORD ?? '').trim();
  if (envPassword.length > 0) {
    res.status(400).json({ error: 'Owner password is managed by the OWNER_PASSWORD environment variable.' });
    return;
  }
  const currentPassword = sanitizeString(req.body?.currentPassword, 128);
  const newPassword = sanitizeString(req.body?.newPassword, 128);
  if (!dbState.ownerCredential || !verifySecret(currentPassword, dbState.ownerCredential.salt, dbState.ownerCredential.hash)) {
    res.status(401).json({ error: 'Current password is incorrect.' });
    return;
  }
  if (newPassword.length < 6) {
    res.status(400).json({ error: 'New password must be at least 6 characters.' });
    return;
  }
  const { salt, hash } = hashSecret(newPassword);
  dbState.ownerCredential = {
    salt,
    hash,
    updatedAt: new Date().toISOString(),
  };
  saveDatabase(dbState);
  res.json({ ok: true });
});

// Private Owner Dashboard (Includes costPrice, profit margins, discount rules, receipts)
app.get('/api/owner/dashboard', requireOwnerAuth, (_req, res) => {
  const items: PrivateInventoryItem[] = dbState.inventory.map((item) => ({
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

  const discountRules: DiscountRuleOwnerView[] = dbState.discountRules.map((rule) => ({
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

  const envManaged = ((process.env.OWNER_PASSWORD ?? '').trim()).length > 0;

  res.json({
    items,
    categories: getAllCategories(dbState.inventory),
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
    receipts: dbState.receipts,
    envManaged,
    heroImageUrl: dbState.heroImageUrl || DEFAULT_HERO_IMAGE_URL,
    photoTemplates: dbState.photoTemplates ?? [],
  });
});

// Owner Update Storefront Hero Image
app.put('/api/owner/storefront', requireOwnerAuth, (req, res) => {
  const rawUrl = sanitizeString(req.body?.heroImageUrl, 500);
  const nextUrl = rawUrl || DEFAULT_HERO_IMAGE_URL;
  if (!isSafeImageUrl(nextUrl)) {
    res.status(400).json({ error: 'Hero image URL must use https://, http://, or an uploaded asset.' });
    return;
  }
  dbState.heroImageUrl = nextUrl;
  saveDatabase(dbState);
  res.json({ heroImageUrl: nextUrl });
});

// Owner Image Upload (PNG / JPEG / WEBP validated by magic bytes)
app.post('/api/owner/upload-image', requireOwnerAuth, (req, res) => {
  const rawBase64 = typeof req.body?.base64Data === 'string' ? req.body.base64Data : '';
  const stripped = rawBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
  if (!stripped || stripped.length > 7_000_000) {
    res.status(400).json({ error: 'Image must be provided and under 5 MB.' });
    return;
  }

  let buffer: Buffer;
  try {
    buffer = Buffer.from(stripped, 'base64');
  } catch {
    res.status(400).json({ error: 'Invalid base64 image payload.' });
    return;
  }

  if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
    res.status(400).json({ error: 'Image file size must be between 1 byte and 5 MB.' });
    return;
  }

  const detected = detectImageExtension(buffer);
  if (!detected) {
    res.status(400).json({ error: 'Unsupported image format. Upload a PNG, JPEG, or WEBP image.' });
    return;
  }

  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  const filename = `${crypto.randomUUID()}${detected.ext}`;
  const destPath = path.resolve(UPLOADS_DIR, filename);
  if (!destPath.startsWith(UPLOADS_DIR + path.sep)) {
    res.status(400).json({ error: 'Invalid destination path.' });
    return;
  }
  fs.writeFileSync(destPath, buffer);
  res.status(201).json({ imageUrl: `/api/uploads/${filename}` });
});

// List Uploaded Images saved on disk (Owner Only)
app.get('/api/owner/uploads', requireOwnerAuth, (_req, res) => {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  const searchDirs = UPLOADS_DIR === SEED_UPLOADS_DIR ? [UPLOADS_DIR] : [UPLOADS_DIR, SEED_UPLOADS_DIR];
  const seen = new Set<string>();
  const collected: { filename: string; url: string; uploadedAt: string; mtimeMs: number }[] = [];

  for (const dir of searchDirs) {
    if (!fs.existsSync(dir)) continue;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile() || !/^[a-f0-9-]{8,64}\.(png|jpg|webp)$/i.test(entry.name)) continue;
      if (seen.has(entry.name)) continue;
      const fullPath = path.resolve(dir, entry.name);
      if (!fullPath.startsWith(dir + path.sep)) continue;
      seen.add(entry.name);
      const stat = fs.statSync(fullPath);
      collected.push({
        filename: entry.name,
        url: `/api/uploads/${entry.name}`,
        uploadedAt: stat.mtime.toISOString(),
        mtimeMs: stat.mtimeMs,
      });
    }
  }

  const images = collected
    .sort((a, b) => b.mtimeMs - a.mtimeMs)
    .map(({ filename, url, uploadedAt }) => ({ filename, url, uploadedAt }));

  res.json({ images });
});

// Create Custom Product Photo Template (Owner Only)
app.post('/api/owner/photo-templates', requireOwnerAuth, (req, res) => {
  const name = sanitizeString(req.body?.name, 80);
  const imageUrl = sanitizeString(req.body?.imageUrl, 500);
  if (!name) {
    res.status(400).json({ error: 'Template name is required.' });
    return;
  }
  if (!imageUrl || !isSafeImageUrl(imageUrl)) {
    res.status(400).json({ error: 'Upload a photo or enter a valid image URL for the template.' });
    return;
  }

  if (!Array.isArray(dbState.photoTemplates)) {
    dbState.photoTemplates = [];
  }

  const created: PhotoTemplate = {
    id: `tpl-${crypto.randomUUID().slice(0, 8)}`,
    name,
    imageUrl,
    createdAt: new Date().toISOString(),
  };

  dbState.photoTemplates.unshift(created);
  saveDatabase(dbState);
  res.status(201).json({ template: created });
});

// Delete Custom Product Photo Template (Owner Only)
app.delete('/api/owner/photo-templates/:id', requireOwnerAuth, (req, res) => {
  const id = sanitizeString(req.params.id, 64);
  if (!Array.isArray(dbState.photoTemplates)) {
    res.status(404).json({ error: 'Photo template not found.' });
    return;
  }
  const idx = dbState.photoTemplates.findIndex((t) => t.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Photo template not found.' });
    return;
  }
  dbState.photoTemplates.splice(idx, 1);
  saveDatabase(dbState);
  res.json({ ok: true });
});

// Export Owner Snapshot Backup (Excludes all credentials & password hashes)
app.get('/api/owner/backup', requireOwnerAuth, (_req, res) => {
  res.json({
    version: 1,
    savedAt: new Date().toISOString(),
    heroImageUrl: dbState.heroImageUrl || DEFAULT_HERO_IMAGE_URL,
    items: dbState.inventory.map((item) => ({
      ...computeItemWithDiscount(item, null),
      costPrice: item.costPrice,
      soldCount: item.soldCount,
      realizedRevenue: item.realizedRevenue,
      realizedCost: item.realizedCost,
    })),
    receipts: dbState.receipts,
    photoTemplates: dbState.photoTemplates ?? [],
  });
});

// Restore Owner Snapshot Backup
app.post('/api/owner/backup', requireOwnerAuth, (req, res) => {
  const rawHero = sanitizeString(req.body?.heroImageUrl, 500);
  const nextHero = rawHero && isSafeImageUrl(rawHero) ? rawHero : dbState.heroImageUrl || DEFAULT_HERO_IMAGE_URL;
  const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
  const rawReceipts = Array.isArray(req.body?.receipts) ? req.body.receipts : [];
  const rawTemplates = Array.isArray(req.body?.photoTemplates) ? req.body.photoTemplates : [];
  const mode = req.body?.mode === 'replace' ? 'replace' : 'merge';

  if (rawItems.length > 2000 || rawReceipts.length > 500 || rawTemplates.length > 200) {
    res.status(400).json({ error: 'Backup payload exceeds supported size limits.' });
    return;
  }

  const sanitizedItems: StoredInventoryItem[] = [];
  for (const raw of rawItems) {
    if (!raw || typeof raw !== 'object') continue;
    const obj = raw as Record<string, unknown>;
    const title = sanitizeString(obj.title, 140);
    if (!title) continue;
    const category = sanitizeString(obj.category, 60) || 'Figures';
    const sku = sanitizeString(obj.sku, 40) || `ITM-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const id = sanitizeString(obj.id, 64) || `item-${crypto.randomUUID().slice(0, 8)}`;
    const sellPrice = sanitizePositiveNumber(obj.sellPrice, 0);
    const costPrice = sanitizePositiveNumber(obj.costPrice, 0);
    const quantity = sanitizeInt(obj.quantity, 0);
    const condition = sanitizeString(obj.condition, 40);
    const imgRaw = sanitizeString(obj.imageUrl, 500);
    const imageUrl = imgRaw && isSafeImageUrl(imgRaw) ? imgRaw : '';
    const description = sanitizeString(obj.description, 600);
    const featured = Boolean(obj.featured);
    const createdAt = sanitizeString(obj.createdAt, 40) || new Date().toISOString();
    const soldCount = sanitizeInt(obj.soldCount, 0);
    const realizedRevenue = sanitizePositiveNumber(obj.realizedRevenue, 0);
    const realizedCost = sanitizePositiveNumber(obj.realizedCost, 0);

    sanitizedItems.push({
      id,
      sku,
      title,
      category,
      sellPrice,
      costPrice,
      quantity,
      condition,
      imageUrl,
      description,
      featured,
      createdAt,
      soldCount,
      realizedRevenue,
      realizedCost,
    });
  }

  const sanitizedReceipts: OrderReceipt[] = [];
  for (const raw of rawReceipts) {
    if (!raw || typeof raw !== 'object') continue;
    const obj = raw as Record<string, unknown>;
    const id = sanitizeString(obj.id, 40);
    const createdAt = sanitizeString(obj.createdAt, 40);
    const buyerName = sanitizeString(obj.buyerName, 80) || 'Walk-In Collector';
    const buyerContact = sanitizeString(obj.buyerContact, 120);
    const fulfillmentMethod: FulfillmentMethod =
      obj.fulfillmentMethod === 'Shipping Inquiry' ? 'Shipping Inquiry' : 'Local Pickup';
    const notes = sanitizeString(obj.notes, 500);
    const discountLabel = obj.discountLabel ? sanitizeString(obj.discountLabel, 80) : null;
    const statusRaw = sanitizeString(obj.status, 24) as ReceiptStatus;
    const status: ReceiptStatus =
      statusRaw === 'Completed' || statusRaw === 'Cancelled' ? statusRaw : 'Pending';
    const items = Array.isArray(obj.items) ? (obj.items as ReceiptItem[]) : [];
    const regularSubtotal = sanitizePositiveNumber(obj.regularSubtotal, 0);
    const discountSavings = sanitizePositiveNumber(obj.discountSavings, 0);
    const totalAmount = sanitizePositiveNumber(obj.totalAmount, 0);
    if (!id || !createdAt || items.length === 0) continue;

    sanitizedReceipts.push({
      id,
      createdAt,
      buyerName,
      buyerContact,
      fulfillmentMethod,
      notes,
      discountLabel,
      items,
      regularSubtotal,
      discountSavings,
      totalAmount,
      status,
    });
  }

  const sanitizedTemplates: PhotoTemplate[] = [];
  for (const raw of rawTemplates) {
    if (!raw || typeof raw !== 'object') continue;
    const obj = raw as Record<string, unknown>;
    const name = sanitizeString(obj.name, 80);
    const imageUrl = sanitizeString(obj.imageUrl, 500);
    if (!name || !imageUrl || !isSafeImageUrl(imageUrl)) continue;
    sanitizedTemplates.push({
      id: sanitizeString(obj.id, 64) || `tpl-${crypto.randomUUID().slice(0, 8)}`,
      name,
      imageUrl,
      createdAt: sanitizeString(obj.createdAt, 40) || new Date().toISOString(),
    });
  }

  dbState.heroImageUrl = nextHero;
  if (!Array.isArray(dbState.photoTemplates)) dbState.photoTemplates = [];
  if (mode === 'replace') {
    dbState.inventory = sanitizedItems;
    if (sanitizedReceipts.length > 0 || rawReceipts.length === 0) {
      dbState.receipts = sanitizedReceipts;
    }
    if (sanitizedTemplates.length > 0 || rawTemplates.length === 0) {
      dbState.photoTemplates = sanitizedTemplates;
    }
  } else {
    const existingIds = new Set(dbState.inventory.map((i) => i.id));
    for (const item of sanitizedItems) {
      if (!existingIds.has(item.id)) {
        dbState.inventory.push(item);
        existingIds.add(item.id);
      }
    }
    const existingReceiptIds = new Set(dbState.receipts.map((r) => r.id));
    for (const receipt of sanitizedReceipts) {
      if (!existingReceiptIds.has(receipt.id)) {
        dbState.receipts.push(receipt);
        existingReceiptIds.add(receipt.id);
      }
    }
    const existingTemplateIds = new Set(dbState.photoTemplates.map((t) => t.id));
    for (const tpl of sanitizedTemplates) {
      if (!existingTemplateIds.has(tpl.id)) {
        dbState.photoTemplates.push(tpl);
        existingTemplateIds.add(tpl.id);
      }
    }
  }

  saveDatabase(dbState);
  res.json({
    ok: true,
    restoredItems: dbState.inventory.length,
    heroImageUrl: dbState.heroImageUrl,
  });
});

// Owner Create Inventory Item
app.post('/api/owner/inventory', requireOwnerAuth, (req, res) => {
  const title = sanitizeString(req.body?.title, 140);
  const category = sanitizeString(req.body?.category, 60) || 'Figures';
  const skuInput = sanitizeString(req.body?.sku, 40);
  const sellPrice = sanitizePositiveNumber(req.body?.sellPrice, -1);
  const costPrice = sanitizePositiveNumber(req.body?.costPrice, -1);
  const quantity = sanitizeInt(req.body?.quantity, -1);
  const condition = sanitizeString(req.body?.condition, 40);
  const imageUrlInput = sanitizeString(req.body?.imageUrl, 500);
  const description = sanitizeString(req.body?.description, 600);
  const featured = Boolean(req.body?.featured);

  if (!title) {
    res.status(400).json({ error: 'Item title is required.' });
    return;
  }
  if (sellPrice < 0 || costPrice < 0) {
    res.status(400).json({ error: 'Sell price and amount paid must be valid non-negative numbers.' });
    return;
  }
  if (quantity < 0) {
    res.status(400).json({ error: 'Quantity must be 0 or greater.' });
    return;
  }

  if (imageUrlInput && !isSafeImageUrl(imageUrlInput)) {
    res.status(400).json({ error: 'Image URL must use https://, http://, or an uploaded asset.' });
    return;
  }
  const imageUrl = imageUrlInput;

  const sku =
    skuInput ||
    `${category.slice(0, 3).toUpperCase().replace(/[^A-Z0-9]/g, 'X')}-${crypto
      .randomBytes(2)
      .toString('hex')
      .toUpperCase()}`;

  const created: StoredInventoryItem = {
    id: `item-${crypto.randomUUID().slice(0, 8)}`,
    sku,
    title,
    category,
    sellPrice,
    costPrice,
    quantity,
    condition,
    imageUrl,
    description,
    featured,
    createdAt: new Date().toISOString(),
    soldCount: 0,
    realizedRevenue: 0,
    realizedCost: 0,
  };

  dbState.inventory.unshift(created);
  saveDatabase(dbState);
  res.status(201).json({ item: created });
});

// Owner Update Inventory Item
app.put('/api/owner/inventory/:id', requireOwnerAuth, (req, res) => {
  const id = sanitizeString(req.params.id, 64);
  const existing = dbState.inventory.find((i) => i.id === id);
  if (!existing) {
    res.status(404).json({ error: 'Inventory item not found.' });
    return;
  }

  if (req.body?.title !== undefined) {
    const title = sanitizeString(req.body.title, 140);
    if (!title) {
      res.status(400).json({ error: 'Item title cannot be empty.' });
      return;
    }
    existing.title = title;
  }
  if (req.body?.category !== undefined) {
    const category = sanitizeString(req.body.category, 60);
    if (category) existing.category = category;
  }
  if (req.body?.sku !== undefined) {
    const sku = sanitizeString(req.body.sku, 40);
    if (sku) existing.sku = sku;
  }
  if (req.body?.sellPrice !== undefined) {
    const val = sanitizePositiveNumber(req.body.sellPrice, -1);
    if (val < 0) {
      res.status(400).json({ error: 'Sell price must be non-negative.' });
      return;
    }
    existing.sellPrice = val;
  }
  if (req.body?.costPrice !== undefined) {
    const val = sanitizePositiveNumber(req.body.costPrice, -1);
    if (val < 0) {
      res.status(400).json({ error: 'Cost paid must be non-negative.' });
      return;
    }
    existing.costPrice = val;
  }
  if (req.body?.quantity !== undefined) {
    const qty = sanitizeInt(req.body.quantity, -1);
    if (qty < 0) {
      res.status(400).json({ error: 'Quantity must be 0 or greater.' });
      return;
    }
    existing.quantity = qty;
  }
  if (req.body?.condition !== undefined) {
    existing.condition = sanitizeString(req.body.condition, 40);
  }
  if (req.body?.description !== undefined) {
    existing.description = sanitizeString(req.body.description, 600);
  }
  if (req.body?.featured !== undefined) {
    existing.featured = Boolean(req.body.featured);
  }
  if (req.body?.imageUrl !== undefined) {
    const url = sanitizeString(req.body.imageUrl, 500);
    if (url && !isSafeImageUrl(url)) {
      res.status(400).json({ error: 'Image URL must use https://, http://, or an uploaded asset.' });
      return;
    }
    existing.imageUrl = url;
  }

  saveDatabase(dbState);
  res.json({ item: existing });
});

// Owner Delete Inventory Item
app.delete('/api/owner/inventory/:id', requireOwnerAuth, (req, res) => {
  const id = sanitizeString(req.params.id, 64);
  const idx = dbState.inventory.findIndex((i) => i.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Inventory item not found.' });
    return;
  }
  dbState.inventory.splice(idx, 1);
  // Clean up any custom discount mappings referencing removed item
  for (const rule of dbState.discountRules) {
    if (id in rule.customItemPrices) {
      delete rule.customItemPrices[id];
    }
    if (rule.customItemOverrides && id in rule.customItemOverrides) {
      delete rule.customItemOverrides[id];
    }
  }
  saveDatabase(dbState);
  res.json({ ok: true });
});

// Clean up custom overrides referencing deleted inventory items
function serializeOwnerDiscountRule(rule: StoredDiscountRule): DiscountRuleOwnerView {
  return {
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
  };
}

function validateAndBuildDiscountFields(
  body: Record<string, unknown>,
  requirePassword: boolean,
  excludeRuleId?: string,
):
  | {
      error: string;
      status: number;
    }
  | {
      label: string;
      password: string;
      baseScope: DiscountBaseScope;
      scope: 'all' | 'category' | 'custom';
      discountType: 'percent' | 'fixed';
      discountValue: number;
      targetCategories: string[];
      customItemOverrides: Record<string, CustomItemOverride>;
      customItemPrices: Record<string, number>;
    } {
  const label = sanitizeString(body?.label, 80);
  const password = sanitizeString(body?.password, 128);
  const rawBaseScope = sanitizeString(body?.baseScope ?? body?.scope, 20);
  const baseScope: DiscountBaseScope =
    rawBaseScope === 'all' || rawBaseScope === 'category' ? rawBaseScope : 'none';
  const discountType: 'percent' | 'fixed' =
    body?.discountType === 'fixed' ? 'fixed' : 'percent';
  const discountValue = sanitizePositiveNumber(body?.discountValue, 0);

  if (!label) {
    return { status: 400, error: 'Discount label is required.' };
  }
  if (requirePassword && password.length < 3) {
    return { status: 400, error: 'Discount password must be at least 3 characters.' };
  }
  if (!requirePassword && password.length > 0 && password.length < 3) {
    return { status: 400, error: 'New discount password must be at least 3 characters.' };
  }

  if (password.length > 0) {
    const duplicate = dbState.discountRules.some(
      (r) => r.id !== excludeRuleId && verifySecret(password, r.passwordSalt, r.passwordHash),
    );
    if (duplicate) {
      return { status: 409, error: 'Another discount rule already uses that password.' };
    }
  }

  const targetCategories: string[] = [];
  if (baseScope === 'category' && Array.isArray(body?.targetCategories)) {
    for (const c of body.targetCategories) {
      const clean = sanitizeString(c, 60);
      if (clean) targetCategories.push(clean);
    }
    if (targetCategories.length === 0) {
      return { status: 400, error: 'Select at least one product type for the category discount.' };
    }
  }

  if (baseScope !== 'none') {
    if (discountType === 'percent' && (discountValue <= 0 || discountValue > 95)) {
      return { status: 400, error: 'Percentage discount must be between 1% and 95%.' };
    }
    if (discountType === 'fixed' && discountValue <= 0) {
      return { status: 400, error: 'Fixed dollar discount must be greater than $0.' };
    }
  }

  const customItemOverrides: Record<string, CustomItemOverride> = {};
  const customItemPrices: Record<string, number> = {};

  if (body?.customItemOverrides && typeof body.customItemOverrides === 'object' && !Array.isArray(body.customItemOverrides)) {
    for (const [itemId, rawEntry] of Object.entries(body.customItemOverrides as Record<string, unknown>)) {
      const inv = dbState.inventory.find((i) => i.id === itemId);
      if (!inv || !rawEntry || typeof rawEntry !== 'object') continue;
      const entryObj = rawEntry as Record<string, unknown>;
      const mode: 'price' | 'percent' = entryObj.mode === 'percent' ? 'percent' : 'price';
      const val = sanitizePositiveNumber(entryObj.value, -1);
      if (mode === 'percent') {
        if (val > 0 && val <= 99) {
          customItemOverrides[itemId] = { mode: 'percent', value: val };
          customItemPrices[itemId] = roundCurrency(Math.max(0, inv.sellPrice * (1 - val / 100)));
        }
      } else {
        if (val >= 0 && val < inv.sellPrice) {
          customItemOverrides[itemId] = { mode: 'price', value: val };
          customItemPrices[itemId] = val;
        }
      }
    }
  } else if (body?.customItemPrices && typeof body.customItemPrices === 'object' && !Array.isArray(body.customItemPrices)) {
    for (const [itemId, rawPrice] of Object.entries(body.customItemPrices as Record<string, unknown>)) {
      const inv = dbState.inventory.find((i) => i.id === itemId);
      const price = sanitizePositiveNumber(rawPrice, -1);
      if (inv && price >= 0 && price < inv.sellPrice) {
        customItemOverrides[itemId] = { mode: 'price', value: price };
        customItemPrices[itemId] = price;
      }
    }
  }

  if (baseScope === 'none' && Object.keys(customItemOverrides).length === 0) {
    return {
      status: 400,
      error: 'Configure a store/category discount or select at least one custom item override.',
    };
  }

  const legacyScope: 'all' | 'category' | 'custom' =
    baseScope === 'none' ? 'custom' : baseScope;

  return {
    label,
    password,
    baseScope,
    scope: legacyScope,
    discountType,
    discountValue: baseScope === 'none' ? 0 : discountValue,
    targetCategories,
    customItemOverrides,
    customItemPrices,
  };
}

// Owner Create Discount Password Rule
app.post('/api/owner/discounts', requireOwnerAuth, (req, res) => {
  const parsed = validateAndBuildDiscountFields(req.body ?? {}, true);
  if ('error' in parsed) {
    res.status(parsed.status).json({ error: parsed.error });
    return;
  }

  const { salt, hash } = hashSecret(parsed.password);
  const created: StoredDiscountRule = {
    id: `disc-${crypto.randomUUID().slice(0, 8)}`,
    label: parsed.label,
    codeHint: maskPasswordHint(parsed.password),
    passwordSalt: salt,
    passwordHash: hash,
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

  dbState.discountRules.unshift(created);
  saveDatabase(dbState);

  res.status(201).json({ rule: serializeOwnerDiscountRule(created) });
});

// Owner Edit Discount Password Rule
app.put('/api/owner/discounts/:id', requireOwnerAuth, (req, res) => {
  const id = sanitizeString(req.params.id, 64);
  const rule = dbState.discountRules.find((r) => r.id === id);
  if (!rule) {
    res.status(404).json({ error: 'Discount rule not found.' });
    return;
  }

  const parsed = validateAndBuildDiscountFields(req.body ?? {}, false, id);
  if ('error' in parsed) {
    res.status(parsed.status).json({ error: parsed.error });
    return;
  }

  rule.label = parsed.label;
  rule.baseScope = parsed.baseScope;
  rule.scope = parsed.scope;
  rule.discountType = parsed.discountType;
  rule.discountValue = parsed.discountValue;
  rule.targetCategories = parsed.targetCategories;
  rule.customItemOverrides = parsed.customItemOverrides;
  rule.customItemPrices = parsed.customItemPrices;

  if (parsed.password) {
    const { salt, hash } = hashSecret(parsed.password);
    rule.passwordSalt = salt;
    rule.passwordHash = hash;
    rule.codeHint = maskPasswordHint(parsed.password);
  }

  saveDatabase(dbState);
  res.json({ rule: serializeOwnerDiscountRule(rule) });
});

// Owner Toggle Discount Active Status
app.patch('/api/owner/discounts/:id', requireOwnerAuth, (req, res) => {
  const id = sanitizeString(req.params.id, 64);
  const rule = dbState.discountRules.find((r) => r.id === id);
  if (!rule) {
    res.status(404).json({ error: 'Discount rule not found.' });
    return;
  }
  if (req.body?.active !== undefined) {
    rule.active = Boolean(req.body.active);
  }
  saveDatabase(dbState);
  res.json({ ok: true, active: rule.active });
});

// Owner Delete Discount Rule
app.delete('/api/owner/discounts/:id', requireOwnerAuth, (req, res) => {
  const id = sanitizeString(req.params.id, 64);
  const idx = dbState.discountRules.findIndex((r) => r.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Discount rule not found.' });
    return;
  }
  dbState.discountRules.splice(idx, 1);
  saveDatabase(dbState);
  res.json({ ok: true });
});

// Owner Update Receipt Status (and optionally deduct stock & record realized profit)
app.patch('/api/owner/receipts/:id', requireOwnerAuth, (req, res) => {
  const id = sanitizeString(req.params.id, 64);
  const receipt = dbState.receipts.find((r) => r.id === id);
  if (!receipt) {
    res.status(404).json({ error: 'Receipt not found.' });
    return;
  }
  const nextStatus = sanitizeString(req.body?.status, 24) as ReceiptStatus;
  if (nextStatus !== 'Pending' && nextStatus !== 'Completed' && nextStatus !== 'Cancelled') {
    res.status(400).json({ error: 'Invalid receipt status.' });
    return;
  }

  const deductStock = Boolean(req.body?.deductStock);
  if (receipt.status !== 'Completed' && nextStatus === 'Completed' && deductStock) {
    for (const line of receipt.items) {
      const inv = dbState.inventory.find((i) => i.id === line.itemId);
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

  receipt.status = nextStatus;
  saveDatabase(dbState);
  res.json({ receipt });
});

// Ensure unmatched /api/* endpoints return JSON rather than HTML fallback
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Return JSON errors for API routes instead of Express's default HTML error page
app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  const status =
    typeof err === 'object' &&
    err !== null &&
    'status' in err &&
    typeof (err as { status: unknown }).status === 'number'
      ? (err as { status: number }).status
      : 500;
  if (req.path.startsWith('/api')) {
    const message =
      status === 413
        ? 'Uploaded payload is too large.'
        : status === 400
        ? 'Invalid JSON request body.'
        : 'Internal server error.';
    res.status(status).json({ error: message });
    return;
  }
  res.status(status).send('Internal server error.');
});

// Attach Vite dev middleware or serve production static files
async function startServer(): Promise<void> {
  const runningUnderTsx =
    process.argv.some((arg) => arg.includes('tsx')) ||
    process.execArgv.some((arg) => arg.includes('tsx')) ||
    process.env.npm_lifecycle_event === 'dev';
  const distDir = path.resolve(ROOT_DIR, 'dist');
  const distIndexExists = fs.existsSync(path.resolve(distDir, 'index.html'));
  const isProduction =
    process.env.NODE_ENV === 'production' ||
    process.env.npm_lifecycle_event === 'start' ||
    (!runningUnderTsx && process.env.NODE_ENV !== 'development' && distIndexExists);

  if (isProduction) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Sail Fossil Cards & More server running on http://0.0.0.0:${PORT}`);
  });
}

export { app };
export default app;

if (!IS_SERVERLESS) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
