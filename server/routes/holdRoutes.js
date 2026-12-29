import express from "express";
import { createHold } from "../controllers/holdController.js";
import { verifyToken } from "../middleware/authMiddleware.js";

const router = express.Router();

router.post("/", verifyToken, createHold);

export default router;