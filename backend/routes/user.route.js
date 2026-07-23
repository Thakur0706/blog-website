const express = require("express"); 
const { savePost, getUserSavedPosts, syncUser } = require("../controllers/user.controllers");
const { requireAuth } = require("@clerk/express");
const userRouter = express.Router();

userRouter.get('/saved', getUserSavedPosts)
userRouter.patch('/save', savePost)
userRouter.post('/sync', requireAuth(), syncUser)  // Called on login to ensure user exists in MongoDB



module.exports = {userRouter};