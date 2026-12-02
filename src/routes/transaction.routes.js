const express  = require("express");
const accountModel = require("../model/account.model");
const  authMiddleware  = require("../middleware/auth.middleware");
const transactionController = require("../controller/transaction.controller");
const router = express.Router();

router.post("/transaction" , authMiddleware.authMiddleware, transactionController.createTransaction);
router.post("/create-initial-funds-transaction" , authMiddleware.authMiddleware, transactionController.createInitialFundsTransaction);

module.exports = router;