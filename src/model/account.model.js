const mongoose = require("mongoose");
const legerModel = require("./leger.schema");
const accountSchema = new mongoose.Schema(
  {
    accountNumber: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Account number is required"],
      index: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      index: true,
    },
    assignedAccountNumber: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
      index: true,
    },
    accountType: {
      type: String,
      enum: ["SAVINGS", "CURRENT"],
      default: "SAVINGS",
    },
    branch: {
      type: String,
      default: "Main Branch",
      trim: true,
    },
    ifscCode: {
      type: String,
      default: "NXBK0000101",
      trim: true,
    },
    status: {
      type: String,
      enum: {
        values: ["PENDING", "ACTIVE", "FROZEN", "CLOSED", "REJECTED"],
        message: "Status must be either PENDING, ACTIVE, FROZEN, CLOSED, or REJECTED",
      },
      default: "PENDING",
    },
    systemAccount: {
      type: Boolean,
      default: false,
      index: true,
    },
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    approvedAt: {
      type: Date,
    },
    rejectionReason: {
      type: String,
      trim: true,
    },
    currency: {
      type: String,
      required: [true, "Currency is required"],
      default: "INR",
    },
  },
  { timestamps: true },
);

accountSchema.pre("validate", function () {
  if (!this.user && this.accountNumber) {
    this.user = this.accountNumber;
  } else if (!this.accountNumber && this.user) {
    this.accountNumber = this.user;
  }
});

accountSchema.index({ user: 1, status: 1 });
accountSchema.methods.getBalance = async function (session = null) {
  const pipeline = [
    {
      $match: {
        account: this._id,
      },
    },
    {
      $group: {
        _id: null,
        totalDebit: {
          $sum: {
            $cond: [{ $eq: ["$type", "DEBIT"] }, "$amount", 0],
          },
        },

        totalCredit: {
          $sum: {
            $cond: [{ $eq: ["$type", "CREDIT"] }, "$amount", 0],
          },
        },
      },
    },
  ];

  const agg = legerModel.aggregate(pipeline);
  if (session) {
    agg.session(session);
  }
  const balanceData = await agg;

  if(balanceData.length === 0) {
    return 0;
  }

  return balanceData[0].totalCredit - balanceData[0].totalDebit;
}

accountSchema.statics.findNonSystemByIdentifier = async function (identifier) {
  const value = String(identifier || "").trim();
  if (!value) return null;

  const query = mongoose.Types.ObjectId.isValid(value)
    ? {
        systemAccount: { $ne: true },
        status: { $ne: "REJECTED" },
        $or: [{ _id: value }, { user: value }, { accountNumber: value }],
      }
    : {
        systemAccount: { $ne: true },
        status: { $ne: "REJECTED" },
        assignedAccountNumber: value,
      };

  return this.findOne(query)
    .populate("accountNumber", "name email role")
    .populate("approvedBy", "name role");
};

const accountModel = mongoose.model("Account", accountSchema);
module.exports = accountModel;
