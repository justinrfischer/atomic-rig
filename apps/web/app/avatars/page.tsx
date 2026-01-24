"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { AvatarGrid } from "@/components/avatars/AvatarGrid";
import {
  listAvatars,
  loadAvatarFromCollection,
  deleteAvatarFromCollection,
  saveAvatarToCollection,
  type AvatarSummary,
} from "@/lib/avatarCollection";
import { exportAvatarJSON } from "@/lib/avatarExport";
import { toast } from "sonner";
import { v4 as uuidv4 } from "uuid";

export default function AvatarsPage() {
  const router = useRouter();
  const [avatars, setAvatars] = useState<AvatarSummary[]>([]);
  const [sortBy, setSortBy] = useState<"lastModified" | "name" | "bitCount">(
    "lastModified"
  );
  const [searchTerm, setSearchTerm] = useState("");
  const [isLoading, setIsLoading] = useState(true);

  // Load avatars on mount
  useEffect(() => {
    loadAvatars();
  }, []);

  // Save sort preference to localStorage
  useEffect(() => {
    const savedSort = localStorage.getItem("robomill_sort_preference");
    if (savedSort && ["lastModified", "name", "bitCount"].includes(savedSort)) {
      setSortBy(savedSort as typeof sortBy);
    }
  }, []);

  const loadAvatars = () => {
    setIsLoading(true);
    try {
      const loadedAvatars = listAvatars();
      setAvatars(loadedAvatars);
    } catch (error) {
      console.error("Failed to load avatars:", error);
      toast.error("Failed to load avatars");
    } finally {
      setIsLoading(false);
    }
  };

  const handleEdit = (avatarId: string) => {
    // Navigate to editor with avatarId
    router.push(`/?avatarId=${avatarId}`);
  };

  const handleDuplicate = async (avatarId: string) => {
    try {
      const avatar = loadAvatarFromCollection(avatarId);
      if (!avatar) {
        toast.error("Avatar not found");
        return;
      }

      // Create duplicate with new ID and modified name
      const duplicatedAvatar = {
        ...avatar,
        avatarId: uuidv4(),
        name: `${avatar.name} Copy`,
        createdDate: new Date().toISOString(),
        lastModified: new Date().toISOString(),
      };

      saveAvatarToCollection(duplicatedAvatar);
      loadAvatars(); // Refresh list
      toast.success(`Duplicated "${avatar.name}"`);
    } catch (error) {
      console.error("Failed to duplicate avatar:", error);
      toast.error("Failed to duplicate avatar");
    }
  };

  const handleExport = (avatarId: string) => {
    try {
      const avatar = loadAvatarFromCollection(avatarId);
      if (!avatar) {
        toast.error("Avatar not found");
        return;
      }

      exportAvatarJSON(avatar);
      toast.success("Avatar exported");
    } catch (error) {
      console.error("Failed to export avatar:", error);
      toast.error("Failed to export avatar");
    }
  };

  const handleDelete = async (avatarId: string) => {
    const avatar = avatars.find((a) => a.avatarId === avatarId);
    if (!avatar) return;

    const confirmed = window.confirm(
      `Delete "${avatar.name}"? This cannot be undone.`
    );

    if (confirmed) {
      try {
        deleteAvatarFromCollection(avatarId);
        setAvatars((prev) => prev.filter((a) => a.avatarId !== avatarId));
        toast.success("Avatar deleted");
      } catch (error) {
        console.error("Failed to delete avatar:", error);
        toast.error("Failed to delete avatar");
      }
    }
  };

  const handleNewAvatar = () => {
    router.push("/");
  };

  const handleSortChange = (newSort: typeof sortBy) => {
    setSortBy(newSort);
    localStorage.setItem("robomill_sort_preference", newSort);
  };

  // Filter avatars by search term
  const filteredAvatars = avatars.filter((avatar) =>
    avatar.name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  // Sort avatars
  const sortedAvatars = [...filteredAvatars].sort((a, b) => {
    switch (sortBy) {
      case "name":
        return a.name.localeCompare(b.name);
      case "bitCount":
        return b.bitCount - a.bitCount;
      case "lastModified":
      default:
        return (
          new Date(b.lastModified).getTime() -
          new Date(a.lastModified).getTime()
        );
    }
  });

  return (
    <div className="min-h-screen bg-gray-950 text-white">
      {/* Header */}
      <header className="border-b border-gray-800 bg-gray-900">
        <div className="container mx-auto px-4 py-6 max-w-7xl">
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-4">
              <button
                onClick={() => router.push("/")}
                className="text-gray-400 hover:text-white transition-colors flex items-center gap-2"
                title="Back to Editor"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  className="h-5 w-5"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                >
                  <path
                    fillRule="evenodd"
                    d="M9.707 16.707a1 1 0 01-1.414 0l-6-6a1 1 0 010-1.414l6-6a1 1 0 011.414 1.414L5.414 9H17a1 1 0 110 2H5.414l4.293 4.293a1 1 0 010 1.414z"
                    clipRule="evenodd"
                  />
                </svg>
                <span className="hidden sm:inline">Back to Editor</span>
              </button>
              <h1 className="text-3xl font-bold">My Avatars</h1>
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={() => router.push("/bits")}
                className="text-gray-400 hover:text-white border border-gray-700 hover:border-gray-600 px-4 py-2 rounded-lg font-medium transition-colors flex items-center gap-2"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  className="h-5 w-5"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                >
                  <path d="M10 3.5a1.5 1.5 0 013 0V4a1 1 0 001 1h3a1 1 0 011 1v3a1 1 0 01-1 1h-.5a1.5 1.5 0 000 3h.5a1 1 0 011 1v3a1 1 0 01-1 1h-3a1 1 0 01-1-1v-.5a1.5 1.5 0 00-3 0v.5a1 1 0 01-1 1H6a1 1 0 01-1-1v-3a1 1 0 00-1-1h-.5a1.5 1.5 0 010-3H4a1 1 0 001-1V6a1 1 0 011-1h3a1 1 0 001-1v-.5z" />
                </svg>
                My Bits
              </button>
              <button
                onClick={handleNewAvatar}
                className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-2 rounded-lg font-medium transition-colors flex items-center gap-2"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  className="h-5 w-5"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                >
                  <path
                    fillRule="evenodd"
                    d="M10 3a1 1 0 011 1v5h5a1 1 0 110 2h-5v5a1 1 0 11-2 0v-5H4a1 1 0 110-2h5V4a1 1 0 011-1z"
                    clipRule="evenodd"
                  />
                </svg>
                New Avatar
              </button>
            </div>
          </div>

          {/* Controls */}
          <div className="flex flex-col sm:flex-row gap-4">
            {/* Search */}
            <div className="flex-1">
              <input
                type="text"
                placeholder="Search avatars..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2 text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            {/* Sort */}
            <div className="flex items-center gap-2">
              <label className="text-sm text-gray-400 whitespace-nowrap">
                Sort by:
              </label>
              <select
                value={sortBy}
                onChange={(e) =>
                  handleSortChange(e.target.value as typeof sortBy)
                }
                className="bg-gray-800 border border-gray-700 rounded-lg px-4 py-2 text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="lastModified">Last Modified</option>
                <option value="name">Name (A-Z)</option>
                <option value="bitCount">Bit Count</option>
              </select>
            </div>
          </div>
        </div>
      </header>

      {/* Content */}
      <main className="container mx-auto px-4 py-8 max-w-7xl">
        {isLoading ? (
          <div className="flex items-center justify-center py-20">
            <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-blue-600"></div>
          </div>
        ) : sortedAvatars.length === 0 ? (
          // Empty state
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="h-24 w-24 text-gray-600 mb-6"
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
            <h2 className="text-2xl font-bold mb-2">
              {searchTerm ? "No Avatars Found" : "No Avatars Yet"}
            </h2>
            <p className="text-gray-400 mb-6 max-w-md">
              {searchTerm
                ? `No avatars match "${searchTerm}"`
                : "Create your first avatar to get started"}
            </p>
            {!searchTerm && (
              <button
                onClick={handleNewAvatar}
                className="bg-blue-600 hover:bg-blue-700 text-white px-8 py-3 rounded-lg font-medium transition-colors flex items-center gap-2 text-lg"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  className="h-6 w-6"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                >
                  <path
                    fillRule="evenodd"
                    d="M10 3a1 1 0 011 1v5h5a1 1 0 110 2h-5v5a1 1 0 11-2 0v-5H4a1 1 0 110-2h5V4a1 1 0 011-1z"
                    clipRule="evenodd"
                  />
                </svg>
                Create New Avatar
              </button>
            )}
          </div>
        ) : (
          <AvatarGrid
            avatars={sortedAvatars}
            onEdit={handleEdit}
            onDuplicate={handleDuplicate}
            onExport={handleExport}
            onDelete={handleDelete}
          />
        )}
      </main>
    </div>
  );
}
