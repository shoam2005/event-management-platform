import mongoose from 'mongoose'
import Payment from '../models/Payment.js'
import Order from '../models/Order.js'

import { verifyGrowPayment, approveGrowTransaction } from '../services/growService.js'

import { completePurchaseFlow } from '../services/purchaseService.js'

export async function handleGrowNotification(req, res) {
  try {
    const isTest = process.env.GROW_WEBHOOK_TEST === 'true'

    if (!isTest && process.env.GROW_WEBHOOK_ENABLED !== 'true') {
      return res.status(503).json({
        message: 'Webhook is disabled',
      })
    }

    // 1. חילוץ נתוני ההודעה
    const { status, data } = req.body ?? {}

    let transaction

    try {
      transaction = typeof data === 'string' ? JSON.parse(data) : data
    } catch {
      return res.status(400).json({
        message: 'Invalid notification format',
      })
    }

    if (!transaction || typeof transaction !== 'object' || Array.isArray(transaction)) {
      return res.status(400).json({
        message: 'Invalid Grow notification',
      })
    }

    // 2. חילוץ מזהה התשלום שלנו
    const paymentId = transaction.customFields?.cField1

    if (typeof paymentId !== 'string' || !mongoose.Types.ObjectId.isValid(paymentId)) {
      return res.status(400).json({
        message: 'Invalid payment ID',
      })
    }

    // 3. שליפת התשלום
    const payment = await Payment.findById(paymentId).select('+processToken')

    if (!payment) {
      return res.status(404).json({
        message: 'Payment not found',
      })
    }

    // 4. אימות מזהי תהליך התשלום
    if (
      !payment.processId ||
      !payment.processToken ||
      String(transaction.processId) !== String(payment.processId) ||
      transaction.processToken !== payment.processToken
    ) {
      return res.status(400).json({
        message: 'Payment process mismatch',
      })
    }

    // 5. שליפת ההזמנה המתאימה
    const order = await Order.findOne({ paymentId })

    if (!order) {
      return res.status(404).json({
        message: 'Order not found',
      })
    }

    // 6. בדיקה האם ההודעה מתייחסת לתשלום מוצלח
    if (String(status).trim() !== '1' || String(transaction.statusCode).trim() !== '2') {
      return res.status(200).json({
        message: 'Notification does not indicate a successful payment',
      })
    }

    // 7. אימות עצמאי מול Grow
    const paymentResult = await verifyGrowPayment(payment)

    if (paymentResult?.status === 'pending') {
      return res.status(202).json({
        message: 'Payment is still pending',
      })
    }

    if (
      !paymentResult?.transaction ||
      !['paid', 'amount_mismatch'].includes(paymentResult.status) ||
      !paymentResult.transactionId ||
      String(paymentResult.transactionId).startsWith('mock-')
    ) {
      return res.status(502).json({
        message: 'Payment could not be verified',
      })
    }

    // 8. התאמת העסקה להודעה האמיתית שהתקבלה
    if (
      !isTest &&
      (String(transaction.transactionId) !== String(paymentResult.transactionId) ||
        transaction.transactionToken !== paymentResult.transactionToken ||
        Number(transaction.sum) !== paymentResult.amount)
    ) {
      return res.status(409).json({
        message: 'Transaction details mismatch',
      })
    }

    // בדיקה נוספת אם הרכישה כבר הושלמה
    if (
      payment.status === 'success' &&
      (paymentResult.amount !== payment.amount ||
        paymentResult.amount !== order.totalAmount ||
        (!isTest && String(payment.transactionId) !== String(paymentResult.transactionId)))
    ) {
      return res.status(409).json({
        message: 'Completed purchase requires verification',
      })
    }

    // 9. השלמת הרכישה
    const result = await completePurchaseFlow(payment, order, paymentResult)

    // 10. אישור קבלת ההודעה מול Grow
    const refundHandled = ['refunded', 'refund_failed', 'refund_pending'].includes(
      result.body.refundStatus,
    )

    if (!isTest && (result.statusCode === 200 || refundHandled)) {
      await approveGrowTransaction(payment, paymentResult.transaction)

      return res.status(200).json({
        message: 'Grow notification processed',
      })
    }

    return res.status(result.statusCode).json(result.body)
  } catch (error) {
    console.error('Grow notification error:', error.message)

    return res.status(503).json({
      message: 'Could not process Grow notification',
    })
  }
}
