import mongoose from 'mongoose'
import SeatReservation from '../models/SeatReservation.js'
import Payment from '../models/Payment.js'
import User from '../models/User.js'
import { createOrder } from './orderController.js'
import Order from '../models/Order.js'

export async function createPurchase(req, res) {
  let session

  try {
    // 1. ולידציה של הנתונים
    const validation = validatePurchaseData(
      req.body,
      req.user?.userId
    )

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
    const customer = await User.findById(customerId)
      .select('firstName lastName phone email')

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
        session
      )
    })

    // 5. יצירת תהליך תשלום מול Grow
    const growResponse = await createGrowPaymentProcess(
      payment._id,
      amount,
      customer
    )

    // 6. טיפול בתשובה מ-Grow

    // Grow דחתה את יצירת תהליך התשלום
    if (
      growResponse?.status === 0 ||
      growResponse?.status === '0'
    ) {
      await session.withTransaction(async () => {

        // עדכון סטטוס התשלום
        const paymentUpdate = await Payment.updateOne(
          { _id: payment._id, status: 'pending' },
          { $set: { status: 'failed' } },
          { session }
        )

        // עדכון סטטוס ההזמנה
        const orderUpdate = await Order.updateOne(
          { _id: order._id, status: 'pending' },
          { $set: { status: 'cancelled' } },
          { session }
        )

        // בדיקה ששתי הרשומות עודכנו
        if (
          paymentUpdate.matchedCount !== 1 ||
          orderUpdate.matchedCount !== 1
        ) {
          throw new Error('Could not update purchase status')
        }
      })

      return res.status(502).json({
        message: 'Could not create payment process',
      })
    }

    // בדיקת תקינות התשובה מ-Grow
    if (
      (growResponse?.status !== 1 &&
        growResponse?.status !== '1') ||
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
    console.error('Create purchase error:', error.message)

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
    // השלמת תהליך הרכישה
  } catch (error) {
    console.error('Complete purchase error:', error)

    return res.status(500).json({
      message: 'Error completing purchase',
    })
  }
}

// פונקציות עזר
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
  formData.append('notifyUrl', process.env.GROW_NOTIFY_URL)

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
