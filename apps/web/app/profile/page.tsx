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
  FolderOpen,
  ShoppingBag,
  LayoutDashboard,
  Crown,
} from "lucide-react";
import { useCreatorStatus } from "@/lib/hooks/useCreatorStatus";
import { AvatarGrid } from "@/components/avatars/AvatarGrid";
import { BitGrid } from "@/components/bits/BitGrid";
import BitCollectionGrid from "@/components/bits/BitCollectionGrid";
import BitUploadModal from "@/components/editor/BitUploadModal";
import BitEditorModal from "@/components/editor/BitEditorModal";
import { ThemeToggleButton } from '@/components/ui/ThemeToggleButton';
import {
  listAvatars,
  loadAvatarFromCollection,
  deleteAvatarFromCollection,
  saveAvatarToCollection,
  type AvatarSummary,
} from "@/lib/avatarCollection";
import { loadUserBitsClient, type BitDefinition } from "@/lib/bitCatalog";
import {
  listCollections,
  deleteCollection,
  invalidateCollectionsCache,
} from "@/lib/bitCollectionManager";
import { type BitCollectionSummary } from "@/lib/bitCollectionSchema";
import { exportAvatarJSON } from "@/lib/avatarExport";
import { toast } from "sonner";
import { v4 as uuidv4 } from "uuid";
import PublishListingModal from "@/components/marketplace/PublishListingModal";

type TabType = "avatars" | "bits" | "collections";

