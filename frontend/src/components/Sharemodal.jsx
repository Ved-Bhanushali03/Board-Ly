import React, { useEffect, useState } from "react";

/**
 * ShareModal
 * A lightweight, reusable dialog for sharing the current whiteboard's link.
 * Styling follows the same conventions as the "Create Whiteboard" modal in Dashboard.jsx
 * (glass surfaces, rounded-2xl cards, Material Symbols icons, Tailwind utility classes).
 */
const ShareModal = ({ isOpen, onClose, shareLink }) => {
  const [copyState, setCopyState] = useState("idle"); // "idle" | "copied" | "error"

  // Close on Escape key, with proper listener cleanup
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        onClose();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  // Reset transient copy feedback whenever the modal is (re)opened
  useEffect(() => {
    if (isOpen) {
      setCopyState("idle");
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleCopyLink = async () => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(shareLink);
      } else {
        // Fallback for browsers/contexts without Clipboard API support
        const textArea = document.createElement("textarea");
        textArea.value = shareLink;
        textArea.style.position = "fixed";
        textArea.style.left = "-9999px";
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        const successful = document.execCommand("copy");
        document.body.removeChild(textArea);
        if (!successful) throw new Error("execCommand copy failed");
      }
      setCopyState("copied");
      setTimeout(() => setCopyState("idle"), 2000);
    } catch (err) {
      setCopyState("error");
      setTimeout(() => setCopyState("idle"), 3000);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-modal-title"
        className="w-full max-w-md bg-surface-container-high border border-outline-variant rounded-2xl p-6 shadow-2xl relative animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4 pb-3 border-b border-outline-variant/40">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-primary-container/20 text-primary flex items-center justify-center">
              <span className="material-symbols-outlined text-[20px]">share</span>
            </div>
            <h3 id="share-modal-title" className="font-headline-md text-lg font-bold text-on-surface">
              Share Whiteboard
            </h3>
          </div>
          <button
            onClick={onClose}
            aria-label="Close share dialog"
            className="p-1 rounded-lg text-outline hover:text-on-surface hover:bg-surface-variant/50 transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        <p className="text-xs text-on-surface-variant mb-1.5">
          Anyone with this link and access to your account can open this whiteboard.
        </p>

        <div className="flex items-stretch gap-2 mt-2">
          <div className="flex-1 min-w-0 bg-surface-container-lowest border border-outline-variant rounded-xl px-4 py-2.5 flex items-center">
            <span
              className="text-sm text-on-surface-variant truncate"
              title={shareLink}
            >
              {shareLink}
            </span>
          </div>
          <button
            onClick={handleCopyLink}
            aria-label="Copy shareable link"
            className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold transition-all shadow-md active:scale-95 cursor-pointer shrink-0 ${
              copyState === "copied"
                ? "bg-tertiary-container/80 text-on-tertiary-container"
                : copyState === "error"
                ? "bg-error-container/40 text-error"
                : "bg-primary-container text-on-primary-container hover:glow-primary"
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">
              {copyState === "copied" ? "check" : copyState === "error" ? "error" : "content_copy"}
            </span>
            <span className="hidden sm:inline">
              {copyState === "copied" ? "Copied!" : copyState === "error" ? "Failed" : "Copy Link"}
            </span>
          </button>
        </div>

        {copyState === "copied" && (
          <p className="text-xs text-tertiary mt-2">Link copied successfully!</p>
        )}
        {copyState === "error" && (
          <p className="text-xs text-error mt-2">
            Unable to copy the link. Please copy it manually.
          </p>
        )}

        <div className="flex items-center justify-end gap-3 mt-5 pt-3 border-t border-outline-variant/40">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm font-medium text-on-surface-variant hover:bg-surface-variant/50 transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

export default ShareModal;