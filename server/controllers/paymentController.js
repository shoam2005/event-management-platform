import mongoose from 'mongoose'

// Models
import Payment from '../models/Payment.js'
import Order from '../models/Order.js'
import User from '../models/User.js'

// services
import {
  validatePurchaseData,
  calculateAmount,
  createPayment,
  validateCompletePurchase,
  confirmPurchaseRecords,
  refundFailedPurchase,
} from '../services/paymentService.js'

import { createGrowPaymentProcess, verifyGrowPayment } from '../services/growService.js'
import { validateSeatReservations, updateSeatsAvailability } from '../services/seatService.js'
import { createTickets } from '../services/ticketService.js'
import { createOrder } from '../services/orderService.js'
import { deleteHold } from '../services/holdService.js'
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

    // 2. בדיקת תוקף נעילות המושבים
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

    // 4. יצירת תשלום והזמנה בטרנזקציה
    let payment
    let order

    session = await mongoose.startSession()

    await session.withTransaction(async () => {
      // נעילת האירוע למכירה ובדיקה חוזרת של השריונים באותה טרנזקציה שבה
      // נוצרים התשלום וההזמנה – כך שביטול מקביל של האירוע או שריון
      // שפג בינתיים לא יאפשרו ליצור הזמנה
      await lockEventForSalesOrThrow(eventId, session)

      const stillReserved = await validateSeatReservations(
        { eventId, customerId, seatIds },
        session,
      )

      if (!stillReserved) {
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
          { _id: payment._id, status: 'pending' },
          { $set: { status: 'failed' } },
          { session },
        )

        // עדכון סטטוס ההזמנה
        const orderUpdate = await Order.updateOne(
          { _id: order._id, status: 'pending' },
          { $set: { status: 'cancelled' } },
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
    // אירוע שאינו פתוח למכירה, אירוע שלא קיים או שריון שפג
    // (מתוך הטרנזקציה – לפני שנוצרו תשלום או הזמנה)
    if (error.statusCode === 404 || error.statusCode === 409) {
      return res.status(error.statusCode).json({
        message: error.message,
        ...(error.salesStatus && { salesStatus: error.salesStatus }),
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
  let session
  let payment
  let order
  let paymentResult
  let paymentConfirmed = false
  let purchaseCompleted = false

  try {
    // 1. אימות נתוני הרכישה וההרשאות
    const validation = await validateCompletePurchase(req.body, req.user?.userId)

    if (!validation.valid) {
      return res.status(validation.status).json({
        message: validation.message,
      })
    }

    payment = validation.data.payment
    order = validation.data.order

    // 2. אימות התשלום מול Grow
    paymentResult = await verifyGrowPayment(payment)

    // התשלום עדיין ממתין לאישור
    if (paymentResult?.status === 'pending') {
      return res.status(202).json({
        message: 'Payment is still pending',
      })
    }

    // בדיקת תקינות תוצאת האימות
    if (!paymentResult || !['paid', 'amount_mismatch'].includes(paymentResult.status)) {
      throw new Error('Unexpected payment verification result')
    }

    // בדיקת תקינות פרטי העסקה
    if (
      !Number.isFinite(paymentResult.amount) ||
      paymentResult.amount < 0.01 ||
      !paymentResult.transactionId ||
      !paymentResult.transactionToken
    ) {
      throw new Error('Invalid payment transaction details')
    }

    // התקבל אישור על עסקה ששולמה
    paymentConfirmed = true

    // בדיקת התאמה בין הסכום ששולם לסכום ההזמנה
    if (
      paymentResult.status === 'amount_mismatch' ||
      paymentResult.amount !== payment.amount ||
      paymentResult.amount !== order.totalAmount
    ) {
      const error = new Error('Payment amount mismatch')
      error.statusCode = 409
      throw error
    }

    // 3. פתיחת טרנזקציה להשלמת הרכישה
    session = await mongoose.startSession()

    let tickets

    await session.withTransaction(async () => {
      // 3.0 נעילת האירוע למכירה – פעולת הכתיבה הראשונה בטרנזקציה.
      // אם האירוע בוטל, הושהה או נסגר אחרי התשלום, הטרנזקציה מבוטלת,
      // לא נוצרים כרטיסים, והתשלום עובר לטיפול ההחזר (refundFailedPurchase)
      await lockEventForSalesOrThrow(order.eventId, session)

      // 3.1 בדיקת תוקף נעילות המושבים
      const areSeatsReserved = await validateSeatReservations(
        {
          eventId: order.eventId,
          customerId: order.customerId,
          seatIds: order.seatIds,
        },
        session,
      )

      if (!areSeatsReserved) {
        const error = new Error('Seat reservations are invalid or expired')
        error.statusCode = 409
        throw error
      }

      // 3.2 עדכון התשלום וההזמנה
      await confirmPurchaseRecords(payment._id, order._id, paymentResult, session)

      // 3.3 סימון המושבים כתפוסים
      await updateSeatsAvailability(order, session)

      // 3.4 מחיקת נעילות המושבים
      const deletedHolds = await deleteHold(
        {
          eventId: order.eventId,
          customerId: order.customerId,
          seatIds: order.seatIds,
        },
        session,
      )

      // בדיקה שכל הנעילות נמחקו
      if (deletedHolds.deletedCount !== order.seatIds.length) {
        throw new Error('Could not delete all seat reservations')
      }

      // 3.5 יצירת כרטיסים
      tickets = await createTickets(order, session)

      // בדיקה שנוצרו כל הכרטיסים
      if (tickets.length !== order.seatIds.length) {
        throw new Error('Could not create all tickets')
      }
    })

    // הטרנזקציה הסתיימה בהצלחה
    purchaseCompleted = true

    // 4. החזרת תשובה לקליינט
    return res.status(200).json({
      message: 'Purchase completed successfully',
      paymentId: payment._id,
      orderId: order._id,
      amount: payment.amount,
      ticketIds: tickets.map((ticket) => ticket._id),
      paymentStatus: 'success',
      orderStatus: 'confirmed',
    })
  } catch (error) {
    console.error('Complete purchase error:', error)

    // אם לא ידוע בוודאות האם הטרנזקציה הושלמה,
    // לא מבצעים החזר לפני בירור
    if (error.hasErrorLabel?.('UnknownTransactionCommitResult')) {
      return res.status(503).json({
        message: 'Purchase completion status is uncertain',
      })
    }

    // אם התשלום הצליח אבל השלמת הרכישה נכשלה
    if (paymentConfirmed && !purchaseCompleted) {
      try {
        const refundStatus = await refundFailedPurchase(payment, order, paymentResult)

        // הרכישה כבר טופלה על ידי בקשה אחרת
        if (refundStatus === 'not_claimed') {
          return res.status(409).json({
            message: 'Purchase status has changed',
          })
        }

        return res.status(error.statusCode === 409 ? 409 : 500).json({
          message: error.statusCode === 409 ? error.message : 'Could not complete purchase',
          refundStatus,
        })
      } catch (refundError) {
        console.error('Refund error:', refundError)

        return res.status(503).json({
          message: 'Purchase failed and refund requires verification',
        })
      }
    }

    // האימות המדומה חסום בסביבת ייצור (assertMockPaymentAllowed) –
    // לא נוצרים כרטיסים וההזמנה נשארת ממתינה
    if (error.statusCode === 503) {
      return res.status(503).json({
        message: error.message,
      })
    }

    // טיפול בשגיאות אחרות
    if (error.statusCode === 409) {
      return res.status(409).json({
        message: error.message,
      })
    }

    return res.status(500).json({
      message: 'Error completing purchase',
    })
  } finally {
    // סגירת ה-session
    if (session) {
      await session.endSession()
    }
  }
}
