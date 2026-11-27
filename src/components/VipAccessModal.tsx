import { useState, type FormEvent } from 'react';
import { KeyRound, Lock, X } from 'lucide-react';
import { unlockDiscountPassword } from '../api';
import type { ActiveDiscountInfo } from '../types';

interface VipAccessModalProps {
  isOpen: boolean;
  activeDiscount: ActiveDiscountInfo | null;
  onClose: () => void;
  onUnlocked: (token: string, info: ActiveDiscountInfo) => void;
  onClearDiscount: () => void;
}

export function VipAccessModal({
  isOpen,
  activeDiscount,
  onClose,
  onUnlocked,
  onClearDiscount,
}: VipAccessModalProps) {
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!password.trim()) {
      setError('Enter the discount password provided by the shop owner.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const result = await unlockDiscountPassword(password.trim());
      setPassword('');
      onUnlocked(result.discountToken, result.discount);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify discount password.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vip-modal-title"
    >
      <div className="w-full max-w-md bg-white border border-[#E5E5E0] rounded-lg shadow-xl p-6">
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            <h2 id="vip-modal-title" className="font-display text-xl font-bold text-[#141413]">
              VIP Discount Access
            </h2>
            <p className="text-sm text-[#5C5C58] mt-1">
              Enter a custom password from the seller to reveal special member pricing across eligible items.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 text-[#5C5C58] hover:text-[#141413] rounded-md hover:bg-[#F6F6F4] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {activeDiscount && (
          <div className="mb-5 p-4 bg-[#F6F6F4] border border-[#E5E5E0] rounded-md">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-medium text-[#157347]">Active Pricing Unlocked</p>
                <p className="text-sm font-semibold text-[#141413] mt-0.5">{activeDiscount.label}</p>
                <p className="text-xs text-[#5C5C58] mt-0.5">{activeDiscount.summary}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClearDiscount();
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#141413] bg-white border border-[#D4D4CE] rounded-md hover:bg-[#EFEFE9] cursor-pointer whitespace-nowrap shrink-0"
              >
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Lock Pricing</span>
              </button>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="vip-password-input" className="block text-sm font-medium text-[#141413] mb-1.5">
              Discount Password
            </label>
            <div className="relative">
              <KeyRound
                className="w-4 h-4 text-[#5C5C58] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="vip-password-input"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter seller password"
                autoFocus
                className="w-full pl-9 pr-3 py-2.5 text-sm bg-white border border-[#D4D4CE] rounded-md text-[#141413] placeholder-[#8A8A84] focus:outline-none focus:border-[#141413]"
              />
            </div>
          </div>

          {error && (
            <p className="text-sm text-[#C83226]" role="alert">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-[#5C5C58] hover:text-[#141413] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2 text-sm font-medium text-white bg-[#C83226] hover:bg-[#AE291F] disabled:opacity-60 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {loading ? 'Verifying...' : 'Unlock Discounts'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
