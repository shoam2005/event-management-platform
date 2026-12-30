import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useLocation } from 'react-router-dom'

import SeatingMap, { buildSeatKey } from '../components/seatingMap/SeatingMap.jsx'
import SelectedSeatsSummary from '../components/seating/SelectedSeatsSummary.jsx'
import { createSeatHold, fetchEventAvailability } from '../services/api.js'
import { useAuth } from '../context/AuthContext.jsx'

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

  const event = state?.event
  const previousSelectedSeats = state?.selectedSeats

  const { eventId: routeEventId } = useParams()

  const eventId = routeEventId || import.meta.env.VITE_DEV_EVENT_ID || ''

  const navigate = useNavigate()
  const { token, isAuthLoading, logout } = useAuth()

  const [areas, setAreas] = useState([])
  const [availabilitySeats, setAvailabilitySeats] = useState([])
  const [pricingTiers, setPricingTiers] = useState([])

  const [selectedSeats, setSelectedSeats] = useState([])

  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState(null)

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

  // בחירה או ביטול בחירה של מושב
  const handleToggleSeat = useCallback(
    (seat) => {
      if (!seat.seatId) return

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
    [priceByZone, seatMetaByKey],
  )

  // הסרת מושב מתוך סל הבחירה
  const handleRemoveSeat = (seatId) => {
    setSelectedSeats((prev) => prev.filter((seat) => seat.seatId !== seatId))
  }

  // נעילת המושבים ומעבר לסיכום ההזמנה
  const handleProceedToCheckout = async () => {
    if (!selectedSeats.length) return

    try {
      // המושבים שהמשתמש בחר
      const seatIds = selectedSeats.map((seat) => String(seat.seatId))

      const selectedIds = new Set(seatIds)

      // מושבים שהיו נעולים עבור המשתמש אך הוסרו מהבחירה
      const releaseSeatIds = availabilitySeats
        .filter((seat) => isOwnHold(seat) && !selectedIds.has(String(seat.seatId)))
        .map((seat) => String(seat.seatId))

      const result = await createSeatHold({ eventId, seatIds, releaseSeatIds }, token)

      navigate(`/events/${eventId}/checkout`, {
        state: {
          eventId,
          event,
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

      <SelectedSeatsSummary
        selectedSeats={selectedSeats}
        onRemoveSeat={handleRemoveSeat}
        onProceedToCheckout={handleProceedToCheckout}
      />
    </section>
  )
}
