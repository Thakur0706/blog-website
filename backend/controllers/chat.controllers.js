const { chatModel } = require("../models/chatModel");
const { messageModel } = require("../models/messageModel");
const { userModel } = require("../models/userModel");
const { clerkClient } = require("@clerk/express");

// Get all chats for the current user
const getChats = async (req, res, next) => {
  try {
    const { userId } = req.auth();
    if (!userId) return res.status(401).json({ message: "Unauthorized" });

    const chats = await chatModel
      .find({ participants: userId })
      .populate("lastMessage")
      .sort({ updatedAt: -1 });

    // Enrich each chat with the other participant's info from DB
    const enriched = await Promise.all(
      chats.map(async (chat) => {
        const otherParticipantId = chat.participants.find((p) => p !== userId);
        let otherUser = null;
        try {
          const dbUser = await userModel.findOne({ clerkId: otherParticipantId });
          if (dbUser) {
            otherUser = {
              clerkId: dbUser.clerkId,
              username: dbUser.username,
              img: dbUser.img || null,
            };
          } else {
            // Fallback: If user is not in our DB (e.g. webhook issue/delay), fetch from Clerk
            const clerkUser = await clerkClient.users.getUser(otherParticipantId);
            if (clerkUser) {
              const username = clerkUser.username ||
                (clerkUser.firstName ? `${clerkUser.firstName} ${clerkUser.lastName || ''}`.trim() : null) ||
                (clerkUser.emailAddresses && clerkUser.emailAddresses[0]?.emailAddress) ||
                "Unknown";
              otherUser = {
                clerkId: clerkUser.id,
                username: username,
                img: clerkUser.imageUrl || null,
              };
            }
          }
        } catch (e) {
          // ignore
          console.error("Error fetching other participant:", e);
        }
        return {
          _id: chat._id,
          participants: chat.participants,
          otherUser,
          lastMessage: chat.lastMessage,
          unreadCount: chat.unreadCount?.get(userId) || 0,
          updatedAt: chat.updatedAt,
        };
      })
    );

    res.status(200).json(enriched);
  } catch (error) {
    next(error);
  }
};

// Get or create a chat with another user
const getOrCreateChat = async (req, res, next) => {
  try {
    const { userId } = req.auth();
    if (!userId) return res.status(401).json({ message: "Unauthorized" });

    const { targetUserId } = req.body;
    if (!targetUserId) return res.status(400).json({ message: "targetUserId required" });

    // Prevent chatting with yourself
    if (userId === targetUserId) {
      return res.status(400).json({ message: "Cannot create chat with yourself" });
    }

    // Sort participants to ensure consistent ordering
    const sortedParticipants = [userId, targetUserId].sort();
    const participantsKey = sortedParticipants.join("_");

    // Check if chat already exists
    let chat = await chatModel.findOne({
      $or: [
        { participantsKey },
        { participants: { $all: sortedParticipants, $size: 2 } },
      ],
    });

    if (!chat) {
      // Create new chat with sorted participants (Clerk IDs)
      chat = new chatModel({
        participants: sortedParticipants,
        participantsKey,
        unreadCount: { [userId]: 0, [targetUserId]: 0 },
      });
      await chat.save();
      console.log(`✓ Created new chat between ${userId} and ${targetUserId}`);
    } else {
      console.log(`✓ Found existing chat: ${chat._id}`);
    }

    // Populate/enrich otherUser profile so the client can open the chat immediately
    let otherUser = null;
    try {
      const dbUser = await userModel.findOne({ clerkId: targetUserId });
      if (dbUser) {
        otherUser = {
          clerkId: dbUser.clerkId,
          username: dbUser.username,
          img: dbUser.img || null,
        };
      } else {
        const clerkUser = await clerkClient.users.getUser(targetUserId);
        if (clerkUser) {
          const username =
            clerkUser.username ||
            (clerkUser.firstName
              ? `${clerkUser.firstName} ${clerkUser.lastName || ""}`.trim()
              : null) ||
            clerkUser.emailAddresses?.[0]?.emailAddress ||
            "Unknown";
          otherUser = {
            clerkId: clerkUser.id,
            username,
            img: clerkUser.imageUrl || null,
          };
        }
      }
    } catch (e) {
      console.error("Error enriching targetUser in getOrCreateChat:", e);
    }

    const populatedChat = {
      _id: chat._id,
      participants: chat.participants,
      otherUser,
      lastMessage: chat.lastMessage || null,
      unreadCount: chat.unreadCount?.get(userId) || 0,
      updatedAt: chat.updatedAt,
    };

    res.status(200).json(populatedChat);
  } catch (error) {
    // Handle duplicate key error
    if (error.code === 11000) {
      // Duplicate chat - fetch and return existing
      const sortedParticipants = [req.auth().userId, req.body.targetUserId].sort();
      const existingChat = await chatModel.findOne({
        participants: { $all: sortedParticipants, $size: 2 },
      });
      if (existingChat) {
        return res.status(200).json(existingChat);
      }
    }
    next(error);
  }
};

// Get messages for a chat (with pagination)
const getMessages = async (req, res, next) => {
  try {
    const { userId } = req.auth();
    if (!userId) return res.status(401).json({ message: "Unauthorized" });

    const { chatId } = req.params;
    const { limit = 100, before } = req.query; // before = timestamp for pagination

    const chat = await chatModel.findById(chatId);
    if (!chat) return res.status(404).json({ message: "Chat not found" });
    if (!chat.participants.includes(userId))
      return res.status(403).json({ message: "Forbidden" });

    // Build query
    const query = { chatId };
    if (before) {
      query.createdAt = { $lt: new Date(before) };
    }

    const messages = await messageModel
      .find(query)
      .sort({ createdAt: -1 }) // Newest first for pagination
      .limit(parseInt(limit))
      .lean();

    // Reverse to get chronological order
    messages.reverse();

    // Mark all messages as read by this user (async, don't await)
    messageModel.updateMany(
      { chatId, readBy: { $ne: userId } },
      { $addToSet: { readBy: userId } }
    ).exec();

    // Reset unread count for this user (async, don't await)
    chatModel.findByIdAndUpdate(chatId, {
      $set: { [`unreadCount.${userId}`]: 0 },
    }).exec();

    res.status(200).json({
      messages,
      hasMore: messages.length === parseInt(limit),
      nextCursor: messages.length > 0 ? messages[0].createdAt : null,
    });
  } catch (error) {
    next(error);
  }
};

