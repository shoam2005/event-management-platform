import mongoose from 'mongoose'

const orderSchema = new mongoose.Schema({
  customerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  eventId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Event',
    required: true,
  },
  seatIds: {
    type: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Seat',
      required: true,
    }],
    required: true,
    validate: {
      validator: function (seatIds) {
        return (
          seatIds.length > 0 &&
          new Set(seatIds.map(String)).size === seatIds.length
        )
      },
      message: 'Seat IDs must not be empty or duplicated',
    },
  },
  totalAmount: {
    type: Number,
    required: true,
    min: 0.01,
  },
  paymentId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Payment',
    required: true,
    unique: true,
  },
  status: {
    type: String,
    enum: ['pending', 'confirmed', 'cancelled'],
    required: true,
    default: 'pending',
  },
  ticketEmailSent: {
    type: Boolean,
    default: false,
  },
}, {
  timestamps: true,
})

const Order = mongoose.model('Order', orderSchema)

export default Order