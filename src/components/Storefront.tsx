import { useMemo, useState } from 'react';
import { KeyRound, Lock, Search, ShoppingBag } from 'lucide-react';
import type { ActiveDiscountInfo, PublicInventoryItem } from '../types';
import { formatCurrency } from '../utils/format';
import { ProductImage } from './ProductImage';

type SortOption = 'featured' | 'price-asc' | 'price-desc' | 'newest';

interface StorefrontProps {
  items: PublicInventoryItem[];
  categories: string[];
  totalRetailValue: number;
  totalUnits: number;
  heroImageUrl: string;
  isAdminSignedIn: boolean;
  activeDiscount: ActiveDiscountInfo | null;
  loading: boolean;
  error: string | null;
  cartQuantities: Record<string, number>;
  selectedCategory: string;
  onSelectCategory: (category: string) => void;
  onAddToCart: (item: PublicInventoryItem, quantity: number) => void;
  onInspectItem: (item: PublicInventoryItem) => void;
  onOpenVipModal: () => void;
  onClearDiscount: () => void;
  onRetry: () => void;
}

const LOW_STOCK_THRESHOLD = 3;

export function Storefront({
  items,
  categories,
  totalRetailValue,
  totalUnits,
  heroImageUrl,
  isAdminSignedIn,
  activeDiscount,
  loading,
  error,
  cartQuantities,
  selectedCategory,
  onSelectCategory,
  onAddToCart,
  onInspectItem,
  onOpenVipModal,
  onClearDiscount,
  onRetry,
}: StorefrontProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('featured');

  const promotedItems = useMemo(
    () => items.filter((item) => item.featured && item.quantity > 0),
    [items],
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = items.filter((item) => {
      if (
        selectedCategory !== 'All' &&
        item.category.toLowerCase() !== selectedCategory.toLowerCase()
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
      );
    });

    const sorted = [...list];
    if (sortBy === 'price-asc') {
      sorted.sort((a, b) => a.effectivePrice - b.effectivePrice);
    } else if (sortBy === 'price-desc') {
      sorted.sort((a, b) => b.effectivePrice - a.effectivePrice);
    } else if (sortBy === 'newest') {
      sorted.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    } else {
      sorted.sort((a, b) => Number(b.featured) - Number(a.featured));
    }
    return sorted;
  }, [items, selectedCategory, searchQuery, sortBy]);

  function scrollToCatalog() {
    const el = document.getElementById('catalog-section');
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  }

  return (
    <main className="max-w-[1280px] mx-auto px-6 pb-20">
      {/* Editorial Split Hero */}
      <section className="py-10 md:py-14 border-b border-[#E5E5E0]">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-5 flex flex-col justify-between py-2">
            <div>
              <p className="text-xs font-medium tracking-wide text-[#5C5C58]">
                Largest inventory and best deals this side of the Cretaceous Period!!
              </p>
              <h1
                className="font-display font-bold text-[#141413] tracking-tight mt-4 leading-[1.08]"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.35rem)', textWrap: 'balance' }}
              >
                Curated Manga, Collectibles, Figures &amp; Graded Cards
              </h1>
              <p className="text-base text-[#5C5C58] leading-relaxed mt-5 max-w-md">
                Browse live inventory constantly being updated and expanded day by day!
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 mt-8">
              <button
                type="button"
                onClick={scrollToCatalog}
                className="px-6 py-3 text-sm font-semibold text-white bg-[#C83226] hover:bg-[#AE291F] rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Browse Inventory
              </button>
              <button
                type="button"
                onClick={onOpenVipModal}
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-[#141413] bg-white border border-[#D4D4CE] hover:border-[#141413] rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <KeyRound className="w-4 h-4" aria-hidden="true" />
                <span>{activeDiscount ? 'VIP Tier Active' : 'Enter VIP Password'}</span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="h-full min-h-[280px] lg:min-h-[390px] rounded-lg overflow-hidden border border-[#E5E5E0] bg-white">
              <ProductImage
                src={heroImageUrl}
                alt="Curated collector shelf featuring a scale figure, hardcover manga volumes, and a graded holographic trading card"
                category="Sail Fossil Cards & More Showcase"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>

        {/* Full-Width 4-Column Inventory Metric Strip (Admin Only) */}
        {isAdminSignedIn && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 pt-8 mt-10 border-t border-[#E5E5E0]">
            <div>
              <p className="text-xs text-[#5C5C58]">Total Inventory Value</p>
              <p className="font-mono text-2xl font-semibold text-[#141413] tabular-nums mt-1">
                {formatCurrency(totalRetailValue)}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#5C5C58]">Units on Shelf</p>
              <p className="font-mono text-2xl font-semibold text-[#141413] tabular-nums mt-1">
                {totalUnits}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#5C5C58]">Product Types</p>
              <p className="font-mono text-2xl font-semibold text-[#141413] tabular-nums mt-1">
                {categories.length}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#5C5C58]">Checkout Policy</p>
              <p className="text-base font-semibold text-[#141413] mt-2">
                Quote Receipt · $0 Online
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Active VIP Discount Banner */}
      {activeDiscount && (
        <section
          aria-label="Active VIP discount"
          className="mt-8 px-5 py-4 bg-white border border-[#157347]/35 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div>
            <p className="text-xs font-medium text-[#157347]">
              VIP Password Unlocked · {activeDiscount.matchedCount} eligible item
              {activeDiscount.matchedCount === 1 ? '' : 's'} discounted
            </p>
            <p className="text-sm font-semibold text-[#141413] mt-0.5">
              {activeDiscount.label} — {activeDiscount.summary}
            </p>
          </div>
          <button
            type="button"
            onClick={onClearDiscount}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#141413] bg-[#F6F6F4] border border-[#D4D4CE] rounded-md hover:bg-[#EFEFE9] cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Lock VIP Pricing</span>
          </button>
        </section>
      )}

      {/* Highlighted & Promoted Items Section */}
      {!loading && !error && promotedItems.length > 0 && selectedCategory === 'All' && !searchQuery.trim() && (
        <section aria-label="Highlighted and promoted items" className="pt-10 pb-6 border-b border-[#E5E5E0]">
          <div className="flex items-baseline justify-between gap-4 mb-5">
            <div>
              <h2 className="font-display text-xl font-bold text-[#141413]">
                Highlighted &amp; Promoted
              </h2>
              <p className="text-xs text-[#5C5C58] mt-0.5">
                Featured collector pieces selected by the shop
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {promotedItems.slice(0, 3).map((item) => {
              const inCart = cartQuantities[item.id] ?? 0;
              const remaining = Math.max(0, item.quantity - inCart);
              const hasDiscount = item.effectivePrice < item.sellPrice;
              const isLowStock = item.quantity > 0 && item.quantity <= LOW_STOCK_THRESHOLD;

              return (
                <article
                  key={`promo-${item.id}`}
                  className="group bg-white border border-[#141413]/20 rounded-lg overflow-hidden flex flex-col transition-transform duration-150 hover:-translate-y-0.5 hover:shadow-md"
                >
                  <button
                    type="button"
                    onClick={() => onInspectItem(item)}
                    className="block w-full aspect-[4/3] bg-[#F6F6F4] overflow-hidden cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-[#C83226]"
                  >
                    <ProductImage
                      src={item.imageUrl}
                      alt={item.title}
                      category={item.category}
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                    />
                  </button>

                  <div className="p-5 flex-1 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center gap-2 text-xs text-[#5C5C58]">
                        <span className="font-semibold text-[#C83226]">Featured</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-[#141413]">{item.category}</span>
                        {item.condition && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{item.condition}</span>
                          </>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => onInspectItem(item)}
                        className="block text-left mt-2 cursor-pointer"
                      >
                        <h3 className="font-display text-base font-semibold text-[#141413] leading-snug group-hover:text-[#C83226] transition-colors line-clamp-2">
                          {item.title}
                        </h3>
                      </button>
                    </div>

                    <div className="pt-4 mt-4 border-t border-[#EFEFE9] flex items-center justify-between gap-2 flex-wrap">
                      <div className="font-mono tabular-nums">
                        <span
                          className={`text-base font-semibold ${
                            hasDiscount ? 'text-[#C83226]' : 'text-[#141413]'
                          }`}
                        >
                          {formatCurrency(item.effectivePrice)}
                        </span>
                        {hasDiscount && (
                          <span className="ml-2 text-xs text-[#8A8A84] line-through">
                            {formatCurrency(item.sellPrice)}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2.5 ml-auto">
                        {isLowStock && (
                          <span className="text-[11px] font-medium text-[#B45309] whitespace-nowrap">
                            Low stock · {item.quantity} left
                          </span>
                        )}
                        <button
                          type="button"
                          disabled={remaining <= 0}
                          onClick={() => onAddToCart(item, 1)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#C83226] hover:bg-[#AE291F] disabled:bg-[#E5E5E0] disabled:text-[#5C5C58] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <ShoppingBag className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>
                            {remaining === 0 ? 'Max in Cart' : 'Add to Cart'}
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Catalog Filter Toolbar & Product Grid */}
      <section id="catalog-section" className="pt-10">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-[#E5E5E0]">
          {/* Interactive Category Filter Buttons */}
          <div className="flex items-center gap-1.5 flex-wrap" role="tablist" aria-label="Product types">
            {['All', ...categories].map((cat) => {
              const active = selectedCategory.toLowerCase() === cat.toLowerCase();
              return (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onSelectCategory(cat)}
                  className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#141413] text-white'
                      : 'bg-white text-[#5C5C58] border border-[#E5E5E0] hover:text-[#141413] hover:border-[#C8C8C0]'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3 flex-wrap sm:flex-nowrap">
            <div className="relative flex-1 sm:w-64">
              <Search
                className="w-4 h-4 text-[#5C5C58] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title or SKU..."
                aria-label="Search catalog"
                className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#D4D4CE] rounded-md text-[#141413] placeholder-[#8A8A84] focus:outline-none focus:border-[#141413]"
              />
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              aria-label="Sort inventory"
              className="px-3 py-2 text-sm bg-white border border-[#D4D4CE] rounded-md text-[#141413] focus:outline-none focus:border-[#141413] cursor-pointer"
            >
              <option value="featured">Featured First</option>
              <option value="price-asc">Price: Low to High</option>
              <option value="price-desc">Price: High to Low</option>
              <option value="newest">Newest Arrivals</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 mt-8">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div
                key={n}
                className="bg-white border border-[#E5E5E0] rounded-lg overflow-hidden animate-pulse"
              >
                <div className="aspect-[4/3] bg-[#EAEAE4]" />
                <div className="p-5 space-y-3">
                  <div className="h-3 w-32 bg-[#EAEAE4] rounded" />
                  <div className="h-5 w-3/4 bg-[#EAEAE4] rounded" />
                  <div className="h-4 w-1/2 bg-[#EAEAE4] rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="mt-8 p-8 bg-white border border-[#E5E5E0] rounded-lg text-center space-y-3">
            <p className="text-sm font-medium text-[#141413]">{error}</p>
            <button
              type="button"
              onClick={onRetry}
              className="px-4 py-2 text-xs font-medium text-white bg-[#141413] rounded-md cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="mt-8 p-12 bg-white border border-[#E5E5E0] rounded-lg text-center space-y-2">
            <p className="text-base font-semibold text-[#141413]">
              {items.length === 0 ? 'Inventory coming soon' : 'No matching items found'}
            </p>
            <p className="text-sm text-[#5C5C58]">
              {items.length === 0
                ? 'Check back shortly as new collectibles, manga, figures, and cards are added to the shelf.'
                : 'Try clearing your search filter or switching to another product type.'}
            </p>
            {selectedCategory !== 'All' || searchQuery ? (
              <button
                type="button"
                onClick={() => {
                  onSelectCategory('All');
                  setSearchQuery('');
                }}
                className="mt-3 px-4 py-2 text-xs font-medium text-[#141413] bg-[#F6F6F4] border border-[#D4D4CE] rounded-md cursor-pointer"
              >
                Reset Filters
              </button>
            ) : null}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 mt-8">
            {filteredItems.map((item) => {
              const inCart = cartQuantities[item.id] ?? 0;
              const remaining = Math.max(0, item.quantity - inCart);
              const hasDiscount = item.effectivePrice < item.sellPrice;
              const isLowStock = item.quantity > 0 && item.quantity <= LOW_STOCK_THRESHOLD;

              return (
                <article
                  key={item.id}
                  className="group bg-white border border-[#E5E5E0] rounded-lg overflow-hidden flex flex-col transition-transform duration-150 hover:-translate-y-0.5 hover:shadow-md"
                >
                  <button
                    type="button"
                    onClick={() => onInspectItem(item)}
                    className="block w-full aspect-[4/3] bg-[#F6F6F4] overflow-hidden cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-[#C83226]"
                  >
                    <ProductImage
                      src={item.imageUrl}
                      alt={item.title}
                      category={item.category}
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                    />
                  </button>

                  <div className="p-5 flex-1 flex flex-col justify-between">
                    <div>
                      {/* Clean unboxed metadata line */}
                      <div className="flex items-center gap-2 text-xs text-[#5C5C58]">
                        {item.featured && (
                          <>
                            <span className="font-semibold text-[#C83226]">Featured</span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        <span className="font-medium text-[#141413]">{item.category}</span>
                        {item.condition && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{item.condition}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{item.quantity} left</span>
                      </div>

                      <button
                        type="button"
                        onClick={() => onInspectItem(item)}
                        className="block text-left mt-2 cursor-pointer"
                      >
                        <h3 className="font-display text-base font-semibold text-[#141413] leading-snug group-hover:text-[#C83226] transition-colors line-clamp-2">
                          {item.title}
                        </h3>
                      </button>

                      <p className="text-xs text-[#5C5C58] mt-1.5 line-clamp-2 leading-relaxed">
                        {item.description}
                      </p>
                    </div>

                    <div className="pt-4 mt-4 border-t border-[#EFEFE9] flex items-center justify-between gap-2 flex-wrap">
                      <div className="font-mono tabular-nums">
                        <span
                          className={`text-base font-semibold ${
                            hasDiscount ? 'text-[#C83226]' : 'text-[#141413]'
                          }`}
                        >
                          {formatCurrency(item.effectivePrice)}
                        </span>
                        {hasDiscount && (
                          <span className="ml-2 text-xs text-[#8A8A84] line-through">
                            {formatCurrency(item.sellPrice)}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2.5 ml-auto">
                        {isLowStock && (
                          <span className="text-[11px] font-medium text-[#B45309] whitespace-nowrap">
                            Low stock · {item.quantity} left
                          </span>
                        )}
                        <button
                          type="button"
                          disabled={remaining <= 0}
                          onClick={() => onAddToCart(item, 1)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#141413] hover:bg-[#C83226] disabled:bg-[#E5E5E0] disabled:text-[#5C5C58] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <ShoppingBag className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>
                            {item.quantity === 0
                              ? 'Sold Out'
                              : remaining === 0
                              ? 'Max in Cart'
                              : 'Add to Cart'}
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
