const mongoose = require("mongoose");
const accountSchema = new mongoose.Schema({
  accountNumber: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: [true, "Account number is required"],
    index: true,
  },
  status :{
    type: String,
    enum :{
      values:["ACTIVE" , "FROZEN","CLOSED"],
      message:"Status must be either ACTIVE, FROZEN, or CLOSED"
    }
  },
  currency: {
    type: String,
    required: [true, "Currency is required"],
  default: "INR",
}

},{timestamps:true});

accountSchema.index({user: 1  ,status:1 });


const accountModel = mongoose.model("Account" , accountSchema);
module.exports = accountModel;