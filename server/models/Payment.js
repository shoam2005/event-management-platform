import mongoose from 'mongoose'

const paymentSchema = new mongoose.Schema({
  customerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  amount: {
    type: Number,
    required: true,
  },
  processId: {
    type: String,
  },
  transactionId: {
    type: String,
  },
  status: {
    type: String,
    enum: ['pending', 'success', 'failed'],
    required: true,
    default: 'pending',
  },
  paidAt: {
    type: Date,
  },
})

const Payment = mongoose.model('Payment', paymentSchema)

export default Payment