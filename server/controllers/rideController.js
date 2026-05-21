const mongoose = require("mongoose");
const Ride = require("../models/Ride");
const User = require("../models/User");

// ─── Fare calculation ─────────────────────────────────────────────────────────
const FARE_RATES = {
  bike:     { base: 10,  perKm: 4  },
  auto:     { base: 20,  perKm: 6 },
  standard: { base: 30,  perKm: 8 },
  comfort:  { base: 50,  perKm: 12 },
  black:    { base: 80, perKm: 18 },
  parcel:   { base: 25,  perKm: 8 },
};

const PROMO_CODES = { WELCOME20: 0.2, FIRST10: 10, SAVE50: 50 };

const calcFare = (rideType, distance, promoCode) => {
  const rate         = FARE_RATES[rideType] || FARE_RATES.standard;
  const distanceFare = parseFloat((distance * rate.perKm).toFixed(0));
  let subtotal       = parseFloat((rate.base + distanceFare).toFixed(0));
  let promoDiscount  = 0;
  if (promoCode && PROMO_CODES[promoCode]) {
    promoDiscount = PROMO_CODES[promoCode];
    subtotal = promoDiscount < 1
      ? subtotal * (1 - promoDiscount)
      : Math.max(20, subtotal - promoDiscount);
    promoDiscount = Math.round(promoDiscount);
  }
  return { baseFare: rate.base, distanceFare, surgeMultiplier: 1, promoDiscount, total: parseFloat(subtotal.toFixed(0)) };
};

