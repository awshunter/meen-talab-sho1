const TOKEN_KEY = 'meen_talab_sho_token';

export async function apiRequest(url, options = {}) {
  const token = sessionStorage.getItem(TOKEN_KEY);

  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };

  const response = await fetch(url, { ...options, headers });
  const rawText = await response.text().catch(() => '');

  let result = {};
  if (rawText) {
    try {
      result = JSON.parse(rawText);
    } catch {
      result = {};
    }
  }

  if (!response.ok) {
    const apiMessage =
      result?.error?.message ||
      (typeof result?.error === 'string' ? result.error : '') ||
      result?.message ||
      (response.status === 503
        ? 'الخدمة غير متاحة مؤقتاً (503). يُرجى إعادة المحاولة.'
        : `حدث خطأ في الطلب (${response.status})`);

    const error = new Error(apiMessage);
    error.status = response.status;
    error.code = result?.error?.code || result?.code;
    error.fields = result?.error?.fields || result?.fields;
    throw error;
  }

  return result.data ?? result;
}