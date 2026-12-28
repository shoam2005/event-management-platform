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

// שליפת האירועים של המפיק המחובר – פתוח גם למנהל, שנכנס ללוח המפיק
router.get("/my-events", verifyToken, checkRole("admin", "organizer"), getMyEvents);

// שליפת אירוע של המפיק המחובר בכל מצב (לעריכת טיוטה) – מפיק בלבד
router.get("/my-events/:id", verifyToken, checkRole("organizer"), getMyEventById);

// שליפת אירוע מפורסם לפי מזהה (ציבורי)
router.get("/:id", getEventById);


router.get("/:id/availability", getEventAvailability);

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
