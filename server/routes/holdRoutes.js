import express from "express";
import { createHold, deleteHold } from "../controllers/holdController.js";

const router = express.Router();

router.post("/", createHold);
router.delete("/", deleteHold);

export default router;