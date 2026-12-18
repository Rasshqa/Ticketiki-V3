# Product Requirements Document (PRD): Ticketiki

| Metadata | Detail |
| :--- | :--- |
| **Nama Produk** | Ticketiki |
| **Kategori** | Multi-Tenant SaaS Event Ticketing & Event Page Builder |
| **Versi Dokumen** | 1.0 |
| **Tech Stack** | Next.js (Fullstack App Router), Neon Postgres (Serverless PostgreSQL) |
| **Target Pengguna** | Super Admin, Event Organizers, Event Staff (Panitia), End-Users (Attendees) |

---

## 1. Visi & Ringkasan Eksekutif

**Ticketiki** adalah platform SaaS *event ticketing* multi-tenant yang dirancang untuk memberikan fleksibilitas penuh kepada Organizer dalam menyelenggarakan acara. Mengusung konsep **"WordPress + Ticketing Engine"**, Organizer dapat membangun halaman event sendiri secara visual (*drag-and-drop* + *custom domain*), mengatur denah kursi dalam tiga mode (Grid, 2D Canvas bebas, atau Hybrid), mengelola panitia dengan pelacakan aktivitas (*audit trail*), serta menjalankan operasional hari-H secara terpadu.

---

## 2. Model Monetisasi (Hybrid SaaS)

| Fitur / Parameter | Starter (Gratis) | Pro (Bulanan/Tahunan) | Enterprise (Custom) |
| :--- | :--- | :--- | :--- |
| **Biaya Langganan** | Rp 0 / bulan | Rp 299.000 / bulan | Custom |
| **Komisi per Tiket** | 5% + biaya payment gateway | 2% + biaya payment gateway | 0% – 1% |
| **Domain Event Page** | Subdomain (`slug.ticketiki.com`) | **Custom Domain** (`eventanda.com`) | Multi Custom Domain + White-label |
| **Custom Seating Mode** | Grid / Matrix & General Admission | Grid, **2D Canvas Bebas, & Hybrid** | Semua mode + Kapasitas Stadion |
| **Akun Staf / Panitia** | Maks. 3 staf per event | Maks. 25 staf per event | Unlimited + Custom Role |
| **Notifikasi E-Ticket** | Email | Email + **WhatsApp Gateway** | Email + WhatsApp Custom Sender |

---

## 3. Role, RBAC & Audit Trail

1. **Super Admin (Pemilik Platform)**
   * Mengelola akun Organizer (verifikasi KYC, suspensi, paket langganan, tarif komisi).
   * Mengelola pencairan dana (*payout*) ke Organizer.
   * Memantau status verifikasi DNS *custom domain* dan moderasi direktori event publik.
2. **Organizer (Pemilik Tenant)**
   * Membuat dan mengatur segala aspek event (detail, harga, promo, *refund*, *waitlist*, *page builder*, *custom seating*).
   * Membuat, mengelola, dan mencabut akun **Event Staff / Panitia** per event.
   * Memantau **Audit Log** dan laporan *real-time* aktivitas setiap panitia.
3. **Event Staff / Panitia (Scoped per Event)**
   * Memiliki akun dan kredensial sendiri yang hanya berlaku pada event yang ditugaskan.
   * **Sub-Role Bawaan:** *Gate Scanner* (scan QR check-in/out), *Box Office* (penjualan OTS & cetak ulang), *Event Ops* (kelola *waitlist*, *refund*, analitik).
   * **Audit Trail Wajib:** Setiap aksi (terutama scan tiket) mencatat `staff_id`, nama panitia, lokasi gate, waktu presisi milidetik, dan informasi perangkat.
4. **User Biasa (Attendee)**
   * Mencari event di direktori publik Ticketiki.
   * Memesan tiket dan memilih kursi/zona secara interaktif.
   * Menerima E-Ticket (QR Code) melalui Dashboard, Email, dan WhatsApp.
   * Mengajukan *refund* atau mendaftar *waitlist*.

---

## 4. Spesifikasi Fitur Utama

### 4.1. Event Discovery & Searching
* Pencarian *full-text* (nama event, lokasi, artis/pembicara, kategori).
* Filter multi-parameter: tanggal, kota, rentang harga, tipe event (Online/Offline/Hybrid), dan ketersediaan tiket.
* Pengaturan visibilitas oleh Organizer: **Public** (tampil di marketplace) atau **Unlisted/Private**.

### 4.2. WordPress-like Page Builder & Custom Domain
* Editor visual *drag-and-drop* berbasis blok JSON (`blocks_json`).
* Blok bawaan: Hero Banner, Countdown Timer, Lineup/Speakers, Rundown, Interactive Seating Map Embed, Ticket Pricing Table, FAQ, Sponsor, Lokasi/Peta, dan Custom HTML/CSS.
* Kustomisasi tema (warna, tipografi, favicon, SEO OpenGraph) per event.
* Dukungan subdomain otomatis (`slug.ticketiki.com`) dan **Custom Domain** dengan verifikasi DNS & SSL otomatis.

### 4.3. Custom Seating Engine (3 Mode)
1. **Grid / Matrix Mode:** Generator baris & kolom otomatis, lorong (*aisle*), kursi disabilitas, dan pewarnaan *tier* harga.
2. **2D Interactive Canvas Mode:** Kanvas 2D bebas untuk menggambar panggung (*stage*), poligon zona *standing*, FOH, dan fasilitas dengan kuota per zona.
3. **Hybrid Mode:** Kombinasi zona *standing* dan blok kursi bernomor dalam satu denah.
* **Seat-Locking:** Penguncian kursi otomatis selama 10 menit (dapat diatur Organizer) saat *checkout* menggunakan transaksi atomik database agar 0% *double-booking*.

### 4.4. Transaksi, Promo, Refund & Waitlist
* **Early-Bird & Multi-Tier Pricing:** Jadwal aktif tiket berbasis waktu atau kuota.
* **Kode Promo & Voucher:** Diskon nominal/persentase, batas kuota global, batas per user, dan batasan tier.
* **Sistem Refund:** Kebijakan *refund* fleksibel per event; persetujuan oleh Organizer/Ops otomatis membatalkan QR lama dan mengembalikan kursi ke stok.
* **Waitlist Otomatis:** Antrean otomatis saat tiket habis; mengirim notifikasi Email/WhatsApp berbatas waktu saat kursi tersedia kembali.

### 4.5. Operasional Hari-H & Analitik
* **QR E-Ticket:** Kode QR ber-tanda tangan kriptografi (HMAC/JWT) dikirim otomatis via Email & WhatsApp.
* **Web Scanner Check-in:** Berjalan di browser mobile (PWA), mendeteksi tiket valid, duplikat (menampilkan nama panitia & jam scan sebelumnya), atau *refund*.
* **Dashboard Analitik & Export CSV:** Laporan penjualan, *check-in rate* per jam/gate, performa promo, serta ekspor CSV/Excel.

---

## 5. Roadmap Implementasi

* **Fase 1 (MVP Core):** Auth multi-role, CRUD Event, Pricing & Promo, Pencarian Event, Payment Gateway, QR E-Ticket (Email), Manajemen Staf & Web Scanner + Audit Trail.
* **Fase 2 (Page Builder & Domain):** Drag-and-Drop Page Builder, Multi-Tenant Middleware (Subdomain & Custom Domain), Analitik & Export CSV.
* **Fase 3 (Seating Engine):** Seat-Locking Engine + 3 Mode Seating (Grid, 2D Canvas, Hybrid).
* **Fase 4 (Operasional Penuh & Billing):** Sistem Refund, Waitlist otomatis, WhatsApp Gateway, Subscription & Payout Super Admin.