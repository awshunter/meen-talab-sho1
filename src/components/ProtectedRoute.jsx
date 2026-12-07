import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';

export default function ProtectedRoute() {
  const { user, token, isCheckingAuth, authError, retryAuth } = useAuth();
  const location = useLocation();

  if (isCheckingAuth) {
    return (
      <div className="admin-page">
        <section className="admin-card">
          <p>جاري التحقق من الجلسة...</p>
        </section>
      </div>
    );
  }

  if (authError && token) {
    return (
      <div className="admin-page">
        <section className="admin-card">
          <h1>تعذّر التحقق من الجلسة مؤقتاً</h1>
          <p role="alert" className="alert-error">
            {authError}
          </p>
          <div className="restaurant-actions">
            <button type="button" onClick={retryAuth}>
              إعادة المحاولة (Retry)
            </button>
          </div>
        </section>
      </div>
    );
  }

  if (!user || !token) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <Outlet />;
}