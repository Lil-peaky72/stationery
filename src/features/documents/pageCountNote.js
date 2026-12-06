import { MAX_PAGES } from '../../config/business.js';
import { countDocumentPages } from './documents.js';

// Counts the pages of a chosen file and words the message shown under the "pages" box.
// Returns { pages: string ('' when unknown), note }.
export async function readPageCount(file) {
  const { pages: count, kind } = await countDocumentPages(file);
  return describePageCount(count, kind);
}

export function describePageCount(count, kind) {
  if (count) {
    const noun = count === 1 ? 'page' : 'pages';
    const note = count > MAX_PAGES
      ? `This document has ${count} pages. Please contact the shop for very large jobs.`
      : kind === 'docx'
        ? `Word says your document has ${count} ${noun}. Please check this is right. You can change it.`
        : `${count} ${noun} found in your PDF. You can change this if needed.`;
    return { pages: String(Math.min(count, MAX_PAGES)), note };
  }
  if (kind === 'doc') return { pages: '', note: 'Please type the number of pages. (Tip: saving your file as .docx or PDF lets us count them for you.)' };
  return { pages: '', note: 'We could not count the pages automatically. Please type the number of pages.' };
}
