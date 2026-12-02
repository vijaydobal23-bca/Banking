const express = require("express");
const path = require("path");
const dotenv = require("dotenv");
const cookieParser = require("cookie-parser");

const authRoutes = require("./routes/auth.routes");
const accountRoutes = require("./routes/account.routes");
const transactionRoutes = require("./routes/transaction.routes");
const adminRoutes = require("./routes/admin.routes");

dotenv.config();
const app = express();
const publicDir = path.resolve(__dirname, "../public");

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

app.use("/api/auth", authRoutes);
app.use("/api/accounts", accountRoutes);
app.use("/api/transactions", transactionRoutes);
app.use("/api/admin", adminRoutes);

app.get("/api/health", (req, res) => {
  res.status(200).json({
    message: "Server is healthy",
    success: true,
  });
});

app.get("/", (req, res) => {
  if (req.headers.accept && req.headers.accept.includes("text/html")) {
    return res.sendFile(path.join(publicDir, "index.html"));
  }
  return res.status(200).json({
    message: "The response is this",
    success: true,
  });
});

app.get(["/login", "/register", "/dashboard", "/send-money", "/history", "/account"], (req, res) => {
  return res.sendFile(path.join(publicDir, "index.html"));
});

app.get(
  [
    "/admin",
    "/admin-login",
    "/admin/overview",
    "/admin/users",
    "/admin/approvals",
    "/admin/deposit",
    "/admin/transactions",
    "/admin/failed",
  ],
  (req, res) => {
    return res.sendFile(path.join(publicDir, "admin.html"));
  }
);

app.use(express.static(publicDir));

module.exports = app;
