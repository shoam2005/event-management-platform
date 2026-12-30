
import mongoose from "mongoose";
import Event from "../models/Event.js";
import Seat from "../models/Seat.js";
import SeatReservation from "../models/SeatReservation.js";
import Hall from "../models/Hall.js";
import Area from "../models/Area.js";

// יצירת מושבים עבור כנס חדש לפי מבנה האולם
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

// בדיקה האם המשתמש רשאי לצפות באירוע
function canViewEvent(event, user) {
  if (!user) return false;

  const isAdmin = user.role === "admin";

  const isOwner =
    user.role === "organizer" &&
    String(event.organizerId) === String(user.userId);

  const isPublished =
    event.publicationStatus === "published" ||
    event.publicationStatus === undefined;

  return isAdmin || isOwner || isPublished;
}

// שליפת אירועים שפורסמו כולל פרטי האזורים והתמחור
// שליפת אירועים שפורסמו עבור הקטלוג הציבורי
export const getEvents = async (req, res, next) => {
  try {
    const events = await Event.find({
      status: "upcoming",
      eventDate: { $gte: new Date() },
      $or: [
        { publicationStatus: "published" },
        { publicationStatus: { $exists: false } },
      ],
    })
      .select("_id title description image eventDate startTime endTime")
      .sort({ eventDate: 1 })
      .lean();

    return res.status(200).json({
      count: events.length,
      events,
    });

  } catch (error) {
    return next(error);
  }
};

// שליפת כל האירועים של המארגן המחובר
export const getMyEvents = async (req, res, next) => {
  try {
    const events = await Event.find({
      organizerId: req.user.userId,
    })
      .sort({ createdAt: -1 })
      .populate("pricingTiers.areaId", "name capacity");

    return res.status(200).json({
      count: events.length,
      events,
    });
  } catch (error) {
    return next(error);
  }
};

// שליפת אירוע לפי מזהה כולל פרטי האזורים והתמחור
// שליפת פרטי אירוע לאחר בדיקת הרשאות
export const getEventById = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(404).json({
        message: "Event not found",
      });
    }

    const event = await Event.findById(id).populate(
      "pricingTiers.areaId",
      "name capacity"
    );

    if (!event || !canViewEvent(event, req.user)) {
      return res.status(404).json({
        message: "Event not found",
      });
    }

    return res.status(200).json({ event });

  } catch (error) {
    return next(error);
  }
};

