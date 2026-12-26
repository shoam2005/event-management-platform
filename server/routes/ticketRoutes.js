
import express from 'express';
import { getMyTickets, getMyTicketsByEvent } from '../controllers/ticketController.js';
import { verifyToken } from "../middleware/authMiddleware.js";

const router = express.Router();

router.get('/my-tickets', verifyToken, getMyTickets);
router.get('/my-tickets/:id', verifyToken, getMyTicketsByEvent);

export default router;
