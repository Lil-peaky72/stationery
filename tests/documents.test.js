import test from 'node:test';
import assert from 'node:assert/strict';
import { DOCUMENT_ACCEPT, DOCUMENT_TYPES, documentExtension, isAllowedDocument, isPdfPath, isWordPath, storagePathFor } from '../src/lib/documents.js';
test('documentExtension handles case and missing extension', () => { assert.equal(documentExtension('Assignment.PDF'), 'pdf'); assert.equal(documentExtension('report.docx'), 'docx'); assert.equal(documentExtension('no-extension'), ''); });
test('only supported document extensions are accepted', () => { assert.equal(isAllowedDocument({ name: 'paper.pdf' }), true); assert.equal(isAllowedDocument({ name: 'paper.doc' }), true); assert.equal(isAllowedDocument({ name: 'paper.docx' }), true); assert.equal(isAllowedDocument({ name: 'script.exe' }), false); assert.equal(isAllowedDocument(null), false); });
test('file path helpers classify PDF and Word paths', () => { assert.equal(isPdfPath('orders/file.PDF'), true); assert.equal(isWordPath('orders/file.docx'), true); assert.equal(isWordPath('orders/file.pdf'), false); });
test('storagePathFor sanitizes file names', () => { assert.equal(storagePathFor('STN-ABC123', 'My notes!.DOCX'), 'STN-ABC123/My_notes_.docx'); });

test('document picker accepts each supported extension and MIME type without an empty entry', () => {
  const accepted = DOCUMENT_ACCEPT.split(',');
  assert.deepEqual(accepted, [
    '.pdf', '.doc', '.docx',
    ...Object.values(DOCUMENT_TYPES)
  ]);
  assert.equal(accepted.at(-1), DOCUMENT_TYPES.docx);
});
