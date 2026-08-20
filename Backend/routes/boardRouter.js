const express = require("express");
const {
  createBoard,
  getUserBoards,
  getBoardById,
  updateBoardCanvas,
  deleteBoard,
} = require("../controllers/boardController");
const { protect } = require("../middlewares/authMiddleware");

const router = express.Router();

router.use(protect);

router.post("/", createBoard);
router.get("/", getUserBoards);
router.get("/:id", getBoardById);
router.put("/:id", updateBoardCanvas);
router.delete("/:id", deleteBoard);

module.exports = router;
