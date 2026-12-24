import express from "express";
import { createOrder, createPayment } from "../controllers/orderController.js";

const router = express.Router();

router.post('/create-payment', createPayment)
router.post("/", createOrder);

export default router;