// import express from 'express'
// import { verifyToken } from '../middleware/authMiddleware.js'
// import { completePurchase, createPurchase } from '../controllers/paymentController.js'

// const router = express.Router()

// router.post('/', verifyToken, createPurchase)
// router.post('/complete', verifyToken, completePurchase)

// export default router

import express from 'express'
import multer from 'multer'

import { verifyToken } from '../middleware/authMiddleware.js'

import { createPurchase, completePurchase } from '../controllers/paymentController.js'

import { handleGrowNotification } from '../controllers/growNotificationController.js'

const router = express.Router()

const upload = multer({
  limits: {
    fields: 100,
    fieldSize: 8192,
  },
})

// יצירת רכישה
router.post('/', verifyToken, createPurchase)

// השלמת רכישה
router.post('/complete', verifyToken, completePurchase)

// קבלת הודעה מ-Grow
router.post(
  '/notify',
  express.urlencoded({ extended: true }),
  upload.none(),
  handleGrowNotification,
)

export default router
