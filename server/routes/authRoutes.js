const express = require("express");
const router = express.Router();
const { register, login, getMe, updateGuardianSettings } = require("../controllers/authController");
const { protect } = require("../middlewares/auth");

router.post("/register", register);
router.post("/login", login);
router.get("/me", protect, getMe);
router.put("/guardian", protect, updateGuardianSettings);
router.post("/share-location", protect, (req, res) => {
  // Placeholder: In real implementation, integrate with SMS/push service.
  console.log(`Sharing rider location to emergency contact: ${req.user.emergencyContact?.name || 'N/A'} (${req.user.emergencyContact?.phone || 'N/A'})`);
  res.status(200).json({ success: true, message: "Location shared" });
});

module.exports = router;