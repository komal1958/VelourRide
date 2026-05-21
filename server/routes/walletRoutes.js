const express = require("express");
const router  = express.Router();
const {
  getWallet,
  topUp,
  getTransactions,
  getSummary,
} = require("../controllers/walletController");
const { protect } = require("../middlewares/auth");

router.get("/",             protect, getWallet);        // balance + last 20
router.post("/topup",       protect, topUp);            // add money
router.get("/transactions", protect, getTransactions);  // paginated history
router.get("/summary",      protect, getSummary);       // totals + breakdown

module.exports = router;