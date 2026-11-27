import { useState } from 'react';
import { Check, Copy, Download, Printer, X } from 'lucide-react';
import type { OrderReceipt } from '../types';
import { buildReceiptPlainText, formatCurrency, formatDateTime } from '../utils/format';

interface ReceiptModalProps {
  receipt: OrderReceipt | null;
  onClose: () => void;
}

export function ReceiptModal({ receipt, onClose }: ReceiptModalProps) {
  const [copied, setCopied] = useState(false);

  if (!receipt) return null;

  const plainText = buildReceiptPlainText(receipt);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(plainText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  function handleDownload() {
    if (!receipt) return;
    const blob = new Blob([plainText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${receipt.id}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-modal-title"
    >
      <div className="w-full max-w-2xl bg-white border border-[#E5E5E0] rounded-lg shadow-2xl overflow-hidden my-auto">
        <div className="px-6 py-4 bg-[#F6F6F4] border-b border-[#E5E5E0] flex items-center justify-between gap-4 no-print">
          <span className="text-sm font-medium text-[#141413]">
            Reservation Receipt Generated
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#141413] bg-white border border-[#D4D4CE] rounded-md hover:bg-[#EFEFE9] cursor-pointer whitespace-nowrap shrink-0"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#157347]" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copy Text</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#141413] bg-white border border-[#D4D4CE] rounded-md hover:bg-[#EFEFE9] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Download .TXT</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#141413] rounded-md hover:bg-[#2A2A28] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Print</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close receipt"
              className="p-1.5 text-[#5C5C58] hover:text-[#141413] rounded-md hover:bg-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div id="printable-receipt" className="p-6 md:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-[#E5E5E0]">
            <div>
              <h2 id="receipt-modal-title" className="font-display text-xl font-bold text-[#141413]">
                Sail Fossil Cards &amp; More
              </h2>
              <p className="text-xs text-[#5C5C58] mt-1">
                Itemized Quote &amp; Reservation Receipt · No Payment Processed Online
              </p>
            </div>
            <div className="sm:text-right">
              <p className="font-mono text-base font-semibold text-[#141413] tabular-nums">
                {receipt.id}
              </p>
              <p className="text-xs text-[#5C5C58] mt-0.5 tabular-nums">
                {formatDateTime(receipt.createdAt)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm pb-6 border-b border-[#E5E5E0]">
            <div>
              <p className="text-xs text-[#5C5C58]">Collector</p>
              <p className="font-medium text-[#141413] mt-0.5">{receipt.buyerName}</p>
            </div>
            <div>
              <p className="text-xs text-[#5C5C58]">Contact Handle</p>
              <p className="font-medium text-[#141413] mt-0.5">
                {receipt.buyerContact || 'In-person / Direct'}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#5C5C58]">Fulfillment</p>
              <p className="font-medium text-[#141413] mt-0.5">{receipt.fulfillmentMethod}</p>
            </div>
          </div>

          <div>
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-[#E5E5E0] text-left text-xs text-[#5C5C58]">
                  <th className="py-2 font-medium">Item</th>
                  <th className="py-2 font-medium text-right">Qty</th>
                  <th className="py-2 font-medium text-right">Unit Price</th>
                  <th className="py-2 font-medium text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFEFE9]">
                {receipt.items.map((line) => (
                  <tr key={line.itemId}>
                    <td className="py-3 pr-4">
                      <p className="font-medium text-[#141413]">{line.title}</p>
                      <p className="text-xs text-[#5C5C58] mt-0.5">
                        {line.category}
                        {line.condition ? ` · ${line.condition}` : ''} ·{' '}
                        <span className="font-mono">{line.sku}</span>
                      </p>
                    </td>
                    <td className="py-3 text-right font-mono tabular-nums text-[#141413]">
                      {line.quantity}
                    </td>
                    <td className="py-3 text-right font-mono tabular-nums">
                      <span className="text-[#141413]">{formatCurrency(line.unitFinalPrice)}</span>
                      {line.unitFinalPrice < line.unitRegularPrice && (
                        <span className="block text-xs text-[#8A8A84] line-through">
                          {formatCurrency(line.unitRegularPrice)}
                        </span>
                      )}
                    </td>
                    <td className="py-3 text-right font-mono font-medium tabular-nums text-[#141413]">
                      {formatCurrency(line.lineTotal)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="pt-4 border-t border-[#E5E5E0] space-y-2 text-sm">
            <div className="flex items-center justify-between text-[#5C5C58]">
              <span>Regular Retail Subtotal</span>
              <span className="font-mono tabular-nums">{formatCurrency(receipt.regularSubtotal)}</span>
            </div>
            {receipt.discountSavings > 0 && (
              <div className="flex items-center justify-between text-[#157347]">
                <span>
                  VIP Discount Applied{receipt.discountLabel ? ` (${receipt.discountLabel})` : ''}
                </span>
                <span className="font-mono tabular-nums">
                  -{formatCurrency(receipt.discountSavings)}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between pt-2 border-t border-[#E5E5E0] text-base font-semibold text-[#141413]">
              <span>Estimated Total (Pay Seller Directly)</span>
              <span className="font-mono text-lg tabular-nums">
                {formatCurrency(receipt.totalAmount)}
              </span>
            </div>
          </div>

          {receipt.notes && (
            <div className="p-3.5 bg-[#F6F6F4] border border-[#E5E5E0] rounded-md text-xs text-[#5C5C58]">
              <span className="font-medium text-[#141413]">Collector Notes: </span>
              {receipt.notes}
            </div>
          )}

          <p className="text-xs text-[#5C5C58] pt-2">
            Share or print this receipt code ({receipt.id}) with the shop owner to arrange payment and pickup. No card or online payment was collected on this site.
          </p>
        </div>
      </div>
    </div>
  );
}
