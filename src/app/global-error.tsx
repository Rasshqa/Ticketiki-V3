"use client";

export default function RootGlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="id">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#F4F1EC",
          color: "#231A1C",
          fontFamily: "ui-sans-serif, system-ui, sans-serif",
          padding: "24px",
        }}
      >
        <div
          role="alert"
          style={{
            maxWidth: "520px",
            width: "100%",
            borderRadius: "24px",
            overflow: "hidden",
            border: "1px solid #E4DDD5",
            backgroundColor: "#FAF8F5",
          }}
        >
          <div
            style={{
              backgroundColor: "#6E1D2B",
              backgroundImage:
                "repeating-linear-gradient(-45deg, rgba(250,248,245,0.07) 0px, rgba(250,248,245,0.07) 1px, transparent 1px, transparent 14px)",
              color: "#FAF8F5",
              padding: "24px",
            }}
          >
            <p
              style={{
                margin: 0,
                fontSize: "12px",
                fontWeight: 700,
                color: "#E8B13C",
                letterSpacing: "0.06em",
              }}
            >
              ERR_500_CRITICAL · TICKETIKI
            </p>
            <h1 style={{ margin: "8px 0 0", fontSize: "22px" }}>
              Layanan mengalami gangguan sementara
            </h1>
          </div>
          <div style={{ padding: "24px" }}>
            <p style={{ margin: "0 0 16px", fontSize: "14px", color: "#665A5C", lineHeight: 1.6 }}>
              Kami gagal memproses tata letak aplikasi. Silakan muat ulang halaman
              untuk menyambung kembali.
            </p>
            {error.digest ? (
              <p style={{ margin: "0 0 16px", fontSize: "12px", color: "#665A5C" }}>
                Ref: {error.digest}
              </p>
            ) : null}
            <button
              type="button"
              onClick={() => reset()}
              style={{
                minHeight: "44px",
                padding: "10px 22px",
                borderRadius: "9999px",
                border: "none",
                backgroundColor: "#E8B13C",
                color: "#231A1C",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Muat Ulang Aplikasi
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
