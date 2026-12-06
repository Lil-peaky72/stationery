// The shop catalogue. Products, prices and photos come from the database (public.stationery_products).
// The built-in list below is only a fallback for when the database cannot be reached or product-catalogue.sql
// has not been run yet. Prices shown in the bag are estimates: the database prices every order itself.

export const BUILT_IN_PRODUCTS = [
  { id: 1, name: 'Casio FX-991MS Scientific Calculator', category: 'Study tools', price: 18000, detail: 'Standard FX-991 model', image: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcTVOcHccq1gXnHjFfrLZckvwLm_YMbXYBPydLlav1teRQ&s=10', tag: 'Scientific calculator', order: 1 },
  { id: 2, name: 'Casio FX-991ES Plus (Green Button)', category: 'Study tools', price: 25000, detail: 'FX-991ES Plus scientific calculator', image: 'https://mykariakoo.co.tz/cdn/shop/products/s-l640_1e68bccb-37eb-4226-a844-1398c380a584.jpg?v=1608823619', tag: 'Green-button model', order: 2 },
  { id: 3, name: 'Mini Exercise Book', category: 'Books', price: 1000, detail: 'Pocket-size notebook', image: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQ73fBr1gi_0JY3giqdbvu_ogtQdglLXdUz8HSEgo97NA&s', tag: 'Mini book', order: 3 },
  { id: 4, name: 'Exercise Book Q2', category: 'Books', price: 2500, detail: '2-quire counter book', image: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcSonv_soEsKFj2fE89iMhN9CWOlhSaBLW8jBXkas199TQ&s', tag: '2 quire', order: 4 },
  { id: 5, name: 'Exercise Book Q3', category: 'Books', price: 3500, detail: '3-quire counter book', image: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQ-QaWdhl8RrCV5KkMyGiCcebUkpDty7nRnIjpsgkniZA&s=10', tag: '3 quire', order: 5 },
  { id: 6, name: 'Exercise Book Q4', category: 'Books', price: 4500, detail: '4-quire exercise book', image: 'https://masumin.co.tz/cdn/shop/products/fhdghfghf_1024x.png?v=1623158648', tag: '4 quire', order: 6 },
  { id: 7, name: 'Blue Ballpoint Pen', category: 'Writing', price: 200, detail: 'Everyday blue-ink pen', image: 'https://satoytrade.co.za/20773-large_default/pen-ballpoint-blue-tip-10mm-1pc-every-deli.jpg', tag: 'Everyday pen', order: 7 },
  { id: 8, name: 'Premium Black Pen', category: 'Writing', price: 500, detail: 'Black ballpoint pen', image: 'https://i3.momoshop.com.tw/1770798482/goodsimg/0009/682/104/9682104_O_m.webp', tag: 'Premium pen', order: 8 },
  { id: 9, name: 'Document File', category: 'Organisation', price: 2500, detail: 'A4 · durable cover', icon: '📁', tag: 'Stay organised', order: 9 }
];

export const SHOP_COLUMNS = 'id, name, category, price, detail, image_url, tag, icon, sort_order';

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
