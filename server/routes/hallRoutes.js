import express from "express";
import { getSeats, getAreas } from "../controllers/hallController.js";

const router = express.Router();

// נתיב ציבורי לצפייה במפת המושבים באירוע
router.get("/seats", getSeats);

// נתיב לשליפת כל אזורי האולם
router.get("/areas", getAreas);

export default router;