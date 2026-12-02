const accountModel = require("../model/account.model");
const transactionModel = require("../model/transaction.model");
const legerModel = require("../model/leger.schema");
const sendTransactionEmail = require("../services/mail.service").sendTransactionEmail;
const mongoose = require("mongoose");

async function createTransaction(req, res) {
  const { fromAccount, toAccount, amount, idempotencyKey } = req.body;
  if (!fromAccount || !toAccount || !amount || !idempotencyKey) {
    return res.status(400).json({
      message: "From ,toAccount , amount and idempotancyKey are required",
    });
  }

  const fromUserAccount = await accountModel.findOne({
    _id: fromAccount,
  });

  const toUserAccount = await accountModel
    .findOne({
      _id: toAccount,
    })
    .populate("accountNumber");

  if (!fromUserAccount || !toUserAccount) {
    return res.status(400).json({
      message: "Invalid fromAccount or to Account",
    });
  }

  const isTransactionAlreadyExists = await transactionModel.findOne({
    idempotencyKey: idempotencyKey,
  });

  if (isTransactionAlreadyExists) {
    if (isTransactionAlreadyExists.status == "COMPLETED") {
      return res.status(200).json({
        message: "Transaction already processed",
        trasaction: isTransactionAlreadyExists,
      });
    }

    if (isTransactionAlreadyExists.status == "PENDING") {
      return res.status(200).json({
        message: "Trensaction is processing",
      });
    }

    if (isTransactionAlreadyExists.status == "FAILED") {
      return res.status(400).json({
        message: "Trensaction is failled",
      });
    }

    if (isTransactionAlreadyExists.status == "REVERSED") {
      return res.status(500).json({
        message: "Transaction is getting revert",
      });
    }
  }

  const balance = await fromUserAccount.getBalance();
  if(balance < amount) {
    return res.status(400).json({
      message: "Insufficient balance",
    });
  }

  // Proceed with transaction creation
  const session = await mongoose.startSession();
  session.startTransaction();
  const transaction = new transactionModel({
    fromAccount,
    toAccount,
    amount,
    idempotencyKey,
    status: "PENDING",
  });


  const debitledgerEntry = new legerModel({
    account: fromAccount,
    transaction: transaction._id,
    type: "DEBIT",
    amount: amount,
  });

  const creditedLedgerEntry = new legerModel({
    account: toAccount,
    transaction: transaction._id,
    type: "CREDIT",
    amount: amount,
  });

  await debitledgerEntry.save({ session });
  await creditedLedgerEntry.save({ session });
  transaction.status = "COMPLETED";
  await transaction.save({ session });
  await session.commitTransaction();
  await session.endSession();

  await sendTransactionEmail({
    to: toUserAccount.accountNumber?.email,
    name: toUserAccount.accountNumber?.name,
    amount: amount,
    fromAccount: fromAccount,
    toAccount: toAccount
  });


  return res.status(200).json({
    message: "Transaction completed successfully",
    transaction,
  });
}

module.exports = {
  createTransaction,
};
 