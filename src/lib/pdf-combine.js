import { PDFDocument } from 'pdf-lib';

export async function combineCoverAndAssignment(coverFile, assignmentFile) {
  if (!coverFile || !assignmentFile || !/\.pdf$/i.test(assignmentFile.name)) throw new Error('A generated cover and PDF assignment are required.');
  const merged = await PDFDocument.create();
  for (const file of [coverFile, assignmentFile]) {
    const source = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
    const pages = await merged.copyPages(source, source.getPageIndices());
    pages.forEach((page) => merged.addPage(page));
  }
  return new File([await merged.save()], 'assignment-with-cover.pdf', { type: 'application/pdf' });
}
