const mongoose = require("mongoose");
const dotenv = require("dotenv");
const path = require("path");

dotenv.config({ path: path.join(__dirname, ".env") });

const User = require("./models/User");
const Wallet = require("./models/Wallet");
const Transaction = require("./models/Transaction");

async function seed() {
  try {
    console.log("Connecting to MongoDB...");
    await mongoose.connect(process.env.MONGO_URI);
    console.log("✅ Connected successfully!");

    // 1. Seed or update the Admin account
    const adminEmail = "admin123@gmail.com";
    let admin = await User.findOne({ email: adminEmail });

    if (!admin) {
      console.log(`Creating Admin account: ${adminEmail}...`);
      admin = await User.create({
        name: "Boss Admin",
        email: adminEmail,
        password: "admin123", // Hashes automatically via userSchema pre-save hook
        role: "admin",
        phone: "+91 9999988888",
      });
      console.log("✅ Admin account created successfully!");
    } else {
      console.log(`Admin account ${adminEmail} already exists. Ensuring admin role...`);
      admin.role = "admin";
      await admin.save();
      console.log("✅ Admin status verified!");
    }

    // 2. Fund all existing users without wallets
    const users = await User.find({});
    console.log(`\nVerifying wallets for ${users.length} users...`);

    let walletsSeeded = 0;
    for (const user of users) {
      // Find wallet
      let wallet = await Wallet.findOne({ user: user._id });
      if (!wallet) {
        console.log(`Creating & funding wallet with ₹5,000 for user: ${user.name} (${user.role})...`);
        
        // Create wallet with ₹5,000
        wallet = await Wallet.create({
          user: user._id,
          balance: 5000,
        });

        // Create transaction log
        await Transaction.create({
          wallet: wallet._id,
          user: user._id,
          type: "credit",
          amount: 5000,
          balanceAfter: 5000,
          description: "Welcome bonus!",
          category: "bonus",
        });

        walletsSeeded++;
      } else {
        console.log(`User ${user.name} already has a wallet. Balance: ₹${wallet.balance}`);
      }
    }

    console.log(`\n🎉 Seeding completed successfully!`);
    console.log(`- Admin account verified: ${adminEmail}`);
    console.log(`- Retroactive wallets created: ${walletsSeeded}`);
    process.exit(0);
  } catch (err) {
    console.error("❌ Seeding failed:", err);
    process.exit(1);
  }
}

seed();
