
import mongoose from 'mongoose'
import Ticket from '../models/Ticket.js'
import puppeteer from 'puppeteer'

export async function generateTicketPDF({
  ticketId,
  customerId,
  clientOrigin,
  token,
}) {
  let browser

  try {
    // Validate ticket ID
    if (!mongoose.Types.ObjectId.isValid(ticketId)) {
      throw new Error('Invalid ticket ID')
    }

    // Verify ticket ownership
    const ticket = await Ticket.findOne({
      _id: ticketId,
      customerId,
    }).populate('eventId')

    if (!ticket) {
      throw new Error('Ticket not found')
    }

    if (!ticket.eventId) {
      throw new Error('Event information not found')
    }

    // Validate frontend origin
    const allowedOrigins = [
      'http://localhost:5173',
      'http://localhost:5174',
    ]

    if (!allowedOrigins.includes(clientOrigin)) {
      throw new Error('Invalid client origin')
    }

    if (!token) {
      throw new Error('Authentication token is missing')
    }

    browser = await puppeteer.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    })

    const page = await browser.newPage()

    await page.setViewport({
      width: 1200,
      height: 600,
    })

    // Add authentication token to React app
    await page.evaluateOnNewDocument((authToken) => {
      localStorage.setItem('token', authToken)
    }, token)

    // Open existing ticket page
    const eventId = ticket.eventId._id.toString()

    const ticketPageUrl =
      `${clientOrigin}/my-tickets/${eventId}?printTicketId=${ticketId}`

    await page.goto(ticketPageUrl, {
      waitUntil: 'networkidle0',
      timeout: 60000,
    })

    await page.waitForSelector('.event-ticket', {
      timeout: 30000,
    })

    // Wait for fonts and images
    await page.evaluate(async () => {
      await document.fonts.ready

      const images = Array.from(document.images)

      await Promise.all(images.map((img) => {
        if (img.complete) return Promise.resolve()

        return new Promise((resolve) => {
          img.onload = resolve
          img.onerror = resolve
        })
      }))
    })

    // Apply ticket print styling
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

        body:has(.ticket-print-mode) header {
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
    })

    await page.emulateMediaType('print')

    const pdfBuffer = await page.pdf({
      printBackground: true,
      margin: 0,
      pageRanges: '1',
      preferCSSPageSize: true,
    })

    return pdfBuffer

  } finally {
    if (browser) {
      await browser.close()
    }
  }
}
