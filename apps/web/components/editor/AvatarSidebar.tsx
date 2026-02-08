'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { listAvatars, AvatarSummary, loadAvatarFromCollection } from '@/lib/avatarCollection';
import { useAvatarStore } from '@/lib/avatarStore';
import { hydrateStoreAsync } from '@/lib/avatarSerializer';
import { formatDistanceToNow } from 'date-fns';
import { toast } from 'sonner';

interface AvatarSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  onLoadStart?: () => void;
  onLoadComplete?: () => void;
}

export default function AvatarSidebar({ isOpen, onClose, onLoadStart, onLoadComplete }: AvatarSidebarProps) {
  const [avatars, setAvatars] = useState<AvatarSummary[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [loadingAvatarId, setLoadingAvatarId] = useState<string | null>(null);
  const router = useRouter();
  const { isDirty, avatarName } = useAvatarStore();

  // Load avatars when sidebar opens
  useEffect(() => {
    if (isOpen) {
      try {
        const loadedAvatars = listAvatars();
        setAvatars(loadedAvatars);
      } catch (error) {
        console.error('Failed to load avatars:', error);
        toast.error('Failed to load avatars');
      }
    }
  }, [isOpen]);

  // Handle ESC key to close
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };

    if (isOpen) {
      document.addEventListener('keydown', handleEscape);
      return () => document.removeEventListener('keydown', handleEscape);
    }
  }, [isOpen, onClose]);

  const handleAvatarClick = async (avatarId: string, name: string) => {
    // Check for unsaved changes
    if (isDirty) {
      const confirmed = confirm(
        `You have unsaved changes to "${avatarName}". Discard and load "${name}"?`
      );
      if (!confirmed) return;
    }

    setIsLoading(true);
    setLoadingAvatarId(avatarId);
    onLoadStart?.();

    try {
      const avatar = loadAvatarFromCollection(avatarId);
      if (!avatar) {
        throw new Error('Avatar not found');
      }

      // Hydrate the store with the loaded avatar (waits for skeleton)
      await hydrateStoreAsync(avatar);
      
      toast.success(`Loaded: ${avatar.name}`);
      onLoadComplete?.();
      onClose();
      
      // Update URL with avatar ID
      router.push(`/?avatarId=${avatarId}`);
    } catch (error) {
      console.error('Failed to load avatar:', error);
      toast.error(`Failed to load avatar: ${error instanceof Error ? error.message : 'Unknown error'}`);
      onLoadComplete?.();
    } finally {
      setIsLoading(false);
      setLoadingAvatarId(null);
    }
  };

  const handleSeeAllClick = () => {
    onClose();
    router.push('/profile');
  };

  if (!isOpen) return null;

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/50 z-40 transition-opacity duration-300"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Sidebar Panel */}
      <div
        className="fixed top-0 left-0 h-full w-full sm:w-[350px] md:w-[300px] bg-zinc-900 border-r border-zinc-700 z-50 transform transition-transform duration-300 ease-out flex flex-col"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sidebar-title"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-700 bg-zinc-800/50">
          <h2 id="sidebar-title" className="text-lg font-semibold text-white">
            Quick Load
          </h2>
          <button
            onClick={onClose}
            className="p-2 hover:bg-zinc-700 rounded-lg transition-colors"
            aria-label="Close sidebar"
          >
            <svg
              className="w-5 h-5 text-zinc-400"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>

        {/* Avatar List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {avatars.length === 0 ? (
            <div className="text-center py-12 px-4">
              <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-zinc-800 flex items-center justify-center">
                <svg
                  className="w-8 h-8 text-zinc-600"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4"
                  />
                </svg>
              </div>
              <p className="text-zinc-400 text-sm mb-2">No Avatars Yet</p>
              <p className="text-zinc-500 text-xs">
                Save your first avatar to see it here
              </p>
            </div>
          ) : (
            avatars.map((avatar) => (
              <button
                key={avatar.avatarId}
                onClick={() => handleAvatarClick(avatar.avatarId, avatar.name)}
                disabled={isLoading}
                className="w-full flex items-center gap-3 p-3 rounded-lg bg-zinc-800 hover:bg-zinc-700 transition-colors text-left disabled:opacity-50 disabled:cursor-not-allowed group"
              >
                {/* Thumbnail */}
                <div className="w-12 h-12 rounded-md bg-zinc-700 flex-shrink-0 overflow-hidden">
                  {avatar.thumbnail ? (
                    <img
                      src={avatar.thumbnail}
                      alt={avatar.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <svg
                        className="w-6 h-6 text-zinc-500"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
                        />
                      </svg>
                    </div>
                  )}
                </div>

                {/* Info */}
                <div className="flex-1 min-w-0">
                  <h3 className="text-sm font-medium text-white truncate group-hover:text-blue-400 transition-colors">
                    {avatar.name}
                  </h3>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-xs text-zinc-400">
                      {avatar.bitCount} {avatar.bitCount === 1 ? 'bit' : 'bits'}
                    </span>
                    <span className="text-xs text-zinc-500">•</span>
                    <span className="text-xs text-zinc-500">
                      {formatDistanceToNow(new Date(avatar.lastModified), { addSuffix: true })}
                    </span>
                  </div>
                </div>

                {/* Loading Spinner */}
                {loadingAvatarId === avatar.avatarId && (
                  <div className="flex-shrink-0">
                    <div className="animate-spin rounded-full h-5 w-5 border-2 border-zinc-600 border-t-blue-500" />
                  </div>
                )}
              </button>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-zinc-700 p-3 bg-zinc-800/50">
          <button
            onClick={handleSeeAllClick}
            className="w-full py-2.5 px-4 rounded-lg bg-zinc-700 hover:bg-zinc-600 text-white text-sm font-medium transition-colors"
          >
            See All Avatars
          </button>
        </div>
      </div>
    </>
  );
}
