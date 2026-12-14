import { useEffect, useState } from "react";
import {
  deleteBoardInvite,
  fetchBoardInvites,
  revokeBoardInvite,
} from "../../services/boardService";

const STATUS_STYLES = {
  active: { label: "Active", className: "bg-tertiary-container/30 text-tertiary" },
  expired: { label: "Expired", className: "bg-surface-variant text-outline" },
  deactivated: { label: "Deactivated", className: "bg-error-container/30 text-error" },
};

const formatDateTime = (value) =>
  new Date(value).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

const formatTimeLeft = (milliseconds) => {
  const minutes = Math.max(1, Math.floor(milliseconds / 60000));
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  if (days) return `${days}d ${hours}h left`;
  if (hours) return `${hours}h ${minutes % 60}m left`;
  return `${minutes}m left`;
};

// Owner-only list of every invite link for a board. Mounted inside the invite
// panel, so it reloads each time the panel is opened.
const ShareLinks = ({ boardId, refreshKey, memberIds, onRemoveMember, onLinkDisabled }) => {
  const [links, setLinks] = useState(null);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState(null);
  const [reloadCount, setReloadCount] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let cancelled = false;
    fetchBoardInvites(boardId)
      .then((result) => {
        if (cancelled) return;
        setLinks(result.invites);
        setNow(Date.now());
        setError("");
      })
      .catch((requestError) => {
        if (!cancelled) setError(requestError.response?.data?.message || "Could not load invite links");
      });
    return () => {
      cancelled = true;
    };
  }, [boardId, refreshKey, reloadCount]);

  // Keeps the countdowns current and flips links to "Expired" while open.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const disableLink = async (link, action, confirmation, failureMessage) => {
    if (!window.confirm(confirmation)) return;
    setBusyId(link.id);
    setError("");
    try {
      await action(boardId, link.id);
      onLinkDisabled(link.id);
      setReloadCount((count) => count + 1);
    } catch (requestError) {
      setError(requestError.response?.data?.message || failureMessage);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="mt-4 border-t border-outline-variant/50 pt-3">
      <div className="mb-1 flex items-center justify-between">
        <p className="font-label-md text-[11px] uppercase tracking-widest text-outline">Invite links</p>
        <button
          type="button"
          onClick={() => setReloadCount((count) => count + 1)}
          className="rounded p-0.5 text-outline hover:text-on-surface"
          title="Refresh links"
        >
          <span className="material-symbols-outlined text-[16px]">refresh</span>
        </button>
      </div>
      <p className="mb-2 text-[10px] text-outline">
        Link leaked? Deactivate it, then remove anyone who should not have joined.
      </p>

      {error && <p role="alert" className="mb-2 text-xs text-error">{error}</p>}
      {!links && !error && <p className="text-xs text-outline">Loading...</p>}
      {links?.length === 0 && <p className="text-xs text-outline">No invite links yet.</p>}

      {links?.map((link) => {
        const expiresIn = new Date(link.expiresAt).getTime() - now;
        const status = link.status === "active" && expiresIn <= 0 ? "expired" : link.status;
        const style = STATUS_STYLES[status];
        const joined = link.usedBy;

        return (
          <div key={link.id} className="mb-2 rounded-lg border border-outline-variant/50 bg-surface-container-lowest/60 p-2">
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-xs font-semibold text-on-surface">
                {link.role === "editor" ? "Can edit" : "Can view"}
                {link.tokenHint && <span className="ml-1.5 font-normal text-outline">ends in {link.tokenHint}</span>}
              </p>
              <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${style.className}`}>
                {style.label}
              </span>
            </div>

            <p className="mt-1 text-[10px] text-on-surface-variant">
              {status === "active" && `Expires ${formatDateTime(link.expiresAt)} (${formatTimeLeft(expiresIn)})`}
              {status === "expired" && `Expired ${formatDateTime(link.expiresAt)}`}
              {status === "deactivated" && `Deactivated ${formatDateTime(link.revokedAt)}`}
            </p>
            <p className="text-[10px] text-outline">Created {formatDateTime(link.createdAt)}</p>

            {joined.length > 0 && (
              <div className="mt-1">
                <p className="text-[10px] text-outline">Joined with this link:</p>
                {joined.map((person) => (
                  <div key={person.id} className="flex items-center justify-between gap-2">
                    <span className="truncate text-[11px] text-on-surface">{person.name}</span>
                    {memberIds.includes(String(person.id)) ? (
                      <button
                        type="button"
                        onClick={() => onRemoveMember(String(person.id))}
                        className="shrink-0 text-[10px] font-semibold text-error hover:underline"
                      >
                        Remove
                      </button>
                    ) : (
                      <span className="shrink-0 text-[10px] text-outline">Removed</span>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className="mt-1.5 flex justify-end gap-1">
              {status === "active" && (
                <button
                  type="button"
                  disabled={busyId === link.id}
                  onClick={() => disableLink(
                    link,
                    revokeBoardInvite,
                    "Deactivate this link? Nobody else can join with it. People who already joined keep their access.",
                    "Could not deactivate link"
                  )}
                  className="rounded bg-secondary-container/60 px-2 py-1 text-[10px] font-semibold text-on-secondary-container disabled:opacity-50"
                >
                  Deactivate
                </button>
              )}
              <button
                type="button"
                disabled={busyId === link.id}
                onClick={() => disableLink(
                  link,
                  deleteBoardInvite,
                  "Delete this link and its history? This cannot be undone. People who already joined keep their access.",
                  "Could not delete link"
                )}
                className="rounded px-2 py-1 text-[10px] font-semibold text-error hover:bg-error-container/20 disabled:opacity-50"
              >
                Delete
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
};

export default ShareLinks;
