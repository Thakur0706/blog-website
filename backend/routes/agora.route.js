const express = require("express");
const { requireAuth } = require("@clerk/express");
const { generateAgoraToken } = require("../controllers/agora.controller");

const agoraRouter = express.Router();

agoraRouter.post("/token", requireAuth(), generateAgoraToken);

module.exports = { agoraRouter };
