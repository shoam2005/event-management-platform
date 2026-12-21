import mongoose from 'mongoose'

const seatReservationSchema = new mongoose.Schema({
  eventId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Event',
    required: true,
  },
  seatId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Seat',
    required: true,
  },
  customerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
  expiresAt: {
    type: Date,
    required: true,
  },
})

seatReservationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })
seatReservationSchema.index({ eventId: 1, seatId: 1 }, { unique: true })

const SeatReservation = mongoose.model('SeatReservation', seatReservationSchema, 'seatReservations')

export default SeatReservation
