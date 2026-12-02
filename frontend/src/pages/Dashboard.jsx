import React, { useState, useEffect, useMemo, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { fetchUserBoards, createNewBoard, removeBoard, joinBoardByInvite } from "../services/boardService";

const gradients = [
  "from-indigo-950/80 via-slate-900 to-indigo-900/40",
  "from-rose-950/80 via-zinc-900 to-slate-900",
  "from-emerald-950/80 via-neutral-900 to-teal-950/50",
  "from-purple-950/80 via-stone-900 to-fuchsia-950/40",
  "from-blue-950/80 via-zinc-900 to-cyan-950/40",
];

const formatRelativeTime = (dateString) => {
  if (!dateString) return "Just now";
  const date = new Date(dateString);
  const now = new Date();
  const diffInSeconds = Math.floor((now - date) / 1000);

  if (diffInSeconds < 60) return "Just now";
  if (diffInSeconds < 3600) return `${Math.floor(diffInSeconds / 60)}m ago`;
  if (diffInSeconds < 86400) return `${Math.floor(diffInSeconds / 3600)}h ago`;
  if (diffInSeconds < 172800) return "Yesterday";
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
};

const Dashboard = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [boards, setBoards] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState("grid");

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [boardTitle, setBoardTitle] = useState("");
  const [boardDescription, setBoardDescription] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState("");

  const [isJoinModalOpen, setIsJoinModalOpen] = useState(false);
  const [joinCode, setJoinCode] = useState("");
  const [isJoining, setIsJoining] = useState(false);
  const [joinError, setJoinError] = useState("");

  const [showUserMenu, setShowUserMenu] = useState(false);
  const [activeBoardMenu, setActiveBoardMenu] = useState(null);

  // Which slice of the board list we're showing: everything, boards the
  // user created, or boards someone else invited them into.
  const [activeFilter, setActiveFilter] = useState("all");

  useEffect(() => {
    loadBoards();
  }, []);

  const loadBoards = async () => {
    try {
      setLoading(true);
      setError("");
      const data = await fetchUserBoards();
      if (data.success) {
        setBoards(data.boards || []);
      }
    } catch (err) {
      setError(err.response?.data?.message || "Failed to load your whiteboards");
    } finally {
      setLoading(false);
    }
  };

  const handleCreateBoard = async (e) => {
    e.preventDefault();
    if (!boardTitle.trim()) {
      setCreateError("Please enter a whiteboard title");
      return;
    }

    try {
      setIsCreating(true);
      setCreateError("");
      const response = await createNewBoard({
        title: boardTitle.trim(),
        description: boardDescription.trim(),
      });

      if (response.success && response.board) {
        setBoardTitle("");
        setBoardDescription("");
        setIsModalOpen(false);
        navigate(`/board/${response.board._id}`);
      }
    } catch (err) {
      setCreateError(err.response?.data?.message || "Failed to create whiteboard");
    } finally {
      setIsCreating(false);
    }
  };

  const handleJoinBoard = async (e) => {
    e.preventDefault();
    if (!joinCode.trim()) {
      setJoinError("Paste the invite link or token you were given");
      return;
    }

    try {
      setIsJoining(true);
      setJoinError("");
      const response = await joinBoardByInvite(joinCode.trim());

      if (response.success && response.board) {
        setJoinCode("");
        setIsJoinModalOpen(false);
        navigate(`/board/${response.board._id}`);
      }
    } catch (err) {
      setJoinError(err.response?.data?.message || "This invite link is invalid or has expired");
    } finally {
      setIsJoining(false);
    }
  };

  const handleDeleteBoard = async (e, boardId) => {
    e.stopPropagation();
    setActiveBoardMenu(null);
    if (!window.confirm("Are you sure you want to delete this whiteboard?")) return;

    try {
      const response = await removeBoard(boardId);
      if (response.success) {
        setBoards((prev) => prev.filter((b) => b._id !== boardId));
      }
    } catch (err) {
      alert(err.response?.data?.message || "Could not delete whiteboard");
    }
  };

  // A board is "owned" when its populated owner matches the signed-in user.
  // Login/register responses key the user as `id`, not `_id`, so we compare
  // against that.
  const isOwnedByMe = useCallback((board) => board.owner?._id === user?.id, [user?.id]);

  const boardTabs = useMemo(
    () => [
      { key: "all", label: "All Whiteboards", count: boards.length },
      { key: "owned", label: "Owned by Me", count: boards.filter(isOwnedByMe).length },
      { key: "shared", label: "Shared with Me", count: boards.filter((b) => !isOwnedByMe(b)).length },
    ],
    [boards, isOwnedByMe]
  );

  const filteredBoards = useMemo(() => {
    let result = boards;

    if (activeFilter === "owned") {
      result = result.filter(isOwnedByMe);
    } else if (activeFilter === "shared") {
      result = result.filter((b) => !isOwnedByMe(b));
    }

    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase().trim();
      result = result.filter(
        (b) =>
          b.title.toLowerCase().includes(query) ||
          (b.description && b.description.toLowerCase().includes(query))
      );
    }

    return result;
  }, [boards, searchQuery, activeFilter, isOwnedByMe]);

  const sectionHeading =
    activeFilter === "owned" ? "Owned by Me" : activeFilter === "shared" ? "Shared with Me" : "My Whiteboards";

  const userInitials = useMemo(() => {
    if (!user?.name) return "U";
    return user.name
      .split(" ")
      .map((n) => n[0])
      .slice(0, 2)
      .join("")
      .toUpperCase();
  }, [user?.name]);

  return (
    <div className="min-h-screen bg-surface text-on-surface flex flex-col canvas-bg selection:bg-primary-container selection:text-on-primary-container">
      <header className="sticky top-0 z-40 flex justify-between items-center w-full px-lg h-16 bg-surface/85 backdrop-blur-xl border-b border-outline-variant shadow-sm">
        <div className="flex items-center gap-md">
          <div className="flex items-center gap-2 cursor-pointer" onClick={() => navigate("/dashboard")}>
            <div className="w-8 h-8 rounded-lg bg-primary-container flex items-center justify-center text-on-primary-container shadow-md">
              <span className="material-symbols-outlined text-[20px]" style={{ fontVariationSettings: "'FILL' 1" }}>
                draw
              </span>
            </div>
            <span className="font-headline-md text-headline-md font-bold tracking-tight text-on-surface">
              Boardly
            </span>
          </div>
          <nav className="hidden md:flex gap-lg ml-xl">
            <button className="font-body-md text-primary border-b-2 border-primary pb-2 font-medium">
              Whiteboards
            </button>
          </nav>
        </div>

        <div className="flex items-center gap-md">
          <div className="relative group hidden sm:block">
            <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant group-focus-within:text-primary transition-colors text-[20px]">
              search
            </span>
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search your whiteboards..."
              type="text"
              className="bg-surface-container-high border border-outline-variant/60 rounded-full pl-10 pr-lg py-1.5 font-body-sm text-on-surface focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary w-64 transition-all"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-outline hover:text-on-surface text-[14px]"
              >
                <span className="material-symbols-outlined text-[16px]">close</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-sm">
            <div className="relative">
              <div
                onClick={() => setShowUserMenu(!showUserMenu)}
                className="w-9 h-9 rounded-full flex items-center justify-center font-bold text-[12px] text-white cursor-pointer active:scale-95 transition-transform shadow-md border border-outline-variant"
                style={{ backgroundColor: user?.avatarColor || "#6366f1" }}
              >
                {userInitials}
              </div>

              {showUserMenu && (
                <div
                  className="absolute right-0 mt-2 w-56 rounded-xl glass-panel border border-outline-variant shadow-2xl py-2 z-50 animate-in fade-in zoom-in-95 duration-150"
                  onMouseLeave={() => setShowUserMenu(false)}
                >
                  <div className="px-4 py-2 border-b border-outline-variant/50">
                    <p className="font-headline-md text-sm font-semibold text-on-surface truncate">
                      {user?.name || "User"}
                    </p>
                    <p className="font-body-sm text-xs text-outline truncate">{user?.email}</p>
                  </div>
                  <button
                    onClick={logout}
                    className="w-full text-left px-4 py-2 text-sm text-error hover:bg-surface-variant/50 flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[18px]">logout</span>
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      <div className="flex flex-1 px-lg py-lg gap-lg max-w-7xl w-full mx-auto">
        <aside className="hidden lg:flex flex-col w-64 shrink-0 gap-lg">
          <button
            onClick={() => setIsModalOpen(true)}
            className="flex items-center justify-center gap-md bg-primary-container text-on-primary-container font-headline-md font-semibold px-lg py-md rounded-xl shadow-lg hover:glow-primary active:scale-95 transition-all w-full cursor-pointer"
          >
            <span className="material-symbols-outlined text-[22px]" style={{ fontVariationSettings: "'FILL' 1" }}>
              add_circle
            </span>
            <span>Create Whiteboard</span>
          </button>

          <div className="flex flex-col gap-sm">
            <p className="font-label-md text-label-md text-outline uppercase tracking-widest px-md mb-xs">
              Actions
            </p>
            <button
              onClick={() => setIsModalOpen(true)}
              className="flex items-center gap-md px-md py-sm rounded-xl text-on-surface-variant hover:bg-surface-variant/50 hover:text-on-surface transition-colors w-full text-left"
            >
              <span className="material-symbols-outlined text-primary text-[20px]">add_box</span>
              <span className="font-body-md text-sm">New Canvas</span>
            </button>
            <button
              onClick={() => setIsJoinModalOpen(true)}
              className="flex items-center gap-md px-md py-sm rounded-xl text-on-surface-variant hover:bg-surface-variant/50 hover:text-on-surface transition-colors w-full text-left"
            >
              <span className="material-symbols-outlined text-secondary text-[20px]">group_add</span>
              <span className="font-body-md text-sm">Join Whiteboard</span>
            </button>
            <button
              onClick={loadBoards}
              className="flex items-center gap-md px-md py-sm rounded-xl text-on-surface-variant hover:bg-surface-variant/50 hover:text-on-surface transition-colors w-full text-left"
            >
              <span className="material-symbols-outlined text-tertiary text-[20px]">refresh</span>
              <span className="font-body-md text-sm">Refresh List</span>
            </button>
          </div>

          <div className="flex flex-col gap-sm mt-auto">
            <div className="glass-panel rounded-xl p-md flex flex-col gap-sm">
              <div className="flex justify-between items-center">
                <p className="font-label-md text-xs text-on-surface font-semibold">Total Whiteboards</p>
                <span className="font-label-md text-xs bg-surface-container-high px-2 py-0.5 rounded-full text-primary">
                  {boards.length}
                </span>
              </div>
              <p className="font-label-sm text-label-sm text-outline">
                All drawings saved automatically
              </p>
            </div>
          </div>
        </aside>

        <main className="flex-1 flex flex-col gap-xl">
          <section className="flex flex-col md:flex-row justify-between items-start md:items-end gap-md">
            <div>
              <h1 className="font-headline-xl text-headline-xl text-on-surface">
                Welcome back, {user?.name ? user.name.split(" ")[0] : "Creator"}.
              </h1>
              <p className="font-body-lg text-body-lg text-on-surface-variant mt-1">
                Open a whiteboard to draw, sketch shapes, or create a new canvas.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setIsJoinModalOpen(true)}
                className="lg:hidden flex items-center gap-2 bg-surface-container-high border border-outline-variant text-on-surface px-4 py-2 rounded-xl text-sm font-semibold hover:bg-surface-variant/50 active:scale-95 transition-all cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">group_add</span>
                <span>Join</span>
              </button>
              <button
                onClick={() => setIsModalOpen(true)}
                className="flex items-center gap-2 bg-primary-container text-on-primary-container px-4 py-2 rounded-xl text-sm font-semibold hover:glow-primary active:scale-95 transition-all shadow-md cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">add</span>
                <span>New Whiteboard</span>
              </button>
            </div>
          </section>

          {error && (
            <div className="p-md rounded-xl bg-error-container/20 border border-error/30 text-error flex items-center justify-between">
              <span>{error}</span>
              <button onClick={loadBoards} className="text-xs underline hover:text-white">
                Try again
              </button>
            </div>
          )}

          <section className="flex flex-col gap-lg">
            <div className="flex items-center gap-2 p-1 bg-surface-container-high/60 border border-outline-variant/40 rounded-xl w-fit overflow-x-auto max-w-full">
              {boardTabs.map((tab) => (
                <button
                  key={tab.key}
                  onClick={() => setActiveFilter(tab.key)}
                  className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-sm font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    activeFilter === tab.key
                      ? "bg-primary-container text-on-primary-container shadow-sm"
                      : "text-on-surface-variant hover:text-on-surface hover:bg-surface-variant/40"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`text-[11px] px-1.5 py-0.5 rounded-full font-semibold ${
                      activeFilter === tab.key
                        ? "bg-on-primary-container/15 text-on-primary-container"
                        : "bg-surface-container text-outline"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <h2 className="font-headline-lg text-headline-lg text-on-surface">{sectionHeading}</h2>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-surface-container-high text-on-surface-variant border border-outline-variant/30">
                  {filteredBoards.length} {filteredBoards.length === 1 ? "board" : "boards"}
                </span>
              </div>
              <div className="flex gap-sm">
                <button
                  onClick={() => setViewMode("grid")}
                  className={`p-2 rounded-lg transition-colors ${
                    viewMode === "grid"
                      ? "bg-surface-container text-primary"
                      : "hover:bg-surface-container text-outline"
                  }`}
                >
                  <span className="material-symbols-outlined text-[20px]">grid_view</span>
                </button>
                <button
                  onClick={() => setViewMode("list")}
                  className={`p-2 rounded-lg transition-colors ${
                    viewMode === "list"
                      ? "bg-surface-container text-primary"
                      : "hover:bg-surface-container text-outline"
                  }`}
                >
                  <span className="material-symbols-outlined text-[20px]">list</span>
                </button>
              </div>
            </div>

            {loading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-lg">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className="h-64 rounded-xl bg-surface-container/40 animate-pulse border border-outline-variant/30"
                  />
                ))}
              </div>
            ) : filteredBoards.length === 0 ? (
              <div className="flex flex-col items-center justify-center p-12 border-2 border-dashed border-outline-variant/60 rounded-2xl text-center bg-surface-container/20">
                <div className="w-16 h-16 rounded-2xl bg-primary-container/20 flex items-center justify-center mb-4 text-primary">
                  <span className="material-symbols-outlined text-[32px]">
                    {searchQuery ? "search_off" : activeFilter === "shared" ? "group_add" : "draw"}
                  </span>
                </div>
                <h3 className="font-headline-md text-lg text-on-surface font-semibold mb-2">
                  {searchQuery
                    ? "No whiteboards match your search"
                    : activeFilter === "shared"
                    ? "No shared whiteboards yet"
                    : activeFilter === "owned"
                    ? "You haven't created a whiteboard yet"
                    : "No whiteboards yet"}
                </h3>
                <p className="font-body-sm text-outline max-w-md mb-6">
                  {searchQuery
                    ? `We couldn't find any boards matching "${searchQuery}".`
                    : activeFilter === "shared"
                    ? "Boards other people invite you to will show up here. Ask a teammate for their invite link to join one."
                    : "Create a whiteboard to start freehand drawing, sketching shapes, and adding text."}
                </p>
                {activeFilter === "shared" && !searchQuery ? (
                  <button
                    onClick={() => setIsJoinModalOpen(true)}
                    className="flex items-center gap-2 bg-primary-container text-on-primary-container px-5 py-2.5 rounded-xl font-semibold hover:glow-primary active:scale-95 transition-all shadow-md cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[20px]">group_add</span>
                    <span>Join a Whiteboard</span>
                  </button>
                ) : !searchQuery ? (
                  <button
                    onClick={() => setIsModalOpen(true)}
                    className="flex items-center gap-2 bg-primary-container text-on-primary-container px-5 py-2.5 rounded-xl font-semibold hover:glow-primary active:scale-95 transition-all shadow-md cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[20px]">add</span>
                    <span>Create First Whiteboard</span>
                  </button>
                ) : null}
              </div>
            ) : (
              <div
                className={
                  viewMode === "grid"
                    ? "grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-lg"
                    : "flex flex-col gap-md"
                }
              >
                {activeFilter === "shared" ? (
                  <div
                    onClick={() => setIsJoinModalOpen(true)}
                    className="group flex flex-col items-center justify-center border-2 border-dashed border-outline-variant/80 rounded-xl p-8 hover:border-primary hover:bg-surface-container/40 transition-all cursor-pointer min-h-[220px]"
                  >
                    <div className="w-14 h-14 rounded-full bg-surface-container flex items-center justify-center mb-3 group-hover:bg-primary/20 group-hover:scale-110 transition-all">
                      <span className="material-symbols-outlined text-3xl text-outline group-hover:text-primary transition-colors">
                        group_add
                      </span>
                    </div>
                    <p className="font-headline-md text-sm font-semibold text-on-surface">
                      Join Another Whiteboard
                    </p>
                    <p className="font-body-sm text-xs text-outline mt-1">Use an invite link or token</p>
                  </div>
                ) : (
                  <div
                    onClick={() => setIsModalOpen(true)}
                    className="group flex flex-col items-center justify-center border-2 border-dashed border-outline-variant/80 rounded-xl p-8 hover:border-primary hover:bg-surface-container/40 transition-all cursor-pointer min-h-[220px]"
                  >
                    <div className="w-14 h-14 rounded-full bg-surface-container flex items-center justify-center mb-3 group-hover:bg-primary/20 group-hover:scale-110 transition-all">
                      <span className="material-symbols-outlined text-3xl text-outline group-hover:text-primary transition-colors">
                        add
                      </span>
                    </div>
                    <p className="font-headline-md text-sm font-semibold text-on-surface">
                      Create New Whiteboard
                    </p>
                    <p className="font-body-sm text-xs text-outline mt-1">Start with a blank canvas</p>
                  </div>
                )}

                {filteredBoards.map((board, idx) => {
                  const gradientClass = gradients[idx % gradients.length];

                  return (
                    <div
                      key={board._id}
                      onClick={() => navigate(`/board/${board._id}`)}
                      className="group board-card bg-surface-container rounded-xl overflow-hidden border border-outline-variant hover:border-primary transition-all shadow-md hover:shadow-xl cursor-pointer flex flex-col relative"
                    >
                      <div className={`relative h-44 bg-gradient-to-br ${gradientClass} overflow-hidden`}>
                        <div className="absolute inset-0 bg-[radial-gradient(circle,#ffffff15_1px,transparent_1px)] bg-[size:16px_16px]"></div>
                        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent"></div>

                        <div className="absolute top-3 left-3 bg-surface/80 backdrop-blur-md px-2.5 py-1 rounded-md border border-outline-variant/40 flex items-center gap-1.5">
                          <span className="material-symbols-outlined text-[14px] text-tertiary">brush</span>
                          <span className="text-xs font-semibold text-on-surface">
                            {board.elements?.length || 0} {board.elements?.length === 1 ? "stroke" : "strokes"}
                          </span>
                        </div>

                        {!isOwnedByMe(board) && (
                          <div className="absolute top-3 right-3 bg-secondary-container/90 backdrop-blur-md px-2.5 py-1 rounded-md flex items-center gap-1.5">
                            <span className="material-symbols-outlined text-[14px] text-on-secondary-container">group</span>
                            <span className="text-xs font-semibold text-on-secondary-container">Shared</span>
                          </div>
                        )}

                        <div className="preview-overlay absolute inset-0 bg-primary/20 backdrop-blur-xs opacity-0 flex items-center justify-center transition-opacity duration-300">
                          <span className="bg-white text-black px-4 py-1.5 rounded-full font-semibold text-xs shadow-lg transform group-hover:scale-105 transition-transform">
                            Open Whiteboard
                          </span>
                        </div>
                      </div>

                      <div className="p-4 flex flex-col gap-1.5 flex-1 justify-between">
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="font-headline-md text-base font-semibold text-on-surface truncate">
                              {board.title}
                            </h3>
                            {isOwnedByMe(board) && (
                              <div className="relative">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setActiveBoardMenu(activeBoardMenu === board._id ? null : board._id);
                                  }}
                                  className="p-1 rounded-md text-outline hover:text-on-surface hover:bg-surface-variant/50 transition-colors"
                                >
                                  <span className="material-symbols-outlined text-[20px]">more_horiz</span>
                                </button>

                                {activeBoardMenu === board._id && (
                                  <div
                                    className="absolute right-0 bottom-full mb-1 w-36 rounded-lg glass-panel border border-outline-variant shadow-xl py-1 z-30"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <button
                                      onClick={(e) => handleDeleteBoard(e, board._id)}
                                      className="w-full text-left px-3 py-1.5 text-xs text-error hover:bg-surface-variant/50 flex items-center gap-2"
                                    >
                                      <span className="material-symbols-outlined text-[16px]">delete</span>
                                      Delete
                                    </button>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>

                          {!isOwnedByMe(board) && (
                            <p className="font-body-sm text-xs text-outline mt-0.5">
                              Shared by {board.owner?.name || "another user"}
                            </p>
                          )}

                          {board.description && (
                            <p className="font-body-sm text-xs text-outline line-clamp-1 mt-0.5">
                              {board.description}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center justify-between pt-2 border-t border-outline-variant/30 text-[11px] text-outline">
                          <span>Updated {formatRelativeTime(board.updatedAt)}</span>
                          <span className="text-primary font-medium">Draw &rarr;</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </main>
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-200">
          <div
            className="w-full max-w-md bg-surface-container-high border border-outline-variant rounded-2xl p-6 shadow-2xl relative animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-outline-variant/40">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-primary-container/20 text-primary flex items-center justify-center">
                  <span className="material-symbols-outlined text-[20px]">draw</span>
                </div>
                <h3 className="font-headline-md text-lg font-bold text-on-surface">
                  Create Whiteboard
                </h3>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1 rounded-lg text-outline hover:text-on-surface hover:bg-surface-variant/50 transition-colors"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            {createError && (
              <div className="mb-4 p-3 rounded-lg bg-error-container/20 border border-error/30 text-error text-xs">
                {createError}
              </div>
            )}

            <form onSubmit={handleCreateBoard} className="flex flex-col gap-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-on-surface-variant mb-1.5">
                  Whiteboard Title *
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  placeholder="e.g. Brainstorming Canvas"
                  value={boardTitle}
                  onChange={(e) => setBoardTitle(e.target.value)}
                  className="w-full bg-surface-container-lowest border border-outline-variant rounded-xl px-4 py-2.5 text-sm text-on-surface placeholder:text-outline/60 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-on-surface-variant mb-1.5">
                  Description (Optional)
                </label>
                <textarea
                  rows="2"
                  placeholder="Brief note or purpose for this whiteboard..."
                  value={boardDescription}
                  onChange={(e) => setBoardDescription(e.target.value)}
                  className="w-full bg-surface-container-lowest border border-outline-variant rounded-xl px-4 py-2 text-sm text-on-surface placeholder:text-outline/60 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-3 mt-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  disabled={isCreating}
                  className="px-4 py-2 rounded-xl text-sm font-medium text-on-surface-variant hover:bg-surface-variant/50 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreating}
                  className="flex items-center gap-2 px-5 py-2 rounded-xl text-sm font-semibold bg-primary-container text-on-primary-container hover:glow-primary active:scale-95 transition-all shadow-md disabled:opacity-50 cursor-pointer"
                >
                  {isCreating ? (
                    <>
                      <span className="material-symbols-outlined animate-spin text-[18px]">
                        progress_activity
                      </span>
                      <span>Creating...</span>
                    </>
                  ) : (
                    <>
                      <span className="material-symbols-outlined text-[18px]">add</span>
                      <span>Create &amp; Open Canvas</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isJoinModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-200">
          <div
            className="w-full max-w-md bg-surface-container-high border border-outline-variant rounded-2xl p-6 shadow-2xl relative animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-outline-variant/40">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-primary-container/20 text-primary flex items-center justify-center">
                  <span className="material-symbols-outlined text-[20px]">group_add</span>
                </div>
                <h3 className="font-headline-md text-lg font-bold text-on-surface">
                  Join a Whiteboard
                </h3>
              </div>
              <button
                onClick={() => {
                  setIsJoinModalOpen(false);
                  setJoinCode("");
                  setJoinError("");
                }}
                className="p-1 rounded-lg text-outline hover:text-on-surface hover:bg-surface-variant/50 transition-colors"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            <p className="font-body-sm text-xs text-outline mb-4">
              Paste the secure invite link or its token. Invites expire and can be revoked by the board owner.
            </p>

            {joinError && (
              <div className="mb-4 p-3 rounded-lg bg-error-container/20 border border-error/30 text-error text-xs">
                {joinError}
              </div>
            )}

            <form onSubmit={handleJoinBoard} className="flex flex-col gap-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-on-surface-variant mb-1.5">
                  Invite Link or Token
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  placeholder="Paste invite link or token"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value)}
                  maxLength={2048}
                  className="w-full bg-surface-container-lowest border border-outline-variant rounded-xl px-4 py-2.5 text-sm text-on-surface placeholder:text-outline/60 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all"
                />
              </div>

              <div className="flex items-center justify-end gap-3 mt-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsJoinModalOpen(false);
                    setJoinCode("");
                    setJoinError("");
                  }}
                  disabled={isJoining}
                  className="px-4 py-2 rounded-xl text-sm font-medium text-on-surface-variant hover:bg-surface-variant/50 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isJoining}
                  className="flex items-center gap-2 px-5 py-2 rounded-xl text-sm font-semibold bg-primary-container text-on-primary-container hover:glow-primary active:scale-95 transition-all shadow-md disabled:opacity-50 cursor-pointer"
                >
                  {isJoining ? (
                    <>
                      <span className="material-symbols-outlined animate-spin text-[18px]">
                        progress_activity
                      </span>
                      <span>Joining...</span>
                    </>
                  ) : (
                    <>
                      <span className="material-symbols-outlined text-[18px]">login</span>
                      <span>Join Board</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Dashboard;
