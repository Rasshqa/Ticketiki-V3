export function TicketikiLogo({
  size = "md",
  inverted = false,
}: {
  size?: "sm" | "md";
  inverted?: boolean;
}) {
  const imgHeight = size === "sm" ? 24 : 30;
  const imgWidth = Math.round((imgHeight * 406) / 257);
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/logo-mark.png"
        alt="Ticketiki"
        width={imgWidth}
        height={imgHeight}
        className={`shrink-0 object-contain ${inverted ? "brightness-110" : ""}`}
      />
      <span
        className={`font-bold tracking-tight ${
          size === "sm" ? "text-lg" : "text-xl"
        } ${inverted ? "text-surface" : "text-text-primary"}`}
      >
        Ticket<span className="text-gold">iki</span>
      </span>
    </span>
  );
}
