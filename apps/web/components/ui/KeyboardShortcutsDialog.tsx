"use client";

import { useEffect } from "react";

interface KeyboardShortcutsDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

interface Shortcut {
  keys: string[];
  description: string;
  category: string;
}

const shortcuts: Shortcut[] = [
  {
    keys: ["Ctrl", "S"],
    description: "Save avatar to collection",
    category: "File Operations",
  },
  {
    keys: ["Ctrl", "⇧", "S"],
    description: "Export avatar as JSON",
    category: "File Operations",
  },
  {
    keys: ["Ctrl", "N"],
    description: "Create new avatar",
    category: "File Operations",
  },
  {
    keys: ["Ctrl", "O"],
    description: "Open avatar (future)",
    category: "File Operations",
  },
  {
    keys: ["Ctrl", "Z"],
    description: "Undo last action",
    category: "Edit Operations",
  },
  {
    keys: ["Ctrl", "Y"],
    description: "Redo last undone action",
    category: "Edit Operations",
  },
  {
    keys: ["Ctrl", "M"],
    description: "Mirror bits left/right",
    category: "Edit Operations",
  },
  {
    keys: ["W"],
    description: "Switch to translate mode",
    category: "Editor Controls",
  },
  {
    keys: ["E"],
    description: "Switch to rotate mode",
    category: "Editor Controls",
  },
  {
    keys: ["R"],
    description: "Switch to scale mode",
    category: "Editor Controls",
  },
  {
    keys: ["F"],
    description: "Focus on selected bit",
    category: "Editor Controls",
  },
  {
    keys: ["A"],
    description: "Frame all bits in viewport",
    category: "Editor Controls",
  },
  {
    keys: ["Delete"],
    description: "Remove selected bit",
    category: "Editor Controls",
  },
  {
    keys: ["Ctrl", "B"],
    description: "Toggle quick load sidebar",
    category: "Navigation",
  },
  {
    keys: ["Esc"],
    description: "Close dialogs or cancel operations",
    category: "Navigation",
  },
];

// Group shortcuts by category
const groupedShortcuts = shortcuts.reduce((acc, shortcut) => {
  if (!acc[shortcut.category]) {
    acc[shortcut.category] = [];
  }
  acc[shortcut.category].push(shortcut);
  return acc;
}, {} as Record<string, Shortcut[]>);

export function KeyboardShortcutsDialog({
  isOpen,
  onClose,
}: KeyboardShortcutsDialogProps) {
  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  // Detect if Mac for displaying ⌘ instead of Ctrl
  const isMac =
    typeof window !== "undefined" &&
    navigator.platform.toUpperCase().indexOf("MAC") >= 0;
  const modKey = isMac ? "⌘" : "Ctrl";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Dialog */}
      <div className="relative bg-gray-900 border border-gray-700 rounded-lg shadow-2xl max-w-2xl w-full mx-4 max-h-[80vh] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-800">
          <div className="flex items-center gap-3">
            <svg
              className="w-6 h-6 text-blue-400"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4"
              />
            </svg>
            <h2 className="text-xl font-bold text-white">Keyboard Shortcuts</h2>
          </div>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-white transition-colors p-1 rounded hover:bg-gray-800"
          >
            <svg
              className="w-5 h-5"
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

        {/* Content */}
        <div className="overflow-y-auto p-6">
          {Object.entries(groupedShortcuts).map(([category, categoryShortcuts]) => (
            <div key={category} className="mb-6 last:mb-0">
              <h3 className="text-sm font-semibold text-gray-400 uppercase tracking-wide mb-3">
                {category}
              </h3>
              <div className="space-y-2">
                {categoryShortcuts.map((shortcut, index) => (
                  <div
                    key={index}
                    className="flex items-center justify-between py-2 px-3 rounded bg-gray-800/50 hover:bg-gray-800 transition-colors"
                  >
                    <span className="text-gray-200">{shortcut.description}</span>
                    <div className="flex items-center gap-1">
                      {shortcut.keys.map((key, keyIndex) => (
                        <span key={keyIndex} className="flex items-center gap-1">
                          <kbd className="px-2 py-1 text-xs font-semibold text-gray-200 bg-gray-700 border border-gray-600 rounded shadow-sm min-w-[2rem] text-center">
                            {key === "Ctrl" ? modKey : key}
                          </kbd>
                          {keyIndex < shortcut.keys.length - 1 && (
                            <span className="text-gray-500 text-xs">+</span>
                          )}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}

          {/* Additional Tips */}
          <div className="mt-8 p-4 bg-blue-900/20 border border-blue-800/30 rounded-lg">
            <div className="flex items-start gap-3">
              <svg
                className="w-5 h-5 text-blue-400 mt-0.5 flex-shrink-0"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
              <div>
                <h4 className="text-sm font-semibold text-blue-300 mb-1">
                  Pro Tips
                </h4>
                <ul className="text-sm text-gray-400 space-y-1">
                  <li>• Auto-save runs every 60 seconds when you have unsaved changes</li>
                  <li>• All changes are saved locally in your browser</li>
                  <li>• Export avatars as JSON to back them up or share</li>
                </ul>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-gray-800 bg-gray-900/50">
          <div className="flex items-center justify-between text-sm">
            <span className="text-gray-400">
              Press <kbd className="px-2 py-0.5 text-xs bg-gray-700 border border-gray-600 rounded">Esc</kbd> to close
            </span>
            <button
              onClick={onClose}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded transition-colors"
            >
              Got it
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
