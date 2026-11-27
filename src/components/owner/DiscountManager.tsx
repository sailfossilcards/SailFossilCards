import { useMemo, useState, type FormEvent } from 'react';
import { Edit3, KeyRound, Plus, Search, Trash2, X } from 'lucide-react';
import {
  createDiscountRule,
  deleteDiscountRule,
  toggleDiscountRule,
  updateDiscountRule,
} from '../../api';
import type {
  CustomItemOverride,
  DiscountBaseScope,
  DiscountRuleOwnerView,
  PrivateInventoryItem,
} from '../../types';
import { formatCurrency } from '../../utils/format';

interface DiscountManagerProps {
  token: string;
  items: PrivateInventoryItem[];
  categories: string[];
  rules: DiscountRuleOwnerView[];
  onRefresh: () => void;
}

interface OverrideDraft {
  mode: 'price' | 'percent';
  value: string;
}

export function DiscountManager({
  token,
  items,
  categories,
  rules,
  onRefresh,
}: DiscountManagerProps) {
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [label, setLabel] = useState('');
  const [password, setPassword] = useState('');
  const [baseScope, setBaseScope] = useState<DiscountBaseScope>('category');
  const [discountType, setDiscountType] = useState<'percent' | 'fixed'>('percent');
  const [discountValue, setDiscountValue] = useState('15');
  const [selectedCategories, setSelectedCategories] = useState<string[]>(['Manga']);
  const [overrides, setOverrides] = useState<Record<string, OverrideDraft>>({});
  const [itemSearch, setItemSearch] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  function resetForm() {
    setEditingRuleId(null);
    setLabel('');
    setPassword('');
    setBaseScope('category');
    setDiscountType('percent');
    setDiscountValue('15');
    setSelectedCategories(['Manga']);
    setOverrides({});
    setError(null);
  }

  function startEditing(rule: DiscountRuleOwnerView) {
    setEditingRuleId(rule.id);
    setLabel(rule.label);
    setPassword('');
    setBaseScope(rule.baseScope ?? (rule.scope === 'custom' ? 'none' : rule.scope));
    setDiscountType(rule.discountType);
    setDiscountValue(rule.discountValue > 0 ? String(rule.discountValue) : '15');
    setSelectedCategories(
      rule.targetCategories.length > 0 ? rule.targetCategories : [categories[0] || 'Manga'],
    );

    const draftMap: Record<string, OverrideDraft> = {};
    const sourceOverrides = rule.customItemOverrides || {};
    if (Object.keys(sourceOverrides).length > 0) {
      for (const [itemId, entry] of Object.entries(sourceOverrides)) {
        draftMap[itemId] = { mode: entry.mode, value: String(entry.value) };
      }
    } else {
      for (const [itemId, price] of Object.entries(rule.customItemPrices || {})) {
        draftMap[itemId] = { mode: 'price', value: String(price) };
      }
    }
    setOverrides(draftMap);
    setError(null);
    setSuccessMsg(null);
  }

  function toggleCategory(cat: string) {
    setSelectedCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat],
    );
  }

  function computeBaseGroupPrice(item: PrivateInventoryItem): number | null {
    const val = Number(discountValue);
    if (baseScope === 'none' || !Number.isFinite(val) || val <= 0) return null;
    const matches =
      baseScope === 'all' ||
      (baseScope === 'category' &&
        selectedCategories.some((c) => c.toLowerCase() === item.category.toLowerCase()));
    if (!matches) return null;
    if (discountType === 'percent') {
      return Math.round(Math.max(0, item.sellPrice * (1 - Math.min(95, val) / 100)) * 100) / 100;
    }
    return Math.round(Math.max(0, item.sellPrice - val) * 100) / 100;
  }

  function handleToggleOverrideItem(item: PrivateInventoryItem) {
    setOverrides((prev) => {
      const next = { ...prev };
      if (item.id in next) {
        delete next[item.id];
      } else {
        const suggested = Math.max(1, Math.round(item.sellPrice * 0.8 * 100) / 100);
        next[item.id] = { mode: 'price', value: String(suggested) };
      }
      return next;
    });
  }

  function handleChangeOverrideMode(item: PrivateInventoryItem, nextMode: 'price' | 'percent') {
    setOverrides((prev) => {
      const current = prev[item.id];
      if (!current) return prev;
      const numeric = Number(current.value) || 0;
      let converted = '';
      if (nextMode === 'percent') {
        const pct = item.sellPrice > 0 ? Math.round(((item.sellPrice - numeric) / item.sellPrice) * 100) : 20;
        converted = String(Math.min(99, Math.max(1, pct)));
      } else {
        const price = Math.round(Math.max(0, item.sellPrice * (1 - numeric / 100)) * 100) / 100;
        converted = String(price);
      }
      return {
        ...prev,
        [item.id]: { mode: nextMode, value: converted },
      };
    });
  }

  const filteredItems = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) =>
        i.title.toLowerCase().includes(q) ||
        i.category.toLowerCase().includes(q) ||
        i.sku.toLowerCase().includes(q),
    );
  }, [items, itemSearch]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (!label.trim()) {
      setError('Give this discount tier a name (e.g. Friends & Family).');
      return;
    }
    if (!editingRuleId && password.trim().length < 3) {
      setError('Discount password must be at least 3 characters.');
      return;
    }
    if (editingRuleId && password.trim().length > 0 && password.trim().length < 3) {
      setError('New password must be at least 3 characters.');
      return;
    }

    const customItemOverrides: Record<string, CustomItemOverride> = {};
    for (const [itemId, draft] of Object.entries(overrides)) {
      const inv = items.find((i) => i.id === itemId);
      const val = Number(draft.value);
      if (!inv || !Number.isFinite(val)) continue;
      if (draft.mode === 'percent') {
        if (val <= 0 || val > 99) {
          setError(`Custom % off for "${inv.title}" must be between 1% and 99%.`);
          return;
        }
        customItemOverrides[itemId] = { mode: 'percent', value: val };
      } else {
        if (val < 0 || val >= inv.sellPrice) {
          setError(
            `Custom price for "${inv.title}" must be between $0.00 and below retail (${formatCurrency(inv.sellPrice)}).`,
          );
          return;
        }
        customItemOverrides[itemId] = { mode: 'price', value: val };
      }
    }

    if (baseScope === 'none' && Object.keys(customItemOverrides).length === 0) {
      setError('Choose a store/category discount or select at least one custom item override.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        label: label.trim(),
        password: password.trim() || undefined,
        baseScope,
        discountType,
        discountValue: baseScope === 'none' ? 0 : Number(discountValue) || 0,
        targetCategories: baseScope === 'category' ? selectedCategories : [],
        customItemOverrides,
      };

      if (editingRuleId) {
        await updateDiscountRule(token, editingRuleId, payload);
        resetForm();
        setSuccessMsg('Discount rule updated.');
      } else {
        await createDiscountRule(token, payload);
        resetForm();
        setSuccessMsg('Discount password created.');
      }
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save discount password.');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(rule: DiscountRuleOwnerView) {
    try {
      await toggleDiscountRule(token, rule.id, !rule.active);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update discount.');
    }
  }

  async function handleDelete(id: string) {
    try {
      await deleteDiscountRule(token, id);
      if (editingRuleId === id) resetForm();
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete discount.');
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      {/* Create or Edit Password Rule */}
      <section className="lg:col-span-7 bg-white border border-[#E5E5E0] rounded-lg p-6">
        <div className="flex items-start justify-between gap-4 mb-1">
          <div className="flex items-center gap-2.5">
            <KeyRound className="w-4 h-4 text-[#C83226]" aria-hidden="true" />
            <h2 className="font-display text-lg font-bold text-[#141413]">
              {editingRuleId ? `Edit Discount: ${label || 'Rule'}` : 'Create Discount Password'}
            </h2>
          </div>
          {editingRuleId && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#5C5C58] hover:text-[#141413] bg-[#F6F6F4] border border-[#E5E5E0] rounded cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Cancel Edit</span>
            </button>
          )}
        </div>
        <p className="text-xs text-[#5C5C58] mb-5">
          Combine a base store or product-type discount with custom per-item overrides. Custom per-item rules always take priority and never stack with the group discount.
        </p>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="disc-label" className="block text-xs font-medium text-[#141413] mb-1">
                Discount Tier Name
              </label>
              <input
                id="disc-label"
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="e.g. Friends & Family"
                maxLength={80}
                className="w-full px-3 py-2 text-sm bg-white border border-[#D4D4CE] rounded-md focus:outline-none focus:border-[#141413]"
              />
            </div>

            <div>
              <label htmlFor="disc-password" className="block text-xs font-medium text-[#141413] mb-1">
                {editingRuleId ? 'New Password (Optional)' : 'Secret Buyer Password'}
              </label>
              <input
                id="disc-password"
                type="text"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={editingRuleId ? 'Leave blank to keep current' : 'e.g. VIP2026'}
                maxLength={128}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#D4D4CE] rounded-md focus:outline-none focus:border-[#141413]"
              />
            </div>
          </div>

          {/* Step 1: Optional Base / Group Discount */}
          <div className="space-y-3">
            <span className="block text-xs font-medium text-[#141413]">
              1. Base Group Discount (Default for Matching Items)
            </span>
            <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#F6F6F4] border border-[#E5E5E0] rounded-md">
              {[
                { id: 'none', text: 'None (Custom Only)' },
                { id: 'category', text: 'By Product Type' },
                { id: 'all', text: 'Entire Store' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setBaseScope(opt.id as DiscountBaseScope)}
                  className={`py-1.5 px-2 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                    baseScope === opt.id
                      ? 'bg-white text-[#141413] shadow-xs border border-[#E5E5E0]'
                      : 'text-[#5C5C58] hover:text-[#141413]'
                  }`}
                >
                  {opt.text}
                </button>
              ))}
            </div>

            {baseScope !== 'none' && (
              <div className="space-y-3 p-4 bg-[#F6F6F4] border border-[#E5E5E0] rounded-md">
                {baseScope === 'category' && (
                  <div>
                    <span className="block text-xs font-medium text-[#141413] mb-2">
                      Apply Base Discount to Product Types
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {categories.map((cat) => {
                        const checked = selectedCategories.includes(cat);
                        return (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => toggleCategory(cat)}
                            className={`px-3 py-1.5 text-xs font-medium rounded-md border cursor-pointer ${
                              checked
                                ? 'bg-[#141413] text-white border-[#141413]'
                                : 'bg-white text-[#5C5C58] border-[#D4D4CE]'
                            }`}
                          >
                            {cat}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="disc-type" className="block text-xs font-medium text-[#141413] mb-1">
                      Base Discount Type
                    </label>
                    <select
                      id="disc-type"
                      value={discountType}
                      onChange={(e) => setDiscountType(e.target.value as 'percent' | 'fixed')}
                      className="w-full px-3 py-2 text-sm bg-white border border-[#D4D4CE] rounded-md"
                    >
                      <option value="percent">Percentage Off (%)</option>
                      <option value="fixed">Fixed Amount Off ($)</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="disc-val" className="block text-xs font-medium text-[#141413] mb-1">
                      {discountType === 'percent' ? 'Percent Off (%)' : 'Dollar Amount Off ($)'}
                    </label>
                    <input
                      id="disc-val"
                      type="number"
                      min={1}
                      max={discountType === 'percent' ? 95 : 10000}
                      step="0.01"
                      value={discountValue}
                      onChange={(e) => setDiscountValue(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#D4D4CE] rounded-md"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Step 2: Custom Per-Item Overrides (Always Prioritized) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#141413]">
                2. Custom Per-Item Overrides (Prioritized — Ignores Base Discount)
              </span>
              <span className="text-xs font-mono tabular-nums text-[#5C5C58]">
                {Object.keys(overrides).length} override{Object.keys(overrides).length === 1 ? '' : 's'}
              </span>
            </div>

            <div className="border border-[#E5E5E0] rounded-md overflow-hidden">
              <div className="px-3 py-2 bg-[#F6F6F4] border-b border-[#E5E5E0] flex items-center gap-2">
                <Search className="w-3.5 h-3.5 text-[#5C5C58] shrink-0" aria-hidden="true" />
                <input
                  type="search"
                  value={itemSearch}
                  onChange={(e) => setItemSearch(e.target.value)}
                  placeholder="Search any item (inside or outside selected category)..."
                  className="w-full text-xs bg-transparent text-[#141413] placeholder-[#8A8A84] focus:outline-none"
                />
              </div>

              {filteredItems.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#5C5C58]">
                  No inventory items match your search.
                </div>
              ) : (
                <div className="max-h-80 overflow-y-auto divide-y divide-[#EFEFE9]">
                  {filteredItems.map((item) => {
                    const draft = overrides[item.id];
                    const selected = Boolean(draft);
                    const groupPrice = computeBaseGroupPrice(item);

                    let customFinalPrice = item.sellPrice;
                    if (draft) {
                      const v = Number(draft.value) || 0;
                      customFinalPrice =
                        draft.mode === 'percent'
                          ? Math.round(Math.max(0, item.sellPrice * (1 - Math.min(99, Math.max(0, v)) / 100)) * 100) / 100
                          : Math.round(Math.max(0, v) * 100) / 100;
                    }
                    const vipProfit = customFinalPrice - item.costPrice;

                    return (
                      <div key={item.id} className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <label className="flex items-start gap-2.5 cursor-pointer flex-1 min-w-0">
                          <input
                            type="checkbox"
                            checked={selected}
                            onChange={() => handleToggleOverrideItem(item)}
                            className="mt-0.5 w-4 h-4 accent-[#C83226]"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-[#141413] truncate">
                              {item.title}
                            </p>
                            <p className="text-[11px] text-[#5C5C58] font-mono tabular-nums">
                              {item.category} · Retail {formatCurrency(item.sellPrice)} · Paid {formatCurrency(item.costPrice)}
                              {groupPrice !== null && (
                                <span className={selected ? ' line-through text-[#8A8A84] ml-1.5' : ' text-[#157347] ml-1.5'}>
                                  · Group: {formatCurrency(groupPrice)}
                                </span>
                              )}
                            </p>
                          </div>
                        </label>

                        {selected && draft && (
                          <div className="flex items-center gap-2 shrink-0 pl-6 sm:pl-0">
                            <select
                              value={draft.mode}
                              onChange={(e) =>
                                handleChangeOverrideMode(item, e.target.value as 'price' | 'percent')
                              }
                              aria-label={`Override mode for ${item.title}`}
                              className="px-2 py-1 text-xs bg-white border border-[#D4D4CE] rounded"
                            >
                              <option value="price">$ Price</option>
                              <option value="percent">% Off</option>
                            </select>

                            <input
                              type="number"
                              min={draft.mode === 'percent' ? 1 : 0}
                              max={draft.mode === 'percent' ? 99 : Math.max(0, item.sellPrice - 0.01)}
                              step="0.01"
                              value={draft.value}
                              onChange={(e) =>
                                setOverrides((prev) => ({
                                  ...prev,
                                  [item.id]: { ...draft, value: e.target.value },
                                }))
                              }
                              aria-label={`Custom discount value for ${item.title}`}
                              className="w-20 px-2 py-1 text-xs font-mono tabular-nums bg-white border border-[#D4D4CE] rounded"
                            />

                            <div className="text-right font-mono tabular-nums w-24">
                              <span className="block text-[11px] font-semibold text-[#141413]">
                                {formatCurrency(customFinalPrice)}
                              </span>
                              <span
                                className={`block text-[10px] ${
                                  vipProfit >= 0 ? 'text-[#157347]' : 'text-[#C83226]'
                                }`}
                              >
                                {vipProfit >= 0 ? '+' : ''}
                                {formatCurrency(vipProfit)} profit
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {error && (
            <p className="text-xs text-[#C83226]" role="alert">
              {error}
            </p>
          )}
          {successMsg && (
            <p className="text-xs font-medium text-[#157347]" role="status">
              {successMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-[#C83226] hover:bg-[#AE291F] disabled:opacity-60 rounded-md cursor-pointer"
          >
            {editingRuleId ? (
              <span>{saving ? 'Saving Changes...' : 'Save Discount Changes'}</span>
            ) : (
              <>
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>{saving ? 'Creating...' : 'Create Discount Password'}</span>
              </>
            )}
          </button>
        </form>
      </section>

      {/* Configured Discount Rules */}
      <section className="lg:col-span-5 bg-white border border-[#E5E5E0] rounded-lg p-6">
        <h2 className="font-display text-lg font-bold text-[#141413]">
          Configured Passwords ({rules.length})
        </h2>
        <p className="text-xs text-[#5C5C58] mt-1 mb-5">
          Edit any discount tier to update categories, custom item overrides, or rotate its password.
        </p>

        {rules.length === 0 ? (
          <div className="py-12 text-center border border-dashed border-[#D4D4CE] rounded-md">
            <p className="text-sm font-medium text-[#141413]">No discount passwords yet</p>
            <p className="text-xs text-[#5C5C58] mt-1">
              Create your first custom password on the left to offer private deals.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#EFEFE9]">
            {rules.map((rule) => {
              const effBase = rule.baseScope ?? (rule.scope === 'custom' ? 'none' : rule.scope);
              const overrideCount = Object.keys(
                rule.customItemOverrides && Object.keys(rule.customItemOverrides).length > 0
                  ? rule.customItemOverrides
                  : rule.customItemPrices || {},
              ).length;

              const baseSummary =
                effBase === 'none'
                  ? null
                  : effBase === 'all'
                  ? `${
                      rule.discountType === 'percent'
                        ? `${rule.discountValue}% off`
                        : `${formatCurrency(rule.discountValue)} off`
                    } entire store`
                  : `${
                      rule.discountType === 'percent'
                        ? `${rule.discountValue}% off`
                        : `${formatCurrency(rule.discountValue)} off`
                    } ${rule.targetCategories.join(', ')}`;

              const isBeingEdited = editingRuleId === rule.id;

              return (
                <div
                  key={rule.id}
                  className={`py-4 first:pt-0 last:pb-0 flex items-start justify-between gap-3 ${
                    isBeingEdited ? 'bg-[#F6F6F4] -mx-3 px-3 rounded-md' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm font-semibold text-[#141413]">{rule.label}</h3>
                      <span
                        className={`text-xs font-medium ${
                          rule.active ? 'text-[#157347]' : 'text-[#8A8A84]'
                        }`}
                      >
                        · {rule.active ? 'Active' : 'Paused'}
                      </span>
                    </div>
                    {baseSummary && (
                      <p className="text-xs text-[#5C5C58] mt-1">Base: {baseSummary}</p>
                    )}
                    {overrideCount > 0 && (
                      <p className="text-xs text-[#141413] mt-0.5">
                        Custom overrides: {overrideCount} item{overrideCount === 1 ? '' : 's'} (prioritized)
                      </p>
                    )}
                    <p className="text-xs text-[#5C5C58] mt-1 font-mono tabular-nums">
                      Code hint: {rule.codeHint} · {rule.usageCount} receipt
                      {rule.usageCount === 1 ? '' : 's'}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEditing(rule)}
                      aria-label={`Edit ${rule.label}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#141413] bg-[#F6F6F4] border border-[#D4D4CE] rounded-md hover:bg-[#EFEFE9] cursor-pointer whitespace-nowrap"
                    >
                      <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleActive(rule)}
                      className="px-2.5 py-1.5 text-xs font-medium text-[#141413] bg-[#F6F6F4] border border-[#D4D4CE] rounded-md hover:bg-[#EFEFE9] cursor-pointer whitespace-nowrap"
                    >
                      {rule.active ? 'Pause' : 'Enable'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(rule.id)}
                      aria-label={`Delete ${rule.label}`}
                      className="p-1.5 text-[#8A8A84] hover:text-[#C83226] rounded-md hover:bg-[#F6F6F4] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
