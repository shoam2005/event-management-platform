import mongoose from "mongoose";
import Seat from "../models/Seat.js";
import SeatReservation from "../models/seatReservation.js";

export async function createHold(req, res) {
  try {
    const { eventId, seatId } = req.body;
    const customerId = req.user?.userId;

    if (!customerId) {
      return res.status(401).json({
        message: "Unauthorized",
      });
    }

    if (!eventId || !seatId) {
      return res.status(400).json({
        message: "eventId and seatId are required",
      });
    }

    if (
      !mongoose.Types.ObjectId.isValid(eventId) ||
      !mongoose.Types.ObjectId.isValid(seatId) ||
      !mongoose.Types.ObjectId.isValid(customerId)
    ) {
      return res.status(400).json({
        message: "Invalid ID format",
      });
    }

    const seat = await Seat.findOne({
      _id: seatId,
      eventId,
    });

    if (!seat) {
      return res.status(404).json({
        message: "Seat not found",
      });
    }

    if (!seat.isActive) {
      return res.status(409).json({
        message: "This seat is not available",
      });
    }

    const now = new Date();

    // ניקוי נעילות שפג תוקפן עבור המושב באירוע הזה
    await SeatReservation.deleteMany({
      eventId,
      seatId,
      expiresAt: { $lte: now },
    });

    const existingReservation = await SeatReservation.findOne({
      eventId,
      seatId,
      expiresAt: { $gt: now },
    });

    if (existingReservation) {
      return res.status(409).json({
        message: "This seat is already reserved",
      });
    }

    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    const reservation = await SeatReservation.create({
      eventId,
      seatId,
      customerId,
      expiresAt,
    });

    return res.status(201).json({
      message: "Seat reserved successfully",
      hold: reservation,
      reservation,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: "This seat is already reserved",
      });
    }

    console.error("Create hold error:", error);

    return res.status(500).json({
      message: "Server error",
    });
  }
}

export async function deleteHold(req, res) {
  try {
    const customerId = req.user?.userId;
    const { id } = req.params;

    if (!customerId) {
      return res.status(401).json({
        message: "Unauthorized",
      });
    }

    let reservation = null;

    if (id) {
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return res.status(400).json({
          message: "Invalid hold ID format",
        });
      }

      reservation = await SeatReservation.findOne({
        _id: id,
        customerId,
      });
    } else {
      const { seatId, eventId } = req.body || {};

      if (!seatId || !eventId) {
        return res.status(400).json({
          message: "Hold ID in params, or seatId and eventId in body, are required",
        });
      }

      if (
        !mongoose.Types.ObjectId.isValid(eventId) ||
        !mongoose.Types.ObjectId.isValid(seatId)
      ) {
        return res.status(400).json({
          message: "Invalid ID format",
        });
      }

      reservation = await SeatReservation.findOne({
        eventId,
        seatId,
        customerId,
      });
    }

    if (!reservation) {
      return res.status(404).json({
        message: "Hold not found or not owned by this customer",
      });
    }

    await SeatReservation.deleteOne({ _id: reservation._id });

    return res.status(200).json({
      message: "Seat hold cancelled successfully",
      deletedHoldId: reservation._id,
    });
  } catch (error) {
    console.error("Delete hold error:", error);

    return res.status(500).json({
      message: "Server error",
    });
  }
}