import React, { useContext, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { AuthContext } from "../context/AuthContext";
import { loadMyOrdersThunk } from "../store/ordersSlice";
import '../styles/ProfilePage.css';

export default function ProfilePage() {
  const { user, logout } = useContext(AuthContext);
  const dispatch = useDispatch();
  const navigate = useNavigate();

  const orders = useSelector((state) => state.orders?.ordersList ?? []);
  const ordersLoading = useSelector((state) => Boolean(state.orders?.ordersLoading));

  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    let isActive = true;
    if (isActive && orders.length === 0 && !ordersLoading) {
      dispatch(loadMyOrdersThunk({ role: "all", status: "" }));
    }
    return () => {
      isActive = false;
    };
  }, [dispatch, orders.length, ordersLoading]);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      navigate("/login", { replace: true });
    } finally {
      setLoggingOut(false);
    }
  };

  const userId = user?.id ?? user?._id ?? "";
  const relatedOrdersCount = orders.filter((order) => {
    if (!userId) return false;
    const isOrganizer = order.organizerId === userId || order.createdBy === userId;
    const isParticipant = Array.isArray(order.participants)
      ? order.participants.some((p) => (p.userId ?? p.id) === userId)
      : false;
    return isOrganizer || isParticipant;
  }).length;

  const roleLabel = user?.role === "admin" ? "مشرف النظام (Admin)" : "عضو (Member)";

  return (
    <section dir="rtl" className="profile-page">
      <div className="profile-container">
        <header className="profile-header">
          <h1>حسابي شخصي</h1>
          <p>معلومات الجلسة الحالية والاختصارات السريعة لحسابك.</p>
        </header>

        <div className="profile-card">
          <h2>بيانات الحساب</h2>

          <dl className="profile-details">
            <div className="profile-row">
              <dt>الاسم</dt>
              <dd>{user?.name || "غير محدد"}</dd>
            </div>

            <div className="profile-row">
              <dt>البريد الإلكتروني</dt>
              <dd className="profile-value-ltr" dir="ltr">
                {user?.email || "غير متوفر"}
              </dd>
            </div>

            <div className="profile-row">
              <dt>الدور</dt>
              <dd>{roleLabel}</dd>
            </div>

            {userId && (
              <div className="profile-row">
                <dt>معرّف المستخدم</dt>
                <dd className="profile-value-ltr" dir="ltr">
                  {userId}
                </dd>
              </div>
            )}

            <div className="profile-row">
              <dt>الطلبات المرتبطة بحسابك</dt>
              <dd>{ordersLoading ? "جارٍ الحساب..." : relatedOrdersCount}</dd>
            </div>
          </dl>

          <div className="profile-actions">
            <Link to="/orders" className="profile-btn profile-btn-secondary">
              عرض طلباتي
            </Link>
            <Link to="/orders/new" className="profile-btn profile-btn-primary">
              إنشاء طلب جديد
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="profile-btn profile-btn-danger"
            >
              {loggingOut ? "جارٍ تسجيل الخروج..." : "تسجيل الخروج"}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}