const crypto = require("crypto");
const mongoose = require("mongoose");
const Board = require("../models/boardModel");

const isBoardOwner = (board, userId) => board.owner.toString() === userId.toString();
const hashInviteToken = (token) => crypto.createHash("sha256").update(token).digest("hex");
const boardIdPattern = /^[0-9a-fA-F]{24}$/;
const MAX_ACTIVE_INVITES = 100;
const MAX_PAST_INVITES = 100;

const isInviteActive = (invite, now) => !invite.revokedAt && invite.expiresAt > now;

const getInviteStatus = (invite, now) => {
  if (invite.revokedAt) return "deactivated";
  return invite.expiresAt > now ? "active" : "expired";
};

// Updates the invites in place in the database. Invites are only ever changed
// with targeted updates, so a board save can never restore a deactivated link.
const denyUserOnActiveInvites = (boardId, userId, linkFilter = {}) => Board.updateOne(
  { _id: boardId, "invites.0": { $exists: true } },
  { $addToSet: { "invites.$[link].deniedUsers": userId } },
  {
    arrayFilters: [{ "link.revokedAt": null, "link.expiresAt": { $gt: new Date() }, ...linkFilter }],
    timestamps: false,
  }
);

// Shared checks for the owner-only link management endpoints.
const findOwnedBoard = async (req, res, projection) => {
  const { id } = req.params;
  if (!boardIdPattern.test(id)) {
    res.status(400).json({ success: false, message: "Invalid board id" });
    return null;
  }
  const board = await Board.findById(id).select(projection);
  if (!board) {
    res.status(404).json({ success: false, message: "Board not found" });
    return null;
  }
  if (!isBoardOwner(board, req.user._id)) {
    res.status(403).json({ success: false, message: "Only the board owner can manage invites" });
    return null;
  }
  return board;
};

// Mirrors the FONT_FAMILIES list on the frontend (Whiteboard.jsx). Kept as an
// allowlist rather than a free-text field so a saved text element can only
// ever reference a font we actually ship, never an arbitrary CSS value.
const ALLOWED_TEXT_FONTS = [
  "Geist, Inter, sans-serif",
  "Inter, sans-serif",
  "'Caveat', cursive",
  "'JetBrains Mono', monospace",
  "'Lora', serif",
  "'Bebas Neue', sans-serif",
];

const normalizeBoardMembers = (members) => {
  const uniqueMembers = new Map();
  members.forEach((member) => {
    const userId = String(member.user?._id || member.user);
    const existingMember = uniqueMembers.get(userId);
    if (!existingMember) {
      uniqueMembers.set(userId, member);
    } else if (existingMember.role !== "owner" && member.role === "viewer") {
      existingMember.role = "viewer";
    }
  });
  return [...uniqueMembers.values()];
};

const createBoard = async (req, res) => {
  try {
    const { title, description } = req.body;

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
      elements: [],
      stickyNotes: [],
    });

    const populatedBoard = await Board.findById(board._id)
      .select("-invites")
      .populate("owner", "name avatarColor");

    return res.status(201).json({
      success: true,
      message: "Board created successfully",
      board: populatedBoard,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Failed to create board",
    });
  }
};

const getUserBoards = async (req, res) => {
  try {
    const boards = await Board.find({
      $or: [{ owner: req.user._id }, { "members.user": req.user._id }],
    })
      .select("-invites")
      .populate("owner", "name avatarColor")
      .populate("members.user", "name avatarColor")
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
    });
  }
};

const getBoardById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!boardIdPattern.test(id)) {
      return res.status(400).json({ success: false, message: "Invalid board id" });
    }

    const board = await Board.findOne({
      _id: id,
      $or: [{ owner: req.user._id }, { "members.user": req.user._id }],
    })
      .select("-invites")
      .populate("owner", "name avatarColor")
      .populate("members.user", "name avatarColor");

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
    });
  }
};


