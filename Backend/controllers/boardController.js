const crypto = require("crypto");
const Board = require("../models/boardModel");

const generateUniqueRoomCode = async () => {
  let isUnique = false;
  let code = "";

  while (!isUnique) {
    code = crypto.randomBytes(3).toString("hex").toUpperCase();
    const existing = await Board.findOne({ roomCode: code });
    if (!existing) {
      isUnique = true;
    }
  }

  return code;
};

const createBoard = async (req, res) => {
  try {
    const { title, description } = req.body;

    const roomCode = await generateUniqueRoomCode();

    const board = await Board.create({
      title: title && title.trim() ? title.trim() : "Untitled Board",
      description: description && description.trim() ? description.trim() : "",
      owner: req.user._id,
      members: [
        {
          user: req.user._id,
          role: "owner",
          joinedAt: new Date(),
        },
      ],
      roomCode,
      elements: [],
      stickyNotes: [],
    });

    const populatedBoard = await Board.findById(board._id)
      .populate("owner", "name email avatarColor");

    return res.status(201).json({
      success: true,
      message: "Board created successfully",
      board: populatedBoard,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Failed to create board",
      error: error.message,
    });
  }
};

const getUserBoards = async (req, res) => {
  try {
    const boards = await Board.find({ owner: req.user._id })
      .populate("owner", "name email avatarColor")
      .sort({ updatedAt: -1 });

    return res.status(200).json({
      success: true,
      count: boards.length,
      boards,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Failed to retrieve boards",
      error: error.message,
    });
  }
};

const getBoardById = async (req, res) => {
  try {
    const { id } = req.params;

    const query = id.match(/^[0-9a-fA-F]{24}$/)
      ? { _id: id }
      : { roomCode: id.toUpperCase() };

    const board = await Board.findOne(query)
      .populate("owner", "name email avatarColor");

    if (!board) {
      return res.status(404).json({
        success: false,
        message: "Board not found",
      });
    }

    return res.status(200).json({
      success: true,
      board,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Failed to fetch board details",
      error: error.message,
    });
  }
};


const joinBoardByRoomCode = async (req, res) => {
  try {
    const { roomCode } = req.body;

    if (!roomCode || !roomCode.trim()) {
      return res.status(400).json({
        success: false,
        message: "Please enter a room code",
      });
    }

    const board = await Board.findOne({ roomCode: roomCode.trim().toUpperCase() })
      .populate("owner", "name email avatarColor")
      .populate("members.user", "name email avatarColor");

    if (!board) {
      return res.status(404).json({
        success: false,
        message: "No board found for that room code. Double-check it and try again.",
      });
    }

    const isOwner = board.owner._id.toString() === req.user._id.toString();
    const alreadyMember = board.members.some(
      (m) => m.user._id.toString() === req.user._id.toString()
    );

    if (!isOwner && !alreadyMember) {
      board.members.push({
        user: req.user._id,
        role: "editor",
        joinedAt: new Date(),
      });
      await board.save();
      await board.populate("members.user", "name email avatarColor");
    }

    return res.status(200).json({
      success: true,
      message: isOwner || alreadyMember ? "Rejoined board" : "Joined board successfully",
      board,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Failed to join board",
      error: error.message,
    });
  }
};

const updateBoardCanvas = async (req, res) => {
  try {
    const { id } = req.params;
    const { elements, title, thumbnail } = req.body;

    const board = await Board.findById(id);

    if (!board) {
      return res.status(404).json({
        success: false,
        message: "Board not found",
      });
    }

    const isOwner = board.owner.toString() === req.user._id.toString();
    const membership = board.members.find(
      (member) => member.user.toString() === req.user._id.toString()
    );
    if (!isOwner && membership?.role !== "editor") {
      return res.status(403).json({
        success: false,
        message: "You do not have permission to edit this board",
      });
    }

    if (elements !== undefined) board.elements = elements;
    if (title !== undefined && title.trim()) board.title = title.trim();
    if (thumbnail !== undefined) board.thumbnail = thumbnail;

    await board.save();

    req.app.get("io")?.to(`board:${board._id}`).emit("board:updated", {
      elements: board.elements,
      title: board.title,
    });

    return res.status(200).json({
      success: true,
      message: "Board updated successfully",
      board,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Failed to update board",
      error: error.message,
    });
  }
};

const deleteBoard = async (req, res) => {
  try {
    const { id } = req.params;

    const board = await Board.findById(id);

    if (!board) {
      return res.status(404).json({
        success: false,
        message: "Board not found",
      });
    }

    if (board.owner.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: "Only the board owner can delete this board",
      });
    }

    await Board.findByIdAndDelete(id);

    return res.status(200).json({
      success: true,
      message: "Board deleted successfully",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Failed to delete board",
      error: error.message,
    });
  }
};

module.exports = {
  createBoard,
  getUserBoards,
  getBoardById,
  joinBoardByRoomCode,
  updateBoardCanvas,
  deleteBoard,
};
