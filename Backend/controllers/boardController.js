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
    const boards = await Board.find({
      $or: [
        { owner: req.user._id },
        { "members.user": req.user._id },
      ],
    })
      .populate("owner", "name email avatarColor")
      .populate("members.user", "name email avatarColor")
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
    let cleanId = id ? id.trim() : "";

    // Extract code or ID if full link was passed as parameter
    if (cleanId.includes("/board/")) {
      const match = cleanId.match(/\/board\/([a-zA-Z0-9]+)/i);
      if (match) cleanId = match[1];
    } else if (cleanId.includes("/")) {
      const parts = cleanId.split("/").filter(Boolean);
      cleanId = parts[parts.length - 1];
    }

    const query = cleanId.match(/^[0-9a-fA-F]{24}$/)
      ? { _id: cleanId }
      : { roomCode: cleanId.toUpperCase() };

    const board = await Board.findOne(query)
      .populate("owner", "name email avatarColor")
      .populate("members.user", "name email avatarColor");

    if (!board) {
      return res.status(404).json({
        success: false,
        message: "Board not found",
      });
    }

    // If user is authenticated and not owner and not in members, add them
    if (req.user) {
      const isOwner = board.owner && board.owner._id.toString() === req.user._id.toString();
      const alreadyMember = board.members && board.members.some(
        (m) => m.user && (m.user._id ? m.user._id.toString() : m.user.toString()) === req.user._id.toString()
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
    let { roomCode } = req.body;

    if (!roomCode || !roomCode.trim()) {
      return res.status(400).json({
        success: false,
        message: "Please enter a room code or whiteboard link",
      });
    }

    let codeOrId = roomCode.trim();

    // Extract code or ID if full link was provided (e.g., http://.../board/ABCD12 or /board/ABCD12)
    if (codeOrId.includes("/board/")) {
      const match = codeOrId.match(/\/board\/([a-zA-Z0-9]+)/i);
      if (match) codeOrId = match[1];
    } else if (codeOrId.includes("/")) {
      const parts = codeOrId.split("/").filter(Boolean);
      codeOrId = parts[parts.length - 1];
    }

    const query = codeOrId.match(/^[0-9a-fA-F]{24}$/)
      ? { _id: codeOrId }
      : { roomCode: codeOrId.toUpperCase() };

    const board = await Board.findOne(query)
      .populate("owner", "name email avatarColor")
      .populate("members.user", "name email avatarColor");

    if (!board) {
      return res.status(404).json({
        success: false,
        message: "No board found for that room code or link. Double-check it and try again.",
      });
    }

    const isOwner = board.owner && board.owner._id.toString() === req.user._id.toString();
    const alreadyMember = board.members && board.members.some(
      (m) => m.user && (m.user._id ? m.user._id.toString() : m.user.toString()) === req.user._id.toString()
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
    const isMember = board.members.some(
      (m) => m.user.toString() === req.user._id.toString()
    );

    if (!isOwner && !isMember) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to edit this board",
      });
    }

    if (elements !== undefined) board.elements = elements;
    if (title !== undefined && title.trim()) board.title = title.trim();
    if (thumbnail !== undefined) board.thumbnail = thumbnail;

    await board.save();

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

    const isOwner = board.owner.toString() === req.user._id.toString();

    if (isOwner) {
      await Board.findByIdAndDelete(id);
      return res.status(200).json({
        success: true,
        message: "Board deleted successfully",
      });
    }

    // Non-owner member leaving / removing board from their list
    const initialCount = board.members.length;
    board.members = board.members.filter(
      (m) => m.user.toString() !== req.user._id.toString()
    );

    if (board.members.length === initialCount) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to remove this board",
      });
    }

    await board.save();

    return res.status(200).json({
      success: true,
      message: "Removed board from your dashboard",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Failed to delete or leave board",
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
