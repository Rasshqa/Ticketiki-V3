import { ErrorStateCard } from "@/components/ui/ErrorStateCard";

export default function ForbiddenPage() {
  return (
    <ErrorStateCard
      statusCode="403"
      codeLabel="ERR_403_FORBIDDEN"
      title="Akses ke halaman ini dibatasi"
      description="Akun Anda saat ini tidak memiliki izin role atau kepemilikan tenant untuk membuka halaman tersebut."
      hint="Masuk menggunakan akun yang sesuai (Super Admin, Organizer pemilik event, atau Event Staff yang ditugaskan) untuk melanjutkan."
      primaryHref="/"
      primaryLabel="Kembali ke Beranda"
      secondaryHref="/auth"
      secondaryLabel="Ganti Akun"
    />
  );
}
