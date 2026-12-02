const userModel = require("../model/user.model");
const jwt = require("jsonwebtoken");


async function authMiddleware(req ,res , next){
  const token = req.cookies?.token || req.headers.authorization?.split(" ")[1];
  if(!token){
    return res.status(401).json({
      message:"Unauthorized access"
    })
  }

  try {
    const decoded = jwt.verify(token , process.env.JWT_SECRET);
    const user = await userModel.findById(decoded.id).select("-password");
    if (!user) {
      return res.status(401).json({
        message: "Unauthorized access",
      });
    }
    req.user = user;
    next();
  } catch (error) {
      return res.status(401).json({
        message:"Unauthorized access",
        error:error.message
      })
  }
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        message: "Forbidden: Insufficient permissions",
      });
    }
    next();
  };
}

module.exports = {
  authMiddleware,
  requireRole,
}