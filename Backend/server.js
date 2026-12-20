const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const crypto = require("crypto");
const http = require("http");
const jwt = require("jsonwebtoken");
const { Server } = require("socket.io");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");
const connectDB = require("./models/db");
const User = require("./models/userModel");
const Board = require("./models/boardModel");
const authRouter = require("./routes/authRouter");
const boardRouter = require("./routes/boardRouter");

const CURSOR_COLORS = [
  "#8b5cf6",
  "#22c55e",
  "#ef4444",
  "#eab308",
  "#06b6d4",
  "#f97316",
  "#ec4899",
  "#14b8a6",
];
const cursorColorsByRoom = new Map();

dotenv.config();

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32
  || crypto.createHash("sha256").update(process.env.JWT_SECRET).digest("hex") === "48efbc87adbff6e37e4e1741d459acb9123306d247f002abe0f26f56d1835dff"
  || process.env.JWT_SECRET.startsWith("replace_with_")) {
  throw new Error("Set JWT_SECRET to a unique random value of at least 32 characters before starting the server.");
}

const allowedOrigins = (process.env.FRONTEND_URL || "http://localhost:5173,http://localhost:5174")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
const isProduction = process.env.NODE_ENV === "production";
if (isProduction && !process.env.FRONTEND_URL) {
  throw new Error("Set FRONTEND_URL to the deployed frontend origin in production.");
}

const LOCAL_DEV_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(:\d+)?$/;
const isOriginAllowed = (origin) => {
  if (!origin) return true;
  if (allowedOrigins.includes(origin)) return true;
  return !isProduction && LOCAL_DEV_ORIGIN_RE.test(origin);
};

const app = express();
app.set("trust proxy", 1);
const server = http.createServer(app);
const io = new Server(server, {
  maxHttpBufferSize: 1000000,
  cors: {
    origin: (origin, callback) => callback(null, isOriginAllowed(origin)),
    credentials: true,
  },
});
app.set("io", io);

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
});
const inviteJoinLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
});

app.use(cors({
  origin: (origin, callback) => callback(null, isOriginAllowed(origin)),
  credentials: true,
}));
app.use(helmet());
app.use((req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});
app.use(["/api/users/login", "/api/auth/login", "/login", "/api/users/register", "/api/auth/register", "/register"], authLimiter);
app.use("/api/boards/join", inviteJoinLimiter);
app.use(express.json({ limit: "5mb" }));
app.use(express.urlencoded({ extended: true }));

app.use("/api/users", authRouter);
app.use("/api/auth", authRouter);
app.use("/api/boards", boardRouter);
app.use("/", authRouter);

app.get("/health-check", (req, res) => {
  res.status(200).json({
    status: "ok",
    service: "Board-Ly Backend API",
    time: new Date().toISOString(),
  });
});

app.use((req, res, next) => {
  res.status(404).json({
    success: false,
    message: `API Route ${req.originalUrl} not found on this server.`,
  });
});

app.use((err, req, res, next) => {
  console.error("Unhandled Server Error:", err);
  res.status(err.status || 500).json({
    success: false,
    message: err.message || "Internal server error occurred.",
  });
});

io.use(async (socket, next) => {
  try {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error("Authentication required"));

    const decoded = jwt.verify(
      token,
        process.env.JWT_SECRET
    );
    if (!Number.isInteger(decoded.exp) || decoded.exp * 1000 <= Date.now()) {
      return next(new Error("Authentication required"));
    }
    const user = await User.findById(decoded.id).select("name avatarColor");
    if (!user) return next(new Error("Authentication required"));

    socket.data.user = {
      id: user._id.toString(),
      name: user.name,
      color: user.avatarColor,
    };
    socket.data.jwtExpiresAt = decoded.exp * 1000;
    next();
  } catch (error) {
    next(new Error("Authentication required"));
  }
});

