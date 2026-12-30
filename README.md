NobleFlow
Conference & Event Management Platform

NobleFlow is a full-stack web application for managing conferences and events in a fixed 500-seat venue. It connects event organizers, venue administrators, and customers through a single platform — from event creation and publication to interactive seat selection, temporary reservations, payment, and digital tickets.

Built as a Full Stack final project using the MERN stack, with a Hebrew, right-to-left (RTL) user interface.
Features
- Public event discovery: A public homepage and event catalog with search and date filtering.
- Authentication and authorization: Registration, login, JWT authentication, and role-based access to protected pages and API endpoints.
- Event management: Create and update events, set prices by seating zone, and submit events for publication approval.
- Venue administration: Review the fixed hall layout, manage event publication, and prevent overlapping event schedules.
- Interactive seating map: View 500 seats across five seating zones, distinguish available, reserved, occupied, and selected seats, and identify accessible seats.
- Dynamic seat selection: Add or remove seats and see the total price update immediately in a floating selection summary.
- Temporary reservations: Reserve selected seats for 10 minutes at checkout, with a countdown based on the server-provided expiration time.
- Payment integration: Calculate the purchase amount on the server and initiate payment through Grow.
- Digital tickets: Generate individual ticket codes and QR codes, provide PDF tickets, and support order confirmation by email through the configured mail service.
- Personal ticket area: View purchased tickets and download ticket PDFs.
- Consistent interface: Shared components, responsive layouts, CSS variables, and the Rubik font.
User Roles
Role	Permissions
Guest	Browse the public homepage and published event catalog, search for events, and register or log in.
Customer	View protected event details, select seats, reserve seats at checkout, purchase tickets, and access personal tickets.
Organizer	Create and manage owned events, define prices by seating zone, and submit events for publication.
Administrator	Review and approve event publication, oversee events, and inspect the fixed hall configuration.
Technology Stack
Layer	Technologies
Frontend	React, Vite, React Router, Context API
Styling	CSS, CSS Modules, Rubik, Lucide React
Backend	Node.js, Express.js, REST API
Database	MongoDB Atlas, Mongoose
Authentication	JSON Web Tokens (JWT), bcryptjs
Payments	Grow
Digital tickets	qrcode, Puppeteer
Email	Nodemailer
Version control	Git, GitHub, GitHub Projects
Architecture
NobleFlow uses a client-server architecture with a React single-page application and an Express REST API. The server separates routing, controllers, business services, middleware, and database models.
```mermaid
flowchart LR
    C["React + Vite Client"] -->|"HTTP / JSON + JWT"| API["Express REST API"]
    API --> S["Controllers & Services"]
    S --> DB["MongoDB Atlas / Mongoose"]
    S --> P["Grow Payment Service"]
    S --> T["QR & PDF Ticket Generation"]
    T --> E["Email / Nodemailer"]
```
The database separates the physical hall layout from individual event seats. This allows every event to use the same venue while maintaining independent prices, availability, reservations, and purchases.
Venue Layout
Zone	Location	Seats
A	Front Center	100
B	Main Center	180
C	Left Wing	60
D	Right Wing	60
E	Rear Mezzanine	100
Total		500
Main Data Models
Model	Responsibility
User	Account information, authentication, and roles.
Hall	Fixed venue layout, including zones, rows, and seats.
Area	Seating zone identification and capacity for event pricing.
Event	Event information, organizer, venue, schedule, publication status, and pricing tiers.
Seat	Individual event-specific seat and its availability.
SeatReservation	Temporary seat hold linked to an event, seat, and customer, with an expiration time.
Order	Purchase record linking a customer, event, selected seats, amount, and payment.
Ticket	Individual digital ticket linked to an order, event, customer, and seat.
Booking & Payment Flow
```mermaid
flowchart TD
    A["Browse published events"] --> B["Log in or register"]
    B --> C["Select available seats"]
    C --> D["Review selected seats and total"]
    D --> E["Checkout: validate seats and create 10-minute holds"]
    E --> F{"Reservations valid?"}
    F -->|"No"| G["Refresh availability / select again"]
    G --> C
    F -->|"Yes"| H["Calculate amount on server"]
    H --> I["Grow payment"]
    I --> J{"Payment verified?"}
    J -->|"Yes"| K["Complete order & issue tickets"]
    K --> L["Personal tickets / PDF / email"]
    J -->|"Failed or cancelled"| M["Handle unsuccessful payment"]
```
Selecting a seat on the map only updates client-side state. A temporary reservation is created when the customer proceeds to checkout. Reservations are validated against event availability, and conflicting holds are prevented through server-side checks and a unique compound database index. Expired reservations are excluded from active holds and cleaned up through a MongoDB TTL index.

