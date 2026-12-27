import mongoose from 'mongoose'
import SeatReservation from '../models/SeatReservation.js'
import Payment from '../models/Payment.js'
import Order from '../models/Order.js'

export async function createPayment(req, res) {
  let session

  try {
    const {
      eventId,
      seatIds,
      fullName,
      phone,
      email,
    } = req.body

    const customerId = req.user?._id

    // 1. בדיקת משתמש מחובר
    if (!customerId) {
      return res.status(401).json({
        message: 'Unauthorized',
      })
    }

    // 2. בדיקת נתונים
    if (
      !eventId ||
      !fullName ||
      !phone ||
      !Array.isArray(seatIds) ||
      seatIds.length === 0
    ) {
      return res.status(400).json({
        message: 'Required fields are missing',
      })
    }

    // 3. בדיקת תקינות המזהים
    if (
      !mongoose.Types.ObjectId.isValid(eventId) ||
      !mongoose.Types.ObjectId.isValid(customerId) ||
      seatIds.some(
        id => typeof id !== 'string' ||
          !mongoose.Types.ObjectId.isValid(id)
      )
    ) {
      return res.status(400).json({
        message: 'Invalid ID format',
      })
    }

    const normalizedSeatIds = seatIds.map(
      id => String(new mongoose.Types.ObjectId(id))
    )

    // בדיקת כפילויות
    if (
      new Set(normalizedSeatIds).size !== seatIds.length
    ) {
      return res.status(400).json({
        message: 'Duplicate seats',
      })
    }

    // 4. בדיקת נעילות המושבים
    const reservations = await SeatReservation.find({
      eventId,
      customerId,
      seatId: { $in: normalizedSeatIds },
      expiresAt: { $gt: new Date() },
    })

    const reservedSeatIds = new Set(
      reservations.map(
        reservation => String(reservation.seatId)
      )
    )

    if (
      !normalizedSeatIds.every(id => reservedSeatIds.has(id))
    ) {
      return res.status(409).json({
        message: 'Seat reservations are invalid or expired',
      })
    }

    // 5. מחיר זמני לצורך בדיקות בלבד
    const amount = 100

    let payment
    let order

    // 6. פתיחת טרנזקציה
    session = await mongoose.startSession()

    await session.withTransaction(async () => {

      // יצירת תשלום ראשוני
      payment = new Payment({
        amount,
        status: 'pending',
      })

      await payment.save({ session })

      // יצירת הזמנה ראשונית
      order = await createOrder(
        {
          customerId,
          eventId,
          seatIds: normalizedSeatIds,
          totalAmount: amount,
          paymentId: payment._id,
        },
        session
      )
    })

    // 7. יצירת תהליך תשלום מול Grow
    // מחוץ לטרנזקציה
    const growResponse = await createGrowPaymentProcess({
      paymentId: payment._id,
      amount,
      fullName,
      phone,
      email,
    })

    // 8. Grow דחתה את יצירת התהליך
    if (
      growResponse.status === 0 ||
      growResponse.status === '0'
    ) {
      await session.withTransaction(async () => {
        await Payment.updateOne(
          { _id: payment._id, status: 'pending' },
          { $set: { status: 'failed' } },
          { session }
        )

        await Order.updateOne(
          { _id: order._id, status: 'pending' },
          { $set: { status: 'cancelled' } },
          { session }
        )
      })

      return res.status(502).json({
        message: 'Could not create payment process',
      })
    }

    // בדיקת תקינות התשובה
    if (
      Number(growResponse.status) !== 1 ||
      !growResponse.data?.processId ||
      !growResponse.data?.processToken ||
      !growResponse.data?.url
    ) {
      throw new Error('Invalid Grow response')
    }

    // 9. שמירת מזהי התהליך
    payment.processId = String(
      growResponse.data.processId
    )

    payment.processToken =
      growResponse.data.processToken

    await payment.save()

    // 10. החזרת קישור התשלום לקליינט
    return res.status(200).json({
      message: 'Payment process created successfully',
      paymentId: payment._id,
      orderId: order._id,
      paymentUrl: growResponse.data.url,
    })

  } catch (error) {
    console.error('Create payment error:', error.message)

    return res.status(500).json({
      message: 'Server error while creating payment',
    })

  } finally {
    if (session) {
      await session.endSession()
    }
  }
}

export async function createOrder(
  { customerId, eventId, seatIds, totalAmount, paymentId },
  session,
) {
  const order = new Order({
    customerId,
    eventId,
    seatIds,
    totalAmount,
    paymentId,
    status: 'pending',
  })

  await order.save({ session })

  return order
}

async function createGrowPaymentProcess(
  { paymentId, amount, fullName, phone, email }
) {
  const formData = new FormData()

  formData.append('userId', process.env.GROW_USER_ID)
  formData.append('pageCode', process.env.GROW_PAGE_CODE)
  formData.append('chargeType', '1')
  formData.append('sum', String(amount))
  formData.append('paymentNum', '1')
  formData.append('description', 'NobleHall tickets')

  formData.append('successUrl', process.env.GROW_SUCCESS_URL)
  formData.append('cancelUrl', process.env.GROW_CANCEL_URL)
  formData.append('notifyUrl', process.env.GROW_NOTIFY_URL)

  // פרטי הלקוח
  formData.append('pageField[fullName]', fullName)
  formData.append('pageField[phone]', phone)

  if (email) {
    formData.append('pageField[email]', email)
  }

  // מזהה התשלום במערכת שלנו
  formData.append('cField1', String(paymentId))

  const response = await fetch(
    'https://sandbox.meshulam.co.il/api/light/server/1.0/createPaymentProcess',
    {
      method: 'POST',
      body: formData,
      signal: AbortSignal.timeout(15000),
    }
  )

  const growResponse = await response.json()

  if (
    !response.ok &&
    growResponse.status !== 0 &&
    growResponse.status !== '0'
  ) {
    throw new Error('Grow request failed')
  }

  return growResponse
}