const joinBoardByInvite = async (req, res) => {
  try {
    const { inviteToken } = req.body;
    if (typeof inviteToken !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(inviteToken)) {
      return res.status(400).json({ success: false, message: "Invalid or expired invite link" });
    }

    const now = new Date();
    const tokenHash = hashInviteToken(inviteToken);
    const board = await Board.findOne({
      invites: {
        $elemMatch: {
          tokenHash,
          revokedAt: null,
          expiresAt: { $gt: now },
        },
      },
    });

    if (!board) {
      return res.status(404).json({ success: false, message: "Invalid or expired invite link" });
    }

    const invite = board.invites.find((item) => item.tokenHash === tokenHash);
    const isOwner = isBoardOwner(board, req.user._id);
    const originalMemberCount = board.members.length;
    board.members = normalizeBoardMembers(board.members);
    const membership = board.members.find((member) => member.user.toString() === req.user._id.toString());
    if (!invite || invite.deniedUsers.some((deniedUser) => deniedUser.toString() === req.user._id.toString())) {
      return res.status(404).json({ success: false, message: "Invalid or expired invite link" });
    }
    let membersChanged = board.members.length !== originalMemberCount;
    let grantsAccess = false;
    if (!isOwner && !membership) {
      board.members.push({
        user: req.user._id,
        role: invite.role,
        joinedAt: new Date(),
      });
      membersChanged = true;
      grantsAccess = true;
    } else if (!isOwner && invite.role === "editor" && membership.role === "viewer") {
      membership.role = "editor";
      membersChanged = true;
      grantsAccess = true;
    }
    if (grantsAccess) {
      // Re-check the link in the same write that records its use, so a link the
      // owner deactivated or deleted a moment ago cannot still let someone in.
      const claim = await Board.updateOne(
        {
          _id: board._id,
          invites: {
            $elemMatch: {
              _id: invite._id,
              revokedAt: null,
              expiresAt: { $gt: new Date() },
              deniedUsers: { $ne: req.user._id },
            },
          },
        },
        { $push: { "invites.$.usedBy": { user: req.user._id, joinedAt: new Date() } } },
        { timestamps: false }
      );
      if (!claim.matchedCount) {
        return res.status(404).json({ success: false, message: "Invalid or expired invite link" });
      }
    }
    if (membersChanged) await board.save();

    await board.populate("owner", "name avatarColor");
    await board.populate("members.user", "name avatarColor");
    if (membersChanged) {
      req.app.get("io")?.to(`board:${board._id}`).emit("board:members-updated", board.members);
    }
    board.invites = undefined;
    return res.status(200).json({
      success: true,
      message: "Joined board successfully",
      board,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Failed to join board",
    });
  }
};

