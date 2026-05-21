const mongoose = require("mongoose");
const Ride = require("./models/Ride");

mongoose.connect("mongodb+srv://velourride:velour1234@cluster0.cr9jacu.mongodb.net/velourride?retryWrites=true&w=majority&appName=Cluster0")
  .then(async () => {
    const driverId = "6a0bf910e20ac911b0df2bd0";
    const rides = await Ride.find({
      driver: driverId,
      status: "completed",
      $or: [{ "payment.status": "paid" }, { "payment.method": "cash" }]
    }).select("fare completedAt createdAt distance");
    
    console.log("Rides count:", rides.length);
    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    
    const bucket = rides.filter((ride) => new Date(ride.completedAt || ride.createdAt) >= startOfDay);
    console.log("Bucket length:", bucket.length);
    console.log("Daily total:", bucket.reduce((sum, ride) => sum + (ride.fare?.total || 0), 0));
    process.exit(0);
  });
