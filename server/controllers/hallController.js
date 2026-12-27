import Seat from "../models/Seat.js";
import Area from "../models/Area.js";

// שליפת מושבים למפת האולם לפי סינון אופציונלי (eventId, areaId, isActive)
export const getSeats = async (req, res, next) => {
  try {
    const filter = {};

    if (req.query.eventId) { filter.eventId = req.query.eventId; }
    if (req.query.areaId) { filter.areaId = req.query.areaId; }
    if (req.query.isActive !== undefined) {
      filter.isActive = req.query.isActive === "true";
    }

    const seats = await Seat.find(filter).sort({ row: 1, seatNumber: 1 });

    return res.status(200).json({
      count: seats.length,
      seats,
    });
  } catch (error) {
    return next(error);
  }
};

// שליפת כל האזורים באולם
export const getAreas = async (req, res, next) => {
  try {
    const areas = await Area.find().sort({ name: 1 });

    return res.status(200).json({
      count: areas.length,
      areas,
    });
  } catch (error) {
    return next(error);
  }
};