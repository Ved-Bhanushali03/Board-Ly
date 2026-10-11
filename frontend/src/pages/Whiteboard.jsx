import React, { useState, useEffect, useRef, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { io } from "socket.io-client";
import { useAuth } from "../context/AuthContext";
import { fetchBoardDetails, saveBoardCanvas, joinBoardByCode } from "../services/boardService";

const VIVID_COLORS = [
  { label: "White", value: "#ffffff" },
  { label: "Indigo", value: "#818cf8" },
  { label: "Cyan", value: "#22d3ee" },
  { label: "Mint", value: "#4edea3" },
  { label: "Coral", value: "#f43f5e" },
  { label: "Amber", value: "#fbbf24" },
  { label: "Purple", value: "#c084fc" },
  { label: "Slate", value: "#94a3b8" },
];

const STROKE_SIZES = [
  { label: "Thin", size: 2 },
  { label: "Medium", size: 4 },
  { label: "Thick", size: 8 },
  { label: "Heavy", size: 14 },
];

const GRID_SIZE = 28;

const Whiteboard = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { token } = useAuth();

  const canvasRef = useRef(null);
  const saveTimeoutRef = useRef(null);
  const socketRef = useRef(null);
  const lastCursorEmitRef = useRef(0);
  const lastDrawingEmitRef = useRef(0);

  const [board, setBoard] = useState(null);
  const [boardTitle, setBoardTitle] = useState("Untitled Board");
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saveStatus, setSaveStatus] = useState("saved");

  const [activeTool, setActiveTool] = useState("pen");
  const [selectedColor, setSelectedColor] = useState("#ffffff");
  const [strokeWidth, setStrokeWidth] = useState(4);

  const [elements, setElements] = useState([]);
  const [isDrawing, setIsDrawing] = useState(false);
  const [currentElement, setCurrentElement] = useState(null);

  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState({ x: 0, y: 0 });
  const [isSpacePressed, setIsSpacePressed] = useState(false);

  const [textInput, setTextInput] = useState({ visible: false, x: 0, y: 0, text: "" });
  const textInputRef = useRef(null);

  const [showInvitePanel, setShowInvitePanel] = useState(false);
  const [copyStatus, setCopyStatus] = useState("idle");
  const [remoteCursors, setRemoteCursors] = useState({});
  const [remoteDrawings, setRemoteDrawings] = useState({});
  const boardId = board?._id;

  const resizeCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const width = window.innerWidth;
    const height = window.innerHeight;

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
  }, []);

  const renderCanvas = useCallback(
    (elementsToDraw, activeEl, currentPan, currentZoom) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      const dpr = window.devicePixelRatio || 1;
      const width = window.innerWidth;
      const height = window.innerHeight;

      const pX = currentPan ? currentPan.x : pan.x;
      const pY = currentPan ? currentPan.y : pan.y;
      const z = currentZoom !== undefined ? currentZoom : zoom;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = "#131314";
      ctx.fillRect(0, 0, width, height);

      const startX = Math.floor((-pX) / (GRID_SIZE * z)) * (GRID_SIZE * z) + (pX % (GRID_SIZE * z));
      const startY = Math.floor((-pY) / (GRID_SIZE * z)) * (GRID_SIZE * z) + (pY % (GRID_SIZE * z));

      ctx.fillStyle = "#2d2d31";
      for (let x = startX; x < width; x += GRID_SIZE * z) {
        for (let y = startY; y < height; y += GRID_SIZE * z) {
          ctx.beginPath();
          ctx.arc(x, y, 1.2, 0, 2 * Math.PI);
          ctx.fill();
        }
      }

      ctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * pX, dpr * pY);

      const items = activeEl ? [...elementsToDraw, activeEl] : elementsToDraw;

      for (let i = 0; i < items.length; i++) {
        const el = items[i];
        ctx.save();
        ctx.strokeStyle = el.color || "#ffffff";
        ctx.fillStyle = el.color || "#ffffff";
        ctx.lineWidth = el.strokeWidth || 4;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";

        if (el.type === "pen" && el.points && el.points.length > 0) {
          ctx.beginPath();
          ctx.moveTo(el.points[0].x, el.points[0].y);
          if (el.points.length === 1) {
            ctx.arc(el.points[0].x, el.points[0].y, (el.strokeWidth || 4) / 2, 0, 2 * Math.PI);
            ctx.fill();
          } else {
            for (let j = 1; j < el.points.length; j++) {
              ctx.lineTo(el.points[j].x, el.points[j].y);
            }
            ctx.stroke();
          }
        } else if (el.type === "rectangle") {
          ctx.strokeRect(el.x, el.y, el.width, el.height);
        } else if (el.type === "circle") {
          ctx.beginPath();
          const rx = Math.abs(el.width / 2);
          const ry = Math.abs(el.height / 2);
          const cx = el.x + el.width / 2;
          const cy = el.y + el.height / 2;
          ctx.ellipse(cx, cy, Math.max(rx, 1), Math.max(ry, 1), 0, 0, 2 * Math.PI);
          ctx.stroke();
        } else if (el.type === "line") {
          ctx.beginPath();
          ctx.moveTo(el.x, el.y);
          ctx.lineTo(el.x + el.width, el.y + el.height);
          ctx.stroke();
        } else if (el.type === "arrow") {
          const fromX = el.x;
          const fromY = el.y;
          const toX = el.x + el.width;
          const toY = el.y + el.height;
          const headlen = Math.max(12, (el.strokeWidth || 4) * 3);
          const angle = Math.atan2(toY - fromY, toX - fromX);

          ctx.beginPath();
          ctx.moveTo(fromX, fromY);
          ctx.lineTo(toX, toY);
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(toX, toY);
          ctx.lineTo(
            toX - headlen * Math.cos(angle - Math.PI / 6),
            toY - headlen * Math.sin(angle - Math.PI / 6)
          );
          ctx.lineTo(
            toX - headlen * Math.cos(angle + Math.PI / 6),
            toY - headlen * Math.sin(angle + Math.PI / 6)
          );
          ctx.closePath();
          ctx.fill();
        } else if (el.type === "text") {
          ctx.font = `${Math.max(16, (el.strokeWidth || 4) * 4)}px Geist, Inter, sans-serif`;
          ctx.fillText(el.text, el.x, el.y);
        }

        ctx.restore();
      }
    },
    [pan, zoom]
  );

  useEffect(() => {
    loadBoard();
  }, [id]);

  useEffect(() => {
    if (loading || !boardId || !token) return undefined;

    const socket = io("http://localhost:9090", { auth: { token } });
    socketRef.current = socket;
    socket.on("connect", () => {
      setRemoteCursors({});
      socket.emit("board:join", boardId);
    });
    socket.on("cursor:move", (cursor) => {
      if (cursor.socketId === socket.id) return;
      setRemoteCursors((cursors) => ({ ...cursors, [cursor.socketId]: cursor }));
    });
    socket.on("drawing:preview", (drawing) => {
      if (drawing.socketId === socket.id) return;
      setRemoteDrawings((drawings) => ({ ...drawings, [drawing.socketId]: drawing.element }));
    });
    socket.on("drawing:finish", ({ socketId, element }) => {
      setRemoteDrawings((drawings) => {
        const nextDrawings = { ...drawings };
        delete nextDrawings[socketId];
        return nextDrawings;
      });
      if (element) {
        setElements((current) => current.some((item) => item.id === element.id)
          ? current
          : [...current, element]);
      }
    });
    socket.on("drawing:cancel", (socketId) => {
      setRemoteDrawings((drawings) => {
        const nextDrawings = { ...drawings };
        delete nextDrawings[socketId];
        return nextDrawings;
      });
    });
    socket.on("cursor:leave", (socketId) => {
      setRemoteCursors((cursors) => {
        const nextCursors = { ...cursors };
        delete nextCursors[socketId];
        return nextCursors;
      });
    });
    socket.on("board:updated", (update) => {
      setElements(update.elements || []);
      if (update.title) setBoardTitle(update.title);
      setSaveStatus("saved");
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
      setRemoteCursors({});
      setRemoteDrawings({});
    };
  }, [boardId, loading, token]);

  const loadBoard = async () => {
    try {
      setLoading(true);

      // A Mongo ObjectId in the URL means we're already a participant opening
      // a board we've seen before. Anything else in that slot (a 6-character
      // room code) means someone followed an invite link, so we route it
      // through the join endpoint, which adds them as a member on the way in.
      const isObjectId = /^[0-9a-fA-F]{24}$/.test(id);
      const data = isObjectId ? await fetchBoardDetails(id) : await joinBoardByCode(id);

      if (data.success && data.board) {
        setBoard(data.board);
        setBoardTitle(data.board.title || "Untitled Board");
        setElements(data.board.elements || []);

        // Normalize the URL to the canonical board id so autosave (and a
        // page refresh) keep working off a real Mongo id, not the room code.
        if (!isObjectId) {
          navigate(`/board/${data.board._id}`, { replace: true });
        }
      }
    } catch (err) {
      alert(err.response?.data?.message || "Failed to load whiteboard");
      navigate("/dashboard");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!loading) {
      resizeCanvas();
      renderCanvas([...elements, ...Object.values(remoteDrawings)], currentElement, pan, zoom);
    }
  }, [loading, resizeCanvas, renderCanvas, elements, remoteDrawings, currentElement, pan, zoom]);

  useEffect(() => {
    const handleResize = () => {
      resizeCanvas();
      renderCanvas([...elements, ...Object.values(remoteDrawings)], currentElement, pan, zoom);
    };

    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [resizeCanvas, renderCanvas, elements, remoteDrawings, currentElement, pan, zoom]);

  const triggerAutoSave = useCallback(
    (newElements, updatedTitle) => {
      setSaveStatus("saving");
      if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);

      saveTimeoutRef.current = setTimeout(async () => {
        try {
          await saveBoardCanvas(id, {
            elements: newElements,
            title: updatedTitle || boardTitle,
          });
          setSaveStatus("saved");
        } catch (error) {
          setSaveStatus("error");
        }
      }, 700);
    },
    [id, boardTitle]
  );

  const commitElements = (newElements) => {
    setElements(newElements);
    triggerAutoSave(newElements);
  };

  const handleClearCanvas = () => {
    if (elements.length === 0) return;
    if (window.confirm("Are you sure you want to clear the entire whiteboard?")) {
      commitElements([]);
    }
  };

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.code === "Space" && !e.repeat && document.activeElement.tagName !== "INPUT" && document.activeElement.tagName !== "TEXTAREA") {
        setIsSpacePressed(true);
      }
    };

    const handleKeyUp = (e) => {
      if (e.code === "Space") {
        setIsSpacePressed(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, []);

  const screenToWorld = useCallback(
    (screenX, screenY) => {
      return {
        x: (screenX - pan.x) / zoom,
        y: (screenY - pan.y) / zoom,
      };
    },
    [pan, zoom]
  );

  const worldToScreen = useCallback(
    (worldX, worldY) => {
      return {
        x: worldX * zoom + pan.x,
        y: worldY * zoom + pan.y,
      };
    },
    [pan, zoom]
  );

  const handleWheel = useCallback(
    (e) => {
      e.preventDefault();

      if (e.ctrlKey || e.metaKey) {
        const zoomFactor = e.deltaY < 0 ? 1.08 : 0.92;
        const newZoom = Math.min(Math.max(zoom * zoomFactor, 0.1), 5);

        const mouseX = e.clientX;
        const mouseY = e.clientY;

        const newPanX = mouseX - (mouseX - pan.x) * (newZoom / zoom);
        const newPanY = mouseY - (mouseY - pan.y) * (newZoom / zoom);

        setZoom(newZoom);
        setPan({ x: newPanX, y: newPanY });
      } else {
        setPan((prev) => ({
          x: prev.x - e.deltaX,
          y: prev.y - e.deltaY,
        }));
      }
    },
    [zoom, pan]
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    canvas.addEventListener("wheel", handleWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", handleWheel);
  }, [handleWheel]);

  const handleMouseDown = (e) => {
    if (textInput.visible) {
      finalizeTextInput();
      return;
    }

    if (e.button === 1 || isSpacePressed || activeTool === "pan") {
      setIsPanning(true);
      setPanStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
      return;
    }

    if (e.button !== 0) return;

    const { x, y } = screenToWorld(e.clientX, e.clientY);

    if (activeTool === "text") {
      setTextInput({
        visible: true,
        x,
        y,
        screenX: e.clientX,
        screenY: e.clientY,
        text: "",
      });
      setTimeout(() => textInputRef.current?.focus(), 50);
      return;
    }

    if (activeTool === "eraser") {
      setIsDrawing(true);
      eraseAtPoint(x, y);
      return;
    }

    setIsDrawing(true);

    if (activeTool === "pen") {
      const newEl = {
        id: Date.now().toString(),
        type: "pen",
        points: [{ x, y }],
        color: selectedColor,
        strokeWidth,
      };
      setCurrentElement(newEl);
      renderCanvas(elements, newEl, pan, zoom);
      socketRef.current?.emit("drawing:preview", newEl);
    } else if (["rectangle", "circle", "line", "arrow"].includes(activeTool)) {
      const newEl = {
        id: Date.now().toString(),
        type: activeTool,
        startX: x,
        startY: y,
        x,
        y,
        width: 0,
        height: 0,
        color: selectedColor,
        strokeWidth,
      };
      setCurrentElement(newEl);
      renderCanvas(elements, newEl, pan, zoom);
      socketRef.current?.emit("drawing:preview", newEl);
    }
  };

  const handleMouseMove = (e) => {
    if (socketRef.current?.connected && e.timeStamp - lastCursorEmitRef.current >= 33) {
      lastCursorEmitRef.current = e.timeStamp;
      socketRef.current.emit("cursor:move", screenToWorld(e.clientX, e.clientY));
    }

    if (isPanning) {
      setPan({
        x: e.clientX - panStart.x,
        y: e.clientY - panStart.y,
      });
      return;
    }

    if (!isDrawing) return;
    const { x, y } = screenToWorld(e.clientX, e.clientY);

    if (activeTool === "eraser") {
      eraseAtPoint(x, y);
      return;
    }

    if (!currentElement) return;

    if (activeTool === "pen") {
      const updatedEl = {
        ...currentElement,
        points: [...currentElement.points, { x, y }],
      };
      setCurrentElement(updatedEl);
      renderCanvas(elements, updatedEl, pan, zoom);
      if (e.timeStamp - lastDrawingEmitRef.current >= 33) {
        lastDrawingEmitRef.current = e.timeStamp;
        socketRef.current?.emit("drawing:preview", updatedEl);
      }
    } else if (["rectangle", "circle", "line", "arrow"].includes(activeTool)) {
      const width = x - currentElement.startX;
      const height = y - currentElement.startY;
      const updatedEl = {
        ...currentElement,
        x: currentElement.startX,
        y: currentElement.startY,
        width,
        height,
      };
      setCurrentElement(updatedEl);
      renderCanvas(elements, updatedEl, pan, zoom);
      if (e.timeStamp - lastDrawingEmitRef.current >= 33) {
        lastDrawingEmitRef.current = e.timeStamp;
        socketRef.current?.emit("drawing:preview", updatedEl);
      }
    }
  };

  const handleMouseUp = () => {
    if (isPanning) {
      setIsPanning(false);
      return;
    }

    if (!isDrawing) return;
    setIsDrawing(false);

    if (activeTool === "eraser") return;

    if (currentElement) {
      let shouldCommit = false;
      if (
        currentElement.type === "pen" &&
        currentElement.points &&
        currentElement.points.length > 0
      ) {
        commitElements([...elements, currentElement]);
        shouldCommit = true;
      } else if (
        ["rectangle", "circle", "line", "arrow"].includes(currentElement.type) &&
        (Math.abs(currentElement.width) > 2 || Math.abs(currentElement.height) > 2)
      ) {
        commitElements([...elements, currentElement]);
        shouldCommit = true;
      }
      socketRef.current?.emit(shouldCommit ? "drawing:finish" : "drawing:cancel", currentElement);
      setCurrentElement(null);
    }
  };

  const handleCanvasLeave = () => {
    handleMouseUp();
    socketRef.current?.emit("cursor:leave");
  };

  const eraseAtPoint = (x, y) => {
    const threshold = (strokeWidth * 3 + 12) / zoom;
    const remaining = elements.filter((el) => {
      if (el.type === "pen" && el.points) {
        return !el.points.some(
          (p) => Math.hypot(p.x - x, p.y - y) < threshold
        );
      } else if (el.type === "text") {
        return !(Math.abs(el.x - x) < 60 / zoom && Math.abs(el.y - y) < 30 / zoom);
      } else {
        const left = Math.min(el.x, el.x + el.width) - threshold;
        const right = Math.max(el.x, el.x + el.width) + threshold;
        const top = Math.min(el.y, el.y + el.height) - threshold;
        const bottom = Math.max(el.y, el.y + el.height) + threshold;
        return !(x >= left && x <= right && y >= top && y <= bottom);
      }
    });

    if (remaining.length !== elements.length) {
      commitElements(remaining);
    }
  };

  const finalizeTextInput = () => {
    if (textInput.text.trim()) {
      const newTextElement = {
        id: Date.now().toString(),
        type: "text",
        x: textInput.x,
        y: textInput.y,
        text: textInput.text.trim(),
        color: selectedColor,
        strokeWidth,
      };
      commitElements([...elements, newTextElement]);
    }
    setTextInput({ visible: false, x: 0, y: 0, text: "" });
  };

  const handleTitleSubmit = (e) => {
    e.preventDefault();
    setIsEditingTitle(false);
    triggerAutoSave(elements, boardTitle.trim() || "Untitled Board");
  };

  const resetView = () => {
    setPan({ x: 0, y: 0 });
    setZoom(1);
  };

  if (loading) {
    return (
      <div className="canvas-bg min-h-screen flex items-center justify-center">
        <div className="w-9 h-9 rounded-full border-3 border-primary border-t-transparent animate-spin"></div>
      </div>
    );
  }

  const cursorClass = isPanning || isSpacePressed || activeTool === "pan"
    ? isPanning
      ? "cursor-grabbing"
      : "cursor-grab"
    : activeTool === "eraser"
    ? "cursor-cell"
    : "cursor-crosshair";

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#131314] select-none text-on-surface">
      <header className="absolute top-4 left-4 right-4 z-40 flex items-center justify-between pointer-events-none">
        <div className="flex items-center gap-3 glass-panel px-3.5 py-2 rounded-2xl shadow-xl pointer-events-auto border border-outline-variant/60">
          <button
            onClick={() => navigate("/dashboard")}
            className="p-1.5 rounded-xl hover:bg-surface-variant text-on-surface-variant hover:text-on-surface transition-colors cursor-pointer"
            title="Return to Dashboard"
          >
            <span className="material-symbols-outlined text-[20px]">arrow_back</span>
          </button>

          <div className="h-4 w-px bg-outline-variant/50"></div>

          {isEditingTitle ? (
            <form onSubmit={handleTitleSubmit} className="flex items-center">
              <input
                type="text"
                autoFocus
                value={boardTitle}
                onChange={(e) => setBoardTitle(e.target.value)}
                onBlur={handleTitleSubmit}
                className="bg-surface-container-high px-2 py-1 rounded-lg text-sm font-semibold text-on-surface focus:outline-none border border-primary"
              />
            </form>
          ) : (
            <div
              onClick={() => setIsEditingTitle(true)}
              className="flex items-center gap-1.5 cursor-pointer hover:bg-surface-variant/40 px-2 py-1 rounded-lg transition-colors"
              title="Click to rename whiteboard"
            >
              <span className="font-headline-md text-sm font-bold text-on-surface max-w-[200px] truncate">
                {boardTitle}
              </span>
              <span className="material-symbols-outlined text-[14px] text-outline">edit</span>
            </div>
          )}

          <div className="h-4 w-px bg-outline-variant/50"></div>

          <div className="flex items-center gap-1.5 text-xs">
            {saveStatus === "saving" ? (
              <span className="flex items-center gap-1 text-primary">
                <span className="material-symbols-outlined text-[14px] animate-spin">sync</span>
                Saving...
              </span>
            ) : saveStatus === "error" ? (
              <span className="text-error">Save failed</span>
            ) : (
              <span className="flex items-center gap-1 text-tertiary">
                <span className="material-symbols-outlined text-[14px]">check_circle</span>
                Saved
              </span>
            )}
          </div>

          <div className="h-4 w-px bg-outline-variant/50"></div>

          <div className="relative">
            <button
              onClick={() => {
                setShowInvitePanel((prev) => !prev);
                setCopyStatus("idle");
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-secondary-container/60 text-on-secondary-container hover:bg-secondary-container transition-colors cursor-pointer"
              title="Invite others to this whiteboard"
            >
              <span className="material-symbols-outlined text-[16px]">person_add</span>
              <span>Invite</span>
            </button>

            {showInvitePanel && (
              <div
                className="absolute left-0 top-full mt-2 w-72 rounded-xl glass-panel border border-outline-variant shadow-2xl p-4 z-50 pointer-events-auto animate-in fade-in zoom-in-95 duration-150"
                onMouseLeave={() => setShowInvitePanel(false)}
              >
                <p className="font-label-md text-[11px] uppercase tracking-widest text-outline mb-2">
                  Room Code
                </p>
                <div className="flex items-center gap-2 mb-3">
                  <span className="flex-1 font-mono text-lg tracking-[0.25em] text-center bg-surface-container-lowest border border-outline-variant rounded-lg py-1.5 text-on-surface">
                    {board?.roomCode || "------"}
                  </span>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(board?.roomCode || "");
                      setCopyStatus("code");
                      setTimeout(() => setCopyStatus("idle"), 1500);
                    }}
                    className="p-2 rounded-lg hover:bg-surface-variant text-on-surface-variant hover:text-on-surface transition-colors cursor-pointer"
                    title="Copy room code"
                  >
                    <span className="material-symbols-outlined text-[18px]">
                      {copyStatus === "code" ? "check" : "content_copy"}
                    </span>
                  </button>
                </div>

                <p className="font-label-md text-[11px] uppercase tracking-widest text-outline mb-2">
                  Invite Link
                </p>
                <button
                  onClick={() => {
                    const link = `${window.location.origin}/board/${board?.roomCode}`;
                    navigator.clipboard.writeText(link);
                    setCopyStatus("link");
                    setTimeout(() => setCopyStatus("idle"), 1500);
                  }}
                  className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold bg-primary-container text-on-primary-container hover:glow-primary active:scale-95 transition-all cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px]">
                    {copyStatus === "link" ? "check" : "link"}
                  </span>
                  <span>{copyStatus === "link" ? "Link copied" : "Copy invite link"}</span>
                </button>

                <p className="font-body-sm text-[11px] text-outline mt-3 leading-relaxed">
                  Anyone with this code or link can join and draw on this board.
                </p>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 glass-panel px-3 py-2 rounded-2xl shadow-xl pointer-events-auto border border-outline-variant/60">
          <button
            disabled
            className="p-1.5 rounded-xl opacity-35 text-on-surface-variant cursor-not-allowed"
            title="Undo (Upcoming feature)"
          >
            <span className="material-symbols-outlined text-[20px]">undo</span>
          </button>
          <button
            disabled
            className="p-1.5 rounded-xl opacity-35 text-on-surface-variant cursor-not-allowed"
            title="Redo (Upcoming feature)"
          >
            <span className="material-symbols-outlined text-[20px]">redo</span>
          </button>

          <div className="h-4 w-px bg-outline-variant/50"></div>

          <button
            onClick={handleClearCanvas}
            className="p-1.5 rounded-xl hover:bg-surface-variant text-error hover:bg-error-container/20 transition-colors cursor-pointer"
            title="Clear Canvas"
          >
            <span className="material-symbols-outlined text-[20px]">delete_sweep</span>
          </button>

          <button
            disabled
            className="flex items-center gap-1.5 bg-primary-container/40 text-on-primary-container/50 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-not-allowed ml-1"
            title="Export PNG (Upcoming feature)"
          >
            <span className="material-symbols-outlined text-[16px]">download</span>
            <span>Export</span>
          </button>
        </div>
      </header>

      <div className="absolute left-4 top-1/2 -translate-y-1/2 z-40 flex flex-col gap-2 glass-panel p-2 rounded-2xl shadow-2xl border border-outline-variant/60">
        {[
          { id: "pan", icon: "pan_tool", label: "Pan Canvas (Hold Space)" },
          { id: "pen", icon: "draw", label: "Freehand Pen" },
          { id: "rectangle", icon: "crop_square", label: "Rectangle" },
          { id: "circle", icon: "radio_button_unchecked", label: "Circle" },
          { id: "line", icon: "horizontal_rule", label: "Straight Line" },
          { id: "arrow", icon: "arrow_right_alt", label: "Arrow" },
          { id: "text", icon: "title", label: "Text Label" },
          { id: "eraser", icon: "ink_eraser", label: "Eraser" },
        ].map((tool) => {
          const isActive = activeTool === tool.id;
          return (
            <button
              key={tool.id}
              onClick={() => setActiveTool(tool.id)}
              className={`w-11 h-11 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
                isActive
                  ? "bg-primary-container text-on-primary-container shadow-md scale-105"
                  : "hover:bg-surface-variant text-on-surface-variant hover:text-on-surface"
              }`}
              title={tool.label}
            >
              <span className="material-symbols-outlined text-[22px]">{tool.icon}</span>
            </button>
          );
        })}
      </div>

      {activeTool !== "eraser" && activeTool !== "pan" && (
        <div className="absolute bottom-5 left-1/2 -translate-x-1/2 z-40 flex items-center gap-5 glass-panel px-5 py-2.5 rounded-2xl shadow-2xl border border-outline-variant/60 animate-in fade-in zoom-in-95 duration-150">
          <div className="flex items-center gap-1.5">
            {VIVID_COLORS.map((c) => (
              <button
                key={c.value}
                onClick={() => setSelectedColor(c.value)}
                style={{ backgroundColor: c.value }}
                className={`w-6 h-6 rounded-full transition-transform cursor-pointer border ${
                  selectedColor === c.value
                    ? "scale-125 ring-2 ring-primary ring-offset-2 ring-offset-surface border-white"
                    : "border-black/30 hover:scale-110"
                }`}
                title={c.label}
              />
            ))}
          </div>

          <div className="h-5 w-px bg-outline-variant/50"></div>

          <div className="flex items-center gap-2">
            {STROKE_SIZES.map((s) => (
              <button
                key={s.size}
                onClick={() => setStrokeWidth(s.size)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  strokeWidth === s.size
                    ? "bg-surface-container-highest text-primary border border-primary/50 shadow-xs"
                    : "text-outline hover:bg-surface-variant hover:text-on-surface"
                }`}
                title={`${s.label} (${s.size}px)`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="absolute bottom-5 right-5 z-40 flex items-center gap-2 glass-panel px-3 py-1.5 rounded-2xl shadow-xl border border-outline-variant/60">
        <button
          onClick={() => setZoom((z) => Math.max(z * 0.85, 0.1))}
          className="p-1 rounded-lg hover:bg-surface-variant text-on-surface-variant hover:text-on-surface transition-colors text-sm font-bold"
          title="Zoom Out"
        >
          -
        </button>
        <button
          onClick={resetView}
          className="text-xs font-mono font-semibold px-1.5 py-0.5 rounded hover:bg-surface-variant transition-colors"
          title="Reset View (100%)"
        >
          {Math.round(zoom * 100)}%
        </button>
        <button
          onClick={() => setZoom((z) => Math.min(z * 1.15, 5))}
          className="p-1 rounded-lg hover:bg-surface-variant text-on-surface-variant hover:text-on-surface transition-colors text-sm font-bold"
          title="Zoom In"
        >
          +
        </button>
      </div>

      {textInput.visible && (
        <input
          ref={textInputRef}
          type="text"
          value={textInput.text}
          onChange={(e) => setTextInput((prev) => ({ ...prev, text: e.target.value }))}
          onBlur={finalizeTextInput}
          onKeyDown={(e) => {
            if (e.key === "Enter") finalizeTextInput();
            if (e.key === "Escape") setTextInput({ visible: false, x: 0, y: 0, text: "" });
          }}
          placeholder="Type text and press Enter..."
          style={{
            position: "absolute",
            left: `${textInput.screenX || worldToScreen(textInput.x, textInput.y).x}px`,
            top: `${(textInput.screenY || worldToScreen(textInput.x, textInput.y).y) - 12}px`,
            color: selectedColor,
            fontSize: `${Math.max(16, strokeWidth * 4 * zoom)}px`,
          }}
          className="z-50 bg-surface-container-high/95 border border-primary px-3 py-1.5 rounded-md text-on-surface font-headline-md focus:outline-none shadow-2xl min-w-[160px]"
        />
      )}

      {Object.values(remoteCursors).map((cursor) => {
        const position = worldToScreen(cursor.x, cursor.y);
        return (
          <div
            key={cursor.socketId}
            className="absolute z-30 pointer-events-none"
            style={{ left: position.x, top: position.y }}
            aria-label={`${cursor.name}'s cursor`}
          >
            <svg
              className="absolute left-0 top-0 drop-shadow-md"
              width="20"
              height="24"
              viewBox="0 0 20 24"
              aria-hidden="true"
            >
              <path d="M2 1v18l5-4 4 7 3-2-4-7 7-1L2 1Z" fill={cursor.color} stroke="#111" strokeWidth="1.5" />
            </svg>
            <span
              className="absolute left-[14px] top-[17px] max-w-[180px] truncate rounded px-2 py-1 text-[11px] font-semibold leading-none text-white shadow-md"
              style={{ backgroundColor: cursor.color }}
            >
              {cursor.name}
            </span>
          </div>
        );
      })}

      <canvas
        ref={canvasRef}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleCanvasLeave}
        className={`absolute inset-0 w-full h-full block ${cursorClass}`}
      />
    </div>
  );
};

export default Whiteboard;
