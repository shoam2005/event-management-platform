import express from 'express'
import dotenv from 'dotenv'
import connectDB from './config/db.js'
import hallRoutes from './routes/hallRoutes.js'
import authRoutes from './routes/authRoutes.js'
import eventRoutes from './routes/eventRoutes.js'
import holdRoutes from './routes/holdRoutes.js'
import seatRoutes from './routes/seatRoutes.js'
import ticketRoutes from './routes/ticketRoutes.js'
import paymentRoutes from './routes/paymentRoutes.js'
import adminRoutes from './routes/adminRoutes.js'
import { verifyToken } from './middleware/authMiddleware.js'
import { requireEventOpenForSales } from './middleware/eventSalesGuard.js'
import cors from 'cors'

dotenv.config()

const app = express()
const PORT = process.env.PORT || 3000

const logger = (req, res, next) => {
  // eslint-disable-next-line no-console
  console.log(`${req.method} ${req.url}`)
  next()
}

const errorHandler = (err, req, res, _next) => {
  // eslint-disable-next-line no-console
  console.error(err)
  res.status(500).json({
    message: 'Internal Server Error',
  })
}

app.use(
  cors({
    origin: [
      'http://localhost:5173',
      'http://localhost:5174',
      'https://noblehall-client.vercel.app',
    ],
  }),
)
app.use(express.json())
app.use(logger)

// Authentication routes
app.use('/api/auth', authRoutes)

// Hall routes
app.use('/api/halls', hallRoutes)

// Event routes
app.use('/api/events', eventRoutes)

// Hold routes
// שריון מושבים מותר רק לאירוע מפורסם, לא מבוטל ושעוד לא התחיל.
// הבדיקה רצה לפני holdRoutes, בלי לשנות את הקוד של תהליך הרכישה
app.post('/api/holds', verifyToken, requireEventOpenForSales)
app.use('/api/holds', holdRoutes)

// Seat routes
app.use('/api/seats', seatRoutes)

// Payment routes
app.use('/api/payments', paymentRoutes)

// Ticket routes
app.use('/api/tickets', ticketRoutes)

// Admin routes (admin only)
app.use('/api/admin', adminRoutes)

app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'OK',
    message: 'server is running',
  })
})

app.use((req, res) => {
  res.status(404).json({
    message: 'Route not found',
  })
})

app.use(errorHandler)

const startServer = async () => {
  await connectDB()

  app.listen(PORT, () => {
    // eslint-disable-next-line no-console
    console.log(`Server is running on port ${PORT}`)
  })
}

startServer()
