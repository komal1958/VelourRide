const express = require("express");
const router  = express.Router();
const {
  createRide,
  getRide,
  updateRideStatus,
  getRideHistory,
  getNearbyDrivers,
  estimateRide,
  cancelRide,
  rateRide,
  payCash,
  payUpi,
  getScheduledRides,
  updateCabinPreferences,
} = require("../controllers/rideController");
const { protect, restrictTo } = require("../middlewares/auth");

router.post("/estimate", estimateRide);   // no auth — used on booking screen

router.use(protect);                      // all routes below require login

router.get("/scheduled/driver",  restrictTo("driver"), getScheduledRides);
router.post("/",                 restrictTo("rider"), createRide);
router.get("/history",           getRideHistory);
router.get("/drivers/nearby",    getNearbyDrivers);
router.get("/:id",               getRide);
router.put("/:id/status",        updateRideStatus);
router.put("/:id/cabin",         restrictTo("rider"), updateCabinPreferences);
router.post("/:id/pay-cash",     restrictTo("rider"), payCash);
router.post("/:id/pay-upi",      restrictTo("rider"), payUpi);
router.post("/:id/rate",         restrictTo("rider"), rateRide);
router.delete("/:id",            restrictTo("rider"), cancelRide);

module.exports = router;