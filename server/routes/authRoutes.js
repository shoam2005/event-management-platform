import express from 'express'
import {
  register,
  registerOrganizer,
  login,
  getMe,
} from '../controllers/authController.js'
import { verifyToken } from '../middleware/authMiddleware.js'

const router = express.Router()

router.post('/register', register)
router.post('/register/organizer', registerOrganizer)
router.post('/login', login)
router.get('/me', verifyToken, getMe)

export default router
