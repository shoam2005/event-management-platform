import mongoose from 'mongoose'
import Ticket from '../models/Ticket.js'
import Event from '../models/Event.js'
import { generateTicketPDF } from '../services/ticketPdfService.js'

export async function getMyTickets(req, res) {
  try {
    const customerId = new mongoose.Types.ObjectId(req.user.userId)
    const myTickets = await Ticket.aggregate([
      // 1. שליפת הכרטיסים של המשתמש המחובר
      {
        $match: {
          customerId: customerId,
        },
      },

      // 2. קיבוץ הכרטיסים לפי אירוע וספירתם
      {
        $group: {
          _id: '$eventId',
          ticketsCount: { $sum: 1 },
        },
      },

      // 3. צירוף פרטי האירוע מקולקציית events
      {
        $lookup: {
          from: 'events',
          localField: '_id',
          foreignField: '_id',
          as: 'event',
        },
      },

      // 4. הפיכת מערך האירועים לאובייקט
      {
        $unwind: '$event',
      },

      // 5. בחירת השדות שנחזיר ל-Frontend
      {
        $project: {
          _id: 0,
          eventId: '$_id',
          title: '$event.title',
          image: '$event.image',
          eventDate: '$event.eventDate',
          ticketsCount: 1,
        },
      },

      // 6. מיון לפי תאריך האירוע
      {
        $sort: {
          eventDate: 1,
        },
      },
    ])

    return res.status(200).json(myTickets)
  } catch (error) {
    console.error('Error fetching my tickets:', error)

    return res.status(500).json({
      message: 'Failed to fetch tickets',
      error: error.message,
    })
  }
}

export async function getMyTicketsByEvent(req, res) {
  try {
    const customerId = new mongoose.Types.ObjectId(req.user.userId);
    const eventId = new mongoose.Types.ObjectId(req.params.id);

    // שליפת פרטי האירוע
    const event = await Event.findById(eventId);

    if (!event) {
      return res.status(404).json({
        message: 'Event not found'
      });
    }

    // שליפת הכרטיסים של המשתמש לאירוע
    const tickets = await Ticket.find({
      customerId,
      eventId
    })
      .select('ticketCode qrCode status issuedAt seatId')
      .populate('seatId', 'zoneName row seatNumber');

    if (tickets.length === 0) {
      return res.status(404).json({
        message: 'No tickets found for this event'
      });
    }

    return res.status(200).json({
      event,
      tickets
    });

  } catch (error) {
    console.error('Error fetching event tickets:', error);

    return res.status(500).json({
      message: 'Failed to fetch event tickets',
      error: error.message
    });
  }
}


export async function downloadTicketPDF(req, res) {
  try {
    const { ticketId } = req.params

    const clientOrigin = req.get('X-Client-Origin')

    const authHeader = req.get('Authorization') || ''
    const token = authHeader.startsWith('Bearer ')
      ? authHeader.slice(7)
      : ''

    const pdfBuffer = await generateTicketPDF({
      ticketId,
      customerId: req.user.userId,
      clientOrigin,
      token,
    })

    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="ticket-${ticketId}.pdf"`
    )

    return res.send(pdfBuffer)

  } catch (error) {
    console.error('Error generating ticket PDF:', error)

    const statusCode =
      error.message === 'Invalid ticket ID' ? 400 :
      error.message === 'Ticket not found' ||
      error.message === 'Event information not found' ? 404 :
      error.message === 'Invalid client origin' ? 400 :
      error.message === 'Authentication token is missing' ? 401 :
      500

    return res.status(statusCode).json({
      message: 'Failed to generate ticket PDF',
    })
  }
}
