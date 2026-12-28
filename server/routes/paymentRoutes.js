import express from 'express'
import { verifyToken } from '../middleware/authMiddleware.js'
import { completePurchase, createPurchase } from '../controllers/paymentController.js'

const router = express.Router()

router.post('/', verifyToken, createPurchase)
router.post('/complete', verifyToken, completePurchase)

export default router