const crypto = require("crypto");
const mongoose = require("mongoose");
const accountModel = require("../model/account.model");
const transactionModel = require("../model/transaction.model");
const legerModel = require("../model/leger.schema");
const { sendTransactionEmail } = require("../services/mail.service");

function generateReferenceId(prefix) {
  const stamp = Date.now().toString(36).toUpperCase();
  const rand = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `${prefix}-${stamp}-${rand}`;
}

function respondExistingTransaction(res, existing) {
  if (existing.status === "COMPLETED") {
    return res.status(200).json({
      message: "Transaction already processed",
      duplicate: true,
      transaction: existing,
      trasaction: existing,
    });
  }

  if (existing.status === "PENDING") {
    return res.status(200).json({
      message: "Transaction is already processing",
      duplicate: true,
      transaction: existing,
    });
  }

  if (existing.status === "FAILED") {
    return res.status(400).json({
      message: existing.failureReason || "Transaction previously failed",
      duplicate: true,
      transaction: existing,
    });
  }

  if (existing.status === "REVERSED") {
    return res.status(500).json({
      message: "Transaction was reversed",
      duplicate: true,
      transaction: existing,
    });
  }

  return res.status(200).json({ transaction: existing });
}

async function recordFailedTransaction(payload) {
  try {
    return await transactionModel.create({
      ...payload,
      status: "FAILED",
      transactionId: generateReferenceId(payload.type === "DEPOSIT" ? "DEP" : "TXN"),
    });
  } catch (err) {
    return null;
  }
}

