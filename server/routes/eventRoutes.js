import express from "express";
import {
    getEvents,
    getMyEvents,
    getMyEventById,
    getEventById,
    createEvent,
    updateEvent,
    submitForApproval,
    getEventAvailability,
    deleteDraftEvent,
    requestEventDeletion,
} from "../controllers/eventController.js";

import { verifyToken } from "../middleware/authMiddleware.js";
import { checkRole } from "../middleware/roleMiddleware.js";

// יצירת Router לניהול נתיבי האירועים
const router = express.Router();

// שליפת כל האירועים שפורסמו (קטלוג ציבורי)
router.get("/", getEvents);

// שליפת האירועים של המפיק המחובר – מפיק בלבד.
// המנהל רואה את כל האירועים דרך GET /api/admin/events
router.get("/my-events", verifyToken, checkRole("organizer"), getMyEvents);

// שליפת אירוע של המפיק המחובר בכל מצב (לעריכת טיוטה) – מפיק בלבד.
// חייב להופיע לפני "/:id", אחרת "my-events" ייתפס כמזהה אירוע
router.get("/my-events/:id", verifyToken, checkRole("organizer"), getMyEventById);

// שליפת פרטי אירוע למשתמש מחובר בלבד. לקוח רואה רק אירוע שפורסם;
// מפיק רואה גם את האירועים שלו, ומנהל רואה כל אירוע
router.get("/:id", verifyToken, getEventById);

// שליפת זמינות מושבים למשתמש מחובר בלבד (אותם כללי צפייה)
router.get(
    "/:id/availability",
    verifyToken,
    getEventAvailability
);

// יצירת אירוע – מפיק בלבד (המנהל מאשר אירועים ואינו יוצר אותם)
router.post("/", verifyToken, checkRole("organizer"), createEvent);

// שליחת טיוטה לאישור המנהל – מפיק בלבד
router.patch(
    "/:id/submit",
    verifyToken,
    checkRole("organizer"),
    submitForApproval
);

// עריכת טיוטה – מפיק בלבד (המנהל אינו עורך תוכן או תמחור)
router.put("/:id", verifyToken, checkRole("organizer"), updateEvent);

// מחיקת טיוטה של המפיק (בלי אישור מנהל) – מפיק בלבד
router.delete("/:id", verifyToken, checkRole("organizer"), deleteDraftEvent);

// בקשת מחיקה/ביטול עם סיבה לאירוע שממתין לאישור או שפורסם – מפיק בלבד
router.post(
    "/:id/deletion-request",
    verifyToken,
    checkRole("organizer"),
    requestEventDeletion
);

export default router;
