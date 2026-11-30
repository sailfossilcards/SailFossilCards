import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import {
  Check,
  Download,
  Edit3,
  FolderUp,
  GitBranch,
  Key,
  Lock,
  Minus,
  Plus,
  Receipt,
  RotateCcw,
  Save,
  Search,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  changeOwnerPassword,
  createPhotoTemplate,
  deleteInventoryItem,
  deletePhotoTemplate,
  exportPublishableStoreData,
  fetchOwnerDashboard,
  fetchOwnerUploads,
  importStoreOrBackupFile,
  resetDraftToPublished,
  syncStoreDataToFile,
  updateInventoryItem,
  updateReceiptStatus,
  updateStorefrontHeroImage,
  uploadProductImageFile,
} from '../../api';
import type {
  OrderReceipt,
  OwnerDashboardResponse,
  PrivateInventoryItem,
  UploadedImageAsset,
} from '../../types';
import { formatCurrency, formatDateTime } from '../../utils/format';
import { ProductImage } from '../ProductImage';
import { DiscountManager } from './DiscountManager';
import { InventoryFormModal } from './InventoryFormModal';

type OwnerTab = 'ledger' | 'storefront' | 'templates' | 'discounts' | 'receipts';

const DEFAULT_HERO_IMAGE = '/assets/aistudio/Pfp_test_4f751b2c.png';

interface OwnerVaultProps {
  token: string;
  onLogout: () => void;
  onCatalogChanged: () => void;
  onViewReceipt: (receipt: OrderReceipt) => void;
}

