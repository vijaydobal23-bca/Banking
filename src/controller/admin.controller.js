const crypto = require("crypto");
const mongoose = require("mongoose");
const userModel = require("../model/user.model");
const accountModel = require("../model/account.model");
const transactionModel = require("../model/transaction.model");

async function generateUniqueAccountNumber() {
  for (let i = 0; i < 10; i++) {
    const suffix = crypto.randomInt(10000000, 99999999);
    const candidate = `NXBK${suffix}`;
    const exists = await accountModel.exists({ assignedAccountNumber: candidate });
    if (!exists) return candidate;
  }
  return `NXBK${Date.now()}`;
}

async function getDashboardStatsController(req, res) {
  try {
    const [
      totalUsers,
      totalAccounts,
      pendingRequests,
      activeAccounts,
      depositAgg,
      successfulTransactions,
      failedTransactions,
      recentTransactions,
    ] = await Promise.all([
      userModel.countDocuments({ role: "USER" }),
      accountModel.countDocuments({
        systemAccount: { $ne: true },
        status: { $ne: "REJECTED" },
      }),
      accountModel.countDocuments({
        systemAccount: { $ne: true },
        status: "PENDING",
      }),
      accountModel.countDocuments({
        systemAccount: { $ne: true },
        status: "ACTIVE",
      }),
      transactionModel.aggregate([
        { $match: { type: "DEPOSIT", status: "COMPLETED" } },
        {
          $group: {
            _id: null,
            totalAmount: { $sum: "$amount" },
            count: { $sum: 1 },
          },
        },
      ]),
      transactionModel.countDocuments({ status: "COMPLETED" }),
      transactionModel.countDocuments({ status: "FAILED" }),
      transactionModel
        .find()
        .sort({ createdAt: -1 })
        .limit(10)
        .populate({
          path: "fromAccount",
          select: "assignedAccountNumber accountNumber systemAccount",
          populate: { path: "accountNumber", select: "name email" },
        })
        .populate({
          path: "toAccount",
          select: "assignedAccountNumber accountNumber systemAccount",
          populate: { path: "accountNumber", select: "name email" },
        })
        .populate("initiatedBy", "name email role")
        .populate("targetUser", "name email"),
    ]);

    return res.status(200).json({
      success: true,
      stats: {
        totalUsers,
        totalAccounts,
        pendingRequests,
        activeAccounts,
        totalDepositsCount: depositAgg[0]?.count || 0,
        totalDepositsAmount: depositAgg[0]?.totalAmount || 0,
        successfulTransactions,
        failedTransactions,
      },
      recentTransactions,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Failed to load admin statistics",
      success: false,
    });
  }
}

async function searchUsersController(req, res) {
  try {
    const q = String(req.query.q || "").trim();
    const statusFilter = String(req.query.status || "").trim().toUpperCase();

    let matchedUserIds = null;

    if (q) {
      const orConditions = [
        { name: { $regex: q, $options: "i" } },
        { email: { $regex: q, $options: "i" } },
      ];
      if (mongoose.Types.ObjectId.isValid(q)) {
        orConditions.push({ _id: q });
      }

      const directUsers = await userModel
        .find({ role: "USER", $or: orConditions })
        .select("_id");

      const accountOr = [{ assignedAccountNumber: { $regex: q, $options: "i" } }];
      if (mongoose.Types.ObjectId.isValid(q)) {
        accountOr.push({ _id: q });
      }
      const matchedAccounts = await accountModel
        .find({ systemAccount: { $ne: true }, $or: accountOr })
        .select("user accountNumber");

      const idSet = new Set([
        ...directUsers.map((u) => u._id.toString()),
        ...matchedAccounts
          .map((a) => (a.user || a.accountNumber)?.toString())
          .filter(Boolean),
      ]);
      matchedUserIds = Array.from(idSet);
    }

    const userFilter = { role: "USER" };
    if (matchedUserIds !== null) {
      userFilter._id = { $in: matchedUserIds };
    }

    const users = await userModel
      .find(userFilter)
      .select("-password")
      .sort({ createdAt: -1 });

    const userIds = users.map((u) => u._id);
    const accounts = await accountModel
      .find({
        systemAccount: { $ne: true },
        $or: [{ user: { $in: userIds } }, { accountNumber: { $in: userIds } }],
      })
      .populate("approvedBy", "name role");

    const accountMap = new Map();
    for (const acc of accounts) {
      const uid = (acc.user || acc.accountNumber).toString();
      const existing = accountMap.get(uid);
      if (!existing || existing.status === "REJECTED") {
        accountMap.set(uid, acc);
      }
    }

    const records = [];
    for (const user of users) {
      const acc = accountMap.get(user._id.toString()) || null;
      if (statusFilter) {
        if (statusFilter === "NO_ACCOUNT" && acc) continue;
        if (statusFilter !== "NO_ACCOUNT" && (!acc || acc.status !== statusFilter)) {
          continue;
        }
      }
      const balance = acc && acc.status === "ACTIVE" ? await acc.getBalance() : 0;
      records.push({
        user,
        account: acc,
        balance,
      });
    }

    return res.status(200).json({
      success: true,
      users: records,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Failed to search users",
      success: false,
    });
  }
}

