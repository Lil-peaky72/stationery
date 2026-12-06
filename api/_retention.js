// Document retention: removes an order's uploaded file 48 hours after it was successfully printed.
// The order itself (customer, prices, quantities, status, history) is never deleted. Only the stored file is,
// and the order is stamped with file_deleted_at only once the file is confirmed gone.
// Safe to run repeatedly: a file that is already gone counts as done, and a failure leaves the order untouched
// so the next run retries it.

export const BUCKET = 'print-jobs';
export const RETENTION_HOURS = 48;
export const BATCH_SIZE = 100;
export const MAX_BATCHES = 5; // up to 500 files per run; stuck files are stepped over so they cannot starve newer ones
// Only orders that were really printed (or went on to collection) lose their file. Pending, Printing,
// Failed and Cancelled orders keep theirs, because the shop may still need to print or retry them.
export const ELIGIBLE_STATUSES = ['Printed', 'Ready for collection', 'Completed'];

// A stored path must be a plain relative object name. Anything odd is skipped, never deleted.
export function splitStoragePath(path) {
  if (typeof path !== 'string') return null;
  const clean = path.trim();
  if (!clean || clean.startsWith('/') || clean.includes('..') || clean.includes('\\') || clean.endsWith('/')) return null;
  const slash = clean.lastIndexOf('/');
  return { folder: slash === -1 ? '' : clean.slice(0, slash), name: clean.slice(slash + 1), path: clean };
}

async function fileExists(storage, { folder, name }) {
  const { data, error } = await storage.list(folder, { search: name, limit: 100 });
  if (error) throw new Error('list failed: ' + error.message);
  return (data || []).some((item) => item.name === name);
}

// Returns 'deleted' | 'already-gone'. Throws if the file could not be confirmed removed.
export async function removeIfPresent(storage, location) {
  if (!(await fileExists(storage, location))) return 'already-gone';
  const { error } = await storage.remove([location.path]);
  if (error) throw new Error('remove failed: ' + error.message);
  if (await fileExists(storage, location)) throw new Error('file still present after removal');
  return 'deleted';
}

export async function runCleanup(supabase, { now = Date.now(), log = console } = {}) {
  const cutoff = new Date(now - RETENTION_HOURS * 3600 * 1000).toISOString();
  const summary = { ok: true, cutoff, examined: 0, deleted: 0, alreadyGone: 0, skipped: 0, failures: [] };
  const storage = supabase.storage.from(BUCKET);
  let offset = 0;
  for (let batch = 0; batch < MAX_BATCHES; batch += 1) {
    const { data: expired, error: queryError } = await supabase
      .from('orders')
      .select('id, reference, file_path')
      .in('status', ELIGIBLE_STATUSES)
      .not('printed_at', 'is', null)
      .lte('printed_at', cutoff)
      .not('file_path', 'is', null)
      .order('printed_at', { ascending: true })
      .range(offset, offset + BATCH_SIZE - 1);
    if (queryError) { log.error('Document retention query failed:', queryError.message); return { ok: false, status: 500, error: 'Could not find expired documents' }; }

    summary.examined += expired?.length || 0;
    const before = summary.deleted + summary.alreadyGone;
    for (const order of expired || []) {
      const location = splitStoragePath(order.file_path);
      if (!location) { summary.skipped += 1; log.warn('Retention skipped an order with an unusable file path:', order.reference); continue; }
      try {
        // Never remove a file that another order still points at and that is not yet due.
        const { count, error: sharedError } = await supabase.from('orders').select('id', { count: 'exact', head: true })
          .eq('file_path', location.path).neq('id', order.id).gt('printed_at', cutoff);
        if (sharedError) throw new Error('shared-file check failed: ' + sharedError.message);
        const { count: unprinted, error: unprintedError } = await supabase.from('orders').select('id', { count: 'exact', head: true })
          .eq('file_path', location.path).neq('id', order.id).is('printed_at', null);
        if (unprintedError) throw new Error('shared-file check failed: ' + unprintedError.message);
        if ((count || 0) + (unprinted || 0) > 0) { summary.skipped += 1; continue; }

        const outcome = await removeIfPresent(storage, location);
        const { error: updateError } = await supabase.from('orders')
          .update({ file_path: null, file_deleted_at: new Date(now).toISOString() })
          .eq('id', order.id).eq('file_path', order.file_path).is('file_deleted_at', null);
        if (updateError) throw new Error('order update failed: ' + updateError.message);
        if (outcome === 'deleted') summary.deleted += 1; else summary.alreadyGone += 1;
      } catch (error) {
        summary.ok = false;
        summary.failures.push({ reference: order.reference, reason: error.message });
        log.error('Document retention failed for', order.reference + ':', error.message);
      }
    }
    offset += (expired?.length || 0) - (summary.deleted + summary.alreadyGone - before); // rows still present stay in the window
    if (!expired || expired.length < BATCH_SIZE) break;
  }
  return { ...summary, status: summary.failures.length ? 207 : 200 };
}
