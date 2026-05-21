const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const cors = require("cors");
const dotenv = require("dotenv");
const connectDB = require("./config/db");
const errorHandler = require("./middlewares/errorHandler");

dotenv.config();

// Fix: If MONGO_URI is stuck as the placeholder from the terminal session, override it.
if (process.env.MONGO_URI && process.env.MONGO_URI.includes("<cluster-url>")) {
  process.env.MONGO_URI = "mongodb://velourride:velour1234@ac-h2sm6q6-shard-00-00.cr9jacu.mongodb.net:27017,ac-h2sm6q6-shard-00-01.cr9jacu.mongodb.net:27017,ac-h2sm6q6-shard-00-02.cr9jacu.mongodb.net:27017/velourride?ssl=true&replicaSet=atlas-rmrl3y-shard-0&authSource=admin&retryWrites=true&w=majority&appName=Cluster0";
}

const app = express();
const httpServer = http.createServer(app);

const io = new Server(httpServer, {
  cors: {
    origin: process.env.CLIENT_URL || "http://localhost:5173",
    methods: ["GET", "POST"],
  },
});

app.set("io", io);

app.use(cors({ origin: process.env.CLIENT_URL || "http://localhost:5173" }));
app.use(express.json());

app.use("/api/auth",    require("./routes/authRoutes"));
app.use("/api/rides",   require("./routes/rideRoutes"));
app.use("/api/drivers", require("./routes/driverRoutes"));
app.use("/api/wallet",  require("./routes/walletRoutes"));
app.use("/api/admin",   require("./routes/adminRoutes"));

app.get("/",            (req, res) => res.send("VelourRide server"));
app.get("/api/health",  (req, res) => res.json({ status: "ok" }));

io.on("connection", (socket) => {
  console.log("Socket connected:", socket.id);

  socket.on("driverOnline", (driverId) => {
    socket.join("drivers");
    socket.join(`user_${driverId}`);
    socket.driverId = driverId;
  });

  socket.on("joinUser", (userId) => {
    socket.join(`user_${userId}`);
  });

  socket.on("driverOffline", () => socket.leave("drivers"));

  socket.on("joinRide", (rideId) => {
    socket.join("ride_" + rideId);
    console.log("Joined ride room:", rideId);
  });

  socket.on("driverLocation", ({ rideId, lat, lng }) => {
    io.to("ride_" + rideId).emit("driverMoved", { lat, lng });
  });

  socket.on("acceptRide", ({ rideId, driverId }) => {
    io.to("ride_" + rideId).emit("rideAccepted", { rideId, driverId });
  });

  // ── Live chat — broadcast to everyone in the ride room ────────────────────
  socket.on("chatMessage", ({ rideId, message, senderName, senderRole }) => {
    io.to("ride_" + rideId).emit("chatMessage", {
      message,
      senderName,
      senderRole,
      timestamp: Date.now(),
    });
  });

  socket.on("disconnect", () => {
    console.log("Socket disconnected:", socket.id);
  });
});

app.use(errorHandler);

const PORT = 5002;

const { startCronJobs } = require("./utils/cronJobs");

connectDB()
  .then(async () => {
    console.log("✅ MongoDB connected successfully");

    // ── Startup cleanup: reset any drivers stuck with stale "In Ride" status ──
    // This prevents the "driver unavailable" error after a server restart or crash.
    try {
      const User = require("./models/User");
      const result = await User.updateMany(
        { role: "driver", driverStatus: "In Ride" },
        { $set: { driverStatus: "available" } }
      );
      if (result.modifiedCount > 0) {
        console.log(`♻️  Reset ${result.modifiedCount} driver(s) from "In Ride" → "available"`);
      }
    } catch (e) {
      console.warn("⚠️  Driver status cleanup failed (non-critical):", e.message);
    }

    httpServer.listen(PORT, () => {
      console.log(`🚀 VelourRide server running on http://localhost:${PORT}`);
      startCronJobs(io);
    });
  })
  .catch((err) => {
    console.error("❌ MongoDB connection FAILED:", err.message);
    process.exit(1);
  });