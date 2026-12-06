import React from 'react';
import { Search } from 'lucide-react';
import ProductCard from './ProductCard.jsx';

export default function ProductCatalogue({
  categories, activeCategory, onCategoryChange, search, onSearchChange,
  status, onRetry, products, onAdd, formatMoney
}) {
  return (
    <>
      <div className="shop-toolbar">
        <div className="category-list">
          {categories.map((category) => (
            <button key={category}
              className={activeCategory === category ? 'category active' : 'category'}
              onClick={() => onCategoryChange(category)}>{category}</button>
          ))}
        </div>
        <label className="search-field"><Search size={17} />
          <input value={search} onChange={(event) => onSearchChange(event.target.value)} placeholder="Find an item..." />
        </label>
      </div>
      {status === 'error' && <div className="empty-state" role="alert">We could not load the product list, so prices are not shown. <button type="button" className="category active" onClick={onRetry}>Try again</button></div>}
      {status === 'loading' && <div className="empty-state" role="status">Loading products…</div>}
      <div className="product-grid">
        {status === 'ready' && products.map((product) => (
          <ProductCard key={product.id} product={{...product, priceLabel: formatMoney(product.price)}} onAdd={onAdd} />
        ))}
        {status === 'ready' && products.length === 0 && <div className="empty-state">No items match your search. Try another name or category.</div>}
      </div>
    </>
  );
}
