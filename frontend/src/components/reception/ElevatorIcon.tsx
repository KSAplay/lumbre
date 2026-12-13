/** Icono de ascensor: cabina con indicador de subida y bajada y puertas centrales. */
export const ElevatorIcon = ({
  className = "",
  strokeWidth = 1.75,
}: {
  className?: string;
  strokeWidth?: number;
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden
  >
    <rect x="4" y="3" width="16" height="18" rx="2" />
    <path d="M4 9h16" />
    <path d="M12 9v12" />
    <path d="m7.5 7 1.5-1.5L10.5 7" />
    <path d="m13.5 5.5 1.5 1.5 1.5-1.5" />
  </svg>
);
