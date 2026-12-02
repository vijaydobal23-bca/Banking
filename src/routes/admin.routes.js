const express = require("express");
const authMiddleware = require("../middleware/auth.middleware");
const adminController = require("../controller/admin.controller");
const transactionController = require("../controller/transaction.controller");

const router = express.Router();

router.use(
  authMiddleware.authMiddleware,
  authMiddleware.requireRole("ADMIN", "EMPLOYEE")
);

router.get("/stats", adminController.getDashboardStatsController);
router.get("/users", adminController.searchUsersController);
router.get("/users/:id", adminController.getUserDetailsController);
router.post("/accounts", adminController.createAccountForUserController);
router.patch("/accounts/:accountId/approve", adminController.approveAccountRequestController);
router.patch("/accounts/:accountId/status", adminController.updateAccountStatusController);
router.post("/deposits", transactionController.createInitialFundsTransaction);
router.get("/transactions", adminController.getAllTransactionsController);

module.exports = router;
