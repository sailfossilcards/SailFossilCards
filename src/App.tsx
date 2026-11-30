import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchCatalog, logoutOwner } from './api';
import { CartDrawer, type CartEntry } from './components/CartDrawer';
import { Navbar, type AppView } from './components/Navbar';
import { OwnerAuthGate } from './components/owner/OwnerAuthGate';
import { OwnerVault } from './components/owner/OwnerVault';
import { ProductDetailModal } from './components/ProductDetailModal';
import { ReceiptModal } from './components/ReceiptModal';
import { Storefront } from './components/Storefront';
import { VipAccessModal } from './components/VipAccessModal';
import type {
  ActiveDiscountInfo,
  OrderReceipt,
  PublicInventoryItem,
} from './types';

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('storefront');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');

  // Tokens strictly held in React memory (never localStorage/sessionStorage)
  const [ownerToken, setOwnerToken] = useState<string | null>(null);
  const [discountToken, setDiscountToken] = useState<string | null>(null);

  const [items, setItems] = useState<PublicInventoryItem[]>([]);
  const [categories, setCategories] = useState<string[]>([
    'Manga',
    'Funko',
    'Figures',
    'Trading Cards',
  ]);
  const [totalRetailValue, setTotalRetailValue] = useState(0);
  const [totalUnits, setTotalUnits] = useState(0);
  const [heroImageUrl, setHeroImageUrl] = useState(
    '/src/assets/images/hero_collectibles_showcase_1795421220070.jpg',
  );
  const [activeDiscount, setActiveDiscount] = useState<ActiveDiscountInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Shopping Cart: map of itemId -> quantity (persisted cleanly in localStorage)
  const [cartQuantities, setCartQuantities] = useState<Record<string, number>>(() => {
    try {
      const saved = localStorage.getItem('sfc_cart_v1');
      if (saved) {
        const parsed = JSON.parse(saved) as Record<string, unknown>;
        const clean: Record<string, number> = {};
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
            clean[k] = Math.floor(v);
          }
        }
        return clean;
      }
    } catch {
      // ignore storage errors
    }
    return {};
  });
  const [cartOpen, setCartOpen] = useState(false);
  const [vipModalOpen, setVipModalOpen] = useState(false);
  const [inspectItem, setInspectItem] = useState<PublicInventoryItem | null>(null);
  const [activeReceipt, setActiveReceipt] = useState<OrderReceipt | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem('sfc_cart_v1', JSON.stringify(cartQuantities));
    } catch {
      // ignore storage errors
    }
  }, [cartQuantities]);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchCatalog(discountToken);
      setItems(res.items);
      setCategories(res.categories);
      setTotalRetailValue(res.totalRetailValue);
      setTotalUnits(res.totalUnits);
      if (res.heroImageUrl) setHeroImageUrl(res.heroImageUrl);
      setActiveDiscount(res.activeDiscount);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load catalog.');
    } finally {
      setLoading(false);
    }
  }, [discountToken]);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  useEffect(() => {
    function syncHash() {
      if (window.location.hash === '#admin') {
        setActiveView('owner');
      }
    }
    syncHash();
    window.addEventListener('hashchange', syncHash);
    return () => window.removeEventListener('hashchange', syncHash);
  }, []);

  function showToast(msg: string) {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 2400);
  }

  function handleAddToCart(item: PublicInventoryItem, quantity: number) {
    setCartQuantities((prev) => {
      const current = prev[item.id] ?? 0;
      const next = Math.min(item.quantity, current + quantity);
      if (next <= 0) return prev;
      return { ...prev, [item.id]: next };
    });
    showToast(`Added "${item.title}" to cart`);
  }

  function handleUpdateCartQty(itemId: string, quantity: number) {
    setCartQuantities((prev) => {
      if (quantity <= 0) {
        const next = { ...prev };
        delete next[itemId];
        return next;
      }
      const inv = items.find((i) => i.id === itemId);
      const maxQty = inv ? inv.quantity : quantity;
      return { ...prev, [itemId]: Math.min(quantity, maxQty) };
    });
  }

  function handleRemoveCartItem(itemId: string) {
    setCartQuantities((prev) => {
      const next = { ...prev };
      delete next[itemId];
      return next;
    });
  }

  const cartEntries: CartEntry[] = useMemo(() => {
    const entries: CartEntry[] = [];
    for (const [itemId, quantity] of Object.entries(cartQuantities)) {
      const item = items.find((i) => i.id === itemId);
      if (item && quantity > 0 && item.quantity > 0) {
        entries.push({ item, quantity: Math.min(quantity, item.quantity) });
      }
    }
    return entries;
  }, [cartQuantities, items]);

  const totalCartCount = useMemo(
    () => cartEntries.reduce((sum, e) => sum + e.quantity, 0),
    [cartEntries],
  );

  function handleNavigateCollections() {
    setActiveView('storefront');
    setTimeout(() => {
      const el = document.getElementById('catalog-section');
      if (el) el.scrollIntoView({ behavior: 'smooth' });
    }, 40);
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F6F4] text-[#141413]">
      <Navbar
        activeView={activeView}
        isAdminSignedIn={Boolean(ownerToken)}
        cartCount={totalCartCount}
        onNavigateCatalog={() => setActiveView('storefront')}
        onNavigateCollections={handleNavigateCollections}
        onOpenVipModal={() => setVipModalOpen(true)}
        onNavigateOwner={() => setActiveView('owner')}
        onOpenCart={() => setCartOpen(true)}
      />

      <div className="flex-1">
        {activeView === 'storefront' ? (
          <Storefront
            items={items}
            categories={categories}
            totalRetailValue={totalRetailValue}
            totalUnits={totalUnits}
            heroImageUrl={heroImageUrl}
            isAdminSignedIn={Boolean(ownerToken)}
            activeDiscount={activeDiscount}
            loading={loading}
            error={error}
            cartQuantities={cartQuantities}
            selectedCategory={selectedCategory}
            onSelectCategory={setSelectedCategory}
            onAddToCart={handleAddToCart}
            onInspectItem={(item) => setInspectItem(item)}
            onOpenVipModal={() => setVipModalOpen(true)}
            onClearDiscount={() => {
              setDiscountToken(null);
              setActiveDiscount(null);
            }}
            onRetry={loadCatalog}
          />
        ) : ownerToken ? (
          <OwnerVault
            token={ownerToken}
            onLogout={() => {
              logoutOwner();
              setOwnerToken(null);
              setActiveView('storefront');
              if (window.location.hash === '#admin') {
                window.history.replaceState(null, '', window.location.pathname);
              }
              loadCatalog();
            }}
            onCatalogChanged={loadCatalog}
            onViewReceipt={(receipt) => setActiveReceipt(receipt)}
          />
        ) : (
          <OwnerAuthGate
            onAuthenticated={(token) => {
              setOwnerToken(token);
              loadCatalog();
            }}
          />
        )}
      </div>

      <footer className="border-t border-[#E5E5E0] bg-white/60 no-print">
        <div className="max-w-[1280px] mx-auto px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#5C5C58]">
          <span>Sail Fossil Cards &amp; More · Curated Manga, Funko, Figures &amp; Trading Cards</span>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => setVipModalOpen(true)}
              className="hover:text-[#141413] cursor-pointer"
            >
              VIP Password
            </button>
            <button
              type="button"
              onClick={() => setActiveView('owner')}
              className="hover:text-[#141413] cursor-pointer"
            >
              Admin
            </button>
          </div>
        </div>
      </footer>

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-40 px-4 py-2.5 bg-[#141413] text-white text-xs font-medium rounded-md shadow-lg no-print"
        >
          {toastMessage}
        </div>
      )}

      <VipAccessModal
        isOpen={vipModalOpen}
        activeDiscount={activeDiscount}
        onClose={() => setVipModalOpen(false)}
        onUnlocked={(token, info) => {
          setDiscountToken(token);
          setActiveDiscount(info);
          showToast(`Unlocked "${info.label}" pricing`);
        }}
        onClearDiscount={() => {
          setDiscountToken(null);
          setActiveDiscount(null);
        }}
      />

      <ProductDetailModal
        item={inspectItem}
        cartQuantity={inspectItem ? cartQuantities[inspectItem.id] ?? 0 : 0}
        onClose={() => setInspectItem(null)}
        onAddToCart={handleAddToCart}
      />

      <CartDrawer
        isOpen={cartOpen}
        entries={cartEntries}
        discountToken={discountToken}
        activeDiscount={activeDiscount}
        onClose={() => setCartOpen(false)}
        onUpdateQty={handleUpdateCartQty}
        onRemoveItem={handleRemoveCartItem}
        onClearCart={() => setCartQuantities({})}
        onReceiptCreated={(receipt) => setActiveReceipt(receipt)}
      />

      <ReceiptModal receipt={activeReceipt} onClose={() => setActiveReceipt(null)} />
    </div>
  );
}
