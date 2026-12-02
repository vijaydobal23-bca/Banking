const mongoose = require("mongoose");

const transactionSchema = new mongoose.Schema({
  fromAccount: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Account",
    required: [true, "Transaction must be associated with a from account"],
    index: true,
  },

  toAccount: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Account",
    required: [true, "Transaction must be associated with a from account"],
    index: true,
  },

  status:{
    type:String,
    enum:{
      values : ["PENDING" , "COMPLETED" , "FAILED" , "REVERSED"],
      message:"Status can be either PENDING , COMPLETED , FAILED , REVERSED",
    },
    default:"PENDING",
  },
  amount :{
    type :Number,
    required: [true , "AMount is required for creating a transaction"],
    min : [0 , "Transaction amount cannot be negative"]
  },
  idempotencyKey:{
    type:String,
    required:[true , "Idempotency key is required for creating rransaction"],
    index:true,
    unique:true
  },
  transactionId:{
    type:String,
    unique:true,
    sparse:true,
    index:true
  },
  type:{
    type:String,
    enum:["TRANSFER", "DEPOSIT"],
    default:"TRANSFER",
    index:true
  },
  initiatedBy:{
    type:mongoose.Schema.Types.ObjectId,
    ref:"User",
    index:true
  },
  targetUser:{
    type:mongoose.Schema.Types.ObjectId,
    ref:"User",
    index:true
  },
  cashConfirmed:{
    type:Boolean,
    default:false
  },
  note:{
    type:String,
    trim:true,
    maxlength:200
  },
  failureReason:{
    type:String,
    trim:true
  }
},{
  timestamps :true
});

const transactionModel = mongoose.model("transaction" , transactionSchema);
module.exports = transactionModel;
