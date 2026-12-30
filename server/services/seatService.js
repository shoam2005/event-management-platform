import SeatReservation from '../models/SeatReservation.js'
import Seat from '../models/Seat.js'

export async function validateSeatReservations(
  { eventId, customerId, seatIds },
  session = null,
) {
  // שליפת נעילות תקפות של הלקוח
  const reservations = await SeatReservation.find({
    eventId,
    customerId,
    seatId: { $in: seatIds },
    expiresAt: { $gt: new Date() },
  }).session(session)

  const reservedSeatIds = new Set(
    reservations.map((reservation) =>
      String(reservation.seatId),
    ),
  )

  return seatIds.every((id) =>
    reservedSeatIds.has(String(id)),
  )
}

export async function updateSeatsAvailability(order, session) {
  // 1. בדיקה שכל המושבים עדיין פנויים
  const availableSeatsCount = await Seat.countDocuments({
    _id: { $in: order.seatIds },
    eventId: order.eventId,
    isActive: true,
  }).session(session)

  if (availableSeatsCount !== order.seatIds.length) {
    const error = new Error('Not all seats are available')
    error.statusCode = 409
    throw error
  }

  // 2. בדיקה שאין נעילות תקפות של לקוחות אחרים
  const otherCustomerReservation = await SeatReservation.exists({
    eventId: order.eventId,
    customerId: { $ne: order.customerId },
    seatId: { $in: order.seatIds },
    expiresAt: { $gt: new Date() },
  }).session(session)

  if (otherCustomerReservation) {
    const error = new Error('Some seats are reserved by another customer')
    error.statusCode = 409
    throw error
  }

  // 3. רק לאחר שכל הבדיקות עברו - סימון המושבים כתפוסים
  const seatsUpdate = await Seat.updateMany(
    {
      _id: { $in: order.seatIds },
      eventId: order.eventId,
      isActive: true,
    },
    {
      $set: { isActive: false },
    },
    { session },
  )

  // 4. וידוא שכל המושבים עודכנו בהצלחה
  if (seatsUpdate.modifiedCount !== order.seatIds.length) {
    const error = new Error('Could not update all seats')
    error.statusCode = 409
    throw error
  }
}