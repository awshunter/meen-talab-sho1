import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { joinGroupOrder } from '../services/orderService';
import '../styles/admin.css';

export default function JoinOrderPage() {
  const { logout } = useAuth();
  const navigate = useNavigate();

  const [joinCode, setJoinCode] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const codeInputRef = useRef(null);

  useEffect(() => {
    codeInputRef.current?.focus();
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;

    const cleanedCode = joinCode.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(cleanedCode)) {
      setError('يرجى إدخال رمز انضمام صالح مكوّن من 6 أحرف أو أرقام.');
      codeInputRef.current?.focus();
      return;
    }

    setSubmitting(true);
    setError('');

    try {
      const data = await joinGroupOrder(cleanedCode);
      const orderId = data.id || data.order?.id;
      navigate(orderId ? `/orders/${orderId}` : '/orders', { replace: true });
    } catch (err) {
      if (err.status === 401) {
        await logout();
        navigate('/login', { replace: true });
        return;
      }

      if (err.status === 404 || err.code === 'INVALID_JOIN_CODE') {
        setError('رمز الانضمام غير صحيح، يرجى التأكد من الرمز والمحاولة مرة أخرى.');
      } else if (err.status === 409 || err.code === 'ORDER_NOT_OPEN') {
        setError('هذا الطلب مغلق حالياً ولا يقبل انضمام مشاركين جدد.');
      } else {
        setError(err.message || 'تعذّر الانضمام إلى الطلب');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="admin-page">
      <h1>الانضمام إلى طلب جماعي</h1>

      <section className="admin-card">
        <p className="admin-hint">
          أدخل رمز الانضمام المكوّن من 6 أحرف أو أرقام للانضمام إلى طلب زملائك.
        </p>

        {error && (
          <p role="alert" className="alert-error">
            {error}
          </p>
        )}

        <form onSubmit={handleSubmit} className="admin-form" noValidate>
          <div className="auth-field">
            <label htmlFor="join-code">رمز الانضمام</label>
            <input
              ref={codeInputRef}
              id="join-code"
              type="text"
              maxLength={6}
              placeholder="مثال: TEAM01"
              value={joinCode}
              onChange={(e) => {
                setJoinCode(e.target.value);
                if (error) setError('');
              }}
              disabled={submitting}
              style={{
                textTransform: 'uppercase',
                letterSpacing: '2px',
                fontWeight: 600,
              }}
            />
          </div>

          <div>
            <button type="submit" disabled={submitting}>
              {submitting ? 'جاري الانضمام...' : 'انضمام للطلب'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}