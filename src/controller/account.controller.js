const accountModel = require("../model/account.model");

async function createAccountController(req, res) {
  try {
    const user = req.user;

    if (user.role !== "USER") {
      return res.status(403).json({
        message: "Use the admin console to provision accounts for users",
        success: false,
      });
    }

    const existingAccount = await accountModel.findOne({
      $or: [{ user: user._id }, { accountNumber: user._id }],
      systemAccount: { $ne: true },
    });

    if (existingAccount && existingAccount.status !== "REJECTED") {
      return res.status(400).json({
        message:
          existingAccount.status === "PENDING"
            ? "Your account-opening request is already pending bank approval"
            : "You already have a bank account",
        success: false,
        account: existingAccount,
      });
    }

    const accountType =
      req.body?.accountType === "CURRENT" ? "CURRENT" : "SAVINGS";
    const branch = String(req.body?.branch || "Main Branch").trim();

    let acount;
    if (existingAccount && existingAccount.status === "REJECTED") {
      existingAccount.status = "PENDING";
      existingAccount.accountType = accountType;
      existingAccount.branch = branch;
      existingAccount.rejectionReason = undefined;
      acount = await existingAccount.save();
    } else {
      acount = await accountModel.create({
        accountNumber: user._id,
        user: user._id,
        accountType,
        branch,
        status: "PENDING",
      });
    }

    return res.status(201).json({
      message: "Account-opening request submitted for bank approval",
      success: true,
      account: acount,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Failed to submit account-opening request",
      success: false,
    });
  }
}

async function getMyAccountController(req, res) {
  try {
    const account = await accountModel
      .findOne({
        $or: [{ user: req.user._id }, { accountNumber: req.user._id }],
        systemAccount: { $ne: true },
      })
      .populate("approvedBy", "name role");

    if (!account) {
      return res.status(200).json({
        success: true,
        account: null,
        balance: 0,
      });
    }

    const balance =
      account.status === "ACTIVE" ? await account.getBalance() : 0;

    return res.status(200).json({
      success: true,
      account,
      balance,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Failed to load account details",
      success: false,
    });
  }
}

async function lookupRecipientController(req, res) {
  try {
    const { identifier } = req.params;
    const recipientAccount = await accountModel.findNonSystemByIdentifier(identifier);

    if (!recipientAccount) {
      return res.status(404).json({
        message: "No active recipient account found for that User ID, Account ID, or Account Number",
        success: false,
      });
    }

    if (recipientAccount.status !== "ACTIVE") {
      return res.status(400).json({
        message: `Recipient account is currently ${recipientAccount.status} and cannot receive transfers`,
        success: false,
      });
    }

    const ownerId =
      recipientAccount.user?.toString() ||
      recipientAccount.accountNumber?._id?.toString();

    if (ownerId === req.user._id.toString()) {
      return res.status(400).json({
        message: "You cannot transfer money to your own account",
        success: false,
      });
    }

    return res.status(200).json({
      success: true,
      recipient: {
        accountId: recipientAccount._id,
        userId: ownerId,
        accountNo: recipientAccount.assignedAccountNumber || String(recipientAccount._id),
        name: recipientAccount.accountNumber?.name || "Account Holder",
        accountType: recipientAccount.accountType,
        branch: recipientAccount.branch,
        ifscCode: recipientAccount.ifscCode,
        status: recipientAccount.status,
      },
    });
  } catch (error) {
    return res.status(500).json({
      message: "Failed to verify recipient",
      success: false,
    });
  }
}

module.exports = {
  createAccountController,
  getMyAccountController,
  lookupRecipientController,
};
