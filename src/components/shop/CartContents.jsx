import React from 'react';
import { ArrowRight, Minus, Plus, ShoppingCart } from 'lucide-react';

export default function CartContents({ cart, cartTotal, formatMoney, onQuantityChange, onBrowse, onContinue }) {
  return (
    <div className="cart-content">
      {cart.length === 0 ? (
        <div className="empty-cart">
          <ShoppingCart size={32} /><h3>Your bag is waiting</h3>
          <p>Add stationery essentials from the shop to see them here.</p>
          <button className="button button-primary" onClick={onBrowse}>Browse the shop</button>
        </div>
      ) : (
        <>
          <div className="cart-items">
            {cart.map((item) => (
              <div className="cart-row" key={item.id}>
                <span className="cart-emoji">{item.icon}</span>
                <div className="cart-item-name"><b>{item.name}</b><small>{formatMoney(item.price)} each</small></div>
                <div className="quantity">
                  <button onClick={() => onQuantityChange(item.id, -1)} aria-label={'Remove one ' + item.name}><Minus size={13} /></button>
                  <span>{item.quantity}</span>
                  <button onClick={() => onQuantityChange(item.id, 1)} aria-label={'Add one ' + item.name}><Plus size={13} /></button>
                </div>
                <b>{formatMoney(item.price * item.quantity)}</b>
              </div>
            ))}
          </div>
          <div className="cart-total"><span>Estimated total</span><b>{formatMoney(cartTotal)}</b></div>
          <p className="form-hint">Checkout and payment will be connected in a later development phase.</p>
          <button className="button button-primary full-button" onClick={onContinue}>Continue with request <ArrowRight size={16} /></button>
        </>
      )}
    </div>
  );
}
