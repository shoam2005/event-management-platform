import SeatReservation from '../models/SeatReservation.js'
import Seat from '../models/Seat.js'

export async function validateSeatReservations({ eventId, customerId, seatIds }, session = null) {
  // שליפת נעילות המושבים שנמצאות בתוקף
  const reservations = await SeatReservation.find({
    eventId,
    customerId,
    seatId: { $in: seatIds },
    expiresAt: { $gt: new Date() },
  }).session(session)

  // יצירת רשימה של מזהי המושבים הנעולים
  const reservedSeatIds = new Set(reservations.map((reservation) => String(reservation.seatId)))

  // בדיקה שכל המושבים המבוקשים נעולים עבור הלקוח
  return seatIds.every((id) => reservedSeatIds.has(String(id)))
}

export async function updateSeatsAvailability(order, session) {
  // סימון המושבים שנרכשו כתפוסים
  const seatsUpdate = await Seat.updateMany(
    {
      _id: { $in: order.seatIds },
      eventId: order.eventId,
      isActive: true,
    },
    {
      $set: {
        isActive: false,
      },
    },
    { session },
  )

  // בדיקה שכל המושבים עודכנו
  if (seatsUpdate.matchedCount !== order.seatIds.length) {
    const error = new Error('Not all seats are available')
    error.statusCode = 409
    throw error
  }
}