// Escape special regex characters to prevent MongoDB $regex errors
const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Search users by username
// Falls back to Clerk API so ALL users are searchable even if webhook sync failed
const searchUsers = async (req, res, next) => {
  try {
    const { userId } = req.auth();
    if (!userId) return res.status(401).json({ message: "Unauthorized" });

    const rawQuery = typeof req.query.query === "string" ? req.query.query.trim() : "";
    if (!rawQuery) return res.status(200).json([]);

    const safePattern = escapeRegex(rawQuery);

    // 1. Search our MongoDB first
    const dbUsers = await userModel
      .find({
        username: { $regex: safePattern, $options: "i" },
        clerkId: { $ne: userId },
      })
      .limit(10)
      .select("clerkId username img");

    // 2. Also search Clerk directly so users who missed the webhook are found
    let clerkResults = [];
    try {
      const clerkResponse = await clerkClient.users.getUserList({
        query: rawQuery,
        limit: 20,
      });

      const dbClerkIds = new Set(dbUsers.map((u) => u.clerkId));
      const clerkFiltered = (clerkResponse.data || []).filter(
        (cu) => cu.id !== userId && !dbClerkIds.has(cu.id)
      );

      // Auto-sync any Clerk users that are missing from MongoDB
      for (const cu of clerkFiltered) {
        const username =
          cu.username ||
          (cu.firstName
            ? `${cu.firstName} ${cu.lastName || ""}`.trim()
            : null) ||
          cu.emailAddresses?.[0]?.emailAddress ||
          "user_" + cu.id.slice(-6);
        const email =
          cu.emailAddresses?.[0]?.emailAddress || `${cu.id}@placeholder.local`;
        const img = cu.imageUrl || null;

        try {
          const synced = await userModel.findOneAndUpdate(
            { clerkId: cu.id },
            {
              $setOnInsert: {
                clerkId: cu.id,
                username,
                email,
                img,
              },
            },
            { upsert: true, new: true, setDefaultsOnInsert: true }
          );
          clerkResults.push({
            clerkId: synced.clerkId,
            username: synced.username,
            img: synced.img,
          });
        } catch (syncErr) {
          // Handle race condition or username/email unique constraint collision
          let existing = await userModel
            .findOne({ clerkId: cu.id })
            .select("clerkId username img");

          if (!existing && syncErr.code === 11000) {
            try {
              existing = await userModel.findOneAndUpdate(
                { clerkId: cu.id },
                {
                  $setOnInsert: {
                    clerkId: cu.id,
                    username: `${username}_${cu.id.slice(-6)}`,
                    email: `${cu.id}@placeholder.local`,
                    img,
                  },
                },
                { upsert: true, new: true, setDefaultsOnInsert: true }
              );
            } catch {
              // Still return Clerk profile so the user remains searchable
              existing = { clerkId: cu.id, username, img };
            }
          }

          if (existing) {
            clerkResults.push({
              clerkId: existing.clerkId,
              username: existing.username,
              img: existing.img,
            });
          }
        }
      }
    } catch (clerkErr) {
      // Clerk API unavailable or rate-limited — fall back to DB results only
      console.error("Clerk user search fallback error:", clerkErr.message);
    }

    // 3. Merge & deduplicate results
    const merged = [
      ...dbUsers.map((u) => ({
        clerkId: u.clerkId,
        username: u.username,
        img: u.img,
      })),
      ...clerkResults,
    ].slice(0, 10);

    res.status(200).json(merged);
  } catch (error) {
    next(error);
  }
};

// Get total unread message count for the current user
const getUnreadCount = async (req, res, next) => {
  try {
    const { userId } = req.auth();
    if (!userId) return res.status(401).json({ message: "Unauthorized" });

    const chats = await chatModel.find({ participants: userId });
    let total = 0;
    chats.forEach((chat) => {
      total += chat.unreadCount?.get(userId) || 0;
    });

    res.status(200).json({ unreadCount: total });
  } catch (error) {
    next(error);
  }
};

// Get duplicate chat statistics (admin endpoint)
const getDuplicateStats = async (req, res, next) => {
  try {
    const allChats = await chatModel.find({}).lean();

    const chatGroups = new Map();
    for (const chat of allChats) {
      if (chat.participants.length !== 2) continue;
      const sortedKey = [...chat.participants].sort().join("_");
      if (!chatGroups.has(sortedKey)) {
        chatGroups.set(sortedKey, []);
      }
      chatGroups.get(sortedKey).push(chat);
    }

    const duplicates = [];
    for (const [key, chats] of chatGroups.entries()) {
      if (chats.length > 1) {
        duplicates.push({
          participants: key.split("_"),
          count: chats.length,
          chatIds: chats.map(c => c._id)
        });
      }
    }

    res.status(200).json({
      totalChats: allChats.length,
      uniquePairs: chatGroups.size,
      duplicateGroups: duplicates.length,
      duplicates: duplicates,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getChats,
  getOrCreateChat,
  getMessages,
  searchUsers,
  getUnreadCount,
  getDuplicateStats,
};
