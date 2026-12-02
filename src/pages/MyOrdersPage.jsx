import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { fetchMyOrders } from '../services/orderService';
import '../styles/admin.css';

const STATUS_OPTIONS = [
  { value: '', label: 'جميع الحالات' },
  { value: 'Open', label: 'Open (مفتوح)' },
  { value: 'Locked', label: 'Locked (مغلق)' },
  { value: 'Confirmed', label: 'Confirmed (مؤكد)' },
  { value: 'Out for Delivery', label: 'Out for Delivery (في التوصيل)' },
  { value: 'Delivered', label: 'Delivered (تم التسليم)' },
  { value: 'Cancelled', label: 'Cancelled (ملغي)' },
];

const ROLE_OPTIONS = [
  { value: 'all', label: 'جميع طلباتي' },
  { value: 'organizer', label: 'التي أنظمها' },
  { value: 'member', label: 'التي أشارك فيها' },
];

function formatDateTime(isoString) {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleString('ar-JO', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export default function MyOrdersPage() {
  const { logout } = useAuth();
  const navigate = useNavigate();

  const [orders, setOrders] = useState([]);
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let isActive = true;

    const loadOrders = async () => {
      setLoading(true);
      setError('');
      try {
        const data = await fetchMyOrders(
          { role: roleFilter, status: statusFilter },
          controller.signal
        );
        if (!isActive) return;
        const list = Array.isArray(data) ? data : data.orders || [];
        setOrders(list);
      } catch (err) {
        if (!isActive || err.name === 'AbortError') return;
        if (err.status === 401) {
          await logout();
          navigate('/login', { replace: true });
          return;
        }
        setError(err.message || 'تعذّر تحميل قائمة الطلبات');
      } finally {
        if (isActive) setLoading(false);
      }
    };

    loadOrders();

    return () => {
      isActive = false;
      controller.abort();
    };
  }, [roleFilter, statusFilter, reloadKey, logout, navigate]);

  return (
    <div className="admin-page">
      <div className="restaurant-header">
        <h1>طلباتي</h1>
        <div className="restaurant-actions" style={{ marginTop: 0 }}>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setReloadKey((k) => k + 1)}
            disabled={loading}
          >
            تحديث القائمة
          </button>
          <Link to="/orders/new">إنشاء طلب جديد</Link>
        </div>
      </div>

      {/* الفلاتر */}
      <section className="admin-card">
        <div className="admin-form">
          <div className="auth-field">
            <label>تصفية حسب دوري في الطلب</label>
            <div className="restaurant-actions" style={{ marginTop: '4px' }}>
              {ROLE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={roleFilter === opt.value ? '' : 'btn-secondary'}
                  onClick={() => setRoleFilter(opt.value)}
                  disabled={loading}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="auth-field">
            <label htmlFor="status-filter">تصفية حسب الحالة</label>
            <select
              id="status-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              disabled={loading}
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* حالة التحميل */}
      {loading && <p>جاري تحميل طلباتك...</p>}

      {/* حالة الخطأ */}
      {!loading && error && (
        <section className="admin-card">
          <p role="alert" className="alert-error">
            {error}
          </p>
          <button type="button" onClick={() => setReloadKey((k) => k + 1)}>
            إعادة المحاولة
          </button>
        </section>
      )}

      {/* حالة الفراغ */}
      {!loading && !error && orders.length === 0 && (
        <section className="admin-card">
          <p className="admin-hint">لا توجد طلبات مطابقة للفلاتر الحالية.</p>
          <div className="restaurant-actions">
            {(roleFilter !== 'all' || statusFilter !== '') && (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setRoleFilter('all');
                  setStatusFilter('');
                }}
              >
                إعادة ضبط الفلاتر
              </button>
            )}
            <Link to="/orders/join">الانضمام لطلب برمز</Link>
          </div>
        </section>
      )}

      {/* بطاقات الطلبات */}
      {!loading && !error && orders.length > 0 && (
        <ul className="admin-list">
          {orders.map((order) => (
            <li key={order.id} className="restaurant-item">
              <div className="restaurant-header">
                <div>
                  <strong>{order.title}</strong>{' '}
                  <span className="admin-hint">({order.restaurantName})</span>
                </div>
                <span className={order.status === 'Open' ? 'badge-open' : 'badge-closed'}>
                  {order.status}
                </span>
              </div>

              <p className="admin-hint" style={{ margin: '6px 0' }}>
                <strong>دورك:</strong> {order.isOrganizer ? 'منظّم الطلب' : 'مشارك'} ·{' '}
                <strong>وقت الإغلاق:</strong> {formatDateTime(order.closesAt)}
              </p>

              <p className="admin-hint" style={{ margin: '0 0 8px 0' }}>
                <strong>المشاركون:</strong> {order.memberCount} |{' '}
                <strong>أصحاب السلال غير الفارغة:</strong> {order.orderingMemberCount} |{' '}
                <strong>قطعي:</strong> {order.myQuantity}
              </p>

              <div className="restaurant-actions">
                <Link to={`/orders/${order.id}`}>عرض التفاصيل</Link>
                <Link to={`/orders/${order.id}/cart`}>سلتي</Link>
                {order.isOrganizer && (
                  <Link to={`/orders/${order.id}/summary`}>ملخص المنظّم</Link>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}