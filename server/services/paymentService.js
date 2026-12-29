import mongoose from 'mongoose'
import Payment from '../models/Payment.js'
import Order from '../models/Order.js'
import { refundGrowPayment } from './growService.js'

export function validatePurchaseData(body, customerId) {
  const { eventId, seatIds } = body ?? {}

  // 1. בדיקת משתמש מחובר
  if (!customerId) {
    return {
      valid: false,
      status: 401,
      message: 'Unauthorized',
    }
  }

  // 2. בדיקת שדות חובה
  if (!eventId || !Array.isArray(seatIds) || seatIds.length === 0) {
    return {
      valid: false,
      status: 400,
      message: 'Required fields are missing',
    }
  }

  // 3. בדיקת תקינות המזהים
  if (
    typeof eventId !== 'string' ||
    !mongoose.Types.ObjectId.isValid(eventId) ||
    !mongoose.Types.ObjectId.isValid(customerId) ||
    seatIds.some((id) => typeof id !== 'string' || !mongoose.Types.ObjectId.isValid(id))
  ) {
    return {
      valid: false,
      status: 400,
      message: 'Invalid ID format',
    }
  }

  // המרת מזהי המושבים לפורמט אחיד
  const normalizedSeatIds = seatIds.map((id) => String(new mongoose.Types.ObjectId(id)))

  // 4. בדיקת כפילויות
  if (new Set(normalizedSeatIds).size !== seatIds.length) {
    return {
      valid: false,
      status: 400,
      message: 'Duplicate seats',
    }
  }

  return {
    valid: true,
    data: {
      customerId,
      eventId,
      seatIds: normalizedSeatIds,
    },
  }
}

export async function validateCompletePurchase(body, customerId) {
  const { paymentId } = body ?? {}

  // בדיקת משתמש מחובר
  if (!customerId) {
    return {
      valid: false,
      status: 401,
      message: 'Unauthorized',
    }
  }

  // בדיקת תקינות מזהה התשלום
  if (typeof paymentId !== 'string' || !mongoose.Types.ObjectId.isValid(paymentId)) {
    return {
      valid: false,
      status: 400,
      message: 'Invalid payment ID',
    }
  }

  // איתור התשלום
  const payment = await Payment.findById(paymentId).select('+processToken')

  if (!payment) {
    return {
      valid: false,
      status: 404,
      message: 'Payment not found',
    }
  }

  // איתור ההזמנה המשויכת לתשלום
  const order = await Order.findOne({ paymentId })

  if (!order) {
    return {
      valid: false,
      status: 404,
      message: 'Order not found',
    }
  }

  // בדיקת בעלות על ההזמנה
  if (String(order.customerId) !== String(customerId)) {
    return {
      valid: false,
      status: 403,
      message: 'Access denied',
    }
  }

  // בדיקה שהרכישה עדיין ממתינה להשלמה
  if (payment.status !== 'pending' || order.status !== 'pending') {
    return {
      valid: false,
      status: 409,
      message: 'Purchase is no longer pending',
    }
  }

  // החזרת נתוני הרכישה
  return {
    valid: true,
    data: {
      payment,
      order,
    },
  }
}

export async function calculateAmount(eventId, seatIds) {
  // TODO: חישוב מחיר לפי האזורים ומחירי האירוע

  // מחיר זמני לצורך בדיקות בלבד
  return 100
}

export async function confirmPurchaseRecords(paymentId, orderId, paymentResult, session) {
  // עדכון סטטוס התשלום ושמירת פרטי העסקה
  const paymentUpdate = await Payment.updateOne(
    {
      _id: paymentId,
      status: 'pending',
    },
    {
      $set: {
        status: 'success',
        transactionId: paymentResult.transactionId,
        transactionToken: paymentResult.transactionToken,
        paidAt: new Date(),
      },
    },
    { session },
  )

  // עדכון סטטוס ההזמנה
  const orderUpdate = await Order.updateOne(
    {
      _id: orderId,
      paymentId,
      status: 'pending',
    },
    {
      $set: {
        status: 'confirmed',
      },
    },
    { session },
  )

  // בדיקה ששתי הרשומות עודכנו בהצלחה
  if (paymentUpdate.matchedCount !== 1 || orderUpdate.matchedCount !== 1) {
    throw new Error('Could not confirm purchase')
  }
}

export async function createPayment(amount, session) {
  const payment = new Payment({
    amount,
    status: 'pending',
  })

  await payment.save({ session })

  return payment
}

export async function refundFailedPurchase(payment, order, paymentResult) {
  const session = await mongoose.startSession()
  let refundClaimed = false

  try {
    await session.withTransaction(async () => {
      refundClaimed = false

      // סימון התשלום כממתין להחזר
      const paymentUpdate = await Payment.updateOne(
        {
          _id: payment._id,
          status: 'pending',
        },
        {
          $set: {
            status: 'refund_pending',
            transactionId: paymentResult.transactionId,
            transactionToken: paymentResult.transactionToken,
            paidAt: new Date(),
          },
        },
        { session },
      )

      // אם התשלום כבר טופל, לא מבצעים החזר נוסף
      if (paymentUpdate.matchedCount !== 1) {
        return
      }

      // ביטול ההזמנה
      const orderUpdate = await Order.updateOne(
        {
          _id: order._id,
          paymentId: payment._id,
          status: 'pending',
        },
        {
          $set: {
            status: 'cancelled',
          },
        },
        { session },
      )

      if (orderUpdate.matchedCount !== 1) {
        throw new Error('Could not cancel order')
      }

      refundClaimed = true
    })
  } finally {
    await session.endSession()
  }

  // אם בקשה אחרת כבר טיפלה ברכישה, לא ממשיכים להחזר
  if (!refundClaimed) {
    return 'not_claimed'
  }

  // ביצוע ההחזר מחוץ לטרנזקציה
  const refundResult = await refundGrowPayment(paymentResult)

  // עדכון תוצאת ההחזר
  if (refundResult.status === 'refunded') {
    const result = await Payment.updateOne(
      {
        _id: payment._id,
        status: 'refund_pending',
      },
      {
        $set: {
          status: 'refunded',
          refundedAt: new Date(),
        },
      },
    )

    if (result.matchedCount !== 1) {
      throw new Error('Could not update refund status')
    }

    return 'refunded'
  }

  // אם התקבל אישור מפורש שההחזר נכשל
  if (refundResult.status === 'refund_failed') {
    await Payment.updateOne(
      {
        _id: payment._id,
        status: 'refund_pending',
      },
      {
        $set: {
          status: 'refund_failed',
        },
      },
    )

    return 'refund_failed'
  }

  // אם תוצאת ההחזר אינה ידועה בוודאות
  return 'refund_pending'
}
