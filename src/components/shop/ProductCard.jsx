import React from 'react';
import { Plus } from 'lucide-react';

export default function ProductCard({ product, onAdd }) {
  return (
    <article className="product-card">
      <div className={'product-art art-' + product.id}>
        {product.image
          ? <img className="product-image" src={product.image} alt={product.name} loading="lazy" />
          : <span className="product-emoji">{product.icon}</span>}
        <span className="product-tag">{product.tag}</span>
      </div>
      <div className="product-info">
        <div><h3>{product.name}</h3><p>{product.detail}</p></div>
        <div className="product-buy">
          <b>{product.priceLabel}</b>
          <button aria-label={'Add ' + product.name + ' to bag'} onClick={() => onAdd(product)}>
            <Plus size={18} />
          </button>
        </div>
      </div>
    </article>
  );
}
