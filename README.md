<div align="center">
  <h1 align="center">Draft — AI-Powered Blogging Platform ✍️</h1>
  <p align="center">
    A modern, full-stack blogging platform where writers can seamlessly create, manage, and explore articles with built-in AI assistance, real-time messaging, and lightning-fast performance.
  </p>
</div>

<br />

## 🌟 Overview
**Draft** is designed to provide a premium reading, writing, and connecting experience. Built with the modern MERN stack and Vite, it features role-based access, image optimizations, real-time communications, and Google's Gemini AI to help authors generate high-quality blog content on the fly. 

## 🚀 Features

### 👤 For Users & Creators
- **AI Writing Assistant:** Overcome writer's block! Generate complete blog drafts or outlines using integrated Google Gemini AI.
- **Rich Text Editor:** Fully featured editor to stylize posts, embed videos, and add images with ease.
- **Real-time Chat & Video Calling:** Connect with other authors and readers! Built-in real-time messaging and video call signaling powered by Socket.io.
- **Save for Later:** Bookmark posts you love and view them in your personalized "Saved Posts" feed.
- **Engage:** Comment on posts, read what others are saying, and interact with the community.
- **Explore:** Filter posts by category, search by title, or view by author.
- **Seamless Reading:** Infinite scrolling powered by TanStack Query means you never have to click "Next Page."

### 🛡️ For Admins
- **Content Moderation:** Delete any post or comment to keep the platform clean.
- **Feature Posts:** Spotlight the best content by marking posts as "Featured" which pins them to the top of the homepage.

---

## 💻 Tech Stack

### Frontend
- ⚛️ **React.js 19 (Vite):** Blazing fast component rendering and hot module replacement.
- 🔄 **TanStack Query (React Query):** For state management, infinite scrolling, caching, and data mutations.
- 🎨 **TailwindCSS 4:** For beautiful, responsive, and customizable styling.
- 🔌 **Socket.io-client:** Enabling real-time messaging and notifications.

### Backend
- 🟢 **Node.js & Express.js:** Robust and scalable REST API.
- 🍃 **MongoDB & Mongoose:** NoSQL database for flexible data modeling (Posts, Users, Comments, Chats).
- 🔌 **Socket.io:** Managing WebSocket connections for live chat and video call signaling.

### Services & Integrations
- 🔐 **Clerk:** Highly secure, role-based user authentication and webhooks.
- 🖼️ **ImageKit:** Real-time image and video optimization, transformation, and CDN delivery.
- 🧠 **Google Gemini:** Advanced AI integration for content generation.
