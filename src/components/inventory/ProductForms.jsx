import React, { useEffect, useRef, useState } from 'react';
import {
  ADD_REASONS, REMOVE_REASONS, describeError, emptyProductForm,
  kindLabel, productToForm, validateProduct, validateStockChange
} from '../../lib/inventory.js';

const fmt = (value) => Math.round(Number(value) || 0).toLocaleString('en-US');

// Forms
// ---------------------------------------------------------------------------------------

function Field({ id, label, error, hint, children }) {
  return (
    <div className="iv-field">
      <label htmlFor={id}>{label}</label>
      {children}
      {error ? <small className="iv-error" id={id + '-msg'} role="alert">{error}</small> : hint ? <small id={id + '-msg'}>{hint}</small> : null}
    </div>
  );
}

function ProductForm({ product, shop, onSave, onCancel }) {
  const creating = !product;
  const [form, setForm] = useState(() => (product ? productToForm(product) : emptyProductForm()));
  const [errors, setErrors] = useState({});
  const [failure, setFailure] = useState('');
  const [saving, setSaving] = useState(false);
  const first = useRef(null);
  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.type === 'checkbox' ? event.target.checked : event.target.value }));

  useEffect(() => { first.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); first.current?.focus({ preventScroll: true }); }, []);

  async function submit(event) {
    event.preventDefault();
    const { errors: found, value } = validateProduct(form, { creating, shop });
    setErrors(found);
    setFailure('');
    if (!value) return;
    setSaving(true);
    try { await onSave(value); } catch (error) { setFailure(describeError(error).message); } finally { setSaving(false); }
  }

  const props = (key) => ({ id: 'iv-' + key, value: form[key], onChange: set(key), 'aria-invalid': errors[key] ? 'true' : undefined, 'aria-describedby': 'iv-' + key + '-msg' });
  return (
    <section className="admin-panel iv-form-panel" aria-label={creating ? 'Add product' : 'Edit product'}>
      <div className="admin-panel-title"><div><h2>{creating ? 'Add a product' : 'Edit ' + product.name}</h2><p>{creating ? 'Stock is added as a recorded movement, so enter any opening stock below.' : 'To change how many are in stock, use Add stock or Remove stock.'}</p></div></div>
      <form className="iv-form" onSubmit={submit} noValidate>
        <Field id="iv-name" label="Product name *" error={errors.name}><input ref={first} type="text" autoComplete="off" maxLength={120} {...props('name')} /></Field>
        <Field id="iv-sku" label="SKU or code" error={errors.sku} hint="Optional. Must be different for each product."><input type="text" autoComplete="off" maxLength={40} {...props('sku')} /></Field>
        <Field id="iv-category" label="Category" error={errors.category} hint="Optional, for example Writing or Paper."><input type="text" autoComplete="off" maxLength={60} {...props('category')} /></Field>
        <Field id="iv-unit" label="Unit" error={errors.unit} hint="For example piece, pack or ream."><input type="text" autoComplete="off" maxLength={20} {...props('unit')} /></Field>
        <Field id="iv-price" label="Selling price (TZS)" error={errors.price}><input type="text" inputMode="numeric" autoComplete="off" placeholder="0" {...props('price')} /></Field>
        <Field id="iv-lowStock" label="Low stock warning at" error={errors.lowStock} hint="Warn when this many or fewer are left. 0 switches the warning off."><input type="text" inputMode="numeric" autoComplete="off" {...props('lowStock')} /></Field>
        {shop && (
          <>
            <Field id="iv-imageUrl" label="Picture link" error={errors.imageUrl} hint="Shown in the shop. Paste a full link starting with https://"><input type="text" inputMode="url" autoComplete="off" maxLength={600} placeholder="https://" {...props('imageUrl')} /></Field>
            <Field id="iv-detail" label="Short description" error={errors.detail} hint="One line under the name in the shop."><input type="text" autoComplete="off" maxLength={200} {...props('detail')} /></Field>
            <Field id="iv-tag" label="Label on the picture" error={errors.tag} hint="For example Mini book. Optional."><input type="text" autoComplete="off" maxLength={40} {...props('tag')} /></Field>
            <Field id="iv-sortOrder" label="Order in the shop" error={errors.sortOrder} hint="Lower numbers show first."><input type="text" inputMode="numeric" autoComplete="off" {...props('sortOrder')} /></Field>
            <div className="iv-field iv-check">
              <label><input type="checkbox" checked={form.trackStock} onChange={set('trackStock')} /> Count stock for this product</label>
              <small>Switch on to get low and out-of-stock warnings. Orders still do not change stock automatically.</small>
            </div>
          </>
        )}
        {creating && <Field id="iv-openingQty" label="Opening stock" error={errors.openingQty} hint="How many you have now. Optional."><input type="text" inputMode="numeric" autoComplete="off" placeholder="0" {...props('openingQty')} /></Field>}
        {!creating && (
          <div className="iv-field iv-check">
            <label><input type="checkbox" checked={form.active} onChange={set('active')} /> Active</label>
            <small>{shop ? 'Inactive products disappear from the shop and cannot be ordered. Past orders and stock history are kept.' : 'Inactive products are hidden from the list and raise no warnings. Their history is kept.'}</small>
          </div>
        )}
        {failure && <p className="iv-banner iv-bad" role="alert">{failure}</p>}
        <div className="iv-actions">
          <button type="submit" className="admin-primary" disabled={saving}>{saving ? 'Saving…' : creating ? 'Add product' : 'Save changes'}</button>
          <button type="button" className="admin-quiet" onClick={onCancel} disabled={saving}>Cancel</button>
        </div>
      </form>
    </section>
  );
}

