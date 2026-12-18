# App Flow & User Flow: Ticketiki

Dokumen ini memetakan alur interaksi utama untuk seluruh peran pengguna di dalam ekosistem **Ticketiki**.

---

## 1. Alur Attendee (User Biasa): Pencarian hingga Check-in

```mermaid
flowchart TD
    A[Buka Ticketiki / Custom Domain] --> B{Akses dari mana?}
    B -->|Marketplace| C[Cari & Filter Event di Homepage]
    C --> D[Buka Halaman Event Custom]
    B -->|Direct / Custom Domain| D
    D --> E{Tipe Seating Event?}
    E -->|General Admission| F[Pilih Tier & Jumlah Tiket]
    E -->|Grid / 2D Canvas / Hybrid| G[Pilih Kursi / Zona di Peta Interaktif]
    G --> H[Seat-Locking Aktif 10 Menit]
    F --> I[Isi Form Peserta & Kode Promo]
    H --> I
    I --> J[Checkout & Pembayaran via Payment Gateway]
    J -->|Berhasil| K[Generate QR E-Ticket & Kirim Email/WA]
    J -->|Gagal / Expired| L[Lepas Kunci Kursi -> Status AVAILABLE]
    K --> M[Hari-H: Tunjukkan QR di Gate]
    M --> N[Panitia Scan QR -> Check-in Sukses]
```

### Alur Alternatif: Waitlist & Refund
* **Waitlist:** Jika tier/zona berstatus `SOLD OUT` -> User klik **"Join Waitlist"** -> Isi Email & WhatsApp -> Masuk antrean -> Saat ada kursi kosong, sistem kirim tautan klaim (berlaku 30 menit) -> User *checkout*.
* **Refund:** User buka **"My Tickets"** -> Pilih tiket -> Klik **"Ajukan Refund"** (jika sesuai kebijakan event) -> Organizer/Staff Ops meninjau -> Jika disetujui: status tiket menjadi `REFUNDED`, dana diproses, dan kursi dilepas ke stok/waitlist.

---

## 2. Alur Organizer: Setup Event, Page Builder & Seating

```mermaid
flowchart TD
    A[Login Dashboard Organizer] --> B[Buat Event Baru]
    B --> C[Konfigurasi Dasar: Info, Jadwal, Kebijakan Refund]
    C --> D[Setup Tiket: Multi-Tier, Early-Bird, Kode Promo]
    D --> E{Pilih Mode Seating}
    E -->|None| F[Lanjut ke Page Builder]
    E -->|Grid / Matrix| G[Generate Baris, Kolom & Lorong]
    E -->|2D Canvas / Hybrid| H[Gambar Stage, Zona Standing & Blok Kursi]
    G --> F
    H --> F
    F[Drag-and-Drop Page Builder & Tema] --> I[Atur Domain: Subdomain / Custom Domain]
    I --> J[Tambah Staf/Panitia & Tetapkan Gate/Role]
    J --> K[Publish Event -> Revalidate Cache]
```

---

## 3. Alur Event Staff (Panitia): Check-in & Audit Trail

```mermaid
sequenceDiagram
    actor Attendee
    actor Staff as Panitia (Gate Scanner)
    participant App as Ticketiki Web Scanner
    participant DB as Neon Postgres

    Staff->>App: Login dengan Akun Panitia (Scoped ke Event)
    Staff->>App: Pilih Pos Jaga (misal: Gate Utara)
    Attendee->>Staff: Tunjukkan QR E-Ticket
    Staff->>App: Scan QR Code
    App->>DB: Verifikasi HMAC Token & Cek Status Tiket
    alt Tiket Valid & Belum Check-in
        DB-->>DB: Update status = CHECKED_IN
        DB-->>DB: Insert ke ticket_scans & audit_logs (staff_id, gate, timestamp)
        DB-->>App: 200 OK (Nama Peserta, Tier, Nomor Kursi)
        App-->>Staff: Layar Hijau + Bunyi Beep Sukses
    else Tiket Sudah Dipakai (Duplikat)
        DB-->>App: Insert ke ticket_scans (result: DUPLICATE)
        DB-->>App: 409 Conflict (Info: Sudah di-scan oleh Panitia X jam HH:MM)
        App-->>Staff: Layar Merah + Peringatan Duplikat
    else Tiket Tidak Valid / Refunded
        DB-->>App: 400 Bad Request
        App-->>Staff: Layar Merah (Tiket Tidak Valid)
    end
```

---

## 4. Alur Super Admin: Manajemen Tenant & Payout

1. **Verifikasi Organizer:** Organizer mendaftar & unggah dokumen KYC -> Super Admin meninjau di panel admin -> Approve -> Organizer dapat menerima pembayaran.
2. **Custom Domain:** Organizer memasukkan domain (misal `festivalku.id`) -> Sistem menampilkan instruksi CNAME -> Cron/Trigger mengecek DNS -> SSL aktif -> Domain live.
3. **Payout:** Event selesai -> Dana *escrow* dihitung otomatis (Total Penjualan - Komisi Platform - Refund) -> Super Admin menyetujui *disbursement* -> Dana masuk rekening Organizer.