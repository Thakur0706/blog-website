const { userModel } = require("../models/userModel");
const { clerkClient } = require("@clerk/express");

const getUserSavedPosts = async (req,res) => {
    const clerkUserId = req.auth().userId;

    if(!clerkUserId){
        return res.status(401).json({message:"Not Authenticated"})
    }
    
    let user = await userModel.findOne({
        clerkId: clerkUserId
    })

    if (!user) {
        try {
          const clerkUser = await clerkClient.users.getUser(clerkUserId);
          user = new userModel({
            clerkId: clerkUserId,
            username: clerkUser.username || clerkUser.emailAddresses[0].emailAddress,
            email: clerkUser.emailAddresses[0].emailAddress,
            img: clerkUser.imageUrl,
          });
          await user.save();
        } catch (error) {
          console.error("User sync failed:", error);
          return res.status(500).json({ message: "Failed to sync user", error: error.message });
        }
    }

    res.status(200).json(user.savedPosts)
}

const savePost = async (req,res) => {
    const clerkUserId = req.auth().userId;
    const {postId} = req.body

    if(!clerkUserId){
        return res.status(401).json({message:"Not Authenticated"})
    }
    
    let user = await userModel.findOne({
        clerkId: clerkUserId
    })

    if (!user) {
         try {
          const clerkUser = await clerkClient.users.getUser(clerkUserId);
          user = new userModel({
            clerkId: clerkUserId,
            username: clerkUser.username || clerkUser.emailAddresses[0].emailAddress,
            email: clerkUser.emailAddresses[0].emailAddress,
            img: clerkUser.imageUrl,
          });
          await user.save();
        } catch (error) {
          console.error("User sync failed:", error);
          return res.status(500).json({ message: "Failed to sync user", error: error.message });
        }
    }

    const isSaved = user.savedPosts.some(id => id === postId)

    if(!isSaved){
        await userModel.findByIdAndUpdate(user._id,{
            $push:{savedPosts:postId}
        })
    }else{
        await userModel.findByIdAndUpdate(user._id,{
            $pull:{savedPosts:postId}
        })
    }

    res.status(200).json(isSaved ? "Post unsaved" : "Post saved")


}

// Sync the currently logged-in Clerk user into MongoDB (called on login)
// This is the safety net for users who missed the webhook on signup
const syncUser = async (req, res) => {
  const clerkUserId = req.auth().userId;
  if (!clerkUserId) return res.status(401).json({ message: "Not Authenticated" });

  try {
    const clerkUser = await clerkClient.users.getUser(clerkUserId);
    const username =
      clerkUser.username ||
      (clerkUser.firstName
        ? `${clerkUser.firstName} ${clerkUser.lastName || ""}`.trim()
        : null) ||
      clerkUser.emailAddresses[0]?.emailAddress ||
      "user_" + clerkUserId.slice(-6);

    const email = clerkUser.emailAddresses?.[0]?.emailAddress || `${clerkUserId}@placeholder.local`;
    const img = clerkUser.imageUrl || null;

    let user = await userModel.findOne({ clerkId: clerkUserId });

    if (!user && email) {
      // If the user previously existed with the same email (e.g., recreated Clerk account), re-link clerkId
      user = await userModel.findOneAndUpdate(
        { email },
        { $set: { clerkId: clerkUserId, img } },
        { new: true }
      );
    }

    if (!user) {
      try {
        user = await userModel.findOneAndUpdate(
          { clerkId: clerkUserId },
          {
            $setOnInsert: {
              clerkId: clerkUserId,
              username,
              email,
              img,
            },
          },
          { upsert: true, new: true, setDefaultsOnInsert: true }
        );
      } catch (dupErr) {
        if (dupErr.code === 11000) {
          // Username collision: append short clerkId suffix
          const fallbackUsername = `${username}_${clerkUserId.slice(-6)}`;
          user = await userModel.findOneAndUpdate(
            { clerkId: clerkUserId },
            {
              $setOnInsert: {
                clerkId: clerkUserId,
                username: fallbackUsername,
                email,
                img,
              },
            },
            { upsert: true, new: true, setDefaultsOnInsert: true }
          );
        } else {
          throw dupErr;
        }
      }
    }

    res.status(200).json({ message: "User synced", user });
  } catch (error) {
    console.error("syncUser error:", error);
    res.status(500).json({ message: "Sync failed", error: error.message });
  }
};

module.exports = {
    getUserSavedPosts,
    savePost,
    syncUser
}