const createBoardInvite = async (req, res) => {
  try {
    const { id } = req.params;
    const { role, expiresInDays = 7 } = req.body;
    if (!boardIdPattern.test(id)) return res.status(400).json({ success: false, message: "Invalid board id" });
    if (!["editor", "viewer"].includes(role)) return res.status(400).json({ success: false, message: "Choose editor or viewer access" });
    if (![1, 7, 30].includes(Number(expiresInDays))) return res.status(400).json({ success: false, message: "Invite expiration must be 1, 7, or 30 days" });

    const board = await Board.findById(id);
    if (!board) return res.status(404).json({ success: false, message: "Board not found" });
    if (!isBoardOwner(board, req.user._id)) return res.status(403).json({ success: false, message: "Only the board owner can manage invites" });

    const now = new Date();
    if (board.invites.filter((invite) => isInviteActive(invite, now)).length >= MAX_ACTIVE_INVITES) {
      return res.status(429).json({ success: false, message: "Deactivate or delete a link before creating more" });
    }
    // Keep expired and deactivated links as history, dropping only the oldest.
    const past = board.invites.filter((invite) => !isInviteActive(invite, now));
    if (past.length > MAX_PAST_INVITES) {
      const staleIds = past.slice(0, past.length - MAX_PAST_INVITES).map((invite) => invite._id);
      await Board.updateOne({ _id: id }, { $pull: { invites: { _id: { $in: staleIds } } } }, { timestamps: false });
    }

    const token = crypto.randomBytes(32).toString("base64url");
    const expiresAt = new Date(now.getTime() + Number(expiresInDays) * 24 * 60 * 60 * 1000);
    const invite = {
      _id: new mongoose.Types.ObjectId(),
      tokenHash: hashInviteToken(token),
      tokenHint: token.slice(-4),
      role,
      createdBy: req.user._id,
      expiresAt,
    };
    await Board.updateOne({ _id: id }, { $push: { invites: invite } });

    return res.status(201).json({
      success: true,
      invite: { id: invite._id, token, role, expiresAt },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Failed to create invite" });
  }
};

const listBoardInvites = async (req, res) => {
  try {
    const board = await findOwnedBoard(req, res, "owner invites");
    if (!board) return undefined;
    await board.populate("invites.usedBy.user", "name avatarColor");

    const now = new Date();
    const invites = [...board.invites].reverse().map((invite) => {
      const users = new Map();
      invite.usedBy.forEach(({ user, joinedAt }) => {
        if (user && !users.has(String(user._id))) {
          users.set(String(user._id), { id: user._id, name: user.name, joinedAt });
        }
      });
      // Never include tokenHash in a response.
      return {
        id: invite._id,
        role: invite.role,
        status: getInviteStatus(invite, now),
        tokenHint: invite.tokenHint,
        createdAt: invite.createdAt,
        expiresAt: invite.expiresAt,
        revokedAt: invite.revokedAt,
        usedBy: [...users.values()],
      };
    });

    return res.status(200).json({ success: true, invites });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Failed to load invite links" });
  }
};

const revokeBoardInvite = async (req, res) => {
  try {
    const { id, inviteId } = req.params;
    if (!boardIdPattern.test(inviteId)) return res.status(400).json({ success: false, message: "Invalid invite link" });
    const board = await findOwnedBoard(req, res, "owner invites._id");
    if (!board) return undefined;
    if (!board.invites.id(inviteId)) return res.status(404).json({ success: false, message: "Invite link not found" });

    // Matching revokedAt: null keeps the original time if this is repeated.
    await Board.updateOne(
      { _id: id, invites: { $elemMatch: { _id: inviteId, revokedAt: null } } },
      { $set: { "invites.$.revokedAt": new Date() } },
      { timestamps: false }
    );
    return res.status(200).json({ success: true, message: "Link deactivated" });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Failed to deactivate link" });
  }
};

const deleteBoardInvite = async (req, res) => {
  try {
    const { id, inviteId } = req.params;
    if (!boardIdPattern.test(inviteId)) return res.status(400).json({ success: false, message: "Invalid invite link" });
    const board = await findOwnedBoard(req, res, "owner invites._id");
    if (!board) return undefined;
    if (!board.invites.id(inviteId)) return res.status(404).json({ success: false, message: "Invite link not found" });

    await Board.updateOne({ _id: id }, { $pull: { invites: { _id: inviteId } } }, { timestamps: false });
    return res.status(200).json({ success: true, message: "Link deleted" });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Failed to delete link" });
  }
};

const updateBoardMemberRole = async (req, res) => {
  try {
    const { id, userId } = req.params;
    const { role } = req.body;
    if (!boardIdPattern.test(id) || !boardIdPattern.test(userId)) return res.status(400).json({ success: false, message: "Invalid board member" });
    if (!["editor", "viewer"].includes(role)) return res.status(400).json({ success: false, message: "Choose editor or viewer access" });

    const board = await Board.findById(id);
    if (!board) return res.status(404).json({ success: false, message: "Board not found" });
    if (!isBoardOwner(board, req.user._id)) return res.status(403).json({ success: false, message: "Only the board owner can manage members" });
    if (userId === board.owner.toString()) return res.status(400).json({ success: false, message: "The owner role cannot be changed" });

    board.members = normalizeBoardMembers(board.members);
    const member = board.members.find((item) => item.user.toString() === userId);
    if (!member) return res.status(404).json({ success: false, message: "Board member not found" });
    member.role = role;
    if (role === "viewer") {
      await denyUserOnActiveInvites(id, userId, { "link.role": "editor" });
    }
    await board.save();

    const io = req.app.get("io");
    await board.populate("members.user", "name avatarColor");
    io?.to(`board:${id}`).emit("board:members-updated", board.members);
    const sockets = await io?.in(`board:${id}`).fetchSockets() || [];
    for (const socket of sockets) {
      if (socket.data.user.id === userId) {
        socket.data.boardRole = role;
        socket.data.preview = null;
        socket.emit("board:role-updated", role);
        socket.to(`board:${id}`).emit("drawing:cancel", socket.id);
      }
    }

    return res.status(200).json({ success: true, role });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Failed to update board member" });
  }
};

const removeBoardMember = async (req, res) => {
  try {
    const { id, userId } = req.params;
    if (!boardIdPattern.test(id) || !boardIdPattern.test(userId)) return res.status(400).json({ success: false, message: "Invalid board member" });
    const board = await Board.findById(id);
    if (!board) return res.status(404).json({ success: false, message: "Board not found" });
    if (!isBoardOwner(board, req.user._id)) return res.status(403).json({ success: false, message: "Only the board owner can manage members" });
    if (userId === board.owner.toString()) return res.status(400).json({ success: false, message: "The owner cannot be removed" });

    const memberExists = board.members.some((item) => item.user.toString() === userId);
    if (!memberExists) return res.status(404).json({ success: false, message: "Board member not found" });
    await denyUserOnActiveInvites(id, userId);
    board.members.pull({ user: userId });
    await board.save();

    const io = req.app.get("io");
    await board.populate("members.user", "name avatarColor");
    io?.to(`board:${id}`).emit("board:members-updated", board.members);
    const sockets = await io?.in(`board:${id}`).fetchSockets() || [];
    for (const socket of sockets) {
      if (socket.data.user.id === userId) {
        socket.emit("board:access-revoked");
        socket.disconnect(true);
      }
    }

    return res.status(200).json({ success: true, message: "Member removed" });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Failed to remove board member" });
  }
};

const updateBoardCanvas = async (req, res) => {
  try {
    const { id } = req.params;
    const { elements, stickyNotes, title, thumbnail } = req.body;

    if (!boardIdPattern.test(id)) {
      return res.status(400).json({ success: false, message: "Invalid board id" });
    }
    if (elements !== undefined && !isValidCanvas(elements)) {
      return res.status(400).json({ success: false, message: "Canvas data is invalid or too large" });
    }
    if (stickyNotes !== undefined && !isValidStickyNotes(stickyNotes)) {
      return res.status(400).json({ success: false, message: "Sticky note data is invalid or too large" });
    }
    if (title !== undefined && (typeof title !== "string" || title.length > 100)) {
      return res.status(400).json({ success: false, message: "Board title is invalid" });
    }
    if (thumbnail !== undefined && (typeof thumbnail !== "string" || thumbnail.length > 2000000)) {
      return res.status(400).json({ success: false, message: "Board thumbnail is invalid" });
    }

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
    if (stickyNotes !== undefined) board.stickyNotes = stickyNotes;
    if (title !== undefined && title.trim()) board.title = title.trim();
    if (thumbnail !== undefined) board.thumbnail = thumbnail;

    await board.save();

    const update = {};
    if (elements !== undefined) update.elements = board.elements;
    if (stickyNotes !== undefined) update.stickyNotes = board.stickyNotes;
    if (title !== undefined) update.title = board.title;
    req.app.get("io")?.to(`board:${board._id}`).emit("board:updated", update);

    board.invites = undefined;
    return res.status(200).json({
      success: true,
      message: "Board updated successfully",
      board,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Failed to update board",
    });
  }
};

const deleteBoard = async (req, res) => {
  try {
    const { id } = req.params;
    if (!boardIdPattern.test(id)) return res.status(400).json({ success: false, message: "Invalid board id" });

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
    req.app.get("io")?.in(`board:${id}`).disconnectSockets(true);

    return res.status(200).json({
      success: true,
      message: "Board deleted successfully",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Failed to delete board",
    });
  }
};

function isValidStickyNotes(notes) {
  if (!Array.isArray(notes) || notes.length > 100) return false;
  const ids = new Set();
  const shapes = ["rectangle", "rounded", "circle", "oval", "square", "card"];
  const alignments = ["left", "center", "right"];
  const isHexColor = (value) => typeof value === "string" && /^#[\da-f]{6}$/i.test(value);

  return notes.every((note) => {
    if (!note || typeof note !== "object" || Array.isArray(note)) return false;
    if (typeof note.id !== "string" || !note.id.length || note.id.length > 100 || ids.has(note.id)) return false;
    ids.add(note.id);

    return (note.title === undefined || (typeof note.title === "string" && note.title.length <= 200))
      && typeof note.text === "string"
      && note.text.length <= 10000
      && isHexColor(note.backgroundColor)
      && isHexColor(note.textColor)
      && Number.isFinite(note.opacity) && note.opacity >= 0 && note.opacity <= 100
      && shapes.includes(note.shape)
      && [note.x, note.y].every((value) => Number.isFinite(value) && Math.abs(value) <= 10000000)
      && Number.isFinite(note.width) && note.width >= 120 && note.width <= 1000
      && Number.isFinite(note.height) && note.height >= 120 && note.height <= 1000
      && Number.isFinite(note.fontSize) && note.fontSize >= 10 && note.fontSize <= 48
      && [note.bold, note.italic, note.underline, note.minimized, note.closed].every((value) => typeof value === "boolean")
      && alignments.includes(note.align)
      && Number.isFinite(note.zIndex) && Math.abs(note.zIndex) <= 1000000;
  });
}

function isValidCanvas(elements) {
  if (!Array.isArray(elements) || elements.length > 25000) return false;
  return elements.every((element) => {
    if (!element || typeof element !== "object" || Array.isArray(element)) return false;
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
        && Number.isFinite(element.x)
        && Number.isFinite(element.y)
        && Math.abs(element.x) <= 10000000
        && Math.abs(element.y) <= 10000000
        && (element.fontSize === undefined || (Number.isFinite(element.fontSize) && element.fontSize >= 10 && element.fontSize <= 240))
        && (element.fontFamily === undefined || ALLOWED_TEXT_FONTS.includes(element.fontFamily));
    }
    return ["rectangle", "circle", "line", "arrow"].includes(element.type)
      && [element.x, element.y, element.width, element.height].every(Number.isFinite)
      && [element.x, element.y, element.width, element.height].every((value) => Math.abs(value) <= 10000000);
  });
}

module.exports = {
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
};
