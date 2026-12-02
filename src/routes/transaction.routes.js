const express  = require("express");
const authMiddleware = require("../middleware/auth.middleware");
const transactionController = require("../controller/transaction.controller");
const router = express.Router();

router.post("/transaction", authMiddleware.authMiddleware, transactionController.createTransaction);
router.post(
  "/create-initial-funds-transaction",
  authMiddleware.authMiddleware,
  authMiddleware.requireRole("ADMIN", "EMPLOYEE"),
  transactionController.createInitialFundsTransaction
);
router.get("/history", authMiddleware.authMiddleware, transactionController.getMyTransactionsController);

module.exports = router;
