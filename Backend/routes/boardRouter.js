const express = require("express");
const {
  createBoard,
  getUserBoards,
  getBoardById,
  joinBoardByInvite,
  createBoardInvite,
  listBoardInvites,
  revokeBoardInvite,
  deleteBoardInvite,
  updateBoardMemberRole,
  removeBoardMember,
  updateBoardCanvas,
  deleteBoard,
} = require("../controllers/boardController");
const { protect } = require("../middlewares/authMiddleware");

const router = express.Router();

router.use(protect);

router.post("/", createBoard);
router.get("/", getUserBoards);
router.post("/join", joinBoardByInvite);
router.post("/:id/invites", createBoardInvite);
router.get("/:id/invites", listBoardInvites);
router.post("/:id/invites/:inviteId/revoke", revokeBoardInvite);
router.delete("/:id/invites/:inviteId", deleteBoardInvite);
router.patch("/:id/members/:userId", updateBoardMemberRole);
router.delete("/:id/members/:userId", removeBoardMember);
router.get("/:id", getBoardById);
router.put("/:id", updateBoardCanvas);
router.delete("/:id", deleteBoard);

module.exports = router;
