import { useCallback, useEffect, useMemo, useState, useRef } from 'react'
import { useNavigate, useParams, useLocation } from 'react-router-dom'

import SeatingMap, { buildSeatKey } from '../components/seatingMap/SeatingMap.jsx'
import SelectedSeatsSummary from '../components/seating/SelectedSeatsSummary.jsx'
import SalesNotice from '../components/events/SalesNotice.jsx'

import { createSeatHold, fetchEventAvailability, fetchEventById } from '../services/api.js'

import { useAuth } from '../context/AuthContext.jsx'
import { getSalesNotice } from '../utils/eventStatus.js'

// חילוץ אות האזור מתוך השם
function getZoneCode(name) {
  const normalizedName = String(name ?? '')
    .trim()
    .toUpperCase()

  if (/^[A-E]$/.test(normalizedName)) {
    return normalizedName
  }

  return normalizedName.match(/\bZONE\s*([A-E])\b/)?.[1]
}

// מיפוי מחירים לפי אות האזור
function buildPriceByZone(pricingTiers) {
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
}

// בדיקה האם המושב נעול עבור המשתמש הנוכחי
function isOwnHold(seat) {
  return seat.status === 'held' && seat.isHeldByMe === true
}

// בדיקה האם המשתמש יכול לבחור את המושב
function canSelectSeat(seat) {
  return seat.status === 'available' || isOwnHold(seat)
}

// יצירת אובייקט של מושב נבחר
function buildSelectedSeat(seat, priceByZone) {
  return {
    key: buildSeatKey(seat.zoneName, seat.rowNumber, seat.seatNumber),
    seatId: seat.seatId,
    zoneName: seat.zoneName,
    rowNumber: seat.rowNumber,
    seatNumber: seat.seatNumber,
    isAccessible: seat.isAccessible,
    price: priceByZone.get(getZoneCode(seat.zoneName)) ?? null,
  }
}

