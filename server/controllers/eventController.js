import mongoose from "mongoose";
import Event from "../models/Event.js"
import Seat from "../models/Seat.js";
import SeatReservation from "../models/seatReservation.js";






// שליפת כל האירועים ממסד הנתונים
export const getEvents = async (req, res, next) => {
    try {
        const events = await Event.find({
            status: "upcoming",
            eventDate: { $gte: new Date() },
        });

        return res.status(200).json({
            count: events.length,
            events,
        });
    } catch (error) {
        return next(error);
    }

};

// שליפת אירוע מסוים לפי המזהה שלו
export const getEventById = async (req, res, next) => {
    try {
        const { id } = req.params;

        // בדיקה שהמזהה תקין לפני החיפוש במסד הנתונים
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(404).json({
                message: "Event not found",
            });
        }

        const event = await Event.findById(id);

        if (!event) {
            return res.status(404).json({
                message: "Event not found",
            });
        }

        return res.status(200).json({
            event,
        });
    } catch (error) {
        return next(error);
    }

    return res.status(200).json({
      event,
    });
  } catch (error) {
    return next(error);
  }
};

// שליפת זמינות מושבים בזמן אמת לאירוע (כולל seatId ונעילות פעילות)
export const getEventAvailability = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        message: "Invalid event ID format",
      });
    }

    const event = await Event.findById(id).select("pricingTiers");
    if (!event) {
      return res.status(404).json({
        message: "Event not found",
      });
    }

    const now = new Date();
    const [seats, activeHolds] = await Promise.all([
      Seat.find({ eventId: id })
        .populate("areaId", "name zoneName code")
        .lean(),
      SeatReservation.find({
        eventId: id,
        expiresAt: { $gt: now },
      }).lean(),
    ]);

    const holdBySeatId = new Map(
      activeHolds.map((hold) => [String(hold.seatId), hold])
    );

    const availability = seats.map((seat) => {
      const areaObj =
        seat.areaId && typeof seat.areaId === "object" ? seat.areaId : null;
      const zoneName =
        areaObj?.name || areaObj?.zoneName || areaObj?.code || String(seat.areaId);

      const hold = holdBySeatId.get(String(seat._id));
      const status = !seat.isActive ? "occupied" : hold ? "held" : "available";

      return {
        seatId: String(seat._id),
        areaId: areaObj ? String(areaObj._id) : String(seat.areaId),
        zoneName,
        rowNumber: seat.row,
        seatNumber: seat.seatNumber,
        isAccessible: false,
        status,
        holdId: hold ? String(hold._id) : null,
        holdExpiresAt: hold ? hold.expiresAt : null,
        heldByCustomerId: hold ? String(hold.customerId) : null,
      };
    });

    return res.status(200).json({
      eventId: String(event._id),
      pricingTiers: event.pricingTiers || [],
      seats: availability,
    });
  } catch (error) {
    return next(error);
  }
};

// יצירת אירוע חדש במסד הנתונים
export const createEvent = async (req, res, next) => {
  try {
    const eventData = {
      ...req.body,
      organizerId: req.user.userId,
    };

    const newEvent = await Event.create(eventData);

    return res.status(201).json({
      message: "Event created successfully",
      event: newEvent,
    });
  } catch (error) {
    return next(error);
  }
};

// עדכון אירוע קיים לאחר בדיקת הרשאות
export const updateEvent = async (req, res, next) => {
  try {
    const { id } = req.params;

    const event = await Event.findById(id);

    if (!event) {
      return res.status(404).json({
        message: "Event not found",
      });
    }

    const isAdmin = req.user.role === "admin";
    const isOwner = event.organizerId.toString() === req.user.userId;

    if (!isAdmin && !isOwner) {
      return res.status(403).json({
        message: "You can only update your own events",
      });
    }

    const allowedFields = [
      "title",
      "description",
      "image",
      "eventDate",
      "startTime",
      "endTime",
      "status",
      "pricingTiers",
    ];

    const updateData = {};

    allowedFields.forEach((field) => {
      if (req.body[field] !== undefined) {
        updateData[field] = req.body[field];
      }
    });

    const updatedEvent = await Event.findByIdAndUpdate(
      id,
      { $set: updateData },
      { new: true, runValidators: true }
    );

    return res.status(200).json({
      message: "Event updated successfully",
      event: updatedEvent,
    });
  } catch (error) {
    return next(error);
  }
};