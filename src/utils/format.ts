export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function buildReceiptPlainText(receipt: {
  id: string;
  createdAt: string;
  buyerName: string;
  buyerContact: string;
  fulfillmentMethod: string;
  notes: string;
  discountLabel: string | null;
  items: {
    sku: string;
    title: string;
    quantity: number;
    unitFinalPrice: number;
    lineTotal: number;
    lineSavings: number;
  }[];
  regularSubtotal: number;
  discountSavings: number;
  totalAmount: number;
}): string {
  const lines: string[] = [
    'SAIL FOSSIL CARDS & MORE — RESERVATION RECEIPT',
    'No online payment processed. Present this receipt to finalize pickup or shipping.',
    '------------------------------------------------------------',
    `Receipt ID : ${receipt.id}`,
    `Created    : ${formatDateTime(receipt.createdAt)}`,
    `Collector  : ${receipt.buyerName}`,
    `Contact    : ${receipt.buyerContact || 'Not provided'}`,
    `Fulfillment: ${receipt.fulfillmentMethod}`,
  ];
  if (receipt.discountLabel) {
    lines.push(`VIP Tier   : ${receipt.discountLabel}`);
  }
  lines.push('------------------------------------------------------------');
  for (const item of receipt.items) {
    lines.push(
      `${item.quantity}x ${item.title} [${item.sku}] — ${formatCurrency(item.unitFinalPrice)} ea = ${formatCurrency(item.lineTotal)}`,
    );
    if (item.lineSavings > 0) {
      lines.push(`   (VIP savings applied: -${formatCurrency(item.lineSavings)})`);
    }
  }
  lines.push('------------------------------------------------------------');
  lines.push(`Regular Subtotal : ${formatCurrency(receipt.regularSubtotal)}`);
  if (receipt.discountSavings > 0) {
    lines.push(`VIP Savings      : -${formatCurrency(receipt.discountSavings)}`);
  }
  lines.push(`Estimated Total  : ${formatCurrency(receipt.totalAmount)}`);
  if (receipt.notes) {
    lines.push(`Notes            : ${receipt.notes}`);
  }
  lines.push('------------------------------------------------------------');
  return lines.join('\n');
}
