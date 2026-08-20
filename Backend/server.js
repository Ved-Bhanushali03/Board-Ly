const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const connectDB = require("./models/db");
const authRouter = require("./routes/authRouter");
const boardRouter = require("./routes/boardRouter");

dotenv.config();

connectDB();

const app = express();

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

const PORT = process.env.PORT || 9090;
app.listen(PORT, () => {
  console.log(`Board-Ly API Server running at http://localhost:${PORT}`);
});