export function OwnerVault({
  token,
  onLogout,
  onCatalogChanged,
  onViewReceipt,
}: OwnerVaultProps) {
  const [data, setData] = useState<OwnerDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<OwnerTab>('ledger');

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');

  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<PrivateInventoryItem | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [pwStatus, setPwStatus] = useState<string | null>(null);

  const [heroImageDraft, setHeroImageDraft] = useState(DEFAULT_HERO_IMAGE);
  const [uploadedImages, setUploadedImages] = useState<UploadedImageAsset[]>([]);
  const [uploadingHero, setUploadingHero] = useState(false);
  const [savingHero, setSavingHero] = useState(false);
  const [heroFeedback, setHeroFeedback] = useState<string | null>(null);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const [importingBackup, setImportingBackup] = useState(false);
  const [savingToFile, setSavingToFile] = useState(false);
  const [tplName, setTplName] = useState('');
  const [tplImageUrl, setTplImageUrl] = useState('');
  const [uploadingTpl, setUploadingTpl] = useState(false);
  const [savingTpl, setSavingTpl] = useState(false);
  const [tplFeedback, setTplFeedback] = useState<string | null>(null);
  const [tplError, setTplError] = useState<string | null>(null);
  const [draggingJson, setDraggingJson] = useState(false);

  const loadDashboard = useCallback(async () => {
    try {
      const [res, uploadsRes] = await Promise.all([
        fetchOwnerDashboard(token),
        fetchOwnerUploads(token).catch(() => ({ images: [] as UploadedImageAsset[] })),
      ]);
      setUploadedImages(uploadsRes.images);
      setData(res);
      if (res.heroImageUrl) {
        setHeroImageDraft(res.heroImageUrl);
      }
      setError(null);
    } catch (err) {
      const status = (err as Error & { status?: number }).status;
      if (status === 401) {
        onLogout();
        return;
      }
      setError(err instanceof Error ? err.message : 'Unable to load owner ledger.');
    } finally {
      setLoading(false);
    }
  }, [token, onLogout]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  function refreshAll() {
    loadDashboard();
    onCatalogChanged();
  }

  async function handleSaveToSiteFile() {
    setSavingToFile(true);
    setError(null);
    try {
      const res = await syncStoreDataToFile(token);
      if (res.writtenToFile) {
        setBackupNotice(
          `Saved ${res.itemCount} item(s), photos, templates, and discounts directly to public/store-data.json! Reminder: publish your changes to GitHub so they show on your live site.`,
        );
      } else {
        setError(
          res.errorReason ||
            'Saved to this browser only because site files cannot be written from the deployed host. Edit & save inside the AI Studio workspace preview, then publish to GitHub.',
        );
      }
      refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save to site file.');
      refreshAll();
    } finally {
      setSavingToFile(false);
    }
  }

  async function handleExportStoreData() {
    try {
      const snapshot = await exportPublishableStoreData(token);
      const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'store-data.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setBackupNotice('Downloaded store-data.json backup copy.');
      refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate store-data.json.');
    }
  }

  async function processImportedJsonFile(file: File) {
    setImportingBackup(true);
    setError(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const res = await importStoreOrBackupFile(token, parsed);
      setBackupNotice(`Loaded ${res.restoredItems} item(s) and storefront settings into Admin.`);
      refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load JSON file.');
    } finally {
      setImportingBackup(false);
    }
  }

  async function handleImportBackupFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processImportedJsonFile(file);
  }

  async function handleDropJsonFile(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDraggingJson(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    await processImportedJsonFile(file);
  }

  async function handleResetDraft() {
    try {
      await resetDraftToPublished(token);
      setBackupNotice('Reloaded inventory and settings from the currently published public/store-data.json.');
      refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset draft.');
    }
  }

  async function handleQuickStock(item: PrivateInventoryItem, delta: number) {
    const nextQty = Math.max(0, item.quantity + delta);
    if (nextQty === item.quantity) return;
    try {
      await updateInventoryItem(token, item.id, { quantity: nextQty });
      refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to adjust stock.');
    }
  }

  async function handleDeleteItem(id: string) {
    try {
      await deleteInventoryItem(token, id);
      setConfirmDeleteId(null);
      refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete item.');
    }
  }

  async function handleReceiptAction(
    receiptId: string,
    status: 'Completed' | 'Cancelled',
    deductStock: boolean,
  ) {
    try {
      await updateReceiptStatus(token, receiptId, status, deductStock);
      refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update receipt.');
    }
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    setPwStatus(null);
    try {
      await changeOwnerPassword(token, currentPw, newPw);
      setCurrentPw('');
      setNewPw('');
      setPwStatus('Password updated.');
      setTimeout(() => {
        setPasswordModalOpen(false);
        setPwStatus(null);
      }, 1000);
    } catch (err) {
      setPwStatus(err instanceof Error ? err.message : 'Unable to update password.');
    }
  }

  async function handleToggleFeatured(item: PrivateInventoryItem) {
    try {
      await updateInventoryItem(token, item.id, { featured: !item.featured });
      refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update promoted status.');
    }
  }

  async function handleHeroFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingHero(true);
    setHeroFeedback(null);
    try {
      const uploaded = await uploadProductImageFile(token, file, {
        maxWidth: 1400,
        maxHeight: 900,
        quality: 0.84,
      });
      const saved = await updateStorefrontHeroImage(token, uploaded.imageUrl);
      setHeroImageDraft(saved.heroImageUrl);
      setHeroFeedback('Front page image saved to public/store-data.json — publish to GitHub to show on the live site.');
      refreshAll();
    } catch (err) {
      setHeroFeedback(err instanceof Error ? err.message : 'Unable to upload hero image.');
    } finally {
      setUploadingHero(false);
    }
  }

  async function handleSaveHeroUrl(urlToSave: string) {
    setSavingHero(true);
    setHeroFeedback(null);
    try {
      const saved = await updateStorefrontHeroImage(token, urlToSave.trim());
      setHeroImageDraft(saved.heroImageUrl);
      setHeroFeedback('Front page image saved to public/store-data.json — publish to GitHub to show on the live site.');
      refreshAll();
    } catch (err) {
      setHeroFeedback(err instanceof Error ? err.message : 'Unable to save front page image.');
    } finally {
      setSavingHero(false);
    }
  }

  async function handleTemplateFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingTpl(true);
    setTplError(null);
    setTplFeedback(null);
    try {
      const uploaded = await uploadProductImageFile(token, file, {
        maxWidth: 1000,
        maxHeight: 1000,
        quality: 0.82,
      });
      setTplImageUrl(uploaded.imageUrl);
    } catch (err) {
      setTplError(err instanceof Error ? err.message : 'Unable to upload template photo.');
    } finally {
      setUploadingTpl(false);
    }
  }

  async function handleCreateTemplate(e: FormEvent) {
    e.preventDefault();
    setTplError(null);
    setTplFeedback(null);
    if (!tplName.trim()) {
      setTplError('Give this photo template a name.');
      return;
    }
    if (!tplImageUrl.trim()) {
      setTplError('Upload a photo or paste an image URL first.');
      return;
    }
    setSavingTpl(true);
    try {
      await createPhotoTemplate(token, {
        name: tplName.trim(),
        imageUrl: tplImageUrl.trim(),
      });
      setTplName('');
      setTplImageUrl('');
      setTplFeedback('Photo template saved — available for quick select when adding products.');
      refreshAll();
    } catch (err) {
      setTplError(err instanceof Error ? err.message : 'Unable to save photo template.');
    } finally {
      setSavingTpl(false);
    }
  }

  async function handleDeleteTemplate(id: string) {
    try {
      await deletePhotoTemplate(token, id);
      refreshAll();
    } catch (err) {
      setTplError(err instanceof Error ? err.message : 'Unable to delete photo template.');
    }
  }

  const categoryBreakdown = useMemo(() => {
    if (!data) return [];
    const map = new Map<
      string,
      { category: string; skus: number; units: number; cost: number; retail: number; profit: number }
    >();
    for (const item of data.items) {
      const existing = map.get(item.category) ?? {
        category: item.category,
        skus: 0,
        units: 0,
        cost: 0,
        retail: 0,
        profit: 0,
      };
      existing.skus += 1;
      existing.units += item.quantity;
      existing.cost += item.costPrice * item.quantity;
      existing.retail += item.sellPrice * item.quantity;
      existing.profit += (item.sellPrice - item.costPrice) * item.quantity;
      map.set(item.category, existing);
    }
    return Array.from(map.values()).sort((a, b) => b.retail - a.retail);
  }, [data]);

  const filteredItems = useMemo(() => {
    if (!data) return [];
    const q = searchQuery.trim().toLowerCase();
    return data.items.filter((item) => {
      if (
        categoryFilter !== 'All' &&
        item.category.toLowerCase() !== categoryFilter.toLowerCase()
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [data, searchQuery, categoryFilter]);

  if (loading && !data) {
    return (
      <main className="max-w-[1280px] mx-auto px-6 py-10 space-y-6">
        <div className="h-12 bg-white border border-[#E5E5E0] rounded-lg animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-24 bg-white border border-[#E5E5E0] rounded-lg animate-pulse" />
          ))}
        </div>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="max-w-[1280px] mx-auto px-6 py-12">
        <div className="p-8 bg-white border border-[#E5E5E0] rounded-lg text-center space-y-3">
          <p className="text-sm font-medium text-[#141413]">{error || 'Unable to load Admin portal.'}</p>
          <button
            type="button"
            onClick={loadDashboard}
            className="px-4 py-2 text-xs font-medium text-white bg-[#141413] rounded-md cursor-pointer"
          >
            Retry
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="max-w-[1280px] mx-auto px-6 py-8 pb-20 space-y-8">
      {/* Top GitHub Publish Reminder & Direct File Save */}
      <section
        onDragOver={(e) => {
          e.preventDefault();
          setDraggingJson(true);
        }}
        onDragLeave={() => setDraggingJson(false)}
        onDrop={handleDropJsonFile}
        className={`rounded-lg border p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition-colors ${
          draggingJson
            ? 'bg-[#FFF5F4] border-[#C83226]'
            : data.fileSyncAvailable
            ? 'bg-[#FFFBEB] border-[#F59E0B]/60'
            : 'bg-white border-[#E5E5E0]'
        }`}
      >
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <GitBranch
              className={`w-4 h-4 shrink-0 ${
                data.fileSyncAvailable ? 'text-[#B45309]' : 'text-[#5C5C58]'
              }`}
              aria-hidden="true"
            />
            <span
              className={`text-xs font-bold ${
                data.fileSyncAvailable ? 'text-[#92400E]' : 'text-[#141413]'
              }`}
            >
              {data.fileSyncAvailable
                ? 'Reminder: Publish your changes to GitHub so they show on the live site.'
                : 'Reminder: Changes here are saved in this browser only.'}
            </span>
            <span className="text-[11px] text-[#141413] font-mono">
              · File has {data.publishedItemCount ?? 0} item{(data.publishedItemCount ?? 0) === 1 ? '' : 's'}
            </span>
            {data.publishedUpdatedAt && (
              <span className="text-[11px] text-[#5C5C58] font-mono">
                · Saved {formatDateTime(data.publishedUpdatedAt)}
              </span>
            )}
          </div>
          <p className="text-xs text-[#5C5C58]">
            {data.fileSyncAvailable ? (
              <>
                Clicking <strong className="text-[#141413]">Save</strong> writes all inventory, photos,
                templates, discounts, and receipts directly to{' '}
                <code className="px-1.5 py-0.5 bg-white/80 border border-[#E5E5E0] rounded text-[11px] font-mono text-[#141413]">
                  public/store-data.json
                </code>
                . Remember to <strong className="text-[#141413]">publish/push to GitHub</strong> afterward so
                visitors see your updates.
              </>
            ) : (
              <>
                {data.lastFileSyncError ||
                  'To update public/store-data.json for all visitors, make and save your edits in the AI Studio workspace preview and publish to GitHub.'}
              </>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {data.hasUnpublishedChanges && (
            <button
              type="button"
              onClick={handleResetDraft}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#5C5C58] hover:text-[#141413] bg-white border border-[#D4D4CE] rounded-md cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset Draft</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleSaveToSiteFile}
            disabled={savingToFile}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#C83226] hover:bg-[#AE291F] disabled:opacity-60 rounded-md cursor-pointer whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{savingToFile ? 'Saving...' : 'Save to Site File'}</span>
          </button>
          <button
            type="button"
            onClick={handleExportStoreData}
            title="Optional backup download"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#141413] bg-white border border-[#D4D4CE] hover:border-[#141413] rounded-md cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Backup JSON</span>
          </button>
        </div>
      </section>

      {/* Workspace Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-[#E5E5E0]">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#141413]">
            Admin — Cost &amp; Profit Ledger
          </h1>
          <p className="text-sm text-[#5C5C58] mt-1">
            Private financial tracking, inventory upload, custom discount passwords, and buyer receipts.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={() => {
              setEditingItem(null);
              setFormOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#C83226] hover:bg-[#AE291F] rounded-md cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Upload Item</span>
          </button>

          <button
            type="button"
            onClick={handleSaveToSiteFile}
            disabled={savingToFile}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#141413] hover:bg-[#2A2A28] disabled:opacity-60 rounded-md cursor-pointer whitespace-nowrap shrink-0"
          >
            <Save className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{savingToFile ? 'Saving...' : 'Save'}</span>
          </button>

          <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#141413] bg-white border border-[#D4D4CE] hover:border-[#141413] rounded-md cursor-pointer whitespace-nowrap shrink-0">
            <FolderUp className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{importingBackup ? 'Loading...' : 'Load File'}</span>
            <input
              type="file"
              accept="application/json,.json"
              onChange={handleImportBackupFile}
              disabled={importingBackup}
              className="sr-only"
            />
          </label>

          {!data.envManaged && (
            <button
              type="button"
              onClick={() => setPasswordModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#141413] bg-white border border-[#D4D4CE] hover:border-[#141413] rounded-md cursor-pointer whitespace-nowrap shrink-0"
            >
              <Key className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Password</span>
            </button>
          )}

          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#141413] bg-white border border-[#D4D4CE] hover:border-[#141413] rounded-md cursor-pointer whitespace-nowrap shrink-0"
          >
            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {backupNotice && (
        <div className="p-3.5 bg-white border border-[#157347]/40 rounded-md flex items-center justify-between gap-3 text-xs text-[#157347]">
          <span>{backupNotice}</span>
          <button
            type="button"
            onClick={() => setBackupNotice(null)}
            className="text-[#5C5C58] hover:text-[#141413] cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div className="p-3.5 bg-white border border-[#C83226] rounded-md text-xs text-[#C83226]">
          {error}
        </div>
      )}

      {/* 4-Column Private Financial Summary */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E5E5E0] rounded-lg p-5">
          <p className="text-xs text-[#5C5C58]">Total Inventory Retail Value</p>
          <p className="font-mono text-2xl font-semibold text-[#141413] tabular-nums mt-1.5">
            {formatCurrency(data.summary.totalRetailValue)}
          </p>
          <p className="text-xs text-[#5C5C58] mt-1 font-mono tabular-nums">
            {data.summary.totalUnits} units across {data.summary.uniqueSkus} SKUs
          </p>
        </div>

        <div className="bg-white border border-[#E5E5E0] rounded-lg p-5">
          <p className="text-xs text-[#5C5C58]">Total Amount Paid (Cost Basis)</p>
          <p className="font-mono text-2xl font-semibold text-[#141413] tabular-nums mt-1.5">
            {formatCurrency(data.summary.totalCostBasis)}
          </p>
          <p className="text-xs text-[#5C5C58] mt-1">Private acquisition cost of current stock</p>
        </div>

        <div className="bg-white border border-[#E5E5E0] rounded-lg p-5">
          <p className="text-xs text-[#5C5C58]">Projected Inventory Profit</p>
          <p
            className={`font-mono text-2xl font-semibold tabular-nums mt-1.5 ${
              data.summary.totalProjectedProfit >= 0 ? 'text-[#157347]' : 'text-[#C83226]'
            }`}
          >
            {formatCurrency(data.summary.totalProjectedProfit)}
          </p>
          <p className="text-xs text-[#5C5C58] mt-1 font-mono tabular-nums">
            {data.summary.overallMarginPercent.toFixed(1)}% gross margin
          </p>
        </div>

        <div className="bg-white border border-[#E5E5E0] rounded-lg p-5">
          <p className="text-xs text-[#5C5C58]">Realized Profit (Completed Sales)</p>
          <p className="font-mono text-2xl font-semibold text-[#157347] tabular-nums mt-1.5">
            {formatCurrency(data.summary.realizedProfit)}
          </p>
          <p className="text-xs text-[#5C5C58] mt-1 font-mono tabular-nums">
            Revenue {formatCurrency(data.summary.realizedRevenue)} · Cost {formatCurrency(data.summary.realizedCost)}
          </p>
        </div>
      </section>

      {/* Owner Workspace Tabs */}
      <div className="flex items-center gap-2 border-b border-[#E5E5E0] overflow-x-auto">
        {[
          { id: 'ledger', label: 'Profit & Inventory Ledger' },
          { id: 'storefront', label: 'Storefront & Promoted' },
          { id: 'templates', label: `Photo Templates (${data.photoTemplates?.length ?? 0})` },
          { id: 'discounts', label: `Discount Passwords (${data.discountRules.length})` },
          { id: 'receipts', label: `Customer Receipts (${data.receipts.length})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id as OwnerTab)}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === tab.id
                ? 'border-[#C83226] text-[#141413]'
                : 'border-transparent text-[#5C5C58] hover:text-[#141413]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'ledger' && (
        <div className="space-y-8">
          {/* Category Valuation Table */}
          <section className="bg-white border border-[#E5E5E0] rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E5E5E0] flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-[#141413]">
                Valuation &amp; Profit by Product Type
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="bg-[#F6F6F4] border-b border-[#E5E5E0] text-left text-xs text-[#5C5C58]">
                    <th className="py-2.5 px-5 font-medium">Product Type</th>
                    <th className="py-2.5 px-4 font-medium text-right">SKUs</th>
                    <th className="py-2.5 px-4 font-medium text-right">Units</th>
                    <th className="py-2.5 px-4 font-medium text-right">Total Paid</th>
                    <th className="py-2.5 px-4 font-medium text-right">Retail Value</th>
                    <th className="py-2.5 px-4 font-medium text-right">Projected Profit</th>
                    <th className="py-2.5 px-5 font-medium text-right">Margin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFEFE9]">
                  {categoryBreakdown.map((row) => {
                    const margin = row.retail > 0 ? (row.profit / row.retail) * 100 : 0;
                    return (
                      <tr key={row.category} className="hover:bg-[#FAFAF8]">
                        <td className="py-3 px-5 font-medium text-[#141413]">{row.category}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#5C5C58]">
                          {row.skus}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#141413]">
                          {row.units}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#141413]">
                          {formatCurrency(row.cost)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#141413]">
                          {formatCurrency(row.retail)}
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-mono font-semibold tabular-nums ${
                            row.profit >= 0 ? 'text-[#157347]' : 'text-[#C83226]'
                          }`}
                        >
                          {formatCurrency(row.profit)}
                        </td>
                        <td className="py-3 px-5 text-right font-mono tabular-nums text-[#5C5C58]">
                          {margin.toFixed(1)}%
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Per-Item Private Cost & Profit Table */}
          <section className="bg-white border border-[#E5E5E0] rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E5E5E0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="font-display text-base font-bold text-[#141413]">
                Itemized Cost &amp; Profit Ledger
              </h2>
              <div className="flex items-center gap-2.5">
                <div className="relative">
                  <Search
                    className="w-3.5 h-3.5 text-[#5C5C58] absolute left-3 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter ledger..."
                    className="pl-8 pr-3 py-1.5 text-xs bg-white border border-[#D4D4CE] rounded-md focus:outline-none focus:border-[#141413]"
                  />
                </div>
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="px-2.5 py-1.5 text-xs bg-white border border-[#D4D4CE] rounded-md"
                >
                  <option value="All">All Types</option>
                  {data.categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {filteredItems.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <p className="text-sm font-medium text-[#141413]">No inventory items match your filter</p>
                <button
                  type="button"
                  onClick={() => {
                    setEditingItem(null);
                    setFormOpen(true);
                  }}
                  className="mt-2 px-4 py-2 text-xs font-medium text-white bg-[#141413] rounded-md cursor-pointer"
                >
                  Upload First Item
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="bg-[#F6F6F4] border-b border-[#E5E5E0] text-left text-xs text-[#5C5C58]">
                      <th className="py-2.5 px-5 font-medium">Item</th>
                      <th className="py-2.5 px-3 font-medium">Type</th>
                      <th className="py-2.5 px-3 font-medium text-center">Promoted</th>
                      <th className="py-2.5 px-3 font-medium text-center">Stock</th>
                      <th className="py-2.5 px-3 font-medium text-right">Paid (Cost)</th>
                      <th className="py-2.5 px-3 font-medium text-right">Sell Price</th>
                      <th className="py-2.5 px-3 font-medium text-right">Unit Profit</th>
                      <th className="py-2.5 px-3 font-medium text-right">Stock Profit</th>
                      <th className="py-2.5 px-5 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFEFE9]">
                    {filteredItems.map((item) => {
                      const unitProfit = item.sellPrice - item.costPrice;
                      const margin =
                        item.sellPrice > 0 ? (unitProfit / item.sellPrice) * 100 : 0;
                      const stockProfit = unitProfit * item.quantity;

                      return (
                        <tr key={item.id} className="hover:bg-[#FAFAF8]">
                          <td className="py-3 px-5">
                            <div className="flex items-center gap-3 min-w-[220px]">
                              <div className="w-11 h-9 rounded overflow-hidden bg-[#F6F6F4] border border-[#E5E5E0] shrink-0">
                                <ProductImage
                                  src={item.imageUrl}
                                  alt={item.title}
                                  category={item.category}
                                  className="w-full h-full object-cover"
                                />
                              </div>
                              <div className="min-w-0">
                                <p className="font-medium text-[#141413] truncate max-w-[260px]">
                                  {item.title}
                                </p>
                                <p className="text-xs text-[#5C5C58] font-mono">
                                  {item.sku}
                                  {item.condition ? ` · ${item.condition}` : ''}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-xs text-[#5C5C58] whitespace-nowrap">
                            {item.category}
                          </td>
                          <td className="py-3 px-3 text-center">
                            <button
                              type="button"
                              onClick={() => handleToggleFeatured(item)}
                              title={item.featured ? 'Remove from Highlighted & Promoted' : 'Highlight & Promote on front page'}
                              aria-label={item.featured ? `Unpromote ${item.title}` : `Promote ${item.title}`}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                                item.featured
                                  ? 'bg-[#C83226]/10 text-[#C83226] border-[#C83226]/30'
                                  : 'bg-white text-[#8A8A84] border-[#E5E5E0] hover:text-[#141413]'
                              }`}
                            >
                              <Star className={`w-3.5 h-3.5 ${item.featured ? 'fill-[#C83226]' : ''}`} aria-hidden="true" />
                              <span>{item.featured ? 'Promoted' : 'Promote'}</span>
                            </button>
                          </td>
                          <td className="py-3 px-3">
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleQuickStock(item, -1)}
                                disabled={item.quantity <= 0}
                                aria-label={`Decrease stock for ${item.title}`}
                                className="p-1 text-[#5C5C58] hover:text-[#141413] disabled:opacity-30 cursor-pointer"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <span className="w-7 text-center font-mono text-xs tabular-nums font-medium">
                                {item.quantity}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleQuickStock(item, 1)}
                                aria-label={`Increase stock for ${item.title}`}
                                className="p-1 text-[#5C5C58] hover:text-[#141413] cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-[#141413]">
                            {formatCurrency(item.costPrice)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-[#141413]">
                            {formatCurrency(item.sellPrice)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums">
                            <span
                              className={
                                unitProfit >= 0 ? 'text-[#157347]' : 'text-[#C83226]'
                              }
                            >
                              {formatCurrency(unitProfit)}
                            </span>
                            <span className="block text-[11px] text-[#5C5C58]">
                              {margin.toFixed(1)}%
                            </span>
                          </td>
                          <td
                            className={`py-3 px-3 text-right font-mono font-semibold tabular-nums ${
                              stockProfit >= 0 ? 'text-[#157347]' : 'text-[#C83226]'
                            }`}
                          >
                            {formatCurrency(stockProfit)}
                          </td>
                          <td className="py-3 px-5 text-right whitespace-nowrap">
                            {confirmDeleteId === item.id ? (
                              <span className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteItem(item.id)}
                                  className="px-2 py-1 text-xs font-medium text-white bg-[#C83226] rounded cursor-pointer"
                                >
                                  Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-1 text-xs text-[#5C5C58] hover:text-[#141413] cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingItem(item);
                                    setFormOpen(true);
                                  }}
                                  aria-label={`Edit ${item.title}`}
                                  className="p-1.5 text-[#5C5C58] hover:text-[#141413] rounded hover:bg-[#F6F6F4] cursor-pointer"
                                >
                                  <Edit3 className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(item.id)}
                                  aria-label={`Remove ${item.title}`}
                                  className="p-1.5 text-[#5C5C58] hover:text-[#C83226] rounded hover:bg-[#F6F6F4] cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {activeTab === 'storefront' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Replace Front Page Image */}
          <section className="lg:col-span-6 bg-white border border-[#E5E5E0] rounded-lg p-6 space-y-4">
            <div>
              <h2 className="font-display text-lg font-bold text-[#141413]">
                Front Page Hero Image
              </h2>
              <p className="text-xs text-[#5C5C58] mt-1">
                Replace the main showcase photograph shown on the front page of Sail Fossil Cards &amp; More.
              </p>
            </div>

            <div className="aspect-[16/9] rounded-lg overflow-hidden border border-[#E5E5E0] bg-[#F6F6F4]">
              <ProductImage
                src={heroImageDraft}
                alt="Front page hero preview"
                category="Front Page Hero"
                className="w-full h-full object-cover"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <label className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#C83226] hover:bg-[#AE291F] rounded-md cursor-pointer">
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{uploadingHero ? 'Uploading...' : 'Upload New Photo'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleHeroFileChange}
                  disabled={uploadingHero}
                  className="sr-only"
                />
              </label>

              <button
                type="button"
                disabled={savingHero}
                onClick={() => handleSaveHeroUrl(DEFAULT_HERO_IMAGE)}
                className="px-3.5 py-2 text-xs font-medium text-[#141413] bg-[#F6F6F4] border border-[#D4D4CE] hover:bg-[#EFEFE9] rounded-md cursor-pointer"
              >
                Restore Default
              </button>
            </div>

            {uploadedImages.length > 0 && (
              <div className="pt-3 border-t border-[#EFEFE9] space-y-2">
                <p className="text-xs font-medium text-[#141413]">
                  Previously Uploaded Photos ({uploadedImages.length})
                </p>
                <div className="flex flex-wrap gap-2">
                  {uploadedImages.map((img) => {
                    const selected = heroImageDraft === img.url;
                    return (
                      <button
                        key={img.filename}
                        type="button"
                        onClick={() => handleSaveHeroUrl(img.url)}
                        title="Use as front page image"
                        className={`relative w-20 h-14 rounded-md overflow-hidden border-2 transition-all cursor-pointer ${
                          selected ? 'border-[#C83226] ring-1 ring-[#C83226]' : 'border-[#E5E5E0] hover:border-[#141413]'
                        }`}
                      >
                        <img
                          src={img.url}
                          alt={img.filename}
                          className="w-full h-full object-cover"
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="pt-2 border-t border-[#EFEFE9] space-y-2">
              <label htmlFor="hero-url-input" className="block text-xs font-medium text-[#141413]">
                Or paste an https:// image URL
              </label>
              <div className="flex gap-2">
                <input
                  id="hero-url-input"
                  type="text"
                  value={heroImageDraft}
                  onChange={(e) => setHeroImageDraft(e.target.value)}
                  placeholder="https://..."
                  className="flex-1 px-3 py-2 text-xs font-mono bg-white border border-[#D4D4CE] rounded-md focus:outline-none focus:border-[#141413]"
                />
                <button
                  type="button"
                  disabled={savingHero}
                  onClick={() => handleSaveHeroUrl(heroImageDraft)}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#141413] hover:bg-[#2A2A28] disabled:opacity-60 rounded-md cursor-pointer whitespace-nowrap"
                >
                  {savingHero ? 'Saving...' : 'Save URL'}
                </button>
              </div>
              {heroFeedback && (
                <p className="text-xs font-medium text-[#157347]">{heroFeedback}</p>
              )}
            </div>
          </section>

          {/* Highlight & Promote Items */}
          <section className="lg:col-span-6 bg-white border border-[#E5E5E0] rounded-lg p-6 space-y-4">
            <div>
              <h2 className="font-display text-lg font-bold text-[#141413]">
                Highlight &amp; Promote Items
              </h2>
              <p className="text-xs text-[#5C5C58] mt-1">
                Select items to feature in the Highlighted &amp; Promoted storefront showcase and sort to the top of the catalog.
              </p>
            </div>

            {data.items.length === 0 ? (
              <div className="py-10 text-center border border-dashed border-[#D4D4CE] rounded-md">
                <p className="text-sm font-medium text-[#141413]">No inventory items yet</p>
                <p className="text-xs text-[#5C5C58] mt-1">
                  Upload items first, then select which ones to highlight on the front page.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#EFEFE9] max-h-[460px] overflow-y-auto border border-[#E5E5E0] rounded-md">
                {data.items.map((item) => (
                  <div
                    key={item.id}
                    className="p-3.5 flex items-center justify-between gap-3 hover:bg-[#FAFAF8]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-12 h-9 rounded overflow-hidden bg-[#F6F6F4] border border-[#E5E5E0] shrink-0">
                        <ProductImage
                          src={item.imageUrl}
                          alt={item.title}
                          category={item.category}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#141413] truncate">{item.title}</p>
                        <p className="text-xs text-[#5C5C58] font-mono tabular-nums">
                          {item.category} · {formatCurrency(item.sellPrice)} · {item.quantity} in stock
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleToggleFeatured(item)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        item.featured
                          ? 'bg-[#C83226] text-white border-[#C83226]'
                          : 'bg-white text-[#141413] border-[#D4D4CE] hover:border-[#141413]'
                      }`}
                    >
                      <Star className={`w-3.5 h-3.5 ${item.featured ? 'fill-white' : ''}`} aria-hidden="true" />
                      <span>{item.featured ? 'Promoted' : 'Promote'}</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {activeTab === 'templates' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Upload & Name Custom Product Photo Template */}
          <section className="lg:col-span-5 bg-white border border-[#E5E5E0] rounded-lg p-6 space-y-4">
            <div>
              <h2 className="font-display text-lg font-bold text-[#141413]">
                Upload Product Photo Template
              </h2>
              <p className="text-xs text-[#5C5C58] mt-1">
                Upload a photo and name it so you can quick-select it whenever adding new products.
              </p>
            </div>

            <form onSubmit={handleCreateTemplate} className="space-y-4">
              <div>
                <label htmlFor="tpl-name" className="block text-xs font-medium text-[#141413] mb-1">
                  Template Name
                </label>
                <input
                  id="tpl-name"
                  type="text"
                  required
                  value={tplName}
                  onChange={(e) => setTplName(e.target.value)}
                  placeholder="e.g. PSA Slab Display, Manga Bundle Shot"
                  maxLength={80}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#D4D4CE] rounded-md focus:outline-none focus:border-[#141413]"
                />
              </div>

              <div className="aspect-[4/3] rounded-lg overflow-hidden border border-[#E5E5E0] bg-black">
                <ProductImage
                  src={tplImageUrl}
                  alt={tplName || 'Template preview'}
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <label className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#141413] hover:bg-[#2A2A28] rounded-md cursor-pointer">
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{uploadingTpl ? 'Uploading...' : 'Upload Photo'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleTemplateFileChange}
                    disabled={uploadingTpl}
                    className="sr-only"
                  />
                </label>
                {tplImageUrl && (
                  <button
                    type="button"
                    onClick={() => setTplImageUrl('')}
                    className="px-3 py-2 text-xs font-medium text-[#5C5C58] hover:text-[#141413] bg-[#F6F6F4] border border-[#D4D4CE] rounded-md cursor-pointer"
                  >
                    Clear Photo
                  </button>
                )}
              </div>

              <div>
                <label htmlFor="tpl-url" className="block text-xs font-medium text-[#141413] mb-1">
                  Or paste an https:// image URL
                </label>
                <input
                  id="tpl-url"
                  type="text"
                  value={tplImageUrl}
                  onChange={(e) => setTplImageUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-2 text-xs font-mono bg-white border border-[#D4D4CE] rounded-md focus:outline-none focus:border-[#141413]"
                />
              </div>

              {uploadedImages.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <span className="block text-[11px] font-medium text-[#5C5C58]">
                    Pick from Previously Uploaded Photos
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {uploadedImages.map((img) => (
                      <button
                        key={img.filename}
                        type="button"
                        onClick={() => setTplImageUrl(img.url)}
                        className={`w-12 h-9 rounded overflow-hidden border-2 cursor-pointer ${
                          tplImageUrl === img.url
                            ? 'border-[#C83226]'
                            : 'border-[#E5E5E0] hover:border-[#141413]'
                        }`}
                      >
                        <img src={img.url} alt={img.filename} className="w-full h-full object-cover" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {tplError && (
                <p className="text-xs text-[#C83226]" role="alert">
                  {tplError}
                </p>
              )}
              {tplFeedback && (
                <p className="text-xs font-medium text-[#157347]" role="status">
                  {tplFeedback}
                </p>
              )}

              <button
                type="submit"
                disabled={savingTpl || uploadingTpl}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-[#C83226] hover:bg-[#AE291F] disabled:opacity-60 rounded-md cursor-pointer"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>{savingTpl ? 'Saving Template...' : 'Save Photo Template'}</span>
              </button>
            </form>
          </section>

          {/* Saved Custom Product Photo Templates */}
          <section className="lg:col-span-7 bg-white border border-[#E5E5E0] rounded-lg p-6 space-y-4">
            <div>
              <h2 className="font-display text-lg font-bold text-[#141413]">
                Saved Photo Templates ({data.photoTemplates?.length ?? 0})
              </h2>
              <p className="text-xs text-[#5C5C58] mt-1">
                Templates listed here appear as quick-select options inside Upload New Inventory Item.
              </p>
            </div>

            {!data.photoTemplates || data.photoTemplates.length === 0 ? (
              <div className="py-12 text-center border border-dashed border-[#D4D4CE] rounded-md">
                <p className="text-sm font-medium text-[#141413]">No custom photo templates yet</p>
                <p className="text-xs text-[#5C5C58] mt-1">
                  Upload and name a reusable product photo on the left.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {data.photoTemplates.map((tpl) => (
                  <div
                    key={tpl.id}
                    className="border border-[#E5E5E0] rounded-lg overflow-hidden bg-[#FAFAF8] flex flex-col"
                  >
                    <div className="aspect-[4/3] bg-black overflow-hidden">
                      <ProductImage
                        src={tpl.imageUrl}
                        alt={tpl.name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-3.5 flex items-center justify-between gap-2 bg-white border-t border-[#E5E5E0]">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#141413] truncate">{tpl.name}</p>
                        <p className="text-[11px] text-[#5C5C58] truncate font-mono">
                          {formatDateTime(tpl.createdAt)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteTemplate(tpl.id)}
                        aria-label={`Delete template ${tpl.name}`}
                        className="p-1.5 text-[#8A8A84] hover:text-[#C83226] rounded hover:bg-[#F6F6F4] cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {activeTab === 'discounts' && (
        <DiscountManager
          token={token}
          items={data.items}
          categories={data.categories}
          rules={data.discountRules}
          onRefresh={refreshAll}
        />
      )}

      {activeTab === 'receipts' && (
        <section className="bg-white border border-[#E5E5E0] rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E5E5E0]">
            <h2 className="font-display text-base font-bold text-[#141413]">
              Customer Reservation Receipts
            </h2>
            <p className="text-xs text-[#5C5C58] mt-0.5">
              Review generated buyer quotes. Completing a receipt deducts stock and records realized profit.
            </p>
          </div>

          {data.receipts.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <p className="text-sm font-medium text-[#141413]">No customer receipts yet</p>
              <p className="text-xs text-[#5C5C58]">
                When visitors generate a receipt from their cart, it will appear here for fulfillment.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#EFEFE9]">
              {data.receipts.map((receipt) => (
                <div
                  key={receipt.id}
                  className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="font-mono text-sm font-semibold text-[#141413]">
                        {receipt.id}
                      </span>
                      <span className="text-xs text-[#5C5C58]">·</span>
                      <span className="text-sm font-medium text-[#141413]">
                        {receipt.buyerName}
                      </span>
                      {receipt.buyerContact && (
                        <>
                          <span className="text-xs text-[#5C5C58]">·</span>
                          <span className="text-xs text-[#5C5C58]">{receipt.buyerContact}</span>
                        </>
                      )}
                      <span className="text-xs text-[#5C5C58]">·</span>
                      <span
                        className={`text-xs font-medium ${
                          receipt.status === 'Completed'
                            ? 'text-[#157347]'
                            : receipt.status === 'Cancelled'
                            ? 'text-[#C83226]'
                            : 'text-[#B45309]'
                        }`}
                      >
                        {receipt.status}
                      </span>
                    </div>
                    <p className="text-xs text-[#5C5C58]">
                      {formatDateTime(receipt.createdAt)} · {receipt.fulfillmentMethod} ·{' '}
                      {receipt.items.reduce((sum, l) => sum + l.quantity, 0)} item(s)
                      {receipt.discountLabel ? ` · VIP: ${receipt.discountLabel}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-3 flex-wrap">
                    <span className="font-mono text-base font-semibold tabular-nums text-[#141413] mr-2">
                      {formatCurrency(receipt.totalAmount)}
                    </span>

                    <button
                      type="button"
                      onClick={() => onViewReceipt(receipt)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#141413] bg-[#F6F6F4] border border-[#D4D4CE] hover:bg-[#EFEFE9] rounded-md cursor-pointer whitespace-nowrap"
                    >
                      <Receipt className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>View Receipt</span>
                    </button>

                    {receipt.status === 'Pending' && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleReceiptAction(receipt.id, 'Completed', true)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#157347] hover:bg-[#115E3B] rounded-md cursor-pointer whitespace-nowrap"
                        >
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Complete &amp; Deduct Stock</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReceiptAction(receipt.id, 'Cancelled', false)}
                          className="px-3 py-1.5 text-xs font-medium text-[#5C5C58] hover:text-[#C83226] cursor-pointer whitespace-nowrap"
                        >
                          Cancel
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {formOpen && (
        <InventoryFormModal
          token={token}
          categories={data.categories}
          editingItem={editingItem}
          uploadedImages={uploadedImages}
          photoTemplates={data.photoTemplates ?? []}
          onClose={() => {
            setFormOpen(false);
            setEditingItem(null);
          }}
          onSaved={() => {
            if (data.fileSyncAvailable) {
              setBackupNotice(
                'Inventory saved directly to public/store-data.json! Reminder: publish your changes to GitHub so they show on your live site.',
              );
            }
            refreshAll();
          }}
        />
      )}

      {passwordModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="change-pw-title"
        >
          <div className="w-full max-w-sm bg-white border border-[#E5E5E0] rounded-lg shadow-xl p-6">
            <h2 id="change-pw-title" className="font-display text-lg font-bold text-[#141413]">
              Update Owner Password
            </h2>
            <form onSubmit={handleChangePassword} className="space-y-3 mt-4">
              <div>
                <label htmlFor="curr-pw" className="block text-xs font-medium text-[#141413] mb-1">
                  Current Password
                </label>
                <input
                  id="curr-pw"
                  type="password"
                  required
                  value={currentPw}
                  onChange={(e) => setCurrentPw(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#D4D4CE] rounded-md"
                />
              </div>
              <div>
                <label htmlFor="new-pw" className="block text-xs font-medium text-[#141413] mb-1">
                  New Password (min 6 chars)
                </label>
                <input
                  id="new-pw"
                  type="password"
                  required
                  minLength={6}
                  value={newPw}
                  onChange={(e) => setNewPw(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#D4D4CE] rounded-md"
                />
              </div>
              {pwStatus && <p className="text-xs text-[#141413]">{pwStatus}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPasswordModalOpen(false)}
                  className="px-3 py-1.5 text-xs text-[#5C5C58] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 text-xs font-semibold text-white bg-[#141413] rounded-md cursor-pointer"
                >
                  Save Password
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
