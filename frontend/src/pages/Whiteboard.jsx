import { useState, useEffect, useRef, useCallback } from "react";
import { useParams, useNavigate, useLocation } from "react-router-dom";
import { io } from "socket.io-client";
import { useAuth } from "../context/AuthContext";
import {
  createBoardInvite,
  fetchBoardDetails,
  joinBoardByInvite,
  removeBoardMember,
  saveBoardCanvas,
  updateBoardMemberRole,
} from "../services/boardService";
import StickyNotes from "./components/StickyNotes";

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

// Each text label on the canvas can be rendered in one of these. "preview"
// is just a sample glyph shown on the picker button in its own font, so
// picking a font looks like what you're about to place.
const FONT_FAMILIES = [
  { label: "Geist", value: "Geist, Inter, sans-serif", preview: "Aa" },
  { label: "Inter", value: "Inter, sans-serif", preview: "Aa" },
  { label: "Handwritten", value: "'Caveat', cursive", preview: "Aa" },
  { label: "Mono", value: "'JetBrains Mono', monospace", preview: "Aa" },
  { label: "Serif", value: "'Lora', serif", preview: "Aa" },
  { label: "Display", value: "'Bebas Neue', sans-serif", preview: "Aa" },
];
const DEFAULT_FONT_FAMILY = FONT_FAMILIES[0].value;

const GRID_SIZE = 28;

