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

async function createInitialFundsTransaction(req ,res){
  const { toAccount, amount,idempotencyKey } = req.body;
  if (!toAccount || !amount || !idempotencyKey) {
    return res.status(400).json({
      message: "toAccount , amount and idempotancyKey are required",
    });
  }

  const toUserAccount = await accountModel.findOne({
    _id: toAccount,
  }); 

  if(!toUserAccount) {
    return res.status(400).json({
      message: "Invalid to Account",
    });
  }

  const fromAccount = await accountModel.findOne({
    systemAccount: true,
    user:req.user._id
  })

  if(!fromAccount) {
    return res.status(400).json({
      message: "System account not found for the user",
    });
  }

  const session = await mongoose.startSession();
  session.startTransaction();
  const transaction = new transactionModel({
    fromAccount: fromAccount._id,
    toAccount,
    amount,
    idempotencyKey,
    status: "PENDING",
  });

  const debitledgerEntry = new legerModel({
    account: fromAccount._id,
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

  transaction.status = "COMPLETED";
  
  await session.commitTransaction();
  await session.endSession();
} 

module.exports = {
  createTransaction,
  create
};
 