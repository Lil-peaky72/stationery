import React from 'react';
import { Menu, Search, ShoppingBag, X, Sparkles } from 'lucide-react';

export default function StoreHeader({ mobileMenu, setMobileMenu, scrollTo, setModal, cartCount }) {
  return (
    <>
      <div className="announcement"><Sparkles size={14} /> Your campus essentials, made simple <span>·</span> Friendly student prices</div>
          <header className="header">
            <a className="brand" href="#home" onClick={(e) => { e.preventDefault(); scrollTo('home'); }}>
              <span className="brand-mark"><img src="https://journals.udom.ac.tz/public/site/logo_udom.png" alt="Official University of Dodoma logo" /></span>
              <span>stationery<span className="brand-dot">.</span><small>PRINT · BIND · SUPPLY</small></span>
            </a>
            <button className="mobile-toggle" onClick={() => setMobileMenu(!mobileMenu)} aria-label="Toggle navigation">{mobileMenu ? <X /> : <Menu />}</button>
            <nav className={mobileMenu ? 'nav-links nav-open' : 'nav-links'}>
              <button onClick={() => scrollTo('home')}>Home</button>
              <button onClick={() => scrollTo('services')}>Printing services</button>
              <button onClick={() => scrollTo('document-studio')}>Document editor</button>
              <button onClick={() => scrollTo('shop')}>Stationery shop</button>
              <button onClick={() => setModal('track')}>Track order</button>
            </nav>
            <div className="header-actions">
              <button className="icon-button" aria-label="Search products" onClick={() => scrollTo('shop')}><Search size={19} /></button>
              <button className="cart-button" onClick={() => setModal('cart')}><ShoppingBag size={18} /><span>My bag</span><b>{cartCount}</b></button>
            </div>
      </header>
    </>
  );
}
