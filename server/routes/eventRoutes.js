import express from "express";
import {
    getEvents,
    getEventById,
    createEvent,
    updateEvent,
} from "../controllers/eventController.js";

import { verifyToken } from "../middleware/authMiddleware.js";
import { checkRole } from "../middleware/roleMiddleware.js";
import { getEventAvailability } from "../controllers/eventController.js";

// יצירת Router לניהול נתיבי האירועים
const router = express.Router();

// שליפת כל האירועים
router.get("/", getEvents);

// שליפת אירוע לפי מזהה
router.get("/:id", getEventById);


router.get("/:id/availability", getEventAvailability);

// יצירת אירוע – רק מנהל או מפיק מחוברים יכולים ליצור אירוע
router.post("/", verifyToken, checkRole("admin", "organizer"), createEvent);

// עדכון אירוע – רק מנהל או מפיק מחובר
router.put("/:id", verifyToken, checkRole("admin", "organizer"), updateEvent);

export default router;