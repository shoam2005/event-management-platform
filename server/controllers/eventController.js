import mongoose from "mongoose";
import Event from "../models/Event.js"
import Seat from "../models/Seat.js";
import SeatReservation from "../models/seatReservation.js";
import Hall from "../models/Hall.js";



function buildEventSeats(hall, eventId) {
  const seats = [];

  for (const zone of hall.zones) {
    for (const row of zone.rows) {
      for (const seat of row.seats) {
        seats.push({
          eventId,
          zoneName: zone.name,
          row: row.rowNumber,
          seatNumber: seat.seatNumber,
          seatType: seat.seatType,
          isActive: true,
        });
      }
    }
  }

  return seats;
}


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
};

// שליפת זמינות מושבים בזמן אמת לאירוע (כולל seatId ונעילות פעילות)
export const getEventAvailability = async (req, res, next) => {
  try {
    const { id } = req.params;

    // בדיקת תקינות מזהה האירוע
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        message: "Invalid event ID format",
      });
    }

    // שליפת האירוע
    const event = await Event.findById(id)
      .select("hallId pricingTiers");

    if (!event) {
      return res.status(404).json({
        message: "Event not found",
      });
    }

    // שליפת מבנה האולם
    const hall = await Hall.findById(event.hallId).lean();

    if (!hall) {
      return res.status(404).json({
        message: "Hall not found",
      });
    }

    const now = new Date();

    // שליפת המושבים והשמירות הפעילות במקביל
    const [seats, activeHolds] = await Promise.all([
      Seat.find({ eventId: id }).lean(),

      SeatReservation.find({
        eventId: id,
        expiresAt: { $gt: now },
      }).lean(),
    ]);

    // מיפוי שמירות לפי מזהה מושב
    const holdBySeatId = new Map(
      activeHolds.map((hold) => [
        String(hold.seatId),
        hold,
      ])
    );

    // בניית נתוני זמינות
    const availability = seats.map((seat) => {
      const hold = holdBySeatId.get(String(seat._id));

      const status = !seat.isActive
        ? "occupied"
        : hold
          ? "held"
          : "available";

      return {
        seatId: String(seat._id),
        zoneName: seat.zoneName,
        rowNumber: seat.row,
        seatNumber: seat.seatNumber,
        seatType: seat.seatType,
        isAccessible: seat.seatType === "accessible",
        status,
        holdId: hold ? String(hold._id) : null,
        holdExpiresAt: hold ? hold.expiresAt : null,
        heldByCustomerId: hold
          ? String(hold.customerId)
          : null,
      };
    });

    // התאמת מבנה האולם למפת הישיבה
    const areas = hall.zones.map((zone) => ({
      name: zone.name,

      rows: zone.rows.map((row) => ({
        rowNumber: row.rowNumber,

        seats: row.seats.map((seat) => ({
          seatNumber: seat.seatNumber,
          seatType: seat.seatType,
          isAccessible: seat.seatType === "accessible",
        })),
      })),
    }));

    return res.status(200).json({
      eventId: String(event._id),
      pricingTiers: event.pricingTiers || [],
      areas,
      seats: availability,
    });

  } catch (error) {
    return next(error);
  }
};

// יצירת אירוע חדש במסד הנתונים
export const createEvent = async (req, res, next) => {
  try {
    const hall = await Hall.findOne({
      name: "Main Hall",
    });

    if (!hall) {
      return res.status(500).json({
        message: "Hall configuration not found",
      });
    }

    const eventData = {
      ...req.body,
      organizerId: req.user.userId,
      hallId: hall._id,
    };

    const newEvent = new Event(eventData);

    const seats = buildEventSeats(
      hall,
      newEvent._id
    );

    // יצירת האירוע והמושבים בטרנזקציה אחת
    await mongoose.connection.transaction(
      async (session) => {
        await newEvent.save({ session });

        await Seat.insertMany(seats, {
          session,
        });
      }
    );

    return res.status(201).json({
      message: "Event created successfully",
      event: newEvent,
      seatsCreated: seats.length,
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