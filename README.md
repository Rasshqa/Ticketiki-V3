<p align="center">
  <img src="public/logo-full.png" alt="Ticketiki Logo" width="200" />
</p>

<h1 align="center">Ticketiki V3</h1>

<p align="center">
  Platform SaaS Multi-Tenant Event Ticketing dengan Custom Seating, Drag-and-Drop Page Builder, Midtrans Snap, Google OAuth, dan Web QR Scanner.
</p>

---

## Tech Stack

- **Frontend:** Next.js 15 (App Router, React 19, TypeScript), Tailwind CSS v4, Leaflet + OpenStreetMap, jsQR
- **Backend:** Next.js Route Handlers, Next.js Multi-Tenant Middleware, Zod, RBAC
- **Database:** PostgreSQL (Neon Postgres compatible) + Drizzle ORM
- **Auth:** Custom DB-backed Session Auth (`scrypt` + `HttpOnly` cookie) & Google OAuth 2.0 (PKCE)
- **Payment:** Midtrans Payment Gateway (Snap API, Core API status sync, SHA-512 Webhook)

---

## Quick Start

```bash
pnpm install
cp .env.example .env.local   # Isi DATABASE_URL, SESSION_SECRET, Midtrans & Google OAuth keys
pnpm db:push
pnpm db:seed
pnpm db:seed:docs
pnpm dev
```

---

## Dokumentasi Screenshot

### 1. Landing Page (Desktop & Mobile)

| Desktop | Mobile |
| :---: | :---: |
| ![Landing Page Desktop](docs/screenshots/01-landing.png) | ![Landing Page Mobile](docs/screenshots/15-mobile-landing.png) |

### 2. Login & Registrasi (Email / Google OAuth)

![Login & Google OAuth](docs/screenshots/02-login-google.png)

### 3. Detail Event & Peta Lokasi

![Detail Event](docs/screenshots/03-pilih-event.png)
![Peta Lokasi Event](docs/screenshots/14-public-map.png)

### 4. Pilih Kursi Interaktif (Desktop & Mobile)

| Desktop | Mobile |
| :---: | :---: |
| ![Pilih Kursi Desktop](docs/screenshots/04-pilih-kursi.png) | ![Pilih Kursi Mobile](docs/screenshots/16-mobile-seating.png) |

### 5. Checkout & Midtrans Snap

![Checkout & Midtrans](docs/screenshots/05-checkout-midtrans.png)
![Pembayaran Lunas](docs/screenshots/06-pembayaran-lunas.png)

### 6. E-Ticket (My Tickets)

![E-Ticket QR](docs/screenshots/07-eticket.png)

### 7. Web Gate Scanner Panitia (Desktop & Mobile)

| Desktop | Mobile |
| :---: | :---: |
| ![Gate Scanner Desktop](docs/screenshots/08-gate-scanner.png) | ![Gate Scanner Mobile](docs/screenshots/17-mobile-scanner.png) |

### 8. Organizer Studio (Jadwal, Live Location Picker, Page Builder & Seating Studio)

![Jadwal & Live Location Picker](docs/screenshots/09-organizer-maps.png)
![Visual Page Builder](docs/screenshots/10-page-builder.png)
![Custom Seating Studio](docs/screenshots/11-seating-studio.png)

### 9. Panel Super Admin & Custom Error Page

![Super Admin Dashboard](docs/screenshots/12-super-admin.png)
![Custom Error 404](docs/screenshots/13-custom-error.png)
