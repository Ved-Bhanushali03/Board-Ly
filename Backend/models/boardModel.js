const mongoose = require("mongoose");

const inviteSchema = new mongoose.Schema(
  {
    tokenHash: { type: String, required: true },
    role: { type: String, enum: ["editor", "viewer"], required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    createdAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
    deniedUsers: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    // Last few characters of the raw token, so an owner can match a leaked URL
    // to its row. The full token is never stored, only its hash.
    tokenHint: { type: String, default: "" },
    // Who got access (or an upgrade) through this link.
    usedBy: [
      {
        _id: false,
        user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
        joinedAt: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: false }
);

const boardSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, "Board title is required"],
      trim: true,
      maxlength: [100, "Board title cannot exceed 100 characters"],
      default: "Untitled Board",
    },
    description: {
      type: String,
      trim: true,
      maxlength: [500, "Description cannot exceed 500 characters"],
      default: "",
    },
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    members: [
      {
        user: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "User",
          required: true,
        },
        role: {
          type: String,
          enum: ["owner", "editor", "viewer"],
          default: "editor",
        },
        joinedAt: {
          type: Date,
          default: Date.now,
        },
      },
    ],
    invites: {
      type: [inviteSchema],
      default: [],
    },
    elements: {
      type: Array,
      default: [],
    },
    stickyNotes: {
      type: Array,
      default: [],
    },
    thumbnail: {
      type: String,
      default: "",
    },
    isPinned: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

boardSchema.index({ "members.user": 1 });

const Board = mongoose.model("Board", boardSchema);

module.exports = Board;
