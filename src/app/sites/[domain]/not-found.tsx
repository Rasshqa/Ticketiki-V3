import { ErrorStateCard } from "@/components/ui/ErrorStateCard";

export default function TenantSiteNotFoundPage() {
  return (
    <ErrorStateCard
      statusCode="404"
      codeLabel="ERR_DOMAIN_NOT_CONNECTED"
      title="Subdomain atau Custom Domain belum terhubung ke event aktif"
      description="Domain ini belum ditautkan ke event yang sudah dipublish atau verifikasi DNS CNAME masih dalam antrean."
      hint="Organizer dapat memeriksa status CNAME dan SSL pada menu Organizer Studio -> Subdomain & Custom Domain."
      primaryHref="/"
      primaryLabel="Ke Beranda Ticketiki"
      secondaryHref="/organizer/domains"
      secondaryLabel="Kelola Custom Domain"
    />
  );
}
