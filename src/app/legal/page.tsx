import { getCurrentUser } from "@/lib/auth";
import { AppShell } from "@/components/layout/AppShell";

export const dynamic = "force-dynamic";

export default async function LegalPage() {
  const user = await getCurrentUser();

  return (
    <AppShell
      user={
        user
          ? {
              id: user.id,
              name: user.name,
              email: user.email,
              globalRole: user.globalRole,
              organizerName: user.organizer?.name ?? null,
            }
          : null
      }
    >
      <div className="mx-auto max-w-3xl space-y-8 rounded-3xl border border-border-subtle bg-surface p-6 sm:p-8">
        <div>
          <h1 className="text-2xl font-bold text-text-primary">
            Ketentuan Layanan & Kebijakan Privasi Ticketiki
          </h1>
          <p className="mt-1 text-sm text-text-secondary">
            Berlaku untuk seluruh Attendee, Event Organizer, dan Event Staff di
            ekosistem Ticketiki.
          </p>
        </div>

        <section id="terms" className="space-y-2 border-t border-border-subtle pt-5">
          <h2 className="text-lg font-semibold text-brand-maroon">
            Ketentuan Pemesanan & Penguncian Kursi
          </h2>
          <p className="text-sm leading-relaxed text-text-secondary">
            Setiap pemilihan kursi pada peta interaktif akan dikunci secara
            atomik sesuai durasi hold event (standar 10 menit). Jika pembayaran
            tidak selesai sebelum batas waktu berakhir, sistem melepas kursi
            kembali ke stok publik secara otomatis.
          </p>
          <p className="text-sm leading-relaxed text-text-secondary">
            Pengajuan refund mengikuti kebijakan masing-masing Event Organizer.
            Refund yang disetujui akan menonaktifkan kode QR lama secara
            permanen dan menghitung nilai pengembalian secara pro-rata dari
            harga bersih tiket (biaya layanan platform tidak dapat
            dikembalikan).
          </p>
        </section>

        <section id="privacy" className="space-y-2 border-t border-border-subtle pt-5">
          <h2 className="text-lg font-semibold text-brand-maroon">
            Privasi, Keamanan Data & Audit Trail
          </h2>
          <p className="text-sm leading-relaxed text-text-secondary">
            Data setiap tenant Organizer diisolasi ketat berdasarkan identitas
            tenant terverifikasi. Seluruh aktivitas sensitif panitia seperti
            pemindaian QR tiket di gate, persetujuan refund, dan penjualan Box
            Office dicatat pada log audit permanen beserta identitas aktor dan
            waktu kejadian.
          </p>
        </section>
      </div>
    </AppShell>
  );
}
