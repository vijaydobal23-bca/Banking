const accountModel = require("../model/account.model");
const transactionModel = require("../model/transaction.model");

async function createTransaction(req, res) {
  const { fromAccount, toAccount, amount, idempotencyKey } = req.body;
  if (!fromAccount || !toAccount || !amount || !idempotencyKey) {
    return res.status(400).json({
      message: "From ,toAccount , amount and idempotancyKey are required",
    });
  }

  const formUserAccount = await accountModel.findOne({
    _id: fromAccount,
  });

  const toUserAccount = await accountModel.findOne({
    _id: toAccount,
  });

  if (!formUserAccount || !toUserAccount) {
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
}

module.exports = {
  createTransaction,
};
 