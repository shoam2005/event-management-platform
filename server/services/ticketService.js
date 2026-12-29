import QRCode from 'qrcode'
import Counter from '../models/Counter.js'
import Ticket from '../models/Ticket.js'

export async function createTickets(order, session) {
  const issuedAt = new Date()

  // הקצאת מספרים ייחודיים לכל הכרטיסים בהזמנה
  const ticketCodes = await generateTicketCodes(order.seatIds.length)

  // יצירת כרטיס נפרד עבור כל מושב
  const tickets = await Promise.all(
    order.seatIds.map(async (seatId, index) => {
      const ticketCode = ticketCodes[index]

      // יצירת תמונת QR מתוך מספר הכרטיס
      const qrCode = await QRCode.toDataURL(ticketCode)

      return {
        orderId: order._id,
        customerId: order.customerId,
        eventId: order.eventId,
        seatId,
        ticketCode,
        qrCode,
        status: 'valid',
        issuedAt,
      }
    }),
  )

  // שמירת כל הכרטיסים במסגרת הטרנזקציה
  return await Ticket.insertMany(tickets, { session })
}

async function generateTicketCodes(quantity) {
  // בדיקת תקינות כמות הכרטיסים
  if (!Number.isInteger(quantity) || quantity < 1) {
    throw new Error('Invalid ticket quantity')
  }

  // אתחול המונה אם עדיין לא קיים
  try {
    await Counter.updateOne(
      { _id: 'ticketCode' },
      { $setOnInsert: { value: 152433 } },
      { upsert: true },
    )
  } catch (error) {
    // טיפול באתחול המונה במקביל על ידי בקשה אחרת
    if (error.code !== 11000) {
      throw error
    }
  }

  // הגדלת המונה בהתאם לכמות הכרטיסים
  const counter = await Counter.findOneAndUpdate(
    {
      _id: 'ticketCode',
      value: { $lte: 9999999 - quantity },
    },
    { $inc: { value: quantity } },
    { new: true },
  )

  if (!counter) {
    throw new Error('Could not allocate ticket numbers')
  }

  // חישוב מספר הכרטיס הראשון
  const firstNumber = counter.value - quantity + 1

  // החזרת מערך של מספרי הכרטיסים
  return Array.from({ length: quantity }, (_, index) => `#${firstNumber + index}`)
}
