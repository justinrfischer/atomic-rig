"use client";

import { type BitDefinition } from "@/lib/bitCatalog";

interface BitCardProps {
  bit: BitDefinition;
  onDelete: (bitId: string) => void;
}

export function BitCard({ bit, onDelete }: BitCardProps) {
  return (
    <div className="bg-gray-900 border border-gray-800 rounded-lg overflow-hidden hover:border-gray-700 transition-all duration-200 hover:shadow-lg hover:shadow-blue-900/20 group">
      {/* Thumbnail */}
      <div className="aspect-square bg-gray-800 relative overflow-hidden">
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
              className="h-16 w-16 text-gray-600"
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
          <span className="text-xs bg-gray-800 px-2 py-1 rounded text-gray-300 capitalize">
            {bit.category}
          </span>
          {bit.tags && bit.tags.length > 0 && (
            <span className="text-xs text-gray-500">
              {bit.tags.slice(0, 2).join(", ")}
              {bit.tags.length > 2 && ` +${bit.tags.length - 2}`}
            </span>
          )}
        </div>

        {/* Description */}
        {bit.description && (
          <p className="text-sm text-gray-400 mb-4 line-clamp-2">
            {bit.description}
          </p>
        )}

        {/* Metadata */}
        {bit.vertexCount && (
          <div className="text-xs text-gray-500 mb-4">
            {bit.vertexCount.toLocaleString()} vertices
          </div>
        )}

        {/* Action button */}
        <button
          onClick={() => onDelete(bit.id)}
          className="w-full px-3 py-2 bg-red-600/10 hover:bg-red-600/20 text-red-400 text-sm rounded transition-colors flex items-center justify-center gap-2"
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
  );
}
