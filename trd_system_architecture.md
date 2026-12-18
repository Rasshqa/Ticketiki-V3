# Technical Requirements Document (TRD) & Architecture: Ticketiki

Dokumen ini menjelaskan arsitektur sistem, pola konkurensi, routing multi-tenant, dan standar keamanan untuk **Ticketiki** di atas **Next.js Fullstack** dan **Neon Postgres**.

---

## 1. Arsitektur Tingkat Tinggi

```mermaid
flowchart LR
    Client[Browser / Mobile PWA] --> Edge[Next.js Edge Middleware]
    Edge -->|Host: ticketiki.com| MainApp[Marketplace & Dashboard App]
    Edge -->|Host: slug.ticketiki.com / custom.com| TenantApp[Dynamic Event Page Renderer]
    
    MainApp --> SA[Next.js Server Actions / API Routes]
    TenantApp --> SA
    
    SA --> DB[(Neon Postgres - Pooled)]
    SA --> Redis[(Upstash Redis - Lock & Rate Limit)]
    SA --> PG[Payment Gateway: Midtrans/Xendit]
    SA --> Notif[Resend Email & WhatsApp API]
```

---

## 2. Multi-Tenant Routing (Subdomain & Custom Domain)

Menggunakan `middleware.ts` di Next.js:
1. Membaca `req.headers.get('host')`.
2. Jika host adalah domain utama (`ticketiki.com`), teruskan ke route standar (`/`, `/dashboard`, `/admin`, `/scanner`).
3. Jika host adalah subdomain (`konser.ticketiki.com`) atau *custom domain* (`eventanda.com`), lakukan *rewrite* internal ke `/_sites/[domain]/[...path]`.
4. Halaman event menggunakan **ISR (Incremental Static Regeneration)** dengan *on-demand revalidation* (`revalidateTag('event-page-' + eventId)`) setiap kali Organizer menekan tombol **Publish** di Page Builder.

---

## 3. Concurrency & Seat-Locking Engine

Untuk mencegah *double-booking* saat trafik tinggi (*war ticket*):
1. **Atomic Row Lock:** Saat user memilih kursi dan menekan "Lanjut ke Pembayaran", Server Action menjalankan transaksi Neon Postgres:
   ```sql
   SELECT id FROM seats
   WHERE id = ANY($1) AND (status = 'AVAILABLE' OR (status = 'LOCKED' AND locked_until < NOW()))
   FOR UPDATE SKIP LOCKED;
   ```
2. Jika jumlah baris yang berhasil dikunci kurang dari jumlah kursi yang diminta, transaksi di-*rollback* dan user diberi notifikasi bahwa kursi sudah diambil orang lain.
3. Jika berhasil, update `status = 'LOCKED'`, `locked_until = NOW() + interval '10 minutes'`, dan buat record `orders` berstatus `PENDING`.
4. **Auto-Release:** *Cron job* (setiap 1 menit) merilis kursi dengan `status = 'LOCKED' AND locked_until < NOW()` kembali menjadi `AVAILABLE`, serta memicu pengecekan antrean `waitlists`.

---

## 4. Keamanan QR E-Ticket & Audit Panitia

* **QR Payload:** Tidak pernah menyimpan ID tiket mentah secara polos. Payload berupa `ticketId.signature`, di mana `signature = HMAC_SHA256(ticketId + eventId, SERVER_SECRET)`.
* **Otorisasi Panitia:** Setiap permintaan ke endpoint `/api/scanner/verify` wajib:
  1. Memverifikasi sesi login panitia.
  2. Memastikan panitia terdaftar aktif di tabel `event_staff` untuk `event_id` yang sesuai dengan tiket.
  3. Memastikan `permissions_json` panitia mencakup `SCAN_TICKET`.
  4. Mencatat hasil scan ke `ticket_scans` dan `audit_logs` dalam satu transaksi database.

---

## 5. Struktur Direktori Next.js (App Router)

```text
src/
├── app/
│   ├── (marketplace)/          # Homepage, Pencarian Event, My Tickets
│   ├── (dashboard)/
│   │   ├── admin/              # Panel Super Admin
│   │   ├── organizer/          # Panel Organizer (Events, Page Builder, Seating, Staff, Audit)
│   │   └── scanner/            # Web Scanner PWA untuk Panitia
│   ├── _sites/[domain]/        # Multi-tenant Dynamic Event Page Renderer
│   └── api/
│       ├── webhooks/payment/   # Webhook Payment Gateway (verified signature)
│       └── cron/release-seats/ # Pelepas seat-lock kadaluarsa & trigger waitlist
├── components/
│   ├── ui/                     # Komponen dasar (Broken white & Maroon pinstripe theme)
│   ├── page-builder/           # Drag-and-drop editor & block renderers
│   └── seating/                # Konva.js 2D Canvas, Grid generator, Hybrid viewer
├── db/
│   ├── schema.ts               # Skema Drizzle ORM untuk Neon Postgres
│   └── index.ts                # Neon serverless pool connection
└── lib/
    ├── auth.ts                 # Better Auth / Auth.js + RBAC helpers
    ├── audit.ts                # Helper pencatatan immutable audit_logs
    └── qr.ts                   # Generator & verifikator HMAC QR Code
```