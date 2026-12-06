// The shopping bag: small pure functions, so the rules are easy to test and the page only displays the result.

export function addToCart(cart, product) {
  const found = cart.find((item) => item.id === product.id);
  return found
    ? cart.map((item) => (item.id === product.id ? { ...item, quantity: item.quantity + 1 } : item))
    : [...cart, { ...product, quantity: 1 }];
}

// A line whose quantity reaches zero leaves the bag.
export function changeQuantity(cart, id, amount) {
  return cart
    .map((item) => (item.id === id ? { ...item, quantity: item.quantity + amount } : item))
    .filter((item) => item.quantity > 0);
}

// Only for showing the customer an estimate. The database works out the real total when the order is saved.
export const cartTotal = (cart) => cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