function StockForm({ product, initialDirection, onSave, onCancel }) {
  const [direction, setDirection] = useState(initialDirection);
  const [kind, setKind] = useState(initialDirection === 'add' ? ADD_REASONS[0] : REMOVE_REASONS[0]);
  const [quantity, setQuantity] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const first = useRef(null);
  const reasons = direction === 'add' ? ADD_REASONS : REMOVE_REASONS;

  useEffect(() => { first.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); first.current?.focus({ preventScroll: true }); }, []);

  function chooseDirection(next) {
    setDirection(next);
    setKind((next === 'add' ? ADD_REASONS : REMOVE_REASONS)[0]);
    setError('');
  }

  const checked = validateStockChange({ direction, kind, quantityText: quantity, current: product.quantity, note });
  const after = checked.change !== undefined ? product.quantity + checked.change : null;

  async function submit(event) {
    event.preventDefault();
    if (checked.error) { setError(checked.error); return; }
    setError('');
    setSaving(true);
    try { await onSave({ kind, change: checked.change, note: note.trim() }); } catch (failure) { setError(describeError(failure).message); } finally { setSaving(false); }
  }

  return (
    <section className="admin-panel iv-form-panel" aria-label="Record stock">
      <div className="admin-panel-title"><div><h2>Record stock for {product.name}</h2><p>{fmt(product.quantity)} {product.unit} in stock now. Each change is saved in the history and cannot be edited later.</p></div></div>
      <form className="iv-form" onSubmit={submit} noValidate>
        <div className="iv-field">
          <span className="iv-label" id="iv-dir-label">What happened</span>
          <div className="mg-seg iv-seg" role="group" aria-labelledby="iv-dir-label">
            <button type="button" className={direction === 'add' ? 'active' : ''} onClick={() => chooseDirection('add')}>Add stock</button>
            <button type="button" className={direction === 'remove' ? 'active' : ''} onClick={() => chooseDirection('remove')} disabled={product.quantity <= 0}>Remove stock</button>
          </div>
        </div>
        <Field id="iv-kind" label="Reason">
          <select id="iv-kind" value={kind} onChange={(e) => setKind(e.target.value)}>
            {reasons.map((id) => <option key={id} value={id}>{kindLabel(id)}</option>)}
          </select>
        </Field>
        <Field id="iv-qty" label={`How many ${product.unit}`} hint={direction === 'remove' ? `At most ${fmt(product.quantity)}.` : undefined}>
          <input ref={first} id="iv-qty" type="text" inputMode="numeric" autoComplete="off" value={quantity} onChange={(e) => { setQuantity(e.target.value); setError(''); }} aria-describedby="iv-qty-msg" />
        </Field>
        <Field id="iv-note" label="Note" hint="Optional, for example the supplier or delivery number.">
          <input id="iv-note" type="text" autoComplete="off" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        {after !== null && <p className="iv-preview">In stock after this: <strong>{fmt(after)} {product.unit}</strong></p>}
        {error && <p className="iv-banner iv-bad" role="alert">{error}</p>}
        <div className="iv-actions">
          <button type="submit" className="admin-primary" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
          <button type="button" className="admin-quiet" onClick={onCancel} disabled={saving}>Cancel</button>
        </div>
      </form>
    </section>
  );
}

// ---------------------------------------------------------------------------------------

export { ProductForm, StockForm };
