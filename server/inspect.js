const mongoose = require("mongoose");
const dotenv = require("dotenv");
const path = require("path");

dotenv.config({ path: path.join(__dirname, ".env") });

const Wallet = require("./models/Wallet");
const User = require("./models/User");
const Transaction = require("./models/Transaction");

mongoose.connect(process.env.MONGO_URI)
  .then(async () => {
    console.log("Connected to MongoDB successfully!");
    
    const users = await User.find({});
    console.log(`Found ${users.length} users:`);
    users.forEach(u => {
      console.log(`- ${u.name} (${u.role}): id=${u._id}, email=${u.email}, walletBalance=${u.walletBalance}`);
    });

    const wallets = await Wallet.find({});
    console.log(`\nFound ${wallets.length} wallets:`);
    wallets.forEach(w => {
      console.log(`- Wallet: id=${w._id}, user=${w.user}, balance=₹${w.balance}`);
    });

    const txns = await Transaction.find({});
    console.log(`\nFound ${txns.length} transactions:`);
    txns.forEach(t => {
      console.log(`- Txn: type=${t.type}, amount=₹${t.amount}, user=${t.user}, category=${t.category}, desc="${t.description}"`);
    });

    process.exit(0);
  })
  .catch(err => {
    console.error("Connection failed:", err);
    process.exit(1);
  });