async function getUserDetailsController(req, res) {
  try {
    const identifier = String(req.params.id || "").trim();
    if (!identifier) {
      return res.status(400).json({ message: "Search ID is required", success: false });
    }

    let account = await accountModel.findNonSystemByIdentifier(identifier);
    let user = null;

    if (account && account.accountNumber) {
      user = await userModel.findById(account.accountNumber._id).select("-password");
    } else if (mongoose.Types.ObjectId.isValid(identifier)) {
      user = await userModel.findById(identifier).select("-password");
    }

    if (!user) {
      return res.status(404).json({
        message: "No customer found for that User ID, Account ID, or Account Number",
        success: false,
      });
    }

    if (!account) {
      account = await accountModel
        .findOne({
          $or: [{ user: user._id }, { accountNumber: user._id }],
          systemAccount: { $ne: true },
        })
        .populate("approvedBy", "name role");
    }

    const balance =
      account && account.status === "ACTIVE" ? await account.getBalance() : 0;

    return res.status(200).json({
      success: true,
      user,
      account,
      balance,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Failed to fetch customer details",
      success: false,
    });
  }
}

async function createAccountForUserController(req, res) {
  try {
    const { userId, assignedAccountNumber, accountType, branch, ifscCode } = req.body;
    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({
        message: "Valid customer User ID is required",
        success: false,
      });
    }

    const customer = await userModel.findById(userId).select("-password");
    if (!customer || customer.role !== "USER") {
      return res.status(404).json({
        message: "Customer user not found",
        success: false,
      });
    }

    const existing = await accountModel.findOne({
      $or: [{ user: customer._id }, { accountNumber: customer._id }],
      systemAccount: { $ne: true },
    });

    if (existing && existing.status !== "REJECTED") {
      return res.status(400).json({
        message:
          existing.status === "PENDING"
            ? "Customer already has a pending request. Approve that request instead."
            : "Customer already has an existing bank account.",
        success: false,
      });
    }

    const finalAccountNo = assignedAccountNumber
      ? String(assignedAccountNumber).trim().toUpperCase()
      : await generateUniqueAccountNumber();

    const duplicateNo = await accountModel.exists({
      assignedAccountNumber: finalAccountNo,
    });
    if (duplicateNo) {
      return res.status(400).json({
        message: "Account number already assigned to another account",
        success: false,
      });
    }

    const payload = {
      accountNumber: customer._id,
      user: customer._id,
      assignedAccountNumber: finalAccountNo,
      accountType: accountType === "CURRENT" ? "CURRENT" : "SAVINGS",
      branch: String(branch || "Main Branch").trim(),
      ifscCode: String(ifscCode || "NXBK0000101").trim().toUpperCase(),
      status: "ACTIVE",
      approvedBy: req.user._id,
      approvedAt: new Date(),
      rejectionReason: undefined,
    };

    let account;
    if (existing && existing.status === "REJECTED") {
      Object.assign(existing, payload);
      account = await existing.save();
    } else {
      account = await accountModel.create(payload);
    }

    return res.status(201).json({
      message: "Bank account created and activated with ₹0 initial balance",
      success: true,
      account,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Failed to create customer bank account",
      success: false,
    });
  }
}

