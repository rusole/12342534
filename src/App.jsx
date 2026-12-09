import { useEffect, useState, useMemo } from "react";
import rawMockData from "./data/mockData.json";
import { enrichProduct, applyStockChange } from "./utils/catalogLogic";

const ACTIVE_VARIANT = "variantA";
const STORAGE_KEY = `pr_de_state_${ACTIVE_VARIANT}`;
const initialDataset = rawMockData[ACTIVE_VARIANT];
const COMPANY_NAME = initialDataset.companyName;

const PAGE_TITLES = {
  catalog: `${COMPANY_NAME} — ${initialDataset.catalogTitle}`,
  detail: `${COMPANY_NAME} — Карточка товара`,
  login: `${COMPANY_NAME} — Авторизация`,
  orders: `${COMPANY_NAME} — Управление заказами`,
};

function loadInitialState() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) return JSON.parse(saved);
  } catch { }
  return { products: initialDataset.products, orders: initialDataset.orders };
}

export default function App() {
  const [initialState] = useState(loadInitialState);
  const [products, setProducts] = useState(initialState.products);
  const [orders, setOrders] = useState(initialState.orders);
  const users = initialDataset.users;
  const categories = initialDataset.categories;

  const [user, setUser] = useState(null);
  const [loginInput, setLoginInput] = useState("");
  const [screen, setScreen] = useState("catalog");
  const [prevScreen, setPrevScreen] = useState("catalog");
  const [selectedProductId, setSelectedProductId] = useState(null);

  const [search, setSearch] = useState("");
  const [categoryId, setCategoryId] = useState("all");
  const [sortBy, setSortBy] = useState("");

  const [selectedVariantId, setSelectedVariantId] = useState(null);
  const [quantityInput, setQuantityInput] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [notice, setNotice] = useState(null);

  const [newOrderSearch, setNewOrderSearch] = useState("");
  const [newOrderProductId, setNewOrderProductId] = useState(null);
  const [newOrderVariantId, setNewOrderVariantId] = useState(null);
  const [newOrderQty, setNewOrderQty] = useState("");

  useEffect(() => {
    document.title = PAGE_TITLES[screen] || COMPANY_NAME;
  }, [screen]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ products, orders }));
  }, [products, orders]);

  const navigateTo = (nextScreen) => {
    setPrevScreen(screen);
    setScreen(nextScreen);
  };

  const handleBack = () => {
    setScreen(prevScreen !== screen ? prevScreen : "catalog");
  };

  const handleLogin = (e) => {
    e.preventDefault();
    const found = users.find((u) => u.login === loginInput.trim());
    if (!found) {
      setNotice({ type: "error", title: "Ошибка", message: "Пользователь не найден." });
      return;
    }
    setUser(found);
    setLoginInput("");
    setScreen("catalog");
    setNotice({ type: "info", title: "Вход", message: `Добро пожаловать, ${found.full_name}.` });
  };

  const handleLogout = () => {
    setUser(null);
    setSearch("");
    setCategoryId("all");
    setSortBy("");
    setScreen("catalog");
  };

  const canManageOrders = user && (user.role_code === "manager" || user.role_code === "admin");

  const enrichedProducts = useMemo(() => products.map((p) => enrichProduct(p, orders)), [products, orders]);

  const visibleProducts = useMemo(() => {
    return enrichedProducts.filter((p) => {
      if (categoryId !== "all" && String(p.category_id) !== categoryId) return false;
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q);
    }).sort((a, b) => {
      if (sortBy === "price_asc") return a.finalPrice - b.finalPrice;
      if (sortBy === "price_desc") return b.finalPrice - a.finalPrice;
      return 0;
    });
  }, [enrichedProducts, categoryId, search, sortBy]);

  const selectedProduct = enrichedProducts.find((p) => p.id === selectedProductId);

  const openProductDetail = (id) => {
    setSelectedProductId(id);
    setSelectedVariantId(null);
    setQuantityInput("");
    setFieldError("");
    navigateTo("detail");
  };

  const handleQtyChange = (e) => {
    const val = e.target.value;
    if (!/^\d*$/.test(val)) return;
    
    const variant = selectedProduct.variants.find(v => v.id === selectedVariantId);
    if (variant && Number(val) > variant.quantity) {
      setFieldError(`Доступно не более ${variant.quantity} шт.`);
      return;
    }
    setFieldError("");
    setQuantityInput(val);
  };

  const handleConfirmOrder = () => {
    if (!user || !selectedProduct || !selectedVariantId) return;
    const qty = Number(quantityInput);
    if (!qty || qty <= 0) {
      setFieldError("Введите корректное количество.");
      return;
    }

    const variant = selectedProduct.variants.find(v => v.id === selectedVariantId);
    const newOrderId = orders.length > 0 ? Math.max(...orders.map(o => o.id)) + 1 : 1;

    const newOrder = {
      id: newOrderId,
      user_id: user.id,
      client_full_name: user.full_name,
      order_date: new Date().toISOString().slice(0, 10),
      items: [{
        id: Date.now(),
        variant_id: variant.id,
        product_id: selectedProduct.id,
        product_name: selectedProduct.name,
        manufacturer_name: selectedProduct.manufacturer_name,
        size: variant.size,
        quantity: qty,
        unit_price: selectedProduct.finalPrice,
      }]
    };

    setProducts((prev) => applyStockChange(prev, newOrder.items, -1));
    setOrders((prev) => [newOrder, ...prev]);
    
    setScreen("catalog");
    setNotice({ type: "info", title: "Заказ оформлен", message: `Заказ №${newOrder.id} успешно создан.` });
  };

  const handleDeleteOrder = (orderId) => {
    if (!window.confirm("Удалить заказ полностью? Остатки вернутся в каталог.")) return;
    const order = orders.find(o => o.id === orderId);
    setProducts(prev => applyStockChange(prev, order.items, 1));
    setOrders(prev => prev.filter(o => o.id !== orderId));
  };

  const handleDeleteOrderItem = (orderId, itemId) => {
    if (!window.confirm("Удалить позицию? Остаток вернётся в каталог.")) return;
    const order = orders.find(o => o.id === orderId);
    const item = order.items.find(i => i.id === itemId);
    
    setProducts(prev => applyStockChange(prev, [item], 1));
    setOrders(prev => prev.map(o => {
      if (o.id !== orderId) return o;
      const newItems = o.items.filter(i => i.id !== itemId);
      return { ...o, items: newItems };
    }).filter(o => o.items.length > 0));
  };

  const handleChangeOrderDate = (orderId, newDate) => {
    setOrders(prev => prev.map(o => o.id === orderId ? { ...o, order_date: newDate } : o));
  };

  const handleAddManagerOrder = () => {
    if (!newOrderProductId || !newOrderVariantId || !newOrderQty) return;
    const product = products.find(p => p.id === newOrderProductId);
    const variant = product.variants.find(v => v.id === newOrderVariantId);
    const qty = Number(newOrderQty);

    if (qty <= 0 || qty > variant.quantity) {
      alert("Некорректное количество");
      return;
    }

    const newOrderId = orders.length > 0 ? Math.max(...orders.map(o => o.id)) + 1 : 1;
    const enriched = enrichProduct(product, orders);

    const newOrder = {
      id: newOrderId,
      user_id: user.id,
      client_full_name: user.full_name,
      order_date: new Date().toISOString().slice(0, 10),
      items: [{
        id: Date.now(),
        variant_id: variant.id,
        product_id: product.id,
        product_name: product.name,
        manufacturer_name: product.manufacturer_name,
        size: variant.size,
        quantity: qty,
        unit_price: enriched.finalPrice,
      }]
    };

    setProducts(prev => applyStockChange(prev, newOrder.items, -1));
    setOrders(prev => [newOrder, ...prev]);
    setNewOrderProductId(null);
    setNewOrderVariantId(null);
    setNewOrderQty("");
  };

  const managerSearchResults = products.filter(p => 
    p.name.toLowerCase().includes(newOrderSearch.toLowerCase())
  );

  return (
    <div>
      <header className="app-header">
        <div className="brand" onClick={() => navigateTo("catalog")}>
          <img src="/logo.png" alt="Логотип" onError={(e) => { e.target.style.display = 'none'; }} />
          <div>
            <div className="brand-title">{COMPANY_NAME}</div>
            <div className="brand-subtitle">Система оформления заказов</div>
          </div>
        </div>

        <div className="header-actions">
          {canManageOrders && (
            <button className="btn" onClick={() => navigateTo("orders")}>Заказы</button>
          )}
          {user ? (
            <>
              <div className="user-badge">
                <div className="user-fio">{user.full_name}</div>
                <div className="user-role">{user.role_name}</div>
              </div>
              <button className="btn" onClick={handleLogout}>Выйти</button>
            </>
          ) : (
            <button className="btn btn-primary" onClick={() => navigateTo("login")}>Войти</button>
          )}
        </div>
      </header>

      <main className="container">
        {notice && (
          <div className={`notice notice-${notice.type}`}>
            <div className="notice-body">
              <strong>{notice.title}: </strong>
              <span>{notice.message}</span>
            </div>
            <button className="btn" onClick={() => setNotice(null)}>Закрыть</button>
          </div>
        )}

        {screen === "login" && (
          <div className="panel login-box">
            <div className="page-bar">
              <h1>Авторизация</h1>
              <button className="btn" onClick={handleBack}>← Назад</button>
            </div>
            <form onSubmit={handleLogin}>
              <label htmlFor="login-input"><strong>Логин пользователя:</strong></label>
              <input
                id="login-input"
                className="input"
                value={loginInput}
                onChange={(e) => setLoginInput(e.target.value)}
                placeholder="client1, manager1, admin1"
              />
              <button type="submit" className="btn btn-primary" style={{ width: "100%", marginTop: 12 }}>
                Войти
              </button>
            </form>
          </div>
        )}

        {screen === "catalog" && (
          <div>
            <div className="page-bar">
              <h1>{initialDataset.catalogTitle}</h1>
            </div>

            {user && (
              <div className="filters-bar">
                <input
                  className="input"
                  placeholder="Поиск по названию и описанию..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <select className="select" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                  <option value="all">Все категории</option>
                  {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <select className="select" value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
                  <option value="">Без сортировки</option>
                  <option value="price_asc">Цена: по возрастанию</option>
                  <option value="price_desc">Цена: по убыванию</option>
                </select>
              </div>
            )}

            <div className="catalog-list">
              {visibleProducts.map(p => (
                <article 
                  key={p.id} 
                  className={`product-card ${p.isLowStock ? "low-stock" : ""}`}
                  onClick={() => openProductDetail(p.id)}
                >
                  <img 
                    className="product-thumb" 
                    src={p.image || "/picture.png"} 
                    alt={p.name} 
                    onError={(e) => { e.target.onerror = null; e.target.src = "/picture.png"; }}
                  />
                  <div>
                    <h3 className="product-title">{p.manufacturer_name} | {p.name}</h3>
                    <div className="product-meta">
                      <div>Категория: {p.category_name}</div>
                      <div>Количество: {p.stockLabel} (всего {p.totalStock})</div>
                      <div>Состав: {p.composition}</div>
                    </div>
                  </div>
                  <div className="product-price-col">
                    {p.discountPercent > 0 && <span className="price-old">{p.base_price} ₽</span>}
                    <span className="price-current">{p.finalPrice} ₽</span>
                    {p.discountPercent > 0 && <span className="discount-badge">Скидка −{p.discountPercent}%</span>}
                  </div>
                </article>
              ))}
            </div>
          </div>
        )}

        {screen === "detail" && selectedProduct && (
          <div className="panel">
            <div className="page-bar">
              <h1>Карточка товара</h1>
              <button className="btn" onClick={handleBack}>← Назад</button>
            </div>
            <div className="detail-grid">
              <img 
                className="detail-image" 
                src={selectedProduct.image || "/picture.png"} 
                alt={selectedProduct.name} 
                onError={(e) => { e.target.onerror = null; e.target.src = "/picture.png"; }}
              />
              <div>
                <h2>{selectedProduct.manufacturer_name} | {selectedProduct.name}</h2>
                <p><strong>Категория:</strong> {selectedProduct.category_name}</p>
                <p><strong>Состав:</strong> {selectedProduct.composition}</p>
                <p><strong>Описание:</strong> {selectedProduct.description}</p>
                <div style={{ margin: "16px 0" }}>
                  <div className="price-current">{selectedProduct.finalPrice} ₽</div>
                  {selectedProduct.discountPercent > 0 && <div className="price-old">{selectedProduct.base_price} ₽</div>}
                </div>

                <h3>Выберите размер:</h3>
                <div className="size-buttons">
                  {selectedProduct.variants.map(v => (
                    <button
                      key={v.id}
                      className={`size-btn ${selectedVariantId === v.id ? "active" : ""}`}
                      disabled={v.quantity === 0}
                      onClick={() => { setSelectedVariantId(v.id); setQuantityInput(""); setFieldError(""); }}
                    >
                      {v.size} ({v.quantity} шт.)
                    </button>
                  ))}
                </div>

                {selectedVariantId && (
                  <div style={{ marginTop: 16 }}>
                    <label><strong>Количество:</strong></label>
                    <input
                      className="input"
                      style={{ width: 100, marginLeft: 10 }}
                      value={quantityInput}
                      onChange={handleQtyChange}
                      placeholder="1"
                    />
                    {fieldError && <div style={{ color: "red", fontSize: 12, marginTop: 4 }}>{fieldError}</div>}
                  </div>
                )}

                {user ? (
                  <button 
                    className="btn btn-primary" 
                    style={{ marginTop: 20, width: "100%" }}
                    onClick={handleConfirmOrder}
                    disabled={!selectedVariantId || !quantityInput}
                  >
                    Оформить заказ
                  </button>
                ) : (
                  <div className="notice notice-info" style={{ marginTop: 20 }}>
                    Войдите, чтобы оформить заказ.
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {screen === "orders" && canManageOrders && (
          <div>
            <div className="page-bar">
              <h1>Управление заказами ({user.role_name})</h1>
              <button className="btn" onClick={handleBack}>← Назад</button>
            </div>

            <div className="panel">
              <h3>Добавить заказ</h3>
              <input 
                className="input" 
                placeholder="Поиск товара по названию..." 
                value={newOrderSearch}
                onChange={e => setNewOrderSearch(e.target.value)}
              />
              {newOrderSearch && (
                <div style={{ border: "1px solid #ccc", marginTop: 8, maxHeight: 150, overflowY: "auto" }}>
                  {managerSearchResults.map(p => (
                    <div 
                      key={p.id} 
                      style={{ padding: 8, cursor: "pointer", borderBottom: "1px solid #eee" }}
                      onClick={() => { setNewOrderProductId(p.id); setNewOrderSearch(p.name); }}
                    >
                      {p.name}
                    </div>
                  ))}
                </div>
              )}

              {newOrderProductId && (
                <div style={{ marginTop: 16 }}>
                  <select className="select" onChange={e => setNewOrderVariantId(Number(e.target.value))}>
                    <option value="">Выберите размер</option>
                    {products.find(p => p.id === newOrderProductId).variants
                      .filter(v => v.quantity > 0)
                      .map(v => <option key={v.id} value={v.id}>{v.size} ({v.quantity} шт.)</option>)}
                  </select>
                  <input 
                    className="input" 
                    style={{ width: 100, marginLeft: 10 }} 
                    placeholder="Кол-во" 
                    type="number"
                    value={newOrderQty}
                    onChange={e => setNewOrderQty(e.target.value)}
                  />
                  <button className="btn btn-primary" style={{ marginLeft: 10 }} onClick={handleAddManagerOrder}>
                    Добавить
                  </button>
                </div>
              )}
            </div>

            {orders.map(order => (
              <div key={order.id} className="panel" style={{ marginBottom: 16 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div>
                    <strong>Заказ №{order.id}</strong> от {order.order_date} | {order.client_full_name}
                  </div>
                  <div style={{ display: "flex", gap: 10 }}>
                    {user.role_code === "admin" && (
                      <input 
                        type="date" 
                        className="input" 
                        style={{ width: 150 }}
                        value={order.order_date}
                        onChange={e => handleChangeOrderDate(order.id, e.target.value)}
                      />
                    )}
                    <button className="btn btn-danger" onClick={() => handleDeleteOrder(order.id)}>
                      Удалить заказ
                    </button>
                  </div>
                </div>

                <table className="table" style={{ marginTop: 12 }}>
                  <thead>
                    <tr>
                      <th>Товар</th>
                      <th>Размер</th>
                      <th>Кол-во</th>
                      <th>Цена</th>
                      <th>Сумма</th>
                      {user.role_code === "admin" && <th></th>}
                    </tr>
                  </thead>
                  <tbody>
                    {order.items.map(item => (
                      <tr key={item.id}>
                        <td>{item.manufacturer_name} | {item.product_name}</td>
                        <td>{item.size}</td>
                        <td>{item.quantity}</td>
                        <td>{item.unit_price} ₽</td>
                        <td>{item.unit_price * item.quantity} ₽</td>
                        {user.role_code === "admin" && (
                          <td>
                            <button className="btn btn-danger" onClick={() => handleDeleteOrderItem(order.id, item.id)}>
                              Удалить позицию
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div style={{ textAlign: "right", marginTop: 8, fontWeight: "bold" }}>
                  Итого: {order.items.reduce((sum, i) => sum + i.unit_price * i.quantity, 0)} ₽
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}