The client displays the estimated total, but the server determines the actual purchase amount. An order is completed only after payment verification.
Project Structure
The repository is organized into two main applications:
event-management-platform/
├── client/
│   ├── public/
│   ├── src/
│   │   ├── components/
│   │   ├── context/
│   │   ├── hooks/
│   │   ├── pages/
│   │   ├── services/
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── package.json
│   └── vite.config.js
├── server/
│   ├── config/
│   ├── controllers/
│   ├── middleware/
│   ├── models/
│   ├── routes/
│   ├── scripts/
│   ├── services/
│   ├── .env.example
│   ├── package.json
│   └── server.js
└── README.md
Getting Started
Prerequisites
- Git
- Node.js and npm (use a version compatible with the project's package and lock files)
- A MongoDB Atlas database and an authorized database connection string
- Grow test or production credentials, if testing payments
- SMTP credentials, if testing email delivery
- A Chromium installation compatible with Puppeteer, if generating PDFs
1. Clone the Repository
git clone https://github.com/shoam2005/event-management-platform.git
cd event-management-platform
2. Install Dependencies
Install server dependencies:
cd server
npm ci
Install client dependencies:
cd ../client
npm ci
3. Configure Environment Variables
Create a server/.env file using the repository's .env.example as a starting point. Set the actual database URI and a strong JWT secret.

Example local server configuration:
MONGO_URI=mongodb+srv://<username>:<password>@<cluster>/<database>
JWT_SECRET=replace_with_a_long_random_secret
PORT=3000

GROW_USER_ID=your_grow_user_id
GROW_PAGE_CODE=your_grow_page_code
GROW_SUCCESS_URL=http://localhost:5173/payment/success
GROW_CANCEL_URL=http://localhost:5173/payment/cancel
GROW_NOTIFY_URL=https://your-backend.example/your-payment-notification-route
The payment notification URL above is a placeholder. It must point to the actual backend notification handler and be reachable by Grow. Use the appropriate Grow environment and return URLs for local development or deployment. The exact email variables must match the mail service configuration in the server code.

If needed, configure client/.env so the frontend targets the local API:
VITE_API_URL=http://localhost:3000/api
Security: Never commit real database credentials, JWT secrets, payment keys, SMTP passwords, or .env files. Keep secrets on the server. Variables exposed through Vite are not secret.

4. Initialize Venue Data
A new database needs the fixed hall configuration and matching pricing areas before events can be created. The server's scripts directory contains data initialization utilities, including seedHall.js.

For an empty development database, review the seed script and its target database before running it from server/:
node scripts/seedHall.js
Make sure the pricing areas are initialized according to the current server configuration. Create events using the organizer workflow so their seat records are generated. Do not run reseeding or migration scripts against a database containing real reservations, orders, or tickets without reviewing their effects.
5. Run the Application
Open two separate terminals from the repository root.

Terminal 1 — Backend
cd server
npm run dev
Terminal 2 — Frontend
cd client
npm run dev
Default local addresses:
- Frontend: http://localhost:5173
- Backend: http://localhost:3000
- REST API: http://localhost:3000/api
The payment integration may require additional local callback or redirect configuration. The email and PDF features also require their respective service and browser dependencies to be configured.
Main API Endpoints
The following endpoints are part of the documented core API. For the complete set of routes, including publication approval, reservation release, payment notifications, and PDF downloads, see the current files in server/routes.
Method	Endpoint	Access
POST	/api/auth/register	Public
POST	/api/auth/login	Public
GET	/api/events	Public
GET	/api/events/:id	Authenticated and authorized
GET	/api/events/:id/availability	Authenticated and authorized
GET	/api/events/my-events	Organizer / Admin
POST	/api/events	Organizer / Admin
PUT	/api/events/:id	Event owner / Admin
POST	/api/holds	Authenticated and authorized
Protected requests use the header Authorization: Bearer <token>. The server enforces role, resource ownership, publication, and relevant sales-state restrictions.
Build & Quality Checks
To generate the production frontend build, run:
cd client
npm run build
To check code quality, run the configured lint command separately from both application directories:
npm run lint
Key integration scenarios to verify:
- A guest can browse the public catalog but must log in to access event details.
- Organizer and administrator capabilities follow their respective permissions.
- Seat availability and pricing match the selected event.
- Selecting or removing seats updates the total shown to the customer.
- Two customers cannot reserve the same seat for the same event at the same time.
- Expired or released reservations no longer block valid purchases.
- Successful, failed, and cancelled payments are handled correctly.
- Customers can only access their own tickets; PDF and email delivery work with the configured services.
Deployment
MongoDB Atlas provides cloud database hosting. The frontend build and Node.js backend can be deployed to a compatible hosting platform. Before publishing, configure the production API URL, CORS, server environment variables, Grow return and notification URLs, SMTP service, and Puppeteer runtime requirements.
Development Workflow
The project uses GitHub for version control and collaboration:
- main — main project branch.
- develop — integration branch.
- feature/* and fix/* — separate branches for features and corrections.
- Pull requests, code reviews, and integration checks are used before merging.
About
NobleFlow is an educational Full Stack final project, designed to demonstrate practical software architecture, database modeling, secure API development, React state management, concurrent seat reservations, payment integration, and a complete event ticketing experience.