async function approveAccountRequestController(req, res) {
  try {
    const { accountId } = req.params;
    const { action, assignedAccountNumber, accountType, branch, ifscCode, rejectionReason } =
      req.body;

    if (!mongoose.Types.ObjectId.isValid(accountId)) {
      return res.status(400).json({ message: "Invalid account ID", success: false });
    }

    const account = await accountModel.findOne({
      _id: accountId,
      systemAccount: { $ne: true },
    });

    if (!account) {
      return res.status(404).json({ message: "Account not found", success: false });
    }

    if (action === "REJECT") {
      account.status = "REJECTED";
      account.rejectionReason = String(rejectionReason || "Rejected by bank officer").trim();
      account.approvedBy = req.user._id;
      account.approvedAt = new Date();
      await account.save();

      return res.status(200).json({
        message: "Account request rejected",
        success: true,
        account,
      });
    }

    const finalAccountNo = assignedAccountNumber
      ? String(assignedAccountNumber).trim().toUpperCase()
      : account.assignedAccountNumber || (await generateUniqueAccountNumber());

    const conflict = await accountModel.findOne({
      assignedAccountNumber: finalAccountNo,
      _id: { $ne: account._id },
    });
    if (conflict) {
      return res.status(400).json({
        message: "That account number is already assigned to another account",
        success: false,
      });
    }

    account.assignedAccountNumber = finalAccountNo;
    if (accountType === "SAVINGS" || accountType === "CURRENT") {
      account.accountType = accountType;
    }
    if (branch) account.branch = String(branch).trim();
    if (ifscCode) account.ifscCode = String(ifscCode).trim().toUpperCase();
    account.status = "ACTIVE";
    account.approvedBy = req.user._id;
    account.approvedAt = new Date();
    account.rejectionReason = undefined;
    await account.save();

    return res.status(200).json({
      message: "Bank account approved and activated",
      success: true,
      account,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Failed to approve account",
      success: false,
    });
  }
}

async function updateAccountStatusController(req, res) {
  try {
    const { accountId } = req.params;
    const { status } = req.body;
    const allowed = ["ACTIVE", "FROZEN", "CLOSED"];
    if (!allowed.includes(status)) {
      return res.status(400).json({
        message: "Status must be ACTIVE, FROZEN, or CLOSED",
        success: false,
      });
    }

    const account = await accountModel.findOne({
      _id: accountId,
      systemAccount: { $ne: true },
    });
    if (!account) {
      return res.status(404).json({ message: "Account not found", success: false });
    }

    account.status = status;
    await account.save();

    return res.status(200).json({
      message: `Account status updated to ${status}`,
      success: true,
      account,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Failed to update account status",
      success: false,
    });
  }
}

async function getAllTransactionsController(req, res) {
  try {
    const { status, type, q } = req.query;
    const filter = {};
    if (status && ["PENDING", "COMPLETED", "FAILED", "REVERSED"].includes(status)) {
      filter.status = status;
    }
    if (type && ["TRANSFER", "DEPOSIT"].includes(type)) {
      filter.type = type;
    }

    const transactions = await transactionModel
      .find(filter)
      .sort({ createdAt: -1 })
      .limit(200)
      .populate({
        path: "fromAccount",
        select: "assignedAccountNumber accountNumber systemAccount",
        populate: { path: "accountNumber", select: "name email" },
      })
      .populate({
        path: "toAccount",
        select: "assignedAccountNumber accountNumber systemAccount",
        populate: { path: "accountNumber", select: "name email" },
      })
      .populate("initiatedBy", "name email role")
      .populate("targetUser", "name email");

    const search = String(q || "").trim().toLowerCase();
    const filtered = search
      ? transactions.filter((t) => {
          const haystack = [
            t.transactionId,
            t.idempotencyKey,
            t.fromAccount?.assignedAccountNumber,
            t.fromAccount?.accountNumber?.name,
            t.toAccount?.assignedAccountNumber,
            t.toAccount?.accountNumber?.name,
            t.initiatedBy?.name,
            t.failureReason,
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          return haystack.includes(search);
        })
      : transactions;

    return res.status(200).json({
      success: true,
      transactions: filtered,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Failed to fetch transactions",
      success: false,
    });
  }
}

module.exports = {
  getDashboardStatsController,
  searchUsersController,
  getUserDetailsController,
  createAccountForUserController,
  approveAccountRequestController,
  updateAccountStatusController,
  getAllTransactionsController,
};
