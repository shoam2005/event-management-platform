import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import SeatingMap, { buildSeatKey } from '../components/seatingMap/SeatingMap.jsx';
import CartSummary from '../components/seating/CartSummary.jsx';
import { MOCK_AREAS } from '../components/seatingMap/mockSeatingData.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useSeatHold } from '../hooks/useSeatHold.js';
import { fetchEventAvailability } from '../services/api.js';

export default function EventSeatingPage() {
  const { eventId: routeEventId } = useParams();
  const eventId = routeEventId || import.meta.env.VITE_DEV_EVENT_ID || '';
  const navigate = useNavigate();

  const { token, user, isAuthLoading } = useAuth();
  const currentUserId = String(user?._id || user?.id || user?.userId || '');

  const [availabilitySeats, setAvailabilitySeats] = useState([]);
  const [pricingTiers, setPricingTiers] = useState([]);
  const [isLoading, setIsLoading] = useState(() => Boolean(eventId));
  const [error, setError] = useState(null);

  const loadAvailability = useCallback(async () => {
    if (!eventId) {
      setIsLoading(false);
      return [];
    }

    setError(null);
    try {
      const data = await fetchEventAvailability(eventId);
      const seats = Array.isArray(data.seats) ? data.seats : [];
      setAvailabilitySeats(seats);
      setPricingTiers(Array.isArray(data.pricingTiers) ? data.pricingTiers : []);
      return seats;
    } catch (err) {
      setError(err.message || 'שגיאה בטעינת זמינות המושבים');
      return [];
    } finally {
      setIsLoading(false);
    }
  }, [eventId]);

  const {
    activeHolds,
    pendingKeys,
    remainingSeconds,
    notice,
    dismissNotice,
    syncHoldsFromAvailability,
    toggleSeatHold,
    releaseHold,
  } = useSeatHold({
    eventId,
    token,
    currentUserId,
    onRefreshAvailability: loadAvailability,
  });

  // טעינה ראשונית של זמינות המושבים לאירוע
  useEffect(() => {
    let active = true;

    if (!eventId) {
      setIsLoading(false);
      return undefined;
    }

    setIsLoading(true);
    (async () => {
      const seats = await loadAvailability();
      if (active && currentUserId) {
        syncHoldsFromAvailability(seats);
      }
    })();

    return () => {
      active = false;
    };
  }, [eventId, loadAvailability]); // eslint-disable-line react-hooks/exhaustive-deps

  // סנכרון נעילות של המשתמש הנוכחי אם AuthContext סיים לטעון את user אחרי ה-availability
  useEffect(() => {
    if (isAuthLoading || !currentUserId || !availabilitySeats.length) return;
    syncHoldsFromAvailability(availabilitySeats);
  }, [availabilitySeats, currentUserId, isAuthLoading, syncHoldsFromAvailability]);

  const seatMetaByKey = useMemo(() => {
    const map = {};
    for (const s of availabilitySeats) {
      const key = buildSeatKey(s.zoneName, s.rowNumber, s.seatNumber);
      map[key] = s;
    }
    return map;
  }, [availabilitySeats]);

  const occupiedSeats = useMemo(
    () => availabilitySeats.filter((s) => s.status === 'occupied'),
    [availabilitySeats]
  );

  const heldByOthersSeats = useMemo(
    () =>
      availabilitySeats.filter(
        (s) =>
          s.status === 'held' &&
          (!currentUserId || String(s.heldByCustomerId) !== currentUserId)
      ),
    [availabilitySeats, currentUserId]
  );

  const priceByZone = useMemo(() => {
    const map = new Map();
    for (const tier of pricingTiers) {
      if (tier?.zoneName) {
        map.set(String(tier.zoneName).trim(), Number(tier.price) || 0);
      }
    }
    return map;
  }, [pricingTiers]);

  const handleToggleSeat = useCallback(
    (seat) => {
      const zonePrice = priceByZone.get(String(seat.zoneName).trim()) ?? 0;
      toggleSeatHold(seat, zonePrice);
    },
    [priceByZone, toggleSeatHold]
  );

  const handleProceedToCheckout = () => {
    navigate(`/events/${eventId}/checkout`, {
      state: { eventId, holds: activeHolds, remainingSeconds },
    });
  };

  return (
    <section style={{ paddingBottom: 140 }}>
      <h1>מפת ישיבה לאירוע</h1>

      {!eventId && (
        <p role="alert">
          חסר מזהה אירוע בנתיב. היכנסי דרך <code>/events/:eventId/seating</code>.
        </p>
      )}

      {notice && (
        <div
          role="alert"
          style={{
            marginBottom: 12,
            padding: '10px 14px',
            background: '#fef2f2',
            border: '1px solid #fecaca',
            borderRadius: 8,
            display: 'flex',
            justifyContent: 'space-between',
          }}
        >
          <span>{notice}</span>
          <button type="button" onClick={dismissNotice}>
            סגור
          </button>
        </div>
      )}

      <SeatingMap
        areas={MOCK_AREAS}
        occupiedSeats={occupiedSeats}
        heldSeats={heldByOthersSeats}
        selectedSeats={activeHolds}
        seatMetaByKey={seatMetaByKey}
        pendingKeys={pendingKeys}
        onToggleSeat={handleToggleSeat}
        isLoading={isLoading}
        error={error}
      />

      <CartSummary
        holds={activeHolds}
        remainingSeconds={remainingSeconds}
        onRemoveHold={releaseHold}
        onProceedToCheckout={handleProceedToCheckout}
      />
    </section>
  );
}