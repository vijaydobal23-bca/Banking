const mongoose = require("mongoose");
const legerModel = require("../models/leger.model");
const accountSchema = new mongoose.Schema(
  {
    accountNumber: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Account number is required"],
      index: true,
    },
    status: {
      type: String,
      enum: {
        values: ["ACTIVE", "FROZEN", "CLOSED"],
        message: "Status must be either ACTIVE, FROZEN, or CLOSED",
      },
    },
    currency: {
      type: String,
      required: [true, "Currency is required"],
      default: "INR",
    },
  },
  { timestamps: true },
);

accountSchema.index({ user: 1, status: 1 });
accountSchema.methods.getBalance = async function () {
  const balanceData = await legerModel.aggregate([
    {
      $match: {
        account: this._id,
      },
    },
    {
      $grpup: {
        _id: null,
        totalDebit: {
          $sum: {
            $where: {
              $cond: [{ $eq: ["$type", "DEBIT"] }, "$amount", 0],
            },
          },
        },

        totalCredit: {
          $sum: {
            $where: {
              $cond: [{ $eq: ["$type", "CREDIT"] }, "$amount", 0],
            },
          },
        },
      },
    },
  ]);

  if(balanceData.length === 0) {
    return 0;
  }

}

const accountModel = mongoose.model("Account", accountSchema);
accountModel.aggrigate;
module.exports = accountModel;
