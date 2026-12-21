import mongoose from 'mongoose'

const connectDB = async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI)
    console.log('Connected database:', mongoose.connection.name)
    // eslint-disable-next-line no-console
    console.log('MongoDB connected successfully!')
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('MongoDB connection failed:', error.message)
    process.exit(1)
  }
}

export default connectDB
