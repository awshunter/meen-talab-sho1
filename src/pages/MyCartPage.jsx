import React, { useCallback, useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useOrderCountdown } from '../hooks/useOrderCountdown';
import { fetchRestaurantItems } from '../services/restaurantService';
import {
  addCartItemThunk,
  deleteCartItemThunk,
  loadCartThunk,
  loadCurrentOrderThunk,
  selectCartError,
  selectCartItems,
  selectCartLoading,
  selectCartSubtotalFils,
  selectCartTotalQuantity,
  updateCartItemThunk,
} from '../store/ordersSlice';
import '../styles/admin.css';

function formatJod(fils) {
  return `${(Number(fils || 0) / 1000).toFixed(3)} دينار`;
}

function getRowId(row) {
  return row?.itemId || row?.id;
}

function getMenuItemId(item) {
  return item?.id || item?.itemId || item?.menuItemId;
}

function formatDeadlineMessage(payload, fallback) {
  const code = payload?.code;
  if (
    code === 'ORDER_CLOSED' ||
    code === 'ORDER_NOT_OPEN' ||
    code === 'DEADLINE_PASSED' ||
    payload?.status === 409
  ) {
    return 'انتهت مهلة الطلب أو أُغلق الطلب، لذلك لم يعد مسموحاً بإضافة أو تعديل أو حذف عناصر السلة.';
  }
  return payload?.message || fallback;
}

