import mongoose from "mongoose";
import Seat from "../models/Seat.js";
import SeatReservation from "../models/SeatReservation.js";

// Create a temporary seat hold
export const createHold = async (req, res) => {
  try {
    const { eventId, seatId, customerId } = req.body;

    // Validate IDs
    if (
      !mongoose.Types.ObjectId.isValid(eventId) ||
      !mongoose.Types.ObjectId.isValid(seatId) ||
      !mongoose.Types.ObjectId.isValid(customerId)
    ) {
      return res.status(400).json({ message: "Invalid ID" });
    }

    // Check that the seat exists, belongs to the event and is active
    const seat = await Seat.findOne({
      _id: seatId,
      eventId,
      isActive: true,
    });

    if (!seat) {
      return res.status(404).json({
        message: "Seat not found or inactive",
      });
    }

    const now = new Date();

    // Delete an expired hold for this seat, if one exists
    await SeatReservation.deleteOne({
      eventId,
      seatId,
      expiresAt: { $lte: now },
    });

    // Create a new hold
    const reservation = await SeatReservation.create({
      eventId,
      seatId,
      customerId,
      expiresAt: new Date(now.getTime() + 10 * 60 * 1000),
    });

    return res.status(201).json({
      message: "Seat held successfully",
      reservation,
    });
  } catch (error) {
    // Another customer may have created a hold at the same time
    if (error.code === 11000) {
      return res.status(409).json({
        message: "Seat is already held",
      });
    }

    return res.status(500).json({
      message: "Failed to create hold",
      error: error.message,
    });
  }
};

// Release a seat hold
export const deleteHold = async (req, res) => {
  try {
    const { eventId, seatId, customerId } = req.body;

    if (
      !mongoose.Types.ObjectId.isValid(eventId) ||
      !mongoose.Types.ObjectId.isValid(seatId) ||
      !mongoose.Types.ObjectId.isValid(customerId)
    ) {
      return res.status(400).json({ message: "Invalid ID" });
    }

    const reservation = await SeatReservation.findOneAndDelete({
      eventId,
      seatId,
      customerId,
      expiresAt: { $gt: new Date() },
    });

    if (!reservation) {
      return res.status(404).json({
        message: "Active hold not found",
      });
    }

    return res.status(200).json({
      message: "Hold released successfully",
    });
  } catch (error) {
    return res.status(500).json({
      message: "Failed to release hold",
      error: error.message,
    });
  }
};