export default function EventSeatingPage() {
  const { state } = useLocation()

  const previousSelectedSeats = state?.selectedSeats

  const { eventId: routeEventId } = useParams()

  const eventId = routeEventId || import.meta.env.VITE_DEV_EVENT_ID || ''

  const navigate = useNavigate()
  const { token, isAuthLoading, logout } = useAuth()

  // נתוני האירוע מהעמוד הקודם או מהשרת בכניסה ישירה
  const [loadedEvent, setLoadedEvent] = useState(null)

  const event =
    state?.event ||
    (loadedEvent && String(loadedEvent._id) === String(eventId) ? loadedEvent : null)

  // טעינת פרטי האירוע במקרה שלא התקבלו ב-state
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
      // במקרה הצורך, המעבר לסיכום ההזמנה ינסה לטעון שוב
      .catch(() => {})

    return () => {
      ignore = true
    }
  }, [state?.event, eventId, isAuthLoading, token])

  const [areas, setAreas] = useState([])
  const [availabilitySeats, setAvailabilitySeats] = useState([])
  const [pricingTiers, setPricingTiers] = useState([])

  // מצב המכירה ומצב הפרסום מהשרת
  const [salesStatus, setSalesStatus] = useState(null)
  const [publicationStatus, setPublicationStatus] = useState(null)

  // המושבים שהמשתמש בחר
  const [selectedSeats, setSelectedSeats] = useState([])

  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState(null)

  // מצב הטעינה במעבר לסיכום ההזמנה
  const [isProceeding, setIsProceeding] = useState(false)

  // מניעת הפעלה כפולה של נעילת המושבים
  const proceedingRef = useRef(false)

  // טעינת מבנה האולם וזמינות המושבים
  const loadAvailability = useCallback(
    async (restoreSelection = false) => {
      if (isAuthLoading || !token) return

      if (!eventId) {
        setError('חסר מזהה אירוע')
        setIsLoading(false)
        return
      }

      setError(null)

      try {
        const data = await fetchEventAvailability(eventId, token)

        const seats = data.seats || []
        const tiers = data.pricingTiers || []
        const prices = buildPriceByZone(tiers)

        setAreas(data.areas || [])
        setAvailabilitySeats(seats)
        setPricingTiers(tiers)

        // עדכון מצב המכירה ומצב הפרסום
        setSalesStatus(data.salesStatus || null)
        setPublicationStatus(data.publicationStatus || null)

        // שחזור הבחירה בהתאם לזמינות העדכנית מהשרת
        setSelectedSeats((prev) => {
          let wantedSeatIds

          if (restoreSelection) {
            if (Array.isArray(previousSelectedSeats)) {
              // חזרה מסיכום ההזמנה עם הבחירה הקודמת
              wantedSeatIds = new Set(previousSelectedSeats.map((seat) => String(seat.seatId)))
            } else {
              // כניסה חדשה - הצגת הנעילות של המשתמש
              wantedSeatIds = new Set(seats.filter(isOwnHold).map((seat) => String(seat.seatId)))
            }
          } else {
            // שמירת הבחירה המקומית בעדכון זמינות
            wantedSeatIds = new Set(prev.map((seat) => String(seat.seatId)))
          }

          return seats
            .filter((seat) => wantedSeatIds.has(String(seat.seatId)) && canSelectSeat(seat))
            .map((seat) => buildSelectedSeat(seat, prices))
        })
      } catch (err) {
        if (err.status === 401) {
          logout()
          return
        }

        setError(err.message || 'שגיאה בטעינת מפת הישיבה')
      } finally {
        setIsLoading(false)
      }
    },
    [eventId, token, isAuthLoading, logout, previousSelectedSeats],
  )

  // טעינה ראשונית ושחזור הבחירה
  useEffect(() => {
    if (isAuthLoading || !token) return

    setSelectedSeats([])
    setIsLoading(true)
    loadAvailability(true)
  }, [loadAvailability, isAuthLoading, token])

  // מיפוי נתוני המושבים
  const seatMetaByKey = useMemo(() => {
    const map = {}

    for (const seat of availabilitySeats) {
      const key = buildSeatKey(seat.zoneName, seat.rowNumber, seat.seatNumber)

      // נעילות של המשתמש זמינות לבחירה עבורו
      map[key] = {
        ...seat,
        status: isOwnHold(seat) ? 'available' : seat.status,
      }
    }

    return map
  }, [availabilitySeats])

  // מושבים תפוסים
  const occupiedSeats = useMemo(
    () => availabilitySeats.filter((seat) => seat.status === 'occupied'),
    [availabilitySeats],
  )

  // הצגת נעילות של משתמשים אחרים בלבד
  const heldSeats = useMemo(
    () => availabilitySeats.filter((seat) => seat.status === 'held' && !isOwnHold(seat)),
    [availabilitySeats],
  )

  // מחירים לפי אזורים
  const priceByZone = useMemo(() => buildPriceByZone(pricingTiers), [pricingTiers])

  // בחירת מושבים רק כשהאירוע פתוח למכירה
  const isOpenForSales = salesStatus === 'open'

  const salesNotice = getSalesNotice(salesStatus, publicationStatus)

  // באירוע מושהה או שטרם פורסם, המפה מוצגת לצפייה בלבד
  // באירוע שבוטל או שהמכירה שלו הסתיימה, מוצגת רק ההודעה
  const showMap =
    !salesNotice || salesNotice.kind === 'paused' || salesNotice.kind === 'unpublished'

  // בחירה או ביטול בחירה של מושב
  const handleToggleSeat = useCallback(
    (seat) => {
      // מניעת שינוי הבחירה בזמן נעילת המושבים
      if (proceedingRef.current) return

      if (!isOpenForSales || !seat.seatId) return

      const key = buildSeatKey(seat.zoneName, seat.rowNumber, seat.seatNumber)

      const meta = seatMetaByKey[key]

      setSelectedSeats((prev) => {
        const alreadySelected = prev.some((s) => s.seatId === seat.seatId)

        // הסרת מושב מהבחירה המקומית בלבד
        if (alreadySelected) {
          return prev.filter((s) => s.seatId !== seat.seatId)
        }

        // מניעת בחירת מושב שאינו זמין
        if (!meta || meta.status !== 'available') {
          return prev
        }

        return [...prev, buildSelectedSeat(meta, priceByZone)]
      })
    },
    [isOpenForSales, priceByZone, seatMetaByKey],
  )

  // הסרת מושב מתוך סל הבחירה
  const handleRemoveSeat = (seatId) => {
    // מניעת הסרת מושב בזמן נעילת המושבים
    if (proceedingRef.current) return

    setSelectedSeats((prev) => prev.filter((seat) => seat.seatId !== seatId))
  }

  // נעילת המושבים ומעבר לסיכום ההזמנה
  const handleProceedToCheckout = async () => {
    if (!isOpenForSales || !selectedSeats.length || proceedingRef.current) {
      return
    }

    // הפעלת מצב טעינה ומניעת לחיצות כפולות
    proceedingRef.current = true
    setIsProceeding(true)

    try {
      // המושבים שהמשתמש בחר
      const seatIds = selectedSeats.map((seat) => String(seat.seatId))

      const selectedIds = new Set(seatIds)

      // מושבים שהיו נעולים עבור המשתמש והוסרו מהבחירה
      const releaseSeatIds = availabilitySeats
        .filter((seat) => isOwnHold(seat) && !selectedIds.has(String(seat.seatId)))
        .map((seat) => String(seat.seatId))

      // נעילת המושבים הנבחרים ושחרור המושבים שהוסרו
      const result = await createSeatHold({ eventId, seatIds, releaseSeatIds }, token)

      // טעינת פרטי האירוע אם עדיין לא התקבלו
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
    } finally {
      // סיום מצב הטעינה
      proceedingRef.current = false
      setIsProceeding(false)
    }
  }

  return (
    <section style={{ paddingBottom: 180 }}>
      {/* הודעה כאשר האירוע אינו פתוח למכירה */}
      {!isLoading && !error && (
        <SalesNotice salesStatus={salesStatus} publicationStatus={publicationStatus} />
      )}

      {/* הצגת מפת הישיבה בהתאם למצב האירוע */}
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

      {/* סיכום הבחירה רק כשהאירוע פתוח למכירה */}
      {isOpenForSales && (
        <SelectedSeatsSummary
          selectedSeats={selectedSeats}
          onRemoveSeat={handleRemoveSeat}
          onProceedToCheckout={handleProceedToCheckout}
          isProceeding={isProceeding}
        />
      )}
    </section>
  )
}
