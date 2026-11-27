import { useState, type FormEvent } from 'react';
import { Minus, Plus, Receipt, Trash2, X } from 'lucide-react';
import { generateOrderReceipt } from '../api';
import type {
  ActiveDiscountInfo,
  FulfillmentMethod,
  OrderReceipt,
  PublicInventoryItem,
} from '../types';
import { formatCurrency } from '../utils/format';
import { ProductImage } from './ProductImage';

export interface CartEntry {
  item: PublicInventoryItem;
  quantity: number;
}

interface CartDrawerProps {
  isOpen: boolean;
  entries: CartEntry[];
  discountToken: string | null;
  activeDiscount: ActiveDiscountInfo | null;
  onClose: () => void;
  onUpdateQty: (itemId: string, quantity: number) => void;
  onRemoveItem: (itemId: string) => void;
  onClearCart: () => void;
  onReceiptCreated: (receipt: OrderReceipt) => void;
}

export function CartDrawer({
  isOpen,
  entries,
  discountToken,
  activeDiscount,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onReceiptCreated,
}: CartDrawerProps) {
  const [buyerName, setBuyerName] = useState('');
  const [buyerContact, setBuyerContact] = useState('');
  const [fulfillmentMethod, setFulfillmentMethod] = useState<FulfillmentMethod>('Local Pickup');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const regularSubtotal = entries.reduce(
    (sum, e) => sum + e.item.sellPrice * e.quantity,
    0,
  );
  const finalTotal = entries.reduce(
    (sum, e) => sum + e.item.effectivePrice * e.quantity,
    0,
  );
  const totalSavings = Math.max(0, regularSubtotal - finalTotal);

  async function handleGenerateReceipt(e: FormEvent) {
    e.preventDefault();
    if (entries.length === 0) return;

    setSubmitting(true);
    setError(null);
    try {
      const { receipt } = await generateOrderReceipt(
        {
          buyerName: buyerName.trim() || 'Walk-In Collector',
          buyerContact: buyerContact.trim(),
          fulfillmentMethod,
          notes: notes.trim(),
          items: entries.map((entry) => ({
            itemId: entry.item.id,
            quantity: entry.quantity,
          })),
        },
        discountToken,
      );
      onClearCart();
      setBuyerName('');
      setBuyerContact('');
      setNotes('');
      onClose();
      onReceiptCreated(receipt);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate receipt.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cart-drawer-title"
    >
      <div className="w-full max-w-lg bg-white h-full flex flex-col border-l border-[#E5E5E0] shadow-2xl">
        <div className="px-6 py-4 border-b border-[#E5E5E0] flex items-center justify-between gap-4">
          <div>
            <h2 id="cart-drawer-title" className="font-display text-lg font-bold text-[#141413]">
              Cart &amp; Receipt Request
            </h2>
            <p className="text-xs text-[#5C5C58] mt-0.5">
              No payment is collected online — generate an itemized receipt for the seller.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cart"
            className="p-2 text-[#5C5C58] hover:text-[#141413] rounded-md hover:bg-[#F6F6F4] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {entries.length === 0 ? (
            <div className="py-16 text-center space-y-2">
              <p className="text-sm font-medium text-[#141413]">Your cart is empty</p>
              <p className="text-xs text-[#5C5C58] max-w-xs mx-auto">
                Add manga, Funko vinyls, scale figures, or trading cards to assemble a reservation receipt.
              </p>
            </div>
          ) : (
            <>
              <ul className="divide-y divide-[#EFEFE9]">
                {entries.map(({ item, quantity }) => {
                  const hasDiscount = item.effectivePrice < item.sellPrice;
                  return (
                    <li key={item.id} className="py-4 first:pt-0 flex gap-4">
                      <div className="w-20 h-16 rounded-md overflow-hidden bg-[#F6F6F4] shrink-0 border border-[#E5E5E0]">
                        <ProductImage
                          src={item.imageUrl}
                          alt={item.title}
                          category={item.category}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-sm font-semibold text-[#141413] leading-snug line-clamp-2">
                            {item.title}
                          </h3>
                          <button
                            type="button"
                            onClick={() => onRemoveItem(item.id)}
                            aria-label={`Remove ${item.title}`}
                            className="p-1 text-[#8A8A84] hover:text-[#C83226] cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                        <p className="text-xs text-[#5C5C58] mt-0.5">
                          {item.category} · <span className="font-mono">{item.sku}</span>
                        </p>

                        <div className="mt-3 flex items-center justify-between gap-3">
                          <div className="inline-flex items-center border border-[#D4D4CE] rounded-md">
                            <button
                              type="button"
                              onClick={() => onUpdateQty(item.id, quantity - 1)}
                              aria-label="Decrease quantity"
                              className="p-1.5 text-[#141413] hover:bg-[#F6F6F4] cursor-pointer"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="w-8 text-center font-mono text-xs tabular-nums">
                              {quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => onUpdateQty(item.id, quantity + 1)}
                              disabled={quantity >= item.quantity}
                              aria-label="Increase quantity"
                              className="p-1.5 text-[#141413] disabled:opacity-35 hover:bg-[#F6F6F4] cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="text-right font-mono tabular-nums">
                            <span
                              className={`text-sm font-semibold ${
                                hasDiscount ? 'text-[#C83226]' : 'text-[#141413]'
                              }`}
                            >
                              {formatCurrency(item.effectivePrice * quantity)}
                            </span>
                            {hasDiscount && (
                              <span className="block text-[11px] text-[#8A8A84] line-through">
                                {formatCurrency(item.sellPrice * quantity)}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>

              <form id="receipt-request-form" onSubmit={handleGenerateReceipt} className="space-y-4 pt-4 border-t border-[#E5E5E0]">
                <h3 className="text-sm font-semibold text-[#141413]">Collector Details</h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="buyer-name" className="block text-xs font-medium text-[#5C5C58] mb-1">
                      Your Name
                    </label>
                    <input
                      id="buyer-name"
                      type="text"
                      value={buyerName}
                      onChange={(e) => setBuyerName(e.target.value)}
                      placeholder="Alex Mercer"
                      maxLength={80}
                      className="w-full px-3 py-2 text-sm bg-white border border-[#D4D4CE] rounded-md text-[#141413] focus:outline-none focus:border-[#141413]"
                    />
                  </div>
                  <div>
                    <label htmlFor="buyer-contact" className="block text-xs font-medium text-[#5C5C58] mb-1">
                      Discord / IG / Email
                    </label>
                    <input
                      id="buyer-contact"
                      type="text"
                      value={buyerContact}
                      onChange={(e) => setBuyerContact(e.target.value)}
                      placeholder="@collector or email"
                      maxLength={120}
                      className="w-full px-3 py-2 text-sm bg-white border border-[#D4D4CE] rounded-md text-[#141413] focus:outline-none focus:border-[#141413]"
                    />
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-medium text-[#5C5C58] mb-1.5">
                    Fulfillment Preference
                  </span>
                  <div className="grid grid-cols-2 gap-2 p-1 bg-[#F6F6F4] rounded-md border border-[#E5E5E0]">
                    {(['Local Pickup', 'Shipping Inquiry'] as const).map((method) => (
                      <button
                        key={method}
                        type="button"
                        onClick={() => setFulfillmentMethod(method)}
                        className={`py-1.5 px-3 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                          fulfillmentMethod === method
                            ? 'bg-white text-[#141413] shadow-xs border border-[#E5E5E0]'
                            : 'text-[#5C5C58] hover:text-[#141413]'
                        }`}
                      >
                        {method}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="buyer-notes" className="block text-xs font-medium text-[#5C5C58] mb-1">
                    Notes for Seller (Optional)
                  </label>
                  <textarea
                    id="buyer-notes"
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    maxLength={500}
                    placeholder="Bundle request, pickup day preference, or box condition questions"
                    className="w-full px-3 py-2 text-sm bg-white border border-[#D4D4CE] rounded-md text-[#141413] focus:outline-none focus:border-[#141413] resize-none"
                  />
                </div>
              </form>
            </>
          )}
        </div>

        {entries.length > 0 && (
          <div className="p-6 bg-[#F6F6F4] border-t border-[#E5E5E0] space-y-4">
            <div className="space-y-1.5 text-sm">
              <div className="flex items-center justify-between text-[#5C5C58]">
                <span>Retail Subtotal</span>
                <span className="font-mono tabular-nums">{formatCurrency(regularSubtotal)}</span>
              </div>
              {totalSavings > 0 && (
                <div className="flex items-center justify-between text-[#157347]">
                  <span>
                    VIP Savings{activeDiscount ? ` (${activeDiscount.label})` : ''}
                  </span>
                  <span className="font-mono tabular-nums">-{formatCurrency(totalSavings)}</span>
                </div>
              )}
              <div className="flex items-center justify-between pt-2 border-t border-[#E5E5E0] font-semibold text-[#141413]">
                <span>Estimated Receipt Total</span>
                <span className="font-mono text-lg tabular-nums">{formatCurrency(finalTotal)}</span>
              </div>
            </div>

            {error && (
              <p className="text-xs text-[#C83226]" role="alert">
                {error}
              </p>
            )}

            <button
              type="submit"
              form="receipt-request-form"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 text-sm font-semibold text-white bg-[#C83226] hover:bg-[#AE291F] disabled:opacity-60 rounded-md transition-colors cursor-pointer"
            >
              <Receipt className="w-4 h-4" aria-hidden="true" />
              <span>{submitting ? 'Generating Receipt...' : 'Generate Payment-Free Receipt'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
