const express = require("express");
const authMiddleware = require("../middleware/auth.middleware");

const router = express.Router();
router.post("/", authMiddleware.authMiddleware);



async function createAccountController(req ,res){
   const user = req.user;
   const acount = await accountModel.create({
    user:user._id
   })

   res.status(201).josn({
    message:"Account created"
   })
}


module.exports = {
  createAccountController
}
