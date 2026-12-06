import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import OrderUpdates from './OrderUpdates.jsx';
import StoreHeader from './components/layout/StoreHeader.jsx';
import TrustStrip from './components/layout/TrustStrip.jsx';
import StoreFooter from './components/layout/StoreFooter.jsx';
import HeroSection from './components/storefront/HeroSection.jsx';
import ServicesSection from './components/storefront/ServicesSection.jsx';
import PrintCallout from './components/storefront/PrintCallout.jsx';
import HowItWorksSection from './components/storefront/HowItWorksSection.jsx';
import ProductCatalogue from './components/shop/ProductCatalogue.jsx';
import CartContents from './components/shop/CartContents.jsx';
import CheckoutForm from './components/checkout/CheckoutForm.jsx';
import { supabase } from './lib/supabase.js';
import DocumentStudio from './DocumentStudio.jsx';
import { cartToOrderItems, categoriesOf, loadCatalogue, syncCart } from './lib/catalogue.js';
import { DEFAULT_PRICES, MAX_COPIES, MAX_PAGES, PAGE_BASED_TYPES, clampInt, formatTZS, mergePrices, priceOrder } from './lib/pricing.js';
import { DOCUMENT_ACCEPT, DOCUMENT_TYPES, MAX_DOCUMENT_BYTES, countDocumentPages, documentExtension, isAllowedDocument, storagePathFor } from './lib/documents.js';
import {
  ArrowRight, Check, ChevronDown, Clock3,
  Headphones, Search, Sparkles, X
} from 'lucide-react';