async function createTransaction(req, res) {
  const { fromAccount, toAccount, amount, idempotencyKey, note } = req.body;

  if (!toAccount || amount === undefined || amount === null || !idempotencyKey) {
    return res.status(400).json({
      message: "Receiver account, amount, and idempotencyKey are required",
      success: false,
    });
  }

  const parsedAmount = Number(amount);
  if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
    return res.status(400).json({
      message: "Transfer amount must be a valid positive number",
      success: false,
    });
  }

  let fromUserAccount;
  if (fromAccount) {
    if (!mongoose.Types.ObjectId.isValid(fromAccount)) {
      return res.status(400).json({
        message: "Invalid sender account ID",
        success: false,
      });
    }
    fromUserAccount = await accountModel.findOne({
      _id: fromAccount,
      systemAccount: { $ne: true },
    });
    if (!fromUserAccount) {
      return res.status(400).json({
        message: "Sender account not found",
        success: false,
      });
    }
    const ownerId = (fromUserAccount.user || fromUserAccount.accountNumber).toString();
    if (ownerId !== req.user._id.toString()) {
      return res.status(403).json({
        message: "Forbidden: You do not own this source account",
        success: false,
      });
    }
  } else {
    fromUserAccount = await accountModel.findOne({
      $or: [{ user: req.user._id }, { accountNumber: req.user._id }],
      systemAccount: { $ne: true },
      status: { $ne: "REJECTED" },
    });
  }

  if (!fromUserAccount) {
    return res.status(400).json({
      message: "You do not have an approved bank account yet",
      success: false,
    });
  }

  if (fromUserAccount.status !== "ACTIVE") {
    return res.status(400).json({
      message: `Your account is ${fromUserAccount.status} and cannot send transfers`,
      success: false,
    });
  }

  const toUserAccount = await accountModel.findNonSystemByIdentifier(toAccount);
  if (!toUserAccount) {
    return res.status(400).json({
      message: "Invalid receiver User ID, Account ID, or Account Number",
      success: false,
    });
  }

  if (toUserAccount.status !== "ACTIVE") {
    return res.status(400).json({
      message: `Receiver account is ${toUserAccount.status} and cannot receive funds`,
      success: false,
    });
  }

  if (fromUserAccount._id.toString() === toUserAccount._id.toString()) {
    return res.status(400).json({
      message: "Cannot transfer money to your own account",
      success: false,
    });
  }

  const trimmedKey = String(idempotencyKey).trim();
  const isTransactionAlreadyExists = await transactionModel.findOne({
    idempotencyKey: trimmedKey,
  });

  if (isTransactionAlreadyExists) {
    if (
      isTransactionAlreadyExists.initiatedBy &&
      isTransactionAlreadyExists.initiatedBy.toString() !== req.user._id.toString()
    ) {
      return res.status(403).json({
        message: "Idempotency key belongs to another user",
        success: false,
      });
    }
    return respondExistingTransaction(res, isTransactionAlreadyExists);
  }

  const session = await mongoose.startSession();
  let transaction;

  try {
    session.startTransaction();

    // Acquire write lock on sender account document to prevent concurrent double-spending.
    const lockedSender = await accountModel.findOneAndUpdate(
      { _id: fromUserAccount._id, status: "ACTIVE" },
      { $inc: { __v: 1 } },
      { session, new: true }
    );

    if (!lockedSender) {
      await session.abortTransaction();
      return res.status(400).json({
        message: "Sender account is not active",
        success: false,
      });
    }

    const balance = await lockedSender.getBalance(session);
    if (balance < parsedAmount) {
      await session.abortTransaction();
      const failedTxn = await recordFailedTransaction({
        fromAccount: fromUserAccount._id,
        toAccount: toUserAccount._id,
        amount: parsedAmount,
        idempotencyKey: trimmedKey,
        type: "TRANSFER",
        initiatedBy: req.user._id,
        targetUser: toUserAccount.user || toUserAccount.accountNumber?._id,
        note: note ? String(note).trim() : undefined,
        failureReason: "Insufficient balance",
      });

      return res.status(400).json({
        message: "Insufficient balance",
        success: false,
        transaction: failedTxn,
      });
    }

    transaction = new transactionModel({
      fromAccount: fromUserAccount._id,
      toAccount: toUserAccount._id,
      amount: parsedAmount,
      idempotencyKey: trimmedKey,
      transactionId: generateReferenceId("TXN"),
      type: "TRANSFER",
      initiatedBy: req.user._id,
      targetUser: toUserAccount.user || toUserAccount.accountNumber?._id,
      note: note ? String(note).trim() : undefined,
      status: "PENDING",
    });

    const debitledgerEntry = new legerModel({
      account: fromUserAccount._id,
      transaction: transaction._id,
      type: "DEBIT",
      amount: parsedAmount,
    });

    const creditedLedgerEntry = new legerModel({
      account: toUserAccount._id,
      transaction: transaction._id,
      type: "CREDIT",
      amount: parsedAmount,
    });

    await debitledgerEntry.save({ session });
    await creditedLedgerEntry.save({ session });
    transaction.status = "COMPLETED";
    await transaction.save({ session });

    await session.commitTransaction();
  } catch (error) {
    if (session.inTransaction()) {
      await session.abortTransaction();
    }

    if (error.code === 11000) {
      const existing = await transactionModel.findOne({ idempotencyKey: trimmedKey });
      if (existing) {
        return respondExistingTransaction(res, existing);
      }
    }

    const isConflict =
      error.code === 112 ||
      (error.errorLabels && error.errorLabels.includes("TransientTransactionError"));

    await recordFailedTransaction({
      fromAccount: fromUserAccount._id,
      toAccount: toUserAccount._id,
      amount: parsedAmount,
      idempotencyKey: `${trimmedKey}-FAILED-${Date.now()}`,
      type: "TRANSFER",
      initiatedBy: req.user._id,
      targetUser: toUserAccount.user || toUserAccount.accountNumber?._id,
      note: note ? String(note).trim() : undefined,
      failureReason: isConflict
        ? "Concurrent transaction conflict (rolled back safely)"
        : error.message || "Transaction failed and rolled back",
    });

    return res.status(isConflict ? 409 : 500).json({
      message: isConflict
        ? "Concurrent transfer detected and safely rolled back. Please retry."
        : "Transaction failed and was safely rolled back.",
      success: false,
    });
  } finally {
    await session.endSession();
  }

  let emailSent = true;
  try {
    if (toUserAccount.accountNumber?.email) {
      await sendTransactionEmail({
        to: toUserAccount.accountNumber.email,
        name: toUserAccount.accountNumber.name,
        amount: parsedAmount,
        fromAccount: fromUserAccount.assignedAccountNumber || fromUserAccount._id,
        toAccount: toUserAccount.assignedAccountNumber || toUserAccount._id,
      });
    } else {
      emailSent = false;
    }
  } catch (mailError) {
    emailSent = false;
    console.error("Transaction email could not be sent:", mailError.message);
  }

  const updatedBalance = await fromUserAccount.getBalance();

  return res.status(200).json({
    message: "Transaction completed successfully",
    success: true,
    emailSent,
    balance: updatedBalance,
    transaction,
  });
}

