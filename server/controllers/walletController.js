const mongoose = require("mongoose");
const Wallet      = require("../models/Wallet");
const Transaction = require("../models/Transaction");

// ─── Helper: get or create wallet ────────────────────────────────────────────
const getOrCreateWallet = async (userId, session) => {
  const opts = session ? { session } : {};
  let wallet = await Wallet.findOne({ user: userId }, null, opts);
  if (!wallet) {
    wallet = await Wallet.create([{ user: userId }], opts).then(r => r[0]);
    // Create welcome bonus transaction log!
    await Transaction.create([{
      wallet:       wallet._id,
      user:         userId,
      type:         "credit",
      amount:       wallet.balance,
      balanceAfter: wallet.balance,
      description:  "Welcome bonus!",
      category:     "bonus",
    }], opts);
  }
  return wallet;
};
exports.getOrCreateWallet = getOrCreateWallet;

// ─── GET /api/wallet ──────────────────────────────────────────────────────────
exports.getWallet = async (req, res, next) => {
  try {
    const wallet = await getOrCreateWallet(req.user._id);
    const transactions = await Transaction.find({ user: req.user._id })
      .sort({ createdAt: -1 })
      .limit(20)
      .populate("ride", "pickup destination rideType fare");

    res.status(200).json({
      success: true,
      wallet: { id: wallet._id, balance: wallet.balance, updatedAt: wallet.updatedAt },
      transactions,
    });
  } catch (err) { next(err); }
};

// ─── POST /api/wallet/topup ───────────────────────────────────────────────────
exports.topUp = async (req, res, next) => {
  try {
    const { amount } = req.body;
    const parsed = parseFloat(amount);
    if (!parsed || parsed <= 0 || parsed > 50000)
      return res.status(400).json({ message: "Amount must be between ₹1 and ₹50,000" });

    const wallet = await getOrCreateWallet(req.user._id);
    wallet.balance = parseFloat((wallet.balance + parsed).toFixed(2));
    await wallet.save();

    const txn = await Transaction.create({
      wallet:       wallet._id,
      user:         req.user._id,
      type:         "credit",
      amount:       parsed,
      balanceAfter: wallet.balance,
      description:  `Wallet top-up of ₹${parsed}`,
      category:     "top_up",
    });

    res.status(200).json({
      success: true,
      message: `₹${parsed} added to your wallet`,
      balance: wallet.balance,
      transaction: txn,
    });
  } catch (err) { next(err); }
};

// ─── GET /api/wallet/transactions — paginated, filterable ────────────────────
exports.getTransactions = async (req, res, next) => {
  try {
    const {
      page     = 1,
      limit    = 15,
      type,           // "credit" | "debit"
      category,       // "ride_payment" | "top_up" | etc.
      from,           // ISO date string
      to,             // ISO date string
    } = req.query;

    const pageNum  = Math.max(1, parseInt(page));
    const limitNum = Math.min(50, Math.max(1, parseInt(limit))); // cap at 50
    const skip     = (pageNum - 1) * limitNum;

    // Build filter
    const filter = { user: req.user._id };
    if (type     && ["credit","debit"].includes(type))     filter.type     = type;
    if (category && ["ride_payment","ride_earning","top_up","refund","bonus"].includes(category))
      filter.category = category;
    if (from || to) {
      filter.createdAt = {};
      if (from) filter.createdAt.$gte = new Date(from);
      if (to)   filter.createdAt.$lte = new Date(new Date(to).setHours(23, 59, 59, 999));
    }

    // Run count + data in parallel
    const [total, transactions] = await Promise.all([
      Transaction.countDocuments(filter),
      Transaction.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .populate("ride", "pickup destination rideType fare.total"),
    ]);

    const totalPages = Math.ceil(total / limitNum);

    res.status(200).json({
      success: true,
      transactions,
      pagination: {
        total,
        page:      pageNum,
        limit:     limitNum,
        totalPages,
        hasNext:   pageNum < totalPages,
        hasPrev:   pageNum > 1,
      },
    });
  } catch (err) { next(err); }
};

