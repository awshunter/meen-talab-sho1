import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import {
  addCartItem,
  fetchGroupOrderById,
  fetchMyCart,
} from '../services/orderService';
import { fetchRestaurantItems } from '../services/restaurantService';
import '../styles/admin.css';

function formatJod(fils) {
  return `${(Number(fils || 0) / 1000).toFixed(3)} دينار`;
}

export default function MyCartPage() {
  const { orderId } = useParams();
  const { logout } = useAuth();
  const navigate = useNavigate();

  const [order, setOrder] = useState(null);
  const [menuItems, setMenuItems] = useState([]);
  const [cart, setCart] = useState({ items: [], totalQuantity: 0, subtotalFils: 0 });

  const [selectedItemId, setSelectedItemId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState('');

  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState('');
  const [formError, setFormError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadCartWorkspace = useCallback(
    async (signal) => {
      setLoading(true);
      setPageError('');

      try {
        const [orderRes, cartRes] = await Promise.all([
          fetchGroupOrderById(orderId, signal),
          fetchMyCart(orderId, signal),
        ]);
        if (signal?.aborted) return;

        const orderData = orderRes.order || orderRes;
        setOrder(orderData);

        const cartData = cartRes.cart || cartRes;
        setCart({
          items: Array.isArray(cartData.items) ? cartData.items : [],
          totalQuantity: Number(cartData.totalQuantity ?? 0),
          subtotalFils: Number(cartData.subtotalFils ?? 0),
        });

        if (orderData.restaurantId) {
          const menuRes = await fetchRestaurantItems(orderData.restaurantId, signal);
          if (signal?.aborted) return;
          const itemsList = Array.isArray(menuRes) ? menuRes : menuRes.items || [];
          setMenuItems(itemsList);

          const firstAvailable = itemsList.find((i) => i.available);
          setSelectedItemId((prev) => {
            const stillValidAvailable = itemsList.some((i) => i.id === prev && i.available);
            return stillValidAvailable ? prev : firstAvailable ? firstAvailable.id : '';
          });
        }
      } catch (err) {
        if (signal?.aborted || err.name === 'AbortError') return;
        if (err.status === 401) {
          await logout();
          navigate('/login', { replace: true });
          return;
        }
        setPageError(err.message || 'تعذّر تحميل بيانات السلة');
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [orderId, logout, navigate]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadCartWorkspace(controller.signal);
    return () => controller.abort();
  }, [loadCartWorkspace]);

  const selectedProduct = menuItems.find((item) => item.id === selectedItemId) || null;
  const isOrderOpen = order?.status === 'Open';
  const availableItems = menuItems.filter((item) => item.available);

  const handleAddItem = async (e) => {
    e.preventDefault();
    if (submitting) return;

    setFormError('');
    setSuccessMessage('');

    if (!isOrderOpen) {
      setFormError('لا يمكن إضافة منتجات لأن الطلب غير مفتوح (حالة الطلب ليست Open).');
      return;
    }

    if (!selectedItemId || !selectedProduct) {
      setFormError('يرجى اختيار منتج من قائمة مطعم هذا الطلب.');
      return;
    }

    if (!selectedProduct.available) {
      setFormError('هذا المنتج غير متوفر حالياً ولا يمكن إضافته إلى السلة.');
      return;
    }

    if (selectedProduct.restaurantId && order?.restaurantId && selectedProduct.restaurantId !== order.restaurantId) {
      setFormError('لا يمكن إضافة منتج ينتمي إلى مطعم آخر غير مطعم هذا الطلب.');
      return;
    }

    const parsedQty = Number(quantity);
    if (!Number.isInteger(parsedQty) || parsedQty < 1 || parsedQty > 10) {
      setFormError('الكمية يجب أن تكون عدداً صحيحاً من 1 إلى 10.');
      return;
    }

    const trimmedNote = note.trim();
    if (trimmedNote.length > 200) {
      setFormError('ملاحظة التحضير يجب ألا تتجاوز 200 حرف.');
      return;
    }

    setSubmitting(true);

    try {
      const response = await addCartItem(orderId, {
        menuItemId: selectedProduct.id,
        quantity: parsedQty,
        note: trimmedNote,
      });

      const updatedCart = response.cart || response;
      if (updatedCart && Array.isArray(updatedCart.items)) {
        setCart({
          items: updatedCart.items,
          totalQuantity: Number(updatedCart.totalQuantity ?? 0),
          subtotalFils: Number(updatedCart.subtotalFils ?? 0),
        });
      } else {
        await loadCartWorkspace();
      }

      setNote('');
      setQuantity(1);
      setSuccessMessage('تمت إضافة المنتج إلى سلتك بنجاح.');
    } catch (err) {
      if (err.status === 401) {
        await logout();
        navigate('/login', { replace: true });
        return;
      }
      setFormError(err.message || 'تعذّر إضافة المنتج إلى السلة');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <p>جاري تحميل السلة وقائمة المطعم...</p>;

  if (pageError) {
    return (
      <div className="admin-page">
        <section className="admin-card">
          <p role="alert" className="alert-error">
            {pageError}
          </p>
          <div className="restaurant-actions">
            <button type="button" onClick={() => loadCartWorkspace()}>
              إعادة المحاولة
            </button>
            <Link to={`/orders/${orderId}`}>العودة لتفاصيل الطلب</Link>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="admin-page">
      <div className="restaurant-header">
        <div>
          <Link to={`/orders/${orderId}`}>← العودة إلى تفاصيل الطلب</Link>
          <h1>سلتي — {order?.title || 'طلب جماعي'}</h1>
          <p className="admin-hint">
            المطعم: <strong>{order?.restaurantName}</strong> · الحالة:{' '}
            <span className={isOrderOpen ? 'badge-open' : 'badge-closed'}>
              {order?.status}
            </span>
          </p>
        </div>

        <div className="restaurant-actions" style={{ marginTop: 0 }}>
          <span className="badge-open">
            إجمالي القطع في سلتك: {cart.totalQuantity}
          </span>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => loadCartWorkspace()}
            disabled={submitting}
          >
            تحديث السلة
          </button>
        </div>
      </div>

      {/* نموذج إضافة منتج إلى السلة */}
      <section className="admin-card">
        <h2>إضافة منتج إلى السلة</h2>

        {!isOrderOpen && (
          <p role="alert" className="alert-error">
            هذا الطلب غير مفتوح حالياً ({order?.status})، لذلك الإضافة إلى السلة متوقفة.
          </p>
        )}

        {formError && (
          <p role="alert" className="alert-error">
            {formError}
          </p>
        )}

        {successMessage && (
          <p role="status" className="alert-success">
            {successMessage}
          </p>
        )}

        {availableItems.length === 0 ? (
          <p className="admin-hint">لا توجد منتجات متاحة حالياً في هذا المطعم.</p>
        ) : (
          <form onSubmit={handleAddItem} className="admin-form" noValidate>
            <div className="auth-field">
              <label htmlFor="cart-product">المنتج (من {order?.restaurantName})</label>
              <select
                id="cart-product"
                value={selectedItemId}
                onChange={(e) => {
                  setSelectedItemId(e.target.value);
                  if (formError) setFormError('');
                }}
                disabled={!isOrderOpen || submitting}
              >
                {menuItems.map((item) => (
                  <option key={item.id} value={item.id} disabled={!item.available}>
                    {item.name} — {formatJod(item.priceFils)}{' '}
                    {!item.available ? '(غير متوفر)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="auth-field">
              <label htmlFor="cart-quantity">الكمية (من 1 إلى 10)</label>
              <input
                id="cart-quantity"
                type="number"
                min={1}
                max={10}
                step={1}
                value={quantity}
                onChange={(e) => {
                  setQuantity(e.target.value);
                  if (formError) setFormError('');
                }}
                disabled={!isOrderOpen || submitting}
              />
            </div>

            <div className="auth-field">
              <label htmlFor="cart-note">
                ملاحظة التحضير (اختياري — حتى 200 حرف)
              </label>
              <input
                id="cart-note"
                type="text"
                maxLength={200}
                placeholder="مثال: بدون مخلل أو مع مخلل"
                value={note}
                onChange={(e) => {
                  setNote(e.target.value);
                  if (formError) setFormError('');
                }}
                disabled={!isOrderOpen || submitting}
              />
              <span className="admin-hint">
                {note.trim().length} / 200 حرف
              </span>
            </div>

            <div>
              <button type="submit" disabled={!isOrderOpen || submitting}>
                {submitting ? 'جاري الإضافة...' : 'إضافة إلى السلة'}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* عرض عناصر السلة الحالية */}
      <section className="admin-card">
        <h2>
          عناصر سلتك ({cart.totalQuantity} قطعة) — المجموع الفرعي:{' '}
          {formatJod(cart.subtotalFils)}
        </h2>

        {cart.items.length === 0 ? (
          <p className="admin-hint">سلتك فارغة حالياً في هذا الطلب.</p>
        ) : (
          <ul className="admin-list">
            {cart.items.map((row) => (
              <li key={row.id} className="restaurant-item">
                <div className="restaurant-header">
                  <div>
                    <strong>{row.name}</strong>{' '}
                    <span className="admin-hint">× {row.quantity}</span>
                  </div>
                  <strong>{formatJod(row.lineTotalFils)}</strong>
                </div>
                <p className="admin-hint" style={{ margin: '4px 0 0 0' }}>
                  سعر الوحدة: {formatJod(row.unitPriceFils)}
                  {row.note ? ` · ملاحظة: ${row.note}` : ' · بدون ملاحظة'}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}