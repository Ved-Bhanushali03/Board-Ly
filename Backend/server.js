const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const http = require("http");
const jwt = require("jsonwebtoken");
const { Server } = require("socket.io");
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

connectDB();

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
  },
});
app.set("io", io);

app.use(cors({
  origin: "*",
  credentials: true,
}));
app.use(express.json());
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
      process.env.JWT_SECRET || "boardly_super_secure_jwt_secret_key_2026_industrial_humanist"
    );
    const user = await User.findById(decoded.id).select("name avatarColor");
    if (!user) return next(new Error("Authentication required"));

    socket.data.user = {
      id: user._id.toString(),
      name: user.name,
      color: user.avatarColor,
    };
    next();
  } catch (error) {
    next(new Error("Authentication required"));
  }
});

io.on("connection", (socket) => {
  socket.on("board:join", async (boardId) => {
    try {
      const board = await Board.findOne({
        _id: boardId,
        $or: [{ owner: socket.data.user.id }, { "members.user": socket.data.user.id }],
      }).select("_id");
      if (!board) {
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
      }
    } catch (error) {
      socket.emit("board:error", "Unable to join this board.");
    }
  });

  socket.on("cursor:move", (position) => {
    if (!socket.data.boardId || !Number.isFinite(position?.x) || !Number.isFinite(position?.y)) return;
    if (Math.abs(position.x) > 10000000 || Math.abs(position.y) > 10000000) return;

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
    if (!socket.data.boardId || !isValidDrawing(element)) return;
    socket.data.preview = element;
    socket.to(`board:${socket.data.boardId}`).emit("drawing:preview", {
      socketId: socket.id,
      element,
    });
  });

  socket.on("drawing:finish", (element) => {
    if (!socket.data.boardId || !isValidDrawing(element)) return;
    socket.data.preview = null;
    socket.to(`board:${socket.data.boardId}`).emit("drawing:finish", {
      socketId: socket.id,
      element,
    });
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
  const supportedTypes = ["pen", "rectangle", "circle", "line", "arrow"];
  if (!element || typeof element !== "object" || !supportedTypes.includes(element.type)) return false;
  if (typeof element.id !== "string" || element.id.length > 100) return false;
  if (typeof element.color !== "string" || !/^#[\da-f]{3,8}$/i.test(element.color)) return false;
  if (!Number.isFinite(element.strokeWidth) || element.strokeWidth < 1 || element.strokeWidth > 100) return false;

  if (element.type === "pen") {
    return Array.isArray(element.points)
      && element.points.length <= 10000
      && element.points.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y));
  }

  return [element.x, element.y, element.width, element.height].every(Number.isFinite);
}

const PORT = process.env.PORT || 9090;
server.listen(PORT, () => {
  console.log(`Board-Ly API Server running at http://localhost:${PORT}`);
});
