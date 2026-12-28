import mongoose from 'mongoose'
import { randomUUID } from 'node:crypto'
import SeatReservation from '../models/SeatReservation.js'
import Payment from '../models/Payment.js'
import User from '../models/User.js'
import Order from '../models/Order.js'
import Seat from '../models/Seat.js'
import Ticket from '../models/Ticket.js'
import { createOrder } from './orderController.js'
import { deleteHold } from './holdController.js'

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

// פונקציות עזר לחלק הראשון
function validatePurchaseData(body, customerId) {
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

async function validateSeatReservations({ eventId, customerId, seatIds }, session = null) {
  const reservations = await SeatReservation.find({
    eventId,
    customerId,
    seatId: { $in: seatIds },
    expiresAt: { $gt: new Date() },
  }).session(session)

  const reservedSeatIds = new Set(reservations.map((reservation) => String(reservation.seatId)))

  return seatIds.every((id) => reservedSeatIds.has(String(id)))
}

async function calculateAmount(eventId, seatIds) {
  // TODO: חישוב מחיר לפי האזורים ומחירי האירוע

  // מחיר זמני לצורך בדיקות בלבד
  return 100
}

async function createPayment(amount, session) {
  const payment = new Payment({
    amount,
    status: 'pending',
  })

  await payment.save({ session })

  return payment
}

async function createGrowPaymentProcess(paymentId, amount, customer) {
  const formData = new FormData()

  // פרטי העסק והתשלום
  formData.append('userId', process.env.GROW_USER_ID)
  formData.append('pageCode', process.env.GROW_PAGE_CODE)
  formData.append('chargeType', '1')
  formData.append('sum', String(amount))
  formData.append('paymentNum', '1')
  formData.append('description', 'NobleHall tickets')

  // כתובות חזרה ועדכון
  formData.append('successUrl', process.env.GROW_SUCCESS_URL)
  formData.append('cancelUrl', process.env.GROW_CANCEL_URL)
  //   formData.append('notifyUrl', process.env.GROW_NOTIFY_URL)

  // פרטי הלקוח מתוך מסד הנתונים
  const fullName = `${customer.firstName} ${customer.lastName}`

  formData.append('pageField[fullName]', fullName)
  formData.append('pageField[phone]', customer.phone)
  formData.append('pageField[email]', customer.email)

  // מזהה התשלום במערכת שלנו
  formData.append('cField1', String(paymentId))

  // שליחת הבקשה ל-Grow
  const response = await fetch(
    'https://sandbox.meshulam.co.il/api/light/server/1.0/createPaymentProcess',
    {
      method: 'POST',
      body: formData,
      signal: AbortSignal.timeout(15000),
    },
  )

  const growResponse = await response.json()

  return growResponse
}

// פונקציות עזר לחלק השני
async function validateCompletePurchase(body, customerId) {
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

async function verifyGrowPayment(payment) {
  // TODO: אימות תשלום מול Grow

  // תשובה זמנית לצורך המשך הפיתוח
  return {
    status: 'paid',
    amount: payment.amount,
    transactionId: `mock-${payment._id}`,
    transactionToken: `mock-${payment._id}`,
  }
}

async function confirmPurchaseRecords(paymentId, orderId, paymentResult, session) {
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

async function updateSeatsAvailability(order, session) {
  // סימון המושבים שנרכשו כתפוסים
  const seatsUpdate = await Seat.updateMany(
    {
      _id: { $in: order.seatIds },
      eventId: order.eventId,
      isActive: true,
    },
    {
      $set: {
        isActive: false,
      },
    },
    { session },
  )

  // בדיקה שכל המושבים עודכנו
  if (seatsUpdate.matchedCount !== order.seatIds.length) {
    const error = new Error('Not all seats are available')
    error.statusCode = 409
    throw error
  }
}

async function createTickets(order, session) {
  const issuedAt = new Date()

  // יצירת כרטיס נפרד עבור כל מושב
  const tickets = order.seatIds.map((seatId) => {
    // יצירת מזהה ייחודי לכרטיס
    const ticketCode = randomUUID()

    return {
      orderId: order._id,
      customerId: order.customerId,
      eventId: order.eventId,
      seatId,
      ticketCode,
      qrCode: ticketCode, // ערך זמני עד למימוש QR
      status: 'valid',
      issuedAt,
    }
  })

  // שמירת כל הכרטיסים במסגרת הטרנזקציה
  return await Ticket.insertMany(tickets, { session })
}

async function refundGrowPayment(paymentResult) {
  // TODO: ביצוע החזר כספי מול Grow

  // תשובה מדומה לצורך המשך הפיתוח
  return {
    status: 'refunded',
    amount: paymentResult.amount,
    transactionId: paymentResult.transactionId,
  }
}

async function refundFailedPurchase(payment, order, paymentResult) {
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
