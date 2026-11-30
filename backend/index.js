const express = require("express");
const app = express();
const dotenv = require("dotenv");
dotenv.config();
const { userRouter } = require("./routes/user.route");
const { postRouter } = require("./routes/post.route");
const { commentRouter } = require("./routes/comment.route");
const { chatRouter } = require("./routes/chat.route");
const { agoraRouter } = require("./routes/agora.route");
const { connectDb } = require("./lib/connectDb");
const { webhookRouter } = require("./routes/webhook.route");
const cors = require("cors");
const { clerkMiddleware, requireAuth, getAuth } = require("@clerk/express");
const http = require("http");
const { Server } = require("socket.io");
const { chatModel } = require("./models/chatModel");
const { messageModel } = require("./models/messageModel");

const port = process.env.PORT || 3000;

// Create HTTP server & attach socket.io
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: process.env.CLIENT_URL,
    methods: ["GET", "POST"],
  },
});

// Map clerkId -> socketId for online tracking
const onlineUsers = new Map();

io.on("connection", (socket) => {
  const userId = socket.handshake.auth.userId;
  if (userId) {
    onlineUsers.set(userId, socket.id);
    // User joins their personal room using clerkId for direct messaging
    socket.join(userId);
    io.emit("onlineUsers", Array.from(onlineUsers.keys()));
    console.log(`✓ User ${userId} connected with socket ${socket.id}`);
  }

  // User joins their personal room (for receiving messages)
  socket.on("joinRoom", (clerkId) => {
    socket.join(clerkId);
  });

  // User joins a specific chat room
  socket.on("joinChat", (chatId) => {
    socket.join(`chat:${chatId}`);
  });

  // User leaves a chat room
  socket.on("leaveChat", (chatId) => {
    socket.leave(`chat:${chatId}`);
  });

  // Send a new message (supports optional ack callback for optimistic UI reconciliation)
  socket.on("sendMessage", async (data, ack) => {
    try {
      const { chatId, sender, content, sharedPost } = data || {};

      if (!chatId || !sender) {
        const errPayload = { error: "Invalid message data" };
        socket.emit("messageError", errPayload);
        if (typeof ack === "function") ack({ ok: false, ...errPayload });
        return;
      }

      const chat = await chatModel.findById(chatId);
      if (!chat) {
        const errPayload = { error: "Chat not found" };
        socket.emit("messageError", errPayload);
        if (typeof ack === "function") ack({ ok: false, ...errPayload });
        return;
      }

      if (!chat.participants.includes(sender)) {
        const errPayload = { error: "Unauthorized" };
        socket.emit("messageError", errPayload);
        if (typeof ack === "function") ack({ ok: false, ...errPayload });
        return;
      }

      const message = new messageModel({
        chatId,
        sender,
        content: content || "",
        sharedPost: sharedPost || {},
        readBy: [sender],
      });
      await message.save();

      // Update lastMessage and increment unreadCount for other participants
      const otherParticipants = chat.participants.filter((p) => p !== sender);
      const unreadInc = {};
      otherParticipants.forEach((p) => {
        unreadInc[`unreadCount.${p}`] = 1;
      });

      await chatModel.findByIdAndUpdate(chatId, {
        $set: { lastMessage: message._id, updatedAt: new Date() },
        ...(Object.keys(unreadInc).length > 0 ? { $inc: unreadInc } : {}),
      });

      // Emit to everyone currently in the chat room
      io.to(`chat:${chatId}`).emit("newMessage", message);

      // Notify other participants' personal rooms for sidebar/navbar unread badges
      otherParticipants.forEach((p) => {
        io.to(p).emit("unreadUpdate", { chatId, senderId: sender, message });
      });

      if (typeof ack === "function") ack({ ok: true, message });
    } catch (error) {
      console.error("❌ sendMessage error:", error);
      const errPayload = { error: "Failed to send message" };
      socket.emit("messageError", errPayload);
      if (typeof ack === "function") ack({ ok: false, ...errPayload });
    }
  });

  // Typing indicator
  socket.on("typing", ({ chatId, userId: typingUserId, isTyping }) => {
    if (!chatId) return;
    socket.to(`chat:${chatId}`).emit("typing", { chatId, userId: typingUserId, isTyping });
  });

  // Mark messages as read
  socket.on("markRead", async ({ chatId, userId: readerId }) => {
    try {
      if (!chatId || !readerId) return;
      await messageModel.updateMany(
        { chatId, readBy: { $ne: readerId } },
        { $addToSet: { readBy: readerId } }
      );
      await chatModel.findByIdAndUpdate(chatId, {
        $set: { [`unreadCount.${readerId}`]: 0 },
      });
      io.to(`chat:${chatId}`).emit("messagesRead", { chatId, readerId });
      io.to(readerId).emit("unreadCleared", { chatId });
    } catch (error) {
      console.error("markRead error:", error);
    }
  });

  // ──── Agora Video Call Signaling ────

  // Initiate a call invitation with Agora channelName
  socket.on("callUser", ({ userToCall, channelName, chatId, from, callerName, callerImg }) => {
    console.log(`📞 Agora call invitation from ${from} to ${userToCall} (channel: ${channelName})`);
    const targetSocketId = onlineUsers.get(userToCall);

    if (targetSocketId) {
      io.to(targetSocketId).emit("callUser", {
        isCallInvitation: true,
        channelName,
        chatId,
        from,
        callerName,
        callerImg,
      });
      console.log(`✓ Call invitation sent to ${userToCall}`);
    } else {
      socket.emit("callFailed", { reason: "User is offline" });
      console.log(`✗ User ${userToCall} is offline`);
    }
  });

  // Answer a call invitation
  socket.on("answerCall", ({ to, channelName }) => {
    console.log(`✓ Call accepted for channel ${channelName}, notifying ${to}`);
    const targetSocketId = onlineUsers.get(to);

    if (targetSocketId) {
      io.to(targetSocketId).emit("callAccepted", { channelName, from: userId });
    }
  });

  // End / reject call
  socket.on("endCall", ({ to, channelName }) => {
    console.log(`📴 Call ended for channel ${channelName || "unknown"}, notifying ${to}`);
    const targetSocketId = onlineUsers.get(to);

    if (targetSocketId) {
      io.to(targetSocketId).emit("callEnded", { channelName, from: userId });
    }
  });

  socket.on("disconnect", () => {
    if (userId) {
      onlineUsers.delete(userId);
      io.emit("onlineUsers", Array.from(onlineUsers.keys()));
      console.log(`✗ User ${userId} disconnected`);
    }
  });
});

app.use(cors({
  origin: process.env.CLIENT_URL,
  credentials: true,
}));

app.use(clerkMiddleware());
app.use("/webhooks", webhookRouter);
app.use(express.json());

// Remove the manual duplicate CORS headers block since the cors() middleware handles it
app.use(function (req, res, next) {
  next();
});

app.use("/users", userRouter);
app.use("/posts", postRouter);
app.use("/comments", commentRouter);
app.use("/chats", chatRouter);
app.use("/api/agora", agoraRouter);

app.use((error, req, res, next) => {
  res.status(error.status || 500).json({
    message: error.message || "Something went wrong",
  });
});

server.listen(port, () => {
  connectDb();
  console.log(`Server listening on port ${port}`);
});