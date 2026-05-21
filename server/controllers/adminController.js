const User = require("../models/User");
const Ride = require("../models/Ride");
const Wallet = require("../models/Wallet");
const Transaction = require("../models/Transaction");
const { getOrCreateWallet } = require("./walletController");

// GET /api/admin/stats
exports.getStats = async (req, res, next) => {
  try {
    const totalRiders = await User.countDocuments({ role: "rider" });
    const totalDrivers = await User.countDocuments({ role: "driver" });
    const totalCompletedRides = await Ride.countDocuments({ status: "completed" });
    const pendingVerifications = await User.countDocuments({ role: "driver", "verification.status": "pending" });

    // Aggregate total earnings from completed rides
    const earningsAgg = await Ride.aggregate([
      { $match: { status: "completed" } },
      { $group: { _id: null, total: { $sum: "$fare.total" } } }
    ]);
    const totalEarnings = earningsAgg[0]?.total || 0;

    res.status(200).json({
      success: true,
      stats: {
        totalRiders,
        totalDrivers,
        totalCompletedRides,
        pendingVerifications,
        totalEarnings
      }
    });
  } catch (err) {
    next(err);
  }
};

// GET /api/admin/users
exports.getUsers = async (req, res, next) => {
  try {
    const users = await User.find({}).sort({ createdAt: -1 });
    
    // Fetch wallet balances for all users to display in admin dashboard
    const wallets = await Wallet.find({});
    const walletMap = new Map(wallets.map(w => [w.user.toString(), w.balance]));

    const usersWithBalance = users.map(u => ({
      id: u._id,
      name: u.name,
      email: u.email,
      role: u.role,
      phone: u.phone,
      rating: u.rating,
      verification: u.verification,
      walletBalance: walletMap.get(u._id.toString()) ?? 0,
      createdAt: u.createdAt
    }));

    res.status(200).json({
      success: true,
      users: usersWithBalance
    });
  } catch (err) {
    next(err);
  }
};

// PUT /api/admin/users/:id/role
exports.updateUserRole = async (req, res, next) => {
  try {
    const { role } = req.body;
    if (!["rider", "driver", "admin"].includes(role)) {
      return res.status(400).json({ message: "Invalid role value" });
    }

    const user = await User.findByIdAndUpdate(req.params.id, { role }, { new: true });
    if (!user) return res.status(404).json({ message: "User not found" });

    res.status(200).json({ success: true, user });
  } catch (err) {
    next(err);
  }
};

// POST /api/admin/users/:id/wallet/adjust
exports.adjustWallet = async (req, res, next) => {
  try {
    const { amount, description, type } = req.body;
    const parsedAmount = parseFloat(amount);
    
    if (!parsedAmount || parsedAmount <= 0) {
      return res.status(400).json({ message: "Amount must be a positive number" });
    }
    if (!description || description.trim() === "") {
      return res.status(400).json({ message: "Description is required" });
    }
    if (!["credit", "debit"].includes(type)) {
      return res.status(400).json({ message: "Type must be credit or debit" });
    }

    const wallet = await getOrCreateWallet(req.params.id);
    if (type === "debit" && wallet.balance < parsedAmount) {
      return res.status(400).json({ message: "Insufficient wallet balance for this debit" });
    }

    wallet.balance = type === "credit" 
      ? parseFloat((wallet.balance + parsedAmount).toFixed(2))
      : parseFloat((wallet.balance - parsedAmount).toFixed(2));
    
    await wallet.save();

    const txn = await Transaction.create({
      wallet: wallet._id,
      user: req.params.id,
      type,
      amount: parsedAmount,
      balanceAfter: wallet.balance,
      description: description.trim(),
      category: type === "credit" ? "bonus" : "withdrawal"
    });

    res.status(200).json({
      success: true,
      balance: wallet.balance,
      transaction: txn
    });
  } catch (err) {
    next(err);
  }
};

// GET /api/admin/rides
exports.getRides = async (req, res, next) => {
  try {
    const rides = await Ride.find({})
      .populate("driver", "name email phone")
      .populate("rider", "name email phone")
      .sort({ createdAt: -1 })
      .limit(50);

    res.status(200).json({ success: true, rides });
  } catch (err) {
    next(err);
  }
};

// PUT /api/admin/verification/:id/approve
exports.approveVerification = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: "Driver not found" });

    user.verification.status = "approved";
    user.verification.reviewedAt = new Date();
    user.verification.rejectionReason = "";
    await user.save();

    // Trigger dynamic socket notification to the driver if possible
    const io = req.app.get("io");
    if (io) {
      io.to(`user_${user._id}`).emit("notification", {
        title: "Account Approved 🌟",
        message: "Your Velour Driver documents have been approved. You are ready to go online!",
        type: "system"
      });
      io.to(`user_${user._id}`).emit("verificationUpdate", { status: "approved" });
    }

    res.status(200).json({ success: true, message: "Driver successfully verified!" });
  } catch (err) {
    next(err);
  }
};

// PUT /api/admin/verification/:id/reject
exports.rejectVerification = async (req, res, next) => {
  try {
    const { reason } = req.body;
    if (!reason || reason.trim() === "") {
      return res.status(400).json({ message: "Reason for rejection is required" });
    }

    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: "Driver not found" });

    user.verification.status = "rejected";
    user.verification.reviewedAt = new Date();
    user.verification.rejectionReason = reason;
    await user.save();

    const io = req.app.get("io");
    if (io) {
      io.to(`user_${user._id}`).emit("notification", {
        title: "Verification Rejected ⚠️",
        message: `Your driver documents were rejected. Reason: ${reason}`,
        type: "system"
      });
      io.to(`user_${user._id}`).emit("verificationUpdate", { status: "rejected", reason });
    }

    res.status(200).json({ success: true, message: "Driver verification rejected" });
  } catch (err) {
    next(err);
  }
};
