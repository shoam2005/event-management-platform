// import mongoose from 'mongoose'
// import SeatReservation from '../models/seatReservation.js'

// export async function createOrder(req, res) {
//   try {
//     const { reservationIds, paymentId } = req.body

//     if (!reservationIds || !paymentId) {
//       return res.status(400).json({
//         message: 'All fields are required',
//       })
//     }

//     if (!Array.isArray(reservationIds) || reservationIds.length === 0) {
//       return res.status(400).json({
//         message: 'At least one reservation is required',
//       })
//     }

//     const allIds = [...reservationIds, paymentId]

//     const invalidIds = allIds.some((id) => !mongoose.Types.ObjectId.isValid(id))

//     if (invalidIds) {
//       return res.status(400).json({
//         message: 'Invalid ID format',
//       })
//     }

//     const reservations = await SeatReservation.find({
//       _id: { $in: reservationIds },
//       eventId: 
//       expiresAt: { $gt: new Date() },
//     })
//   } catch (error) {
//     console.error(error)

//     return res.status(500).json({
//       message: 'Server error',
//     })
//   }
// }