const Whiteboard = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { token, user } = useAuth();

  const canvasRef = useRef(null);
  const saveTimeoutRef = useRef(null);
  const stickyNotesRef = useRef([]);
  const stickyNoteSaveTimersRef = useRef(new Map());
  const stickyNotePreviewTimersRef = useRef(new Map());
  const stickyNoteChangesRef = useRef(new Map());
  const deletedStickyNoteIdsRef = useRef(new Set());
  const copyStatusTimeoutRef = useRef(null);
  const elementsRef = useRef([]);
  const socketRef = useRef(null);
  const lastCursorEmitRef = useRef(0);
  const lastDrawingEmitRef = useRef(0);

  const inviteToken = location.hash.slice(1);
  const [board, setBoard] = useState(null);
  const [boardTitle, setBoardTitle] = useState("Untitled Board");
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saveStatus, setSaveStatus] = useState("saved");

  const [activeTool, setActiveTool] = useState("pen");
  const [selectedColor, setSelectedColor] = useState("#ffffff");
  const [strokeWidth, setStrokeWidth] = useState(4);
  const [selectedFont, setSelectedFont] = useState(DEFAULT_FONT_FAMILY);

  const [elements, setElements] = useState([]);
  const [stickyNotes, setStickyNotes] = useState([]);
  const [selectedStickyNoteId, setSelectedStickyNoteId] = useState(null);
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
  const [inviteRole, setInviteRole] = useState("editor");
  const [inviteExpiration, setInviteExpiration] = useState(7);
  const [inviteUrl, setInviteUrl] = useState("");
  const [inviteError, setInviteError] = useState("");
  const [inviteLoading, setInviteLoading] = useState(false);
  const [remoteCursors, setRemoteCursors] = useState({});
  const [remoteDrawings, setRemoteDrawings] = useState({});
  const boardId = board?._id;
  const userId = user?._id || user?.id;
  const boardOwnerId = board?.owner?._id || board?.owner;
  const isBoardOwner = !!userId && String(boardOwnerId) === String(userId);
  const boardMembersById = new Map();
  (board?.members || []).forEach((member) => {
    const memberId = String(member.user?._id || member.user);
    if (!boardMembersById.has(memberId)) boardMembersById.set(memberId, member);
  });
  const boardMembers = [...boardMembersById.values()];
  const membership = board?.members?.find((member) =>
    String(member.user?._id || member.user) === String(userId)
  );
  const canEdit = isBoardOwner || membership?.role === "editor";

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
          ctx.font = `${Math.max(16, (el.strokeWidth || 4) * 4)}px ${el.fontFamily || DEFAULT_FONT_FAMILY}`;
          ctx.fillText(el.text, el.x, el.y);
        }

        ctx.restore();
      }
    },
    [pan, zoom]
  );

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
      if (element && !elementsRef.current.some((item) => item.id === element.id)) {
        const next = [...elementsRef.current, element];
        elementsRef.current = next;
        setElements(next);
      }
    });
    socket.on("drawing:update", (element) => {
      if (!element || typeof element.id !== "string") return;
      const next = elementsRef.current.map((item) => item.id === element.id ? element : item);
      elementsRef.current = next;
      setElements(next);
    });
    socket.on("drawing:cancel", (socketId) => {
      setRemoteDrawings((drawings) => {
        const nextDrawings = { ...drawings };
        delete nextDrawings[socketId];
        return nextDrawings;
      });
    });
    socket.on("drawing:delete", (elementIds) => {
      if (!Array.isArray(elementIds)) return;
      const removedIds = new Set(elementIds);
      const next = elementsRef.current.filter((element) => !removedIds.has(element.id));
      elementsRef.current = next;
      setElements(next);
    });
    socket.on("sticky-note:preview", (preview) => {
      if (!preview || preview.socketId === socket.id || typeof preview.id !== "string") return;
      const next = stickyNotesRef.current.map((note) =>
        note.id === preview.id
          ? { ...note, ...preview.changes, ...(stickyNoteChangesRef.current.get(note.id) || {}) }
          : note
      );
      stickyNotesRef.current = next;
      setStickyNotes(next);
    });
    socket.on("sticky-note:updated", ({ note }) => {
      if (!note || typeof note.id !== "string") return;
      if (deletedStickyNoteIdsRef.current.has(note.id)) return;
      const current = stickyNotesRef.current;
      const exists = current.some((item) => item.id === note.id);
      const pendingChanges = stickyNoteChangesRef.current.get(note.id) || {};
      const mergedNote = { ...note, ...pendingChanges };
      const next = exists
        ? current.map((item) => item.id === note.id ? mergedNote : item)
        : [...current, mergedNote];
      stickyNotesRef.current = next;
      setStickyNotes(next);
      setSaveStatus("saved");
    });
    socket.on("sticky-note:deleted", ({ id: noteId }) => {
      if (typeof noteId !== "string") return;
      deletedStickyNoteIdsRef.current.add(noteId);
      const timer = stickyNoteSaveTimersRef.current.get(noteId);
      if (timer) window.clearTimeout(timer);
      stickyNoteSaveTimersRef.current.delete(noteId);
      const previewTimer = stickyNotePreviewTimersRef.current.get(noteId);
      if (previewTimer?.timer) window.clearTimeout(previewTimer.timer);
      stickyNotePreviewTimersRef.current.delete(noteId);
      stickyNoteChangesRef.current.delete(noteId);
      const next = stickyNotesRef.current.filter((note) => note.id !== noteId);
      stickyNotesRef.current = next;
      setStickyNotes(next);
      setSelectedStickyNoteId((selectedId) => selectedId === noteId ? null : selectedId);
    });
    socket.on("cursor:leave", (socketId) => {
      setRemoteCursors((cursors) => {
        const nextCursors = { ...cursors };
        delete nextCursors[socketId];
        return nextCursors;
      });
    });
    socket.on("board:updated", (update) => {
      if (Array.isArray(update.elements)) {
        elementsRef.current = update.elements;
        setElements(update.elements);
      }
      if (Array.isArray(update.stickyNotes)) {
        stickyNotesRef.current = update.stickyNotes;
        setStickyNotes(update.stickyNotes);
      }
      if (update.title) setBoardTitle(update.title);
      setSaveStatus("saved");
    });
    socket.on("board:members-updated", (members) => {
      setBoard((current) => current && ({ ...current, members }));
    });
    socket.on("board:error", () => setSaveStatus("error"));
    socket.on("board:role-updated", (role) => {
      setBoard((current) => current && ({
        ...current,
        members: current.members.map((member) =>
          String(member.user?._id || member.user) === String(userId) ? { ...member, role } : member
        ),
      }));
    });
    socket.on("board:access-revoked", () => {
      window.alert("Your access to this board was removed.");
      navigate("/dashboard", { replace: true });
    });
    socket.on("disconnect", (reason) => {
      if (reason === "io server disconnect") navigate("/dashboard", { replace: true });
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
      setRemoteCursors({});
      setRemoteDrawings({});
    };
  }, [boardId, loading, token, userId, navigate]);

  const loadBoard = useCallback(async () => {
    try {
      setLoading(true);

      const isObjectId = /^[0-9a-fA-F]{24}$/.test(id || "");
      const data = isObjectId
        ? await fetchBoardDetails(id)
        : await joinBoardByInvite(inviteToken || id || "");

      if (data.success && data.board) {
        setBoard(data.board);
        setBoardTitle(data.board.title || "Untitled Board");
        setElements(data.board.elements || []);
        elementsRef.current = data.board.elements || [];
        setStickyNotes(Array.isArray(data.board.stickyNotes) ? data.board.stickyNotes : []);
        stickyNotesRef.current = Array.isArray(data.board.stickyNotes) ? data.board.stickyNotes : [];
        const ownerId = data.board.owner?._id || data.board.owner;
        const currentMember = data.board.members?.find((member) =>
          String(member.user?._id || member.user) === String(userId)
        );
        if (String(ownerId) !== String(userId) && currentMember?.role === "viewer") {
          setActiveTool("pan");
        }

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
  }, [id, inviteToken, userId, navigate]);

  useEffect(() => {
    const loadTimer = window.setTimeout(() => {
      void loadBoard();
    }, 0);
    return () => window.clearTimeout(loadTimer);
  }, [loadBoard]);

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

  useEffect(() => () => {
    if (copyStatusTimeoutRef.current) window.clearTimeout(copyStatusTimeoutRef.current);
    if (saveTimeoutRef.current) window.clearTimeout(saveTimeoutRef.current);
    stickyNoteSaveTimersRef.current.forEach((timer) => window.clearTimeout(timer));
    stickyNotePreviewTimersRef.current.forEach(({ timer }) => window.clearTimeout(timer));
    stickyNoteChangesRef.current.clear();
  }, []);

  const triggerAutoSave = useCallback(
    (updatedTitle) => {
      if (!canEdit) return;
      setSaveStatus("saving");
      if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);

      saveTimeoutRef.current = setTimeout(async () => {
        try {
          await saveBoardCanvas(id, {
            title: updatedTitle || boardTitle,
          });
          setSaveStatus("saved");
        } catch {
          setSaveStatus("error");
        }
      }, 700);
    },
    [id, boardTitle, canEdit]
  );

  const commitElements = (newElements) => {
    if (!canEdit) return;
    const currentElements = elementsRef.current;
    const currentById = new Map(currentElements.map((element) => [element.id, element]));
    const nextIds = new Set(newElements.map((element) => element.id));
    newElements
      .forEach((element) => {
        const previous = currentById.get(element.id);
        if (!previous) socketRef.current?.emit("drawing:finish", element);
        else if (JSON.stringify(previous) !== JSON.stringify(element)) {
          socketRef.current?.emit("drawing:update", element);
        }
      });
    const removedIds = currentElements
      .filter((element) => !nextIds.has(element.id))
      .map((element) => element.id);
    if (removedIds.length) socketRef.current?.emit("drawing:delete", removedIds);
    elementsRef.current = newElements;
    setElements(newElements);
  };

  const commitStickyNotes = (newNotes) => {
    if (!canEdit) return;
    stickyNotesRef.current = newNotes;
    setStickyNotes(newNotes);
  };

  const saveStickyNote = (noteId) => {
    if (!canEdit || !noteId) return;
    const existingTimer = stickyNoteSaveTimersRef.current.get(noteId);
    if (existingTimer) window.clearTimeout(existingTimer);
    setSaveStatus("saving");
    const timer = window.setTimeout(() => {
      const changes = stickyNoteChangesRef.current.get(noteId);
      if (changes && Object.keys(changes).length > 0) {
        socketRef.current?.emit("sticky-note:save", { action: "patch", id: noteId, changes });
        stickyNoteChangesRef.current.delete(noteId);
      }
      stickyNoteSaveTimersRef.current.delete(noteId);
    }, 500);
    stickyNoteSaveTimersRef.current.set(noteId, timer);
  };

  const updateStickyNote = (noteId, changes) => {
    if (!canEdit) return;
    const current = stickyNotesRef.current;
    const note = current.find((item) => item.id === noteId);
    if (!note) return;
    const nextNote = { ...note, ...changes };
    const nextNotes = current.map((item) => item.id === noteId ? nextNote : item);
    stickyNotesRef.current = nextNotes;
    setStickyNotes(nextNotes);
    stickyNoteChangesRef.current.set(noteId, {
      ...(stickyNoteChangesRef.current.get(noteId) || {}),
      ...changes,
    });

    const now = performance.now();
    const pendingPreview = stickyNotePreviewTimersRef.current.get(noteId);
    if (!pendingPreview || now - pendingPreview.lastSent >= 33) {
      if (pendingPreview?.timer) window.clearTimeout(pendingPreview.timer);
      socketRef.current?.emit("sticky-note:preview", { id: noteId, changes });
      stickyNotePreviewTimersRef.current.set(noteId, { lastSent: now, timer: null, changes: {} });
    } else {
      if (pendingPreview.timer) window.clearTimeout(pendingPreview.timer);
      const accumulatedChanges = { ...pendingPreview.changes, ...changes };
      const timer = window.setTimeout(() => {
        socketRef.current?.emit("sticky-note:preview", { id: noteId, changes: accumulatedChanges });
        stickyNotePreviewTimersRef.current.set(noteId, { lastSent: performance.now(), timer: null, changes: {} });
      }, Math.max(0, 33 - (now - pendingPreview.lastSent)));
      stickyNotePreviewTimersRef.current.set(noteId, { ...pendingPreview, changes: accumulatedChanges, timer });
    }
    saveStickyNote(noteId);
  };

  const endStickyNoteInteraction = (noteId) => {
    const pendingPreview = stickyNotePreviewTimersRef.current.get(noteId);
    if (pendingPreview?.timer) window.clearTimeout(pendingPreview.timer);
    stickyNotePreviewTimersRef.current.delete(noteId);
    socketRef.current?.emit("sticky-note:preview:end", noteId);
    const saveTimer = stickyNoteSaveTimersRef.current.get(noteId);
    if (saveTimer) window.clearTimeout(saveTimer);
    stickyNoteSaveTimersRef.current.delete(noteId);
    const changes = stickyNoteChangesRef.current.get(noteId);
    if (changes && Object.keys(changes).length > 0) {
      socketRef.current?.emit("sticky-note:save", { action: "patch", id: noteId, changes });
      stickyNoteChangesRef.current.delete(noteId);
    }
  };

  const createStickyNote = () => {
    if (!canEdit) return;
    const currentNotes = stickyNotesRef.current;
    const highestZ = currentNotes.reduce((highest, note) => Math.max(highest, note.zIndex || 0), 0);
    const offset = (currentNotes.length % 8) * 22;
    const note = {
      id: globalThis.crypto.randomUUID(),
      title: "",
      text: "",
      backgroundColor: "#fff1a8",
      opacity: 100,
      shape: "rounded",
      x: (window.innerWidth / 2 - pan.x) / zoom - 135 + offset,
      y: (window.innerHeight / 2 - pan.y) / zoom - 115 + offset,
      width: 270,
      height: 230,
      fontSize: 16,
      bold: false,
      italic: false,
      underline: false,
      align: "left",
      textColor: "#27231b",
      zIndex: highestZ + 1,
      minimized: false,
      closed: false,
    };
    commitStickyNotes([...currentNotes, note]);
    socketRef.current?.emit("sticky-note:save", { action: "upsert", note });
    setSelectedStickyNoteId(note.id);
    setActiveTool("pan");
  };

  const duplicateStickyNote = (source) => {
    const highestZ = stickyNotesRef.current.reduce((highest, note) => Math.max(highest, note.zIndex || 0), 0);
    const copy = {
      ...source,
      id: globalThis.crypto.randomUUID(),
      x: source.x + 28,
      y: source.y + 28,
      zIndex: highestZ + 1,
      minimized: false,
      closed: false,
    };
    commitStickyNotes([...stickyNotesRef.current, copy]);
    socketRef.current?.emit("sticky-note:save", { action: "upsert", note: copy });
    setSelectedStickyNoteId(copy.id);
  };

  const deleteStickyNote = (noteId) => {
    deletedStickyNoteIdsRef.current.add(noteId);
    commitStickyNotes(stickyNotesRef.current.filter((note) => note.id !== noteId));
    const timer = stickyNoteSaveTimersRef.current.get(noteId);
    if (timer) window.clearTimeout(timer);
    stickyNoteSaveTimersRef.current.delete(noteId);
    const previewTimer = stickyNotePreviewTimersRef.current.get(noteId);
    if (previewTimer?.timer) window.clearTimeout(previewTimer.timer);
    stickyNotePreviewTimersRef.current.delete(noteId);
    stickyNoteChangesRef.current.delete(noteId);
    socketRef.current?.emit("sticky-note:save", { action: "delete", id: noteId });
    setSelectedStickyNoteId((selectedId) => selectedId === noteId ? null : selectedId);
  };

  const handleClearCanvas = () => {
    if (!canEdit) return;
    if (elements.length === 0) return;
    if (window.confirm("Are you sure you want to clear the entire whiteboard?")) {
      commitElements([]);
    }
  };

  const openInvitePanel = () => {
    if (!isBoardOwner) return;
    const nextOpen = !showInvitePanel;
    setShowInvitePanel(nextOpen);
    setInviteError("");
  };

  const handleCreateInvite = async () => {
    setInviteLoading(true);
    setInviteError("");
    setInviteUrl("");
    setCopyStatus("idle");
    if (copyStatusTimeoutRef.current) window.clearTimeout(copyStatusTimeoutRef.current);
    try {
      const result = await createBoardInvite(boardId, inviteRole, inviteExpiration);
      setInviteUrl(`${window.location.origin}/invite#${result.invite.token}`);
    } catch (error) {
      setInviteError(error.response?.data?.message || "Could not create invite");
    } finally {
      setInviteLoading(false);
    }
  };

  const handleMemberRoleChange = async (memberId, role) => {
    try {
      await updateBoardMemberRole(boardId, memberId, role);
      setBoard((current) => current && ({
        ...current,
        members: [...new Map(current.members.map((member) => {
          const id = String(member.user?._id || member.user);
          return [id, id === String(memberId) ? { ...member, role } : member];
        })).values()],
      }));
    } catch (error) {
      setInviteError(error.response?.data?.message || "Could not update member access");
    }
  };

  const handleRemoveMember = async (memberId) => {
    if (!window.confirm("Remove this person's access to the board?")) return;
    try {
      await removeBoardMember(boardId, memberId);
      setBoard((current) => current && ({
        ...current,
        members: current.members.filter((member) =>
          String(member.user?._id || member.user) !== String(memberId)
        ),
      }));
    } catch (error) {
      setInviteError(error.response?.data?.message || "Could not remove member");
    }
  };

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        setSelectedStickyNoteId(null);
      }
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
    setSelectedStickyNoteId(null);

    if (textInput.visible) {
      finalizeTextInput();
      return;
    }

    if (e.button === 1 || isSpacePressed || activeTool === "pan") {
      setIsPanning(true);
      setPanStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
      return;
    }

    if (!canEdit) return;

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
        id: globalThis.crypto.randomUUID(),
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
        id: globalThis.crypto.randomUUID(),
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
      if (!shouldCommit) socketRef.current?.emit("drawing:cancel", currentElement);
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
    if (!canEdit) {
      setTextInput({ visible: false, x: 0, y: 0, text: "" });
      return;
    }
    if (textInput.text.trim()) {
      const newTextElement = {
        id: globalThis.crypto.randomUUID(),
        type: "text",
        x: textInput.x,
        y: textInput.y,
        text: textInput.text.trim(),
        color: selectedColor,
        strokeWidth,
        fontFamily: selectedFont,
      };
      commitElements([...elements, newTextElement]);
    }
    setTextInput({ visible: false, x: 0, y: 0, text: "" });
  };

  const handleTitleSubmit = (e) => {
    e.preventDefault();
    if (!canEdit) return;
    setIsEditingTitle(false);
    triggerAutoSave(boardTitle.trim() || "Untitled Board");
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

          {isEditingTitle && canEdit ? (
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
              onClick={() => canEdit && setIsEditingTitle(true)}
              className={`flex items-center gap-1.5 px-2 py-1 rounded-lg transition-colors ${canEdit ? "cursor-pointer hover:bg-surface-variant/40" : "cursor-default"}`}
              title={canEdit ? "Click to rename whiteboard" : "View-only access"}
            >
              <span className="font-headline-md text-sm font-bold text-on-surface max-w-[200px] truncate">
                {boardTitle}
              </span>
              {canEdit ? (
                <span className="material-symbols-outlined text-[14px] text-outline">edit</span>
              ) : (
                <span className="text-[10px] font-semibold uppercase text-outline">View only</span>
              )}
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

          {isBoardOwner && <div className="relative">
            <button
              onClick={openInvitePanel}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-secondary-container/60 text-on-secondary-container hover:bg-secondary-container transition-colors cursor-pointer"
              title="Invite others to this whiteboard"
            >
              <span className="material-symbols-outlined text-[16px]">person_add</span>
              <span>Invite</span>
            </button>

            {showInvitePanel && (
              <div
                className="absolute left-0 top-full mt-2 w-80 max-h-[75vh] overflow-y-auto rounded-xl glass-panel border border-outline-variant shadow-2xl p-4 z-50 pointer-events-auto animate-in fade-in zoom-in-95 duration-150"
              >
                <p className="font-label-md text-[11px] uppercase tracking-widest text-outline mb-2">New invite</p>
                <div className="grid grid-cols-2 gap-1 rounded-lg bg-surface-container-lowest p-1 mb-3">
                  {[{ value: "editor", label: "Can edit" }, { value: "viewer", label: "Can view" }].map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setInviteRole(option.value)}
                      className={`rounded-md px-2 py-2 text-xs font-semibold ${inviteRole === option.value ? "bg-primary-container text-on-primary-container" : "text-on-surface-variant hover:bg-surface-variant"}`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
                <label className="block text-xs text-on-surface-variant mb-1" htmlFor="invite-expiration">Expires after</label>
                <select
                  id="invite-expiration"
                  value={inviteExpiration}
                  onChange={(event) => setInviteExpiration(Number(event.target.value))}
                  className="w-full rounded-lg bg-surface-container-lowest border border-outline-variant px-3 py-2 text-sm text-on-surface mb-3"
                >
                  <option value={1}>1 day</option>
                  <option value={7}>7 days</option>
                  <option value={30}>30 days</option>
                </select>
                <button
                  type="button"
                  onClick={handleCreateInvite}
                  disabled={inviteLoading}
                  className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold bg-primary-container text-on-primary-container disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-[16px]">link</span>
                  {inviteLoading ? "Creating..." : "Create invite link"}
                </button>
                {inviteUrl && (
                  <div className="mt-3 flex gap-2">
                    <input readOnly value={inviteUrl} aria-label="New invite link" className="min-w-0 flex-1 rounded-lg bg-surface-container-lowest border border-outline-variant px-2 py-2 text-[11px] text-on-surface" />
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(inviteUrl);
                          setCopyStatus("link");
                          if (copyStatusTimeoutRef.current) window.clearTimeout(copyStatusTimeoutRef.current);
                          copyStatusTimeoutRef.current = window.setTimeout(() => {
                            setCopyStatus("idle");
                            copyStatusTimeoutRef.current = null;
                          }, 1500);
                        } catch {
                          setInviteError("Could not copy invite link");
                        }
                      }}
                      className="rounded-lg bg-secondary-container px-2 text-on-secondary-container"
                      title="Copy invite link"
                    >
                      <span className="material-symbols-outlined text-[18px]">{copyStatus === "link" ? "check" : "content_copy"}</span>
                    </button>
                  </div>
                )}
                {inviteError && <p role="alert" className="mt-2 text-xs text-error">{inviteError}</p>}
                <div className="mt-4 border-t border-outline-variant/50 pt-3">
                  <p className="font-label-md text-[11px] uppercase tracking-widest text-outline mb-2">Board access</p>
                  {boardMembers.map((member) => {
                    const memberUser = member.user;
                    const memberId = memberUser?._id || memberUser;
                    const owner = String(memberId) === String(boardOwnerId);
                    return (
                      <div key={memberId} className="flex items-center justify-between gap-2 border-b border-outline-variant/30 py-2 last:border-0">
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-on-surface">{memberUser?.name || "Board member"}{owner ? " (you)" : ""}</p>
                          <p className="text-[10px] text-outline">{owner ? "Owner" : member.role}</p>
                        </div>
                        {!owner && (
                          <div className="flex shrink-0 items-center gap-1">
                            <select
                              aria-label={`Access for ${memberUser?.name || "member"}`}
                              value={member.role}
                              onChange={(event) => handleMemberRoleChange(String(memberId), event.target.value)}
                              className="max-w-[90px] rounded bg-surface-container-lowest border border-outline-variant px-1.5 py-1 text-[10px] text-on-surface"
                            >
                              <option value="editor">Editor</option>
                              <option value="viewer">Viewer</option>
                            </select>
                            <button
                              type="button"
                              onClick={() => handleRemoveMember(String(memberId))}
                              className="rounded p-1 text-error hover:bg-error-container/20"
                              title={`Remove ${memberUser?.name || "member"}`}
                            >
                              <span className="material-symbols-outlined text-[16px]">person_remove</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>}
        </div>

        <div className="flex items-center gap-2 glass-panel px-3 py-2 rounded-2xl shadow-xl pointer-events-auto border border-outline-variant/60">
          <button
            onClick={handleClearCanvas}
            disabled={!canEdit}
            className="p-1.5 rounded-xl hover:bg-surface-variant text-error hover:bg-error-container/20 transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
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
        <button
          type="button"
          onClick={() => {
            if (selectedStickyNoteId) {
              setSelectedStickyNoteId(null);
            } else {
              createStickyNote();
            }
          }}
          disabled={!canEdit}
          className={`w-11 h-11 rounded-xl flex items-center justify-center shadow-md transition-all cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
            selectedStickyNoteId
              ? "bg-secondary-container text-on-secondary-container ring-2 ring-primary/60"
              : "bg-primary-container text-on-primary-container"
          }`}
          title={
            !canEdit
              ? "View-only access"
              : selectedStickyNoteId
              ? "Finish editing sticky note"
              : "Create a sticky note"
          }
          aria-label={selectedStickyNoteId ? "Finish editing sticky note" : "Create sticky note"}
          aria-pressed={Boolean(selectedStickyNoteId)}
        >
          <span className="material-symbols-outlined text-[22px]" aria-hidden="true">note_add</span>
        </button>
        <div className="h-px mx-1 bg-outline-variant/60" />
        {[
          { id: "pan", icon: "pan_tool", label: "Pan Canvas (Hold Space)" },
          { id: "pen", icon: "draw", label: "Freehand Pen" },
          { id: "rectangle", icon: "crop_square", label: "Rectangle" },
          { id: "circle", icon: "radio_button_unchecked", label: "Circle" },
          { id: "line", icon: "horizontal_rule", label: "Straight Line" },
          { id: "arrow", icon: "arrow_right_alt", label: "Arrow" },
          { id: "text", icon: "title", label: "Text Label" },
          { id: "eraser", icon: "ink_eraser", label: "Eraser" },
        ].filter((tool) => canEdit || tool.id === "pan").map((tool) => {
          const isActive = activeTool === tool.id;
          return (
            <button
              key={tool.id}
              onClick={() => {
                setSelectedStickyNoteId(null);
                setActiveTool(tool.id);
              }}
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

      {canEdit && activeTool !== "eraser" && activeTool !== "pan" && (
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

          {activeTool === "text" && (
            <>
              <div className="h-5 w-px bg-outline-variant/50"></div>

              <div className="flex items-center gap-1.5">
                {FONT_FAMILIES.map((font) => (
                  <button
                    key={font.value}
                    onClick={() => setSelectedFont(font.value)}
                    style={{ fontFamily: font.value }}
                    className={`w-9 h-9 rounded-lg flex items-center justify-center text-base transition-all cursor-pointer ${
                      selectedFont === font.value
                        ? "bg-surface-container-highest text-primary border border-primary/50 shadow-xs scale-105"
                        : "text-on-surface border border-transparent hover:bg-surface-variant hover:text-on-surface"
                    }`}
                    title={font.label}
                  >
                    {font.preview}
                  </button>
                ))}
              </div>
            </>
          )}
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

      {textInput.visible && canEdit && (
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
            fontFamily: selectedFont,
          }}
          className="z-50 bg-surface-container-high/95 border border-primary px-3 py-1.5 rounded-md text-on-surface focus:outline-none shadow-2xl min-w-[160px]"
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
      <StickyNotes
        notes={stickyNotes}
        canEdit={canEdit}
        pan={pan}
        zoom={zoom}
        selectedNoteId={selectedStickyNoteId}
        onSelect={setSelectedStickyNoteId}
        onDeselect={() => setSelectedStickyNoteId(null)}
        onUpdate={updateStickyNote}
        onDuplicate={duplicateStickyNote}
        onClose={(noteId) => updateStickyNote(noteId, { closed: true })}
        onDelete={deleteStickyNote}
        onInteractionEnd={endStickyNoteInteraction}
        onCursorMove={(clientX, clientY) => {
          socketRef.current?.emit("cursor:move", {
            x: (clientX - pan.x) / zoom,
            y: (clientY - pan.y) / zoom,
          });
        }}
        onRestore={(noteId) => {
          updateStickyNote(noteId, { closed: false });
          setSelectedStickyNoteId(noteId);
        }}
      />
    </div>
  );
};

export default Whiteboard;
