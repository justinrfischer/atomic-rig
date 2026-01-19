"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { populateTestAvatars } from "@/lib/testData";
import { clearCollection, listAvatars } from "@/lib/avatarCollection";
import { useRouter } from "next/navigation";

export default function TestUtilsPage() {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [avatarCount, setAvatarCount] = useState(0);

  const handlePopulate = () => {
    try {
      const count = populateTestAvatars();
      setMessage(`✓ Successfully created ${count} test avatars!`);
      updateCount();
    } catch (error) {
      setMessage(`✗ Error: ${error}`);
    }
  };

  const handleClear = () => {
    if (
      window.confirm(
        "Are you sure you want to delete all avatars? This cannot be undone."
      )
    ) {
      try {
        clearCollection();
        setMessage("✓ All avatars cleared!");
        updateCount();
      } catch (error) {
        setMessage(`✗ Error: ${error}`);
      }
    }
  };

  const updateCount = () => {
    const avatars = listAvatars();
    setAvatarCount(avatars.length);
  };

  const handleGoToGallery = () => {
    router.push("/avatars");
  };

  // Update count on mount
  useEffect(() => {
    updateCount();
  }, []);

  return (
    <div className="min-h-screen bg-gray-950 text-white p-8">
      <div className="max-w-2xl mx-auto">
        <h1 className="text-3xl font-bold mb-2">Test Utilities</h1>
        <p className="text-gray-400 mb-8">Development tools for testing</p>

        <div className="bg-gray-900 border border-gray-800 rounded-lg p-6 mb-6">
          <h2 className="text-xl font-semibold mb-4">Avatar Collection</h2>
          <p className="text-gray-400 mb-4">
            Current avatars in collection: <strong>{avatarCount}</strong>
          </p>

          <div className="flex flex-wrap gap-3 mb-4">
            <button
              onClick={handlePopulate}
              className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg font-medium transition-colors"
            >
              Populate Test Avatars
            </button>

            <button
              onClick={updateCount}
              className="bg-gray-700 hover:bg-gray-600 text-white px-4 py-2 rounded-lg font-medium transition-colors"
            >
              Refresh Count
            </button>

            <button
              onClick={handleGoToGallery}
              className="bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-lg font-medium transition-colors"
            >
              Go to Gallery
            </button>

            <button
              onClick={handleClear}
              className="bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded-lg font-medium transition-colors"
            >
              Clear All Avatars
            </button>
          </div>

          {message && (
            <div
              className={`p-3 rounded ${
                message.startsWith("✓")
                  ? "bg-green-900/30 text-green-400"
                  : "bg-red-900/30 text-red-400"
              }`}
            >
              {message}
            </div>
          )}
        </div>

        <div className="bg-gray-900 border border-gray-800 rounded-lg p-6">
          <h2 className="text-xl font-semibold mb-2">Test Avatars Include:</h2>
          <ul className="list-disc list-inside text-gray-400 space-y-1">
            <li>Robot Warrior - Blue metallic armor</li>
            <li>Steampunk Explorer - Victorian brass design</li>
            <li>Neon Dancer - Vibrant glowing accents</li>
            <li>Desert Nomad - Minimalist design</li>
            <li>Space Marine - Heavy armored combat unit</li>
          </ul>
        </div>

        <div className="mt-6 text-center">
          <Link
            href="/"
            className="text-blue-400 hover:text-blue-300 underline"
          >
            ← Back to Editor
          </Link>
        </div>
      </div>
    </div>
  );
}
