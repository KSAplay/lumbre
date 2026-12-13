/** Icono de mesa de comedor con una silla de perfil a cada lado. */
export const TableIcon = ({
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
    <rect x="5" y="7" width="14" height="3.5" rx="1.25" />
    <path d="M7.5 10.5V19M16.5 10.5V19" />
    <path d="M2 10v9M2 15h2" />
    <path d="M22 10v9M22 15h-2" />
  </svg>
);
