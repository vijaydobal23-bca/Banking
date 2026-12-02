const mongoose = require("mongoose");

const legerSchema = new mongoose.Schema({
  account: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Account",
    required: [true, "leger must be associate with an account"],
    immutable: true,
  },

  transaction: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "transaction",
    required: [true, "Leger must be associated with a transaction"],
    index: true,
    immutable: true,
  },

  type: {
    type: String,
    enum: {
      values: ["CREDIT", "DEBIT"],
      message: "Type can be either CREDIT OR DEBIT",
    },
    required: [true, "Leger type is required"],
    immutable: true,
  },

  amount: {
    type: Number,
    required: [true, "Amount is required"],
    min: [0, "Amount cannot be negative"],
    immutable: true,
  },
}, { timestamps: true });

function preventLeggerModification(){
  throw new Error("Legger entries are immutable");
}
legerSchema.pre("findOneAndUpdate" , preventLeggerModification);
legerSchema.pre("updateOne" , preventLeggerModification);
legerSchema.pre("deleteOne" , preventLeggerModification);
legerSchema.pre("remove" , preventLeggerModification);
legerSchema.pre("deleteMany" , preventLeggerModification);
legerSchema.pre("findOneAndDelete" , preventLeggerModification);
legerSchema.pre("findOneAndReplace" , preventLeggerModification);

const legerModel = mongoose.model("leger" , legerSchema);
module.exports = legerModel;