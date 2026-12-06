import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import OrderUpdates from './features/notifications/OrderUpdates.jsx';
import { supabase } from './lib/supabase.js';
import DocumentStudio from './features/documents/DocumentStudio.jsx';
import { COLOUR_MODES, MAX_COPIES, MAX_PAGES, PAGE_BASED_TYPES, PAPER_SIZES, SERVICE_CARDS, SHOP, STATIONERY_ORDER_TYPE } from './config/business.js';
import { DEFAULT_PRICES, describeServiceRate, formatTZS, mergePrices, priceOrder } from './features/orders/pricing.js';
import { placeOrder } from './features/orders/submitOrder.js';
import { trackOrder as lookUpOrder } from './features/orders/trackOrder.js';
import { DOCUMENT_ACCEPT } from './features/documents/documents.js';
import { readPageCount } from './features/documents/pageCountNote.js';
import { addToCart as addLine, cartTotal as bagTotal, changeQuantity as changeLine } from './features/shop/cart.js';
import { categoriesOf, loadCatalogue, syncCart } from './features/shop/catalogue.js';
import {
  ArrowRight, BookOpen, Check, ChevronDown, Clock3, FileText,
  Headphones, Menu, Minus, Plus, Printer, Search, ShieldCheck,
  ShoppingBag, ShoppingCart, Sparkles, UploadCloud, X, ClipboardList
} from 'lucide-react';


const SERVICE_ICONS = { 'Printing': Printer, 'Photocopying': FileText, 'University form': ClipboardList, 'Binding & finishing': BookOpen };
const services = SERVICE_CARDS.map((card) => ({ ...card, icon: SERVICE_ICONS[card.type] }));

const money = formatTZS;

