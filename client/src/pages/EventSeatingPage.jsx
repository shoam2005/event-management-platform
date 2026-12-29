import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useLocation } from 'react-router-dom'

import SeatingMap, { buildSeatKey } from '../components/seatingMap/SeatingMap.jsx'
import SelectedSeatsSummary from '../components/seating/SelectedSeatsSummary.jsx'
import SalesNotice from '../components/events/SalesNotice.jsx'
import { createSeatHold, fetchEventAvailability, fetchEventById } from '../services/api.js'
import { useAuth } from '../context/AuthContext.jsx'
import { getSalesNotice } from '../utils/eventStatus.js'

export default function EventSeatingPage() {
  const { state } = useLocation()
  const { eventId: routeEventId } = useParams()

  const eventId = routeEventId || import.meta.env.VITE_DEV_EVENT_ID || ''

  const navigate = useNavigate()
  const { token, isAuthLoading, logout } = useAuth()

  // נתוני האירוע: מהעמוד הקודם (state), או מהשרת בכניסה ישירה לכתובת
  const [loadedEvent, setLoadedEvent] = useState(null)
  const event =
    state?.event ||
    (loadedEvent && String(loadedEvent._id) === String(eventId) ? loadedEvent : null)

  useEffect(() => {
    if (state?.event || !eventId || isAuthLoading || !token) {
      return
    }

    let ignore = false

    fetchEventById(eventId, token)
      .then((data) => {
        if (!ignore) {
          setLoadedEvent(data.event || null)
        }
      })
      // שגיאה כאן לא חוסמת: מפת הישיבה מציגה את שגיאת הטעינה שלה,
      // והמעבר ל-Checkout מנסה לטעון את האירוע שוב
      .catch(() => {})

    return () => {
      ignore = true
    }
  }, [state?.event, eventId, isAuthLoading, token])

  const [areas, setAreas] = useState([])
  const [availabilitySeats, setAvailabilitySeats] = useState([])
  const [pricingTiers, setPricingTiers] = useState([])

  // מצב המכירה ומצב הפרסום מהשרת (salesStatus מחושב בשעון ישראל)
  const [salesStatus, setSalesStatus] = useState(null);
  const [publicationStatus, setPublicationStatus] = useState(null);

  // המושבים שהמשתמש בחר — בצד הלקוח בלבד
  const [selectedSeats, setSelectedSeats] = useState([])

  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState(null)

  // טעינת מבנה האולם וזמינות המושבים
  const loadAvailability = useCallback(async () => {
    if (isAuthLoading || !token) return

    if (!eventId) {
      setError('חסר מזהה אירוע')
      setIsLoading(false)
      return
    }

    setError(null)

    try {
      const data = await fetchEventAvailability(eventId, token)

      setAreas(data.areas || [])
      setAvailabilitySeats(data.seats || [])
      setPricingTiers(data.pricingTiers || [])
      setSalesStatus(data.salesStatus || null)
      setPublicationStatus(data.publicationStatus || null)
    } catch (err) {
      if (err.status === 401) {
        logout()
        return
      }

      setError(err.message || 'שגיאה בטעינת מפת הישיבה')
    } finally {
      setIsLoading(false)
    }
  }, [eventId, token, isAuthLoading, logout])

  // טעינה ראשונית ואיפוס הבחירה במעבר לאירוע אחר
  useEffect(() => {
    if (isAuthLoading || !token) return

    setSelectedSeats([])
    setIsLoading(true)
    loadAvailability()
  }, [loadAvailability, isAuthLoading, token])

  // מיפוי נתוני המושבים לפי מפתח ייחודי
  const seatMetaByKey = useMemo(() => {
    const map = {}

    for (const seat of availabilitySeats) {
      const key = buildSeatKey(seat.zoneName, seat.rowNumber, seat.seatNumber)

      map[key] = seat
    }

    return map
  }, [availabilitySeats])

  // מושבים תפוסים
  const occupiedSeats = useMemo(
    () => availabilitySeats.filter((seat) => seat.status === 'occupied'),
    [availabilitySeats],
  )

  // מושבים שנעולים זמנית בשרת
  const heldSeats = useMemo(
    () => availabilitySeats.filter((seat) => seat.status === 'held'),
    [availabilitySeats],
  )

  // חילוץ אות האזור מתוך השם
  const getZoneCode = (name) => {
    const normalizedName = String(name ?? '')
      .trim()
      .toUpperCase()

    if (/^[A-E]$/.test(normalizedName)) {
      return normalizedName
    }

    return normalizedName.match(/\bZONE\s*([A-E])\b/)?.[1]
  }

  // מיפוי מחירים לפי אות האזור
  const priceByZone = useMemo(() => {
    const map = new Map()

    for (const tier of pricingTiers) {
      const zoneName = tier.areaId?.name || tier.zoneName || tier.area

      const zoneCode = getZoneCode(zoneName)
      const price = Number(tier.price)

      if (
        zoneCode &&
        tier.price != null &&
        tier.price !== '' &&
        Number.isFinite(price) &&
        price >= 0
      ) {
        map.set(zoneCode, price)
      }
    }

    return map
  }, [pricingTiers])

  // בחירת מושבים ומעבר לסיכום ההזמנה – רק כשהאירוע פתוח למכירה.
  // השרת חוסם בנפרד גם יצירת שריון לאירוע שאינו פתוח (requireEventOpenForSales)
  const isOpenForSales = salesStatus === 'open';
  const salesNotice = getSalesNotice(salesStatus, publicationStatus);

  // במכירה מושהית ובתצוגה מקדימה המפה מוצגת לצפייה בלבד.
  // באירוע שבוטל או שהמכירה שלו הסתיימה – מוצגת רק ההודעה
  const showMap =
    !salesNotice || salesNotice.kind === 'paused' || salesNotice.kind === 'unpublished';

  // בחירה או ביטול בחירה של מושב
  const handleToggleSeat = useCallback(
    (seat) => {
      if (!isOpenForSales || !seat.seatId) return

      const key = buildSeatKey(seat.zoneName, seat.rowNumber, seat.seatNumber)

      const meta = seatMetaByKey[key]

      setSelectedSeats((prev) => {
        const alreadySelected = prev.some((s) => s.seatId === seat.seatId)

        // אם המושב כבר נבחר — הסרה מהרשימה
        if (alreadySelected) {
          return prev.filter((s) => s.seatId !== seat.seatId)
        }

        // מניעת בחירה במושב שאינו פנוי
        if (!meta || meta.status !== 'available') {
          return prev
        }

        // הוספת המושב לרשימה המקומית
        return [
          ...prev,
          {
            key,
            seatId: seat.seatId,
            zoneName: seat.zoneName,
            rowNumber: seat.rowNumber,
            seatNumber: seat.seatNumber,
            isAccessible: seat.isAccessible,
            price: priceByZone.get(getZoneCode(seat.zoneName)) ?? null,
          },
        ]
      })
    },
    [isOpenForSales, priceByZone, seatMetaByKey],
  )

  // הסרת מושב מתוך סל הבחירה
  const handleRemoveSeat = (seatId) => {
    setSelectedSeats((prev) => prev.filter((seat) => seat.seatId !== seatId))
  }

  // נעילת המושבים ומעבר לסיכום ההזמנה – רק כשהאירוע פתוח למכירה
  const handleProceedToCheckout = async () => {
    if (!isOpenForSales || !selectedSeats.length) return

    try {
      const seatIds = selectedSeats.map((seat) => seat.seatId)

      const result = await createSeatHold({ eventId, seatIds }, token)

      // סיכום ההזמנה צריך את נתוני האירוע. אם עוד לא נטענו – טוענים עכשיו
      const eventData = event || (await fetchEventById(eventId, token)).event

      navigate(`/events/${eventId}/checkout`, {
        state: {
          eventId,
          event: eventData,
          selectedSeats,
          reservations: result.reservations,
        },
      })
    } catch (err) {
      await loadAvailability()
      setError(err.message || 'שגיאה בנעילת המושבים')
    }
  }

  return (
    <section style={{ paddingBottom: 180 }}>
      {/* הודעה כשהאירוע אינו פתוח למכירה (מושהה, בוטל, הסתיים או טרם פורסם) */}
      {!isLoading && !error && (
        <SalesNotice
          salesStatus={salesStatus}
          publicationStatus={publicationStatus}
        />
      )}

      {(isLoading || error || showMap) && (
        <SeatingMap
          areas={areas}
          priceByZone={priceByZone}
          occupiedSeats={occupiedSeats}
          heldSeats={heldSeats}
          selectedSeats={selectedSeats}
          seatMetaByKey={seatMetaByKey}
          onToggleSeat={handleToggleSeat}
          isLoading={isLoading}
          error={error}
        />
      )}

      {/* סיכום הבחירה והמעבר לסיכום ההזמנה – רק כשהאירוע פתוח למכירה */}
      {isOpenForSales && (
        <SelectedSeatsSummary
          selectedSeats={selectedSeats}
          onRemoveSeat={handleRemoveSeat}
          onProceedToCheckout={handleProceedToCheckout}
        />
      )}
    </section>
  )
}
