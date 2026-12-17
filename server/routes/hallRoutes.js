import express from "express";
import { getSeats } from "../controllers/hallController.js";

const router = express.Router();

// נתיב ציבורי לצפייה במפת המושבים באירוע
router.get("/seats", getSeats);

export default router;