// ─── GET /api/wallet/summary — credit/debit totals + category breakdown ───────
exports.getSummary = async (req, res, next) => {
  try {
    const agg = await Transaction.aggregate([
      { $match: { user: req.user._id } },
      {
        $group: {
          _id:      "$type",
          total:    { $sum: "$amount" },
          count:    { $sum: 1 },
        },
      },
    ]);

    const categoryAgg = await Transaction.aggregate([
      { $match: { user: req.user._id } },
      {
        $group: {
          _id:   "$category",
          total: { $sum: "$amount" },
          count: { $sum: 1 },
        },
      },
    ]);

    const summary = { credit: { total: 0, count: 0 }, debit: { total: 0, count: 0 } };
    agg.forEach(r => { summary[r._id] = { total: r.total, count: r.count }; });

    res.status(200).json({
      success: true,
      summary,
      byCategory: categoryAgg.map(r => ({ category: r._id, total: r.total, count: r.count })),
    });
  } catch (err) { next(err); }
};
// session can be null (standalone MongoDB doesn't support transactions)
exports.settleRidePayment = async (riderId, driverId, amount, rideId, session) => {
  const fare = parseFloat((amount || 0).toFixed(2));

  // Get / create rider wallet
  const riderWallet = await getOrCreateWallet(riderId, session);

  if (riderWallet.balance < fare) {
    throw Object.assign(new Error("Insufficient wallet balance"), { code: "INSUFFICIENT_BALANCE" });
  }

  // Debit rider
  riderWallet.balance = parseFloat((riderWallet.balance - fare).toFixed(2));
  if (session) await riderWallet.save({ session });
  else         await riderWallet.save();

  // Record rider debit transaction
  const txns = [{
    wallet:       riderWallet._id,
    user:         riderId,
    type:         "debit",
    amount:       fare,
    balanceAfter: riderWallet.balance,
    description:  `Ride fare paid — ₹${fare}`,
    category:     "ride_payment",
    ride:         rideId,
  }];

  // Credit driver only if a real DB driver is assigned
  if (driverId) {
    const driverWallet = await getOrCreateWallet(driverId, session);
    driverWallet.balance = parseFloat((driverWallet.balance + fare).toFixed(2));
    if (session) await driverWallet.save({ session });
    else         await driverWallet.save();

    txns.push({
      wallet:       driverWallet._id,
      user:         driverId,
      type:         "credit",
      amount:       fare,
      balanceAfter: driverWallet.balance,
      description:  `Ride fare earned — ₹${fare}`,
      category:     "ride_earning",
      ride:         rideId,
    });
  }

  if (session) await Transaction.insertMany(txns, { session });
  else         await Transaction.insertMany(txns);

  return { riderBalance: riderWallet.balance };
};

exports.settleUpiPayment = async (riderId, driverId, amount, rideId, transactionId) => {
  const fare = parseFloat((amount || 0).toFixed(2));
  const txns = [];

  // Get or create rider wallet to satisfy the Transaction schema requirement
  const riderWallet = await getOrCreateWallet(riderId, null);

  // Log rider UPI payment (no balance deduction)
  txns.push({
    wallet: riderWallet._id, // External via UPI, but tied to rider wallet for logging
    user: riderId,
    type: "debit",
    amount: fare,
    balanceAfter: 0,
    description: `Paid via UPI (Txn: ${transactionId})`,
    category: "ride_payment",
    ride: rideId,
  });

  // Credit driver earnings
  if (driverId) {
    const driverWallet = await getOrCreateWallet(driverId, null);
    driverWallet.balance = parseFloat((driverWallet.balance + fare).toFixed(2));
    await driverWallet.save();

    txns.push({
      wallet: driverWallet._id,
      user: driverId,
      type: "credit",
      amount: fare,
      balanceAfter: driverWallet.balance,
      description: `Ride fare earned (UPI) — ₹${fare}`,
      category: "ride_earning",
      ride: rideId,
    });
  }

  await Transaction.insertMany(txns);
};