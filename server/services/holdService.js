import SeatReservation from '../models/SeatReservation.js'

export async function deleteHold({ eventId, customerId, seatIds }, session = null) {
  // מחיקת נעילות המושבים של הלקוח
  return await SeatReservation.deleteMany({
    seatId: { $in: seatIds },
    eventId,
    customerId,
  }).session(session)
}
