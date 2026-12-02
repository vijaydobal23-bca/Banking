const express = require('express');
const authController = require("../controller/auth.controller");
const authMiddleware = require("../middleware/auth.middleware");

const router = express.Router();



router.post("/register", authController.userRegisterController);
router.post("/login", authController.userLoginController);
router.post("/admin/login", authController.adminLoginController);
router.post("/logout", authController.userLogoutController);
router.get("/me", authMiddleware.authMiddleware, authController.getCurrentUserController);
module.exports = router;
