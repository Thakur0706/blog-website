const mongoose = require("mongoose");

const chatSchema = new mongoose.Schema(
  {
    participants: [
      {
        type: String, // clerkId of each user
        required: true,
      },
    ],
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

// Create a compound index to ensure unique chat between two users
// Sort participants to ensure consistent ordering
chatSchema.index({ participants: 1 }, { unique: true });

// Pre-save hook to sort participants for consistency
chatSchema.pre("save", function (next) {
  if (this.participants && this.participants.length === 2) {
    this.participants.sort();
  }
  next();
});

const chatModel = mongoose.model("Chat", chatSchema);
module.exports = { chatModel };
