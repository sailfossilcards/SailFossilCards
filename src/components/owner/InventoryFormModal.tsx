import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Upload, X } from 'lucide-react';
import {
  createInventoryItem,
  updateInventoryItem,
  uploadProductImage,
  type InventoryItemPayload,
} from '../../api';
import {
  DEFAULT_CATEGORIES,
  ITEM_CONDITIONS,
  type PhotoTemplate,
  type PrivateInventoryItem,
  type UploadedImageAsset,
} from '../../types';
import { formatCurrency } from '../../utils/format';
import { ProductImage } from '../ProductImage';

interface InventoryFormModalProps {
  token: string;
  categories: string[];
  editingItem: PrivateInventoryItem | null;
  uploadedImages?: UploadedImageAsset[];
  photoTemplates?: PhotoTemplate[];
  onClose: () => void;
  onSaved: () => void;
}

export function InventoryFormModal({
  token,
  categories,
  editingItem,
  uploadedImages = [],
  photoTemplates = [],
  onClose,
  onSaved,
}: InventoryFormModalProps) {
  const allCategoryChoices = Array.from(new Set([...DEFAULT_CATEGORIES, ...categories]));
  const existingCondition = editingItem?.condition?.trim() ?? '';

  const [title, setTitle] = useState(editingItem?.title ?? '');
  const [categorySelect, setCategorySelect] = useState(
    editingItem && allCategoryChoices.includes(editingItem.category)
      ? editingItem.category
      : editingItem
      ? '__custom__'
      : 'Manga',
  );
  const [customCategory, setCustomCategory] = useState(
    editingItem && !allCategoryChoices.includes(editingItem.category) ? editingItem.category : '',
  );
  const [sku, setSku] = useState(editingItem?.sku ?? '');
  const [conditionSelect, setConditionSelect] = useState(
    !existingCondition
      ? ''
      : ITEM_CONDITIONS.includes(existingCondition)
      ? existingCondition
      : '__custom__',
  );
  const [customCondition, setCustomCondition] = useState(
    existingCondition && !ITEM_CONDITIONS.includes(existingCondition) ? existingCondition : '',
  );
  const [quantity, setQuantity] = useState(String(editingItem?.quantity ?? 1));
  const [costPrice, setCostPrice] = useState(String(editingItem?.costPrice ?? ''));
  const [sellPrice, setSellPrice] = useState(String(editingItem?.sellPrice ?? ''));
  const [imageUrl, setImageUrl] = useState(editingItem?.imageUrl ?? '');
  const [description, setDescription] = useState(editingItem?.description ?? '');
  const [featured, setFeatured] = useState(editingItem?.featured ?? false);

  const [uploadingImage, setUploadingImage] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const numericCost = Number(costPrice) || 0;
  const numericSell = Number(sellPrice) || 0;
  const unitProfit = numericSell - numericCost;
  const marginPct = numericSell > 0 ? (unitProfit / numericSell) * 100 : 0;

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError('Image file must be under 5 MB.');
      return;
    }
    setUploadingImage(true);
    setError(null);
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.onerror = () => reject(new Error('Failed to read file.'));
        reader.readAsDataURL(file);
      });
      const result = await uploadProductImage(token, base64Data);
      setImageUrl(result.imageUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploadingImage(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const finalCategory =
      categorySelect === '__custom__' ? customCategory.trim() : categorySelect;
    const finalCondition =
      conditionSelect === '__custom__' ? customCondition.trim() : conditionSelect;

    if (!title.trim()) {
      setError('Item title is required.');
      return;
    }
    if (!finalCategory) {
      setError('Specify a product type.');
      return;
    }
    if (conditionSelect === '__custom__' && !finalCondition) {
      setError('Enter a custom condition or choose None selected.');
      return;
    }

    const parsedSell = Number(sellPrice);
    const parsedCost = Number(costPrice);
    const parsedQty = Math.floor(Number(quantity));

    if (!Number.isFinite(parsedSell) || parsedSell < 0) {
      setError('Enter a valid selling price.');
      return;
    }
    if (!Number.isFinite(parsedCost) || parsedCost < 0) {
      setError('Enter a valid amount paid (cost basis).');
      return;
    }
    if (!Number.isFinite(parsedQty) || parsedQty < 0) {
      setError('Enter a valid quantity (0 or greater).');
      return;
    }

    const payload: InventoryItemPayload = {
      title: title.trim(),
      category: finalCategory,
      sku: sku.trim(),
      sellPrice: parsedSell,
      costPrice: parsedCost,
      quantity: parsedQty,
      condition: finalCondition,
      imageUrl: imageUrl.trim(),
      description: description.trim(),
      featured,
    };

    setSaving(true);
    try {
      if (editingItem) {
        await updateInventoryItem(token, editingItem.id, payload);
      } else {
        await createInventoryItem(token, payload);
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save inventory item.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="inventory-form-title"
    >
      <div className="w-full max-w-2xl bg-white border border-[#E5E5E0] rounded-lg shadow-2xl overflow-hidden my-auto">
        <div className="px-6 py-4 bg-[#F6F6F4] border-b border-[#E5E5E0] flex items-center justify-between gap-4">
          <h2 id="inventory-form-title" className="font-display text-lg font-bold text-[#141413]">
            {editingItem ? 'Edit Inventory Item' : 'Upload New Inventory Item'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close form"
            className="p-1.5 text-[#5C5C58] hover:text-[#141413] rounded-md hover:bg-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="inv-title" className="block text-xs font-medium text-[#141413] mb-1">
                Item Name
              </label>
              <input
                id="inv-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Chainsaw Man Deluxe Box Set Vol. 1-11"
                maxLength={140}
                className="w-full px-3 py-2 text-sm bg-white border border-[#D4D4CE] rounded-md focus:outline-none focus:border-[#141413]"
              />
            </div>

            <div>
              <label htmlFor="inv-sku" className="block text-xs font-medium text-[#141413] mb-1">
                SKU (Optional)
              </label>
              <input
                id="inv-sku"
                type="text"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="Auto-generated"
                maxLength={40}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#D4D4CE] rounded-md focus:outline-none focus:border-[#141413]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="inv-category" className="block text-xs font-medium text-[#141413] mb-1">
                Product Type
              </label>
              <select
                id="inv-category"
                value={categorySelect}
                onChange={(e) => setCategorySelect(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-[#D4D4CE] rounded-md focus:outline-none focus:border-[#141413]"
              >
                {allCategoryChoices.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
                <option value="__custom__">+ Custom Type...</option>
              </select>
            </div>

            {categorySelect === '__custom__' ? (
              <div>
                <label htmlFor="inv-custom-cat" className="block text-xs font-medium text-[#141413] mb-1">
                  Custom Product Type
                </label>
                <input
                  id="inv-custom-cat"
                  type="text"
                  required
                  value={customCategory}
                  onChange={(e) => setCustomCategory(e.target.value)}
                  placeholder="e.g. Plush, Artbook"
                  maxLength={60}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#D4D4CE] rounded-md focus:outline-none focus:border-[#141413]"
                />
              </div>
            ) : (
              <div>
                <label htmlFor="inv-condition" className="block text-xs font-medium text-[#141413] mb-1">
                  Condition (Optional)
                </label>
                <select
                  id="inv-condition"
                  value={conditionSelect}
                  onChange={(e) => setConditionSelect(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#D4D4CE] rounded-md focus:outline-none focus:border-[#141413]"
                >
                  <option value="">None selected</option>
                  {ITEM_CONDITIONS.map((cond) => (
                    <option key={cond} value={cond}>
                      {cond}
                    </option>
                  ))}
                  <option value="__custom__">+ Custom Condition...</option>
                </select>
              </div>
            )}

            <div>
              <label htmlFor="inv-qty" className="block text-xs font-medium text-[#141413] mb-1">
                Quantity in Stock
              </label>
              <input
                id="inv-qty"
                type="number"
                min={0}
                step={1}
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#D4D4CE] rounded-md focus:outline-none focus:border-[#141413]"
              />
            </div>
          </div>

          {(categorySelect === '__custom__' || conditionSelect === '__custom__') && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {categorySelect === '__custom__' && (
                <div>
                  <label htmlFor="inv-condition-alt" className="block text-xs font-medium text-[#141413] mb-1">
                    Condition (Optional)
                  </label>
                  <select
                    id="inv-condition-alt"
                    value={conditionSelect}
                    onChange={(e) => setConditionSelect(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-[#D4D4CE] rounded-md focus:outline-none focus:border-[#141413]"
                  >
                    <option value="">None selected</option>
                    {ITEM_CONDITIONS.map((cond) => (
                      <option key={cond} value={cond}>
                        {cond}
                      </option>
                    ))}
                    <option value="__custom__">+ Custom Condition...</option>
                  </select>
                </div>
              )}

              {conditionSelect === '__custom__' && (
                <div>
                  <label htmlFor="inv-custom-cond" className="block text-xs font-medium text-[#141413] mb-1">
                    Custom Condition
                  </label>
                  <input
                    id="inv-custom-cond"
                    type="text"
                    required
                    value={customCondition}
                    onChange={(e) => setCustomCondition(e.target.value)}
                    placeholder="e.g. PSA 10, Lightly Played"
                    maxLength={40}
                    className="w-full px-3 py-2 text-sm bg-white border border-[#D4D4CE] rounded-md focus:outline-none focus:border-[#141413]"
                  />
                </div>
              )}
            </div>
          )}

          {/* Private Cost vs Public Sell Price */}
          <div className="p-4 bg-[#F6F6F4] border border-[#E5E5E0] rounded-md space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
              <div>
                <label htmlFor="inv-cost" className="block text-xs font-medium text-[#141413] mb-1">
                  Amount Paid (Private Cost $)
                </label>
                <input
                  id="inv-cost"
                  type="number"
                  min={0}
                  step="0.01"
                  required
                  value={costPrice}
                  onChange={(e) => setCostPrice(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#D4D4CE] rounded-md focus:outline-none focus:border-[#141413]"
                />
              </div>

              <div>
                <label htmlFor="inv-sell" className="block text-xs font-medium text-[#141413] mb-1">
                  Storefront Sell Price ($)
                </label>
                <input
                  id="inv-sell"
                  type="number"
                  min={0}
                  step="0.01"
                  required
                  value={sellPrice}
                  onChange={(e) => setSellPrice(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#D4D4CE] rounded-md focus:outline-none focus:border-[#141413]"
                />
              </div>

              <div className="pb-1">
                <p className="text-xs text-[#5C5C58]">Projected Unit Profit</p>
                <p
                  className={`font-mono text-base font-semibold tabular-nums ${
                    unitProfit >= 0 ? 'text-[#157347]' : 'text-[#C83226]'
                  }`}
                >
                  {formatCurrency(unitProfit)} ({marginPct.toFixed(1)}%)
                </p>
              </div>
            </div>
            <p className="text-xs text-[#5C5C58]">
              Amount Paid is strictly private to the Admin portal and never sent to the public storefront.
            </p>
          </div>

          {/* Photo Upload + Custom Photo Templates */}
          <div className="space-y-3">
            <span className="block text-xs font-medium text-[#141413]">Product Photo</span>
            <div className="flex flex-col sm:flex-row gap-4 items-start">
              <div className="w-32 h-24 rounded-md overflow-hidden border border-[#E5E5E0] bg-black shrink-0">
                <ProductImage
                  src={imageUrl}
                  alt={title || 'Product preview'}
                  category={categorySelect === '__custom__' ? customCategory : categorySelect}
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="flex-1 w-full space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#141413] bg-white border border-[#D4D4CE] hover:border-[#141413] rounded-md cursor-pointer">
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{uploadingImage ? 'Uploading...' : 'Upload Photo'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleFileChange}
                      disabled={uploadingImage}
                      className="sr-only"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => setImageUrl('')}
                    className={`px-2.5 py-1.5 text-xs rounded-md border cursor-pointer ${
                      !imageUrl
                        ? 'bg-[#141413] text-white border-[#141413]'
                        : 'bg-[#F6F6F4] text-[#5C5C58] border-[#E5E5E0] hover:text-[#141413]'
                    }`}
                  >
                    No Image (Black)
                  </button>
                </div>

                {photoTemplates.length > 0 ? (
                  <div className="space-y-1.5">
                    <span className="block text-[11px] font-medium text-[#5C5C58]">
                      Quick Select Photo Template
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {photoTemplates.map((tpl) => {
                        const selected = imageUrl === tpl.imageUrl;
                        return (
                          <button
                            key={tpl.id}
                            type="button"
                            onClick={() => setImageUrl(tpl.imageUrl)}
                            className={`inline-flex items-center gap-1.5 pl-1 pr-2.5 py-1 text-xs rounded-md border cursor-pointer transition-colors ${
                              selected
                                ? 'bg-[#141413] text-white border-[#141413]'
                                : 'bg-[#F6F6F4] text-[#141413] border-[#E5E5E0] hover:border-[#141413]'
                            }`}
                          >
                            <img
                              src={tpl.imageUrl}
                              alt={tpl.name}
                              className="w-5 h-5 rounded-sm object-cover shrink-0 bg-black"
                            />
                            <span className="max-w-[140px] truncate">{tpl.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-[#5C5C58]">
                    No photo selected shows solid black. You can save reusable named photo templates in the Photo Templates tab.
                  </p>
                )}

                <input
                  type="text"
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  placeholder="Or paste an https:// image URL (leave blank for black)"
                  aria-label="Image URL"
                  className="w-full px-3 py-1.5 text-xs font-mono bg-white border border-[#D4D4CE] rounded-md focus:outline-none focus:border-[#141413]"
                />
                {uploadedImages.length > 0 && (
                  <div className="pt-1 space-y-1.5">
                    <span className="block text-[11px] font-medium text-[#5C5C58]">
                      Previously Uploaded Photos
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {uploadedImages.map((img) => (
                        <button
                          key={img.filename}
                          type="button"
                          onClick={() => setImageUrl(img.url)}
                          title="Use previously uploaded photo"
                          className={`w-12 h-9 rounded overflow-hidden border-2 cursor-pointer ${
                            imageUrl === img.url
                              ? 'border-[#C83226]'
                              : 'border-[#E5E5E0] hover:border-[#141413]'
                          }`}
                        >
                          <img
                            src={img.url}
                            alt={img.filename}
                            className="w-full h-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="inv-desc" className="block text-xs font-medium text-[#141413] mb-1">
              Description
            </label>
            <textarea
              id="inv-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={600}
              placeholder="Edition details, box condition, grading cert, or inclusions..."
              className="w-full px-3 py-2 text-sm bg-white border border-[#D4D4CE] rounded-md focus:outline-none focus:border-[#141413] resize-none"
            />
          </div>

          <label className="inline-flex items-center gap-2 text-sm text-[#141413] cursor-pointer">
            <input
              type="checkbox"
              checked={featured}
              onChange={(e) => setFeatured(e.target.checked)}
              className="w-4 h-4 accent-[#C83226]"
            />
            <span>Feature near top of public catalog</span>
          </label>

          {error && (
            <p className="text-xs text-[#C83226]" role="alert">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#E5E5E0]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-[#5C5C58] hover:text-[#141413] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || uploadingImage}
              className="px-5 py-2 text-sm font-semibold text-white bg-[#C83226] hover:bg-[#AE291F] disabled:opacity-60 rounded-md cursor-pointer"
            >
              {saving ? 'Saving...' : editingItem ? 'Save Changes' : 'Add to Inventory'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
