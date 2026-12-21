import mongoose from 'mongoose'
import Seat from '../models/Seat.js'
import SeatReservation from '../models/seatReservation.js'

export async function createHold(req, res) {
  try {
    const { eventId, seatId, customerId } = req.body

    if (!eventId || !seatId || !customerId) {
      return res.status(400).json({
        message: 'All fields are required',
      })
    }

    if (
      !mongoose.Types.ObjectId.isValid(eventId) ||
      !mongoose.Types.ObjectId.isValid(seatId) ||
      !mongoose.Types.ObjectId.isValid(customerId)
    ) {
      return res.status(400).json({
        message: 'Invalid ID format',
      })
    }

    const seat = await Seat.findOne({
      _id: seatId,
      eventId: eventId,
    })

    if (!seat) {
      return res.status(404).json({
        message: 'Seat not found',
      })
    }

    if (!seat.isActive) {
      return res.status(409).json({
        message: 'This seat is not available',
      })
    }

    await SeatReservation.deleteMany({
      seatId: seatId,
      expiresAt: { $lte: new Date() },
    })

    const existingReservation = await SeatReservation.findOne({
      seatId: seatId,
      expiresAt: { $gt: new Date() },
    })

    if (existingReservation) {
      return res.status(409).json({
        message: 'This seat is already reserved',
      })
    }

    const expiresAt = new Date(Date.now() + 10 * 60 * 1000)

    const reservation = await SeatReservation.create({
      eventId,
      seatId,
      customerId,
      expiresAt,
    })

    return res.status(201).json({
      message: 'Seat reserved successfully',
      reservation,
    })
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: 'This seat is already reserved',
      })
    }

    console.error(error)

    return res.status(500).json({
      message: 'Server error',
    })
  }
}

export async function deleteHold(req, res) {
  try {
    const { seatId, eventId, customerId } = req.body

    if (!seatId || !eventId || !customerId) {
      return res.status(400).json({
        message: 'All fields are required',
      })
    }

     if (
      !mongoose.Types.ObjectId.isValid(eventId) ||
      !mongoose.Types.ObjectId.isValid(seatId) ||
      !mongoose.Types.ObjectId.isValid(customerId)
    ) {
      return res.status(400).json({
        message: 'Invalid ID format',
      })
    }

    const reservation = await SeatReservation.findOne({
      seatId,
      eventId,
      customerId,
    })

    if (!reservation) {
      return res.status(404).json({
        message: 'The seat does not exist or is not locked by this customer',
      })
    }

    await SeatReservation.deleteOne({
      _id: reservation._id,
    })

    return res.status(200).json({
      message: 'Seat hold cancelled successfully',
    })
  } catch (error) {
    console.error(error)

    return res.status(500).json({
      message: 'Server error',
    })
  }
}
