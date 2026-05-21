const mongoose = require("mongoose");
const Ride = require("./models/Ride");

mongoose.connect("mongodb+srv://velourride:velour1234@cluster0.cr9jacu.mongodb.net/velourride?retryWrites=true&w=majority&appName=Cluster0")
  .then(async () => {
    const rides = await Ride.find({ "rating.driverRating": { $exists: true } });
    console.log(rides.map(r => ({ id: r._id, driver: r.driver, rating: r.rating })));
    process.exit(0);
  });
