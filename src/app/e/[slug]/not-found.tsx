import { ErrorStateCard } from "@/components/ui/ErrorStateCard";

export default function EventNotFoundPage() {
  return (
    <ErrorStateCard
      statusCode="404"
      codeLabel="ERR_EVENT_NOT_FOUND"
      title="Event tidak ditemukan atau belum dipublikasikan"
      description="Halaman event yang Anda tuju belum berstatus PUBLISHED, telah berakhir, atau slug URL tidak terdaftar di Ticketiki."
      hint="Jika Anda adalah Organizer pemilik event ini, buka Organizer Studio untuk mengubah status event menjadi PUBLISHED."
      primaryHref="/"
      primaryLabel="Cari Event Lain"
      secondaryHref="/organizer"
      secondaryLabel="Buka Organizer Studio"
    />
  );
}
