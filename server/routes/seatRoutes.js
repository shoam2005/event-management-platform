import express from "express";
import { getEventAvailability } from "../controllers/seatController.js";
import { verifyToken } from "../middleware/authMiddleware.js";

const router = express.Router();

// משתמש מחובר בלבד. כללי הצפייה זהים ל-GET /api/events/:id/availability
// (לקוח – אירוע שפורסם; מפיק – גם האירועים שלו; מנהל – כל אירוע)
router.get("/:id/availability", verifyToken, getEventAvailability);

export default router;