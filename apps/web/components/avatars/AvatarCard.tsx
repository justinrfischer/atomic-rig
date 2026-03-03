"use client";

import { type AvatarSummary } from "@/lib/avatarCollection";
import { formatDistanceToNow } from "date-fns";

interface AvatarCardProps {
  avatar: AvatarSummary;
  onEdit: (avatarId: string) => void;
  onDuplicate: (avatarId: string) => void;
  onExport: (avatarId: string) => void;
  onDelete: (avatarId: string) => void;
  onSell?: (avatarId: string) => void;
}

export function AvatarCard({
  avatar,
  onEdit,
  onDuplicate,
  onExport,
  onDelete,
  onSell,
}: AvatarCardProps) {
  const formattedDate = formatDistanceToNow(new Date(avatar.lastModified), {
    addSuffix: true,
  });

  return (
    <div className="glass-pill rounded-[1.5rem] overflow-hidden border border-blue-100/40 hover:border-blue-300 transition-all duration-200 hover:shadow-lg hover:shadow-blue-200/40 group">
      {/* Thumbnail */}
      <div className="aspect-[4/3] bg-blue-50 relative overflow-hidden">
        {avatar.thumbnail ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={avatar.thumbnail}
            alt={avatar.name}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="h-16 w-16 text-slate-300"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.5}
                d="M9 3v2m6-2v2M9 19v2m6-2v2M5 9H3m2 6H3m18-6h-2m2 6h-2M7 19h10a2 2 0 002-2V7a2 2 0 00-2-2H7a2 2 0 00-2 2v10a2 2 0 002 2zM9 9h6v6H9V9z"
              />
            </svg>
          </div>
        )}
        {/* Hover overlay with quick edit button */}
        <div className="absolute inset-0 bg-blue-950/40 opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-center justify-center">
          <button
            onClick={() => onEdit(avatar.avatarId)}
            className="blue-glow-btn px-6 py-2 rounded-full font-medium"
          >
            Open Editor
          </button>
        </div>
      </div>

      {/* Info */}
      <div className="p-4">
        {/* Name */}
        <h3 className="text-lg font-semibold mb-1 truncate">{avatar.name}</h3>

        {/* Metadata */}
        <div className="flex items-center gap-3 text-sm text-slate-500 mb-4">
          <span className="flex items-center gap-1">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="h-4 w-4"
              viewBox="0 0 20 20"
              fill="currentColor"
            >
              <path
                fillRule="evenodd"
                d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-12a1 1 0 10-2 0v4a1 1 0 00.293.707l2.828 2.829a1 1 0 101.415-1.415L11 9.586V6z"
                clipRule="evenodd"
              />
            </svg>
            {formattedDate}
          </span>
          <span className="flex items-center gap-1 bg-blue-50 text-slate-500 px-2 py-0.5 rounded-full">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="h-4 w-4"
              viewBox="0 0 20 20"
              fill="currentColor"
            >
              <path d="M7 3a1 1 0 000 2h6a1 1 0 100-2H7zM4 7a1 1 0 011-1h10a1 1 0 110 2H5a1 1 0 01-1-1zM2 11a2 2 0 012-2h12a2 2 0 012 2v4a2 2 0 01-2 2H4a2 2 0 01-2-2v-4z" />
            </svg>
            {avatar.bitCount} {avatar.bitCount === 1 ? "bit" : "bits"}
          </span>
        </div>

        {/* Action buttons */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <button
            onClick={() => onEdit(avatar.avatarId)}
            className="text-slate-600 hover:bg-slate-100 border border-blue-100/40 px-3 py-2 rounded-xl text-sm font-medium transition-colors flex items-center justify-center gap-1"
            title="Edit avatar"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="h-4 w-4"
              viewBox="0 0 20 20"
              fill="currentColor"
            >
              <path d="M13.586 3.586a2 2 0 112.828 2.828l-.793.793-2.828-2.828.793-.793zM11.379 5.793L3 14.172V17h2.828l8.38-8.379-2.83-2.828z" />
            </svg>
            <span className="hidden sm:inline">Edit</span>
          </button>

          <button
            onClick={() => onDuplicate(avatar.avatarId)}
            className="text-slate-600 hover:bg-slate-100 border border-blue-100/40 px-3 py-2 rounded-xl text-sm font-medium transition-colors flex items-center justify-center gap-1"
            title="Duplicate avatar"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="h-4 w-4"
              viewBox="0 0 20 20"
              fill="currentColor"
            >
              <path d="M7 9a2 2 0 012-2h6a2 2 0 012 2v6a2 2 0 01-2 2H9a2 2 0 01-2-2V9z" />
              <path d="M5 3a2 2 0 00-2 2v6a2 2 0 002 2V5h8a2 2 0 00-2-2H5z" />
            </svg>
            <span className="hidden sm:inline">Duplicate</span>
          </button>

          <button
            onClick={() => onExport(avatar.avatarId)}
            className="text-slate-600 hover:bg-slate-100 border border-blue-100/40 px-3 py-2 rounded-xl text-sm font-medium transition-colors flex items-center justify-center gap-1"
            title="Export as JSON"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="h-4 w-4"
              viewBox="0 0 20 20"
              fill="currentColor"
            >
              <path
                fillRule="evenodd"
                d="M3 17a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm3.293-7.707a1 1 0 011.414 0L9 10.586V3a1 1 0 112 0v7.586l1.293-1.293a1 1 0 111.414 1.414l-3 3a1 1 0 01-1.414 0l-3-3a1 1 0 010-1.414z"
                clipRule="evenodd"
              />
            </svg>
            <span className="hidden sm:inline">Export</span>
          </button>

          <button
            onClick={() => onDelete(avatar.avatarId)}
            className="bg-red-50 hover:bg-red-100 text-red-600 px-3 py-2 rounded-xl text-sm font-medium transition-colors flex items-center justify-center gap-1"
            title="Delete avatar"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="h-4 w-4"
              viewBox="0 0 20 20"
              fill="currentColor"
            >
              <path
                fillRule="evenodd"
                d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v6a1 1 0 102 0V8a1 1 0 00-1-1z"
                clipRule="evenodd"
              />
            </svg>
            <span className="hidden sm:inline">Delete</span>
          </button>
        </div>
        {onSell && (
          <button
            onClick={() => onSell(avatar.avatarId)}
            className="mt-2 w-full px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-sm rounded-xl transition-colors flex items-center justify-center gap-2 border border-emerald-200"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            Sell on Marketplace
          </button>
        )}
      </div>
    </div>
  );
}
