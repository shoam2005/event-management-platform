import mongoose from 'mongoose'
import Payment from '../models/Payment.js'
import Order from '../models/Order.js'
import Ticket from '../models/Ticket.js'

import { confirmPurchaseRecords, refundFailedPurchase } from './paymentService.js'

import { validateSeatReservations, updateSeatsAvailability } from './seatService.js'

import { deleteHold } from './holdService.js'
import { createTickets } from './ticketService.js'

// יצירת תשובת הצלחה אחידה
function successResult(payment, order, tickets) {
  return {
    statusCode: 200,
    body: {
      message: 'Purchase completed successfully',
      paymentId: payment._id,
      orderId: order._id,
      amount: payment.amount,
      ticketIds: tickets.map((ticket) => ticket._id),
      paymentStatus: 'success',
      orderStatus: 'confirmed',
    },
  }
}

// בדיקה האם הרכישה כבר הושלמה
async function getCompletedPurchase(paymentId, orderId) {
  const payment = await Payment.findById(paymentId)
  const order = await Order.findOne({
    _id: orderId,
    paymentId,
  })

  if (payment?.status !== 'success' || order?.status !== 'confirmed') {
    return null
  }

  const tickets = await Ticket.find({ orderId })

  if (tickets.length !== order.seatIds.length) {
    return {
      statusCode: 503,
      body: {
        message: 'Purchase requires verification',
      },
    }
  }

  return successResult(payment, order, tickets)
}

// השלמת רכישה לאחר אימות התשלום
export async function completePurchaseFlow(payment, order, paymentResult) {
  let session

  // מניעת השלמה כפולה של אותה רכישה
  const existingResult = await getCompletedPurchase(payment._id, order._id)

  if (existingResult) {
    return existingResult
  }

  if (payment.status !== 'pending' || order.status !== 'pending') {
    return {
      statusCode: 409,
      body: {
        message: 'Purchase is no longer pending',
      },
    }
  }

  // תשלום שעדיין ממתין
  if (paymentResult?.status === 'pending') {
    return {
      statusCode: 202,
      body: {
        message: 'Payment is still pending',
      },
    }
  }

  // בדיקת תקינות תוצאת האימות
  if (
    !paymentResult ||
    !['paid', 'amount_mismatch'].includes(paymentResult.status) ||
    !Number.isFinite(paymentResult.amount) ||
    paymentResult.amount < 0.01 ||
    !paymentResult.transactionId ||
    !paymentResult.transactionToken
  ) {
    return {
      statusCode: 500,
      body: {
        message: 'Invalid payment verification result',
      },
    }
  }

  try {
    // בדיקת התאמת הסכום ששולם
    if (
      paymentResult.status === 'amount_mismatch' ||
      paymentResult.amount !== payment.amount ||
      paymentResult.amount !== order.totalAmount
    ) {
      const error = new Error('Payment amount mismatch')
      error.statusCode = 409
      throw error
    }

    session = await mongoose.startSession()

    let tickets

    await session.withTransaction(async () => {
      // בדיקת תוקף נעילות המושבים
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

      // עדכון התשלום וההזמנה
      await confirmPurchaseRecords(payment._id, order._id, paymentResult, session)

      // סימון המושבים כתפוסים
      await updateSeatsAvailability(order, session)

      // מחיקת נעילות המושבים
      const deletedHolds = await deleteHold(
        {
          eventId: order.eventId,
          customerId: order.customerId,
          seatIds: order.seatIds,
        },
        session,
      )

      if (deletedHolds.deletedCount !== order.seatIds.length) {
        throw new Error('Could not delete all seat reservations')
      }

      // יצירת הכרטיסים
      tickets = await createTickets(order, session)

      if (tickets.length !== order.seatIds.length) {
        throw new Error('Could not create all tickets')
      }
    })

    return successResult(payment, order, tickets)
  } catch (error) {
    console.error('Complete purchase error:', error)

    // אין לבצע החזר אם לא ידוע האם הטרנזקציה הושלמה
    if (error.hasErrorLabel?.('UnknownTransactionCommitResult')) {
      return {
        statusCode: 503,
        body: {
          message: 'Purchase completion status is uncertain',
        },
      }
    }

    // בדיקה אם בקשה מקבילה כבר השלימה את הרכישה
    const completed = await getCompletedPurchase(payment._id, order._id)

    if (completed) {
      return completed
    }

    // ניסיון להחזיר את הכסף
    try {
      const refundStatus = await refundFailedPurchase(payment, order, paymentResult)

      if (refundStatus === 'not_claimed') {
        const completed = await getCompletedPurchase(payment._id, order._id)

        if (completed) {
          return completed
        }

        return {
          statusCode: 409,
          body: {
            message: 'Purchase status has changed',
          },
        }
      }

      return {
        statusCode: error.statusCode === 409 ? 409 : 500,
        body: {
          message: error.statusCode === 409 ? error.message : 'Could not complete purchase',
          refundStatus,
        },
      }
    } catch (refundError) {
      console.error('Refund error:', refundError)

      return {
        statusCode: 503,
        body: {
          message: 'Purchase failed and refund requires verification',
        },
      }
    }
  } finally {
    if (session) {
      await session.endSession()
    }
  }
}