const haversine = (lat1, lon1, lat2, lon2) => {
  const R    = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a    = Math.sin(dLat / 2) ** 2 +
               Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

// ─── POST /api/rides ──────────────────────────────────────────────────────────
exports.createRide = async (req, res, next) => {
  try {
    const { pickup, destination, rideType, distance, duration, promoCode, payment } = req.body;
    
    // Validate emergency contact
    if (!req.user.emergencyContact || !req.user.emergencyContact.phone) {
      return res.status(400).json({ 
        success: false, 
        message: "An emergency contact must be set up before booking a ride." 
      });
    }

    const rType = rideType || "standard";
    const fare = calcFare(rType, distance || 0, promoCode);

    const isScheduled = !!req.body.scheduledAt;
    let assignedDriver;

    if (isScheduled) {
      // 1. Find Popa first (do NOT lock status to "In Ride" immediately for scheduled bookings)
      assignedDriver = await User.findOne({ role: "driver", name: { $regex: /Popa/i } });
      if (!assignedDriver) {
        assignedDriver = await User.findOne({ role: "driver", name: { $regex: /Libanshi/i } });
      }
    } else {
      // 1. Try Popa first (online + available)
      assignedDriver = await User.findOneAndUpdate(
        { role: "driver", isOnline: true, $or: [{ driverStatus: "available" }, { driverStatus: { $exists: false } }], name: { $regex: /Popa/i } },
        { driverStatus: "In Ride" },
        { new: true }
      );

      // 2. Try Libanshi (online + available)
      if (!assignedDriver) {
        assignedDriver = await User.findOneAndUpdate(
          { role: "driver", isOnline: true, $or: [{ driverStatus: "available" }, { driverStatus: { $exists: false } }], name: { $regex: /Libanshi/i } },
          { driverStatus: "In Ride" },
          { new: true }
        );
      }

      // 3. PERMANENT FALLBACK: If both drivers have stale "In Ride" status but ARE online,
      //    force-reset them and assign — this ensures booking NEVER fails while a driver is online.
      if (!assignedDriver) {
        assignedDriver = await User.findOneAndUpdate(
          { role: "driver", isOnline: true, name: { $regex: /Popa/i } },
          { driverStatus: "In Ride" },
          { new: true }
        );
      }
      if (!assignedDriver) {
        assignedDriver = await User.findOneAndUpdate(
          { role: "driver", isOnline: true, name: { $regex: /Libanshi/i } },
          { driverStatus: "In Ride" },
          { new: true }
        );
      }
    }

    if (!assignedDriver) {
      return res.status(404).json({ success: false, message: "No drivers are currently online. Please try again shortly." });
    }

    // 3. Establish connection between rider and assigned driver
    const ride = await Ride.create({
      rider: req.user._id,
      driver: assignedDriver._id,
      pickup,
      destination,
      rideType: rType,
      distance,
      duration,
      fare,
      promoCode: promoCode || null,
      status: isScheduled ? "scheduled" : "accepted",
      scheduledAt: req.body.scheduledAt || null,
      payment: { method: payment?.method || "cash", status: "pending" },
    });

    const io = req.app.get("io");
    if (io) {
      if (isScheduled) {
        // Just notify the assigned driver about their new scheduled ride
        io.to(`user_${assignedDriver._id}`).emit("notification", {
           title: "New Scheduled Ride 📅",
           message: `You have been assigned a scheduled VIP ride from ${pickup.address} to ${destination.address}. It will appear in your Scheduled Rides panel.`,
           type: "ride"
        });
      } else {
        // Emit live popup request to all drivers
        io.to("drivers").emit("newRideRequest", {
          rideId:      ride._id,
          pickup:      ride.pickup,
          destination: ride.destination,
          fare:        ride.fare,
          rideType:    ride.rideType,
        });
        // Notify the specific assigned driver
        io.to(`user_${assignedDriver._id}`).emit("rideAssigned", { ride });
      }
    }

    res.status(201).json({ success: true, ride, driver: assignedDriver });
  } catch (error) {
    next(error);
  }
};

// ─── GET /api/rides/history ───────────────────────────────────────────────────
exports.getRideHistory = async (req, res, next) => {
  try {
    const filter = req.user.role === "rider"
      ? { rider: req.user._id }
      : { driver: req.user._id };

    const rides = await Ride.find({ ...filter, status: "completed" })
      .sort({ createdAt: -1 })
      .limit(20)
      .populate("rider",  "name")
      .populate("driver", "name vehicle");

    res.status(200).json({ success: true, rides });
  } catch (error) {
    next(error);
  }
};

// ─── GET /api/rides/:id ───────────────────────────────────────────────────────
exports.getRide = async (req, res, next) => {
  try {
    const ride = await Ride.findById(req.params.id)
      .populate("rider",  "name phone rating")
      .populate("driver", "name phone rating vehicle location driverStatus totalRides _id");

    if (!ride) return res.status(404).json({ message: "Ride not found" });
    res.status(200).json({ success: true, ride });
  } catch (error) {
    next(error);
  }
};

// ─── GET /api/rides/scheduled/driver ──────────────────────────────────────────
exports.getScheduledRides = async (req, res, next) => {
  try {
    const rides = await Ride.find({
      driver: req.user._id,
      status: "scheduled",
    })
      .sort({ scheduledAt: 1 })
      .populate("rider", "name phone")
      .limit(10);
    res.status(200).json({ success: true, rides });
  } catch (error) {
    next(error);
  }
};

// ─── PUT /api/rides/:id/status ────────────────────────────────────────────────
exports.updateRideStatus = async (req, res, next) => {
  try {
    const { status } = req.body;
    const ride = await Ride.findById(req.params.id);

    if (!ride) return res.status(404).json({ message: "Ride not found" });

    if (status === "cancelled" && req.user.role === "driver" && ride.driver)
      return res.status(400).json({ message: "Driver cannot cancel an accepted ride" });

    if (status === "accepted" && req.user.role === "driver") {
      ride.driver = req.user._id;
      // Mark driver as In Ride and online
      await User.findByIdAndUpdate(req.user._id, { driverStatus: "In Ride", isOnline: true });
    }
    if (status === "inProgress" && ride.status !== "inProgress") ride.startedAt = new Date();

    if (status === "completed" && ride.status !== "completed") {
      ride.completedAt = new Date();

      // Free up the driver and update completed ride count
      if (ride.driver) {
        await User.findByIdAndUpdate(ride.driver, { 
          driverStatus: "available",
          $inc: { totalRides: 1 }
        });
      }

      // Wallet payment — debit rider, credit driver
      if (ride.payment?.method === "wallet") {
        try {
          const { settleRidePayment } = require("./walletController");
          // Use assigned driver if available, else null (debit rider only, no credit)
          await settleRidePayment(
            ride.rider,
            ride.driver || null,
            ride.fare?.total || 0,
            ride._id,
            null
          );
          ride.payment.status = "paid";
        } catch (walletErr) {
          return res.status(402).json({
            message: walletErr.message || "Wallet payment failed",
            code:    walletErr.code    || "PAYMENT_FAILED",
          });
        }
      } else if (ride.payment?.method === "card") {
        ride.payment.status = "paid";
      }
      // For cash, leave it as pending until the payCash flow is completed
    }

    // Free the driver when a ride is cancelled
    if (status === "cancelled" && ride.driver) {
      await User.findByIdAndUpdate(ride.driver, { driverStatus: "available" });
    }

    ride.status = status;
    await ride.save();

    const io = req.app.get("io");
    if (io) {
      io.to(`ride_${ride._id}`).emit("rideStatusUpdate", {
        rideId: ride._id, status: ride.status, driver: ride.driver,
      });
    }

    res.status(200).json({ success: true, ride });
  } catch (error) {
    next(error);
  }
};

// ─── DELETE /api/rides/:id ────────────────────────────────────────────────────
exports.cancelRide = async (req, res, next) => {
  try {
    const ride = await Ride.findById(req.params.id);

    if (!ride) return res.status(404).json({ message: "Ride not found" });
    if (ride.rider.toString() !== req.user._id.toString())
      return res.status(403).json({ message: "Not authorized" });
    if (["accepted", "inProgress"].includes(ride.status))
      return res.status(400).json({ message: "Cannot cancel an ongoing ride" });

    ride.status = "cancelled";
    await ride.save();

    const io = req.app.get("io");
    if (io) io.to(`ride_${ride._id}`).emit("rideStatusUpdate", { rideId: ride._id, status: "cancelled" });

    res.status(200).json({ success: true, ride });
  } catch (error) {
    next(error);
  }
};

// ─── POST /api/rides/estimate ─────────────────────────────────────────────────
exports.estimateRide = async (req, res, next) => {
  try {
    const { pickupCoords, destCoords, rideType, promoCode } = req.body;
    if (!pickupCoords?.lat || !pickupCoords?.lng || !destCoords?.lat || !destCoords?.lng)
      return res.status(400).json({ message: "Coordinates required" });

    const distance = haversine(pickupCoords.lat, pickupCoords.lng, destCoords.lat, destCoords.lng);
    const duration = Math.max(5, Math.round((distance / 50) * 60 * 1.5));
    const fare     = calcFare(rideType || "standard", distance, promoCode);

    res.status(200).json({ success: true, distance: Math.round(distance * 10) / 10, duration, fare });
  } catch (error) {
    next(error);
  }
};

// ─── GET /api/rides/drivers/nearby (legacy — kept for rideRoutes compat) ──────
exports.getNearbyDrivers = async (req, res, next) => {
  try {
    const { lat, lng, radius = 10 } = req.query;

    const query = { role: "driver" };
    if (lat && lng) {
      query.location = {
        $near: {
          $geometry: { type: "Point", coordinates: [parseFloat(lng), parseFloat(lat)] },
          $maxDistance: parseFloat(radius) * 1000,
        },
      };
    }

    const drivers = await User.find(query).select("name rating vehicle location isOnline");
    res.status(200).json({ success: true, drivers });
  } catch (error) {
    next(error);
  }
};

// ─── POST /api/rides/:id/rate — rider rates the driver ───────────────────────
exports.rateRide = async (req, res, next) => {
  try {
    const { rating, review } = req.body;
    const stars = parseInt(rating);

    if (!stars || stars < 1 || stars > 5)
      return res.status(400).json({ message: "Rating must be between 1 and 5" });

    const ride = await Ride.findById(req.params.id).populate("driver");
    if (!ride) return res.status(404).json({ message: "Ride not found" });
    if (ride.rider.toString() !== req.user._id.toString())
      return res.status(403).json({ message: "Only the rider can rate this ride" });
    if (ride.status !== "completed")
      return res.status(400).json({ message: "Can only rate completed rides" });
    if (ride.rating?.driverRating)
      return res.status(400).json({ message: "You have already rated this ride" });

    // Save rating on the ride
    ride.rating = { ...ride.rating, driverRating: stars, review: review || "" };
    await ride.save();

    // Update driver's average rating on User model
    if (ride.driver) {
      const driverId = ride.driver._id || ride.driver;
      const allRides = await Ride.find({
        driver: driverId,
        status: "completed",
        "rating.driverRating": { $exists: true, $ne: null },
      }).select("rating.driverRating");

      const avg = allRides.reduce((s, r) => s + r.rating.driverRating, 0) / allRides.length;
      await User.findByIdAndUpdate(driverId, { rating: Math.round(avg * 10) / 10 });
    }

    res.status(200).json({ success: true, message: "Rating submitted. Thank you!" });
  } catch (error) {
    next(error);
  }
};

// ─── POST /api/rides/:id/pay-cash — rider pays cash using dummy wallet ───────
exports.payCash = async (req, res, next) => {
  try {
    const ride = await Ride.findById(req.params.id);
    if (!ride) return res.status(404).json({ message: "Ride not found" });
    if (ride.rider.toString() !== req.user._id.toString())
      return res.status(403).json({ message: "Only the rider can pay for this ride" });
    if (ride.status !== "completed")
      return res.status(400).json({ message: "Cannot pay until ride is completed" });
    if (ride.payment.status === "Paid in Cash" || ride.payment.status === "paid")
      return res.status(400).json({ message: "Ride is already paid" });

    // Deduct dummy cash using the wallet controller
    const { settleRidePayment } = require("./walletController");
    try {
      await settleRidePayment(ride.rider, ride.driver || null, ride.fare?.total || 0, ride._id, null);
    } catch (err) {
      return res.status(402).json({ message: err.message || "Payment failed", code: err.code });
    }

    ride.payment.status = "Paid in Cash";
    await ride.save();

    const io = req.app.get("io");
    if (io) io.to(`ride_${ride._id}`).emit("rideStatusUpdate", { rideId: ride._id, status: ride.status, paymentStatus: "Paid in Cash" });

    res.status(200).json({ success: true, message: "Cash Payment Successful ✅", ride });
  } catch (error) {
    next(error);
  }
};

// ─── POST /api/rides/:id/pay-upi — rider pays via UPI ───────
exports.payUpi = async (req, res, next) => {
  try {
    const { transactionId } = req.body;
    const ride = await Ride.findById(req.params.id);
    if (!ride) return res.status(404).json({ message: "Ride not found" });
    if (ride.rider.toString() !== req.user._id.toString())
      return res.status(403).json({ message: "Only the rider can pay for this ride" });
    if (ride.status !== "completed")
      return res.status(400).json({ message: "Cannot pay until ride is completed" });
    if (ride.payment.status === "Paid Successfully via UPI ✅" || ride.payment.status === "paid" || ride.payment.status === "Paid in Cash")
      return res.status(400).json({ message: "Ride is already paid" });

    // Deduct via wallet controller custom upi logic
    const { settleUpiPayment } = require("./walletController");
    try {
      await settleUpiPayment(ride.rider, ride.driver || null, ride.fare?.total || 0, ride._id, transactionId);
    } catch (err) {
      return res.status(402).json({ message: err.message || "Payment failed", code: err.code });
    }

    ride.payment.status = "Paid Successfully via UPI ✅";
    ride.payment.transactionId = transactionId;
    await ride.save();

    const io = req.app.get("io");
    if (io) io.to(`ride_${ride._id}`).emit("rideStatusUpdate", { rideId: ride._id, status: ride.status, paymentStatus: "Paid Successfully via UPI ✅" });

    res.status(200).json({ success: true, message: "UPI Payment Successful ✅", ride });
  } catch (error) {
    next(error);
  }
};

// ─── PUT /api/rides/:id/cabin ──────────────────────────────────────────────────
exports.updateCabinPreferences = async (req, res, next) => {
  try {
    const { preferences } = req.body;
    const ride = await Ride.findById(req.params.id);
    if (!ride) return res.status(404).json({ message: "Ride not found" });

    // Validate that the request sender is the actual rider of the ride
    if (ride.rider.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: "You are not authorized to update preferences for this ride" });
    }

    ride.cabinPreferences = {
      temperature: preferences?.temperature ?? ride.cabinPreferences?.temperature ?? 22,
      protocol: preferences?.protocol ?? ride.cabinPreferences?.protocol ?? "polite",
      scent: preferences?.scent ?? ride.cabinPreferences?.scent ?? "none",
      musicMood: preferences?.musicMood ?? ride.cabinPreferences?.musicMood ?? "none",
    };

    await ride.save();

    const io = req.app.get("io");
    if (io) {
      io.to(`ride_${ride._id}`).emit("cabinPreferencesUpdated", {
        rideId: ride._id,
        preferences: ride.cabinPreferences,
      });
    }

    res.status(200).json({ success: true, cabinPreferences: ride.cabinPreferences });
  } catch (error) {
    next(error);
  }
};