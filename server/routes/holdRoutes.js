import express from "express";
import { createHold, deleteHold } from "../controllers/holdController.js";
import { verifyToken } from "../middleware/authMiddleware.js";

const router = express.Router();

router.post("/", verifyToken, createHold);
router.delete("/:id", verifyToken, deleteHold);
router.delete("/", verifyToken, deleteHold);

export default router;