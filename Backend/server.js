const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const connectDB = require("./models/db");
const authRouter = require("./routes/authRouter");

// Load environment variables
dotenv.config();

// Connect to MongoDB
connectDB();

const app = express();

// Middlewares
app.use(cors({
  origin: "*", // In production this can be configured to frontend URL
  credentials: true,
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Routes
app.use("/api/users", authRouter);
app.use("/api/auth", authRouter);
app.use("/", authRouter); // Also mount at root for /register, /login convenience

// Health check endpoint
app.get("/health-check", (req, res) => {
  res.status(200).json({
    status: "ok",
    service: "Board-Ly Backend API",
    time: new Date().toISOString(),
  });
});

// 404 Not Found Handler
app.use((req, res, next) => {
  res.status(404).json({
    success: false,
    message: `API Route ${req.originalUrl} not found on this server.`,
  });
});

// Centralized Error Handler
app.use((err, req, res, next) => {
  console.error("Unhandled Server Error:", err);
  res.status(err.status || 500).json({
    success: false,
    message: err.message || "Internal server error occurred.",
  });
});

// Start Server
const PORT = process.env.PORT || 9090;
app.listen(PORT, () => {
  console.log(` Board-Ly API Server running at http://localhost:${PORT}`);
});
