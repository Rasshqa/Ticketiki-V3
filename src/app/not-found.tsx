import { ErrorStateCard } from "@/components/ui/ErrorStateCard";

export default function GlobalNotFound() {
  return (
    <ErrorStateCard
      statusCode="404"
      codeLabel="ERR_404_NOT_FOUND"
      title="Halaman yang Anda cari tidak ditemukan"
      description="Tautan mungkin sudah berubah, dihapus oleh Organizer, atau terdapat salah ketik pada alamat URL."
      hint="Periksa kembali alamat URL Anda, atau kembali ke direktori utama untuk menemukan event yang sedang tayang."
      primaryHref="/"
      primaryLabel="Jelajahi Event"
      secondaryHref="/my-tickets"
      secondaryLabel="Buka My Tickets"
    />
  );
}
