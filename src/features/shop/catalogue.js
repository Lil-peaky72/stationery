// The shop catalogue. Products, prices and photos live in the database (public.stationery_products) and are
// edited in the admin Inventory tab; the first set of products is seeded by supabase/product-catalogue.sql.
// Prices shown in the bag are estimates: the database prices every order itself.

const SHOP_COLUMNS = 'id, name, category, price, detail, image_url, tag, icon, sort_order';

// A database row in the shape the shop uses.
export function rowToProduct(row) {
  return {
    id: row.id,
    name: row.name,
    category: row.category || 'Other',
    price: Number(row.price) || 0,
    detail: row.detail || '',
    image: row.image_url || undefined,
    icon: row.icon || (row.image_url ? undefined : '🛍️'),
    tag: row.tag || '',
    order: Number(row.sort_order) || 0
  };
}

// Returns { products, ok }. On any problem or an empty catalogue it returns ok:false, so the shop can say so
// and offer a retry instead of showing prices that may be out of date.
export async function loadCatalogue(client) {
  try {
    const { data, error } = await client.from('stationery_products').select(SHOP_COLUMNS).eq('active', true).order('sort_order', { ascending: true }).order('name', { ascending: true });
    if (error || !Array.isArray(data) || data.length === 0) return { products: [], ok: false };
    return { products: data.map(rowToProduct), ok: true };
  } catch {
    return { products: [], ok: false };
  }
}

export const categoriesOf = (products) => ['All', ...[...new Set(products.map((p) => p.category))].sort((a, b) => a.localeCompare(b))];

// Keeps the bag in step with the catalogue: removed or inactive products leave the bag, prices and names update.
export function syncCart(cart, products) {
  const byId = new Map(products.map((p) => [String(p.id), p]));
  const next = [];
  for (const line of cart) {
    const product = byId.get(String(line.id));
    if (product) next.push({ ...product, quantity: line.quantity });
  }
  return next;
}

// What is sent to the database for a stationery order: only which product and how many.
export const cartToOrderItems = (cart) => cart.map((line) => ({ id: line.id, quantity: line.quantity }));
