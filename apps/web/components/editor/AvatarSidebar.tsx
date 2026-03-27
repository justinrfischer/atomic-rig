'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { listAvatars, AvatarSummary, loadAvatarFromCollection, deleteAvatarFromCollection } from '@/lib/avatarCollection';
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
    if (!isOpen) return;
    (async () => {
      try {
        const localAvatars = listAvatars();
        const localIds = new Set(localAvatars.map((a) => a.avatarId));

        let cloudAvatars: AvatarSummary[] = [];
        try {
          const res = await fetch('/api/avatars');
          if (res.ok) {
            const data = await res.json();
            cloudAvatars = (data.avatars ?? []).map((a: any) => ({
              avatarId: a.id,
              name: a.name,
              thumbnail: a.thumbnail_url ?? null,
              lastModified: a.updated_at,
              bitCount: a.data?.bits?.length ?? 0,
              createdDate: a.created_at,
            }));
          }
        } catch (e) {
          // best-effort
        }

        const merged = [
          ...localAvatars,
          ...cloudAvatars.filter((a) => !localIds.has(a.avatarId)),
        ];
        setAvatars(merged);
      } catch (error) {
        console.error('Failed to load avatars:', error);
        toast.error('Failed to load avatars');
      }
    })();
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
      let avatar = loadAvatarFromCollection(avatarId);
      let isCloudOnly = false;

      // Fall back to cloud if not in localStorage
      if (!avatar) {
        const res = await fetch(`/api/avatars/${avatarId}`);
        if (!res.ok) throw new Error('Avatar not found');
        const data = await res.json();
        const raw = data.avatar?.data ?? null;
        if (!raw) throw new Error('Avatar not found');
        const now = new Date().toISOString();
        const bits = (raw.bits ?? []).map((b: any) => ({
          instanceId: b.instanceId ?? b.id ?? crypto.randomUUID(),
          bitId: b.bitId,
          jointId: b.jointId,
          transform: b.transform ?? { position: [0,0,0], rotation: [0,0,0], scale: [1,1,1] },
          material: b.material ?? {},
          // Preserve isDirty from saved JSON (false = bone-local transforms already correct;
          // undefined/true = MCP-created or needs recalc → intelligent placement will run)
          isDirty: b.isDirty,
          ...(b.sourceCollectionId ? { sourceCollectionId: b.sourceCollectionId } : {}),
        }));
        avatar = {
          version: typeof raw.version === 'string' ? raw.version : '1.0',
          avatarId: raw.avatarId ?? data.avatar?.id ?? avatarId,
          name: raw.name ?? data.avatar?.name ?? 'Untitled',
          skeletonType: raw.skeletonType === 'mixamo' ? 'bipedal_v1' : (raw.skeletonType ?? 'bipedal_v1'),
          createdDate: raw.createdDate ?? data.avatar?.created_at ?? now,
          lastModified: raw.lastModified ?? data.avatar?.updated_at ?? now,
          bits,
          metadata: raw.metadata ?? {},
        } as any;
        isCloudOnly = true;
      }

      // Hydrate the store with the loaded avatar (waits for skeleton)
      await hydrateStoreAsync(avatar!);

      // If cloud-only, ensure no stale localStorage copy exists
      if (isCloudOnly) {
        deleteAvatarFromCollection(avatarId);
      }

      toast.success(`Loaded: ${avatar!.name}`);
      onLoadComplete?.();
      onClose();
      
      // Update URL with avatar ID
      router.push(`/editor?avatarId=${avatarId}`);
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
        className="fixed inset-0 bg-blue-950/20 backdrop-blur-sm z-40 transition-opacity duration-300"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Sidebar Panel */}
      <div
        className="fixed top-0 left-0 h-full w-full sm:w-[350px] md:w-[300px] bg-white/90 backdrop-blur-xl border-r border-blue-200/60 z-50 transform transition-transform duration-300 ease-out flex flex-col shadow-xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sidebar-title"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-blue-100/40 bg-white/50">
          <h2 id="sidebar-title" className="text-base font-semibold text-slate-800">
            Quick Load
          </h2>
          <button
            onClick={onClose}
            className="p-2 hover:bg-slate-100 rounded-xl transition-colors"
            aria-label="Close sidebar"
          >
            <svg
              className="w-5 h-5 text-slate-400"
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
              <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-blue-50/80 flex items-center justify-center">
                <svg
                  className="w-8 h-8 text-slate-300"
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
              <p className="text-slate-500 text-sm mb-2">No Avatars Yet</p>
              <p className="text-slate-400 text-xs">
                Save your first avatar to see it here
              </p>
            </div>
          ) : (
            avatars.map((avatar) => (
              <button
                key={avatar.avatarId}
                onClick={() => handleAvatarClick(avatar.avatarId, avatar.name)}
                disabled={isLoading}
                className="w-full flex items-center gap-3 p-3 rounded-2xl bg-blue-50/60 hover:bg-blue-100/50 border border-blue-100/40 transition-colors text-left disabled:opacity-50 disabled:cursor-not-allowed group"
              >
                {/* Thumbnail */}
                <div className="w-12 h-12 rounded-xl bg-blue-100 flex-shrink-0 overflow-hidden">
                  {avatar.thumbnail ? (
                    <img
                      src={avatar.thumbnail}
                      alt={avatar.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <svg
                        className="w-6 h-6 text-slate-300"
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
                  <h3 className="text-sm font-medium text-slate-800 truncate group-hover:text-blue-500 transition-colors">
                    {avatar.name}
                  </h3>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-xs text-slate-500">
                      {avatar.bitCount} {avatar.bitCount === 1 ? 'bit' : 'bits'}
                    </span>
                    <span className="text-xs text-slate-400">•</span>
                    <span className="text-xs text-slate-400">
                      {formatDistanceToNow(new Date(avatar.lastModified), { addSuffix: true })}
                    </span>
                  </div>
                </div>

                {/* Loading Spinner */}
                {loadingAvatarId === avatar.avatarId && (
                  <div className="flex-shrink-0">
                    <div className="animate-spin rounded-full h-5 w-5 border-2 border-blue-100 border-t-blue-500" />
                  </div>
                )}
              </button>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-blue-100/40 p-3 bg-white/50">
          <button
            onClick={handleSeeAllClick}
            className="w-full py-2.5 px-4 blue-glow-btn rounded-full text-sm font-medium transition-colors"
          >
            See All Avatars
          </button>
        </div>
      </div>
    </>
  );
}
