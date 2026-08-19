const jwt = require("jsonwebtoken");
const User = require("../models/userModel");

/**
 * Middleware to verify JWT token and protect routes
 */
const protect = async (req, res, next) => {
  let token;

  if (
    req.headers.authorization &&
    req.headers.authorization.startsWith("Bearer")
  ) {
    try {
      // Extract token from 'Bearer <token>'
      token = req.headers.authorization.split(" ")[1];

      // Verify token
      const decoded = jwt.verify(
        token,
        process.env.JWT_SECRET || "boardly_super_secure_jwt_secret_key_2026_industrial_humanist"
      );

      // Fetch user from DB and attach to request object (without password)
      const user = await User.findById(decoded.id).select("-password");

      if (!user) {
        return res.status(401).json({
          success: false,
          message: "User associated with this token no longer exists.",
        });
      }

      req.user = user;
      next();
    } catch (error) {
      console.error("JWT Verification Error:", error.message);
      return res.status(401).json({
        success: false,
        message: "Not authorized, token verification failed.",
      });
    }
  }

  if (!token) {
    return res.status(401).json({
      success: false,
      message: "Not authorized, no Bearer token provided.",
    });
  }
};

module.exports = { protect };
