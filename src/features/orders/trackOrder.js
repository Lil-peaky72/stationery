// Customer order tracking: looks an order up by its reference through the database function
// track_stationery_order, which returns only the fields a customer may see.
export async function trackOrder(supabase, reference) {
  const { data, error } = await supabase.rpc('track_stationery_order', {
    order_reference: String(reference || '').trim().toUpperCase()
  });
  return error || !data?.length ? { error: 'No order was found with that reference.' } : data[0];
}
