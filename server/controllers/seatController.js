import mongoose from 'mongoose'
import Seat from '../models/Seat.js'
import SeatReservation from '../models/SeatReservation.js'
import Event from '../models/Event.js'
import { buildViewableEventFilter } from '../utils/eventLifecycle.js'

export async function getEventAvailability(req, res) {
  try {
    const eventId = req.params.id

    if (!mongoose.Types.ObjectId.isValid(eventId)) {
      return res.status(400).json({
        message: 'Invalid ID format',
      })
    }

    // אותם כללי צפייה כמו בפרטי האירוע. אירוע שאסור לצפות בו (למשל טיוטה
    // או אירוע שממתין לאישור, ללקוח) מחזיר 404, כדי לא לחשוף שהוא קיים
    const viewable = await Event.exists(
      buildViewableEventFilter(eventId, req.user),
    )

    if (!viewable) {
      return res.status(404).json({
        message: 'Event not found',
      })
    }

    const seats = await Seat.find({
      eventId,
      isActive: true,
    })

    const reservations = await SeatReservation.find({
      eventId,
      expiresAt: { $gt: new Date() },
    })

    const reservedSeatIds = reservations.map((reservation) =>
      reservation.seatId.toString(),
    )

    const availableSeats = seats.filter(
      (seat) => !reservedSeatIds.includes(seat._id.toString()),
    )

    return res.status(200).json({
      eventId,
      availableSeats,
    })
  } catch (error) {
    console.error(error)

    return res.status(500).json({
      message: 'Server error',
    })
  }
}