export async function createPurchase(req, res) {
  let session

  try {
    // 1. ולידציה של הנתונים
    const validation = validatePurchaseData(req.body, req.user?.userId)

    if (!validation.valid) {
      return res.status(validation.status).json({
        message: validation.message,
      })
    }

    const { customerId, eventId, seatIds } = validation.data

    // 2. בדיקת תוקף נעילות המושבים
    const areSeatsReserved = await validateSeatReservations({
      eventId,
      customerId,
      seatIds,
    })

    if (!areSeatsReserved) {
      return res.status(409).json({
        message: 'Seat reservations are invalid or expired',
      })
    }

    // 3. חישוב מחיר - בהמשך
  } catch (error) {
    console.error('Create purchase error:', error)

    return res.status(500).json({
      message: 'Error creating purchase',
    })
  }
}

export async function completePurchase(req, res) {
  try {
    // השלמת תהליך הרכישה
  } catch (error) {
    console.error('Complete purchase error:', error)

    return res.status(500).json({
      message: 'Error completing purchase',
    })
  }
}

// פונקציות עזר
function validatePurchaseData(body, customerId) {
  const { eventId, seatIds } = body ?? {}

  // 1. בדיקת משתמש מחובר
  if (!customerId) {
    return {
      valid: false,
      status: 401,
      message: 'Unauthorized',
    }
  }

  // 2. בדיקת שדות חובה
  if (!eventId || !Array.isArray(seatIds) || seatIds.length === 0) {
    return {
      valid: false,
      status: 400,
      message: 'Required fields are missing',
    }
  }

  // 3. בדיקת תקינות המזהים
  if (
    typeof eventId !== 'string' ||
    !mongoose.Types.ObjectId.isValid(eventId) ||
    !mongoose.Types.ObjectId.isValid(customerId) ||
    seatIds.some((id) => typeof id !== 'string' || !mongoose.Types.ObjectId.isValid(id))
  ) {
    return {
      valid: false,
      status: 400,
      message: 'Invalid ID format',
    }
  }

  // המרת מזהי המושבים לפורמט אחיד
  const normalizedSeatIds = seatIds.map((id) => String(new mongoose.Types.ObjectId(id)))

  // 4. בדיקת כפילויות
  if (new Set(normalizedSeatIds).size !== seatIds.length) {
    return {
      valid: false,
      status: 400,
      message: 'Duplicate seats',
    }
  }

  return {
    valid: true,
    data: {
      customerId,
      eventId,
      seatIds: normalizedSeatIds,
    },
  }
}

async function validateSeatReservations({ eventId, customerId, seatIds }, session = null) {
  const reservations = await SeatReservation.find({
    eventId,
    customerId,
    seatId: { $in: seatIds },
    expiresAt: { $gt: new Date() },
  }).session(session)

  const reservedSeatIds = new Set(reservations.map((reservation) => String(reservation.seatId)))

  return seatIds.every((id) => reservedSeatIds.has(String(id)))
}
