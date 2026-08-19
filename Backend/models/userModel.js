const mongoose = require("mongoose");

/**
 * User Schema Definition
 * Stores user account details and automatically records server-side timestamps.
 */
const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Name is required"],
      trim: true,
      minlength: [2, "Name must be at least 2 characters long"],
    },
    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true,
      trim: true,
      lowercase: true,
      match: [
        /^\w+([.-]?\w+)*@\w+([.-]?\w+)*(\.\w{2,3})+$/,
        "Please enter a valid email address",
      ],
    },
    password: {
      type: String,
      required: [true, "Password is required"],
      minlength: [6, "Password must be at least 6 characters long"],
    },
    // Explicit registration timestamp captured automatically on the backend
    registeredAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    // Automatically creates 'createdAt' and 'updatedAt' fields with exact date & time
    timestamps: true,
  }
);

const User = mongoose.model("User", userSchema);

module.exports = User;
