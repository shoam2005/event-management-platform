import { useCallback, useEffect, useMemo, useState } from 'react';
import { buildSeatKey } from '../components/seatingMap/SeatingMap.jsx';
import { createSeatHold, deleteSeatHold } from '../services/api.js';

export function useSeatHold({ eventId, token, currentUserId, onRefreshAvailability }) {
  const [holdsByKey, setHoldsByKey] = useState({});
  const [pendingKeys, setPendingKeys] = useState(() => new Set());
  const [notice, setNotice] = useState(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // ניקוי אוטומטי של נעילות שפג תוקפן בצד הלקוח
  useEffect(() => {
    setHoldsByKey((prev) => {
      let changed = false;
      const next = {};
      for (const [key, hold] of Object.entries(prev)) {
        const exp = new Date(hold.expiresAt).getTime();
        if (exp > now) {
          next[key] = hold;
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [now]);

  // סנכרון נעילות פעילות של המשתמש הנוכחי מתוך GET /api/events/:id/availability
  const syncHoldsFromAvailability = useCallback(
    (seats = []) => {
      if (!currentUserId) return;
      const next = {};
      const currentTime = Date.now();

      for (const s of seats) {
        if (
          s.status === 'held' &&
          s.holdId &&
          s.heldByCustomerId &&
          String(s.heldByCustomerId) === String(currentUserId) &&
          (!s.holdExpiresAt || new Date(s.holdExpiresAt).getTime() > currentTime)
        ) {
          const key = buildSeatKey(s.zoneName, s.rowNumber, s.seatNumber);
          next[key] = {
            key,
            holdId: String(s.holdId),
            seatId: String(s.seatId),
            zoneName: s.zoneName,
            rowNumber: s.rowNumber,
            seatNumber: s.seatNumber,
            isAccessible: Boolean(s.isAccessible),
            price: Number(s.price) || 0,
            expiresAt: s.holdExpiresAt,
          };
        }
      }

      setHoldsByKey((prev) => {
        // שומרים מחירים מקומיים אם כבר חושבו עבור אותו holdId
        const merged = { ...next };
        for (const [key, oldHold] of Object.entries(prev)) {
          if (merged[key] && !merged[key].price && oldHold.price) {
            merged[key] = { ...merged[key], price: oldHold.price };
          }
        }
        return merged;
      });
    },
    [currentUserId]
  );

  const activeHolds = useMemo(() => Object.values(holdsByKey), [holdsByKey]);

  const earliestExpiresAt = useMemo(() => {
    if (!activeHolds.length) return null;
    return activeHolds.reduce((min, h) => {
      const t = new Date(h.expiresAt).getTime();
      return Number.isFinite(t) && t < min ? t : min;
    }, Infinity);
  }, [activeHolds]);

  const remainingSeconds = useMemo(() => {
    if (!earliestExpiresAt || !Number.isFinite(earliestExpiresAt)) return 0;
    return Math.max(0, Math.floor((earliestExpiresAt - now) / 1000));
  }, [earliestExpiresAt, now]);

  const setPending = useCallback((key, isPending) => {
    setPendingKeys((prev) => {
      const next = new Set(prev);
      if (isPending) next.add(key);
      else next.delete(key);
      return next;
    });
  }, []);

  const releaseHold = useCallback(
    async (key) => {
      const existing = holdsByKey[key];
      if (!existing?.holdId) return;

      setPending(key, true);
      setNotice(null);
      try {
        await deleteSeatHold(existing.holdId, token);
        setHoldsByKey((prev) => {
          const next = { ...prev };
          delete next[key];
          return next;
        });
        await onRefreshAvailability?.();
      } catch (err) {
        if (err.status === 404) {
          setHoldsByKey((prev) => {
            const next = { ...prev };
            delete next[key];
            return next;
          });
          await onRefreshAvailability?.();
        } else {
          setNotice(err.message || 'לא ניתן לשחרר את הנעילה כרגע.');
        }
      } finally {
        setPending(key, false);
      }
    },
    [holdsByKey, onRefreshAvailability, setPending, token]
  );

  const toggleSeatHold = useCallback(
    async (seat, price = 0) => {
      const key = buildSeatKey(seat.zoneName, seat.rowNumber, seat.seatNumber);
      if (pendingKeys.has(key)) return;

      if (holdsByKey[key]) {
        await releaseHold(key);
        return;
      }

      if (!token) {
        setNotice('יש להתחבר לחשבון כדי לנעול מושבים.');
        return;
      }

      if (!seat.seatId) {
        setNotice('חסר מזהה מושב (seatId) מהשרת. רענני את המפה.');
        return;
      }

      setNotice(null);
      setPending(key, true);
      try {
        const data = await createSeatHold({ eventId, seatId: seat.seatId }, token);
        const hold = data.reservation || data.hold || data;
        const expiresAt =
          hold.expiresAt || new Date(Date.now() + 10 * 60 * 1000).toISOString();

        setHoldsByKey((prev) => ({
          ...prev,
          [key]: {
            key,
            holdId: String(hold._id || hold.id),
            seatId: String(seat.seatId),
            zoneName: seat.zoneName,
            rowNumber: seat.rowNumber,
            seatNumber: seat.seatNumber,
            isAccessible: Boolean(seat.isAccessible),
            price: Number(price) || 0,
            expiresAt,
          },
        }));

        await onRefreshAvailability?.();
      } catch (err) {
        if (err.status === 409) {
          setNotice('המושב כבר נעול או תפוס על ידי משתמש אחר. המפה עודכנה.');
          await onRefreshAvailability?.();
        } else {
          setNotice(err.message || 'לא ניתן לנעול את המושב כרגע.');
        }
      } finally {
        setPending(key, false);
      }
    },
    [eventId, holdsByKey, onRefreshAvailability, pendingKeys, releaseHold, setPending, token]
  );

  return {
    holdsByKey,
    activeHolds,
    pendingKeys,
    remainingSeconds,
    notice,
    dismissNotice: () => setNotice(null),
    syncHoldsFromAvailability,
    toggleSeatHold,
    releaseHold,
  };
}