const { RtcTokenBuilder, RtcRole } = require("agora-token");
const { chatModel } = require("../models/chatModel");

const DEFAULT_TOKEN_EXPIRY_SECONDS = 3600; // 60 minutes

/**
 * Generate a temporary Agora RTC token for an authenticated chat participant.
 * POST /api/agora/token
 * Body: { channelName: string, uid?: string, chatId?: string }
 */
const generateAgoraToken = async (req, res, next) => {
  try {
    const { userId } = req.auth();
    if (!userId) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const { channelName, uid, chatId } = req.body || {};

    if (!channelName || typeof channelName !== "string" || !channelName.trim()) {
      return res.status(400).json({ message: "channelName is required" });
    }

    // Prevent UID spoofing: if uid is provided, it must match the authenticated userId
    if (uid !== undefined && uid !== null && String(uid) !== userId) {
      return res.status(403).json({ message: "Forbidden: uid must match authenticated user" });
    }

    // Resolve chatId from explicit parameter or channelName convention: chat_<chatId>_<timestamp>
    let resolvedChatId = chatId;
    if (!resolvedChatId) {
      const match = channelName.match(/^chat_([a-fA-F0-9]{24})_/);
      if (match) {
        resolvedChatId = match[1];
      }
    }

    if (!resolvedChatId) {
      return res.status(400).json({
        message: "Valid chatId or channelName (chat_<chatId>_<timestamp>) is required",
      });
    }

    const chat = await chatModel.findById(resolvedChatId);
    if (!chat) {
      return res.status(404).json({ message: "Chat conversation not found" });
    }

    if (!chat.participants.includes(userId)) {
      return res.status(403).json({
        message: "Forbidden: you are not a participant in this conversation",
      });
    }

    const appId = process.env.AGORA_APP_ID?.trim();
    const appCertificate = process.env.AGORA_APP_CERTIFICATE?.trim();

    if (!appId || !appCertificate) {
      return res.status(500).json({
        message: "Agora credentials are not configured on the server",
      });
    }

    const currentTimestamp = Math.floor(Date.now() / 1000);
    const privilegeExpiredTs = currentTimestamp + DEFAULT_TOKEN_EXPIRY_SECONDS;
    const resolvedUid = userId;

    const token = RtcTokenBuilder.buildTokenWithUserAccount(
      appId,
      appCertificate,
      channelName.trim(),
      resolvedUid,
      RtcRole.PUBLISHER,
      privilegeExpiredTs,
      privilegeExpiredTs
    );

    return res.status(200).json({
      token,
      appId,
      uid: resolvedUid,
      channelName: channelName.trim(),
      expiresAt: privilegeExpiredTs,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = { generateAgoraToken };
