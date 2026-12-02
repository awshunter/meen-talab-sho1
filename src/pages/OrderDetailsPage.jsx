import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import {
  fetchGroupOrderById,
  fetchOrderMembers,
  updateGroupOrder,
  addCartItem,
} from '../services/orderService';
import { fetchRestaurantItems } from '../services/restaurantService';
import '../styles/admin.css';

function formatJod(fils) {
  return `${(Number(fils || 0) / 1000).toFixed(3)} دينار`;
}

function formatDateTime(isoString) {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleString('ar-JO', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function toLocalDateTimeInput(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export default function OrderDetailsPage() {
  const { orderId } = useParams();
  const { logout } = useAuth();
  const navigate = useNavigate();

  const [order, setOrder] = useState(null);
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [errorStatus, setErrorStatus] = useState(null);
  const [copyMessage, setCopyMessage] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  // حالة نموذج التعديل (المهمة 15)
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editClosesAt, setEditClosesAt] = useState('');
  const [editExpectedAt, setEditExpectedAt] = useState('');
  const [editPickupLocation, setEditPickupLocation] = useState('');
  const [editDeliveryFeeJod, setEditDeliveryFeeJod] = useState('0');
  const [editNote, setEditNote] = useState('');
  const [editErrors, setEditErrors] = useState({});
  const [editServerError, setEditServerError] = useState('');
  const [editSuccess, setEditSuccess] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // حالة إضافة منتج إلى السلة (المهمة 16)
  const [menuItems, setMenuItems] = useState([]);
  const [menuLoading, setMenuLoading] = useState(false);
  const [menuError, setMenuError] = useState('');
  const [cartProductId, setCartProductId] = useState('');
  const [cartQuantity, setCartQuantity] = useState('1');
  const [cartNote, setCartNote] = useState('');
  const [cartErrors, setCartErrors] = useState({});
  const [cartServerError, setCartServerError] = useState('');
  const [cartSuccess, setCartSuccess] = useState('');
  const [addingToCart, setAddingToCart] = useState(false);

  const codeInputRef = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    let isActive = true;

    const loadOrderData = async () => {
      setLoading(true);
      setError('');
      setErrorStatus(null);

      try {
        const [orderData, membersData] = await Promise.all([
          fetchGroupOrderById(orderId, controller.signal),
          fetchOrderMembers(orderId, controller.signal),
        ]);
        if (!isActive) return;

        setOrder(orderData.order || orderData);
        setMembers(Array.isArray(membersData) ? membersData : membersData.members || []);
      } catch (err) {
        if (!isActive || err.name === 'AbortError') return;
        if (err.status === 401) {
          await logout();
          navigate('/login', { replace: true });
          return;
        }
        setErrorStatus(err.status || null);
        setError(err.message || 'تعذّر تحميل تفاصيل الطلب');
      } finally {
        if (isActive) setLoading(false);
      }
    };

    loadOrderData();

    return () => {
      isActive = false;
      controller.abort();
    };
  }, [orderId, reloadKey, logout, navigate]);

  // قائمة مطعم الطلب — تُستخدم لإضافة منتجات إلى السلة (المهمة 16)
  useEffect(() => {
    if (!order?.restaurantId) return;

    const controller = new AbortController();
    let isActive = true;
    setMenuLoading(true);
    setMenuError('');

    fetchRestaurantItems(order.restaurantId, controller.signal)
      .then((data) => {
        if (!isActive) return;
        const items = Array.isArray(data) ? data : data.items || [];
        const available = items.filter((item) => item.available);
        setMenuItems(available);
        setCartProductId((current) => current || available[0]?.id || '');
      })
      .catch((err) => {
        if (!isActive || err.name === 'AbortError') return;
        setMenuError(err.message || 'تعذّر تحميل قائمة المطعم');
      })
      .finally(() => {
        if (isActive) setMenuLoading(false);
      });

    return () => {
      isActive = false;
      controller.abort();
    };
  }, [order?.restaurantId]);

  const openEditForm = () => {
    if (!order) return;
    setEditTitle(order.title || '');
    setEditClosesAt(toLocalDateTimeInput(order.closesAt));
    setEditExpectedAt(toLocalDateTimeInput(order.expectedAt));
    setEditPickupLocation(order.pickupLocation || '');
    setEditDeliveryFeeJod(String((Number(order.deliveryFeeFils || 0) / 1000).toFixed(3)));
    setEditNote(order.note || '');
    setEditErrors({});
    setEditServerError('');
    setEditSuccess('');
    setIsEditing(true);
  };

  const validateEditForm = () => {
    const errs = {};
    const titleTrimmed = editTitle.trim();
    if (titleTrimmed.length < 3 || titleTrimmed.length > 80) {
      errs.title = 'عنوان الطلب يجب أن يكون بين 3 و 80 حرفاً';
    }

    const pickupTrimmed = editPickupLocation.trim();
    if (pickupTrimmed.length < 3 || pickupTrimmed.length > 160) {
      errs.pickupLocation = 'مكان الاستلام يجب أن يكون بين 3 و 160 حرفاً';
    }

    if (editNote.trim().length > 300) {
      errs.note = 'الملاحظة يجب ألا تتجاوز 300 حرف';
    }

    const now = Date.now();
    const closesTime = editClosesAt ? new Date(editClosesAt).getTime() : NaN;
    const expectedTime = editExpectedAt ? new Date(editExpectedAt).getTime() : NaN;

    if (Number.isNaN(closesTime) || closesTime <= now) {
      errs.closesAt = 'وقت الإغلاق يجب أن يكون في المستقبل';
    }

    if (Number.isNaN(expectedTime) || (!Number.isNaN(closesTime) && expectedTime <= closesTime)) {
      errs.expectedAt = 'وقت الاستلام المتوقع يجب أن يكون بعد وقت الإغلاق';
    }

    const feeStr = String(editDeliveryFeeJod).trim();
    const feeNum = Number(feeStr);
    const decimalPart = feeStr.includes('.') ? feeStr.split('.')[1] : '';

    if (feeStr === '' || Number.isNaN(feeNum) || feeNum < 0) {
      errs.deliveryFeeJod = 'رسوم التوصيل يجب أن تكون 0 أو أكثر';
    } else if (decimalPart.length > 3) {
      errs.deliveryFeeJod = 'رسوم التوصيل تقبل حتى 3 منازل عشرية فقط';
    } else if (Math.round(feeNum * 1000) > 100000) {
      errs.deliveryFeeJod = 'رسوم التوصيل تتجاوز الحد الأقصى (100 دينار)';
    }

    return errs;
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (savingEdit || !order) return;

    const validationErrors = validateEditForm();
    if (Object.keys(validationErrors).length > 0) {
      setEditErrors(validationErrors);
      return;
    }

    setSavingEdit(true);
    setEditServerError('');
    setEditSuccess('');

    try {
      const payload = {
        title: editTitle.trim(),
        closesAt: new Date(editClosesAt).toISOString(),
        expectedAt: new Date(editExpectedAt).toISOString(),
        pickupLocation: editPickupLocation.trim(),
        deliveryFeeFils: Math.round(Number(editDeliveryFeeJod) * 1000),
        note: editNote.trim(),
      };

      const updated = await updateGroupOrder(order.id, payload);
      const updatedOrder = updated.order || updated;
      setOrder(updatedOrder);
      setIsEditing(false);
      setEditSuccess('تم تحديث بيانات الطلب وحسابات التوصيل بنجاح.');
    } catch (err) {
      if (err.status === 401) {
        await logout();
        navigate('/login', { replace: true });
        return;
      }

      if (err.status === 409 || err.code === 'ORDER_NOT_OPEN') {
        setEditServerError(
          'تعذّر التعديل: الطلب لم يعد في حالة Open (مغلق أو مؤكد أو ملغي). حدّث بيانات الطلب للاطلاع على الحالة الحالية.'
        );
      } else if (err.status === 403 || err.code === 'FORBIDDEN') {
        setEditServerError('غير مسموح: تعديل بيانات الطلب متاح لمنظّم الطلب فقط.');
      } else {
        setEditServerError(err.message || 'تعذّر حفظ تعديلات الطلب');
      }
    } finally {
      setSavingEdit(false);
    }
  };

  const handleAddToCart = async (e) => {
    e.preventDefault();
    if (addingToCart || !order) return;

    const errs = {};
    if (!cartProductId) errs.productId = 'اختر منتجاً من القائمة';

    const quantity = Number(cartQuantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
      errs.quantity = 'الكمية يجب أن تكون عدداً صحيحاً من 1 إلى 10';
    }

    const note = cartNote.trim();
    if (note.length > 200) errs.note = 'الملاحظة يجب ألا تتجاوز 200 حرف';

    if (Object.keys(errs).length > 0) {
      setCartErrors(errs);
      return;
    }

    setAddingToCart(true);
    setCartErrors({});
    setCartServerError('');
    setCartSuccess('');

    try {
      await addCartItem(order.id, { productId: cartProductId, quantity, note });
      const fresh = await fetchGroupOrderById(order.id);
      setOrder(fresh.order || fresh);
      setCartNote('');
      setCartQuantity('1');
      setCartSuccess('تمت إضافة المنتج إلى سلتك وتحديث العدّاد.');
    } catch (err) {
      if (err.status === 401) {
        await logout();
        navigate('/login', { replace: true });
        return;
      }

      if (
        err.status === 409 ||
        ['ORDER_NOT_OPEN', 'PRODUCT_UNAVAILABLE', 'RESTAURANT_CLOSED'].includes(err.code)
      ) {
        setCartServerError(
          'تعذّر الإضافة: الطلب مغلق أو المنتج/المطعم غير متاح حالياً. حدّث بيانات الطلب.'
        );
      } else if (
        err.status === 422 ||
        ['INVALID_QUANTITY', 'INVALID_PRODUCT'].includes(err.code)
      ) {
        setCartServerError(err.message || 'تحقق من المنتج والكمية (1–10) والملاحظة (200 حرف).');
      } else {
        setCartServerError(err.message || 'تعذّر إضافة المنتج إلى السلة');
      }
    } finally {
      setAddingToCart(false);
    }
  };

  const handleCopyCode = async () => {
    if (!order?.joinCode) return;

    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(order.joinCode);
        setCopyMessage('تم نسخ رمز الانضمام بنجاح');
        setTimeout(() => setCopyMessage(''), 2500);
        return;
      } catch {
        // ننتقل للتحديد اليدوي إذا فشل النسخ التلقائي
      }
    }

    if (codeInputRef.current) {
      codeInputRef.current.focus();
      codeInputRef.current.select();
      setCopyMessage('تم تحديد الرمز، اضغط Ctrl+C لنسخه يدوياً');
    }
  };

  if (loading) return <p>جاري تحميل تفاصيل الطلب...</p>;

  if (error) {
    return (
      <div className="admin-page">
        <section className="admin-card">
          <h1>
            {errorStatus === 404
              ? '404 - الطلب غير موجود'
              : errorStatus === 403
              ? '403 - غير مصرّح بالوصول'
              : 'تعذّر تحميل الطلب'}
          </h1>
          <p role="alert" className="alert-error">
            {error}
          </p>
          <div className="restaurant-actions">
            <button type="button" onClick={() => setReloadKey((k) => k + 1)}>
              إعادة المحاولة
            </button>
            <Link to="/orders">العودة إلى طلباتي</Link>
          </div>
        </section>
      </div>
    );
  }

  if (!order) return null;

  return (
    <div className="admin-page">
      <div className="restaurant-header">
        <div>
          <Link to="/orders">← العودة إلى طلباتي</Link>
          <h1>{order.title}</h1>
          <p className="admin-hint">
            المطعم: <strong>{order.restaurantName}</strong> (ثابت — لا يمكن تغييره)
          </p>
        </div>

        <div className="restaurant-actions" style={{ marginTop: 0 }}>
          <span className={order.status === 'Open' ? 'badge-open' : 'badge-closed'}>
            {order.status}
          </span>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setReloadKey((k) => k + 1)}
          >
            تحديث البيانات
          </button>
          {order.isOrganizer && (
            <button
              type="button"
              onClick={isEditing ? () => setIsEditing(false) : openEditForm}
              disabled={order.status !== 'Open' && !isEditing}
              title={
                order.status !== 'Open'
                  ? 'التعديل متاح فقط عندما تكون حالة الطلب Open'
                  : 'تعديل بيانات الطلب'
              }
            >
              {isEditing ? 'إغلاق نموذج التعديل' : 'تعديل بيانات الطلب'}
            </button>
          )}
        </div>
      </div>

      {editSuccess && (
        <p className="alert-success" role="status">
          {editSuccess}
        </p>
      )}

      {/* نموذج تعديل بيانات الطلب للمنظّم في حالة Open */}
      {order.isOrganizer && isEditing && (
        <section className="admin-card">
          <h2>تعديل بيانات الطلب (المطعم والمنظّم ثابتان)</h2>

          {editServerError && (
            <p role="alert" className="alert-error">
              {editServerError}
            </p>
          )}

          <form onSubmit={handleSaveEdit} className="admin-form" noValidate>
            <div className="auth-field">
              <label htmlFor="edit-order-title">عنوان الطلب</label>
              <input
                id="edit-order-title"
                type="text"
                value={editTitle}
                onChange={(e) => {
                  setEditTitle(e.target.value);
                  setEditErrors((prev) => ({ ...prev, title: '' }));
                }}
                disabled={savingEdit}
              />
              {editErrors.title && (
                <span style={{ color: 'var(--danger-text)', fontSize: '0.85rem' }}>
                  {editErrors.title}
                </span>
              )}
            </div>

            <div className="auth-field">
              <label htmlFor="edit-order-closes">وقت الإغلاق</label>
              <input
                id="edit-order-closes"
                type="datetime-local"
                value={editClosesAt}
                onChange={(e) => {
                  setEditClosesAt(e.target.value);
                  setEditErrors((prev) => ({ ...prev, closesAt: '' }));
                }}
                disabled={savingEdit}
              />
              {editErrors.closesAt && (
                <span style={{ color: 'var(--danger-text)', fontSize: '0.85rem' }}>
                  {editErrors.closesAt}
                </span>
              )}
            </div>

            <div className="auth-field">
              <label htmlFor="edit-order-expected">وقت الاستلام المتوقع</label>
              <input
                id="edit-order-expected"
                type="datetime-local"
                value={editExpectedAt}
                onChange={(e) => {
                  setEditExpectedAt(e.target.value);
                  setEditErrors((prev) => ({ ...prev, expectedAt: '' }));
                }}
                disabled={savingEdit}
              />
              {editErrors.expectedAt && (
                <span style={{ color: 'var(--danger-text)', fontSize: '0.85rem' }}>
                  {editErrors.expectedAt}
                </span>
              )}
            </div>

            <div className="auth-field">
              <label htmlFor="edit-order-pickup">مكان الاستلام</label>
              <input
                id="edit-order-pickup"
                type="text"
                value={editPickupLocation}
                onChange={(e) => {
                  setEditPickupLocation(e.target.value);
                  setEditErrors((prev) => ({ ...prev, pickupLocation: '' }));
                }}
                disabled={savingEdit}
              />
              {editErrors.pickupLocation && (
                <span style={{ color: 'var(--danger-text)', fontSize: '0.85rem' }}>
                  {editErrors.pickupLocation}
                </span>
              )}
            </div>

            <div className="auth-field">
              <label htmlFor="edit-order-fee">
                رسوم التوصيل (بالدينار، حتى 3 منازل عشرية)
              </label>
              <input
                id="edit-order-fee"
                type="number"
                min="0"
                step="0.001"
                value={editDeliveryFeeJod}
                onChange={(e) => {
                  setEditDeliveryFeeJod(e.target.value);
                  setEditErrors((prev) => ({ ...prev, deliveryFeeJod: '' }));
                }}
                disabled={savingEdit}
              />
              {editErrors.deliveryFeeJod && (
                <span style={{ color: 'var(--danger-text)', fontSize: '0.85rem' }}>
                  {editErrors.deliveryFeeJod}
                </span>
              )}
            </div>

            <div className="auth-field">
              <label htmlFor="edit-order-note">ملاحظة (اختياري)</label>
              <textarea
                id="edit-order-note"
                rows={3}
                value={editNote}
                onChange={(e) => {
                  setEditNote(e.target.value);
                  setEditErrors((prev) => ({ ...prev, note: '' }));
                }}
                disabled={savingEdit}
              />
              {editErrors.note && (
                <span style={{ color: 'var(--danger-text)', fontSize: '0.85rem' }}>
                  {editErrors.note}
                </span>
              )}
            </div>

            <div className="restaurant-actions">
              <button type="submit" disabled={savingEdit}>
                {savingEdit ? 'جاري الحفظ...' : 'حفظ التعديلات'}
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setIsEditing(false)}
                disabled={savingEdit}
              >
                إلغاء
              </button>
            </div>
          </form>
        </section>
      )}

      {/* إضافة منتج إلى السلة (المهمة 16) */}
      <section className="admin-card">
        <h2>أضف منتجاً إلى سلتي</h2>
        <p className="admin-hint">
          اختر منتجاً من مطعم هذا الطلب وحدد الكمية وملاحظة اختيارية. المنتج نفسه بنفس
          الملاحظة يُدمج في سطر واحد، والسلة والعدّاد يتحدثان بعد النجاح.
        </p>

        {order.status !== 'Open' ? (
          <p className="alert-warning">
            الطلب بحالة {order.status} — الإضافة متاحة فقط عندما تكون الحالة Open.
          </p>
        ) : (
          <>
            {menuError && <p role="alert" className="alert-error">{menuError}</p>}
            {cartServerError && <p role="alert" className="alert-error">{cartServerError}</p>}
            {cartSuccess && <p role="status" className="alert-success">{cartSuccess}</p>}

            {menuLoading ? (
              <p className="admin-hint">جاري تحميل قائمة المطعم...</p>
            ) : menuItems.length === 0 ? (
              <p className="admin-hint">لا توجد منتجات متاحة لإضافتها حالياً.</p>
            ) : (
              <form onSubmit={handleAddToCart} className="admin-form" noValidate>
                <div className="auth-field">
                  <label htmlFor="cart-product">المنتج</label>
                  <select
                    id="cart-product"
                    value={cartProductId}
                    onChange={(e) => {
                      setCartProductId(e.target.value);
                      setCartErrors((prev) => ({ ...prev, productId: '' }));
                    }}
                    disabled={addingToCart}
                  >
                    {menuItems.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name} — {formatJod(item.priceFils)}
                      </option>
                    ))}
                  </select>
                  {cartErrors.productId && (
                    <span style={{ color: 'var(--danger-text)', fontSize: '0.85rem' }}>
                      {cartErrors.productId}
                    </span>
                  )}
                </div>

                <div className="auth-field">
                  <label htmlFor="cart-quantity">الكمية (1–10 لكل سطر)</label>
                  <input
                    id="cart-quantity"
                    type="number"
                    min="1"
                    max="10"
                    step="1"
                    value={cartQuantity}
                    onChange={(e) => {
                      setCartQuantity(e.target.value);
                      setCartErrors((prev) => ({ ...prev, quantity: '' }));
                    }}
                    disabled={addingToCart}
                  />
                  {cartErrors.quantity && (
                    <span style={{ color: 'var(--danger-text)', fontSize: '0.85rem' }}>
                      {cartErrors.quantity}
                    </span>
                  )}
                </div>

                <div className="auth-field">
                  <label htmlFor="cart-note">ملاحظة اختيارية (حتى 200 حرف)</label>
                  <input
                    id="cart-note"
                    type="text"
                    maxLength={200}
                    value={cartNote}
                    onChange={(e) => {
                      setCartNote(e.target.value);
                      setCartErrors((prev) => ({ ...prev, note: '' }));
                    }}
                    placeholder="مثال: بدون بصل"
                    disabled={addingToCart}
                  />
                  {cartErrors.note && (
                    <span style={{ color: 'var(--danger-text)', fontSize: '0.85rem' }}>
                      {cartErrors.note}
                    </span>
                  )}
                </div>

                <div className="restaurant-actions">
                  <button type="submit" disabled={addingToCart}>
                    {addingToCart ? 'جاري الإضافة...' : 'إضافة إلى سلتي'}
                  </button>
                  <Link to={`/orders/${order.id}/cart`}>عرض سلتي</Link>
                </div>
              </form>
            )}
          </>
        )}
      </section>

      {/* بطاقة مشاركة رمز الانضمام */}
      <section className="admin-card">
        <h2>رمز الانضمام للطلب</h2>
        <p className="admin-hint">
          شارك هذا الرمز مع زملائك ليتمكنوا من الانضمام إلى الطلب الجماعي:
        </p>

        <div className="restaurant-actions" style={{ alignItems: 'center' }}>
          <input
            ref={codeInputRef}
            type="text"
            readOnly
            value={order.joinCode || ''}
            onFocus={(e) => e.target.select()}
            aria-label="رمز الانضمام"
            style={{
              width: '160px',
              textAlign: 'center',
              fontWeight: 700,
              letterSpacing: '2px',
              fontSize: '1.1rem',
            }}
          />
          <button type="button" onClick={handleCopyCode}>
            نسخ الرمز
          </button>
        </div>

        {copyMessage && (
          <p className="alert-success" role="status" style={{ marginTop: '10px' }}>
            {copyMessage}
          </p>
        )}
      </section>

      {/* تفاصيل الطلب */}
      <section className="admin-card">
        <h2>تفاصيل الطلب</h2>
        <ul className="admin-list">
          <li className="restaurant-item">
            <strong>دورك في الطلب:</strong>{' '}
            {order.isOrganizer ? 'منظّم الطلب' : 'مشارك'}
          </li>
          <li className="restaurant-item">
            <strong>مكان الاستلام:</strong> {order.pickupLocation}
          </li>
          <li className="restaurant-item">
            <strong>وقت الإغلاق:</strong> {formatDateTime(order.closesAt)}
          </li>
          <li className="restaurant-item">
            <strong>وقت الاستلام المتوقع:</strong> {formatDateTime(order.expectedAt)}
          </li>
          <li className="restaurant-item">
            <strong>رسوم التوصيل:</strong> {formatJod(order.deliveryFeeFils)}
          </li>
          <li className="restaurant-item">
            <strong>إجمالي المشاركين في الجروب:</strong> {order.memberCount}
          </li>
          <li className="restaurant-item">
            <strong>عدد أصحاب السلال غير الفارغة (الذين أضافوا منتجات):</strong>{' '}
            {order.orderingMemberCount}
          </li>
          <li className="restaurant-item">
            <strong>عدد القطع في سلتي:</strong> {order.myQuantity}
          </li>
          {order.note && (
            <li className="restaurant-item">
              <strong>ملاحظة:</strong> {order.note}
            </li>
          )}
        </ul>

        <div className="restaurant-actions">
          <Link to={`/orders/${order.id}/cart`}>سلتي لهذا الطلب</Link>
          {order.isOrganizer && (
            <Link to={`/orders/${order.id}/summary`}>ملخص المنظّم</Link>
          )}
        </div>
      </section>

      {/* قائمة المشاركين */}
      <section className="admin-card">
        <h2>
          المشاركون ({members.length}) — أصحاب السلال غير الفارغة:{' '}
          {order.orderingMemberCount}
        </h2>

        {members.length === 0 ? (
          <p className="admin-hint">لا يوجد مشاركون حالياً.</p>
        ) : (
          <ul className="admin-list">
            {members.map((member) => (
              <li key={member.userId} className="restaurant-item">
                <div className="restaurant-header">
                  <div>
                    <strong>{member.name}</strong>{' '}
                    <span className="admin-hint">
                      ({member.isOrganizer ? 'منظّم' : 'مشارك'})
                    </span>
                  </div>
                  <span className={member.hasItems ? 'badge-open' : 'badge-closed'}>
                    {member.hasItems ? 'لديه عناصر في السلة' : 'سلة فارغة'}
                  </span>
                </div>
                <p className="admin-hint" style={{ margin: '4px 0 0 0' }}>
                  انضم في: {formatDateTime(member.joinedAt)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}