io.on("connection", (socket) => {
  const expiryDelay = socket.data.jwtExpiresAt - Date.now();
  const expiryTimer = setTimeout(() => socket.disconnect(true), Math.max(expiryDelay, 0));
  expiryTimer.unref?.();
  socket.on("disconnect", () => clearTimeout(expiryTimer));

  socket.on("board:join", async (boardId) => {
    try {
      if (typeof boardId !== "string" || !/^[0-9a-fA-F]{24}$/.test(boardId)) {
        socket.emit("board:error", "Invalid board id.");
        return;
      }
      const board = await Board.findOne({
        _id: boardId,
        $or: [{ owner: socket.data.user.id }, { "members.user": socket.data.user.id }],
      }).select("_id owner members");
      if (!board) {
        socket.emit("board:error", "You do not have access to this board.");
        return;
      }
      const isOwner = board.owner.toString() === socket.data.user.id;
      const membership = board.members.find((member) => member.user.toString() === socket.data.user.id);
      const role = isOwner ? "owner" : membership?.role;
      if (!["owner", "editor", "viewer"].includes(role)) {
        socket.emit("board:error", "You do not have access to this board.");
        return;
      }

      if (socket.data.boardId) {
        const previousRoom = `board:${socket.data.boardId}`;
        socket.to(previousRoom).emit("cursor:leave", socket.id);
        socket.to(previousRoom).emit("drawing:cancel", socket.id);
        cursorColorsByRoom.get(previousRoom)?.delete(socket.id);
        socket.leave(previousRoom);
      }
      socket.data.cursor = null;
      socket.data.preview = null;
      socket.data.notePreview = null;

      const room = `board:${board._id}`;
      const activeSockets = await io.in(room).fetchSockets();
      if (!cursorColorsByRoom.has(room)) cursorColorsByRoom.set(room, new Map());
      const roomAssignments = cursorColorsByRoom.get(room);
      const usedColors = new Set(
        activeSockets
          .filter((activeSocket) => activeSocket.id !== socket.id)
          .map((activeSocket) => activeSocket.data.cursorColor)
          .filter(Boolean)
      );
      for (const assignedColor of roomAssignments.values()) usedColors.add(assignedColor);
      socket.data.cursorColor = getAvailableCursorColor(usedColors);
      roomAssignments.set(socket.id, socket.data.cursorColor);
      socket.data.boardId = board._id.toString();
      socket.data.boardRole = role;
      await socket.join(room);

      const existingSockets = await io.in(room).fetchSockets();
      for (const existingSocket of existingSockets) {
        if (existingSocket.id !== socket.id && existingSocket.data.cursor) {
          socket.emit("cursor:move", existingSocket.data.cursor);
        }
        if (existingSocket.id !== socket.id && existingSocket.data.preview) {
          socket.emit("drawing:preview", {
            socketId: existingSocket.id,
            element: existingSocket.data.preview,
          });
        }
        if (existingSocket.id !== socket.id && existingSocket.data.notePreview) {
          socket.emit("sticky-note:preview", existingSocket.data.notePreview);
        }
      }
    } catch (error) {
      socket.emit("board:error", "Unable to join this board.");
    }
  });

  socket.on("cursor:move", (position) => {
    if (!socket.data.boardId || !Number.isFinite(position?.x) || !Number.isFinite(position?.y)) return;
    if (Math.abs(position.x) > 10000000 || Math.abs(position.y) > 10000000) return;
    const now = Date.now();
    if (now - (socket.data.lastCursorAt || 0) < 25) return;
    socket.data.lastCursorAt = now;

    const cursor = {
      socketId: socket.id,
      name: socket.data.user.name,
      color: socket.data.cursorColor,
      x: position.x,
      y: position.y,
    };
    socket.data.cursor = cursor;
    socket.to(`board:${socket.data.boardId}`).emit("cursor:move", cursor);
  });

  socket.on("drawing:preview", (element) => {
    if (!socket.data.boardId || !["owner", "editor"].includes(socket.data.boardRole) || !isValidDrawing(element)) return;
    const now = Date.now();
    if (now - (socket.data.lastDrawingAt || 0) < 25) return;
    socket.data.lastDrawingAt = now;
    socket.data.preview = element;
    socket.to(`board:${socket.data.boardId}`).emit("drawing:preview", {
      socketId: socket.id,
      element,
    });
  });

  socket.on("drawing:finish", (element) => {
    if (!socket.data.boardId || !["owner", "editor"].includes(socket.data.boardRole) || !isValidDrawing(element)) return;
    socket.data.preview = null;
    const boardId = socket.data.boardId;
    socket.data.drawingSaveQueue = (socket.data.drawingSaveQueue || Promise.resolve()).then(async () => {
      try {
        const result = await Board.updateOne(
          { _id: boardId, "elements.id": { $ne: element.id } },
          { $push: { elements: element } }
        );
        if (result.modifiedCount) {
          socket.to(`board:${boardId}`).emit("drawing:finish", {
            socketId: socket.id,
            element,
          });
        } else if (!result.matchedCount) {
          socket.emit("board:error", "Unable to save drawing.");
        }
      } catch (error) {
        socket.emit("board:error", "Unable to save drawing.");
      }
    });
  });

  socket.on("drawing:update", (element) => {
    if (!socket.data.boardId || !["owner", "editor"].includes(socket.data.boardRole) || !isValidDrawing(element)) return;
    const boardId = socket.data.boardId;
    socket.data.drawingSaveQueue = (socket.data.drawingSaveQueue || Promise.resolve()).then(async () => {
      try {
        const result = await Board.updateOne(
          { _id: boardId, "elements.id": element.id },
          { $set: { "elements.$": element } }
        );
        if (result.modifiedCount) {
          socket.to(`board:${boardId}`).emit("drawing:update", element);
        } else if (!result.matchedCount) {
          socket.emit("board:error", "Unable to update drawing.");
        }
      } catch (error) {
        socket.emit("board:error", "Unable to update drawing.");
      }
    });
  });

  socket.on("drawing:delete", (elementIds) => {
    if (!socket.data.boardId || !["owner", "editor"].includes(socket.data.boardRole)
      || !Array.isArray(elementIds) || elementIds.length > 25000
      || !elementIds.every((elementId) => typeof elementId === "string" && elementId.length > 0 && elementId.length <= 100)) return;
    const uniqueIds = [...new Set(elementIds)];
    if (uniqueIds.length === 0) return;
    const boardId = socket.data.boardId;
    socket.data.drawingSaveQueue = (socket.data.drawingSaveQueue || Promise.resolve()).then(async () => {
      try {
        const result = await Board.updateOne(
          { _id: boardId },
          { $pull: { elements: { id: { $in: uniqueIds } } } }
        );
        if (result.modifiedCount) socket.to(`board:${boardId}`).emit("drawing:delete", uniqueIds);
        else if (!result.matchedCount) socket.emit("board:error", "Unable to delete drawing.");
      } catch (error) {
        socket.emit("board:error", "Unable to delete drawing.");
      }
    });
  });

  socket.on("sticky-note:preview", (payload) => {
    if (!socket.data.boardId || !["owner", "editor"].includes(socket.data.boardRole)
      || !isValidNotePreview(payload)) return;
    const now = Date.now();
    if (now - (socket.data.lastNotePreviewAt || 0) < 30) return;
    socket.data.lastNotePreviewAt = now;
    const preview = {
      socketId: socket.id,
      name: socket.data.user.name,
      color: socket.data.cursorColor,
      id: payload.id,
      changes: payload.changes,
    };
    socket.data.notePreview = preview;
    socket.to(`board:${socket.data.boardId}`).emit("sticky-note:preview", preview);
  });

  socket.on("sticky-note:save", (payload) => {
    if (!socket.data.boardId || !["owner", "editor"].includes(socket.data.boardRole)
      || !payload || typeof payload !== "object") return;
    const { action, note, id: noteId } = payload;
    const boardId = socket.data.boardId;
    socket.data.noteSaveQueue = (socket.data.noteSaveQueue || Promise.resolve()).then(async () => {
      try {
        if (action === "delete" && typeof noteId === "string" && noteId.length > 0 && noteId.length <= 100) {
          const result = await Board.findByIdAndUpdate(
            boardId,
            { $pull: { stickyNotes: { id: noteId } } },
            { new: true, projection: { _id: 1 } }
          );
          if (result) socket.to(`board:${boardId}`).emit("sticky-note:deleted", { id: noteId });
          return;
        }

        let board;
        if (action === "patch" && typeof noteId === "string" && isValidNotePreview({ id: noteId, changes: payload.changes })) {
          const updates = Object.fromEntries(Object.entries(payload.changes)
            .map(([field, value]) => [`stickyNotes.$.${field}`, value]));
          board = await Board.findOneAndUpdate(
            { _id: boardId, "stickyNotes.id": noteId },
            { $set: updates },
            { new: true, projection: { stickyNotes: 1 } }
          );
          if (!board) return;
          const updatedNote = board.stickyNotes.find((item) => item.id === noteId);
          socket.data.notePreview = null;
          io.to(`board:${boardId}`).emit("sticky-note:updated", {
            id: noteId,
            note: updatedNote,
            socketId: socket.id,
            name: socket.data.user.name,
            color: socket.data.cursorColor,
          });
          return;
        }
        if (action !== "upsert" || !isValidStickyNote(note)) return;

        board = await Board.findOneAndUpdate(
          {
            _id: boardId,
            "stickyNotes.id": { $ne: note.id },
            $expr: { $lt: [{ $size: "$stickyNotes" }, 100] },
          },
          { $push: { stickyNotes: note } },
          { new: true, projection: { stickyNotes: 1 } }
        );
        if (!board) {
          board = await Board.findOneAndUpdate(
            { _id: boardId, "stickyNotes.id": note.id },
            { $set: { "stickyNotes.$": note } },
            { new: true, projection: { stickyNotes: 1 } }
          );
        }
        if (!board) {
          socket.emit("board:error", "Unable to save sticky note.");
          return;
        }

        socket.data.notePreview = null;
        io.to(`board:${boardId}`).emit("sticky-note:updated", {
          id: note.id,
          note,
          socketId: socket.id,
          name: socket.data.user.name,
          color: socket.data.cursorColor,
        });
      } catch (error) {
        socket.emit("board:error", "Unable to save sticky note.");
      }
    });
  });

  socket.on("sticky-note:preview:end", (noteId) => {
    if (!socket.data.boardId || typeof noteId !== "string") return;
    if (socket.data.notePreview?.id === noteId) socket.data.notePreview = null;
  });

  socket.on("drawing:cancel", () => {
    if (!socket.data.boardId) return;
    socket.data.preview = null;
    socket.to(`board:${socket.data.boardId}`).emit("drawing:cancel", socket.id);
  });

  socket.on("cursor:leave", () => {
    if (!socket.data.boardId) return;
    socket.data.cursor = null;
    socket.to(`board:${socket.data.boardId}`).emit("cursor:leave", socket.id);
  });

  socket.on("disconnect", () => {
    if (socket.data.boardId) {
      const room = `board:${socket.data.boardId}`;
      socket.to(room).emit("cursor:leave", socket.id);
      socket.to(room).emit("drawing:cancel", socket.id);
      cursorColorsByRoom.get(room)?.delete(socket.id);
    }
  });
});

