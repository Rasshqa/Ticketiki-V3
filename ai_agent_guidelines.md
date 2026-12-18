# AGENTS.md — Aturan Kerja Agen AI untuk Repositori Ticketiki

Dokumen ini adalah panduan wajib bagi setiap AI coding agent yang bekerja di repositori **Ticketiki**. Patuhi seluruh konvensi arsitektur, keamanan, database, dan sistem desain di bawah ini.

---

## 1. Konteks Proyek & Tech Stack
* **Aplikasi:** Ticketiki (Multi-Tenant SaaS Event Ticketing, Custom Seating, & WordPress-like Page Builder).
* **Framework:** Next.js (App Router, TypeScript strict mode).
* **Database:** Neon Postgres (Serverless PostgreSQL) + Drizzle ORM.
* **Styling:** Tailwind CSS.

---

## 2. Aturan Desain & UI (WAJIB DIPATUHI)
1. **Dilarang Menggunakan Pure White (`#FFFFFF` / `bg-white`):**
   * Gunakan warna **Warm Broken White** untuk latar belakang utama (`#F4F1EC` / `bg-canvas`) dan **Soft Ivory** (`#FAF8F5` / `bg-surface`) untuk kartu, sidebar, dan modal.
2. **Warna Primer Marun + Pola Garis Putih:**
   * Warna utama adalah **Deep Maroon (`#6E1D2B`)** dengan hover `#52131E`.
   * Untuk Hero Banner, Promo Card, dan header E-Ticket, gunakan utility class `.bg-maroon-pinstripe` (pola garis putih tipis `#FAF8F5` dengan opasitas `7%`).
3. **Aksen CTA:** Gunakan **Warm Gold (`#E8B13C`)** untuk tombol aksi pencarian utama (*Search*) dan badge highlight.
4. **Konsistensi Layout:** Pertahankan struktur *left sidebar* permanen, *top header* bersih, *hero banner* dengan *floating search widget*, dan *grid* kartu ber-radius besar (`rounded-2xl` / `rounded-3xl`).

---

## 3. Aturan Keamanan, RBAC & Multi-Tenancy
1. **Isolasi Tenant Ketat:** Setiap query database di Server Action atau API Route untuk dashboard Organizer **WAJIB** memfilter berdasarkan `organizer_id` milik sesi yang sedang aktif. Jangan pernah mempercayai `organizer_id` atau `event_id` dari input client tanpa verifikasi kepemilikan.
2. **Audit Trail Wajib untuk Panitia:**
   * Setiap aksi yang dilakukan oleh `event_staff` (scan tiket, approve refund, override check-in, penjualan OTS) **WAJIB** memanggil helper `recordAuditLog()` di `src/lib/audit.ts` dalam transaksi yang sama.
   * Data audit harus selalu menyertakan `actor_id`, `event_id`, `action`, `entity_id`, dan `timestamp`.
3. **Anti Double-Booking:** Semua operasi penguncian kursi (`seats`) dan pengurangan kuota (`ticket_tiers`) **WAJIB** dijalankan di dalam `db.transaction()` dengan row-level locking (`FOR UPDATE`).

---

## 4. Konvensi Kode & Kualitas
* **TypeScript Strict:** Dilarang menggunakan tipe `any`. Gunakan skema validasi **Zod** untuk semua input Server Actions, API Routes, dan struktur JSON (`blocks_json`, `elements_json`, `refund_policy_json`).
* **Server Components First:** Gunakan React Server Components (RSC) secara default. Tambahkan `'use client'` hanya pada komponen interaktif (Page Builder, Konva Seating Canvas, Web QR Scanner, form interaktif).
* **Error Handling:** Kembalikan respons error yang terstruktur dan aman (jangan bocorkan *stack trace* atau pesan error mentah Postgres ke client).

---

## 5. Checklist Sebelum Menyelesaikan Tugas
Sebelum menandai tugas selesai, agen AI wajib memverifikasi:
- [ ] Tidak ada penggunaan `#FFFFFF` atau `bg-white` pada latar belakang/kartu.
- [ ] Seluruh mutasi data tervalidasi dengan Zod dan memeriksa hak akses RBAC.
- [ ] Aksi sensitif panitia/organizer sudah tercatat di `audit_logs`.
- [ ] Skema database yang diubah sudah sinkron dengan `BACKEND_SCHEMA.md` dan migrasi Drizzle.
- [ ] Tidak ada error TypeScript (`tsc --noEmit`) maupun linter.