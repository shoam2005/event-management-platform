import express from "express";
import { getEventAvailability } from "../controllers/seatController.js";

const router = express.Router();

router.get("/:id/availability", getEventAvailability);

export default router;