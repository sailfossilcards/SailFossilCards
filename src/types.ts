export type ItemCondition = string;

export const DEFAULT_CATEGORIES = [
  'Manga',
  'Funko',
  'Figures',
  'Trading Cards',
] as const;

export const ITEM_CONDITIONS: string[] = [
  'Mint',
  'Near Mint',
  'Sealed',
  'Boxed',
  'Opened',
];

export interface PublicInventoryItem {
  id: string;
  sku: string;
  title: string;
  category: string;
  sellPrice: number;
  effectivePrice: number;
  discountAppliedLabel: string | null;
  discountSavings: number;
  quantity: number;
  condition: ItemCondition;
  imageUrl: string;
  description: string;
  featured: boolean;
  createdAt: string;
}

export interface PrivateInventoryItem extends PublicInventoryItem {
  costPrice: number;
  soldCount: number;
  realizedRevenue: number;
  realizedCost: number;
}

export interface ActiveDiscountInfo {
  id: string;
  label: string;
  summary: string;
  matchedCount: number;
}

export interface CatalogResponse {
  items: PublicInventoryItem[];
  categories: string[];
  totalRetailValue: number;
  totalUnits: number;
  activeDiscount: ActiveDiscountInfo | null;
  heroImageUrl: string;
}

export type DiscountBaseScope = 'none' | 'all' | 'category';

export interface CustomItemOverride {
  mode: 'price' | 'percent';
  value: number;
}

export interface DiscountRulePayload {
  label: string;
  password?: string;
  baseScope: DiscountBaseScope;
  discountType: 'percent' | 'fixed';
  discountValue: number;
  targetCategories: string[];
  customItemOverrides: Record<string, CustomItemOverride>;
}

export interface DiscountRuleOwnerView {
  id: string;
  label: string;
  codeHint: string;
  active: boolean;
  baseScope: DiscountBaseScope;
  discountType: 'percent' | 'fixed';
  discountValue: number;
  scope: 'all' | 'category' | 'custom';
  targetCategories: string[];
  customItemPrices: Record<string, number>;
  customItemOverrides: Record<string, CustomItemOverride>;
  createdAt: string;
  usageCount: number;
}

export interface ReceiptItem {
  itemId: string;
  sku: string;
  title: string;
  category: string;
  condition: ItemCondition;
  quantity: number;
  unitRegularPrice: number;
  unitFinalPrice: number;
  lineTotal: number;
  lineSavings: number;
}

export type ReceiptStatus = 'Pending' | 'Completed' | 'Cancelled';
export type FulfillmentMethod = 'Local Pickup' | 'Shipping Inquiry';

export interface OrderReceipt {
  id: string;
  createdAt: string;
  buyerName: string;
  buyerContact: string;
  fulfillmentMethod: FulfillmentMethod;
  notes: string;
  discountLabel: string | null;
  items: ReceiptItem[];
  regularSubtotal: number;
  discountSavings: number;
  totalAmount: number;
  status: ReceiptStatus;
}

export interface OwnerSummaryMetrics {
  totalRetailValue: number;
  totalCostBasis: number;
  totalProjectedProfit: number;
  overallMarginPercent: number;
  totalUnits: number;
  uniqueSkus: number;
  realizedRevenue: number;
  realizedCost: number;
  realizedProfit: number;
}

export interface PhotoTemplate {
  id: string;
  name: string;
  imageUrl: string;
  createdAt: string;
}

export interface OwnerDashboardResponse {
  items: PrivateInventoryItem[];
  categories: string[];
  summary: OwnerSummaryMetrics;
  discountRules: DiscountRuleOwnerView[];
  receipts: OrderReceipt[];
  envManaged: boolean;
  heroImageUrl: string;
  photoTemplates: PhotoTemplate[];
  hasUnpublishedChanges?: boolean;
  publishedUpdatedAt?: string | null;
  publishedItemCount?: number;
  fileSyncAvailable?: boolean;
  lastFileSyncError?: string | null;
}

export interface UploadedImageAsset {
  filename: string;
  url: string;
  uploadedAt: string;
}

export interface OwnerBackupSnapshot {
  version: number;
  savedAt: string;
  explicitlyEmpty?: boolean;
  heroImageUrl: string;
  items: PrivateInventoryItem[];
  receipts: OrderReceipt[];
  photoTemplates?: PhotoTemplate[];
}

