import { useState } from 'react';
import { Minus, Plus, ShoppingBag, X } from 'lucide-react';
import type { PublicInventoryItem } from '../types';
import { formatCurrency } from '../utils/format';
import { ProductImage } from './ProductImage';

interface ProductDetailModalProps {
  item: PublicInventoryItem | null;
  cartQuantity: number;
  onClose: () => void;
  onAddToCart: (item: PublicInventoryItem, quantity: number) => void;
}

export function ProductDetailModal({
  item,
  cartQuantity,
  onClose,
  onAddToCart,
}: ProductDetailModalProps) {
  const [qty, setQty] = useState(1);

  if (!item) return null;

  const remainingAvailable = Math.max(0, item.quantity - cartQuantity);
  const safeQty = Math.min(Math.max(1, qty), Math.max(1, remainingAvailable));
  const hasDiscount = item.effectivePrice < item.sellPrice;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdp-title"
    >
      <div className="w-full max-w-3xl bg-white border border-[#E5E5E0] rounded-lg shadow-xl overflow-hidden grid grid-cols-1 md:grid-cols-2">
        <div className="bg-black flex items-center justify-center aspect-[4/3] md:aspect-auto md:min-h-[280px] md:h-full">
          <ProductImage
            src={item.imageUrl}
            alt={item.title}
            category={item.category}
            className="w-full h-full object-cover"
          />
        </div>

        <div className="p-6 md:p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-4">
              <div className="text-xs text-[#5C5C58] flex items-center gap-2 flex-wrap">
                <span className="font-medium text-[#141413]">{item.category}</span>
                {item.condition && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{item.condition}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="font-mono">{item.sku}</span>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close product details"
                className="p-1.5 text-[#5C5C58] hover:text-[#141413] rounded-md hover:bg-[#F6F6F4] cursor-pointer -mr-1.5 -mt-1.5"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <h2
              id="pdp-title"
              className="font-display text-2xl font-bold text-[#141413] mt-3 leading-snug"
            >
              {item.title}
            </h2>

            <div className="mt-4 flex items-baseline gap-3">
              <span
                className={`font-mono text-2xl font-semibold tabular-nums ${
                  hasDiscount ? 'text-[#C83226]' : 'text-[#141413]'
                }`}
              >
                {formatCurrency(item.effectivePrice)}
              </span>
              {hasDiscount && (
                <>
                  <span className="font-mono text-sm text-[#8A8A84] line-through tabular-nums">
                    {formatCurrency(item.sellPrice)}
                  </span>
                  <span className="text-xs font-medium text-[#157347]">
                    Save {formatCurrency(item.discountSavings)} ({item.discountAppliedLabel})
                  </span>
                </>
              )}
            </div>

            <p className="text-sm text-[#5C5C58] leading-relaxed mt-5">
              {item.description || 'Collector grade piece verified and stored in climate-controlled shelving.'}
            </p>
          </div>

          <div className="pt-6 mt-6 border-t border-[#E5E5E0] space-y-4">
            <div className="flex items-center justify-between text-xs text-[#5C5C58]">
              <span>
                {item.quantity > 0
                  ? `${item.quantity} unit${item.quantity === 1 ? '' : 's'} in stock`
                  : 'Currently out of stock'}
              </span>
              <div className="flex items-center gap-3">
                {item.quantity > 0 && item.quantity <= 3 && (
                  <span className="font-medium text-[#B45309]">
                    Low stock · {item.quantity} left
                  </span>
                )}
                {cartQuantity > 0 && (
                  <span className="font-medium text-[#141413]">{cartQuantity} already in cart</span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="inline-flex items-center border border-[#D4D4CE] rounded-md bg-white">
                <button
                  type="button"
                  onClick={() => setQty((prev) => Math.max(1, prev - 1))}
                  disabled={remainingAvailable <= 1 || safeQty <= 1}
                  aria-label="Decrease quantity"
                  className="p-2.5 text-[#141413] disabled:opacity-40 hover:bg-[#F6F6F4] cursor-pointer"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="w-10 text-center font-mono text-sm tabular-nums text-[#141413]">
                  {remainingAvailable > 0 ? safeQty : 0}
                </span>
                <button
                  type="button"
                  onClick={() => setQty((prev) => Math.min(remainingAvailable, prev + 1))}
                  disabled={remainingAvailable <= safeQty}
                  aria-label="Increase quantity"
                  className="p-2.5 text-[#141413] disabled:opacity-40 hover:bg-[#F6F6F4] cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                disabled={remainingAvailable <= 0}
                onClick={() => {
                  onAddToCart(item, safeQty);
                  onClose();
                }}
                className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#C83226] hover:bg-[#AE291F] disabled:bg-[#D4D4CE] disabled:text-[#5C5C58] rounded-md transition-colors cursor-pointer"
              >
                <ShoppingBag className="w-4 h-4" aria-hidden="true" />
                <span>
                  {item.quantity === 0
                    ? 'Out of Stock'
                    : remainingAvailable === 0
                    ? 'Max Stock in Cart'
                    : 'Add to Cart'}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
