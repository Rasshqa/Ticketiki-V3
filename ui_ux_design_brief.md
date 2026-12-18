# UI/UX Design Brief: Ticketiki

Dokumen ini mendefinisikan sistem desain visual, tata letak, dan panduan antarmuka **Ticketiki** yang diadaptasi dari referensi desain modern (*sidebar-driven discovery layout*) dengan identitas warna **Marun berpola garis putih halus** dan latar belakang **Warm Broken White**.

---

## 1. Filosofi & Arah Visual

* **Elegan, Hangat, dan Berwibawa:** Menggunakan warna **Deep Maroon** sebagai warna primer yang dipadukan dengan **pola garis putih halus (*fine pinstripe pattern*)** untuk memberikan kesan eksklusif layaknya tiket premium/VIP, tanpa terasa berat.
* **Nyaman di Mata (Anti-Pure White):** Menghindari warna putih murni (`#FFFFFF`) pada latar belakang utama dan kartu. Menggunakan palet **Warm Broken White / Soft Alabaster** yang serasi dengan nada hangat marun sehingga nyaman dilihat dalam durasi lama.
* **Struktur Bersih & Terorganisir:** Mengikuti struktur referensi: navigasi samping permanen (*left sidebar*), *top header* minimalis, *hero banner* ber-radius besar dengan *floating search widget* terintegrasi, serta *grid* kartu event yang lapang.

---

## 2. Sistem Warna (Color Palette)

| Peran Warna | Nama Token | Kode Hex | Penggunaan |
| :--- | :--- | :--- | :--- |
| **Background Utama** | `bg-canvas` | `#F4F1EC` | Latar belakang utama halaman (*warm broken white / linen*). |
| **Surface / Card** | `bg-surface` | `#FAF8F5` | Kartu event, sidebar, topbar, *floating search box* (soft ivory, bukan `#FFFFFF`). |
| **Surface Elevated** | `bg-surface-alt` | `#EFEBE4` | Input field background, hover state di sidebar, divider halus. |
| **Primary (Maroon)** | `brand-maroon` | `#6E1D2B` | Hero banner, tombol primer, tab aktif, aksen brand utama. |
| **Primary Hover / Dark** | `brand-maroon-dark` | `#52131E` | Hover state tombol primer, tombol Sign In pill, teks judul aksen. |
| **Accent CTA (Warm Gold)** | `accent-gold` | `#E8B13C` | Tombol utama **Search →** pada hero widget, badge rating/highlight. |
| **Text Primary** | `text-primary` | `#231A1C` | Judul utama, heading, teks penting (charcoal dengan hint marun). |
| **Text Secondary** | `text-secondary` | `#665A5C` | Subjudul, lokasi event, label form, metadata. |
| **Border Subtle** | `border-subtle` | `#E4DDD5` | Garis pemisah kartu, input border, pemisah sidebar. |
| **Status Semantic** | `status-success` / `error` | `#2E7D5B` / `#C0392B` | Status kursi tersedia (`AVAILABLE`), check-in sukses, dan peringatan. |

### Pola Garis Putih Halus (Maroon Pinstripe Pattern)
Diterapkan pada **Hero Banner**, **Promo Card di Sidebar**, dan **Header E-Ticket**:
```css
.bg-maroon-pinstripe {
  background-color: #6E1D2B;
  background-image: repeating-linear-gradient(
    -45deg,
    rgba(250, 248, 245, 0.07) 0px,
    rgba(250, 248, 245, 0.07) 1px,
    transparent 1px,
    transparent 14px
  );
}
```
*(Catatan: Opasitas garis putih dijaga di kisaran `6%–9%` menggunakan `#FAF8F5` agar pola garis terlihat elegan dan tidak mengganggu keterbacaan tipografi putih di atasnya).*

---

## 3. Tipografi

* **Font Utama (Headings & UI):** `Plus Jakarta Sans` atau `Inter` — geometris, bersih, sangat terbaca untuk harga tiket dan label kursi.
* **Font Monospace (Kode Tiket & Audit Log):** `JetBrains Mono` — untuk nomor kursi (`VIP-A12`), kode promo, dan timestamp audit panitia.
* **Skala Utama:**
  * Hero Headline: `36px–44px` (SemiBold/Bold, tracking `-0.02em`, warna `#FAF8F5`).
  * Section Title: `22px–24px` (SemiBold, warna `#231A1C`).
  * Card Title: `16px–18px` (SemiBold).
  * Body & Metadata: `14px` (Regular/Medium).

