const mongoose = require("mongoose");
const uriSRV = "mongodb+srv://velourride:velour1234@cluster0.cr9jacu.mongodb.net/velourride?retryWrites=true&w=majority&appName=Cluster0";
const uriStandard = "mongodb://velourride:velour1234@ac-h2sm6q6-shard-00-00.cr9jacu.mongodb.net:27017,ac-h2sm6q6-shard-00-01.cr9jacu.mongodb.net:27017,ac-h2sm6q6-shard-00-02.cr9jacu.mongodb.net:27017/velourride?ssl=true&replicaSet=atlas-rmrl3y-shard-0&authSource=admin&retryWrites=true&w=majority&appName=Cluster0";

async function test() {
  try {
    console.log("Trying Standard URI...");
    await mongoose.connect(uriStandard);
    console.log("Standard URI connected successfully!");
    await mongoose.disconnect();
  } catch (err) {
    console.error("Standard URI failed:", err.message);
  }

  try {
    console.log("Trying SRV URI...");
    await mongoose.connect(uriSRV);
    console.log("SRV URI connected successfully!");
    await mongoose.disconnect();
  } catch (err) {
    console.error("SRV URI failed:", err.message);
  }
}

test();
