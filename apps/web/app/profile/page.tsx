"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useUser, SignedIn, SignedOut, UserButton } from "@clerk/nextjs";
import Link from "next/link";
import {
  User,
  Settings,
  Store,
  Brush,
} from "lucide-react";
import { AvatarGrid } from "@/components/avatars/AvatarGrid";
import { BitGrid } from "@/components/bits/BitGrid";
import BitUploadModal from "@/components/editor/BitUploadModal";
import {
  listAvatars,
  loadAvatarFromCollection,
  deleteAvatarFromCollection,
  saveAvatarToCollection,
  type AvatarSummary,
} from "@/lib/avatarCollection";
import { loadUserBitsClient, type BitDefinition } from "@/lib/bitCatalog";
import { exportAvatarJSON } from "@/lib/avatarExport";
import { toast } from "sonner";
import { v4 as uuidv4 } from "uuid";

type TabType = "avatars" | "bits";

export default function ProfilePage() {
  const router = useRouter();
  const { user, isLoaded } = useUser();
  const [activeTab, setActiveTab] = useState<TabType>("avatars");

  // Avatars state
  const [avatars, setAvatars] = useState<AvatarSummary[]>([]);
  const [avatarSortBy, setAvatarSortBy] = useState<
    "lastModified" | "name" | "bitCount"
  >("lastModified");
  const [avatarSearchTerm, setAvatarSearchTerm] = useState("");
  const [isLoadingAvatars, setIsLoadingAvatars] = useState(true);

  // Bits state
  const [bits, setBits] = useState<BitDefinition[]>([]);
  const [bitSortBy, setBitSortBy] = useState<"name" | "category">("name");
  const [bitSearchTerm, setBitSearchTerm] = useState("");
  const [isLoadingBits, setIsLoadingBits] = useState(true);
  const [showUploadModal, setShowUploadModal] = useState(false);

  // Load avatars
  useEffect(() => {
    loadAvatarsData();
  }, []);

  // Load bits
  useEffect(() => {
    loadBitsData();
  }, []);

  // Load saved sort preferences
  useEffect(() => {
    const savedAvatarSort = localStorage.getItem("robomill_sort_preference");
    if (
      savedAvatarSort &&
      ["lastModified", "name", "bitCount"].includes(savedAvatarSort)
    ) {
      setAvatarSortBy(savedAvatarSort as typeof avatarSortBy);
    }

    const savedBitSort = localStorage.getItem("robomill_bits_sort_preference");
    if (savedBitSort && ["name", "category"].includes(savedBitSort)) {
      setBitSortBy(savedBitSort as typeof bitSortBy);
    }
  }, []);

  const loadAvatarsData = () => {
    setIsLoadingAvatars(true);
    try {
      const loadedAvatars = listAvatars();
      setAvatars(loadedAvatars);
    } catch (error) {
      console.error("Failed to load avatars:", error);
      toast.error("Failed to load avatars");
    } finally {
      setIsLoadingAvatars(false);
    }
  };

  const loadBitsData = async () => {
    setIsLoadingBits(true);
    try {
      const loadedBits = await loadUserBitsClient();
      setBits(loadedBits);
    } catch (error) {
      console.error("Failed to load bits:", error);
      toast.error("Failed to load bits");
    } finally {
      setIsLoadingBits(false);
    }
  };

  // Avatar handlers
  const handleEditAvatar = (avatarId: string) => {
    router.push(`/?avatarId=${avatarId}`);
  };

  const handleDuplicateAvatar = async (avatarId: string) => {
    try {
      const avatar = loadAvatarFromCollection(avatarId);
      if (!avatar) {
        toast.error("Avatar not found");
        return;
      }

      const duplicatedAvatar = {
        ...avatar,
        avatarId: uuidv4(),
        name: `${avatar.name} Copy`,
        createdDate: new Date().toISOString(),
        lastModified: new Date().toISOString(),
      };

      saveAvatarToCollection(duplicatedAvatar);
      loadAvatarsData();
      toast.success(`Duplicated "${avatar.name}"`);
    } catch (error) {
      console.error("Failed to duplicate avatar:", error);
      toast.error("Failed to duplicate avatar");
    }
  };

  const handleExportAvatar = (avatarId: string) => {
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

  const handleDeleteAvatar = async (avatarId: string) => {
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

  const handleAvatarSortChange = (newSort: typeof avatarSortBy) => {
    setAvatarSortBy(newSort);
    localStorage.setItem("robomill_sort_preference", newSort);
  };

  // Bit handlers
  const handleDeleteBit = async (bitId: string) => {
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
        toast.error(
          error instanceof Error ? error.message : "Failed to delete bit"
        );
      }
    }
  };

  const handleUploadSuccess = () => {
    loadBitsData();
    setShowUploadModal(false);
  };

  const handleUploadClick = () => {
    if (!user) {
      toast.error("Sign in required", {
        description: "Please sign in to upload custom bits",
      });
      return;
    }
    setShowUploadModal(true);
  };

  const handleBitSortChange = (newSort: typeof bitSortBy) => {
    setBitSortBy(newSort);
    localStorage.setItem("robomill_bits_sort_preference", newSort);
  };

  // Filter and sort avatars
  const filteredAvatars = avatars.filter((avatar) =>
    avatar.name.toLowerCase().includes(avatarSearchTerm.toLowerCase())
  );

  const sortedAvatars = [...filteredAvatars].sort((a, b) => {
    switch (avatarSortBy) {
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

  // Filter and sort bits
  const filteredBits = bits.filter(
    (bit) =>
      bit.name.toLowerCase().includes(bitSearchTerm.toLowerCase()) ||
      bit.description.toLowerCase().includes(bitSearchTerm.toLowerCase()) ||
      bit.category.toLowerCase().includes(bitSearchTerm.toLowerCase())
  );

  const sortedBits = [...filteredBits].sort((a, b) => {
    switch (bitSortBy) {
      case "name":
        return a.name.localeCompare(b.name);
      case "category":
        return a.category.localeCompare(b.category);
      default:
        return 0;
    }
  });

  if (!isLoaded) {
    return (
      <div className="min-h-screen bg-gray-950 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  return (
    <>
      <BitUploadModal
        open={showUploadModal}
        onClose={() => setShowUploadModal(false)}
        onSuccess={handleUploadSuccess}
      />

      <div className="min-h-screen bg-gray-950 flex">
        {/* Left Sidebar */}
        <aside className="w-56 bg-gray-900 border-r border-gray-800 flex flex-col">
          {/* Logo */}
          <div className="p-6 border-b border-gray-800">
            <h1 className="text-2xl font-bold text-white">RoboMill</h1>
          </div>

          {/* Navigation */}
          <nav className="flex-1 p-4">
            <div className="space-y-2">
              <Link
                href="/"
                className="flex items-center gap-3 px-3 py-2 text-gray-400 hover:text-white hover:bg-gray-800 rounded-lg transition-colors"
              >
                <Brush className="w-5 h-5" />
                <span>Editor</span>
              </Link>

              <Link
                href="/profile"
                className="flex items-center gap-3 px-3 py-2 text-white bg-gray-800 border-l-2 border-blue-600 font-semibold rounded-lg"
              >
                <User className="w-5 h-5" />
                <span>Profile</span>
              </Link>

              <button
                disabled
                className="flex items-center gap-3 px-3 py-2 text-gray-600 cursor-not-allowed w-full rounded-lg"
                title="Coming Soon"
              >
                <Store className="w-5 h-5" />
                <span className="flex-1 text-left">Marketplace</span>
                <span className="text-xs bg-gray-800 px-2 py-0.5 rounded">
                  Soon
                </span>
              </button>

              <button
                disabled
                className="flex items-center gap-3 px-3 py-2 text-gray-600 cursor-not-allowed w-full rounded-lg"
                title="Coming Soon"
              >
                <Settings className="w-5 h-5" />
                <span className="flex-1 text-left">Settings</span>
                <span className="text-xs bg-gray-800 px-2 py-0.5 rounded">
                  Soon
                </span>
              </button>
            </div>
          </nav>

          {/* User Button */}
          <div className="p-4 border-t border-gray-800">
            <SignedIn>
              <div className="flex items-center gap-3">
                <UserButton
                  appearance={{
                    elements: {
                      avatarBox: "w-10 h-10",
                    },
                  }}
                />
                {user && (
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-white truncate">
                      {user.fullName || user.username || "User"}
                    </p>
                  </div>
                )}
              </div>
            </SignedIn>
            <SignedOut>
              <p className="text-sm text-gray-500">Sign in to continue</p>
            </SignedOut>
          </div>
        </aside>

        {/* Main Content */}
        <main className="flex-1 overflow-y-auto bg-gray-950">
          <SignedOut>
            <div className="flex flex-col items-center justify-center min-h-screen text-center px-4">
              <User className="w-24 h-24 text-gray-600 mb-6" />
              <h2 className="text-3xl font-bold text-white mb-4">
                Sign In Required
              </h2>
              <p className="text-gray-400 mb-8 max-w-md">
                Please sign in to view your profile, avatars, and custom bits.
              </p>
            </div>
          </SignedOut>

          <SignedIn>
            <div className="max-w-7xl mx-auto px-8 py-8">
              {/* Profile Header */}
              <div className="flex items-start gap-8 mb-12 pb-8 border-b border-gray-800">
                {/* Profile Image */}
                <div className="relative group">
                  <div className="w-32 h-32 rounded-full border-2 border-gray-700 overflow-hidden bg-gray-800">
                    {user?.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={user.imageUrl}
                        alt={user.fullName || "User"}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <User className="w-16 h-16 text-gray-600" />
                      </div>
                    )}
                  </div>
                </div>

                {/* Profile Info */}
                <div className="flex-1">
                  <h2 className="text-3xl font-bold text-white mb-4">
                    {user?.fullName || user?.username || "User"}
                  </h2>

                  {/* Stats */}
                  <div className="flex items-center gap-8 mb-4">
                    <div>
                      <span className="text-2xl font-semibold text-white">
                        {avatars.length}
                      </span>
                      <span className="text-gray-400 ml-2">
                        {avatars.length === 1 ? "Avatar" : "Avatars"}
                      </span>
                    </div>
                    <div>
                      <span className="text-2xl font-semibold text-white">
                        {bits.length}
                      </span>
                      <span className="text-gray-400 ml-2">Custom Bits</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Tabs */}
              <div className="mb-8">
                <div className="flex gap-8 border-b border-gray-800">
                  <button
                    onClick={() => setActiveTab("avatars")}
                    className={`pb-4 px-2 font-medium transition-colors relative ${
                      activeTab === "avatars"
                        ? "text-white"
                        : "text-gray-400 hover:text-gray-300"
                    }`}
                  >
                    Avatars
                    {activeTab === "avatars" && (
                      <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600"></div>
                    )}
                  </button>
                  <button
                    onClick={() => setActiveTab("bits")}
                    className={`pb-4 px-2 font-medium transition-colors relative ${
                      activeTab === "bits"
                        ? "text-white"
                        : "text-gray-400 hover:text-gray-300"
                    }`}
                  >
                    Bits
                    {activeTab === "bits" && (
                      <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600"></div>
                    )}
                  </button>
                </div>
              </div>

              {/* Tab Content */}
              {activeTab === "avatars" && (
                <div>
                  {/* Controls */}
                  <div className="flex flex-col sm:flex-row gap-4 mb-8">
                    <div className="flex-1">
                      <input
                        type="text"
                        placeholder="Search avatars..."
                        value={avatarSearchTerm}
                        onChange={(e) => setAvatarSearchTerm(e.target.value)}
                        className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2 text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>

                    <div className="flex items-center gap-2">
                      <label className="text-sm text-gray-400 whitespace-nowrap">
                        Sort by:
                      </label>
                      <select
                        value={avatarSortBy}
                        onChange={(e) =>
                          handleAvatarSortChange(
                            e.target.value as typeof avatarSortBy
                          )
                        }
                        className="bg-gray-800 border border-gray-700 rounded-lg px-4 py-2 text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                      >
                        <option value="lastModified">Last Modified</option>
                        <option value="name">Name (A-Z)</option>
                        <option value="bitCount">Bit Count</option>
                      </select>
                    </div>

                    <button
                      onClick={handleNewAvatar}
                      className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-2 rounded-lg font-medium transition-colors whitespace-nowrap"
                    >
                      New Avatar
                    </button>
                  </div>

                  {/* Content */}
                  {isLoadingAvatars ? (
                    <div className="flex items-center justify-center py-20">
                      <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-blue-600"></div>
                    </div>
                  ) : sortedAvatars.length === 0 ? (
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
                      <h2 className="text-2xl font-bold mb-2 text-white">
                        {avatarSearchTerm ? "No Avatars Found" : "No Avatars Yet"}
                      </h2>
                      <p className="text-gray-400 mb-6 max-w-md">
                        {avatarSearchTerm
                          ? `No avatars match "${avatarSearchTerm}"`
                          : "Create your first avatar to get started"}
                      </p>
                      {!avatarSearchTerm && (
                        <button
                          onClick={handleNewAvatar}
                          className="bg-blue-600 hover:bg-blue-700 text-white px-8 py-3 rounded-lg font-medium transition-colors"
                        >
                          Create New Avatar
                        </button>
                      )}
                    </div>
                  ) : (
                    <AvatarGrid
                      avatars={sortedAvatars}
                      onEdit={handleEditAvatar}
                      onDuplicate={handleDuplicateAvatar}
                      onExport={handleExportAvatar}
                      onDelete={handleDeleteAvatar}
                    />
                  )}
                </div>
              )}

              {activeTab === "bits" && (
                <div>
                  {/* Controls */}
                  <div className="flex flex-col sm:flex-row gap-4 mb-8">
                    <div className="flex-1">
                      <input
                        type="text"
                        placeholder="Search bits..."
                        value={bitSearchTerm}
                        onChange={(e) => setBitSearchTerm(e.target.value)}
                        className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2 text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>

                    <div className="flex items-center gap-2">
                      <label className="text-sm text-gray-400 whitespace-nowrap">
                        Sort by:
                      </label>
                      <select
                        value={bitSortBy}
                        onChange={(e) =>
                          handleBitSortChange(e.target.value as typeof bitSortBy)
                        }
                        className="bg-gray-800 border border-gray-700 rounded-lg px-4 py-2 text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                      >
                        <option value="name">Name (A-Z)</option>
                        <option value="category">Category</option>
                      </select>
                    </div>

                    <button
                      onClick={handleUploadClick}
                      className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-2 rounded-lg font-medium transition-colors whitespace-nowrap"
                    >
                      Upload Bit
                    </button>
                  </div>

                  {/* Content */}
                  {isLoadingBits ? (
                    <div className="flex items-center justify-center py-20">
                      <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-blue-600"></div>
                    </div>
                  ) : sortedBits.length === 0 ? (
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
                      <h2 className="text-2xl font-bold mb-2 text-white">
                        {bitSearchTerm ? "No Bits Found" : "No Custom Bits Yet"}
                      </h2>
                      <p className="text-gray-400 mb-6 max-w-md">
                        {bitSearchTerm
                          ? `No bits match "${bitSearchTerm}"`
                          : "Upload your first custom bit to get started"}
                      </p>
                      {!bitSearchTerm && (
                        <button
                          onClick={handleUploadClick}
                          className="bg-blue-600 hover:bg-blue-700 text-white px-8 py-3 rounded-lg font-medium transition-colors"
                        >
                          Upload Custom Bit
                        </button>
                      )}
                    </div>
                  ) : (
                    <BitGrid bits={sortedBits} onDelete={handleDeleteBit} />
                  )}
                </div>
              )}
            </div>
          </SignedIn>
        </main>
      </div>
    </>
  );
}