export default function ProfilePage() {
  const router = useRouter();
  const { user, isLoaded } = useUser();
  const { isCreator } = useCreatorStatus();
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
  const [editingBitId, setEditingBitId] = useState<string | null>(null);

  // Collections state
  const [collections, setCollections] = useState<BitCollectionSummary[]>([]);
  const [collectionSearchTerm, setCollectionSearchTerm] = useState("");
  const [isLoadingCollections, setIsLoadingCollections] = useState(true);

  // Marketplace sell state
  const [sellModal, setSellModal] = useState<{
    itemId: string
    itemType: 'bit' | 'collection' | 'avatar'
    defaultTitle: string
  } | null>(null);

  // Load avatars
  useEffect(() => {
    loadAvatarsData();
  }, []);

  // Load bits
  useEffect(() => {
    loadBitsData();
  }, []);

  // Load collections
  useEffect(() => {
    loadCollectionsData();
  }, []);

  // Load saved sort preferences
  useEffect(() => {
    const savedAvatarSort = localStorage.getItem("atomicrig_sort_preference");
    if (
      savedAvatarSort &&
      ["lastModified", "name", "bitCount"].includes(savedAvatarSort)
    ) {
      setAvatarSortBy(savedAvatarSort as typeof avatarSortBy);
    }

    const savedBitSort = localStorage.getItem("atomicrig_bits_sort_preference");
    if (savedBitSort && ["name", "category"].includes(savedBitSort)) {
      setBitSortBy(savedBitSort as typeof bitSortBy);
    }
  }, []);

  const loadAvatarsData = async () => {
    setIsLoadingAvatars(true);
    try {
      // Load from localStorage
      const localAvatars = listAvatars();
      const localIds = new Set(localAvatars.map((a) => a.avatarId));

      // Also fetch cloud-saved avatars from the API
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
        // Cloud fetch is best-effort
        console.warn('Failed to fetch cloud avatars:', e);
      }

      // Merge: cloud avatars not already in localStorage come first
      const merged = [
        ...localAvatars,
        ...cloudAvatars.filter((a) => !localIds.has(a.avatarId)),
      ];
      setAvatars(merged);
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

  const loadCollectionsData = async () => {
    setIsLoadingCollections(true);
    try {
      const loaded = await listCollections();
      setCollections(loaded);
    } catch (error) {
      console.error("Failed to load collections:", error);
      toast.error("Failed to load collections");
    } finally {
      setIsLoadingCollections(false);
    }
  };

  // Avatar handlers
  const handleEditAvatar = (avatarId: string) => {
    router.push(`/editor?avatarId=${avatarId}`);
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
    localStorage.setItem("atomicrig_sort_preference", newSort);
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

  const handleUploadSuccess = (_bitId: string) => {
    loadBitsData();
    setShowUploadModal(false);
  };

  const handleEditBit = (bitId: string) => {
    setEditingBitId(bitId);
  };

  const handleBitSaved = () => {
    loadUserBitsClient().then(setBits).catch(() => {});
  };

  const handleDeleteCollection = async (collection: BitCollectionSummary) => {
    const confirmed = window.confirm(
      `Delete collection "${collection.name}"? This cannot be undone.`
    );
    if (!confirmed) return;
    try {
      await deleteCollection(collection.id);
      invalidateCollectionsCache();
      setCollections((prev) => prev.filter((c) => c.id !== collection.id));
      toast.success("Collection deleted");
    } catch (error) {
      console.error("Failed to delete collection:", error);
      toast.error("Failed to delete collection");
    }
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

  // Sell handlers — open PublishListingModal for the right item type
  const handleSellBit = (bitId: string) => {
    const bit = bits.find((b) => b.id === bitId);
    if (!bit) return;
    setSellModal({ itemId: bitId, itemType: 'bit', defaultTitle: bit.name });
  };

  const handleSellCollection = (collection: BitCollectionSummary) => {
    setSellModal({ itemId: collection.id, itemType: 'collection', defaultTitle: collection.name });
  };

  const handleSellAvatar = (avatarId: string) => {
    const avatar = avatars.find((a) => a.avatarId === avatarId);
    if (!avatar) return;
    setSellModal({ itemId: avatarId, itemType: 'avatar', defaultTitle: avatar.name });
  };

  const handleBitSortChange = (newSort: typeof bitSortBy) => {
    setBitSortBy(newSort);
    localStorage.setItem("atomicrig_bits_sort_preference", newSort);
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
      <div className="min-h-screen bg-[var(--color-page-bg)] flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-blue-500"></div>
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

      <div className="h-screen bg-[var(--color-page-bg)] flex overflow-hidden">
        {/* Left Sidebar */}
        <aside className="w-56 glass-pill border-r border-[var(--color-border-subtle)] flex flex-col rounded-none">
          {/* Logo */}
          <div className="p-6 border-b border-blue-100/40">
            <h1 className="text-2xl font-bold text-slate-800">Atomic Rig</h1>
          </div>

          {/* Navigation */}
          <nav className="flex-1 p-4">
            <div className="space-y-2">
              <Link
                href="/editor"
                className="flex items-center gap-3 px-3 py-2 text-slate-500 hover:text-slate-800 hover:bg-blue-50 rounded-lg transition-colors"
              >
                <Brush className="w-5 h-5" />
                <span>Editor</span>
              </Link>

              <Link
                href="/profile"
                className="flex items-center gap-3 px-3 py-2 text-blue-700 bg-blue-50 border-l-2 border-blue-500 font-semibold rounded-lg"
              >
                <User className="w-5 h-5" />
                <span>Profile</span>
              </Link>

              <Link
                href="/marketplace"
                className="flex items-center gap-3 px-3 py-2 text-slate-500 hover:text-slate-800 hover:bg-blue-50 rounded-lg transition-colors"
              >
                <Store className="w-5 h-5" />
                <span>Marketplace</span>
              </Link>

              <Link
                href="/marketplace/purchases"
                className="flex items-center gap-3 px-3 py-2 text-slate-500 hover:text-slate-800 hover:bg-blue-50 rounded-lg transition-colors"
              >
                <ShoppingBag className="w-5 h-5" />
                <span>Purchases</span>
              </Link>

              <Link
                href="/upgrade"
                className="flex items-center gap-3 px-3 py-2 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded-lg transition-colors"
              >
                <Crown className="w-5 h-5" />
                <span>Upgrade</span>
              </Link>

              {isCreator && (
                <Link
                  href="/creator/dashboard"
                  className="flex items-center gap-3 px-3 py-2 text-slate-500 hover:text-slate-800 hover:bg-blue-50 rounded-lg transition-colors"
                >
                  <LayoutDashboard className="w-5 h-5" />
                  <span>Creator Dashboard</span>
                </Link>
              )}

              <button
                disabled
                className="flex items-center gap-3 px-3 py-2 text-slate-400 cursor-not-allowed w-full rounded-lg"
                title="Coming Soon"
              >
                <Settings className="w-5 h-5" />
                <span className="flex-1 text-left">Settings</span>
                <span className="text-xs bg-blue-50 text-slate-500 px-2 py-0.5 rounded">
                  Soon
                </span>
              </button>
            </div>
          </nav>

          {/* User Button */}
          <div className="p-4 border-t border-blue-100/40">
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
                    <p className="text-sm font-medium text-slate-800 truncate">
                      {user.fullName || user.username || "User"}
                    </p>
                  </div>
                )}
                <ThemeToggleButton />
              </div>
            </SignedIn>
            <SignedOut>
              <div className="flex items-center justify-between">
                <p className="text-sm text-slate-500">Sign in to continue</p>
                <ThemeToggleButton />
              </div>
            </SignedOut>
          </div>
        </aside>

        {/* Main Content */}
        <main className="flex-1 overflow-y-auto bg-[var(--color-page-bg)]">
          <SignedOut>
            <div className="flex flex-col items-center justify-center min-h-screen text-center px-4">
              <User className="w-24 h-24 text-slate-300 mb-6" />
              <h2 className="text-3xl font-bold text-slate-800 mb-4">
                Sign In Required
              </h2>
              <p className="text-slate-500 mb-8 max-w-md">
                Please sign in to view your profile, avatars, and custom bits.
              </p>
            </div>
          </SignedOut>

          <SignedIn>
            <div className="max-w-7xl mx-auto px-8 py-8">
              {/* Profile Header */}
              <div className="flex items-start gap-8 mb-12 pb-8 border-b border-blue-100/40">
                {/* Profile Image */}
                <div className="relative group">
                  <div className="w-32 h-32 rounded-full border-2 border-blue-100 overflow-hidden bg-blue-50">
                    {user?.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={user.imageUrl}
                        alt={user.fullName || "User"}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <User className="w-16 h-16 text-slate-300" />
                      </div>
                    )}
                  </div>
                </div>

                {/* Profile Info */}
                <div className="flex-1">
                  <h2 className="text-3xl font-bold text-slate-800 mb-4">
                    {user?.fullName || user?.username || "User"}
                  </h2>

                  {/* Stats */}
                  <div className="flex items-center gap-8 mb-4">
                    <div>
                      <span className="text-2xl font-semibold text-slate-800">
                        {avatars.length}
                      </span>
                      <span className="text-slate-500 ml-2">
                        {avatars.length === 1 ? "Avatar" : "Avatars"}
                      </span>
                    </div>
                    <div>
                      <span className="text-2xl font-semibold text-slate-800">
                        {bits.length}
                      </span>
                      <span className="text-slate-500 ml-2">Custom Bits</span>
                    </div>
                    <div>
                      <span className="text-2xl font-semibold text-slate-800">
                        {collections.length}
                      </span>
                      <span className="text-slate-500 ml-2">Collections</span>
                    </div>
                  </div>

                  {/* Plan status */}
                  {(() => {
                    const tier = (user?.publicMetadata?.tier as string | undefined) ?? 'free'
                    const isPro = tier === 'pro' || tier === 'dev'
                    return isPro ? (
                      <Link
                        href="/upgrade"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full bg-blue-100 text-blue-700 ring-1 ring-blue-300 hover:bg-blue-200 transition-colors"
                      >
                        <Crown className="w-3 h-3" />
                        Pro plan
                      </Link>
                    ) : (
                      <Link
                        href="/upgrade"
                        className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1 rounded-full bg-slate-100 text-slate-500 hover:bg-blue-50 hover:text-blue-600 ring-1 ring-slate-200 transition-colors"
                      >
                        <Crown className="w-3 h-3" />
                        Free plan · Upgrade →
                      </Link>
                    )
                  })()}
                </div>
              </div>

              {/* Tabs */}
              <div className="mb-6">
                <div className="flex gap-8 border-b border-blue-100/40">
                  <button
                    onClick={() => setActiveTab("avatars")}
                    className={`pb-4 px-2 font-medium transition-colors relative ${
                      activeTab === "avatars"
                        ? "text-slate-800"
                        : "text-slate-500 hover:text-slate-700"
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
                        ? "text-slate-800"
                        : "text-slate-500 hover:text-slate-700"
                    }`}
                  >
                    Bits
                    {activeTab === "bits" && (
                      <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600"></div>
                    )}
                  </button>
                  <button
                    onClick={() => setActiveTab("collections")}
                    className={`pb-4 px-2 font-medium transition-colors relative ${
                      activeTab === "collections"
                        ? "text-slate-800"
                        : "text-slate-500 hover:text-slate-700"
                    }`}
                  >
                    Collections
                    {activeTab === "collections" && (
                      <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600"></div>
                    )}
                  </button>
                </div>
              </div>

              {/* Tab Content */}
              <div className="pb-8">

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
                        className="w-full bg-white/60 border border-blue-200 rounded-xl px-4 py-2 text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-400"
                      />
                    </div>

                    <div className="flex items-center gap-2">
                      <label className="text-sm text-slate-500 whitespace-nowrap">
                        Sort by:
                      </label>
                      <select
                        value={avatarSortBy}
                        onChange={(e) =>
                          handleAvatarSortChange(
                            e.target.value as typeof avatarSortBy
                          )
                        }
                        className="bg-white/60 border border-blue-200 rounded-xl px-4 py-2 text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-400"
                      >
                        <option value="lastModified">Last Modified</option>
                        <option value="name">Name (A-Z)</option>
                        <option value="bitCount">Bit Count</option>
                      </select>
                    </div>

                    <button
                      onClick={handleNewAvatar}
                      className="blue-glow-btn px-6 py-2 rounded-full font-medium whitespace-nowrap"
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
                        className="h-24 w-24 text-slate-300 mb-6"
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
                      <h2 className="text-2xl font-bold mb-2 text-slate-800">
                        {avatarSearchTerm ? "No Avatars Found" : "No Avatars Yet"}
                      </h2>
                      <p className="text-slate-500 mb-6 max-w-md">
                        {avatarSearchTerm
                          ? `No avatars match "${avatarSearchTerm}"`
                          : "Create your first avatar to get started"}
                      </p>
                      {!avatarSearchTerm && (
                        <button
                          onClick={handleNewAvatar}
                          className="blue-glow-btn px-8 py-3 rounded-full font-medium"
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
                      onSell={user ? handleSellAvatar : undefined}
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
                        className="w-full bg-white/60 border border-blue-200 rounded-xl px-4 py-2 text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-400"
                      />
                    </div>

                    <div className="flex items-center gap-2">
                      <label className="text-sm text-slate-500 whitespace-nowrap">
                        Sort by:
                      </label>
                      <select
                        value={bitSortBy}
                        onChange={(e) =>
                          handleBitSortChange(e.target.value as typeof bitSortBy)
                        }
                        className="bg-white/60 border border-blue-200 rounded-xl px-4 py-2 text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-400"
                      >
                        <option value="name">Name (A-Z)</option>
                        <option value="category">Category</option>
                      </select>
                    </div>

                    <button
                      onClick={handleUploadClick}
                      className="blue-glow-btn px-6 py-2 rounded-full font-medium whitespace-nowrap"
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
                        className="h-24 w-24 text-slate-300 mb-6"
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
                      <h2 className="text-2xl font-bold mb-2 text-slate-800">
                        {bitSearchTerm ? "No Bits Found" : "No Custom Bits Yet"}
                      </h2>
                      <p className="text-slate-500 mb-6 max-w-md">
                        {bitSearchTerm
                          ? `No bits match "${bitSearchTerm}"`
                          : "Upload your first custom bit to get started"}
                      </p>
                      {!bitSearchTerm && (
                        <button
                          onClick={handleUploadClick}
                          className="blue-glow-btn px-8 py-3 rounded-full font-medium"
                        >
                          Upload Custom Bit
                        </button>
                      )}
                    </div>
                  ) : (
                    <BitGrid bits={sortedBits} onDelete={handleDeleteBit} onEdit={handleEditBit} onSell={user ? handleSellBit : undefined} />
                  )}
                </div>
              )}

              {activeTab === "collections" && (
                <div>
                  {/* Controls */}
                  <div className="flex flex-col sm:flex-row gap-4 mb-8">
                    <div className="flex-1">
                      <input
                        type="text"
                        placeholder="Search collections..."
                        value={collectionSearchTerm}
                        onChange={(e) => setCollectionSearchTerm(e.target.value)}
                        className="w-full bg-white/60 border border-blue-200 rounded-xl px-4 py-2 text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-400"
                      />
                    </div>
                  </div>

                  {/* Empty state when no collections exist at all */}
                  {!isLoadingCollections && collections.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-20 text-center">
                      <FolderOpen className="h-24 w-24 text-slate-300 mb-6" />
                      <h2 className="text-2xl font-bold mb-2 text-slate-800">No Collections Yet</h2>
                      <p className="text-slate-500 mb-6 max-w-md">
                        Select bits on your avatar in the editor, then save them as a collection to reuse across builds.
                      </p>
                      <button
                        onClick={() => router.push("/")}
                        className="blue-glow-btn px-8 py-3 rounded-full font-medium"
                      >
                        Open Editor
                      </button>
                    </div>
                  ) : (
                    <BitCollectionGrid
                      collections={collections}
                      loading={isLoadingCollections}
                      searchQuery={collectionSearchTerm}
                      onApply={() => {}}
                      onMirrorApply={() => {}}
                      onDelete={handleDeleteCollection}
                      onSell={user ? handleSellCollection : undefined}
                    />
                  )}
                </div>
              )}

              </div>{/* end tab content */}
            </div>
          </SignedIn>
        </main>
      </div>

      <BitEditorModal
        bitId={editingBitId}
        onClose={() => setEditingBitId(null)}
        onSaved={handleBitSaved}
      />

      {/* Sell on Marketplace modal */}
      {sellModal && (
        <PublishListingModal
          itemId={sellModal.itemId}
          itemType={sellModal.itemType}
          defaultTitle={sellModal.defaultTitle}
          onClose={() => setSellModal(null)}
          onPublished={() => {
            toast.success('Listing submitted!', {
              description: `"${sellModal.defaultTitle}" is pending review.`,
            })
            setSellModal(null)
          }}
        />
      )}
    </>
  );
}
