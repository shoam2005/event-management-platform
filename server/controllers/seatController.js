import mongoose from 'mongoose'
import Seat from '../models/Seat.js'
import SeatReservation from '../models/SeatReservation.js'

export async function getEventAvailability(req, res) {
  try {
    const eventId = req.params.id

    if (!mongoose.Types.ObjectId.isValid(eventId)) {
      return res.status(400).json({
        message: 'Invalid ID format',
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