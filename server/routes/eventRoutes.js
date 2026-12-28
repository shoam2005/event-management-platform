import express from "express";
import {
    getEvents,
    getMyEvents,
    getEventById,
    createEvent,
    updateEvent,
    publishEvent,
    getEventAvailability,
} from "../controllers/eventController.js";

import { verifyToken } from "../middleware/authMiddleware.js";
import { checkRole } from "../middleware/roleMiddleware.js";

// יצירת Router לניהול נתיבי האירועים
const router = express.Router();

// שליפת כל האירועים
router.get("/", getEvents);

// שליפת האירועים של המארגן המחובר
router.get("/my-events", verifyToken, checkRole("admin", "organizer"), getMyEvents);

// שליפת אירוע לפי מזהה
// שליפת פרטי אירוע למשתמש מחובר בלבד
router.get("/:id", verifyToken, getEventById);

// שליפת זמינות מושבים למשתמש מחובר בלבד
router.get(
  "/:id/availability",
  verifyToken,
  getEventAvailability
);
// יצירת אירוע – רק מנהל או מפיק מחוברים יכולים ליצור אירוע
router.post("/", verifyToken, checkRole("admin", "organizer"), createEvent);

// פרסום אירוע – רק מנהל או מפיק מחובר
router.patch(
    "/:id/publish",
    verifyToken,
    checkRole("admin", "organizer"),
    publishEvent
);

// עדכון אירוע – רק מנהל או מפיק מחובר
router.put("/:id", verifyToken, checkRole("admin", "organizer"), updateEvent);

export default router;