// שליפת זמינות מושבים בזמן אמת לאירוע
export const getEventAvailability = async (req, res, next) => {
  try {
    const { id } = req.params;
    const customerId = req.user?.userId;

    // בדיקת תקינות מזהה האירוע
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        message: "Invalid event ID format",
      });
    }

    // שליפת האירוע, כולל מזהה האולם ופרטי אזורי התמחור
    const event = await Event.findById(id)
      .select("hallId pricingTiers organizerId publicationStatus")
      .populate("pricingTiers.areaId", "name capacity");

    if (!event || !canViewEvent(event, req.user)) {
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

    // שליפת המושבים והנעילות הפעילות במקביל
    const [seats, activeHolds] = await Promise.all([
      Seat.find({ eventId: id }).lean(),

      SeatReservation.find({
        eventId: id,
        expiresAt: { $gt: now },
      }).lean(),
    ]);

    // מיפוי נעילות לפי מזהה מושב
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

      // בדיקה האם המושב נעול עבור המשתמש המחובר
      const isHeldByMe = Boolean(
        status === "held" &&
        customerId &&
        String(hold.customerId) === String(customerId)
      );

      return {
        seatId: String(seat._id),
        zoneName: seat.zoneName,
        rowNumber: seat.row,
        seatNumber: seat.seatNumber,
        seatType: seat.seatType,
        isAccessible: seat.seatType === "accessible",
        status,
        isHeldByMe,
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

// יצירת אירוע חדש כטיוטה לאחר בדיקת תקינות האזורים והמחירים
export const createEvent = async (req, res, next) => {
  try {
    // חיפוש האולם שבו יתקיים האירוע
    const hall = await Hall.findOne({
      name: "Main Hall",
    });

    if (!hall) {
      return res.status(500).json({
        message: "Hall configuration not found",
      });
    }

    const pricingTiers = req.body.pricingTiers;

    // בדיקה שנשלחו אזורי תמחור
    if (!Array.isArray(pricingTiers) || pricingTiers.length === 0) {
      return res.status(400).json({
        message: "Event must have at least one pricing tier",
      });
    }

    // בדיקה שכל אזור מכיל מזהה תקין ומחיר חיובי
    for (const tier of pricingTiers) {
      if (
        !tier.areaId ||
        !mongoose.Types.ObjectId.isValid(tier.areaId) ||
        !Number.isFinite(tier.price) ||
        tier.price <= 0
      ) {
        return res.status(400).json({
          message:
            "Each pricing tier must have a valid areaId and a positive price",
        });
      }
    }

    // בדיקה שאין אזור שמופיע יותר מפעם אחת
    const areaIds = pricingTiers.map((tier) => String(tier.areaId));

    if (new Set(areaIds).size !== areaIds.length) {
      return res.status(400).json({
        message: "An area can only appear once in pricing tiers",
      });
    }

    // בדיקה שכל האזורים קיימים במסד הנתונים
    const existingAreas = await Area.find({
      _id: { $in: areaIds },
    }).select("_id");

    if (existingAreas.length !== areaIds.length) {
      return res.status(400).json({
        message: "One or more areas do not exist",
      });
    }

    const eventData = {
      title: req.body.title,
      description: req.body.description,
      image: req.body.image,
      eventDate: req.body.eventDate,
      startTime: req.body.startTime,
      endTime: req.body.endTime,
      status: req.body.status || "upcoming",
      pricingTiers,
      agenda: req.body.agenda || [],
      organizerId: req.user.userId,
      hallId: hall._id,
      publicationStatus: "draft",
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
// פרסום אירוע קיים לאחר בדיקת הרשאות
export const publishEvent = async (req, res, next) => {
  try {
    const { id } = req.params;

    // בדיקת תקינות מזהה האירוע
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        message: "Invalid event ID",
      });
    }

    const event = await Event.findById(id);

    if (!event) {
      return res.status(404).json({
        message: "Event not found",
      });
    }

    // רק מנהל או המארגן שיצר את האירוע רשאים לפרסם
    const isAdmin = req.user.role === "admin";
    const isOwner = event.organizerId.toString() === req.user.userId;

    if (!isAdmin && !isOwner) {
      return res.status(403).json({
        message: "You can only publish your own events",
      });
    }

    event.publicationStatus = "published";
    await event.save();

    return res.status(200).json({
      message: "Event published successfully",
      event,
    });
  } catch (error) {
    return next(error);
  }
};

// עדכון אירוע לאחר בדיקת הרשאות ותקינות נתוני התמחור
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

    // בדיקת תקינות התמחור רק אם נשלח עדכון למחירים
    if (req.body.pricingTiers !== undefined) {
      const pricingTiers = req.body.pricingTiers;

      if (!Array.isArray(pricingTiers) || pricingTiers.length === 0) {
        return res.status(400).json({
          message: "Event must have at least one pricing tier",
        });
      }

      for (const tier of pricingTiers) {
        if (
          !tier.areaId ||
          !mongoose.Types.ObjectId.isValid(tier.areaId) ||
          !Number.isFinite(tier.price) ||
          tier.price <= 0
        ) {
          return res.status(400).json({
            message:
              "Each pricing tier must have a valid areaId and a positive price",
          });
        }
      }

      const areaIds = pricingTiers.map((tier) => String(tier.areaId));

      if (new Set(areaIds).size !== areaIds.length) {
        return res.status(400).json({
          message: "An area can only appear once in pricing tiers",
        });
      }

      const existingAreas = await Area.find({
        _id: { $in: areaIds },
      }).select("_id");

      if (existingAreas.length !== areaIds.length) {
        return res.status(400).json({
          message: "One or more areas do not exist",
        });
      }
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
