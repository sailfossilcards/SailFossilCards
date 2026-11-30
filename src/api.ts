import {
  buildPublishableStoreDataStatic,
  changeOwnerPasswordStatic,
  createDiscountRuleStatic,
  createInventoryItemStatic,
  createPhotoTemplateStatic,
  deleteDiscountRuleStatic,
  deleteInventoryItemStatic,
  deletePhotoTemplateStatic,
  fetchCatalogStatic,
  fetchOwnerDashboardStatic,
  fetchOwnerStatusStatic,
  fetchOwnerUploadsStatic,
  generateOrderReceiptStatic,
  importStoreOrBackupFileStatic,
  loginOwnerStatic,
  logoutOwnerStatic,
  recordUploadedImageStatic,
  resetDraftToPublishedStatic,
  setupOwnerPasswordStatic,
  syncToSiteFileStatic,
  toggleDiscountRuleStatic,
  unlockDiscountPasswordStatic,
  updateDiscountRuleStatic,
  updateInventoryItemStatic,
  updateReceiptStatusStatic,
  updateStorefrontHeroImageStatic,
  type PublishedStoreDataFile,
} from './store/staticStore';
import type {
  ActiveDiscountInfo,
  CatalogResponse,
  DiscountRulePayload,
  FulfillmentMethod,
  ItemCondition,
  OrderReceipt,
  OwnerDashboardResponse,
  PhotoTemplate,
  ReceiptStatus,
  UploadedImageAsset,
} from './types';
import { compressImageFileToDataUrl } from './utils/imageProcessor';

export async function fetchCatalog(discountToken: string | null): Promise<CatalogResponse> {
  return fetchCatalogStatic(discountToken);
}

export async function unlockDiscountPassword(password: string): Promise<{
  discountToken: string;
  discount: ActiveDiscountInfo;
}> {
  return unlockDiscountPasswordStatic(password);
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
  return generateOrderReceiptStatic(payload, discountToken);
}

export async function fetchOwnerStatus(): Promise<{ configured: boolean; envManaged: boolean }> {
  return fetchOwnerStatusStatic();
}

export async function setupOwnerPassword(password: string): Promise<{ token: string }> {
  return setupOwnerPasswordStatic(password);
}

export async function loginOwner(password: string): Promise<{ token: string }> {
  return loginOwnerStatic(password);
}

export function logoutOwner(): void {
  logoutOwnerStatic();
}

export async function changeOwnerPassword(
  token: string,
  currentPassword: string,
  newPassword: string,
): Promise<{ ok: boolean }> {
  return changeOwnerPasswordStatic(token, currentPassword, newPassword);
}

export async function fetchOwnerDashboard(token: string): Promise<OwnerDashboardResponse> {
  return fetchOwnerDashboardStatic(token);
}

export async function uploadProductImageFile(
  token: string,
  file: File,
  options?: { maxWidth?: number; maxHeight?: number; quality?: number },
): Promise<{ imageUrl: string }> {
  const dataUrl = await compressImageFileToDataUrl(file, options);
  const stored = await recordUploadedImageStatic(token, dataUrl);
  return { imageUrl: stored };
}

export async function updateStorefrontHeroImage(
  token: string,
  heroImageUrl: string,
): Promise<{ heroImageUrl: string }> {
  return updateStorefrontHeroImageStatic(token, heroImageUrl);
}

export async function fetchOwnerUploads(
  token: string,
): Promise<{ images: UploadedImageAsset[] }> {
  return fetchOwnerUploadsStatic(token);
}

export async function createPhotoTemplate(
  token: string,
  payload: { name: string; imageUrl: string },
): Promise<{ template: PhotoTemplate }> {
  return createPhotoTemplateStatic(token, payload);
}

export async function deletePhotoTemplate(
  token: string,
  id: string,
): Promise<{ ok: boolean }> {
  return deletePhotoTemplateStatic(token, id);
}

export async function syncStoreDataToFile(
  token: string,
): Promise<{ writtenToFile: boolean; updatedAt: string; itemCount: number; errorReason?: string }> {
  return syncToSiteFileStatic(token);
}

export async function exportPublishableStoreData(
  token: string,
): Promise<PublishedStoreDataFile> {
  return buildPublishableStoreDataStatic(token);
}

export async function importStoreOrBackupFile(
  token: string,
  parsedJson: unknown,
): Promise<{ restoredItems: number }> {
  return importStoreOrBackupFileStatic(token, parsedJson);
}

export async function resetDraftToPublished(token: string): Promise<void> {
  return resetDraftToPublishedStatic(token);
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
  return createInventoryItemStatic(token, payload);
}

export async function updateInventoryItem(
  token: string,
  id: string,
  payload: Partial<InventoryItemPayload>,
): Promise<{ item: unknown }> {
  return updateInventoryItemStatic(token, id, payload);
}

export async function deleteInventoryItem(token: string, id: string): Promise<{ ok: boolean }> {
  return deleteInventoryItemStatic(token, id);
}

export async function createDiscountRule(
  token: string,
  payload: DiscountRulePayload,
): Promise<{ rule: unknown }> {
  return createDiscountRuleStatic(token, payload);
}

export async function updateDiscountRule(
  token: string,
  id: string,
  payload: DiscountRulePayload,
): Promise<{ rule: unknown }> {
  return updateDiscountRuleStatic(token, id, payload);
}

export async function toggleDiscountRule(
  token: string,
  id: string,
  active: boolean,
): Promise<{ ok: boolean; active: boolean }> {
  return toggleDiscountRuleStatic(token, id, active);
}

export async function deleteDiscountRule(token: string, id: string): Promise<{ ok: boolean }> {
  return deleteDiscountRuleStatic(token, id);
}

export async function updateReceiptStatus(
  token: string,
  id: string,
  status: ReceiptStatus,
  deductStock: boolean,
): Promise<{ receipt: OrderReceipt }> {
  return updateReceiptStatusStatic(token, id, status, deductStock);
}
