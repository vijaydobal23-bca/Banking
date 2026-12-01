const express  = require("express");
const  authMiddleware  = require("../middleware/auth.middleware");
const transactionController = require("../controller/transaction.controller");
const router = express.Router();

router.post("/transaction" , authMiddleware.authMiddleware, transactionController.createTransaction);

module.exports = router;