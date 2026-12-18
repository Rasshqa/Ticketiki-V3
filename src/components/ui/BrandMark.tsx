export function TicketikiLogo({
  size = "md",
  inverted = false,
}: {
  size?: "sm" | "md";
  inverted?: boolean;
}) {
  const iconSize = size === "sm" ? 24 : 30;
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
      >
        <rect
          x="2"
          y="6"
          width="28"
          height="20"
          rx="5"
          fill={inverted ? "#FAF8F5" : "#6E1D2B"}
        />
        <circle cx="2" cy="16" r="3.2" fill={inverted ? "#6E1D2B" : "#FAF8F5"} />
        <circle
          cx="30"
          cy="16"
          r="3.2"
          fill={inverted ? "#6E1D2B" : "#FAF8F5"}
        />
        <line
          x1="12"
          y1="9"
          x2="12"
          y2="23"
          stroke={inverted ? "#6E1D2B" : "#E8B13C"}
          strokeWidth="1.75"
          strokeDasharray="2.5 2.5"
        />
        <circle cx="21" cy="16" r="3" fill={inverted ? "#6E1D2B" : "#FAF8F5"} />
      </svg>
      <span
        className={`font-bold tracking-tight ${
          size === "sm" ? "text-lg" : "text-xl"
        } ${inverted ? "text-surface" : "text-text-primary"}`}
      >
        Ticketiki
      </span>
    </span>
  );
}
