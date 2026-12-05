import { apiRequest } from './apiClient';

// API 08: إنشاء طلب جماعي جديد
export async function createGroupOrder(payload) {
  return apiRequest('/api/group-orders', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// API 10: جلب تفاصيل طلب جماعي محدد
export async function fetchGroupOrderById(orderId, signal) {
  return apiRequest(`/api/group-orders/${orderId}`, { signal });
}

// API 11: الانضمام إلى طلب جماعي عبر الرمز
export async function joinGroupOrder(joinCode) {
  return apiRequest('/api/group-orders/join', {
    method: 'POST',
    body: JSON.stringify({ joinCode }),
  });
}

// API 09: جلب طلباتي مع الفلترة حسب الدور والحالة
export async function fetchMyOrders({ role = 'all', status = '' } = {}, signal) {
  const params = new URLSearchParams();
  if (role && role !== 'all') {
    params.set('role', role);
  }
  if (status) {
    params.set('status', status);
  }
  const query = params.toString();
  const path = query ? `/api/group-orders?${query}` : '/api/group-orders';
  return apiRequest(path, { signal });
}

// API 13: جلب قائمة المشاركين في طلب محدد
export async function fetchOrderMembers(orderId, signal) {
  return apiRequest(`/api/group-orders/${orderId}/members`, { signal });
}

// API 16: إضافة منتج إلى سلتي// API 14: جلب سلة المستخدم الحالية في طلب معيّن
export async function fetchMyCart(orderId, signal) {
  return apiRequest(`/api/group-orders/${orderId}/cart`, { signal });
}

// API 16: إضافة منتج إلى سلة المستخدم في طلب معيّن
export async function addCartItem(orderId, payload) {
  return apiRequest(`/api/group-orders/${orderId}/cart/items`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
// API 17: تعديل كمية أو ملاحظة عنصر في السلة عبر itemId
export async function updateCartItem(orderId, itemId, payload) {
  return apiRequest(`/api/group-orders/${orderId}/cart/items/${itemId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

// API 18: حذف عنصر من السلة عبر itemId
export async function deleteCartItem(orderId, itemId) {
  return apiRequest(`/api/group-orders/${orderId}/cart/items/${itemId}`, {
    method: 'DELETE',
  });
}

// API 12: تعديل بيانات الطلب الجماعي (للمنظّم والحالة Open فقط)
export async function updateGroupOrder(orderId, payload) {
  return apiRequest(`/api/group-orders/${orderId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

// API 14: مغادرة الطلب الجماعي (للمشارك غير المنظّم وفي حالة Open فقط)
// API 14: مغادرة الطلب الجماعي (يدعم المسار والـ Method المعرّف في المحاكاة)
export async function leaveGroupOrder(orderId) {
  const attempts = [
    { path: `/api/group-orders/${orderId}/leave`, method: 'DELETE' },
    { path: `/api/group-orders/${orderId}/members/me`, method: 'DELETE' },
    { path: `/api/group-orders/${orderId}/leave`, method: 'POST' },
  ];

  let lastError;
  for (const attempt of attempts) {
    try {
      return await apiRequest(attempt.path, { method: attempt.method });
    } catch (err) {
      lastError = err;
      const isUnsupportedRoute =
        err.status === 404 ||
        err.status === 405 ||
        (err.message && err.message.includes('المسار أو Method غير مدعوم'));
      if (!isUnsupportedRoute) {
        throw err;
      }
    }
  }
  throw lastError;
}

// API 19: إغلاق مبكر للطلب (تحويل الحالة من Open إلى Locked)
export async function lockGroupOrder(orderId) {
  return apiRequest(`/api/group-orders/${orderId}/lock`, {
    method: 'POST',
  });
}

// API 20: إعادة فتح طلب مغلق (تحويل الحالة من Locked إلى Open مع مواعيد جديدة)
export async function reopenGroupOrder(orderId, payload) {
  return apiRequest(`/api/group-orders/${orderId}/reopen`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// API 21: جلب ملخص الطلب للمنظّم (تجميع المنتجات + حسابات المشاركين)
export async function fetchOrderSummary(orderId, signal) {
  return apiRequest(`/api/group-orders/${orderId}/summary`, { signal });
}

// API 23: تأكيد الطلب من حالة Locked إلى Confirmed
export async function confirmGroupOrder(orderId) {
  return apiRequest(`/api/group-orders/${orderId}/confirm`, {
    method: 'POST',
  });
}

// API 24: جلب الحساب الشخصي للمستخدم في الطلب
// API 24: جلب الحساب الشخصي للمستخدم في الطلب
export async function fetchMyOrderBill(orderId, signal) {
  return apiRequest(`/api/group-orders/${orderId}/bill`, { signal });
}
// API 22: تحديث حالة الطلب للمنظّم (Out for Delivery / Delivered / Cancelled)
export async function updateGroupOrderStatus(orderId, status) {
  const slugMap = {
    'Out for Delivery': 'out-for-delivery',
    Delivered: 'deliver',
    Cancelled: 'cancel',
  };
  const actionSlug = slugMap[status];

  const attempts = [
    {
      path: `/api/group-orders/${orderId}/status`,
      options: { method: 'PATCH', body: JSON.stringify({ status }) },
    },
    {
      path: `/api/group-orders/${orderId}/status`,
      options: { method: 'POST', body: JSON.stringify({ status }) },
    },
    ...(actionSlug
      ? [
          {
            path: `/api/group-orders/${orderId}/${actionSlug}`,
            options: { method: 'POST' },
          },
        ]
      : []),
  ];

  let lastError;
  for (const attempt of attempts) {
    try {
      return await apiRequest(attempt.path, attempt.options);
    } catch (err) {
      lastError = err;
      const isRouteMismatch =
        err.status === 404 ||
        err.status === 405 ||
        (err.message && err.message.includes('المسار أو Method غير مدعوم'));
      if (!isRouteMismatch) throw err;
    }
  }
  throw lastError;
}

// API 25: تسجيل أو تصحيح الدفع اليدوي لمشارك بعد Confirmed
export async function updateMemberPaymentStatus(orderId, memberUserId, paid) {
  return apiRequest(`/api/group-orders/${orderId}/members/${memberUserId}/payment`, {
    method: 'PATCH',
    body: JSON.stringify({ paid: Boolean(paid) }),
  });
}