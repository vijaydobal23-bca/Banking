const userModel = require("../model/user.model");
const jwt = require("jsonwebtoken");


async function authMiddleware(req ,res , next){
  const token = req.cookies || req.headers.authorization?.split(" ")[1];
  if(!token){
    return res.status(400).json({
      message:"Unauthorized access"
    })
  }

  try {
    const decoded = jwt.verify(token , process.env.JWT_SECRET);
    const user = await userModel.find(decoded.id).select("-password");
    req.user = user;
    next();
  } catch (error) {
      return res.status(400).json({
        message:"unauthorized Access",
        error:error.message
      })
  }


  module.exports = {
    authMiddleware
  }





}