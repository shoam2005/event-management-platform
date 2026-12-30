import mongoose from 'mongoose'
import SeatReservation from '../models/SeatReservation.js'
import Seat from '../models/Seat.js'
import { deleteHold } from '../services/holdService.js'
import { lockEventForSalesOrThrow } from '../utils/eventLifecycle.js'

export async function createHold(req, res) {
  let session

  try {
    const {
      eventId,
      seatIds: requestedSeatIds,
      releaseSeatIds: requestedReleaseSeatIds = [],
    } = req.body

    const customerId = req.user?.userId

    if (!customerId) {
      return res.status(401).json({
        message: 'Unauthorized',
      })
    }

    // בדיקת שדות חובה
    if (
      !eventId ||
      !Array.isArray(requestedSeatIds) ||
      requestedSeatIds.length === 0 ||
      !Array.isArray(requestedReleaseSeatIds)
    ) {
      return res.status(400).json({
        message: 'Invalid reservation data',
      })
    }

    // בדיקת תקינות המזהים
    if (
      !mongoose.Types.ObjectId.isValid(eventId) ||
      !mongoose.Types.ObjectId.isValid(customerId) ||
      [...requestedSeatIds, ...requestedReleaseSeatIds].some(
        (id) => typeof id !== 'string' || !mongoose.Types.ObjectId.isValid(id),
      )
    ) {
      return res.status(400).json({
        message: 'Invalid ID format',
      })
    }

    // המרת מזהי המושבים לפורמט אחיד
    const seatIds = requestedSeatIds.map((id) => String(new mongoose.Types.ObjectId(id)))

    const releaseSeatIds = requestedReleaseSeatIds.map((id) =>
      String(new mongoose.Types.ObjectId(id)),
    )

    // בדיקת כפילויות
    if (
      new Set(seatIds).size !== seatIds.length ||
      new Set(releaseSeatIds).size !== releaseSeatIds.length
    ) {
      return res.status(400).json({
        message: 'Duplicate seat IDs are not allowed',
      })
    }

    // מניעת נעילה ושחרור של אותו מושב באותה בקשה
    const selectedIds = new Set(seatIds)

    if (releaseSeatIds.some((id) => selectedIds.has(id))) {
      return res.status(400).json({
        message: 'Cannot reserve and release the same seat',
      })
    }

    session = await mongoose.startSession()

    let reservations

    await session.withTransaction(async () => {
      // בדיקת מצב המכירה ונעילת האירוע
      // פעולת הכתיבה הראשונה בטרנזקציה
      // למניעת התנגשות עם ביטול או השהיית אירוע במקביל
      await lockEventForSalesOrThrow(eventId, session)

      // בדיקת זמינות ועדכון גרסת המושבים
      // למניעת התנגשות עם השלמת רכישה במקביל
      const seatsUpdate = await Seat.updateMany(
        {
          _id: { $in: seatIds },
          eventId,
          isActive: true,
        },
        {
          $inc: { __v: 1 },
        },
        { session },
      )

      // בדיקה שכל המושבים עדיין זמינים
      if (seatsUpdate.matchedCount !== seatIds.length) {
        const seats = await Seat.find({
          _id: { $in: seatIds },
          eventId,
          isActive: true,
        }).session(session)

        const foundIds = new Set(seats.map((seat) => String(seat._id)))

        const unavailableSeatIds = seatIds.filter((id) => !foundIds.has(id))

        const error = new Error('Some seats are not available')
        error.status = 409
        error.unavailableSeatIds = unavailableSeatIds
        throw error
      }

      const now = new Date()

      // נעילת מושבים למשך 10 דקות
      const expiresAt = new Date(now.getTime() + 10 * 60 * 1000)

      // מחיקת נעילות שפג תוקפן
      await SeatReservation.deleteMany(
        {
          eventId,
          seatId: { $in: seatIds },
          expiresAt: { $lte: now },
        },
        { session },
      )

      // שליפת נעילות תקפות
      const existingReservations = await SeatReservation.find({
        eventId,
        seatId: { $in: seatIds },
        expiresAt: { $gt: now },
      }).session(session)

      // בדיקה שאין נעילות של לקוחות אחרים
      const otherCustomerReservations = existingReservations.filter(
        (reservation) => String(reservation.customerId) !== String(customerId),
      )

      if (otherCustomerReservations.length > 0) {
        const unavailableSeatIds = otherCustomerReservations.map((reservation) =>
          String(reservation.seatId),
        )

        const error = new Error('Some seats are already reserved')
        error.status = 409
        error.unavailableSeatIds = unavailableSeatIds
        throw error
      }

      const existingSeatIds = new Set(
        existingReservations.map((reservation) => String(reservation.seatId)),
      )

      // חידוש נעילות קיימות של הלקוח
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

      // איתור מושבים שעדיין אינם נעולים
      const newSeatIds = seatIds.filter((seatId) => !existingSeatIds.has(seatId))

      // יצירת נעילות חדשות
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

      // מחיקת הנעילות של המושבים שהוסרו מהבחירה
      if (releaseSeatIds.length > 0) {
        await deleteHold(
          {
            eventId,
            customerId,
            seatIds: releaseSeatIds,
          },
          session,
        )
      }

      // שליפת הנעילות המעודכנות להחזרה לקליינט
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
    // טיפול בהתנגשות בין נעילות
    if (error.code === 11000) {
      return res.status(409).json({
        message: 'Some seats are already reserved',
        unavailableSeatIds: error.keyValue?.seatId ? [error.keyValue.seatId] : [],
      })
    }

    // אירוע שאינו פתוח למכירה או שאינו קיים
    if (error.salesStatus || error.status === 404) {
      return res.status(error.status).json({
        message: error.message,
        ...(error.salesStatus && {
          salesStatus: error.salesStatus,
        }),
      })
    }

    // מושבים שאינם זמינים
    if (error.status === 409) {
      return res.status(409).json({
        message: error.message,
        unavailableSeatIds: error.unavailableSeatIds,
      })
    }

    console.error('Create hold error:', error)

    return res.status(500).json({
      message: 'Server error',
    })
  } finally {
    if (session) {
      await session.endSession()
    }
  }
}
