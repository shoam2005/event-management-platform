import mongoose from 'mongoose'

// Models
import Payment from '../models/Payment.js'
import Order from '../models/Order.js'
import User from '../models/User.js'
import Seat from '../models/Seat.js'
import SeatReservation from '../models/SeatReservation.js'

// Services
import {
  validatePurchaseData,
  calculateAmount,
  createPayment,
  validateCompletePurchase,
} from '../services/paymentService.js'

import { createGrowPaymentProcess, verifyGrowPayment } from '../services/growService.js'

import { validateSeatReservations } from '../services/seatService.js'
import { completePurchaseFlow } from '../services/purchaseService.js'
import { createOrder } from '../services/orderService.js'
import { lockEventForSalesOrThrow } from '../utils/eventLifecycle.js'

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

    // 2. בדיקה ראשונית של תוקף נעילות המושבים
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

    // 3. חישוב מחיר ההזמנה
    const amount = await calculateAmount(eventId, seatIds)

    // בדיקת תקינות הסכום
    if (!Number.isFinite(amount) || amount < 0.01) {
      return res.status(500).json({
        message: 'Invalid purchase amount',
      })
    }

    // שליפת פרטי הלקוח
    const customer = await User.findById(customerId).select('firstName lastName phone email')

    if (!customer) {
      return res.status(404).json({
        message: 'Customer not found',
      })
    }

    // בדיקת פרטי הלקוח הנדרשים לתשלום
    if (
      !customer.firstName?.trim() ||
      !customer.lastName?.trim() ||
      !customer.phone?.trim() ||
      !customer.email?.trim()
    ) {
      return res.status(400).json({
        message: 'Missing customer details',
      })
    }

    // 4. חידוש נעילות ויצירת תשלום והזמנה בטרנזקציה
    let payment
    let order

    session = await mongoose.startSession()

    await session.withTransaction(async () => {
      // בדיקת מצב המכירה ונעילת האירוע
      // פעולת הכתיבה הראשונה בטרנזקציה
      await lockEventForSalesOrThrow(eventId, session)

      // בדיקת זמינות המושבים ומניעת התנגשות עם רכישה מקבילה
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

      if (seatsUpdate.matchedCount !== seatIds.length) {
        const error = new Error('Not all seats are available')
        error.statusCode = 409
        throw error
      }

      // הארכת הנעילות ל-11 דקות לפני המעבר לתשלום
      const now = new Date()

      const expiresAt = new Date(now.getTime() + 11 * 60 * 1000)

      // חידוש נעילות תקפות של הלקוח בלבד
      const reservationUpdate = await SeatReservation.updateMany(
        {
          eventId,
          customerId,
          seatId: { $in: seatIds },
          expiresAt: { $gt: now },
        },
        {
          $max: { expiresAt },
        },
        { session },
      )

      // וידוא שכל המושבים עדיין נעולים עבור הלקוח
      if (reservationUpdate.matchedCount !== seatIds.length) {
        const error = new Error('Seat reservations are invalid or expired')

        error.statusCode = 409
        throw error
      }

      // יצירת תשלום ראשוני
      payment = await createPayment(amount, session)

      // יצירת הזמנה ראשונית
      order = await createOrder(
        {
          customerId,
          eventId,
          seatIds,
          totalAmount: amount,
          paymentId: payment._id,
        },
        session,
      )
    })

    // 5. יצירת תהליך תשלום מול Grow
    const growResponse = await createGrowPaymentProcess(payment._id, amount, customer)

    // 6. טיפול בתשובה מ-Grow

    // Grow דחתה את יצירת תהליך התשלום
    if (growResponse?.status === 0 || growResponse?.status === '0') {
      await session.withTransaction(async () => {
        // עדכון סטטוס התשלום
        const paymentUpdate = await Payment.updateOne(
          {
            _id: payment._id,
            status: 'pending',
          },
          {
            $set: { status: 'failed' },
          },
          { session },
        )

        // עדכון סטטוס ההזמנה
        const orderUpdate = await Order.updateOne(
          {
            _id: order._id,
            status: 'pending',
          },
          {
            $set: { status: 'cancelled' },
          },
          { session },
        )

        // בדיקה ששתי הרשומות עודכנו
        if (paymentUpdate.matchedCount !== 1 || orderUpdate.matchedCount !== 1) {
          throw new Error('Could not update purchase status')
        }
      })

      return res.status(502).json({
        message: 'Could not create payment process',
      })
    }

    // בדיקת תקינות התשובה מ-Grow
    if (
      (growResponse?.status !== 1 && growResponse?.status !== '1') ||
      !growResponse.data?.processId ||
      !growResponse.data?.processToken ||
      !growResponse.data?.url
    ) {
      throw new Error('Invalid Grow response')
    }

    // שמירת מזהי תהליך התשלום
    payment.processId = String(growResponse.data.processId)
    payment.processToken = growResponse.data.processToken

    await payment.save()

    // 7. החזרת קישור התשלום לקליינט
    return res.status(200).json({
      message: 'Payment process created successfully',
      paymentId: payment._id,
      orderId: order._id,
      paymentUrl: growResponse.data.url,
    })
  } catch (error) {
    // טיפול באירוע שאינו פתוח למכירה,
    // במושבים שאינם זמינים או בנעילות שפג תוקפן
    const statusCode = error.statusCode ?? error.status

    if (statusCode === 404 || statusCode === 409) {
      return res.status(statusCode).json({
        message: error.message,
        ...(error.salesStatus && {
          salesStatus: error.salesStatus,
        }),
      })
    }

    console.error('Create purchase error:', error)
    console.error('Error cause:', error.cause)

    return res.status(500).json({
      message: 'Error creating purchase',
    })
  } finally {
    if (session) {
      await session.endSession()
    }
  }
}

export async function completePurchase(req, res) {
  try {
    // אימות המשתמש ובעלות על ההזמנה
    const validation = await validateCompletePurchase(req.body, req.user?.userId)

    if (!validation.valid) {
      return res.status(validation.status).json({
        message: validation.message,
      })
    }

    const { payment, order } = validation.data

    // אימות מול Grow אם התשלום עדיין ממתין
    const paymentResult = payment.status === 'pending' ? await verifyGrowPayment(payment) : null

    // הפעלת לוגיקת השלמת הרכישה המשותפת
    const result = await completePurchaseFlow(payment, order, paymentResult)

    return res.status(result.statusCode).json(result.body)
  } catch (error) {
    console.error('Complete purchase error:', error)

    return res.status(500).json({
      message: 'Error completing purchase',
    })
  }
}
