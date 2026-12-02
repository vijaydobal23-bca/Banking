
const userModel = require("../model/user.model");
const jwt = require("jsonwebtoken");
const { sendRegistrationEmail } = require("../services/mail.service");


function issueAuthSession(res, user, statusCode, message, extra = {}) {
  user.password = undefined;

  const token = jwt.sign(
    { id: user._id, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: "7d" }
  );

  res.cookie("token", token, {
    httpOnly: true,
    sameSite: "strict",
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });

  return res.status(statusCode).json({
    message,
    success: true,
    user,
    ...extra,
  });
}

async function userRegisterController(req, res) {
  try {
    const { name, email, password } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({
        message: "Please provide all the required fields",
        success: false,
      });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const isUserExist = await userModel.findOne({ email: normalizedEmail });

    if (isUserExist) {
      return res.status(400).json({
        message: "User already exists",
        success: false,
      });
    }

    // Force USER role on public signup; never allow client role escalation.
    const user = await userModel.create({
      name: String(name).trim(),
      email: normalizedEmail,
      password,
      role: "USER",
    });

    let emailSent = true;
    try {
      await sendRegistrationEmail({ to: user.email, name: user.name });
    } catch (mailError) {
      emailSent = false;
      console.error("Registration email could not be sent:", mailError.message);
    }

    return issueAuthSession(res, user, 201, "User registered successfully", { emailSent });
  } catch (error) {
    if (error.name === "ValidationError") {
      const firstMsg = Object.values(error.errors)[0]?.message || "Invalid registration details";
      return res.status(400).json({
        message: firstMsg,
        success: false,
      });
    }
    return res.status(500).json({
      message: "Internal server error",
      success: false,
    });
  }
}

async function authenticateCredentials(req, res, { staffOnly = false } = {}) {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({
      message: "Please provide email and password",
      success: false,
    });
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const user = await userModel.findOne({ email: normalizedEmail }).select("+password");

  if (!user) {
    return res.status(404).json({
      message: "User not found",
      success: false,
    });
  }

  const isPasswordMatch = await user.comparePassword(password);

  if (!isPasswordMatch) {
    return res.status(401).json({
      message: "Invalid credentials",
      success: false,
    });
  }

  if (staffOnly && user.role !== "ADMIN" && user.role !== "EMPLOYEE") {
    return res.status(403).json({
      message: "Access denied. Authorized bank admin or employee credentials required.",
      success: false,
    });
  }

  return issueAuthSession(res, user, 200, "Login successful");
}

async function userLoginController(req, res) {
  try {
    return await authenticateCredentials(req, res, { staffOnly: false });
  } catch (error) {
    return res.status(500).json({
      message: "Internal server error",
      success: false,
    });
  }
}

async function adminLoginController(req, res) {
  try {
    return await authenticateCredentials(req, res, { staffOnly: true });
  } catch (error) {
    return res.status(500).json({
      message: "Internal server error",
      success: false,
    });
  }
}

async function getCurrentUserController(req, res) {
  return res.status(200).json({
    success: true,
    user: req.user,
  });
}


async function userLogoutController(req, res) {
  try {
    res.clearCookie("token", {
      httpOnly: true,
      sameSite: "strict",
    });

    return res.status(200).json({
      message: "Logout successful",
      success: true,
    });

  } catch (error) {
    return res.status(500).json({
      message: "Internal server error",
      success: false,
    });
  }
}




module.exports = {
  userRegisterController,
  userLoginController,
  adminLoginController,
  userLogoutController,
  getCurrentUserController,
};
