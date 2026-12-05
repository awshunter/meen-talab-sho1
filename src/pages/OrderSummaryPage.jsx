import React, { useCallback, useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import {
  confirmGroupOrder,
  fetchGroupOrderById,
  fetchOrderSummary,
  updateMemberPaymentStatus,
} from '../services/orderService';
import { setCurrentOrder } from '../store/ordersSlice';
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

function buildAggregatedItems(summaryData) {
  const rawAggregated = summaryData?.items || [];
  if (!Array.isArray(rawAggregated)) return [];

  const groupedMap = new Map();

  for (const item of rawAggregated) {
    const productId = item.productId || item.id || item.name;
    const normalizedNote = (item.note || '').trim();
    const key = `${productId}::${normalizedNote}`;

    const qty = Number(item.quantity ?? item.totalQuantity ?? 0);
    const unitPrice = Number(item.unitPriceFils ?? 0);
    const lineTotal =
      item.lineTotalFils !== undefined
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
        name: item.name || 'منتج',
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
  const { user, logout } = useAuth();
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

  // حالة تسجيل الدفع وتصحيحه (المهمة 25)
  const [payingUserId, setPayingUserId] = useState(null);
  const [paymentMessage, setPaymentMessage] = useState('');
  const [paymentError, setPaymentError] = useState('');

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

        const summaryData = summaryRes.data || summaryRes.summary || summaryRes;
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
  const memberBills = Array.isArray(summary?.bills) ? summary.bills : [];

  const totalFoodFils = Number(
    summary?.foodTotalFils ??
      summary?.foodSubtotalFils ??
      aggregatedItems.reduce((sum, item) => sum + item.totalFils, 0)
  );

  const deliveryFeeFils = Number(
    summary?.deliveryFeeFils ?? order?.deliveryFeeFils ?? 0
  );

  const grandTotalFils = Number(
    summary?.totalFils ?? totalFoodFils + deliveryFeeFils
  );

  const totalPieces = aggregatedItems.reduce(
    (sum, item) => sum + item.totalQuantity,
    0
  );

  const hasItems = totalPieces > 0 && aggregatedItems.length > 0;
  const isLocked = order?.status === 'Locked';
  const isConfirmedOrLater = ['Confirmed', 'Out for Delivery', 'Delivered'].includes(
    order?.status
  );

  const totalPaidFils = Number(summary?.paidTotalFils ?? 0);
  const totalRemainingFils = Number(summary?.unpaidTotalFils ?? 0);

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

  // المهمة 25: تسجيل الدفع (paid=true) أو تصحيحه (paid=false) عبر API 25
  const handleTogglePayment = async (bill, nextPaid) => {
    const memberId = bill.userId;
    const memberTotal = Number(bill.totalFils ?? 0);

    if (!memberId || payingUserId || !isConfirmedOrLater) return;

    if (memberTotal <= 0) {
      setPaymentError('لا يمكن تسجيل دفع على فاتورة صفرية (0.000 دينار).');
      return;
    }

    setPayingUserId(memberId);
    setPaymentMessage('');
    setPaymentError('');

    try {
      await updateMemberPaymentStatus(orderId, memberId, nextPaid);
      await loadSummaryData();
      setPaymentMessage(
        nextPaid
          ? `تم تسجيل استلام كامل المبلغ (${formatJod(memberTotal)}) من ${bill.name}.`
          : `تم إلغاء علامة الدفع لـ ${bill.name} وإعادة مبلغ ${formatJod(
              memberTotal
            )} إلى المتبقي.`
      );
    } catch (err) {
      if (err.status === 401) {
        await logout();
        navigate('/login', { replace: true });
        return;
      }
      setPaymentError(err.message || 'تعذّر تحديث حالة الدفع');
    } finally {
      setPayingUserId(null);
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
            disabled={confirming || Boolean(payingUserId)}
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

      {isConfirmedOrLater && (
        <section className="admin-card">
          <p className="alert-success" role="status" style={{ margin: 0 }}>
            <strong>حالة الطلب {order.status}:</strong> هذا يعني أن المنظّم اعتمد القائمة
            لإرسالها إلى المطعم خارجياً (النظام لا يُرسل طلباً مباشراً للمطعم). الحسابات
            أدناه مثبّتة، ويمكنك الآن متابعة التحصيل اليدوي لكل مشارك (لا يؤثر الدفع
            على حالة التوصيل).
          </p>
        </section>
      )}

      {confirmSuccess && (
        <p className="alert-success" role="status">
          {confirmSuccess}
        </p>
      )}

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

      {/* 1. القائمة المجمّعة للمطعم */}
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

      {/* 2. فواتير المشاركين والتحصيل اليدوي (API 23 + API 25) */}
      <section className="admin-card">
        <h2>2. فواتير المشاركين والتحصيل اليدوي</h2>

        {isConfirmedOrLater ? (
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '16px',
              padding: '10px 12px',
              marginBottom: '12px',
              borderRadius: '8px',
              border: '1px solid var(--border-color)',
            }}
          >
            <span>
              <strong>إجمالي الطلب:</strong> {formatJod(grandTotalFils)}
            </span>
            <span className="badge-open">
              <strong>إجمالي المدفوع:</strong> {formatJod(totalPaidFils)}
            </span>
            <span className={totalRemainingFils === 0 ? 'badge-open' : 'badge-closed'}>
              <strong>إجمالي المتبقي:</strong> {formatJod(totalRemainingFils)}
            </span>
          </div>
        ) : (
          <p className="admin-hint">
            متابعة التحصيل اليدوي (تسجيل الدفع وتصحيحه) تُفعّل بعد تأكيد الطلب (
            <strong>Confirmed</strong>). لا يوجد دفع جزئي أو بوابة دفع إلكتروني.
          </p>
        )}

        {paymentMessage && (
          <p className="alert-success" role="status">
            {paymentMessage}
          </p>
        )}
        {paymentError && (
          <p role="alert" className="alert-error">
            {paymentError}
          </p>
        )}

        {memberBills.length === 0 ? (
          <p className="admin-hint">لا توجد تفاصيل حسابات للمشاركين.</p>
        ) : (
          <ul className="admin-list">
            {memberBills.map((bill) => {
              const memberId = bill.userId;
              const memberDelivery = Number(bill.deliveryShareFils ?? 0);
              const rawFood =
                bill.foodTotalFils ??
                bill.foodSubtotalFils ??
                bill.subtotalFils;
              const memberTotal = Number(
                bill.totalFils ?? Number(rawFood ?? 0) + memberDelivery
              );
              const memberFood =
                rawFood !== undefined && rawFood !== null
                  ? Number(rawFood)
                  : Math.max(0, memberTotal - memberDelivery);

              const itemsQtySum = Array.isArray(bill.items)
                ? bill.items.reduce((s, it) => s + Number(it.quantity || 0), 0)
                : 0;
              const memberQty = Number(
                bill.quantity ??
                  bill.itemCount ??
                  bill.itemsCount ??
                  (itemsQtySum > 0 ? itemsQtySum : memberId === user?.id ? order.myQuantity || 0 : 0)
              );

              const isMemberOrganizer = Boolean(
                bill.isOrganizer ||
                  memberId === order.organizerId ||
                  (order.isOrganizer && memberId === user?.id)
              );

              const isZeroBill = memberTotal <= 0;
              const isPaid = Boolean(!isZeroBill && bill.paid);
              const paidAt = bill.paidAt || null;
              const isBusyMember = payingUserId === memberId;

              return (
                <li key={memberId} className="restaurant-item">
                  <div className="restaurant-header">
                    <div>
                      <strong>{bill.name}</strong>{' '}
                      <span className="admin-hint">
                        ({isMemberOrganizer ? 'منظّم' : 'مشارك'}
                        {memberQty > 0 ? ` · ${memberQty} قطعة` : ''})
                      </span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <strong>المطلوب: {formatJod(memberTotal)}</strong>
                      {isConfirmedOrLater && (
                        <span
                          className={
                            isZeroBill || isPaid ? 'badge-open' : 'badge-closed'
                          }
                        >
                          {isZeroBill
                            ? 'فاتورة صفرية (لا دفع)'
                            : isPaid
                            ? 'مدفوع'
                            : 'غير مدفوع'}
                        </span>
                      )}
                    </div>
                  </div>

                  <p className="admin-hint" style={{ margin: '4px 0 0 0' }}>
                    حساب الطعام: {formatJod(memberFood)} · حصة التوصيل:{' '}
                    {formatJod(memberDelivery)}
                    {isPaid && paidAt && (
                      <>
                        {' '}
                        · <strong>وقت الدفع (paidAt):</strong> {formatDateTime(paidAt)}
                      </>
                    )}
                  </p>

                  {isConfirmedOrLater && !isZeroBill && (
                    <div className="restaurant-actions">
                      {!isPaid ? (
                        <button
                          type="button"
                          onClick={() => handleTogglePayment(bill, true)}
                          disabled={isBusyMember}
                        >
                          {isBusyMember
                            ? 'جاري التسجيل...'
                            : `تسجيل استلام كامل المبلغ (${formatJod(memberTotal)})`}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => handleTogglePayment(bill, false)}
                          disabled={isBusyMember}
                        >
                          {isBusyMember
                            ? 'جاري التحديث...'
                            : 'تصحيح / إلغاء علامة الدفع'}
                        </button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}