export default function MyCartPage() {
  const { orderId } = useParams();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const dispatch = useDispatch();

  const order = useSelector((state) => state.orders.currentOrder);
  const orderLoading = useSelector((state) => state.orders.currentOrderLoading);
  const orderError = useSelector((state) => state.orders.currentOrderError);

  const items = useSelector((state) => selectCartItems(state, user?.id, orderId));
  const totalQuantity = useSelector((state) =>
    selectCartTotalQuantity(state, user?.id, orderId)
  );
  const subtotalFils = useSelector((state) =>
    selectCartSubtotalFils(state, user?.id, orderId)
  );
  const cartLoading = useSelector((state) => selectCartLoading(state, user?.id, orderId));
  const cartError = useSelector((state) => selectCartError(state, user?.id, orderId));

  const [menuItems, setMenuItems] = useState([]);
  const [selectedItemId, setSelectedItemId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState('');

  const [editingItemId, setEditingItemId] = useState(null);
  const [editQty, setEditQty] = useState(1);
  const [editNote, setEditNote] = useState('');
  const [itemErrorById, setItemErrorById] = useState({});
  const [itemMessageById, setItemMessageById] = useState({});
  const [busyItemId, setBusyItemId] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const [formError, setFormError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const refreshOrderOnly = useCallback(async () => {
    const orderAction = await dispatch(loadCurrentOrderThunk(orderId));
    if (loadCurrentOrderThunk.rejected.match(orderAction)) {
      if (orderAction.payload?.status === 401) {
        await logout();
        navigate('/login', { replace: true });
      }
    }
  }, [dispatch, orderId, logout, navigate]);

  const refreshAll = useCallback(async () => {
    const orderAction = await dispatch(loadCurrentOrderThunk(orderId));
    if (loadCurrentOrderThunk.rejected.match(orderAction)) {
      if (orderAction.payload?.status === 401) {
        await logout();
        navigate('/login', { replace: true });
      }
      return;
    }

    const cartAction = await dispatch(loadCartThunk({ userId: user?.id, orderId }));
    if (loadCartThunk.rejected.match(cartAction) && cartAction.payload?.status === 401) {
      await logout();
      navigate('/login', { replace: true });
    }
  }, [dispatch, orderId, user?.id, logout, navigate]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  const activeOrder = order?.id === orderId ? order : null;

  const { isDeadlinePassed, remainingText } = useOrderCountdown(
    activeOrder,
    refreshOrderOnly
  );

  useEffect(() => {
    if (!activeOrder?.restaurantId) return;
    const controller = new AbortController();

    fetchRestaurantItems(activeOrder.restaurantId, controller.signal)
      .then((menuRes) => {
        if (controller.signal.aborted) return;
        const rawList = Array.isArray(menuRes) ? menuRes : menuRes.items || [];
        const itemsList = rawList.filter(
          (item) => !item.restaurantId || item.restaurantId === activeOrder.restaurantId
        );
        setMenuItems(itemsList);

        const firstAvailable = itemsList.find((i) => i.available);
        setSelectedItemId((prev) => {
          const valid = itemsList.some((i) => getMenuItemId(i) === prev && i.available);
          return valid ? prev : firstAvailable ? getMenuItemId(firstAvailable) : '';
        });
      })
      .catch(() => {});

    return () => controller.abort();
  }, [activeOrder?.id, activeOrder?.restaurantId]);

  const selectedProduct =
    menuItems.find((item) => getMenuItemId(item) === selectedItemId) || null;
  const canModifyCart = activeOrder?.status === 'Open' && !isDeadlinePassed;
  const availableItems = menuItems.filter((item) => item.available);

  useEffect(() => {
    if (!canModifyCart) {
      setEditingItemId(null);
      setConfirmDeleteId(null);
    }
  }, [canModifyCart]);

  const handleAddItem = async (e) => {
    e.preventDefault();
    if (submitting) return;

    setFormError('');
    setSuccessMessage('');

    if (!canModifyCart) {
      setFormError('انتهت مهلة الطلب أو أُغلق الطلب، لا يمكن إضافة منتجات جديدة.');
      return;
    }
    if (!selectedItemId || !selectedProduct || !selectedProduct.available) {
      setFormError('يرجى اختيار منتج متوفر من قائمة مطعم هذا الطلب.');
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

    const itemIdToSend = getMenuItemId(selectedProduct);

    setSubmitting(true);
    const action = await dispatch(
      addCartItemThunk({
        userId: user?.id,
        orderId,
        payload: {
          productId: itemIdToSend,
          menuItemId: itemIdToSend,
          itemId: itemIdToSend,
          quantity: parsedQty,
          note: trimmedNote,
        },
      })
    );
    setSubmitting(false);

    if (addCartItemThunk.fulfilled.match(action)) {
      setNote('');
      setQuantity(1);
      setSuccessMessage('تمت إضافة المنتج إلى سلتك بنجاح.');
    } else {
      if (action.payload?.status === 401) {
        await logout();
        navigate('/login', { replace: true });
        return;
      }
      setFormError(formatDeadlineMessage(action.payload, 'تعذّر إضافة المنتج إلى السلة'));
      refreshOrderOnly();
    }
  };

  const startEditingItem = (row) => {
    if (!canModifyCart) return;
    const rowId = getRowId(row);
    setConfirmDeleteId(null);
    setEditingItemId(rowId);
    setEditQty(row.quantity);
    setEditNote(row.note || '');
    setItemErrorById((prev) => ({ ...prev, [rowId]: '' }));
    setItemMessageById((prev) => ({ ...prev, [rowId]: '' }));
  };

  const handleSaveItemEdit = async (row) => {
    const itemId = getRowId(row);
    if (busyItemId || !itemId) return;

    const parsedQty = Number(editQty);
    if (!Number.isInteger(parsedQty) || parsedQty < 1 || parsedQty > 10) {
      setItemErrorById((prev) => ({
        ...prev,
        [itemId]:
          'الكمية يجب أن تكون عدداً صحيحاً من 1 إلى 10 (الكمية صفر غير مقبولة؛ استخدم زر الحذف).',
      }));
      return;
    }

    const trimmedEditNote = editNote.trim();
    if (trimmedEditNote.length > 200) {
      setItemErrorById((prev) => ({
        ...prev,
        [itemId]: 'الملاحظة يجب ألا تتجاوز 200 حرف.',
      }));
      return;
    }

    setBusyItemId(itemId);
    setItemErrorById((prev) => ({ ...prev, [itemId]: '' }));
    setItemMessageById((prev) => ({ ...prev, [itemId]: '' }));

    const action = await dispatch(
      updateCartItemThunk({
        userId: user?.id,
        orderId,
        itemId,
        payload: { quantity: parsedQty, note: trimmedEditNote },
      })
    );
    setBusyItemId(null);

    if (updateCartItemThunk.fulfilled.match(action)) {
      setEditingItemId(null);
      setItemMessageById((prev) => ({ ...prev, [itemId]: 'تم حفظ التعديل بنجاح.' }));
    } else {
      if (action.payload?.status === 401) {
        await logout();
        navigate('/login', { replace: true });
        return;
      }
      const code = action.payload?.code;
      setItemErrorById((prev) => ({
        ...prev,
        [itemId]:
          code === 'PRODUCT_UNAVAILABLE' || code === 'RESTAURANT_CLOSED'
            ? 'تعذّر التعديل لأن المنتج أصبح غير متوفر أو المطعم أُغلق. الحل: احذف هذا العنصر.'
            : formatDeadlineMessage(action.payload, 'تعذّر تعديل العنصر'),
      }));
      refreshOrderOnly();
    }
  };

  const handleDeleteItem = async (itemId) => {
    if (busyItemId || !itemId) return;

    setBusyItemId(itemId);
    setItemErrorById((prev) => ({ ...prev, [itemId]: '' }));

    const action = await dispatch(
      deleteCartItemThunk({ userId: user?.id, orderId, itemId })
    );
    setBusyItemId(null);

    if (deleteCartItemThunk.fulfilled.match(action)) {
      if (editingItemId === itemId) setEditingItemId(null);
      if (confirmDeleteId === itemId) setConfirmDeleteId(null);
      setSuccessMessage('تم حذف العنصر من سلتك.');
    } else {
      if (action.payload?.status === 401) {
        await logout();
        navigate('/login', { replace: true });
        return;
      }
      setItemErrorById((prev) => ({
        ...prev,
        [itemId]: formatDeadlineMessage(action.payload, 'تعذّر حذف العنصر'),
      }));
      refreshOrderOnly();
    }
  };

  if ((orderLoading || cartLoading) && !activeOrder) {
    return <p>جاري تحميل السلة وقائمة المطعم...</p>;
  }

  const pageError = orderError || cartError;
  if (pageError && !activeOrder) {
    return (
      <div className="admin-page">
        <section className="admin-card">
          <p role="alert" className="alert-error">{pageError}</p>
          <div className="restaurant-actions">
            <button type="button" onClick={refreshAll}>إعادة المحاولة</button>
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
          <h1>سلتي — {activeOrder?.title || 'طلب جماعي'}</h1>
          <p className="admin-hint">
            المطعم: <strong>{activeOrder?.restaurantName}</strong> · الحالة:{' '}
            <span className={canModifyCart ? 'badge-open' : 'badge-closed'}>
              {activeOrder?.status}
            </span>
            {activeOrder?.status === 'Open' && (
              <>
                {' '}· الوقت المتبقي للإغلاق: <strong>{remainingText}</strong>
              </>
            )}
          </p>
        </div>

        <div className="restaurant-actions" style={{ marginTop: 0 }}>
          <span className="badge-open">إجمالي القطع في سلتك: {totalQuantity}</span>
          <button
            type="button"
            className="btn-secondary"
            onClick={refreshAll}
            disabled={submitting || Boolean(busyItemId)}
          >
            تحديث السلة
          </button>
        </div>
      </div>

      {/* نموذج إضافة منتج */}
      <section className="admin-card">
        <h2>إضافة منتج إلى السلة</h2>

        {!canModifyCart && (
          <p role="alert" className="alert-error">
            {isDeadlinePassed
              ? 'انتهت مهلة الطلب وحُدثت حالته، لذلك تم إيقاف الإضافة والتعديل والحذف في السلة.'
              : `هذا الطلب غير مفتوح حالياً (${activeOrder?.status})، لذلك الإضافة أو التعديل متوقفة.`}
          </p>
        )}
        {formError && <p role="alert" className="alert-error">{formError}</p>}
        {successMessage && <p role="status" className="alert-success">{successMessage}</p>}

        {availableItems.length === 0 ? (
          <p className="admin-hint">لا توجد منتجات متاحة حالياً في هذا المطعم.</p>
        ) : (
          <form onSubmit={handleAddItem} className="admin-form" noValidate>
            <div className="auth-field">
              <label htmlFor="cart-product">المنتج (من {activeOrder?.restaurantName})</label>
              <select
                id="cart-product"
                value={selectedItemId}
                onChange={(e) => {
                  setSelectedItemId(e.target.value);
                  if (formError) setFormError('');
                }}
                disabled={!canModifyCart || submitting}
              >
                {menuItems.map((item) => {
                  const mId = getMenuItemId(item);
                  return (
                    <option key={mId} value={mId} disabled={!item.available}>
                      {item.name} — {formatJod(item.priceFils)}{' '}
                      {!item.available ? '(غير متوفر)' : ''}
                    </option>
                  );
                })}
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
                disabled={!canModifyCart || submitting}
              />
            </div>

            <div className="auth-field">
              <label htmlFor="cart-note">ملاحظة التحضير (اختياري — حتى 200 حرف)</label>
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
                disabled={!canModifyCart || submitting}
              />
              <span className="admin-hint">{note.trim().length} / 200 حرف</span>
            </div>

            <div>
              <button type="submit" disabled={!canModifyCart || submitting}>
                {submitting ? 'جاري الإضافة...' : 'إضافة إلى السلة'}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* عرض عناصر السلة */}
      <section className="admin-card">
        <h2>
          عناصر سلتك ({totalQuantity} قطعة) — المجموع الفرعي:{' '}
          {formatJod(subtotalFils)}
        </h2>

        {items.length === 0 ? (
          <p className="admin-hint">سلتك فارغة حالياً في هذا الطلب.</p>
        ) : (
          <ul className="admin-list">
            {items.map((row) => {
              const rowKey = getRowId(row);
              const isEditingRow = editingItemId === rowKey;
              const isConfirmingDelete = confirmDeleteId === rowKey;
              const isRowBusy = busyItemId === rowKey;
              const lineTotal =
                row.lineTotalFils !== undefined
                  ? Number(row.lineTotalFils)
                  : Number(row.unitPriceFils || 0) * Number(row.quantity || 0);

              return (
                <li key={rowKey} className="restaurant-item">
                  <div className="restaurant-header">
                    <div>
                      <strong>{row.name}</strong>{' '}
                      <span className="admin-hint">× {row.quantity}</span>
                    </div>
                    <strong>مجموع السطر: {formatJod(lineTotal)}</strong>
                  </div>

                  <p className="admin-hint" style={{ margin: '4px 0 0 0' }}>
                    سعر الوحدة: {formatJod(row.unitPriceFils)} · الكمية: {row.quantity} ·
                    الملاحظة: {row.note ? row.note : 'بدون ملاحظة'}
                  </p>

                  {itemMessageById[rowKey] && (
                    <p className="alert-success" role="status" style={{ marginTop: '8px' }}>
                      {itemMessageById[rowKey]}
                    </p>
                  )}

                  {itemErrorById[rowKey] && (
                    <p role="alert" className="alert-error" style={{ marginTop: '8px' }}>
                      {itemErrorById[rowKey]}
                    </p>
                  )}

                  {isEditingRow && canModifyCart && (
                    <div
                      className="admin-form"
                      style={{
                        marginTop: '12px',
                        paddingTop: '12px',
                        borderTop: '1px solid var(--border-color)',
                      }}
                    >
                      <div className="auth-field">
                        <label htmlFor={`edit-qty-${rowKey}`}>الكمية الجديدة (1–10)</label>
                        <input
                          id={`edit-qty-${rowKey}`}
                          type="number"
                          min={1}
                          max={10}
                          step={1}
                          value={editQty}
                          onChange={(e) => setEditQty(e.target.value)}
                          disabled={isRowBusy}
                        />
                      </div>

                      <div className="auth-field">
                        <label htmlFor={`edit-note-${rowKey}`}>الملاحظة الجديدة (حتى 200 حرف)</label>
                        <input
                          id={`edit-note-${rowKey}`}
                          type="text"
                          maxLength={200}
                          value={editNote}
                          onChange={(e) => setEditNote(e.target.value)}
                          disabled={isRowBusy}
                        />
                      </div>

                      <div className="restaurant-actions" style={{ marginTop: 0 }}>
                        <button
                          type="button"
                          onClick={() => handleSaveItemEdit(row)}
                          disabled={isRowBusy}
                        >
                          {isRowBusy ? 'جاري الحفظ...' : 'حفظ التعديل'}
                        </button>
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => setEditingItemId(null)}
                          disabled={isRowBusy}
                        >
                          إلغاء
                        </button>
                      </div>
                    </div>
                  )}

                  {isConfirmingDelete && canModifyCart && (
                    <div
                      style={{
                        marginTop: '10px',
                        padding: '10px',
                        borderRadius: '8px',
                        background: 'var(--card-bg)',
                        border: '1px solid var(--danger-text)',
                      }}
                    >
                      <p role="alert" style={{ margin: '0 0 8px 0' }}>
                        هل أنت متأكد من حذف «{row.name}» من سلتك؟
                      </p>
                      <div className="restaurant-actions" style={{ marginTop: 0 }}>
                        <button
                          type="button"
                          onClick={() => handleDeleteItem(rowKey)}
                          disabled={isRowBusy}
                        >
                          {isRowBusy ? 'جاري الحذف...' : 'تأكيد الحذف'}
                        </button>
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => setConfirmDeleteId(null)}
                          disabled={isRowBusy}
                        >
                          تراجع
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="restaurant-actions">
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => startEditingItem(row)}
                      disabled={!canModifyCart || isRowBusy}
                    >
                      تعديل
                    </button>

                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => {
                        setEditingItemId(null);
                        setConfirmDeleteId(rowKey);
                      }}
                      disabled={!canModifyCart || isRowBusy}
                    >
                      حذف
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}