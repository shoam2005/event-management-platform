
import mongoose from 'mongoose'

const ticketSchema = new mongoose.Schema({
  orderId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true
  },
  customerId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true
  },
  eventId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true
  },
  seatId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true
  },
  ticketCode: {
    type: String,
    required: true,
    unique: true
  },
  qrCode: {
    type: String,
    required: true
  },
  status: {
    type: String,
    enum: ['valid', 'used'],
    required: true
  },
  issuedAt: {
    type: Date,
    required: true
  }
})

const Ticket = mongoose.model('Ticket', ticketSchema)

export default Ticket
