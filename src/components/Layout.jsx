import React, { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, NavLink, Outlet, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { loadCartThunk, selectCartTotalQuantity } from '../store/ordersSlice';

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const { orderId: routeOrderId } = useParams();

  const activeOrderId = useSelector((state) => {
    if (routeOrderId) return routeOrderId;
    if (state.orders.currentOrder?.id) return state.orders.currentOrder.id;

    // Fallback بعد الـ Refresh: اختر أول طلب مفتوح أو أول طلب في القائمة
    const list = state.orders.ordersList;
    if (Array.isArray(list) && list.length > 0) {
      const openOrder = list.find((o) => o.status === 'Open');
      return (openOrder || list[0]).id;
    }
    return null;
  });

  const cartBadgeCount = useSelector((state) =>
    activeOrderId ? selectCartTotalQuantity(state, user?.id, activeOrderId) : 0
  );

  useEffect(() => {
    if (user?.id && activeOrderId) {
      dispatch(loadCartThunk({ userId: user.id, orderId: activeOrderId }));
    }
  }, [dispatch, user?.id, activeOrderId]);

  const handleLogout = async () => {
    const { logoutWarning } = await logout();
    navigate('/login', {
      replace: true,
      state: logoutWarning ? { logoutWarning } : null,
    });
  };

  return (
    <div>
      <header className="app-header">
        <Link to="/orders" className="app-brand">
          مين طالب شو؟
        </Link>

        <nav className="app-nav">
          <NavLink to="/orders" end>طلباتي</NavLink>
          <NavLink to="/restaurants">المطاعم</NavLink>
          <NavLink to="/orders/new">إنشاء طلب</NavLink>
          <NavLink to="/orders/join">انضمام لطلب</NavLink>
          <NavLink to="/profile">حسابي</NavLink>
          {user?.role === 'admin' && (
            <NavLink to="/admin/restaurants">إدارة المطاعم</NavLink>
          )}
          {activeOrderId && (
            <NavLink to={`/orders/${activeOrderId}/cart`} className="badge-open">
              سلة الطلب ({cartBadgeCount})
            </NavLink>
          )}
        </nav>

        <div className="app-user-bar">
          <span>
            أهلاً، <strong>{user?.name}</strong> ({user?.role})
          </span>
          <button type="button" onClick={handleLogout} className="btn-logout">
            تسجيل الخروج
          </button>
        </div>
      </header>

      <main className="app-main">
        <Outlet />
      </main>
    </div>
  );
}