const mongoose = require("mongoose");

const connectDb = async () => {
  try {
    mongoose.connection.on("connected", async () => {
      console.log("Connected to MongoDB");
      // Drop legacy multikey unique index on participants if present
      try {
        await mongoose.connection.collection("chats").dropIndex("participants_1");
        console.log("Dropped legacy unique index participants_1 on chats");
      } catch {
        // Index does not exist or already non-unique — safe to ignore
      }
    });

    const url = process.env.MONGO_URL.endsWith("/")
      ? `${process.env.MONGO_URL}blog`
      : `${process.env.MONGO_URL}/blog`;
    await mongoose.connect(url);
  } catch (error) {
    console.error("MongoDB connection error:", error);
  }
};

module.exports = { connectDb };