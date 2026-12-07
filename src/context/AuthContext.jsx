import React, { createContext, useState, useEffect, useCallback } from 'react';
import { loginUser, fetchCurrentUser, logoutUser } from '../services/authService';

export const AuthContext = createContext(null);

const TOKEN_KEY = 'meen_talab_sho_token';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY));
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [authError, setAuthError] = useState('');

  const verifySession = useCallback(async () => {
    const savedToken = sessionStorage.getItem(TOKEN_KEY);

    if (!savedToken) {
      setUser(null);
      setToken(null);
      setAuthError('');
      setIsCheckingAuth(false);
      return;
    }

    setIsCheckingAuth(true);
    setAuthError('');

    try {
      const data = await fetchCurrentUser(savedToken);
      const currentUser = data?.user || data?.data?.user || data;
      setUser(currentUser);
      setToken(savedToken);
    } catch (err) {
      const isUnauthorized =
        err?.status === 401 || err?.code === 'UNAUTHORIZED';

      if (isUnauthorized) {
        sessionStorage.removeItem(TOKEN_KEY);
        setUser(null);
        setToken(null);
        setAuthError('');
      } else {
        // مثل 503 أو خطأ شبكة مؤقت: نُبقي الجلسة ونعرض خطأ مع إمكانية إعادة المحاولة
        setToken(savedToken);
        setAuthError(
          err?.message || 'تعذّر التحقق من الجلسة مؤقتاً. حاول مرة أخرى.'
        );
      }
    } finally {
      setIsCheckingAuth(false);
    }
  }, []);

  useEffect(() => {
    verifySession();
  }, [verifySession]);

  const login = async (email, password) => {
    const data = await loginUser({ email, password });
    const receivedToken = data.token;
    const receivedUser = data.user;

    sessionStorage.setItem(TOKEN_KEY, receivedToken);
    setToken(receivedToken);
    setUser(receivedUser);
    setAuthError('');

    return receivedUser;
  };

  const logout = async () => {
    const currentToken = sessionStorage.getItem(TOKEN_KEY) || token;
    let logoutWarning = '';

    try {
      if (currentToken) {
        await logoutUser(currentToken);
      }
    } catch {
      logoutWarning =
        'تم تسجيل الخروج محلياً، لكن تعذّر إلغاء الجلسة على السيرفر.';
    } finally {
      sessionStorage.removeItem(TOKEN_KEY);
      setToken(null);
      setUser(null);
      setAuthError('');
    }

    return { logoutWarning };
  };

  const value = {
    user,
    token,
    isAuthenticated: Boolean(user && token),
    isCheckingAuth,
    authError,
    retryAuth: verifySession,
    login,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}