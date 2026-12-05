import { useEffect, useRef, useState } from 'react';

function formatRemaining(ms) {
  if (ms <= 0) return 'انتهت المهلة';

  const totalSeconds = Math.floor(ms / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const parts = [];
  if (days > 0) parts.push(`${days} يوم`);
  if (hours > 0 || days > 0) parts.push(`${hours} ساعة`);
  parts.push(`${minutes} دقيقة`);
  parts.push(`${seconds} ثانية`);

  return parts.join(' و ');
}

export function useOrderCountdown(order, onExpire) {
  const [now, setNow] = useState(() => Date.now());
  const expiredForKeyRef = useRef('');
  const onExpireRef = useRef(onExpire);

  useEffect(() => {
    onExpireRef.current = onExpire;
  }, [onExpire]);

  const closesAtMs = order?.closesAt ? new Date(order.closesAt).getTime() : NaN;
  const hasValidDeadline = !Number.isNaN(closesAtMs);
  const isOpenStatus = order?.status === 'Open';
  const remainingMs = hasValidDeadline ? Math.max(0, closesAtMs - now) : 0;
  const isDeadlinePassed = Boolean(hasValidDeadline && closesAtMs <= now);

  useEffect(() => {
    if (!order?.id || !hasValidDeadline || !isOpenStatus) {
      return undefined;
    }

    const cycleKey = `${order.id}:${order.closesAt}`;

    const checkAndTick = () => {
      const current = Date.now();
      setNow(current);

      if (closesAtMs <= current) {
        if (expiredForKeyRef.current !== cycleKey) {
          expiredForKeyRef.current = cycleKey;
          if (typeof onExpireRef.current === 'function') {
            onExpireRef.current();
          }
        }
        return true;
      }
      return false;
    };

    if (checkAndTick()) {
      return undefined;
    }

    const timerId = setInterval(() => {
      const done = checkAndTick();
      if (done) {
        clearInterval(timerId);
      }
    }, 1000);

    return () => {
      clearInterval(timerId);
    };
  }, [order?.id, order?.closesAt, closesAtMs, hasValidDeadline, isOpenStatus]);

  return {
    isDeadlinePassed,
    remainingText: hasValidDeadline ? formatRemaining(remainingMs) : '—',
  };
}