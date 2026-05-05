"use client";

import { type BitDefinition } from "@/lib/bitCatalog";

interface BitCardProps {
  bit: BitDefinition;
  onDelete: (bitId: string) => void;
  onEdit?: (bitId: string) => void;
  onSell?: (bitId: string) => void;
}

export function BitCard({ bit, onDelete, onEdit, onSell }: BitCardProps) {
  return (
    <div className="glass-pill rounded-[1.5rem] overflow-hidden border border-blue-100/40 hover:border-blue-300 transition-all duration-200 hover:shadow-lg hover:shadow-blue-200/40 group">
      {/* Thumbnail */}
      <div className="aspect-square bg-blue-50 relative overflow-hidden">
        {bit.thumbnailPath ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={bit.thumbnailPath}
            alt={bit.name}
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
                d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"
              />
            </svg>
          </div>
        )}
      </div>

      {/* Info */}
      <div className="p-4">
        {/* Name */}
        <h3 className="text-lg font-semibold mb-1 truncate">{bit.name}</h3>

        {/* Category & Tags */}
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <span className="text-xs bg-blue-100/70 text-blue-700 px-2 py-1 rounded-full capitalize">
            {bit.category}
          </span>
          {bit.tags && bit.tags.length > 0 && (
            <span className="text-xs text-slate-400">
              {bit.tags.slice(0, 2).join(", ")}
              {bit.tags.length > 2 && ` +${bit.tags.length - 2}`}
            </span>
          )}
        </div>

        {/* Description */}
        {bit.description && (
          <p className="text-sm text-slate-500 mb-4 line-clamp-2">
            {bit.description}
          </p>
        )}

        {/* Metadata */}
        {bit.vertexCount && (
          <div className="text-xs text-slate-400 mb-4">
            {bit.vertexCount.toLocaleString()} vertices
          </div>
        )}

        {/* Action button */}
        <div className="flex gap-2">
          {onEdit && (
            <button
              onClick={() => onEdit(bit.id)}
              className="flex-1 px-3 py-2 bg-blue-50 hover:bg-blue-100 text-blue-700 text-sm rounded-xl transition-colors flex items-center justify-center gap-2"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
              </svg>
              Edit
            </button>
          )}
          {onSell && (
            <button
              onClick={() => onSell(bit.id)}
              className="flex-1 px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-sm rounded-xl transition-colors flex items-center justify-center gap-2"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              Sell
            </button>
          )}
          <button
            onClick={() => onDelete(bit.id)}
            className="flex-1 px-3 py-2 bg-red-50 hover:bg-red-100 text-red-600 text-sm rounded-xl transition-colors flex items-center justify-center gap-2"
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
          Delete
          </button>
        </div>
      </div>
    </div>
  );
}