function getAvailableCursorColor(usedColors) {
  const paletteColor = CURSOR_COLORS.find((color) => !usedColors.has(color));
  if (paletteColor) return paletteColor;

  let index = 0;
  let generatedColor;
  do {
    const hue = Math.round((index * 137.508) % 360);
    generatedColor = `hsl(${hue} 75% 58%)`;
    index += 1;
  } while (usedColors.has(generatedColor));

  return generatedColor;
}

function isValidDrawing(element) {
  const supportedTypes = ["pen", "text", "rectangle", "circle", "line", "arrow"];
  if (!element || typeof element !== "object" || !supportedTypes.includes(element.type)) return false;
  if (typeof element.id !== "string" || element.id.length > 100) return false;
  if (typeof element.color !== "string" || !/^#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i.test(element.color)) return false;
  if (!Number.isFinite(element.strokeWidth) || element.strokeWidth < 1 || element.strokeWidth > 100) return false;

  if (element.type === "pen") {
    return Array.isArray(element.points)
      && element.points.length > 0
      && element.points.length <= 10000
      && element.points.every((point) => Number.isFinite(point?.x) && Number.isFinite(point?.y)
        && Math.abs(point.x) <= 10000000 && Math.abs(point.y) <= 10000000);
  }
  if (element.type === "text") {
    return typeof element.text === "string"
      && element.text.length <= 10000
      && [element.x, element.y].every((value) => Number.isFinite(value) && Math.abs(value) <= 10000000)
      && (element.fontSize === undefined || (Number.isFinite(element.fontSize) && element.fontSize >= 10 && element.fontSize <= 240));
  }

  return [element.x, element.y, element.width, element.height].every(Number.isFinite)
    && [element.x, element.y, element.width, element.height].every((value) => Math.abs(value) <= 10000000);
}

function isValidStickyNote(note) {
  const shapes = ["rectangle", "rounded", "circle", "oval", "square", "card"];
  return !!note
    && typeof note === "object"
    && !Array.isArray(note)
    && typeof note.id === "string"
    && note.id.length > 0
    && note.id.length <= 100
    && (note.title === undefined || (typeof note.title === "string" && note.title.length <= 200))
    && typeof note.text === "string"
    && note.text.length <= 10000
    && /^#[\da-f]{6}$/i.test(note.backgroundColor || "")
    && /^#[\da-f]{6}$/i.test(note.textColor || "")
    && Number.isFinite(note.opacity) && note.opacity >= 0 && note.opacity <= 100
    && shapes.includes(note.shape)
    && [note.x, note.y].every((value) => Number.isFinite(value) && Math.abs(value) <= 10000000)
    && Number.isFinite(note.width) && note.width >= 120 && note.width <= 1000
    && Number.isFinite(note.height) && note.height >= 120 && note.height <= 1000
    && Number.isFinite(note.fontSize) && note.fontSize >= 10 && note.fontSize <= 48
    && [note.bold, note.italic, note.underline, note.minimized, note.closed].every((value) => typeof value === "boolean")
    && ["left", "center", "right"].includes(note.align)
    && Number.isFinite(note.zIndex) && Math.abs(note.zIndex) <= 1000000;
}

function isValidNotePreview(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)
    || typeof payload.id !== "string" || payload.id.length === 0 || payload.id.length > 100
    || !payload.changes || typeof payload.changes !== "object" || Array.isArray(payload.changes)) return false;
  const allowedFields = new Set([
    "x", "y", "width", "height", "title", "text", "backgroundColor", "opacity", "shape",
    "fontSize", "bold", "italic", "underline", "align", "textColor", "zIndex", "minimized", "closed",
  ]);
  return Object.entries(payload.changes).every(([field, value]) => {
    if (!allowedFields.has(field)) return false;
    if (field === "title") return typeof value === "string" && value.length <= 200;
    if (field === "text") return typeof value === "string" && value.length <= 10000;
    if (field === "backgroundColor" || field === "textColor") return /^#[\da-f]{6}$/i.test(value || "");
    if (field === "shape") return ["rectangle", "rounded", "circle", "oval", "square", "card"].includes(value);
    if (field === "align") return ["left", "center", "right"].includes(value);
    if (["bold", "italic", "underline", "minimized", "closed"].includes(field)) return typeof value === "boolean";
    if (field === "opacity") return Number.isFinite(value) && value >= 0 && value <= 100;
    if (field === "fontSize") return Number.isFinite(value) && value >= 10 && value <= 48;
    if (field === "width" || field === "height") return Number.isFinite(value) && value >= 120 && value <= 1000;
    return Number.isFinite(value) && Math.abs(value) <= 10000000;
  });
}

const PORT = process.env.PORT || 9090;

const removeObsoleteBoardIndexes = async () => {
  let indexes;
  try {
    indexes = await Board.collection.indexes();
  } catch (error) {
    if (error.codeName === "NamespaceNotFound") return;
    throw error;
  }

  for (const index of indexes) {
    if (index.key?.roomCode !== undefined) {
      await Board.collection.dropIndex(index.name);
      console.log(`Removed obsolete board index: ${index.name}`);
    }
  }
};

const startServer = async () => {
  await connectDB();
  await removeObsoleteBoardIndexes();
  server.listen(PORT, () => {
    console.log(`Board-Ly API Server running at http://localhost:${PORT}`);
  });
};

startServer().catch((error) => {
  console.error("Failed to start Board-Ly API Server:", error);
  process.exit(1);
});
