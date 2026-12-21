import express from "express";
import { createHold } from "../controllers/holdController.js";

const router = express.Router();

router.post("/", createHold);

export default router;