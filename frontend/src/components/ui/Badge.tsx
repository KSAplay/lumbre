import React from "react";
import type { TableStatus } from "../../types/table";

interface BadgeProps {
  children: React.ReactNode;
  variant: TableStatus;
  className?: string;
}

export const Badge: React.FC<BadgeProps> = ({
  children,
  variant,
  className = "",
}) => {
  const variantStyles: Record<TableStatus, string> = {
    libre: "bg-table-libre/15 text-[#4D8B6F] border-table-libre/30",
    decidiendo:
      "bg-table-decidiendo/15 text-[#C96B3C] border-table-decidiendo/30",
    esperando: "bg-table-esperando/15 text-[#B83E3E] border-table-esperando/30",
    servido: "bg-table-servido/15 text-[#5A7A32] border-table-servido/30",
    cuenta: "bg-table-cuenta/15 text-[#6D5DB3] border-table-cuenta/30",
    limpiando: "bg-table-limpiando/30 text-slate-600 border-table-limpiando",
    reservada: "bg-table-reservada/20 text-[#A87226] border-table-reservada/40",
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border transition-colors ${variantStyles[variant]} ${className}`}
    >
      {children}
    </span>
  );
};
