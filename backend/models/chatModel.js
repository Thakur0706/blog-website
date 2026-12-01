const mongoose = require("mongoose");

const chatSchema = new mongoose.Schema(
  {
    participants: [
      {
        type: String, // clerkId of each user
        required: true,
      },
    ],
    participantsKey: {
      type: String,
      unique: true,
      sparse: true,
    },
    lastMessage: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Message",
    },
    unreadCount: {
      type: Map,
      of: Number,
      default: {},
    },
  },
  { timestamps: true }
);

// Non-unique index for fast participant lookups
chatSchema.index({ participants: 1 });

// Pre-save hook to sort participants and build deterministic participantsKey (Mongoose 9 compatible: no next callback)
chatSchema.pre("save", function () {
  if (this.participants && this.participants.length > 0) {
    this.participants.sort();
    this.participantsKey = this.participants.join("_");
  }
});

const chatModel = mongoose.model("Chat", chatSchema);
module.exports = { chatModel };
