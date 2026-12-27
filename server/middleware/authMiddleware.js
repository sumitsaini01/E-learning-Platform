import jwt from "jsonwebtoken";
import User from "../models/User.js";

/*
 Protect route using JWT from Authorization header.
 Expects: Authorization: Bearer <token>
 */

export const protect = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization || "";

    if (!authHeader.toLowerCase().startsWith("bearer ")) {
      return res.status(401).json({
        success: false,
        message: "Not authorized. Token is missing.",
      });
    }

    const token = authHeader.split(" ")[1];

    const decoded = jwt.verify(token, process.env.ACCESS_TOKEN_SECRET);

    const user = await User.findById(decoded.id).select(
      "_id name email role avatar passwordChangedAt",
    );

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "User no longer exists.",
      });
    }

    // JWT "iat" is in whole seconds, so compare in seconds. Users who never
    // changed their password have no passwordChangedAt.
    if (
      user.passwordChangedAt &&
      decoded.iat < Math.floor(user.passwordChangedAt.getTime() / 1000)
    ) {
      return res.status(401).json({
        success: false,
        message: "Password was changed. Please log in again.",
      });
    }

    req.user = user;

    next();
  } catch {
    return res.status(401).json({
      success: false,
      message: "Not authorized. Invalid or expired token.",
    });
  }
};

/*
 Role-based authorization middleware.
 */
export const authorizeRoles =
  (...allowedRoles) =>
  (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message:
          "Forbidden. You do not have permission to access this resource.",
      });
    }

    return next();
  };

// Guests pass through; a request that sends a token must send a valid one,
// so that the client can refresh an expired token.
export const optionalAuth = (req, res, next) =>
  req.headers.authorization ? protect(req, res, next) : next();
