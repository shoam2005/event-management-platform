import mongoose from 'mongoose'

const paymentSchema = new mongoose.Schema({
  amount: {
    type: Number,
    required: true,
    min: 0.01,
  },
  processId: {
    type: String,
  },
  processToken: {
    type: String,
    select: false,
  },
  transactionId: {
    type: String,
  },
  transactionToken: {
    type: String,
    select: false,
  },
  status: {
    type: String,
    enum: [
      'pending',
      'success',
      'failed',
      'refund_pending',
      'refunded',
      'refund_failed',
    ],
    required: true,
    default: 'pending',
  },
  paidAt: {
    type: Date,
  },
  refundedAt: {
    type: Date,
  },
}, {
  timestamps: true,
})

const Payment = mongoose.model('Payment', paymentSchema)

export default Payment