async function createInitialFundsTransaction(req, res) {
  if (!req.user || (req.user.role !== "ADMIN" && req.user.role !== "EMPLOYEE")) {
    return res.status(403).json({
      message: "Forbidden: Only authorized bank staff can perform cash deposits",
      success: false,
    });
  }

  const { toAccount, amount, idempotencyKey, cashConfirmed, note } = req.body;
  if (!toAccount || amount === undefined || amount === null || !idempotencyKey) {
    return res.status(400).json({
      message: "Target user/account, deposit amount, and idempotencyKey are required",
      success: false,
    });
  }

  if (cashConfirmed !== true) {
    return res.status(400).json({
      message: "Employee confirmation that physical cash was received is required",
      success: false,
    });
  }

  const parsedAmount = Number(amount);
  if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
    return res.status(400).json({
      message: "Deposit amount must be a valid positive number",
      success: false,
    });
  }

  const toUserAccount = await accountModel.findNonSystemByIdentifier(toAccount);
  if (!toUserAccount) {
    return res.status(404).json({
      message: "Customer bank account not found",
      success: false,
    });
  }

  if (toUserAccount.status !== "ACTIVE") {
    return res.status(400).json({
      message: `Cannot deposit cash into an account with status ${toUserAccount.status}. Approve/activate the account first.`,
      success: false,
    });
  }

  const fromAccount =
    (await accountModel.findOne({ systemAccount: true, user: req.user._id })) ||
    (await accountModel.findOne({ systemAccount: true }));

  if (!fromAccount) {
    return res.status(500).json({
      message: "Bank system vault account is not initialized",
      success: false,
    });
  }

  const trimmedKey = String(idempotencyKey).trim();
  const existing = await transactionModel.findOne({ idempotencyKey: trimmedKey });
  if (existing) {
    return respondExistingTransaction(res, existing);
  }

  const session = await mongoose.startSession();
  let transaction;

  try {
    session.startTransaction();

    await accountModel.findOneAndUpdate(
      { _id: toUserAccount._id, status: "ACTIVE" },
      { $inc: { __v: 1 } },
      { session, new: true }
    );

    const targetUserId = toUserAccount.user || toUserAccount.accountNumber?._id;

    transaction = new transactionModel({
      fromAccount: fromAccount._id,
      toAccount: toUserAccount._id,
      amount: parsedAmount,
      idempotencyKey: trimmedKey,
      transactionId: generateReferenceId("DEP"),
      type: "DEPOSIT",
      initiatedBy: req.user._id,
      targetUser: targetUserId,
      cashConfirmed: true,
      note: note ? String(note).trim() : "Branch Counter Cash Deposit",
      status: "PENDING",
    });

    const debitledgerEntry = new legerModel({
      account: fromAccount._id,
      transaction: transaction._id,
      type: "DEBIT",
      amount: parsedAmount,
    });

    const creditedLedgerEntry = new legerModel({
      account: toUserAccount._id,
      transaction: transaction._id,
      type: "CREDIT",
      amount: parsedAmount,
    });

    await debitledgerEntry.save({ session });
    await creditedLedgerEntry.save({ session });
    transaction.status = "COMPLETED";
    await transaction.save({ session });

    await session.commitTransaction();
  } catch (error) {
    if (session.inTransaction()) {
      await session.abortTransaction();
    }

    if (error.code === 11000) {
      const dup = await transactionModel.findOne({ idempotencyKey: trimmedKey });
      if (dup) {
        return respondExistingTransaction(res, dup);
      }
    }

    await recordFailedTransaction({
      fromAccount: fromAccount._id,
      toAccount: toUserAccount._id,
      amount: parsedAmount,
      idempotencyKey: `${trimmedKey}-FAILED-${Date.now()}`,
      type: "DEPOSIT",
      initiatedBy: req.user._id,
      targetUser: toUserAccount.user || toUserAccount.accountNumber?._id,
      cashConfirmed: true,
      note: note ? String(note).trim() : "Branch Counter Cash Deposit",
      failureReason: error.message || "Deposit failed and rolled back",
    });

    return res.status(500).json({
      message: "Cash deposit failed and was rolled back",
      success: false,
    });
  } finally {
    await session.endSession();
  }

  try {
    if (toUserAccount.accountNumber?.email) {
      await sendTransactionEmail({
        to: toUserAccount.accountNumber.email,
        name: toUserAccount.accountNumber.name,
        amount: parsedAmount,
        fromAccount: "Branch Cash Counter",
        toAccount: toUserAccount.assignedAccountNumber || toUserAccount._id,
      });
    }
  } catch (mailError) {
    console.error("Deposit email could not be sent:", mailError.message);
  }

  const newBalance = await toUserAccount.getBalance();

  return res.status(201).json({
    message: "Cash deposit completed successfully",
    success: true,
    balance: newBalance,
    transaction,
  });
}

async function getMyTransactionsController(req, res) {
  try {
    const myAccount = await accountModel.findOne({
      $or: [{ user: req.user._id }, { accountNumber: req.user._id }],
      systemAccount: { $ne: true },
    });

    if (!myAccount) {
      return res.status(200).json({
        success: true,
        transactions: [],
      });
    }

    const transactions = await transactionModel
      .find({
        $or: [{ fromAccount: myAccount._id }, { toAccount: myAccount._id }],
      })
      .sort({ createdAt: -1 })
      .populate({
        path: "fromAccount",
        select: "assignedAccountNumber accountNumber branch systemAccount",
        populate: { path: "accountNumber", select: "name email" },
      })
      .populate({
        path: "toAccount",
        select: "assignedAccountNumber accountNumber branch systemAccount",
        populate: { path: "accountNumber", select: "name email" },
      })
      .populate("initiatedBy", "name role");

    const formatted = transactions.map((txn) => {
      const obj = txn.toObject();
      const isCredit =
        txn.toAccount && txn.toAccount._id.toString() === myAccount._id.toString();
      return {
        ...obj,
        direction: isCredit ? "CREDIT" : "DEBIT",
      };
    });

    return res.status(200).json({
      success: true,
      accountId: myAccount._id,
      transactions: formatted,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Failed to load transaction history",
      success: false,
    });
  }
}

module.exports = {
  createTransaction,
  createInitialFundsTransaction,
  getMyTransactionsController,
};
