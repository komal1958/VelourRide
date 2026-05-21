const mongoose = require("mongoose");
const Wallet = require("./models/Wallet");
const User = require("./models/User");
const Ride = require("./models/Ride");

mongoose.connect("mongodb+srv://danish0007:f1t7sE6j40090O7e@cluster0.cr9jacu.mongodb.net/?retryWrites=true&w=majority")
  .then(async () => {
    console.log("Connected");
    const wallets = await Wallet.find({});
    console.log("Wallets:", wallets);
    
    const users = await User.find({ role: "driver" }).select("name walletBalance");
    console.log("Drivers:", users);

    const rides = await Ride.find({ status: "completed" }).select("fare payment driver completedAt createdAt");
    console.log("Rides:");
    rides.forEach(r => console.log(r._id, r.payment.status, r.payment.method, r.fare.total));
    
    process.exit(0);
  });
