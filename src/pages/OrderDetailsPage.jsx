import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useOrderCountdown } from '../hooks/useOrderCountdown';
import {
  fetchMyOrderBill,
  fetchOrderMembers,
  leaveGroupOrder,
  lockGroupOrder,
  reopenGroupOrder,
  updateGroupOrder,
  updateGroupOrderStatus,
} from '../services/orderService';
import {
  loadCartThunk,
  loadCurrentOrderThunk,
  loadMyOrdersThunk,
  removeOrderFromState,
  selectCartSubtotalFils,
  selectCartTotalQuantity,
  setCurrentOrder,
} from '../store/ordersSlice';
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
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const dispatch = useDispatch();

  const order = useSelector((state) => state.orders.currentOrder);
  const loading = useSelector((state) => state.orders.currentOrderLoading);
  const error = useSelector((state) => state.orders.currentOrderError);
  const errorStatus = useSelector((state) => state.orders.currentOrderErrorStatus);

  const cartQty = useSelector((state) =>
    selectCartTotalQuantity(state, user?.id, orderId)
  );
  const cartSubtotalFils = useSelector((state) =>
    selectCartSubtotalFils(state, user?.id, orderId)
  );

  const [members, setMembers] = useState([]);
  const [myBill, setMyBill] = useState(null);
  const [copyMessage, setCopyMessage] = useState('');

  // حالة نموذج تعديل بيانات الطلب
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

  // حالة مغادرة الطلب (المهمة 19)
  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false);
  const [leavingOrder, setLeavingOrder] = useState(false);
  const [leaveError, setLeaveError] = useState('');

  // حالة الإغلاق المبكر وإعادة الفتح (المهمة 21)
  const [confirmLockOpen, setConfirmLockOpen] = useState(false);
  const [lockingOrder, setLockingOrder] = useState(false);
  const [lockError, setLockError] = useState('');

  const [reopenFormOpen, setReopenFormOpen] = useState(false);
  const [reopenClosesAt, setReopenClosesAt] = useState('');
  const [reopenExpectedAt, setReopenExpectedAt] = useState('');
  const [reopenErrors, setReopenErrors] = useState({});
  const [reopenServerError, setReopenServerError] = useState('');
  const [reopeningOrder, setReopeningOrder] = useState(false);

  // حالة متابعة التوصيل والإلغاء (المهمة 24)
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [statusActionError, setStatusActionError] = useState('');

  const codeInputRef = useRef(null);

  const loadOrderData = useCallback(async () => {
    const orderAction = await dispatch(loadCurrentOrderThunk(orderId));
    if (loadCurrentOrderThunk.rejected.match(orderAction)) {
      if (orderAction.payload?.status === 401) {
        await logout();
        navigate('/login', { replace: true });
      }
      return;
    }

    const loadedOrder = orderAction.payload;
    dispatch(loadCartThunk({ userId: user?.id, orderId }));

    if (loadedOrder?.status !== 'Cancelled') {
      try {
        const billRes = await fetchMyOrderBill(orderId);
        setMyBill(billRes?.data || billRes?.bill || billRes || null);
      } catch {
        setMyBill(null);
      }
    } else {
      setMyBill(null);
    }

    try {
      const membersData = await fetchOrderMembers(orderId);
      setMembers(Array.isArray(membersData) ? membersData : membersData.members || []);
    } catch {
      // تجاهل أخطاء قائمة المشاركين الثانوية
    }
  }, [dispatch, orderId, user?.id, logout, navigate]);

  useEffect(() => {
    loadOrderData();
  }, [loadOrderData]);

  const activeOrder = order?.id === orderId ? order : null;

  const { isDeadlinePassed, remainingText } = useOrderCountdown(
    activeOrder,
    loadOrderData
  );

  const isTrulyOpen = activeOrder?.status === 'Open' && !isDeadlinePassed;
  const isCancelled = activeOrder?.status === 'Cancelled';

  const canLeaveOrder = Boolean(
    activeOrder && !activeOrder.isOrganizer && isTrulyOpen
  );
  const canLockOrder = Boolean(
    activeOrder && activeOrder.isOrganizer && isTrulyOpen
  );
  const canReopenOrder = Boolean(
    activeOrder && activeOrder.isOrganizer && activeOrder.status === 'Locked'
  );

  const canCancelOrder = Boolean(
    activeOrder &&
      activeOrder.isOrganizer &&
      (activeOrder.status === 'Open' || activeOrder.status === 'Locked')
  );

  const canMarkOutForDelivery = Boolean(
    activeOrder && activeOrder.isOrganizer && activeOrder.status === 'Confirmed'
  );
  const canMarkDelivered = Boolean(
    activeOrder && activeOrder.isOrganizer && activeOrder.status === 'Out for Delivery'
  );

  useEffect(() => {
    if (!isTrulyOpen) {
      setConfirmLeaveOpen(false);
      setIsEditing(false);
      setConfirmLockOpen(false);
    }
    if (activeOrder?.status !== 'Locked') {
      setReopenFormOpen(false);
    }
    if (!canCancelOrder) {
      setConfirmCancelOpen(false);
    }
  }, [isTrulyOpen, activeOrder?.status, canCancelOrder]);

  const openEditForm = () => {
    if (!activeOrder) return;
    setEditTitle(activeOrder.title || '');
    setEditClosesAt(toLocalDateTimeInput(activeOrder.closesAt));
    setEditExpectedAt(toLocalDateTimeInput(activeOrder.expectedAt));
    setEditPickupLocation(activeOrder.pickupLocation || '');
    setEditDeliveryFeeJod(String((Number(activeOrder.deliveryFeeFils || 0) / 1000).toFixed(3)));
    setEditNote(activeOrder.note || '');
    setEditErrors({});
    setEditServerError('');
    setEditSuccess('');
    setConfirmLockOpen(false);
    setConfirmCancelOpen(false);
    setIsEditing(true);
  };

  const openReopenForm = () => {
    if (!activeOrder) return;
    const defaultClose = new Date(Date.now() + 30 * 60 * 1000);
    const existingExpectedMs = activeOrder.expectedAt
      ? new Date(activeOrder.expectedAt).getTime()
      : NaN;
    const defaultExpected =
      !Number.isNaN(existingExpectedMs) && existingExpectedMs > defaultClose.getTime()
        ? new Date(existingExpectedMs)
        : new Date(defaultClose.getTime() + 60 * 60 * 1000);

    setReopenClosesAt(toLocalDateTimeInput(defaultClose.toISOString()));
    setReopenExpectedAt(toLocalDateTimeInput(defaultExpected.toISOString()));
    setReopenErrors({});
    setReopenServerError('');
    setEditSuccess('');
    setConfirmCancelOpen(false);
    setReopenFormOpen(true);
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
    if (savingEdit || !activeOrder) return;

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

      const updated = await updateGroupOrder(activeOrder.id, payload);
      const updatedOrder = updated.order || updated;
      dispatch(setCurrentOrder(updatedOrder));
      setIsEditing(false);
      setEditSuccess('تم تحديث بيانات الطلب وحسابات التوصيل بنجاح.');
      await loadOrderData();
    } catch (err) {
      if (err.status === 401) {
        await logout();
        navigate('/login', { replace: true });
        return;
      }

      if (err.status === 409 || err.code === 'ORDER_NOT_OPEN') {
        setEditServerError(
          'تعذّر التعديل: الطلب لم يعد في حالة Open (انتهت مهلة الإغلاق أو أُغلق الطلب). حدّث بيانات الطلب للاطلاع على الحالة الحالية.'
        );
        loadOrderData();
      } else if (err.status === 403 || err.code === 'FORBIDDEN') {
        setEditServerError('غير مسموح: تعديل بيانات الطلب متاح لمنظّم الطلب فقط.');
      } else {
        setEditServerError(err.message || 'تعذّر حفظ تعديلات الطلب');
      }
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmLock = async () => {
    if (lockingOrder || !activeOrder) return;

    setLockingOrder(true);
    setLockError('');
    setEditSuccess('');

    try {
      const res = await lockGroupOrder(activeOrder.id);
      const updatedOrder = res?.order || res;
      if (updatedOrder && updatedOrder.id) {
        dispatch(setCurrentOrder(updatedOrder));
      }
      await loadOrderData();
      setConfirmLockOpen(false);
      setEditSuccess('تم إغلاق الطلب مبكراً (Locked) وإيقاف تعديل السلال والانضمام.');
    } catch (err) {
      if (err.status === 401) {
        await logout();
        navigate('/login', { replace: true });
        return;
      }
      setLockError(err.message || 'تعذّر إغلاق الطلب مبكراً');
      loadOrderData();
    } finally {
      setLockingOrder(false);
    }
  };

  const handleConfirmReopen = async (e) => {
    e.preventDefault();
    if (reopeningOrder || !activeOrder) return;

    const errs = {};
    const now = Date.now();
    const closesTime = reopenClosesAt ? new Date(reopenClosesAt).getTime() : NaN;
    const expectedTime = reopenExpectedAt ? new Date(reopenExpectedAt).getTime() : NaN;

    if (Number.isNaN(closesTime) || closesTime <= now) {
      errs.closesAt = 'لا يمكن استخدام وقت إغلاق قديم؛ اختر موعداً جديداً في المستقبل.';
    }

    if (Number.isNaN(expectedTime) || (!Number.isNaN(closesTime) && expectedTime <= closesTime)) {
      errs.expectedAt = 'وقت الاستلام المتوقع يجب أن يكون بعد وقت الإغلاق الجديد.';
    }

    if (Object.keys(errs).length > 0) {
      setReopenErrors(errs);
      return;
    }

    setReopeningOrder(true);
    setReopenServerError('');
    setEditSuccess('');

    try {
      const payload = {
        closesAt: new Date(reopenClosesAt).toISOString(),
        expectedAt: new Date(reopenExpectedAt).toISOString(),
      };

      const res = await reopenGroupOrder(activeOrder.id, payload);
      const updatedOrder = res?.order || res;
      if (updatedOrder && updatedOrder.id) {
        dispatch(setCurrentOrder(updatedOrder));
      }
      await loadOrderData();
      setReopenFormOpen(false);
      setEditSuccess('تمت إعادة فتح الطلب (Open) وتحديث موعد الإغلاق والاستلام بنجاح.');
    } catch (err) {
      if (err.status === 401) {
        await logout();
        navigate('/login', { replace: true });
        return;
      }
      setReopenServerError(err.message || 'تعذّر إعادة فتح الطلب');
      loadOrderData();
    } finally {
      setReopeningOrder(false);
    }
  };

  const handleStatusTransition = async (nextStatus) => {
    if (updatingStatus || !activeOrder) return;

    setUpdatingStatus(true);
    setStatusActionError('');
    setEditSuccess('');

    try {
      const res = await updateGroupOrderStatus(activeOrder.id, nextStatus);
      const updatedOrder = res?.order || res;
      if (updatedOrder && updatedOrder.id) {
        dispatch(setCurrentOrder(updatedOrder));
      }
      await loadOrderData();
      await dispatch(loadMyOrdersThunk({ role: 'all', status: '' }));
      setConfirmCancelOpen(false);

      if (nextStatus === 'Out for Delivery') {
        setEditSuccess('تم تحديث حالة الطلب إلى: قيد التوصيل (Out for Delivery).');
      } else if (nextStatus === 'Delivered') {
        setEditSuccess(
          'تم تحديث حالة الطلب إلى: تم التسليم (Delivered). (حالة الدفع تبقى مستقلة وتُسجّل يدوياً لكل مشارك).'
        );
      } else if (nextStatus === 'Cancelled') {
        setEditSuccess('تم إلغاء الطلب (Cancelled). سيبقى الطلب في السجل دون أي مستحقات مالية.');
      }
    } catch (err) {
      if (err.status === 401) {
        await logout();
        navigate('/login', { replace: true });
        return;
      }
      setStatusActionError(err.message || 'تعذّر تحديث حالة الطلب');
      loadOrderData();
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleConfirmLeave = async () => {
    if (leavingOrder || !activeOrder) return;

    setLeavingOrder(true);
    setLeaveError('');

    try {
      await leaveGroupOrder(activeOrder.id);

      dispatch(removeOrderFromState({ userId: user?.id, orderId: activeOrder.id }));
      await dispatch(loadMyOrdersThunk({ role: 'all', status: '' }));

      navigate('/orders', { replace: true });
    } catch (err) {
      if (err.status === 401) {
        await logout();
        navigate('/login', { replace: true });
        return;
      }

      if (err.status === 409 || err.code === 'ORDER_NOT_OPEN') {
        setLeaveError(
          'تعذّر المغادرة: الطلب لم يعد مفتوحاً (انتهت المهلة أو أُغلق الطلب).'
        );
        loadOrderData();
      } else if (err.status === 403 || err.code === 'ORGANIZER_CANNOT_LEAVE') {
        setLeaveError(
          'منظّم الطلب لا يستطيع مغادرة الطلب؛ يمكنك إلغاء الطلب بدلاً من ذلك.'
        );
      } else {
        setLeaveError(err.message || 'تعذّر مغادرة الطلب');
      }
    } finally {
      setLeavingOrder(false);
    }
  };

  const handleCopyCode = async () => {
    if (!activeOrder?.joinCode) return;

    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(activeOrder.joinCode);
        setCopyMessage('تم نسخ رمز الانضمام بنجاح');
        setTimeout(() => setCopyMessage(''), 2500);
        return;
      } catch {
        // التحديد اليدوي
      }
    }

    if (codeInputRef.current) {
      codeInputRef.current.focus();
      codeInputRef.current.select();
      setCopyMessage('تم تحديد الرمز، اضغط Ctrl+C لنسخه يدوياً');
    }
  };

  if (loading && !activeOrder) return <p>جاري تحميل تفاصيل الطلب...</p>;

  if (error && !activeOrder) {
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
            <button type="button" onClick={loadOrderData}>
              إعادة المحاولة
            </button>
            <Link to="/orders">العودة إلى طلباتي</Link>
          </div>
        </section>
      </div>
    );
  }

  if (!activeOrder) return null;

  // قراءة الحقول الرسمية من استجابة API 24 (/api/group-orders/:orderId/bill)
  const billObj = myBill?.data || myBill?.bill || myBill || {};

  const billFoodFils = Number(
    billObj.foodTotalFils ??
      billObj.foodSubtotalFils ??
      billObj.subtotalFils ??
      cartSubtotalFils ??
      0
  );

  const hasEmptyCart =
    Array.isArray(billObj.items)
      ? billObj.items.length === 0
      : billFoodFils === 0 && cartQty === 0;

  const billDeliveryFils = hasEmptyCart
    ? 0
    : Number(billObj.deliveryShareFils ?? 0);

  const billTotalFils = Number(
    billObj.totalFils ?? billFoodFils + billDeliveryFils
  );

  const isFinalAccount =
    billObj.isFinal !== undefined
      ? Boolean(billObj.isFinal)
      : ['Confirmed', 'Out for Delivery', 'Delivered'].includes(activeOrder.status);

  const isBillPaid = Boolean(billObj.paid);
  const billPaidAt = billObj.paidAt || null;

  const paymentStatusLabel = isBillPaid
    ? 'مدفوع (Paid)'
    : billTotalFils === 0
    ? 'لا يوجد مبلغ مستحق (0.000 دينار)'
    : 'غير مدفوع (Unpaid)';

  return (
    <div className="admin-page">
      <div className="restaurant-header">
        <div>
          <Link to="/orders">← العودة إلى طلباتي</Link>
          <h1>{activeOrder.title}</h1>
          <p className="admin-hint">
            المطعم: <strong>{activeOrder.restaurantName}</strong> (ثابت — لا يمكن تغييره)
          </p>
        </div>

        <div className="restaurant-actions" style={{ marginTop: 0 }}>
          <span className={isTrulyOpen ? 'badge-open' : 'badge-closed'}>
            {activeOrder.status}
          </span>
          <button
            type="button"
            className="btn-secondary"
            onClick={loadOrderData}
          >
            تحديث البيانات
          </button>

          {activeOrder.isOrganizer && !isCancelled && (
            <button
              type="button"
              onClick={isEditing ? () => setIsEditing(false) : openEditForm}
              disabled={!isTrulyOpen && !isEditing}
            >
              {isEditing ? 'إغلاق نموذج التعديل' : 'تعديل بيانات الطلب'}
            </button>
          )}

          {canLockOrder && (
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setLockError('');
                setIsEditing(false);
                setConfirmCancelOpen(false);
                setConfirmLockOpen((prev) => !prev);
              }}
              disabled={lockingOrder || updatingStatus}
            >
              إغلاق مبكر للطلب
            </button>
          )}

          {canReopenOrder && (
            <button
              type="button"
              onClick={reopenFormOpen ? () => setReopenFormOpen(false) : openReopenForm}
              disabled={reopeningOrder || updatingStatus}
            >
              {reopenFormOpen ? 'إلغاء إعادة الفتح' : 'إعادة فتح الطلب'}
            </button>
          )}

          {canMarkOutForDelivery && (
            <button
              type="button"
              onClick={() => handleStatusTransition('Out for Delivery')}
              disabled={updatingStatus}
            >
              {updatingStatus ? 'جاري التحديث...' : 'بدء التوصيل (Out for Delivery)'}
            </button>
          )}

          {canMarkDelivered && (
            <button
              type="button"
              onClick={() => handleStatusTransition('Delivered')}
              disabled={updatingStatus}
            >
              {updatingStatus ? 'جاري التحديث...' : 'تم التسليم (Delivered)'}
            </button>
          )}

          {canCancelOrder && (
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setStatusActionError('');
                setIsEditing(false);
                setConfirmLockOpen(false);
                setReopenFormOpen(false);
                setConfirmCancelOpen((prev) => !prev);
              }}
              disabled={updatingStatus}
            >
              إلغاء الطلب
            </button>
          )}

          {canLeaveOrder && (
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setLeaveError('');
                setConfirmLeaveOpen((prev) => !prev);
              }}
              disabled={leavingOrder}
            >
              مغادرة الطلب
            </button>
          )}
        </div>
      </div>

      {/* تنبيه عند إلغاء الطلب (المهمة 24) */}
      {isCancelled && (
        <section
          className="admin-card"
          style={{ border: '1px solid var(--danger-text)' }}
        >
          <h2>هذا الطلب ملغي (Cancelled)</h2>
          <p role="alert" className="alert-error" style={{ margin: 0 }}>
            تم إلغاء هذا الطلب الجماعي من قِبل المنظّم. يبقى الطلب محفوظاً في السجل
            للاطلاع فقط، ولا يُسمح بأي تعديل أو تحصيل مبالغ مالية عليه.
          </p>
        </section>
      )}

      {/* مربع تأكيد إلغاء الطلب للمنظّم (المهمة 24) */}
      {canCancelOrder && confirmCancelOpen && (
        <section
          className="admin-card"
          style={{ border: '1px solid var(--danger-text)' }}
        >
          <h2>تأكيد إلغاء الطلب نهائياً</h2>
          <p role="alert" className="alert-error">
            تحذير: إلغاء الطلب «{activeOrder.title}» سيحوّل حالته إلى{' '}
            <strong>Cancelled</strong> بشكل نهائي. سيبقى الطلب في السجل، ولن يُسمح
            بعدها بأي تعديل أو تأكيد أو تحصيل مبالغ من المشاركين.
          </p>

          {statusActionError && (
            <p role="alert" className="alert-error">
              {statusActionError}
            </p>
          )}

          <div className="restaurant-actions">
            <button
              type="button"
              onClick={() => handleStatusTransition('Cancelled')}
              disabled={updatingStatus}
            >
              {updatingStatus ? 'جاري الإلغاء...' : 'نعم، تأكيد إلغاء الطلب'}
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setConfirmCancelOpen(false)}
              disabled={updatingStatus}
            >
              تراجع
            </button>
          </div>
        </section>
      )}

      {!confirmCancelOpen && statusActionError && (
        <p role="alert" className="alert-error">
          {statusActionError}
        </p>
      )}

      {/* مربع تأكيد الإغلاق المبكر للمنظّم */}
      {canLockOrder && confirmLockOpen && (
        <section
          className="admin-card"
          style={{ border: '1px solid var(--danger-text)' }}
        >
          <h2>تأكيد الإغلاق المبكر للطلب (Locked)</h2>
          <p role="alert" className="alert-error">
            عند إغلاق الطلب مبكراً، ستتحول حالته إلى <strong>Locked</strong> وسيتم منع:
            تعديل السلال، الانضمام الجديد، مغادرة الطلب، وتعديل بيانات الطلب.
          </p>

          {lockError && (
            <p role="alert" className="alert-error">
              {lockError}
            </p>
          )}

          <div className="restaurant-actions">
            <button
              type="button"
              onClick={handleConfirmLock}
              disabled={lockingOrder}
            >
              {lockingOrder ? 'جاري الإغلاق...' : 'تأكيد الإغلاق المبكر'}
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setConfirmLockOpen(false)}
              disabled={lockingOrder}
            >
              تراجع
            </button>
          </div>
        </section>
      )}

      {/* نموذج إعادة فتح طلب مغلق (Locked -> Open) */}
      {canReopenOrder && reopenFormOpen && (
        <section className="admin-card">
          <h2>إعادة فتح الطلب (تحديد موعد إغلاق جديد في المستقبل)</h2>

          {reopenServerError && (
            <p role="alert" className="alert-error">
              {reopenServerError}
            </p>
          )}

          <form onSubmit={handleConfirmReopen} className="admin-form" noValidate>
            <div className="auth-field">
              <label htmlFor="reopen-closes-at">وقت الإغلاق الجديد (في المستقبل)</label>
              <input
                id="reopen-closes-at"
                type="datetime-local"
                value={reopenClosesAt}
                onChange={(e) => {
                  setReopenClosesAt(e.target.value);
                  setReopenErrors((prev) => ({ ...prev, closesAt: '' }));
                }}
                disabled={reopeningOrder}
              />
              {reopenErrors.closesAt && (
                <span style={{ color: 'var(--danger-text)', fontSize: '0.85rem' }}>
                  {reopenErrors.closesAt}
                </span>
              )}
            </div>

            <div className="auth-field">
              <label htmlFor="reopen-expected-at">
                وقت الاستلام المتوقع (يجب أن يكون بعد وقت الإغلاق الجديد)
              </label>
              <input
                id="reopen-expected-at"
                type="datetime-local"
                value={reopenExpectedAt}
                onChange={(e) => {
                  setReopenExpectedAt(e.target.value);
                  setReopenErrors((prev) => ({ ...prev, expectedAt: '' }));
                }}
                disabled={reopeningOrder}
              />
              {reopenErrors.expectedAt && (
                <span style={{ color: 'var(--danger-text)', fontSize: '0.85rem' }}>
                  {reopenErrors.expectedAt}
                </span>
              )}
            </div>

            <div className="restaurant-actions">
              <button type="submit" disabled={reopeningOrder}>
                {reopeningOrder ? 'جاري إعادة الفتح...' : 'تأكيد إعادة فتح الطلب'}
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setReopenFormOpen(false)}
                disabled={reopeningOrder}
              >
                إلغاء
              </button>
            </div>
          </form>
        </section>
      )}

      {/* مربع تأكيد مغادرة الطلب للمشارك غير المنظّم */}
      {canLeaveOrder && confirmLeaveOpen && (
        <section
          className="admin-card"
          style={{ border: '1px solid var(--danger-text)' }}
        >
          <h2>تأكيد مغادرة الطلب</h2>
          <p role="alert" className="alert-error">
            تنبيه: مغادرة هذا الطلب المفتوح ستؤدي إلى <strong>حذف سلتك بالكامل</strong>{' '}
            وإزالة عضويتك من الطلب «{activeOrder.title}».
          </p>

          {leaveError && (
            <p role="alert" className="alert-error">
              {leaveError}
            </p>
          )}

          <div className="restaurant-actions">
            <button
              type="button"
              onClick={handleConfirmLeave}
              disabled={leavingOrder}
            >
              {leavingOrder ? 'جاري المغادرة...' : 'تأكيد المغادرة وحذف سلتي'}
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setConfirmLeaveOpen(false)}
              disabled={leavingOrder}
            >
              تراجع
            </button>
          </div>
        </section>
      )}

      {!canLeaveOrder && leaveError && (
        <p role="alert" className="alert-error">
          {leaveError}
        </p>
      )}

      {editSuccess && (
        <p className="alert-success" role="status">
          {editSuccess}
        </p>
      )}

      {activeOrder.isOrganizer && isEditing && (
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

      {/* بطاقة الحساب الشخصي وتوزيع التوصيل (API 24) */}
      <section className="admin-card">
        <div className="restaurant-header">
          <h2>حسابي الشخصي وتوزيع التوصيل</h2>
          <span className={!isCancelled && isFinalAccount ? 'badge-open' : 'badge-closed'}>
            {isCancelled
              ? 'طلب ملغي — لا توجد فاتورة مستحقة'
              : isFinalAccount
              ? 'حساب نهائي (مثبّت بعد التأكيد)'
              : 'حساب تقديري (قبل التأكيد)'}
          </span>
        </div>

        {isCancelled ? (
          <p role="alert" className="alert-error" style={{ marginBottom: 0 }}>
            تم إلغاء هذا الطلب الجماعي، لذلك لا توجد أي فاتورة مستحقة للدفع أو التحصيل.
          </p>
        ) : (
          <>
            <ul className="admin-list">
              <li className="restaurant-item">
                <strong>مجموع الطعام (سلتي):</strong> {formatJod(billFoodFils)}
              </li>
              <li className="restaurant-item">
                <strong>حصتي من رسوم التوصيل:</strong> {formatJod(billDeliveryFils)}{' '}
                {hasEmptyCart && (
                  <span className="admin-hint">
                    (سلّتك فارغة، لذلك حصتك من التوصيل 0.000 دينار)
                  </span>
                )}
              </li>
              <li className="restaurant-item">
                <strong>الإجمالي المطلوب مني:</strong>{' '}
                <span style={{ fontSize: '1.08rem', fontWeight: 700 }}>
                  {formatJod(billTotalFils)}
                </span>
              </li>
              <li className="restaurant-item">
                <strong>نوع الحساب:</strong>{' '}
                {isFinalAccount
                  ? 'نهائي — تم تأكيد الطلب وتثبيت الحصص'
                  : 'تقديري — يتغيّر تلقائياً إذا أضاف أو حذف المشاركون منتجات قبل التأكيد'}
              </li>
              <li className="restaurant-item">
                <strong>حالة الدفع:</strong> {paymentStatusLabel}
                {isBillPaid && billPaidAt && (
                  <span className="admin-hint">
                    {' '}
                    · وقت الدفع (paidAt): <strong>{formatDateTime(billPaidAt)}</strong>
                  </span>
                )}
                {activeOrder.status === 'Delivered' && !isBillPaid && (
                  <span className="admin-hint">
                    {' '}
                    — (وصول الطلب لا يعني الدفع التلقائي؛ يُسجّل التحصيل يدوياً)
                  </span>
                )}
              </li>
            </ul>

            <div
              style={{
                marginTop: '12px',
                padding: '10px 12px',
                borderRadius: '8px',
                background: 'var(--bg-secondary, rgba(255,255,255,0.03))',
                border: '1px solid var(--border-color)',
              }}
            >
              <p className="admin-hint" style={{ margin: '0 0 6px 0' }}>
                <strong>قاعدة توزيع رسوم التوصيل ({formatJod(activeOrder.deliveryFeeFils)}):</strong>
              </p>
              <ul className="admin-list" style={{ margin: 0 }}>
                <li className="admin-hint">
                  • تُقسّم رسوم التوصيل بالتساوي فقط على المشاركين ذوي{' '}
                  <strong>السلال غير الفارغة</strong> (عددهم حالياً:{' '}
                  {activeOrder.orderingMemberCount} مشارك)، ويخضع المنظّم لنفس القاعدة تماماً.
                </li>
                <li className="admin-hint">
                  • أي مشارك سلته فارغة لا يتحمّل أي رسوم توصيل (<strong>0.000 دينار</strong>).
                </li>
                <li className="admin-hint">
                  • عند وجود باقي قسمة بالفلس (مثلاً 1.000 دينار على 3 سلال: 0.334 + 0.333 +
                  0.333)، يُضاف الفلس الإضافي للأسبق انضماماً للطلب، وعند التعادل يُستخدم{' '}
                  <code>userId</code>.
                </li>
              </ul>
            </div>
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
            value={activeOrder.joinCode || ''}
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
            {activeOrder.isOrganizer
              ? 'منظّم الطلب (لا يمكن للمنظّم مغادرة الطلب؛ يمكنه إلغاؤه)'
              : 'مشارك'}
          </li>
          <li className="restaurant-item">
            <strong>مكان الاستلام:</strong> {activeOrder.pickupLocation}
          </li>
          <li className="restaurant-item">
            <strong>وقت الإغلاق:</strong> {formatDateTime(activeOrder.closesAt)}{' '}
            {activeOrder.status === 'Open' && (
              <span className="admin-hint">({remainingText})</span>
            )}
          </li>
          <li className="restaurant-item">
            <strong>وقت الاستلام المتوقع:</strong> {formatDateTime(activeOrder.expectedAt)}
          </li>
          <li className="restaurant-item">
            <strong>رسوم التوصيل الكلية:</strong> {formatJod(activeOrder.deliveryFeeFils)}
          </li>
          <li className="restaurant-item">
            <strong>إجمالي المشاركين في الجروب:</strong> {activeOrder.memberCount}
          </li>
          <li className="restaurant-item">
            <strong>عدد أصحاب السلال غير الفارغة (الذين أضافوا منتجات):</strong>{' '}
            {activeOrder.orderingMemberCount}
          </li>
          <li className="restaurant-item">
            <strong>عدد القطع في سلتي:</strong> {activeOrder.myQuantity}
          </li>
          {activeOrder.note && (
            <li className="restaurant-item">
              <strong>ملاحظة:</strong> {activeOrder.note}
            </li>
          )}
        </ul>

        <div className="restaurant-actions">
          <Link to={`/orders/${activeOrder.id}/cart`}>سلتي لهذا الطلب</Link>
          {activeOrder.isOrganizer && (
            <Link to={`/orders/${activeOrder.id}/summary`}>ملخص المنظّم</Link>
          )}
        </div>
      </section>

      {/* قائمة المشاركين */}
      <section className="admin-card">
        <h2>
          المشاركون ({members.length}) — أصحاب السلال غير الفارغة:{' '}
          {activeOrder.orderingMemberCount}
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
                    {member.hasItems ? 'لديه منتجات في السلة' : 'سلة فارغة'}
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