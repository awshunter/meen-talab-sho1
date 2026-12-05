import React, { useCallback, useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import {
  confirmGroupOrder,
  fetchGroupOrderById,
  fetchOrderSummary,
} from '../services/orderService';
import { setCurrentOrder } from '../store/ordersSlice';
import '../styles/admin.css';

function formatJod(fils) {
  return `${(Number(fils || 0) / 1000).toFixed(3)} دينار`;
}

// تجميع المنتجات حسب productId والملاحظة في حال أعادها الـ API غير مجمّعة أو للتأكيد
function buildAggregatedItems(summaryData) {
  const rawAggregated =
    summaryData?.aggregatedItems ||
    summaryData?.itemsSummary ||
    summaryData?.restaurantItems ||
    summaryData?.items ||
    [];

  if (!Array.isArray(rawAggregated)) return [];

  const groupedMap = new Map();

  for (const item of rawAggregated) {
    const productId = item.productId || item.menuItemId || item.id || item.name;
    const normalizedNote = (item.note || '').trim();
    const key = `${productId}::${normalizedNote}`;

    const qty = Number(item.totalQuantity ?? item.quantity ?? 0);
    const unitPrice = Number(item.unitPriceFils ?? item.priceFils ?? 0);
    const lineTotal =
      item.totalFils !== undefined
        ? Number(item.totalFils)
        : item.lineTotalFils !== undefined
        ? Number(item.lineTotalFils)
        : unitPrice * qty;

    if (groupedMap.has(key)) {
      const existing = groupedMap.get(key);
      existing.totalQuantity += qty;
      existing.totalFils += lineTotal;
    } else {
      groupedMap.set(key, {
        key,
        productId,
        name: item.name || item.productName || 'منتج',
        note: normalizedNote,
        unitPriceFils: unitPrice,
        totalQuantity: qty,
        totalFils: lineTotal,
        available: item.available !== false,
      });
    }
  }

  return Array.from(groupedMap.values());
}

export default function OrderSummaryPage() {
  const { orderId } = useParams();
  const { logout } = useAuth();
  const navigate = useNavigate();
  const dispatch = useDispatch();

  const [order, setOrder] = useState(null);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState('');
  const [errorStatus, setErrorStatus] = useState(null);

  const [confirmDialogOpen, setConfirmDialogOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState('');
  const [confirmErrorCode, setConfirmErrorCode] = useState('');
  const [confirmSuccess, setConfirmSuccess] = useState('');

  const loadSummaryData = useCallback(
    async (signal) => {
      setLoading(true);
      setPageError('');
      setErrorStatus(null);

      try {
        const [orderRes, summaryRes] = await Promise.all([
          fetchGroupOrderById(orderId, signal),
          fetchOrderSummary(orderId, signal),
        ]);
        if (signal?.aborted) return;

        const orderData = orderRes.order || orderRes;
        setOrder(orderData);
        dispatch(setCurrentOrder(orderData));

        const summaryData = summaryRes.summary || summaryRes;
        setSummary(summaryData);
      } catch (err) {
        if (signal?.aborted || err.name === 'AbortError') return;
        if (err.status === 401) {
          await logout();
          navigate('/login', { replace: true });
          return;
        }
        setErrorStatus(err.status || null);
        setPageError(err.message || 'تعذّر تحميل ملخص الطلب');
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [orderId, dispatch, logout, navigate]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadSummaryData(controller.signal);
    return () => controller.abort();
  }, [loadSummaryData]);

  const aggregatedItems = buildAggregatedItems(summary);
  const memberShares =
    summary?.members ||
    summary?.memberSummaries ||
    summary?.participants ||
    [];

  const totalFoodFils =
    summary?.foodSubtotalFils ??
    summary?.subtotalFils ??
    aggregatedItems.reduce((sum, item) => sum + item.totalFils, 0);

  const deliveryFeeFils =
    summary?.deliveryFeeFils ?? order?.deliveryFeeFils ?? 0;

  const grandTotalFils =
    summary?.grandTotalFils ??
    summary?.totalFils ??
    Number(totalFoodFils) + Number(deliveryFeeFils);

  const totalPieces = aggregatedItems.reduce(
    (sum, item) => sum + item.totalQuantity,
    0
  );

  const hasItems = totalPieces > 0 && aggregatedItems.length > 0;
  const isLocked = order?.status === 'Locked';
  const canConfirm = Boolean(order?.isOrganizer && isLocked && hasItems);

  const handleConfirmOrder = async () => {
    if (confirming || !canConfirm) return;

    setConfirming(true);
    setConfirmError('');
    setConfirmErrorCode('');
    setConfirmSuccess('');

    try {
      const res = await confirmGroupOrder(orderId);
      const updatedOrder = res?.order || res;
      if (updatedOrder && updatedOrder.id) {
        setOrder(updatedOrder);
        dispatch(setCurrentOrder(updatedOrder));
      }
      setConfirmDialogOpen(false);
      setConfirmSuccess(
        'تم تأكيد الطلب (Confirmed) وتثبيت الحسابات بنجاح. يُرجى إرسال القائمة المجمّعة أعلاه إلى المطعم خارجياً.'
      );
      await loadSummaryData();
    } catch (err) {
      if (err.status === 401) {
        await logout();
        navigate('/login', { replace: true });
        return;
      }

      setConfirmErrorCode(err.code || '');
      setConfirmError(err.message || 'تعذّر تأكيد الطلب');
    } finally {
      setConfirming(false);
    }
  };

  if (loading) return <p>جاري تحميل ملخص المطعم وحسابات المشاركين...</p>;

  if (pageError || (order && !order.isOrganizer)) {
    return (
      <div className="admin-page">
        <section className="admin-card">
          <h1>
            {errorStatus === 403 || (order && !order.isOrganizer)
              ? '403 - هذه الصفحة متاحة لمنظّم الطلب فقط'
              : 'تعذّر تحميل ملخص الطلب'}
          </h1>
          <p role="alert" className="alert-error">
            {pageError || 'غير مصرّح لك بعرض ملخص المنظّم لهذا الطلب.'}
          </p>
          <div className="restaurant-actions">
            <Link to={`/orders/${orderId}`}>العودة إلى تفاصيل الطلب</Link>
            <Link to="/orders">العودة إلى طلباتي</Link>
          </div>
        </section>
      </div>
    );
  }

  if (!order) return null;

  const isAvailabilityConflict =
    confirmErrorCode === 'PRODUCT_UNAVAILABLE' ||
    confirmErrorCode === 'RESTAURANT_CLOSED' ||
    confirmError.includes('غير متوفر') ||
    confirmError.includes('مغلق');

  return (
    <div className="admin-page">
      <div className="restaurant-header">
        <div>
          <Link to={`/orders/${orderId}`}>← العودة إلى تفاصيل الطلب</Link>
          <h1>ملخص المنظّم — {order.title}</h1>
          <p className="admin-hint">
            المطعم: <strong>{order.restaurantName}</strong> · الحالة:{' '}
            <span className={order.status === 'Open' ? 'badge-open' : 'badge-closed'}>
              {order.status}
            </span>
          </p>
        </div>

        <div className="restaurant-actions" style={{ marginTop: 0 }}>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => loadSummaryData()}
            disabled={confirming}
          >
            تحديث الملخص
          </button>

          {isLocked && (
            <button
              type="button"
              onClick={() => {
                setConfirmError('');
                setConfirmErrorCode('');
                setConfirmDialogOpen((prev) => !prev);
              }}
              disabled={!hasItems || confirming}
            >
              تأكيد الطلب (Confirmed)
            </button>
          )}
        </div>
      </div>

      {/* تنبيهات توضيحية لحالة الطلب */}
      {order.status === 'Open' && (
        <section className="admin-card">
          <p className="admin-hint" style={{ margin: 0 }}>
            الطلب لا يزال مفتوحاً (<strong>Open</strong>). لتأكيد الطلب، يجب إغلاقه أولاً
            من صفحة <Link to={`/orders/${orderId}`}>تفاصيل الطلب</Link> ليصبح{' '}
            <strong>Locked</strong>.
          </p>
        </section>
      )}

      {isLocked && !hasItems && (
        <section className="admin-card">
          <p role="alert" className="alert-error" style={{ margin: 0 }}>
            لا يمكن تأكيد طلب فارغ (لا توجد أي منتجات في سلال المشاركين).
          </p>
        </section>
      )}

      {order.status === 'Confirmed' && (
        <section className="admin-card">
          <p className="alert-success" role="status" style={{ margin: 0 }}>
            <strong>حالة الطلب Confirmed:</strong> هذا يعني أن المنظّم اعتمد القائمة
            لإرسالها إلى المطعم خارجياً (النظام لا يُرسل طلباً مباشراً للمطعم). الحسابات
            أدناه مثبّتة ولا يمكن تعديلها.
          </p>
        </section>
      )}

      {confirmSuccess && (
        <p className="alert-success" role="status">
          {confirmSuccess}
        </p>
      )}

      {/* مربع تأكيد الطلب قبل التنفيذ */}
      {canConfirm && confirmDialogOpen && (
        <section
          className="admin-card"
          style={{ border: '1px solid var(--border-color)' }}
        >
          <h2>تأكيد اعتماد الطلب للمطعم</h2>
          <p className="admin-hint">
            تحويل الحالة إلى <strong>Confirmed</strong> يعني أنك كمنظّم قمت بإرسال هذا
            الطلب المجمّع إلى المطعم خارجياً. بعد التأكيد:
          </p>
          <ul className="admin-list" style={{ marginBottom: '12px' }}>
            <li className="restaurant-item">
              يثبت الحساب النهائي وتوزيع رسوم التوصيل ويُمنع أي تعديل أو إعادة فتح.
            </li>
            <li className="restaurant-item">
              ملاحظة: التأكيد يوثّق الحالة داخل التطبيق ولا يرسل طلباً إلكترونياً حقيقياً
              للمطعم.
            </li>
          </ul>

          <div className="restaurant-actions">
            <button
              type="button"
              onClick={handleConfirmOrder}
              disabled={confirming}
            >
              {confirming ? 'جاري التأكيد...' : 'نعم، تأكيد الطلب وتثبيت الحساب'}
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setConfirmDialogOpen(false)}
              disabled={confirming}
            >
              تراجع
            </button>
          </div>
        </section>
      )}

      {/* معالجة رفض التأكيد بسبب PRODUCT_UNAVAILABLE أو RESTAURANT_CLOSED */}
      {confirmError && (
        <section
          className="admin-card"
          style={{ border: '1px solid var(--danger-text)' }}
        >
          <p role="alert" className="alert-error">
            {confirmError}
          </p>

          {isAvailabilityConflict && (
            <div style={{ marginTop: '10px' }}>
              <p className="admin-hint">
                في حالة <strong>Locked</strong> لا يستطيع أي مشارك تعديل سلته، والمنظّم لا
                يحذف عناصر غيره في أي حالة. الخيارات المتاحة أمامك الآن:
              </p>
              <ul className="admin-list">
                <li className="restaurant-item">
                  <strong>1. انتظار فتح المطعم:</strong> إذا كان سبب الرفض إغلاق المطعم
                  مؤقتاً، انتظر حتى يُفتح ثم أعد محاولة التأكيد.
                </li>
                <li className="restaurant-item">
                  <strong>2. إعادة فتح الطلب بموعد جديد:</strong> ارجع إلى{' '}
                  <Link to={`/orders/${orderId}`}>تفاصيل الطلب</Link> واضغط «إعادة فتح
                  الطلب» ليقوم صاحب العنصر غير المتوفر بحذفه من سلته، ثم أغلق الطلب وأكّده.
                </li>
                <li className="restaurant-item">
                  <strong>3. إلغاء الطلب:</strong> يمكنك إلغاء الطلب بالكامل إذا تعذّر
                  إكماله.
                </li>
              </ul>
            </div>
          )}
        </section>
      )}

      {/* 1. القائمة المجمّعة للمطعم (حسب productId والملاحظة) */}
      <section className="admin-card">
        <h2>
          1. قائمة المطعم الموحّدة ({totalPieces} قطعة) — مجموع الطعام:{' '}
          {formatJod(totalFoodFils)}
        </h2>
        <p className="admin-hint">
          يتم تجميع العناصر المتطابقة في المنتج والملاحظة من جميع المشاركين لتسهيل طلبها من
          المطعم:
        </p>

        {aggregatedItems.length === 0 ? (
          <p className="admin-hint">لا توجد منتجات في هذا الطلب بعد.</p>
        ) : (
          <ul className="admin-list">
            {aggregatedItems.map((item) => (
              <li key={item.key} className="restaurant-item">
                <div className="restaurant-header">
                  <div>
                    <strong>{item.name}</strong>{' '}
                    <span className="badge-open">الكمية المجمّعة: {item.totalQuantity}</span>
                    {!item.available && (
                      <span className="badge-closed" style={{ marginRight: '6px' }}>
                        غير متوفر حالياً
                      </span>
                    )}
                  </div>
                  <strong>{formatJod(item.totalFils)}</strong>
                </div>
                <p className="admin-hint" style={{ margin: '4px 0 0 0' }}>
                  الملاحظة: <strong>{item.note ? item.note : 'بدون ملاحظة'}</strong>
                  {item.unitPriceFils > 0 && ` · سعر الوحدة: ${formatJod(item.unitPriceFils)}`}
                </p>
              </li>
            ))}
          </ul>
        )}

        <div
          style={{
            marginTop: '12px',
            paddingTop: '12px',
            borderTop: '1px solid var(--border-color)',
          }}
        >
          <p style={{ margin: '4px 0' }}>
            <strong>مجموع الطعام:</strong> {formatJod(totalFoodFils)}
          </p>
          <p style={{ margin: '4px 0' }}>
            <strong>رسوم التوصيل الكلية:</strong> {formatJod(deliveryFeeFils)}
          </p>
          <p style={{ margin: '4px 0', fontSize: '1.05rem' }}>
            <strong>الإجمالي الكلي للطلب:</strong> {formatJod(grandTotalFils)}
          </p>
        </div>
      </section>

      {/* 2. حساب كل مشارك */}
      <section className="admin-card">
        <h2>2. حساب كل مشارك</h2>

        {memberShares.length === 0 ? (
          <p className="admin-hint">لا توجد تفاصيل حسابات للمشاركين.</p>
        ) : (
          <ul className="admin-list">
            {memberShares.map((m) => {
              const memberFood = Number(m.foodSubtotalFils ?? m.subtotalFils ?? 0);
              const memberDelivery = Number(m.deliveryShareFils ?? m.deliveryFeeFils ?? 0);
              const memberTotal = Number(
                m.totalFils ?? memberFood + memberDelivery
              );
              const memberQty = Number(m.totalQuantity ?? m.quantity ?? 0);

              return (
                <li key={m.userId || m.id} className="restaurant-item">
                  <div className="restaurant-header">
                    <div>
                      <strong>{m.name}</strong>{' '}
                      <span className="admin-hint">
                        ({m.isOrganizer ? 'منظّم' : 'مشارك'} · {memberQty} قطعة)
                      </span>
                    </div>
                    <strong>المطلوب دفعه: {formatJod(memberTotal)}</strong>
                  </div>
                  <p className="admin-hint" style={{ margin: '4px 0 0 0' }}>
                    حساب الطعام: {formatJod(memberFood)} · حصة التوصيل:{' '}
                    {formatJod(memberDelivery)}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}