export default function App() {
  const [activeCategory, setActiveCategory] = useState('All');
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState([]);
  const [modal, setModal] = useState('');
  const [mobileMenu, setMobileMenu] = useState(false);
  const [orderType, setOrderType] = useState('Printing');
  const [submissionMode, setSubmissionMode] = useState('complete_document');
  const [generatedCover, setGeneratedCover] = useState(null);
  const [customerType, setCustomerType] = useState('Individual');
  const [prices, setPrices] = useState(DEFAULT_PRICES);
  const [pages, setPages] = useState('');
  const [pagesNote, setPagesNote] = useState('');
  const [countingPages, setCountingPages] = useState(false);
  const [copies, setCopies] = useState(1);
  const [colourMode, setColourMode] = useState('Black & white');
  const [paperSize, setPaperSize] = useState('A4');
  const [addBinding, setAddBinding] = useState(false);
  const [groupMemberCount, setGroupMemberCount] = useState(2);
  const [notice, setNotice] = useState('');
  const [savingOrder, setSavingOrder] = useState(false);
  const [lastOrderReference, setLastOrderReference] = useState('');
  const [lastOrderPhone, setLastOrderPhone] = useState('');
  const [trackingReference, setTrackingReference] = useState('');
  const [trackingResult, setTrackingResult] = useState(null);
  const [trackingLoading, setTrackingLoading] = useState(false);

  const [products, setProducts] = useState([]);
  const [catalogueStatus, setCatalogueStatus] = useState('loading'); // loading | ready | error
  const categories = useMemo(() => categoriesOf(products), [products]);
  const visibleProducts = useMemo(() => products.filter((product) => {
    const categoryMatch = activeCategory === 'All' || product.category === activeCategory;
    const searchMatch = (product.name + (product.detail || '')).toLowerCase().includes(search.toLowerCase());
    return categoryMatch && searchMatch;
  }), [products, activeCategory, search]);

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  // Products, prices and photos come from the database. The bag follows any change (removed products leave it).
  const catalogueCancelled = useRef(false);
  const refreshCatalogue = useCallback(() => loadCatalogue(supabase).then(({ products: list, ok }) => {
    if (catalogueCancelled.current) return;
    if (!ok) { setCatalogueStatus((current) => (current === 'ready' ? current : 'error')); return; } // keep the last good list on a failed refresh
    setProducts(list);
    setCatalogueStatus('ready');
    setCart((current) => (current.length ? syncCart(current, list) : current));
  }), []);
  const retryCatalogue = () => { setCatalogueStatus('loading'); refreshCatalogue(); };
  useEffect(() => {
    catalogueCancelled.current = false;
    refreshCatalogue();
    window.addEventListener('focus', refreshCatalogue);
    return () => { catalogueCancelled.current = true; window.removeEventListener('focus', refreshCatalogue); };
  }, [refreshCatalogue]);

  // Live prices come from the shop's price list; the built-in prices are used if it cannot be reached.
  useEffect(() => {
    let cancelled = false;
    supabase.from('price_list').select('key, price').then(({ data, error }) => {
      if (!cancelled && !error && data?.length) setPrices(mergePrices(data));
    });
    return () => { cancelled = true; };
  }, []);

  const billablePages = orderType === 'Printing' && submissionMode === 'cover_and_assignment' && pages ? String(Number(pages) + 1) : pages;
  const quote = priceOrder({ orderType, pages: billablePages, copies, colourMode, addBinding }, prices);

  async function onDocumentChange(event) {
    const file = event.target.files?.[0];
    if (!file) { setPagesNote(''); return; }
    setCountingPages(true);
    setPagesNote('Counting pages…');
    const { pages: counted, note } = await readPageCount(file);
    setCountingPages(false);
    if (counted) setPages(counted);
    setPagesNote(note);
  }

  const cartTotal = bagTotal(cart);

  function addToCart(product) {
    setCart((current) => addLine(current, product));
    setNotice(product.name + ' added to your bag');
    window.setTimeout(() => setNotice(''), 2400);
  }

  function changeQuantity(id, amount) {
    setCart((current) => changeLine(current, id, amount));
  }

  function flash(message, duration = 4000) {
    setNotice(message);
    window.setTimeout(() => setNotice(''), duration);
  }

  async function submitOrder(event) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    // Hidden field that real customers never see; simple bots tend to fill it in.
    if (formData.get('contact_fax_hp')) return;

    const result = await placeOrder(supabase, {
      fields: Object.fromEntries(formData),
      uploadedFile: formData.get('document_file'),
      state: { orderType, submissionMode, generatedCover, customerType, groupMemberCount, cart, quote, copies, billablePages, addBinding, paperSize, colourMode },
      onSaving: () => setSavingOrder(true)
    });
    setSavingOrder(false);
    if (!result.ok) { flash(result.message, result.duration); return; }
    setLastOrderReference(result.reference);
    setLastOrderPhone(result.phone);
    setCart([]);
    setModal('submitted');
  }

  async function trackOrder(event) {
    event.preventDefault();
    setTrackingLoading(true);
    setTrackingResult(null);
    setTrackingResult(await lookUpOrder(supabase, trackingReference));
    setTrackingLoading(false);
  }

  function openOrder(type) {
    setOrderType(type);
    setPages('');
    setPagesNote('');
    setCopies(1);
    setColourMode('Black & white');
    setPaperSize('A4');
    setAddBinding(false);
    setModal('order');
  }

  function scrollTo(id) {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
    setMobileMenu(false);
  }

  return (
    <div className="site-shell">
      <div className="announcement"><Sparkles size={14} /> {SHOP.announcement} <span>·</span> {SHOP.announcementNote}</div>
      <header className="header">
        <a className="brand" href="#home" onClick={(e) => { e.preventDefault(); scrollTo('home'); }}>
          <span className="brand-mark"><img src={SHOP.logoUrl} alt={SHOP.logoAlt} /></span>
          <span>{SHOP.name}<span className="brand-dot">.</span><small>{SHOP.tagline}</small></span>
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

      <main>
        <section className="hero section-wrap" id="home">
          <div className="hero-copy">
            <div className="eyebrow"><span className="eyebrow-line" /> THE STUDENT'S PRINT & SUPPLY STORE</div>
            <h1>Big ideas deserve<br /><em>beautiful</em> prints.</h1>
            <p className="hero-description">From your first lecture notes to your final-year project, get printing, binding and everyday study essentials without the campus hassle.</p>
            <div className="hero-actions">
              <button className="button button-primary" onClick={() => openOrder('Printing')}>Print a document <ArrowRight size={17} /></button>
              <button className="button button-light" onClick={() => scrollTo('shop')}>Explore stationery</button>
            </div>
            <div className="hero-proof"><span className="proof-icon"><Check size={14} /></span> Simple ordering <span className="proof-separator">·</span> Student-focused <span className="proof-separator">·</span> Quality finish</div>
          </div>
          <div className="hero-visual">
            <div className="visual-glow" />
            <div className="paper paper-back"><span>YOUR NEXT<br />BIG IDEA</span></div>
            <div className="paper paper-front">
              <div className="paper-top"><span className="mini-brand">S.</span><span>STUDENT EDITION / 01</span></div>
              <div className="paper-rule" />
              <div className="paper-heading">Make room<br />for great work.</div>
              <div className="paper-lines"><i /><i /><i /><i /></div>
              <div className="paper-footer"><span>PRINTED WITH CARE</span><span>2026</span></div>
            </div>
            <div className="floating-note note-one"><span>✳</span><div><b>Print it.</b><small>We'll handle the details.</small></div></div>
            <div className="floating-note note-two"><span className="note-check"><Check size={16} /></span><div><b>Ready for class</b><small>One less thing to worry about.</small></div></div>
            <div className="visual-caption">YOUR WORK, PRESENTED WELL.</div>
          </div>
        </section>

        <section className="trust-strip">
          <div><ShieldCheck size={19} /><span>Careful document handling</span></div>
          <div><Clock3 size={19} /><span>Convenient order tracking</span></div>
          <div><Headphones size={19} /><span>Friendly student support</span></div>
        </section>

        <DocumentStudio onUseCover={(file) => { if (file) { setGeneratedCover(file); flash('Cover page created. Choose “Cover page + PDF assignment” when placing your print order.'); } else setGeneratedCover(null); }} />

        <section className="section-wrap services-section" id="services">
          <div className="section-heading">
            <div><div className="eyebrow">WHAT WE CAN DO FOR YOU</div><h2>Print work. <em>Less worry.</em></h2></div>
            <p>All the essentials for your academic journey, brought together in one simple place.</p>
          </div>
          <div className="service-grid">
            {services.map(({ icon: Icon, title, type, text }, index) => (
              <article className="service-card" key={title}>
                <div className="service-icon">{<Icon size={23} />}</div>
                <span className="service-number">0{index + 1}</span>
                <h3>{title}</h3><p>{text}</p>
                <p className="service-rate">{describeServiceRate(type, prices)}</p>
                <button className="text-link" onClick={() => openOrder(type)}>Request service <ArrowRight size={15} /></button>
              </article>
            ))}
          </div>
        </section>

        <section className="shop-section" id="shop">
          <div className="section-wrap">
            <div className="section-heading shop-heading">
              <div><div className="eyebrow">THE LITTLE THINGS THAT HELP YOU GO FAR</div><h2>Stock up for <em>success.</em></h2></div>
              <p>Useful study supplies selected with students in mind.</p>
            </div>
            <div className="shop-toolbar">
              <div className="category-list">
                {categories.map((category) => <button key={category} className={activeCategory === category ? 'category active' : 'category'} onClick={() => setActiveCategory(category)}>{category}</button>)}
              </div>
              <label className="search-field"><Search size={17} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Find an item..." /></label>
            </div>
            {catalogueStatus === 'error' && <div className="empty-state" role="alert">We could not load the product list, so prices are not shown. <button type="button" className="category active" onClick={retryCatalogue}>Try again</button></div>}
            {catalogueStatus === 'loading' && <div className="empty-state" role="status">Loading products…</div>}
            <div className="product-grid">
              {catalogueStatus === 'ready' && visibleProducts.map((product) => (
                <article className="product-card" key={product.id}>
                  <div className={'product-art art-' + product.id}>{product.image ? <img className="product-image" src={product.image} alt={product.name} loading="lazy" /> : <span className="product-emoji">{product.icon}</span>}<span className="product-tag">{product.tag}</span></div>
                  <div className="product-info"><div><h3>{product.name}</h3><p>{product.detail}</p></div><div className="product-buy"><b>{money(product.price)}</b><button aria-label={'Add ' + product.name + ' to bag'} onClick={() => addToCart(product)}><Plus size={18} /></button></div></div>
                </article>
              ))}
              {catalogueStatus === 'ready' && visibleProducts.length === 0 && <div className="empty-state">No items match your search. Try another name or category.</div>}
            </div>
            <p className="price-note">Prices are set by the shop and confirmed when your order is received.</p>
          </div>
        </section>

        <section className="print-cta section-wrap">
          <div className="cta-icon"><UploadCloud size={29} /></div>
          <div><div className="eyebrow">HAVE A DOCUMENT READY?</div><h2>Your assignment. <em>Our next job.</em></h2><p>Prepare your PDF or Word document and start a print request.</p></div>
          <button className="button button-white" onClick={() => openOrder('Printing')}>Start a print order <ArrowRight size={17} /></button>
        </section>

        <section className="section-wrap how-section">
          <div className="section-heading"><div><div className="eyebrow">A SIMPLE WAY TO GET IT DONE</div><h2>Three steps. <em>That's it.</em></h2></div></div>
          <div className="steps-grid"><div><span>01</span><h3>Choose your service</h3><p>Select printing, binding or the supplies you need.</p></div><div><span>02</span><h3>Send your details</h3><p>Share your document or add products to your bag.</p></div><div><span>03</span><h3>Follow your order</h3><p>Keep your tracking reference handy and stay updated.</p></div></div>
        </section>
      </main>

      <footer className="footer">
        <div className="section-wrap footer-inner"><div className="brand footer-brand"><span className="brand-mark"><img src={SHOP.logoUrl} alt="University of Dodoma official logo" /></span><span>{SHOP.name}<span className="brand-dot">.</span><small>{SHOP.tagline}</small></span></div><p>Helping students get their best work out into the world.</p><div className="footer-bottom"><span>© 2026 Stationery. Built for students.</span><button onClick={() => setModal('support')}>Need help? Contact support <ArrowRight size={14} /></button></div></div>
      </footer>

      {notice && <div className="toast"><Check size={16} />{notice}</div>}

      {modal && <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setModal(''); }}>
        <div className="modal-panel">
          <div className="modal-header"><div><span className="eyebrow">STATIONERY / STUDENT SERVICES</span><h2>{modal === 'cart' ? 'Your bag' : modal === 'track' ? 'Track an order' : modal === 'support' ? "We're here to help" : modal === 'order' ? 'Start an order' : 'Your request'}</h2></div><button className="close-modal" onClick={() => setModal('')} aria-label="Close"><X /></button></div>
          {modal === 'cart' && <div className="cart-content">{cart.length === 0 ? <div className="empty-cart"><ShoppingCart size={32} /><h3>Your bag is waiting</h3><p>Add stationery essentials from the shop to see them here.</p><button className="button button-primary" onClick={() => { setModal(''); scrollTo('shop'); }}>Browse the shop</button></div> : <><div className="cart-items">{cart.map((item) => <div className="cart-row" key={item.id}><span className="cart-emoji">{item.icon}</span><div className="cart-item-name"><b>{item.name}</b><small>{money(item.price)} each</small></div><div className="quantity"><button onClick={() => changeQuantity(item.id, -1)}><Minus size={13} /></button><span>{item.quantity}</span><button onClick={() => changeQuantity(item.id, 1)}><Plus size={13} /></button></div><b>{money(item.price * item.quantity)}</b></div>)}</div><div className="cart-total"><span>Estimated total</span><b>{money(cartTotal)}</b></div><p className="form-hint">Checkout and payment will be connected in a later development phase.</p><button className="button button-primary full-button" onClick={() => { setModal('order'); setOrderType(STATIONERY_ORDER_TYPE); }}>Continue with request <ArrowRight size={16} /></button></>}</div>}
          {modal === 'order' && <form className="order-form" onSubmit={submitOrder}>
            <p className="form-intro">Tell us what you need and attach your PDF or Word document. Your order and document will be sent securely to the shop.</p>
            <label>What do you need?<select value={orderType} onChange={(e) => setOrderType(e.target.value)}><option>Printing</option><option>Photocopying</option><option>University form</option><option>Binding & finishing</option><option>{STATIONERY_ORDER_TYPE}</option></select></label>
            {orderType === 'Printing' && <label>How are you submitting your document?<select value={submissionMode} onChange={(e) => setSubmissionMode(e.target.value)}><option value="complete_document">Complete document (already has a cover page)</option><option value="cover_and_assignment">Add a generated UDOM cover page to my PDF assignment</option></select><small className="field-note">{submissionMode === 'cover_and_assignment' ? (generatedCover ? 'Your generated cover is ready. Upload the assignment PDF below; the cover will be added as page 1.' : 'Create your cover in the Document Workspace above, then upload your PDF assignment.') : 'Upload your finished PDF or Word document. It will be printed without changes.'}</small></label>}
            <label>Order type<select value={customerType} onChange={(e) => setCustomerType(e.target.value)}><option>Individual</option><option>Group</option></select></label>
            {customerType === 'Group' && <>
              <label>Number of group members<select value={groupMemberCount} onChange={(e) => setGroupMemberCount(Number(e.target.value))}>{Array.from({length: 30}, (_, i) => i + 2).map(n => <option key={n} value={n}>{n} members</option>)}</select></label>
              <div className="group-members-heading"><b>Group member information</b><small>Enter each member's details below.</small></div>
              {Array.from({length: groupMemberCount}, (_, index) => <fieldset className="group-member-card" key={index}><legend>Member {index + 1}</legend><label>Full name<input name={`member_name_${index}`} required placeholder="Member full name" /></label><label>Registration number<input name={`member_registration_${index}`} required placeholder="e.g. T24-..." /></label><label>Phone number<input name={`member_phone_${index}`} required type="tel" placeholder="+255 ..." /></label></fieldset>)}
            </>}
            <label>Full name<input name="customer_name" required placeholder="Your name" /></label>
            <label>Student registration number <input name="registration_number" placeholder="e.g. T24-..." /></label>
            <label>Phone number <input name="phone" required type="tel" placeholder="+255 ..." /></label>
            {orderType !== STATIONERY_ORDER_TYPE && <>
              {orderType !== 'Binding & finishing' && <label>{orderType === 'Printing' ? (submissionMode === 'cover_and_assignment' ? 'Assignment PDF (maximum 20 MB)' : 'Complete document: PDF or Word (maximum 20 MB)') : 'Document: PDF or Word (optional, maximum 20 MB)'} <input name="document_file" type="file" accept={orderType === 'Printing' && submissionMode === 'cover_and_assignment' ? '.pdf,application/pdf' : DOCUMENT_ACCEPT} required={orderType === 'Printing'} onChange={onDocumentChange} /></label>}
              {PAGE_BASED_TYPES.includes(orderType) && <label>Number of pages <input name="pages" type="number" inputMode="numeric" min="1" max={MAX_PAGES} required value={pages} onChange={(e) => { setPages(e.target.value); setPagesNote(''); }} placeholder="Filled in automatically from your PDF" />
                {pagesNote && <small className="field-note">{pagesNote}</small>}</label>}
              <div className="order-print-options">
                <label>{orderType === 'Binding & finishing' ? 'Documents to bind' : 'Copies'}<input name="copies" type="number" inputMode="numeric" min="1" max={MAX_COPIES} value={copies} onChange={(e) => setCopies(e.target.value)} /></label>
                {(orderType === 'Printing' || orderType === 'University form') && <label>Paper size<select name="paper_size" value={paperSize} onChange={(e) => setPaperSize(e.target.value)}>{PAPER_SIZES.map((size) => <option key={size}>{size}</option>)}</select></label>}
                {orderType === 'Printing' && <label>Colour<select name="colour_mode" value={colourMode} onChange={(e) => setColourMode(e.target.value)}>{COLOUR_MODES.map((mode) => <option key={mode}>{mode}</option>)}</select></label>}
              </div>
              {PAGE_BASED_TYPES.includes(orderType) && <label className="check-row"><input type="checkbox" checked={addBinding} onChange={(e) => setAddBinding(e.target.checked)} /> Add binding ({formatTZS(prices.binding)} per document)</label>}
              <div className="price-estimate" aria-live="polite">
                <b className="price-estimate-title">Your cost</b>
                {quote.ready
                  ? <>
                      {quote.lines.map((line) => <div className="price-line" key={line.label}><span>{line.label}</span><b>{formatTZS(line.amount)}</b></div>)}
                      <div className="price-total"><span>Total</span><strong>{formatTZS(quote.total)}</strong></div>
                    </>
                  : <p className="price-wait">{countingPages ? 'Counting the pages in your document…' : 'Attach your document or enter the number of pages to see your cost.'}</p>}
                <small>Rates: black & white {formatTZS(prices.print_bw)} · colour {formatTZS(prices.print_colour)} · photocopy {formatTZS(prices.copy)} · university form {formatTZS(prices.form_page)} (each per page) · binding {formatTZS(prices.binding)} per document. The shop confirms the final amount when it checks your document.</small>
              </div>
            </>}
            <div aria-hidden="true" style={{ position: 'absolute', left: '-9999px', height: 0, overflow: 'hidden' }}>
              <label>Leave this empty <input name="contact_fax_hp" tabIndex={-1} autoComplete="off" /></label>
            </div>
            <label>Anything else we should know? <textarea name="details" rows="3" placeholder="Optional: binding style, stapling, deadline…" /></label>
            <button className="button button-primary full-button" type="submit" disabled={savingOrder}>{savingOrder ? "Saving order..." : "Submit order"} <ArrowRight size={16} /></button>
          </form>}
          {modal === 'submitted' && <div className="success-state"><span><Check size={25} /></span><h3>Order received</h3><p>Your order has been saved. Keep this tracking reference:</p><strong>{lastOrderReference}</strong><OrderUpdates reference={lastOrderReference} phone={lastOrderPhone} /><button className="button button-primary" onClick={() => setModal('')}>Got it</button></div>}
          {modal === 'track' && <form className="order-form" onSubmit={trackOrder}><p className="form-intro">Enter the reference given to you after your order is confirmed.</p><label>Order reference<input required value={trackingReference} onChange={e => setTrackingReference(e.target.value)} placeholder="e.g. STN-000123" /></label><button className="button button-primary full-button" disabled={trackingLoading}>{trackingLoading ? 'Checking...' : 'Check order status'} <ArrowRight size={16} /></button>{trackingResult && <div className="tracking-result">{trackingResult.error ? trackingResult.error : <>Status: <b>{trackingResult.status}</b><br/>Order type: {trackingResult.order_type}</>}</div>}</form>}
          {modal === 'support' && <div className="support-content"><p>Need help choosing a service or preparing a document? Contact details will be added once the business phone number and support channel are confirmed.</p><div className="support-placeholder"><Headphones size={22} /><span>Student-friendly support is part of the plan.</span></div></div>}
        </div>
      </div>}
    </div>
  );
}