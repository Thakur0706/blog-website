import { createContext, useContext, useEffect, useState, useCallback } from "react";
import { io } from "socket.io-client";
import { useAuth } from "@clerk/clerk-react";
import axios from "axios";

const SocketContext = createContext(null);

export const useSocket = () => useContext(SocketContext);

const API = import.meta.env.VITE_API_URL;

export const SocketProvider = ({ children }) => {
  const { userId, isSignedIn, getToken } = useAuth();
  const [socket, setSocket] = useState(null);
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const refreshUnreadCount = useCallback(async () => {
    if (!isSignedIn || !userId) return;
    try {
      const token = await getToken();
      const res = await axios.get(`${API}/chats/unread`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setUnreadCount(res.data?.unreadCount || 0);
    } catch {
      // Ignore transient unread fetch failures
    }
  }, [isSignedIn, userId, getToken]);

  useEffect(() => {
    if (!isSignedIn || !userId) {
      setSocket(null);
      setOnlineUsers([]);
      setUnreadCount(0);
      return;
    }

    refreshUnreadCount();

    const newSocket = io(API, {
      auth: { userId },
      transports: ["websocket"],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
    });

    setSocket(newSocket);

    const syncPresence = () => {
      newSocket.emit("joinRoom", userId);
      newSocket.emit("getOnlineUsers");
    };

    newSocket.on("connect", syncPresence);
    newSocket.io.on("reconnect", syncPresence);

    newSocket.on("onlineUsers", (users) => {
      setOnlineUsers(users);
    });

    newSocket.on("unreadUpdate", () => {
      setUnreadCount((prev) => prev + 1);
    });

    newSocket.on("unreadCleared", () => {
      refreshUnreadCount();
    });

    return () => {
      newSocket.off("connect", syncPresence);
      newSocket.io.off("reconnect", syncPresence);
      newSocket.disconnect();
      setSocket(null);
    };
  }, [isSignedIn, userId, refreshUnreadCount]);

  const resetUnread = useCallback(() => setUnreadCount(0), []);
  const incrementUnread = useCallback((n = 1) => setUnreadCount((prev) => prev + n), []);

  return (
    <SocketContext.Provider
      value={{
        socket,
        onlineUsers,
        unreadCount,
        setUnreadCount,
        resetUnread,
        incrementUnread,
        refreshUnreadCount,
      }}
    >
      {children}
    </SocketContext.Provider>
  );
};
