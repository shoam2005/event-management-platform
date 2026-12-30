import mongoose from 'mongoose'
import Ticket from '../models/Ticket.js'
import Event from '../models/Event.js'
import puppeteer from 'puppeteer'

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
  let browser;

  try {
    const { ticketId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(ticketId)) {
      return res.status(400).json({ message: 'Invalid ticket ID' });
    }

    // בדיקת בעלות על הכרטיס
    const ticket = await Ticket.findOne({
      _id: ticketId,
      customerId: req.user.userId,
    }).populate('eventId');

    if (!ticket) {
      return res.status(404).json({ message: 'Ticket not found' });
    }

    if (!ticket.eventId) {
      return res.status(404).json({ message: 'Event information not found' });
    }

    // קבלת כתובת אתר React
    const clientOrigin = req.get('X-Client-Origin');

    const allowedOrigins = [
      'http://localhost:5173',
      'http://localhost:5174',
    ];

    if (!allowedOrigins.includes(clientOrigin)) {
      return res.status(400).json({ message: 'Invalid client origin' });
    }

    // קבלת אסימון ההתחברות של המשתמש
    const authHeader = req.get('Authorization') || '';
    const token = authHeader.startsWith('Bearer ')
      ? authHeader.slice(7)
      : '';

    if (!token) {
      return res.status(401).json({ message: 'Authentication token is missing' });
    }

    browser = await puppeteer.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });

    const page = await browser.newPage();

    await page.setViewport({
      width: 1200,
      height: 600,
    });

    // הכנסת הטוקן לפני טעינת אפליקציית React
    await page.evaluateOnNewDocument((authToken) => {
      localStorage.setItem('token', authToken);
    }, token);

    // פתיחת עמוד הכרטיס הקיים ב-React
    const eventId = ticket.eventId._id.toString();

    const ticketPageUrl =
      `${clientOrigin}/my-tickets/${eventId}?printTicketId=${ticketId}`;

    await page.goto(ticketPageUrl, {
      waitUntil: 'networkidle0',
      timeout: 60000,
    });

    // המתנה להצגת הכרטיס
    await page.waitForSelector('.event-ticket', {
      timeout: 30000,
    });

    // המתנה לטעינת תמונות וגופנים
    await page.evaluate(async () => {
      await document.fonts.ready;

      const images = Array.from(document.images);

      await Promise.all(
        images.map((img) => {
          if (img.complete) return Promise.resolve();

          return new Promise((resolve) => {
            img.onload = resolve;
            img.onerror = resolve;
          });
        })
      );
    });

    // התאמת העמוד להדפסת הכרטיס בלבד
    await page.addStyleTag({
      content: `
        @page {
          size: 297mm 107.7mm;
          margin: 0;
        }

        html,
        body,
        #root {
          margin: 0 !important;
          padding: 0 !important;
          width: 100% !important;
        }

        body:has(.ticket-print-mode) nav {
          display: none !important;
        }

        body:has(.ticket-print-mode) #root > div > main {
          padding: 0 !important;
          margin: 0 !important;
        }

        .ticket-print-mode {
          width: 297mm !important;
          max-width: none !important;
          margin: 0 !important;
          padding: 0 !important;
        }

        .ticket-print-mode .event-ticket {
          width: 297mm !important;
          height: 107.7mm !important;
          aspect-ratio: auto !important;
          border-radius: 0 !important;
          box-shadow: none !important;
        }
      `,
    });

    await page.emulateMediaType('print');

    const pdfBuffer = await page.pdf({
      width: '297mm',
      height: '107.7mm',
      printBackground: true,
      margin: 0,
      pageRanges: '1',
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="ticket-${ticket._id}.pdf"`
    );

    return res.send(pdfBuffer);

  } catch (error) {
    console.error('Error generating ticket PDF:', error);

    return res.status(500).json({
      message: 'Failed to generate ticket PDF',
    });

  } finally {
    if (browser) {
      await browser.close();
    }
  }
}