const PAPER_SIZES = ['A4', 'A3', 'Letter', 'Legal'];
const COLOUR_MODES = ['Black & white', 'Colour'];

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
    const { pages: count, kind } = await countDocumentPages(file);
    setCountingPages(false);
    if (count) {
      setPages(String(Math.min(count, MAX_PAGES)));
      const noun = count === 1 ? 'page' : 'pages';
      setPagesNote(count > MAX_PAGES
        ? `This document has ${count} pages. Please contact the shop for very large jobs.`
        : kind === 'docx'
          ? `Word says your document has ${count} ${noun}. Please check this is right. You can change it.`
          : `${count} ${noun} found in your PDF. You can change this if needed.`);
    } else if (kind === 'doc') {
      setPagesNote('Please type the number of pages. (Tip: saving your file as .docx or PDF lets us count them for you.)');
    } else {
      setPagesNote('We could not count the pages automatically. Please type the number of pages.');
    }
  }

  const cartTotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);

  function addToCart(product) {
    setCart((current) => {
      const found = current.find((item) => item.id === product.id);
      return found
        ? current.map((item) => item.id === product.id ? { ...item, quantity: item.quantity + 1 } : item)
        : [...current, { ...product, quantity: 1 }];
    });
    setNotice(product.name + ' added to your bag');
    window.setTimeout(() => setNotice(''), 2400);
  }

  function changeQuantity(id, amount) {
    setCart((current) => current
      .map((item) => item.id === id ? { ...item, quantity: item.quantity + amount } : item)
      .filter((item) => item.quantity > 0));
  }

  function flash(message, duration = 4000) {
    setNotice(message);
    window.setTimeout(() => setNotice(''), duration);
  }

  async function submitOrder(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);

    // Hidden field that real customers never see; simple bots tend to fill it in.
    if (fields.get('contact_fax_hp')) return;

    const uploadedFile = fields.get('document_file');
    let documentFile = uploadedFile instanceof File && uploadedFile.size > 0 ? uploadedFile : null;
    const hasFile = orderType !== 'Stationery purchase' && Boolean(documentFile);

    if (orderType === 'Printing' && !hasFile) {
      flash('Please attach the document you want printed.');
      return;
    }
    if (orderType === 'Printing' && submissionMode === 'cover_and_assignment') {
      if (!generatedCover) { flash('First create your cover page using the Document Workspace button above.'); return; }
      if (!documentFile || !/\.pdf$/i.test(documentFile.name)) { flash('Cover-page mode currently requires a PDF assignment.'); return; }
      try {
        const { combineCoverAndAssignment } = await import('./lib/pdf-combine.js');
        documentFile = await combineCoverAndAssignment(generatedCover, documentFile);
      }
      catch (error) { console.error('PDF combination failed', error); flash('Could not combine the cover and assignment. Please check that the PDF is not damaged or password-protected.'); return; }
    }
    if (orderType !== 'Stationery purchase' && !quote.ready) {
      flash('Please enter the number of pages so we can work out your cost.');
      return;
    }
    if (hasFile) {
      if (!isAllowedDocument(documentFile)) { flash('Please attach a PDF or Word document (.pdf, .doc or .docx).'); return; }
      if (documentFile.size > MAX_DOCUMENT_BYTES) { flash('The document must be 20 MB or smaller.'); return; }
    }

    const groupMembers = customerType === 'Group' ? Array.from({ length: groupMemberCount }, (_, index) => ({
      full_name: String(fields.get(`member_name_${index}`) || '').trim(),
      registration_number: String(fields.get(`member_registration_${index}`) || '').trim(),
      phone: String(fields.get(`member_phone_${index}`) || '').trim()
    })) : [];
    const orderDetails = [
      String(fields.get('details') || '').trim(),
      orderType === 'Printing' ? (submissionMode === 'cover_and_assignment' ? 'DOCUMENT MODE: Generated UDOM cover + PDF assignment (combined PDF)' : 'DOCUMENT MODE: Complete uploaded document (unchanged)') : '',
      customerType === 'Group'
        ? `GROUP ORDER (${groupMembers.length} MEMBERS)\n${groupMembers.map((m, i) => `${i + 1}. ${m.full_name} | ${m.registration_number} | ${m.phone}`).join('\n')}`
        : 'INDIVIDUAL ORDER'
    ].filter(Boolean).join('\n\n');

    setSavingOrder(true);
    const reference = 'STN-' + crypto.randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase();

    let filePath = null;
    if (hasFile) {
      filePath = storagePathFor(reference, documentFile.name);
      const { error: uploadError } = await supabase.storage
        .from('print-jobs')
        .upload(filePath, documentFile, { contentType: DOCUMENT_TYPES[documentExtension(documentFile.name)], upsert: false });
      if (uploadError) {
        console.error('Document upload failed', uploadError);
        setSavingOrder(false);
        flash('Could not upload your document. Please try again, or send it as a PDF.');
        return;
      }
    }

    const order = {
      reference,
      customer_name: String(fields.get('customer_name') || '').trim(),
      registration_number: String(fields.get('registration_number') || '').trim() || null,
      phone: String(fields.get('phone') || '').trim(),
      order_type: orderType,
      details: orderDetails || null,
      // Only product and quantity are sent. The database looks up the real prices and works out the total.
      items: orderType === 'Stationery purchase' ? cartToOrderItems(cart) : [],
      total_amount: orderType === 'Stationery purchase' ? cartTotal : quote.total
    };

    if (orderType !== 'Stationery purchase') {
      order.copies = clampInt(copies, 1, MAX_COPIES, 1);
      if (PAGE_BASED_TYPES.includes(orderType)) {
        order.pages = clampInt(billablePages, 1, MAX_PAGES, 1);
        order.add_binding = addBinding;
      }
      if (orderType === 'Printing' || orderType === 'University form') order.paper_size = PAPER_SIZES.includes(paperSize) ? paperSize : 'A4';
      if (orderType === 'Printing') order.colour_mode = COLOUR_MODES.includes(colourMode) ? colourMode : 'Black & white';
    }
    if (hasFile) {
      order.file_path = filePath;
      order.file_name = documentFile.name.slice(0, 200);
      order.mime_type = DOCUMENT_TYPES[documentExtension(documentFile.name)];
    }

    let { error } = await supabase.from('orders').insert(order);
    if (error && ['42501', 'PGRST204', '42703'].includes(error.code) && order.copies !== undefined) {
      // The database has not been updated for print options or page counts yet
      // (supabase/printing-hardening.sql and supabase/pricing-and-analytics.sql).
      // Save the order without them rather than losing it.
      const { copies: _c, paper_size: _p, colour_mode: _m, pages: _g, add_binding: _b, ...basicOrder } = order;
      ({ error } = await supabase.from('orders').insert(basicOrder));
    }
    setSavingOrder(false);
    if (error) {
      console.error('Order could not be saved', error);
      flash(error.code === '22023' && error.message ? error.message : 'Could not save your order. Please try again. (' + (error.code || 'error') + ')', 7000);
      return;
    }
    setLastOrderReference(reference);
    setLastOrderPhone(order.phone || '');
    setCart([]);
    setModal('submitted');
  }

  async function trackOrder(event) {
    event.preventDefault();
    setTrackingLoading(true);
    setTrackingResult(null);
    const { data, error } = await supabase.rpc('track_stationery_order', {
      order_reference: trackingReference.trim().toUpperCase()
    });
    setTrackingLoading(false);
    setTrackingResult(error || !data?.length
      ? { error: 'No order was found with that reference.' }
      : data[0]);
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
      <StoreHeader mobileMenu={mobileMenu} setMobileMenu={setMobileMenu} scrollTo={scrollTo} setModal={setModal} cartCount={cartCount} />

      <main>
        <HeroSection onPrint={() => openOrder('Printing')} onExplore={() => scrollTo('shop')} />

        <TrustStrip />

        <DocumentStudio onUseCover={(file) => { if (file) { setGeneratedCover(file); flash('Cover page created. Choose “Cover page + PDF assignment” when placing your print order.'); } else setGeneratedCover(null); }} />

        <ServicesSection prices={prices} onRequest={openOrder} />

        <section className="shop-section" id="shop">
          <div className="section-wrap">
            <div className="section-heading shop-heading">
              <div><div className="eyebrow">THE LITTLE THINGS THAT HELP YOU GO FAR</div><h2>Stock up for <em>success.</em></h2></div>
              <p>Useful study supplies selected with students in mind.</p>
            </div>
            <ProductCatalogue
              categories={categories}
              activeCategory={activeCategory}
              onCategoryChange={setActiveCategory}
              search={search}
              onSearchChange={setSearch}
              status={catalogueStatus}
              onRetry={retryCatalogue}
              products={visibleProducts}
              onAdd={addToCart}
              formatMoney={money}
            />
            <p className="price-note">Prices are set by the shop and confirmed when your order is received.</p>
          </div>
        </section>

        <PrintCallout onPrint={() => openOrder('Printing')} />

        <HowItWorksSection />
      </main>

      <StoreFooter onSupport={() => setModal("support")} />

      {notice && <div className="toast"><Check size={16} />{notice}</div>}

      {modal && <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setModal(''); }}>
        <div className="modal-panel">
          <div className="modal-header"><div><span className="eyebrow">STATIONERY / STUDENT SERVICES</span><h2>{modal === 'cart' ? 'Your bag' : modal === 'track' ? 'Track an order' : modal === 'support' ? "We're here to help" : modal === 'order' ? 'Start an order' : 'Your request'}</h2></div><button className="close-modal" onClick={() => setModal('')} aria-label="Close"><X /></button></div>
          {modal === 'cart' && <CartContents
            cart={cart}
            cartTotal={cartTotal}
            formatMoney={money}
            onQuantityChange={changeQuantity}
            onBrowse={() => { setModal(''); scrollTo('shop'); }}
            onContinue={() => { setModal('order'); setOrderType('Stationery purchase'); }}
          />}
          {modal === 'order' && <CheckoutForm
            submitOrder={submitOrder}
            orderType={orderType} setOrderType={setOrderType}
            submissionMode={submissionMode} setSubmissionMode={setSubmissionMode}
            generatedCover={generatedCover}
            customerType={customerType} setCustomerType={setCustomerType}
            groupMemberCount={groupMemberCount} setGroupMemberCount={setGroupMemberCount}
            onDocumentChange={onDocumentChange}
            documentAccept={DOCUMENT_ACCEPT} pageBasedTypes={PAGE_BASED_TYPES}
            maxPages={MAX_PAGES} pages={pages} setPages={setPages}
            pagesNote={pagesNote} setPagesNote={setPagesNote}
            maxCopies={MAX_COPIES} copies={copies} setCopies={setCopies}
            paperSizes={PAPER_SIZES} paperSize={paperSize} setPaperSize={setPaperSize}
            colourModes={COLOUR_MODES} colourMode={colourMode} setColourMode={setColourMode}
            addBinding={addBinding} setAddBinding={setAddBinding}
            formatMoney={formatTZS} prices={prices} quote={quote}
            countingPages={countingPages} savingOrder={savingOrder}
          />}
          {modal === 'submitted' && <div className="success-state"><span><Check size={25} /></span><h3>Order received</h3><p>Your order has been saved. Keep this tracking reference:</p><strong>{lastOrderReference}</strong><OrderUpdates reference={lastOrderReference} phone={lastOrderPhone} /><button className="button button-primary" onClick={() => setModal('')}>Got it</button></div>}
          {modal === 'track' && <form className="order-form" onSubmit={trackOrder}><p className="form-intro">Enter the reference given to you after your order is confirmed.</p><label>Order reference<input required value={trackingReference} onChange={e => setTrackingReference(e.target.value)} placeholder="e.g. STN-000123" /></label><button className="button button-primary full-button" disabled={trackingLoading}>{trackingLoading ? 'Checking...' : 'Check order status'} <ArrowRight size={16} /></button>{trackingResult && <div className="tracking-result">{trackingResult.error ? trackingResult.error : <>Status: <b>{trackingResult.status}</b><br/>Order type: {trackingResult.order_type}</>}</div>}</form>}
          {modal === 'support' && <div className="support-content"><p>Need help choosing a service or preparing a document? Contact details will be added once the business phone number and support channel are confirmed.</p><div className="support-placeholder"><Headphones size={22} /><span>Student-friendly support is part of the plan.</span></div></div>}
        </div>
      </div>}
    </div>
  );
}