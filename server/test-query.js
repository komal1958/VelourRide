const mongoose = require('mongoose');
const User = require('./models/User');

mongoose.connect('mongodb://velourride:velour1234@ac-h2sm6q6-shard-00-00.cr9jacu.mongodb.net:27017,ac-h2sm6q6-shard-00-01.cr9jacu.mongodb.net:27017,ac-h2sm6q6-shard-00-02.cr9jacu.mongodb.net:27017/velourride?ssl=true&replicaSet=atlas-rmrl3y-shard-0&authSource=admin&retryWrites=true&w=majority&appName=Cluster0')
.then(async () => {
  const popa = await User.findOne({ name: { $regex: /Popa/i } }).lean();
  console.log('POPA:', popa);
  
  const lib = await User.findOne({ name: { $regex: /Libanshi/i } }).lean();
  console.log('LIBANSHI:', lib);

  process.exit(0);
});
