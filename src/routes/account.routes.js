const express = require("express");
const authMiddleware = require("../middleware/auth.middleware");
const accountControlelr = require("../controller/account.controller");

const router = express.Router();
router.post("/", authMiddleware.authMiddleware, accountControlelr.createAccountController);

module.exports = router;



