import mongoose from 'mongoose'
import SeatReservation from '../models/SeatReservation.js'
import Payment from '../models/Payment.js'

export async function createPayment(req, res) {
  let payment

  try {
    const { eventId, seatIds, customerId, fullName, phone, email } = req.body

    // 1. בדיקת נתונים שהתקבלו
    if (!eventId || !customerId || !Array.isArray(seatIds) || seatIds.length === 0) {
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

    // 2. בדיקה שכל המושבים נעולים עבור הלקוח והנעילות עדיין פעילות
    const reservations = await SeatReservation.find({
      eventId,
      customerId,
      seatId: { $in: seatIds },
      expiresAt: { $gt: new Date() },
    })

    if (reservations.length !== seatIds.length) {
      return res.status(409).json({
        message: 'Some seats are not reserved or their reservations have expired',
      })
    }

    // 4. מחיר זמני לצורך בדיקות
    const amount = 100

    // 5. יצירת תשלום ראשוני במסד הנתונים
    payment = await Payment.create({
      customerId,
      amount,
      status: 'pending',
    })

    // 6. הכנת הבקשה ל-Grow
    const formData = new FormData()

    formData.append('userId', process.env.GROW_USER_ID)
    formData.append('pageCode', process.env.GROW_PAGE_CODE)
    formData.append('chargeType', '1')
    formData.append('sum', String(amount))
    formData.append('paymentNum', '1')
    formData.append('maxPaymentNum', '1')
    formData.append('description', 'NobleHall tickets')

    formData.append('successUrl', process.env.GROW_SUCCESS_URL)
    formData.append('cancelUrl', process.env.GROW_CANCEL_URL)
    formData.append('notifyUrl', process.env.GROW_NOTIFY_URL)

    // פרטי הלקוח
    formData.append('pageField[fullName]', fullName)
    formData.append('pageField[email]', email)
    formData.append('pageField[phone]', phone)

    // 7. שליחת בקשה ל-Grow
    const response = await fetch(
      'https://sandbox.meshulam.co.il/api/light/server/1.0/createPaymentProcess',
      {
        method: 'POST',
        body: formData,
      },
    )

    const growResponse = await response.json()

    // בדיקה אם Grow הצליחה ליצור תהליך תשלום
    if (growResponse.status !== 1) {
      payment.status = 'failed'
      await payment.save()

      return res.status(400).json({
        message: 'Could not create payment process',
        error: growResponse.err,
      })
    }

    // 8. שמירת מזהה התהליך שהתקבל מ-Grow
    payment.processId = String(growResponse.data.processId)
    await payment.save()

    // 9. החזרת כתובת התשלום לקליינט
    return res.status(200).json({
      message: 'Payment process created successfully',
      paymentId: payment._id,
      paymentUrl: growResponse.data.url,
    })
  } catch (error) {
    // אם כבר נוצר תשלום, נסמן אותו ככושל במקרה של שגיאה
    if (payment) {
      payment.status = 'failed'
      await payment.save()
    }

    console.error('Create payment error:', error)

    return res.status(500).json({
      message: 'Server error while creating payment',
    })
  }
}

export async function createOrder(req, res) {
  try {
    const { reservationIds, paymentId } = req.body

    // if (!reservationIds || !paymentId) {
    //   return res.status(400).json({
    //     message: 'All fields are required',
    //   })
    // }

    // if (!Array.isArray(reservationIds) || reservationIds.length === 0) {
    //   return res.status(400).json({
    //     message: 'At least one reservation is required',
    //   })
    // }

    // const allIds = [...reservationIds, paymentId]

    // const invalidIds = allIds.some((id) => !mongoose.Types.ObjectId.isValid(id))

    // if (invalidIds) {
    //   return res.status(400).json({
    //     message: 'Invalid ID format',
    //   })
    // }

    // const reservations = await SeatReservation.find({
    //   _id: { $in: reservationIds },
    //   eventId:
    //   expiresAt: { $gt: new Date() },
    // })
  } catch (error) {
    console.error(error)

    return res.status(500).json({
      message: 'Server error',
    })
  }
}
