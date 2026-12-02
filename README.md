# College Event & Registration Management System

Assignment 3: a backend platform where college organizers create events and
students register to participate, plus a React frontend.

- `server/` - Node.js + Express + SQLite REST API (JWT auth, bcrypt passwords, roles)
- `client/` - React (Vite) frontend. The Express server serves its build
  (client/dist) so one Node process hosts the whole app. A separate demo build
  (VITE_DEMO=true) with sample browser-only data powers the GitHub Pages preview,
  clearly labeled as a demo.

## Features

- Authentication and roles: student self-registration and login, bcrypt password
  hashing, JWT tokens, roles: `student`, `organizer`, `admin`.
- Event management: create, update and cancel events with title, description,
  category, venue, date, registration deadline and maximum capacity. Upcoming/past
  listing, search by title/category/date. Only organizers (their own events) and
  admins can manage events.
- Registration: students register for upcoming events; duplicate registrations,
  registrations after the deadline and registrations to full events are rejected.
  Students can cancel their own registration until the deadline.
- Organizer dashboard APIs: attendee list per event, total registrations,
  available seats, registration status, attendee search by name or email.
- Security and validation: students see only their own registrations, organizers
  manage only their own events, date/capacity validation, meaningful errors for
  invalid IDs, duplicates and full events.

## API endpoints

| Method | Endpoint | Purpose | Access |
| --- | --- | --- | --- |
| POST | /api/auth/register | Student registration (bcrypt + JWT) | public |
| POST | /api/auth/login | Login, returns JWT | public |
| GET | /api/auth/me | Current user | any role |
| POST | /api/auth/organizers | Create an organizer account | admin |
| POST | /api/events | Create an event | organizer, admin |
| GET | /api/events | List events (`?when=upcoming\|past\|all`, `?q=`, `?category=`, `?date=YYYY-MM-DD`) | public |
| GET | /api/events/:id | Event details (seats, status) | public |
| PUT | /api/events/:id | Update an event | owner organizer, admin |
| POST | /api/events/:id/cancel | Cancel an event | owner organizer, admin |
| POST | /api/events/:id/register | Register for an event | student |
| GET | /api/registrations/my | View own registrations | student |
| GET | /api/events/:id/registrations | Attendees + totals (`?q=` searches name/email) | owner organizer, admin |
| DELETE | /api/registrations/:id | Cancel a registration | owner student (before deadline), admin |

## Setup

```bash
cd server
npm install
cp .env.example .env   # set a long random JWT_SECRET
npm start              # API on http://localhost:3000
```

Create the first admin and organizer accounts (passwords are never hardcoded):

```bash
npm run create-admin -- "Admin Name" admin@college.edu "strong-password"
npm run create-organizer -- "Organizer Name" organizer@college.edu "strong-password"
```

## Tests

```bash
cd server
npm test   # 64 HTTP tests covering every requirement
```

## Frontend

```bash
cd client
npm install
npm run build    # static build in dist/ - the API server serves it at http://localhost:3000
npm run dev      # optional dev server, proxies /api to localhost:3000
```

With the client built, `npm start` in `server/` serves the full app (UI + API) on
http://localhost:3000 - students register/log in, organizers create events and
view attendees, admins add organizers. To host the API and frontend on different
origins, build with `VITE_API_BASE=https://your-api-host npm run build`.
The `gh-pages` branch holds a demo build (`VITE_DEMO=true`, sample data in the
browser, no real login) purely as a visual preview.
