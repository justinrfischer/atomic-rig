"use client";

import { type BitDefinition } from "@/lib/bitCatalog";
import { BitCard } from "./BitCard";

interface BitGridProps {
  bits: BitDefinition[];
  onDelete: (bitId: string) => void;
  onEdit?: (bitId: string) => void;
  onSell?: (bitId: string) => void;
}

export function BitGrid({ bits, onDelete, onEdit, onSell }: BitGridProps) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
      {bits.map((bit) => (
        <BitCard key={bit.id} bit={bit} onDelete={onDelete} onEdit={onEdit} onSell={onSell} />
      ))}
    </div>
  );
}
