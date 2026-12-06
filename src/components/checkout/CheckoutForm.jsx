import React from 'react';
import { ArrowRight } from 'lucide-react';

export default function CheckoutForm({
  submitOrder, orderType, setOrderType, submissionMode, setSubmissionMode,
  generatedCover, customerType, setCustomerType, groupMemberCount, setGroupMemberCount,
  onDocumentChange, documentAccept, pageBasedTypes, maxPages, pages, setPages,
  pagesNote, setPagesNote, maxCopies, copies, setCopies, paperSizes, paperSize,
  setPaperSize, colourModes, colourMode, setColourMode, addBinding, setAddBinding,
  formatMoney, prices, quote, countingPages, savingOrder
}) {
  return (
    <form className="order-form" onSubmit={submitOrder}>
      <p className="form-intro">Tell us what you need and attach your PDF or Word document. Your order and document will be sent securely to the shop.</p>
      <label>What do you need?<select value={orderType} onChange={(e) => setOrderType(e.target.value)}><option>Printing</option><option>Photocopying</option><option>University form</option><option>Binding & finishing</option><option>Stationery purchase</option></select></label>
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
      {orderType !== 'Stationery purchase' && <>
        {orderType !== 'Binding & finishing' && <label>{orderType === 'Printing' ? (submissionMode === 'cover_and_assignment' ? 'Assignment PDF (maximum 20 MB)' : 'Complete document: PDF or Word (maximum 20 MB)') : 'Document: PDF or Word (optional, maximum 20 MB)'} <input name="document_file" type="file" accept={orderType === 'Printing' && submissionMode === 'cover_and_assignment' ? '.pdf,application/pdf' : documentAccept} required={orderType === 'Printing'} onChange={onDocumentChange} /></label>}
        {pageBasedTypes.includes(orderType) && <label>Number of pages <input name="pages" type="number" inputMode="numeric" min="1" max={maxPages} required value={pages} onChange={(e) => { setPages(e.target.value); setPagesNote(''); }} placeholder="Filled in automatically from your PDF" />{pagesNote && <small className="field-note">{pagesNote}</small>}</label>}
        <div className="order-print-options">
          <label>{orderType === 'Binding & finishing' ? 'Documents to bind' : 'Copies'}<input name="copies" type="number" inputMode="numeric" min="1" max={maxCopies} value={copies} onChange={(e) => setCopies(e.target.value)} /></label>
          {(orderType === 'Printing' || orderType === 'University form') && <label>Paper size<select name="paper_size" value={paperSize} onChange={(e) => setPaperSize(e.target.value)}>{paperSizes.map((size) => <option key={size}>{size}</option>)}</select></label>}
          {orderType === 'Printing' && <label>Colour<select name="colour_mode" value={colourMode} onChange={(e) => setColourMode(e.target.value)}>{colourModes.map((mode) => <option key={mode}>{mode}</option>)}</select></label>}
        </div>
        {pageBasedTypes.includes(orderType) && <label className="check-row"><input type="checkbox" checked={addBinding} onChange={(e) => setAddBinding(e.target.checked)} /> Add binding ({formatMoney(prices.binding)} per document)</label>}
        <div className="price-estimate" aria-live="polite">
          <b className="price-estimate-title">Your cost</b>
          {quote.ready ? <>
            {quote.lines.map((line) => <div className="price-line" key={line.label}><span>{line.label}</span><b>{formatMoney(line.amount)}</b></div>)}
            <div className="price-total"><span>Total</span><strong>{formatMoney(quote.total)}</strong></div>
          </> : <p className="price-wait">{countingPages ? 'Counting the pages in your document…' : 'Attach your document or enter the number of pages to see your cost.'}</p>}
          <small>Rates: black & white {formatMoney(prices.print_bw)} · colour {formatMoney(prices.print_colour)} · photocopy {formatMoney(prices.copy)} · university form {formatMoney(prices.form_page)} (each per page) · binding {formatMoney(prices.binding)} per document. The shop confirms the final amount when it checks your document.</small>
        </div>
      </>}
      <div aria-hidden="true" style={{ position: 'absolute', left: '-9999px', height: 0, overflow: 'hidden' }}>
        <label>Leave this empty <input name="contact_fax_hp" tabIndex={-1} autoComplete="off" /></label>
      </div>
      <label>Anything else we should know? <textarea name="details" rows="3" placeholder="Optional: binding style, stapling, deadline…" /></label>
      <button className="button button-primary full-button" type="submit" disabled={savingOrder}>{savingOrder ? "Saving order..." : "Submit order"} <ArrowRight size={16} /></button>
    </form>
  );
}
