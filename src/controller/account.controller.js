
const accountModel = require("../model/account.model");

async function createAccountController(req ,res){
   const user = req.user;
   const acount = await accountModel.create({
    accountNumber:user._id
   })

   res.status(201).json({
    message:"Account created"
   })
}


module.exports = {
  createAccountController
}