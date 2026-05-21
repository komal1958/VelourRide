const express = require("express");
const router = express.Router();
const { protect, restrictTo } = require("../middlewares/auth");
const {
  getStats,
  getUsers,
  updateUserRole,
  adjustWallet,
  getRides,
  approveVerification,
  rejectVerification,
} = require("../controllers/adminController");

// Secure all admin routes — only authenticated admins can pass
router.use(protect);
router.use(restrictTo("admin"));

// Statistics & Monitor
router.get("/stats", getStats);
router.get("/rides", getRides);

// Users Management
router.get("/users", getUsers);
router.put("/users/:id/role", updateUserRole);
router.post("/users/:id/wallet/adjust", adjustWallet);

// Verification Dashboard
router.put("/verification/:id/approve", approveVerification);
router.put("/verification/:id/reject", rejectVerification);

module.exports = router;
