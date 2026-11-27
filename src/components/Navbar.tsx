import { ShoppingBag } from 'lucide-react';

export type AppView = 'storefront' | 'owner';

interface NavbarProps {
  activeView: AppView;
  isAdminSignedIn: boolean;
  cartCount: number;
  onNavigateCatalog: () => void;
  onNavigateCollections: () => void;
  onOpenVipModal: () => void;
  onNavigateOwner: () => void;
  onOpenCart: () => void;
}

export function Navbar({
  activeView,
  isAdminSignedIn,
  cartCount,
  onNavigateCatalog,
  onNavigateCollections,
  onOpenVipModal,
  onNavigateOwner,
  onOpenCart,
}: NavbarProps) {
  return (
    <header className="sticky top-0 z-30 bg-[#F6F6F4]/95 backdrop-blur-sm border-b border-[#E5E5E0] no-print">
      <div className="max-w-[1280px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single text element wordmark */}
        <button
          type="button"
          onClick={onNavigateCatalog}
          className="font-display text-lg font-bold tracking-tight text-[#141413] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#C83226]"
        >
          Sail Fossil Cards &amp; More
        </button>

        {/* Zone 2: Concise single-line text navigation links */}
        <nav
          aria-label="Primary"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-[#5C5C58]"
        >
          <button
            type="button"
            onClick={onNavigateCatalog}
            className={`py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer border-b-2 ${
              activeView === 'storefront'
                ? 'text-[#141413] border-[#C83226]'
                : 'border-transparent hover:text-[#141413] hover:border-[#D4D4CE]'
            }`}
          >
            Catalog
          </button>
          <button
            type="button"
            onClick={onNavigateCollections}
            className="py-1 whitespace-nowrap shrink-0 text-[#5C5C58] hover:text-[#141413] border-b-2 border-transparent hover:border-[#D4D4CE] transition-colors cursor-pointer"
          >
            Collections
          </button>
          <button
            type="button"
            onClick={onOpenVipModal}
            className="py-1 whitespace-nowrap shrink-0 text-[#5C5C58] hover:text-[#141413] border-b-2 border-transparent hover:border-[#D4D4CE] transition-colors cursor-pointer"
          >
            VIP Access
          </button>
          {isAdminSignedIn && (
            <button
              type="button"
              onClick={onNavigateOwner}
              className={`py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer border-b-2 ${
                activeView === 'owner'
                  ? 'text-[#141413] border-[#C83226]'
                  : 'border-transparent hover:text-[#141413] hover:border-[#D4D4CE]'
              }`}
            >
              Admin
            </button>
          )}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onOpenCart}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#141413] rounded-md hover:bg-[#2A2A28] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C83226]"
          >
            <ShoppingBag className="w-4 h-4" aria-hidden="true" />
            <span className="tabular-nums">Cart ({cartCount})</span>
          </button>
        </div>
      </div>

      {/* Compact mobile single-line nav row */}
      <nav
        aria-label="Mobile Primary"
        className="md:hidden border-t border-[#E5E5E0] px-4 py-2 flex items-center justify-between gap-4 overflow-x-auto text-xs font-medium text-[#5C5C58]"
      >
        <button
          type="button"
          onClick={onNavigateCatalog}
          className={`whitespace-nowrap shrink-0 py-1 ${
            activeView === 'storefront' ? 'text-[#141413] font-semibold' : ''
          }`}
        >
          Catalog
        </button>
        <button
          type="button"
          onClick={onNavigateCollections}
          className="whitespace-nowrap shrink-0 py-1"
        >
          Collections
        </button>
        <button
          type="button"
          onClick={onOpenVipModal}
          className="whitespace-nowrap shrink-0 py-1"
        >
          VIP Access
        </button>
        {isAdminSignedIn && (
          <button
            type="button"
            onClick={onNavigateOwner}
            className={`whitespace-nowrap shrink-0 py-1 ${
              activeView === 'owner' ? 'text-[#141413] font-semibold' : ''
            }`}
          >
            Admin
          </button>
        )}
      </nav>
    </header>
  );
}
