const legerSchema = new mongoose.Schema({
  account: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "account",
    required: [true, "leger must be associate with an account"],
    immutable: true,
  },

  transaction: {
    type: mongoose.Schema.types.ObjectId,
    ref: "transaction",
    required: [true, "Leger must be associated with a transaciton"],
    index: true,
    immutable: true,
  },

  type: {
    type: String,
    enum: {
      values: ["CREDIT", "DEBIT"],
      message: "Type can be either CREDIT OR CEBIT",
    },
    required: [true, "LEger type is required"],
    immutable: true,
  },
});
