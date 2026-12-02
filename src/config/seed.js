const userModel = require("../model/user.model");
const accountModel = require("../model/account.model");

async function seedInitialSetup() {
  const adminEmail = process.env.ADMIN_EMAIL || "admin@nexusbank.com";
  const adminPassword = process.env.ADMIN_PASSWORD || "Admin@123456";
  const employeeEmail = process.env.EMPLOYEE_EMAIL || "teller@nexusbank.com";
  const employeePassword = process.env.EMPLOYEE_PASSWORD || "Employee@123";

  let adminUser = await userModel.findOne({ role: "ADMIN" });
  if (!adminUser) {
    adminUser = await userModel.findOne({ email: adminEmail });
    if (adminUser) {
      adminUser.role = "ADMIN";
      await adminUser.save();
    } else {
      adminUser = await userModel.create({
        name: "Bank Administrator",
        email: adminEmail,
        password: adminPassword,
        role: "ADMIN",
      });
    }
  }

  const existingEmployee = await userModel.findOne({ role: "EMPLOYEE" });
  if (!existingEmployee) {
    const byEmail = await userModel.findOne({ email: employeeEmail });
    if (byEmail) {
      byEmail.role = "EMPLOYEE";
      await byEmail.save();
    } else {
      await userModel.create({
        name: "Branch Teller Officer",
        email: employeeEmail,
        password: employeePassword,
        role: "EMPLOYEE",
      });
    }
  }

  const systemAccount = await accountModel.findOne({ systemAccount: true });
  if (!systemAccount) {
    await accountModel.create({
      accountNumber: adminUser._id,
      user: adminUser._id,
      assignedAccountNumber: "NXBK-VAULT-0001",
      accountType: "CURRENT",
      branch: "Central Treasury Vault",
      ifscCode: "NXBK0000001",
      status: "ACTIVE",
      systemAccount: true,
      approvedBy: adminUser._id,
      approvedAt: new Date(),
    });
  }
}

module.exports = seedInitialSetup;
