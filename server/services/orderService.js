import Order from '../models/Order.js'

export async function createOrder(
  { customerId, eventId, seatIds, totalAmount, paymentId },
  session,
) {
  // יצירת הזמנה ראשונית
  const order = new Order({
    customerId,
    eventId,
    seatIds,
    totalAmount,
    paymentId,
    status: 'pending',
  })

  // שמירת ההזמנה במסגרת הטרנזקציה
  await order.save({ session })

  return order
}
