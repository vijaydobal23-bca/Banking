const express = require("express");
const authMiddleware = require("../middleware/auth.middleware");
const accountControlelr = require("../controller/account.controller");

const router = express.Router();
router.post("/", authMiddleware.authMiddleware, accountControlelr.createAccountController);
router.post("/request", authMiddleware.authMiddleware, accountControlelr.createAccountController);
router.get("/me", authMiddleware.authMiddleware, accountControlelr.getMyAccountController);
router.get("/lookup/:identifier", authMiddleware.authMiddleware, accountControlelr.lookupRecipientController);

module.exports = router;
