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

// API 12: تعديل بيانات الطلب الجماعي (للمنظّم والحالة Open فقط)
export async function updateGroupOrder(orderId, payload) {
  return apiRequest(`/api/group-orders/${orderId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}