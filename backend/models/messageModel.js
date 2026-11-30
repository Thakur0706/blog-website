const mongoose = require("mongoose");

const messageSchema = new mongoose.Schema(
  {
    chatId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Chat",
      required: true,
      index: true, // Index for faster queries
    },
    sender: {
      type: String, // clerkId
      required: true,
      index: true,
    },
    content: {
      type: String,
      default: "",
    },
    // Optional: attached blog post
    sharedPost: {
      postId: { type: String, default: null },
      title: { type: String, default: null },
      slug: { type: String, default: null },
      img: { type: String, default: null },
      desc: { type: String, default: null },
    },
    readBy: [{ type: String }], // clerkIds of users who read it
  },
  { timestamps: true }
);

// Compound index for efficient chat message queries
messageSchema.index({ chatId: 1, createdAt: 1 });

// Index for unread message queries
messageSchema.index({ chatId: 1, readBy: 1 });

const messageModel = mongoose.model("Message", messageSchema);
module.exports = { messageModel };
