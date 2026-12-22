import mongoose from "mongoose"
import SeatReservation from "../models/seatReservation.js"
import Seat from "../models/Seat.js"


export async function createHold(req, res) {
  let session

  try {
    const { eventId, customerId, seatIds } = req.body

    // בדיקת תקינות נתונים
    if (
      !eventId ||
      !customerId ||
      !Array.isArray(seatIds) ||
      seatIds.length === 0
    ) {
      return res.status(400).json({
        message: 'All fields are required',
      })
    }

    if (
      !mongoose.Types.ObjectId.isValid(eventId) ||
      !mongoose.Types.ObjectId.isValid(customerId) ||
      seatIds.some((id) => !mongoose.Types.ObjectId.isValid(id))
    ) {
      return res.status(400).json({
        message: 'Invalid ID format',
      })
    }

    // בדיקה שלא נבחר אותו מושב פעמיים
    if (new Set(seatIds).size !== seatIds.length) {
      return res.status(400).json({
        message: 'Duplicate seat IDs are not allowed',
      })
    }

    const expiresAt = new Date(Date.now() + 10 * 60 * 1000)
    const now = new Date()

    session = await mongoose.startSession()

    let reservations

    // התחלת הטרנזקציה
    await session.withTransaction(async () => {
      // מציאת המושבים שהלקוח בחר
      const seats = await Seat.find({
        _id: { $in: seatIds },
        eventId,
        isActive: true,
      }).session(session)

      // בדיקה שכל המושבים קיימים ושייכים לאירוע
      if (seats.length !== seatIds.length) {
        const foundIds = new Set(seats.map((seat) => seat._id.toString()))
        const unavailableSeatIds = seatIds.filter(
          (id) => !foundIds.has(id),
        )

        const error = new Error('Some seats are not available')
        error.status = 409
        error.unavailableSeatIds = unavailableSeatIds
        throw error
      }

      // מחיקת נעילות שפג תוקפן עבור המושבים שנבחרו
      await SeatReservation.deleteMany(
        {
          eventId,
          seatId: { $in: seatIds },
          expiresAt: { $lte: now },
        },
        { session },
      )

      // מציאת נעילות קיימות עבור המושבים שנבחרו
      const existingReservations = await SeatReservation.find({
        eventId,
        seatId: { $in: seatIds },
        expiresAt: { $gt: now },
      }).session(session)

      // בדיקה האם יש מושבים שנעולים על ידי לקוח אחר
      const otherCustomerReservations = existingReservations.filter(
        (reservation) =>
          reservation.customerId.toString() !== customerId,
      )

      if (otherCustomerReservations.length > 0) {
        const unavailableSeatIds = otherCustomerReservations.map(
          (reservation) => reservation.seatId.toString(),
        )

        const error = new Error('Some seats are already reserved')
        error.status = 409
        error.unavailableSeatIds = unavailableSeatIds
        throw error
      }

      // זיהוי המושבים שכבר נעולים על ידי הלקוח הנוכחי
      const existingSeatIds = new Set(
        existingReservations.map((reservation) =>
          reservation.seatId.toString(),
        ),
      )

      // הארכת התוקף של הנעילות הקיימות של הלקוח
      await SeatReservation.updateMany(
        {
          eventId,
          customerId,
          seatId: { $in: seatIds },
          expiresAt: { $gt: now },
        },
        {
          $set: { expiresAt },
        },
        { session },
      )

      // מציאת המושבים החדשים שעדיין אין להם נעילה
      const newSeatIds = seatIds.filter(
        (seatId) => !existingSeatIds.has(seatId),
      )

      // יצירת נעילות רק למושבים החדשים
      if (newSeatIds.length > 0) {
        await SeatReservation.insertMany(
          newSeatIds.map((seatId) => ({
            eventId,
            seatId,
            customerId,
            expiresAt,
          })),
          { session },
        )
      }

      // שליפת כל הנעילות של המושבים שנבחרו
      reservations = await SeatReservation.find({
        eventId,
        customerId,
        seatId: { $in: seatIds },
        expiresAt: { $gt: now },
      }).session(session)
    })

    return res.status(201).json({
      message: 'Seats reserved successfully',
      reservations,
    })
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: 'Some seats are already reserved',
        unavailableSeatIds: error.keyValue?.seatId
          ? [error.keyValue.seatId]
          : [],
      })
    }

    if (error.status === 409) {
      return res.status(409).json({
        message: error.message,
        unavailableSeatIds: error.unavailableSeatIds,
      })
    }

    console.error(error)

    return res.status(500).json({
      message: 'Server error',
    })
  } finally {
    if (session) {
      await session.endSession()
    }
  }
}

export async function deleteHold(req, res) {
  try {
    const { eventId, customerId, seatIds } = req.body

    if (
      !eventId ||
      !customerId ||
      !Array.isArray(seatIds) ||
      seatIds.length === 0
    ) {
      return res.status(400).json({
        message: 'All fields are required',
      })
    }

    if (
      !mongoose.Types.ObjectId.isValid(eventId) ||
      !mongoose.Types.ObjectId.isValid(customerId) ||
      seatIds.some((id) => !mongoose.Types.ObjectId.isValid(id))
    ) {
      return res.status(400).json({
        message: 'Invalid ID format',
      })
    }

    if (new Set(seatIds).size !== seatIds.length) {
      return res.status(400).json({
        message: 'Duplicate seat IDs are not allowed',
      })
    }

    const result = await SeatReservation.deleteMany({
      seatId: { $in: seatIds },
      eventId,
      customerId,
    })

    if (result.deletedCount === 0) {
      return res.status(404).json({
        message: 'No active holds found for these seats',
      })
    }

    return res.status(200).json({
      message: 'Seat holds cancelled successfully',
      deletedCount: result.deletedCount,
    })
  } catch (error) {
    console.error(error)

    return res.status(500).json({
      message: 'Server error',
    })
  }
}
