const jwt = require("jsonwebtoken");
const User = require("../models/User");

const signToken = (id) =>
  jwt.sign({ id }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRE,
  });

const sendTokenResponse = (user, statusCode, res) => {
  const token = signToken(user._id);
  res.status(statusCode).json({
    success: true,
    token,
    user: {
      id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      rating: user.rating,
      vehicle: user.vehicle,
      guardianPhone: user.guardianPhone || "",
      guardianShareActive: user.guardianShareActive || false,
      guardianShareMode: user.guardianShareMode || "night",
    },
  });
};

// POST /api/auth/register
exports.register = async (req, res, next) => {
  const mongoose = require('mongoose');
  const { users, hashPassword } = require('../utils/memoryDB');
  try {
    if (mongoose.connection.readyState !== 1) {
      const { name, email, password, role, phone, vehicle } = req.body;
      const userData = {
        _id: new mongoose.Types.ObjectId(),
        name,
        email,
        password: await hashPassword(password),
        role: role || "rider",
        phone,
        ...(role === "driver" && vehicle ? { vehicle } : {}),
      };
      users.push(userData);
      sendTokenResponse(userData, 201, res);
      return;
    }
    const { name, email, password, role, phone, vehicle } = req.body;
    const user = await User.create({
      name,
      email,
      password,
      role: role || "rider",
      phone,
      ...(role === "driver" && vehicle ? { vehicle } : {}),
    });
    sendTokenResponse(user, 201, res);
  } catch (error) {
    next(error);
  }
};

// POST /api/auth/login
exports.login = async (req, res, next) => {
  const mongoose = require('mongoose');
  const { users, verifyPassword } = require('../utils/memoryDB');
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: "Please provide email and password" });
    }

    if (mongoose.connection.readyState !== 1) {
      const user = users.find(u => u.email === email);
      if (!user || !(await verifyPassword(password, user.password))) {
        return res.status(401).json({ message: "Invalid email or password" });
      }
      sendTokenResponse(user, 200, res);
      return;
    }

    const user = await User.findOne({ email }).select("+password");

    if (!user || !(await user.comparePassword(password))) {
      return res.status(401).json({ message: "Invalid email or password" });
    }

    sendTokenResponse(user, 200, res);
  } catch (error) {
    next(error);
  }
};

// GET /api/auth/me
exports.getMe = async (req, res) => {
  res.status(200).json({ success: true, user: req.user });
};

// PUT /api/auth/guardian
exports.updateGuardianSettings = async (req, res, next) => {
  try {
    const { guardianPhone, guardianShareActive, guardianShareMode, emergencyContact } = req.body;
    const mongoose = require('mongoose');

    if (mongoose.connection.readyState !== 1) {
      const { users } = require('../utils/memoryDB');
      const userIndex = users.findIndex(u => u._id.toString() === req.user._id.toString());
      if (userIndex !== -1) {
        users[userIndex].guardianPhone = guardianPhone !== undefined ? guardianPhone : users[userIndex].guardianPhone;
        users[userIndex].guardianShareActive = guardianShareActive !== undefined ? guardianShareActive : users[userIndex].guardianShareActive;
        users[userIndex].guardianShareMode = guardianShareMode !== undefined ? guardianShareMode : users[userIndex].guardianShareMode;
        if (emergencyContact) {
          users[userIndex].emergencyContact = {
            name: emergencyContact.name || users[userIndex].emergencyContact?.name,
            phone: emergencyContact.phone || users[userIndex].emergencyContact?.phone,
          };
        }
        
        res.status(200).json({
          success: true,
          user: {
            id: users[userIndex]._id,
            name: users[userIndex].name,
            email: users[userIndex].email,
            role: users[userIndex].role,
            rating: users[userIndex].rating,
            vehicle: users[userIndex].vehicle,
            guardianPhone: users[userIndex].guardianPhone || "",
            guardianShareActive: users[userIndex].guardianShareActive || false,
            guardianShareMode: users[userIndex].guardianShareMode || "night",
            emergencyContact: users[userIndex].emergencyContact || { name: "", phone: "" },
          }
        });
        return;
      }
    }


    
    if (mongoose.connection.readyState !== 1) {
      const { users } = require('../utils/memoryDB');
      const userIndex = users.findIndex(u => u._id.toString() === req.user._id.toString());
      if (userIndex !== -1) {
        users[userIndex].guardianPhone = guardianPhone !== undefined ? guardianPhone : users[userIndex].guardianPhone;
        users[userIndex].guardianShareActive = guardianShareActive !== undefined ? guardianShareActive : users[userIndex].guardianShareActive;
        users[userIndex].guardianShareMode = guardianShareMode !== undefined ? guardianShareMode : users[userIndex].guardianShareMode;
        
        res.status(200).json({
          success: true,
          user: {
            id: users[userIndex]._id,
            name: users[userIndex].name,
            email: users[userIndex].email,
            role: users[userIndex].role,
            rating: users[userIndex].rating,
            vehicle: users[userIndex].vehicle,
            guardianPhone: users[userIndex].guardianPhone || "",
            guardianShareActive: users[userIndex].guardianShareActive || false,
            guardianShareMode: users[userIndex].guardianShareMode || "night",
          }
        });
        return;
      }
    }

    const user = await User.findById(req.user._id);
    if (!user) return res.status(404).json({ message: "User not found" });

    // Update emergency contact if provided
    if (emergencyContact) {
      user.emergencyContact = {
        name: emergencyContact.name || user.emergencyContact?.name,
        phone: emergencyContact.phone || user.emergencyContact?.phone,
      };
    }
    await user.save();

    res.status(200).json({
      success: true,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        rating: user.rating,
        vehicle: user.vehicle,
        guardianPhone: user.guardianPhone || "",
        guardianShareActive: user.guardianShareActive || false,
        guardianShareMode: user.guardianShareMode || "night",
        emergencyContact: user.emergencyContact || { name: "", phone: "" },
      }
    });
  } catch (error) {
    next(error);
  }
};