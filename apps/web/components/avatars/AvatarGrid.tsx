"use client";

import { AvatarCard } from "./AvatarCard";
import { type AvatarSummary } from "@/lib/avatarCollection";

interface AvatarGridProps {
  avatars: AvatarSummary[];
  onEdit: (avatarId: string) => void;
  onDuplicate: (avatarId: string) => void;
  onExport: (avatarId: string) => void;
  onDelete: (avatarId: string) => void;
  onSell?: (avatarId: string) => void;
}

export function AvatarGrid({
  avatars,
  onEdit,
  onDuplicate,
  onExport,
  onDelete,
  onSell,
}: AvatarGridProps) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
      {avatars.map((avatar) => (
        <AvatarCard
          key={avatar.avatarId}
          avatar={avatar}
          onEdit={onEdit}
          onDuplicate={onDuplicate}
          onExport={onExport}
          onDelete={onDelete}
          onSell={onSell}
        />
      ))}
    </div>
  );
}
