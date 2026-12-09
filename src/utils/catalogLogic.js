export function hasOrdersInPreviousMonth(productId, orders) {
  const today = new Date();
  const prevMonthDate = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  const targetYear = prevMonthDate.getFullYear();
  const targetMonth = prevMonthDate.getMonth();

  return orders.some((order) => {
    const orderDate = new Date(order.order_date);
    if (orderDate.getFullYear() !== targetYear || orderDate.getMonth() !== targetMonth) {
      return false;
    }
    return order.items.some((item) => item.product_id === productId);
  });
}

export function enrichProduct(product, orders) {
  const totalStock = product.variants.reduce((sum, v) => sum + v.quantity, 0);
  const hasPrevOrders = hasOrdersInPreviousMonth(product.id, orders);
  const discountPercent = hasPrevOrders ? 0 : 25;
  const finalPrice = Math.round(product.base_price * (1 - discountPercent / 100));
  const stockLabel = totalStock > 5 ? "много" : "мало";
  const isLowStock = totalStock <= 3;

  return {
    ...product,
    totalStock,
    stockLabel,
    isLowStock,
    discountPercent,
    finalPrice,
  };
}

export function applyStockChange(products, items, sign = -1) {
  return products.map((product) => {
    const itemsForProduct = items.filter((i) => i.product_id === product.id);
    if (itemsForProduct.length === 0) return product;

    return {
      ...product,
      variants: product.variants.map((variant) => {
        const match = itemsForProduct.find((i) => i.variant_id === variant.id);
        if (!match) return variant;
        return {
          ...variant,
          quantity: Math.max(0, variant.quantity + sign * match.quantity),
        };
      }),
    };
  });
}