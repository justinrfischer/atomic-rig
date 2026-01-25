"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useUser } from "@clerk/nextjs";
import { BitGrid } from "@/components/bits/BitGrid";
import { loadUserBitsClient, type BitDefinition } from "@/lib/bitCatalog";
import { toast } from "sonner";
import BitUploadModal from "@/components/editor/BitUploadModal";

export default function BitsPage() {
  const router = useRouter();
  const { isSignedIn } = useUser();
  const [bits, setBits] = useState<BitDefinition[]>([]);
  const [sortBy, setSortBy] = useState<"name" | "category">("name");
  const [searchTerm, setSearchTerm] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [showUploadModal, setShowUploadModal] = useState(false);

  // Load bits on mount
  useEffect(() => {
    loadBits();
  }, []);

  // Save sort preference to localStorage
  useEffect(() => {
    const savedSort = localStorage.getItem("robomill_bits_sort_preference");
    if (savedSort && ["name", "category"].includes(savedSort)) {
      setSortBy(savedSort as typeof sortBy);
    }
  }, []);

  const loadBits = async () => {
    setIsLoading(true);
    try {
      const loadedBits = await loadUserBitsClient();
      setBits(loadedBits);
    } catch (error) {
      console.error("Failed to load bits:", error);
      toast.error("Failed to load bits");
    } finally {
      setIsLoading(false);
    }
  };

  const handleDelete = async (bitId: string) => {
    const bit = bits.find((b) => b.id === bitId);
    if (!bit) return;

    const confirmed = window.confirm(
      `Delete "${bit.name}"? This cannot be undone.`
    );

    if (confirmed) {
      try {
        const response = await fetch(`/api/delete-bit/${bitId}`, {
          method: "DELETE",
        });

        if (!response.ok) {
          const errorData = await response.json();
          throw new Error(errorData.error || "Failed to delete bit");
        }

        setBits((prev) => prev.filter((b) => b.id !== bitId));
        toast.success("Bit deleted");
      } catch (error) {
        console.error("Failed to delete bit:", error);
        toast.error(error instanceof Error ? error.message : "Failed to delete bit");
      }
    }
  };

  const handleUploadSuccess = () => {
    // Refresh bits list
    loadBits();
    setShowUploadModal(false);
  };

  const handleUploadClick = () => {
    if (!isSignedIn) {
      toast.error('Sign in required', {
        description: 'Please sign in to upload custom bits'
      });
      return;
    }
    setShowUploadModal(true);
  };

  const handleSortChange = (newSort: typeof sortBy) => {
    setSortBy(newSort);
    localStorage.setItem("robomill_bits_sort_preference", newSort);
  };

  // Filter bits by search term
  const filteredBits = bits.filter(
    (bit) =>
      bit.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      bit.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
      bit.category.toLowerCase().includes(searchTerm.toLowerCase())
  );

  // Sort bits
  const sortedBits = [...filteredBits].sort((a, b) => {
    switch (sortBy) {
      case "name":
        return a.name.localeCompare(b.name);
      case "category":
        return a.category.localeCompare(b.category);
      default:
        return 0;
    }
  });

  return (
    <>
      <BitUploadModal
        open={showUploadModal}
        onClose={() => setShowUploadModal(false)}
        onSuccess={handleUploadSuccess}
      />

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
                <h1 className="text-3xl font-bold">My Bit Library</h1>
              </div>
              <button
                onClick={handleUploadClick}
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
                Upload Bit
              </button>
            </div>

            {/* Controls */}
            <div className="flex flex-col sm:flex-row gap-4">
              {/* Search */}
              <div className="flex-1">
                <input
                  type="text"
                  placeholder="Search bits..."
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
                  <option value="name">Name (A-Z)</option>
                  <option value="category">Category</option>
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
          ) : sortedBits.length === 0 ? (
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
                  d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"
                />
              </svg>
              <h2 className="text-2xl font-bold mb-2">
                {searchTerm ? "No Bits Found" : "No Custom Bits Yet"}
              </h2>
              <p className="text-gray-400 mb-6 max-w-md">
                {searchTerm
                  ? `No bits match "${searchTerm}"`
                  : "Upload your first custom bit to get started"}
              </p>
              {!searchTerm && (
                <button
                  onClick={handleUploadClick}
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
                  Upload Custom Bit
                </button>
              )}
            </div>
          ) : (
            <BitGrid bits={sortedBits} onDelete={handleDelete} />
          )}
        </main>
      </div>
    </>
  );
}
