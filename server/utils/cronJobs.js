const Ride = require("../models/Ride");
const Notification = require("../models/Notification");

const startCronJobs = (io) => {
  // Check every 1 minute
  setInterval(async () => {
    try {
      const now = new Date();
      // 15 minutes from now
      const targetTime = new Date(now.getTime() + 15 * 60000);
      
      // Find rides scheduled in the next 15 minutes that haven't sent a reminder yet
      const upcomingRides = await Ride.find({
        status: "scheduled",
        scheduledAt: { $lte: targetTime, $gte: now },
        reminderSent: { $ne: true }
      }).populate("driver rider");

      for (const ride of upcomingRides) {
        if (ride.driver) {
          // Notify Driver
          const driverNotif = await Notification.create({
            user: ride.driver._id,
            title: "Upcoming Scheduled Ride 🕒",
            message: `Your scheduled VIP ride at ${ride.pickup?.address} is starting in less than 15 minutes! Please prepare.`,
            type: "ride",
          });
          
          if (io) {
            io.to(`user_${ride.driver._id}`).emit("notification", driverNotif);
          }
        }

        if (ride.rider) {
          // Notify Rider
          const riderNotif = await Notification.create({
            user: ride.rider._id,
            title: "Your Ride is Almost Here 🚗",
            message: `Your scheduled VIP ride is in less than 15 minutes! Your driver is getting ready.`,
            type: "ride",
          });
          
          if (io) {
            io.to(`user_${ride.rider._id}`).emit("notification", riderNotif);
          }
        }

        ride.reminderSent = true;
        await ride.save();
        console.log(`[Cron] Sent 15-minute reminders for scheduled ride ${ride._id}`);
      }
    } catch (err) {
      console.error("[Cron] Error processing scheduled rides:", err.message);
    }
  }, 60000); // 1 minute
};

module.exports = { startCronJobs };