---

## 4. Adaptasi Struktur Layout (Berdasarkan Referensi Gambar)

### 4.1. Kerangka Utama (App Shell)
* **Left Sidebar (`240px`, background `#FAF8F5`, border kanan `1px solid #E4DDD5`):**
  * **Brand Logo** di kiri atas: Ikon tiket marun + teks **Ticketiki**.
  * **Navigasi Utama:** *Explore Events*, *Concerts & Music*, *Seminars & Tech*, *Saved Events*.
  * **Navigasi Sekunder:** *My Tickets*, *Organizer Studio*, *Venue Map*, *Promo Deals*.
  * **Promo Widget Card (Bawah Sidebar):** Kartu ber-radius `16px` dengan `.bg-maroon-pinstripe`, mengajak pengguna menjadi Organizer (*"Host Your Own Event with Custom Page & Seating"*).
  * **Footer Sidebar:** Tombol *Log out* & tautan legal (*Company, Contact, Help, Terms, Privacy*).
* **Top Header (`68px`, background `#FAF8F5`):**
  * Menu horizontal tengah: *Discover*, *My Tickets*, *For Organizers*, *Pricing*, *More*.
  * Kanan: Pemilih mata uang/bahasa (*IDR*) berbentuk pill, dan tombol **Sign in** berbentuk pill warna `#231A1C` (atau `#52131E`) dengan ikon profil.

### 4.2. Hero Banner & Floating Search Widget
* **Container Hero:** Sudut membulat besar (`rounded-3xl` / `24px`), menggunakan `.bg-maroon-pinstripe`, padding lega (`32px–40px`).
* **Social Proof Bar:** Tumpukan avatar melingkar (`50+`) + teks *"1.200+ tickets booked in the past hour"*.
* **Headline:** *"Discover & Book Unforgettable Events with Custom Seating"*.
* **Floating Search Widget (di dalam Hero):**
  * Tab di bagian atas widget (*All Events*, *Seated Concerts*, *Workshops*): Tab aktif berwarna `#6E1D2B` (marun) dengan teks `#FAF8F5`, tab inaktif `#FAF8F5`.
  * Container pencarian utama berwarna `#FAF8F5` (`rounded-2xl`), berisi input bersebelahan: *Event / Artist*, *City / Venue*, *Date*, *Category*, serta tombol **Search →** berwarna **Warm Gold (`#E8B13C`)** dengan teks gelap `#231A1C` berbentuk pill di kanan bawah.

### 4.3. Event Discovery Grid
* Header section: Judul (*"Trending Events Near You"*) di kiri + tombol panah bulat (*Prev / Next*) di kanan.
* **Event Card (`rounded-2xl`, background `#FAF8F5`, border `1px solid #E4DDD5`, shadow sangat halus):**
  * Foto event rasio `16:10` dengan sudut membulat (`rounded-xl`).
  * Judul event, lokasi dengan ikon pin marun, tanggal, serta badge status/harga di bagian bawah (menggunakan aksen `#E8B13C` untuk badge *Early Bird / Best Seller*).

---

## 5. Panduan UI Khusus Modul Kompleks

1. **Custom Seating Viewer (Pembeli):**
   * Latar kanvas `#F4F1EC` agar warna kursi kontras.
   * Warna status kursi: `AVAILABLE` (sesuai warna tier), `SELECTED` (`#6E1D2B` + ring emas `#E8B13C`), `LOCKED` (abu-abu hangat `#C9C2BA`), `SOLD` (`#E4DDD5` dengan ikon silang halus).
   * Floating bottom bar menampilkan kursi terpilih, total harga, dan *countdown timer* `10:00`.
2. **Web Scanner Panitia (Mobile-First):**
   * Tampilan kamera *full-bleed* dengan bingkai bidik marun/emas.
   * Feedback instan: Overlay hijau penuh (`#2E7D5B`) untuk **VALID**, merah (`#C0392B`) untuk **DUPLIKAT / INVALID** beserta informasi siapa yang men-scan sebelumnya.