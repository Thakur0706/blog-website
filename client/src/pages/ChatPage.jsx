import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useAuth, useUser } from "@clerk/clerk-react";
import {
  useQuery,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import axios from "axios";
import { useSocket } from "../context/SocketContext";
import { useAgora } from "../hooks/useAgora";
import ChatSidebar from "../ components/chat/ChatSidebar";
import MessageBubble from "../ components/chat/MessageBubble";
import VideoCallModal from "../ components/chat/VideoCallModal";
import { Send, ChevronLeft, MessageCircle, Video, Loader2 } from "lucide-react";
import { toast } from "react-toastify";

const API = import.meta.env.VITE_API_URL;
const MESSAGES_PAGE_SIZE = 30;

const ChatPage = () => {
  const { userId, getToken } = useAuth();
  const { user } = useUser();
  const queryClient = useQueryClient();
  const { socket, onlineUsers, refreshUnreadCount } = useSocket();

  const [activeChat, setActiveChat] = useState(null);
  const [input, setInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [typingUser, setTypingUser] = useState(null);
  const [mobileShowChat, setMobileShowChat] = useState(false);

  const messagesContainerRef = useRef(null);
  const messagesEndRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const prevScrollHeightRef = useRef(0);
  const shouldScrollBottomRef = useRef(true);

  // ──── Agora Video Call State (Preserved) ────
  const [callStatus, setCallStatus] = useState("idle"); // idle | calling | receiving | active
  const [incomingCall, setIncomingCall] = useState(null);
  const [callDuration, setCallDuration] = useState(0);
  const [callError, setCallError] = useState(null);

  const {
    initialize: initializeAgora,
    leave: leaveAgora,
    playLocalVideo,
    toggleMute,
    toggleVideo,
    remoteUsers,
    isJoined,
    isMuted,
    isVideoOff,
    networkQuality,
    error: agoraError,
    clearError: clearAgoraError,
  } = useAgora();

  const callTimerRef = useRef(null);
  const callerIdRef = useRef(null);
  const activeChannelRef = useRef(null);

  // ──── Debounce User Search (500ms) ────
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
    }, 500);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // ──── React Query: Fetch Chats ────
  const { data: chats = [], isLoading: isChatsLoading } = useQuery({
    queryKey: ["chats"],
    enabled: Boolean(userId),
    queryFn: async () => {
      const token = await getToken();
      const res = await axios.get(`${API}/chats`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      const uniqueChats = [];
      const seenPairs = new Set();
      for (const chat of res.data || []) {
        if (!chat.otherUser?.clerkId) continue;
        const pairKey = [userId, chat.otherUser.clerkId].sort().join("_");
        if (!seenPairs.has(pairKey)) {
          seenPairs.add(pairKey);
          uniqueChats.push(chat);
        }
      }
      return uniqueChats;
    },
  });

  // ──── React Query: Search Users ────
  const { data: searchResults = [], isFetching: isSearching } = useQuery({
    queryKey: ["chatUserSearch", debouncedSearch],
    enabled: Boolean(userId && debouncedSearch),
    retry: false,
    queryFn: async () => {
      try {
        const token = await getToken();
        const res = await axios.get(`${API}/chats/search`, {
          params: { query: debouncedSearch },
          headers: { Authorization: `Bearer ${token}` },
        });
        return res.data || [];
      } catch (err) {
        console.error("Failed to search users:", err);
        toast.error("Failed to search users");
        return [];
      }
    },
  });

  // ──── React Query: Infinite Messages Pagination ────
  const activeChatId = activeChat?._id;

  const {
    data: messagePages,
    isLoading: isMessagesLoading,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery({
    queryKey: ["messages", activeChatId],
    enabled: Boolean(activeChatId),
    initialPageParam: null,
    queryFn: async ({ pageParam }) => {
      const token = await getToken();
      const params = { limit: MESSAGES_PAGE_SIZE };
      if (pageParam) params.before = pageParam;

      const res = await axios.get(`${API}/chats/${activeChatId}/messages`, {
        params,
        headers: { Authorization: `Bearer ${token}` },
      });

      const msgs = Array.isArray(res.data?.messages) ? res.data.messages : [];
      return {
        messages: msgs,
        hasMore: Boolean(res.data?.hasMore),
        nextCursor: res.data?.nextCursor || (msgs.length > 0 ? msgs[0].createdAt : null),
      };
    },
    getNextPageParam: (lastPage) =>
      lastPage.hasMore && lastPage.nextCursor ? lastPage.nextCursor : undefined,
  });

  // Pages are fetched newest-page-first, older pages appended; reverse page order so oldest is top
  const messages = useMemo(() => {
    if (!messagePages?.pages) return [];
    const orderedPages = [...messagePages.pages].reverse();
    const seen = new Set();
    const flat = [];
    for (const page of orderedPages) {
      for (const msg of page.messages) {
        const key = msg._id || msg.tempId;
        if (!seen.has(key)) {
          seen.add(key);
          flat.push(msg);
        }
      }
    }
    return flat;
  }, [messagePages]);

  // Ensure presence is synced whenever ChatPage mounts or socket reconnects
  useEffect(() => {
    if (!socket || !userId) return;
    socket.emit("joinRoom", userId);
    socket.emit("getOnlineUsers");
  }, [socket, userId]);

  // ──── React Query Mutation: Create or Get Chat ────
  const createChatMutation = useMutation({
    mutationFn: async (targetUser) => {
      const token = await getToken();
      const res = await axios.post(
        `${API}/chats`,
        { targetUserId: targetUser.clerkId },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      return {
        ...res.data,
        otherUser: res.data?.otherUser || targetUser,
        unreadCount: res.data?.unreadCount || 0,
      };
    },
    onSuccess: (newChat) => {
      console.log("[ChatPage] POST /chats success, opening chat:", newChat);
      queryClient.setQueryData(["chats"], (old = []) => {
        const exists = old.some((c) => c._id === newChat._id);
        return exists ? old : [newChat, ...old];
      });
      queryClient.invalidateQueries({ queryKey: ["chats"] });
      setSearchQuery("");
      setDebouncedSearch("");

      if (activeChat && activeChat._id !== newChat._id && socket) {
        socket.emit("leaveChat", activeChat._id);
      }
      setTypingUser(null);
      setActiveChat(newChat);
      setMobileShowChat(true);
      if (socket) {
        socket.emit("joinChat", newChat._id);
        socket.emit("markRead", { chatId: newChat._id, userId });
      }
    },
    onError: (err) => {
      const message =
        err?.response?.data?.message || err?.message || "Failed to start conversation.";
      toast.error(message);
    },
  });

  // ──── React Query Mutation: Send Message (Optimistic) ────
  const sendMessageMutation = useMutation({
    mutationFn: async ({ chatId, content, tempId }) => {
      if (!socket) throw new Error("Socket is not connected");
      return new Promise((resolve, reject) => {
        socket.emit(
          "sendMessage",
          { chatId, sender: userId, content },
          (ack) => {
            if (ack?.ok && ack.message) {
              resolve({ message: ack.message, tempId });
            } else {
              reject(new Error(ack?.error || "Failed to send message"));
            }
          }
        );
      });
    },
    onMutate: async ({ chatId, content, tempId }) => {
      await queryClient.cancelQueries({ queryKey: ["messages", chatId] });
      const previousMessages = queryClient.getQueryData(["messages", chatId]);

      const optimisticMsg = {
        _id: tempId,
        tempId,
        chatId,
        sender: userId,
        content,
        readBy: [userId],
        createdAt: new Date().toISOString(),
        _optimistic: true,
      };

      shouldScrollBottomRef.current = true;

      queryClient.setQueryData(["messages", chatId], (old) => {
        if (!old?.pages?.length) {
          return {
            pages: [{ messages: [optimisticMsg], hasMore: false, nextCursor: null }],
            pageParams: [null],
          };
        }
        const [latestPage, ...olderPages] = old.pages;
        return {
          ...old,
          pages: [
            { ...latestPage, messages: [...latestPage.messages, optimisticMsg] },
            ...olderPages,
          ],
        };
      });

      queryClient.setQueryData(["chats"], (old = []) =>
        old
          .map((c) =>
            c._id === chatId
              ? { ...c, lastMessage: optimisticMsg, updatedAt: new Date().toISOString() }
              : c
          )
          .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))
      );

      return { previousMessages, chatId };
    },
    onSuccess: ({ message, tempId }) => {
      queryClient.setQueryData(["messages", message.chatId], (old) => {
        if (!old?.pages?.length) return old;
        return {
          ...old,
          pages: old.pages.map((page) => ({
            ...page,
            messages: page.messages.map((m) =>
              m._id === tempId || m.tempId === tempId ? message : m
            ),
          })),
        };
      });
    },
    onError: (_err, _vars, context) => {
      if (context?.previousMessages) {
        queryClient.setQueryData(
          ["messages", context.chatId],
          context.previousMessages
        );
      }
    },
  });

  // ──── Select Chat & Join Room ────
  const handleSelectChat = useCallback(
    (chat) => {
      if (activeChat?._id === chat._id) return;

      if (activeChat && socket) {
        socket.emit("leaveChat", activeChat._id);
      }

      shouldScrollBottomRef.current = true;
      setTypingUser(null);
      setActiveChat(chat);
      setMobileShowChat(true);

      if (socket) {
        socket.emit("joinChat", chat._id);
        socket.emit("markRead", { chatId: chat._id, userId });
      }

      queryClient.setQueryData(["chats"], (old = []) =>
        old.map((c) => (c._id === chat._id ? { ...c, unreadCount: 0 } : c))
      );
      refreshUnreadCount();
    },
    [activeChat, socket, userId, queryClient, refreshUnreadCount]
  );

  // ──── Socket.IO Text Chat Listeners ────
  useEffect(() => {
    if (!socket) return;

    const handleNewMessage = (msg) => {
      shouldScrollBottomRef.current = true;

      queryClient.setQueryData(["messages", msg.chatId], (old) => {
        if (!old?.pages?.length) return old;
        const alreadyExists = old.pages.some((p) =>
          p.messages.some((m) => m._id === msg._id)
        );
        if (alreadyExists) return old;

        const [latestPage, ...olderPages] = old.pages;
        return {
          ...old,
          pages: [
            { ...latestPage, messages: [...latestPage.messages, msg] },
            ...olderPages,
          ],
        };
      });

      queryClient.setQueryData(["chats"], (old = []) => {
        const exists = old.some((c) => c._id === msg.chatId);
        if (!exists) {
          queryClient.invalidateQueries({ queryKey: ["chats"] });
          return old;
        }
        return old
          .map((c) => {
            if (c._id !== msg.chatId) return c;
            const isActive = activeChatId === msg.chatId;
            return {
              ...c,
              lastMessage: msg,
              updatedAt: msg.createdAt || new Date().toISOString(),
              unreadCount: isActive
                ? 0
                : msg.sender !== userId
                ? (c.unreadCount || 0) + 1
                : c.unreadCount,
            };
          })
          .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
      });

      if (activeChatId && msg.chatId === activeChatId && msg.sender !== userId) {
        socket.emit("markRead", { chatId: activeChatId, userId });
      }
    };

    const handleTyping = ({ chatId, userId: typerId, isTyping }) => {
      if (chatId === activeChatId && typerId !== userId) {
        setTypingUser(isTyping ? typerId : null);
      }
    };

    const handleMessagesRead = ({ chatId, readerId }) => {
      queryClient.setQueryData(["messages", chatId], (old) => {
        if (!old?.pages?.length) return old;
        return {
          ...old,
          pages: old.pages.map((page) => ({
            ...page,
            messages: page.messages.map((m) =>
              m.readBy?.includes(readerId)
                ? m
                : { ...m, readBy: [...(m.readBy || []), readerId] }
            ),
          })),
        };
      });
    };

    socket.on("newMessage", handleNewMessage);
    socket.on("typing", handleTyping);
    socket.on("messagesRead", handleMessagesRead);

    return () => {
      socket.off("newMessage", handleNewMessage);
      socket.off("typing", handleTyping);
      socket.off("messagesRead", handleMessagesRead);
    };
  }, [socket, activeChatId, userId, queryClient]);

  // ──── Scroll Management (Bottom on new message, Preserve on Load Older) ────
  useEffect(() => {
    const container = messagesContainerRef.current;
    if (!container) return;

    if (shouldScrollBottomRef.current) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    } else if (prevScrollHeightRef.current > 0) {
      const heightDiff = container.scrollHeight - prevScrollHeightRef.current;
      container.scrollTop += heightDiff;
      prevScrollHeightRef.current = 0;
    }
  }, [messages.length, typingUser]);

  const handleLoadOlder = useCallback(async () => {
    if (!hasNextPage || isFetchingNextPage) return;
    const container = messagesContainerRef.current;
    if (container) {
      prevScrollHeightRef.current = container.scrollHeight;
    }
    shouldScrollBottomRef.current = false;
    await fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const handleMessagesScroll = useCallback(() => {
    const container = messagesContainerRef.current;
    if (!container) return;
    if (container.scrollTop < 40 && hasNextPage && !isFetchingNextPage) {
      handleLoadOlder();
    }
  }, [hasNextPage, isFetchingNextPage, handleLoadOlder]);

  // ──── Send Message & Typing Handlers ────
  const submitMessage = () => {
    const trimmed = input.trim();
    if (!trimmed || !activeChatId || !socket) return;

    const tempId = `temp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    setInput("");
    clearTimeout(typingTimeoutRef.current);
    socket.emit("typing", { chatId: activeChatId, userId, isTyping: false });

    sendMessageMutation.mutate({ chatId: activeChatId, content: trimmed, tempId });
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    submitMessage();
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submitMessage();
    }
  };

  const handleInputChange = (e) => {
    setInput(e.target.value);
    if (!socket || !activeChatId) return;

    socket.emit("typing", { chatId: activeChatId, userId, isTyping: true });
    clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      socket.emit("typing", { chatId: activeChatId, userId, isTyping: false });
    }, 1500);
  };

  // ──── Agora Video Call Logic (Preserved) ────
  const startCallTimer = useCallback(() => {
    if (callTimerRef.current) clearInterval(callTimerRef.current);
    setCallDuration(0);
    callTimerRef.current = setInterval(() => {
      setCallDuration((prev) => prev + 1);
    }, 1000);
  }, []);

  const cleanupCall = useCallback(async () => {
    if (callTimerRef.current) {
      clearInterval(callTimerRef.current);
      callTimerRef.current = null;
    }

    await leaveAgora();

    setCallStatus("idle");
    setIncomingCall(null);
    setCallDuration(0);
    callerIdRef.current = null;
    activeChannelRef.current = null;
  }, [leaveAgora]);

  useEffect(() => {
    if (!socket) return;

    const handleIncomingCall = ({ channelName, chatId, from, callerName, callerImg }) => {
      if (callStatus === "idle" && channelName) {
        setIncomingCall({ channelName, chatId, from, callerName, callerImg });
        setCallStatus("receiving");
        setCallError(null);
      } else {
        socket.emit("endCall", { to: from, channelName });
      }
    };

    const handleCallAccepted = () => {
      setCallStatus("active");
      startCallTimer();
    };

    const handleCallEnded = () => {
      cleanupCall();
    };

    const handleCallFailed = ({ reason }) => {
      setCallError(reason || "Call could not be connected.");
      cleanupCall();
    };

    socket.on("callUser", handleIncomingCall);
    socket.on("callAccepted", handleCallAccepted);
    socket.on("callEnded", handleCallEnded);
    socket.on("callFailed", handleCallFailed);

    return () => {
      socket.off("callUser", handleIncomingCall);
      socket.off("callAccepted", handleCallAccepted);
      socket.off("callEnded", handleCallEnded);
      socket.off("callFailed", handleCallFailed);
    };
  }, [socket, callStatus, cleanupCall, startCallTimer]);

  useEffect(() => {
    if ((callStatus === "calling" || callStatus === "active") && isJoined) {
      playLocalVideo("local-video-container");
    }
  }, [callStatus, isJoined, playLocalVideo]);

  const fetchAgoraToken = async (channelName, chatId) => {
    const authToken = await getToken();
    const res = await axios.post(
      `${API}/api/agora/token`,
      { channelName, uid: userId, chatId },
      { headers: { Authorization: `Bearer ${authToken}` } }
    );
    return res.data;
  };

  const startCall = async () => {
    if (!activeChat?.otherUser?.clerkId || !socket) return;

    const remoteUserId = activeChat.otherUser.clerkId;
    const channelName = `chat_${activeChat._id}_${Date.now()}`;
    callerIdRef.current = remoteUserId;
    activeChannelRef.current = channelName;
    setCallError(null);
    clearAgoraError();
    setCallStatus("calling");

    try {
      const { token, appId, uid } = await fetchAgoraToken(channelName, activeChat._id);
      const resolvedAppId = appId || import.meta.env.VITE_AGORA_APP_ID;
      await initializeAgora(resolvedAppId, channelName, uid || userId, token);

      socket.emit("callUser", {
        userToCall: remoteUserId,
        channelName,
        chatId: activeChat._id,
        from: userId,
        callerName: user?.username || user?.fullName || "Someone",
        callerImg: user?.imageUrl || null,
      });
    } catch (err) {
      const msg = err?.response?.data?.message || err?.message || "Failed to start video call.";
      setCallError(msg);
      await cleanupCall();
    }
  };

  const acceptCall = async () => {
    if (!incomingCall?.channelName || !socket) return;

    const { channelName, chatId, from } = incomingCall;
    callerIdRef.current = from;
    activeChannelRef.current = channelName;
    setCallError(null);
    clearAgoraError();

    try {
      const { token, appId, uid } = await fetchAgoraToken(channelName, chatId);
      const resolvedAppId = appId || import.meta.env.VITE_AGORA_APP_ID;
      await initializeAgora(resolvedAppId, channelName, uid || userId, token);

      socket.emit("answerCall", { to: from, channelName });
      setCallStatus("active");
      setIncomingCall(null);
      startCallTimer();
    } catch (err) {
      const msg = err?.response?.data?.message || err?.message || "Failed to join video call.";
      setCallError(msg);
      socket.emit("endCall", { to: from, channelName });
      await cleanupCall();
    }
  };

  const endCall = async () => {
    const remoteId = callerIdRef.current || incomingCall?.from;
    const channelName = activeChannelRef.current || incomingCall?.channelName;
    if (socket && remoteId) {
      socket.emit("endCall", { to: remoteId, channelName });
    }
    await cleanupCall();
  };

  const isOtherOnline = activeChat?.otherUser?.clerkId
    ? onlineUsers.includes(activeChat.otherUser.clerkId)
    : false;

  return (
    <div className="flex h-[calc(100dvh-120px)] md:h-[calc(100vh-120px)] rounded-2xl overflow-hidden border border-gray-200 bg-white shadow-sm relative">
      {/* Agora Video Call Modals & Error Banner */}
      <VideoCallModal
        callStatus={callStatus}
        incomingCall={incomingCall}
        activeChat={activeChat}
        callDuration={callDuration}
        callError={callError}
        agoraError={agoraError}
        onDismissError={() => {
          setCallError(null);
          clearAgoraError();
        }}
        remoteUsers={remoteUsers}
        isMuted={isMuted}
        isVideoOff={isVideoOff}
        networkQuality={networkQuality}
        onAcceptCall={acceptCall}
        onEndCall={endCall}
        onToggleMute={toggleMute}
        onToggleVideo={toggleVideo}
      />

      {/* Left Sidebar */}
      <ChatSidebar
        chats={chats}
        isLoading={isChatsLoading}
        activeChat={activeChat}
        onSelectChat={handleSelectChat}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchResults={searchResults}
        isSearching={isSearching}
        onStartNewChat={(u) => createChatMutation.mutate(u)}
        onlineUsers={onlineUsers}
        mobileShowChat={mobileShowChat}
      />

      {/* Right Pane: Message Area */}
      <main
        className={`flex-1 flex flex-col min-w-0 ${
          mobileShowChat ? "flex" : "hidden md:flex"
        }`}
      >
        {activeChat ? (
          <>
            {/* Chat Header */}
            <header className="flex items-center gap-3 px-4 py-3 border-b border-gray-100 bg-white">
              <button
                type="button"
                className="md:hidden text-gray-500 mr-1"
                onClick={() => {
                  setMobileShowChat(false);
                  socket?.emit("leaveChat", activeChat._id);
                  setActiveChat(null);
                }}
                aria-label="Back to chats"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>

              <div className="relative flex-shrink-0">
                {activeChat.otherUser?.img ? (
                  <img
                    src={activeChat.otherUser.img}
                    alt={activeChat.otherUser.username}
                    className="w-10 h-10 rounded-full object-cover"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center text-white font-bold">
                    {activeChat.otherUser?.username?.[0]?.toUpperCase() || "?"}
                  </div>
                )}
                {isOtherOnline && (
                  <span className="absolute bottom-0 right-0 w-3 h-3 bg-green-400 border-2 border-white rounded-full" />
                )}
              </div>

              <div className="flex-1 min-w-0">
                <p className="font-semibold text-gray-900 text-sm truncate">
                  {activeChat.otherUser?.username || "Unknown"}
                </p>
                <p className="text-xs text-gray-400">
                  {typingUser
                    ? "Typing..."
                    : isOtherOnline
                    ? "🟢 Online"
                    : "Offline"}
                </p>
              </div>

              {/* Start Video Call Button (Agora) */}
              <button
                type="button"
                onClick={startCall}
                disabled={callStatus !== "idle"}
                className="w-10 h-10 rounded-full bg-blue-50 hover:bg-blue-100 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center transition-colors group"
                title="Start Video Call"
              >
                <Video className="w-5 h-5 text-blue-600 group-hover:text-blue-700" />
              </button>
            </header>

            {/* Message Feed */}
            <div
              ref={messagesContainerRef}
              onScroll={handleMessagesScroll}
              className="flex-1 overflow-y-auto px-4 py-4 space-y-3 bg-gray-50"
            >
              {/* Load Older Messages */}
              {hasNextPage && (
                <div className="flex justify-center pb-2">
                  <button
                    type="button"
                    onClick={handleLoadOlder}
                    disabled={isFetchingNextPage}
                    className="text-xs font-medium text-blue-600 hover:text-blue-700 bg-white border border-gray-200 rounded-full px-3 py-1 shadow-sm disabled:opacity-50 flex items-center gap-1.5"
                  >
                    {isFetchingNextPage ? (
                      <>
                        <Loader2 className="w-3 h-3 animate-spin" />
                        Loading older messages...
                      </>
                    ) : (
                      "Load older messages"
                    )}
                  </button>
                </div>
              )}

              {/* Message Skeleton Loader */}
              {isMessagesLoading ? (
                <div className="space-y-4 py-2">
                  {[1, 2, 3, 4].map((n) => (
                    <div
                      key={n}
                      className={`flex ${n % 2 === 0 ? "justify-end" : "justify-start"} animate-pulse`}
                    >
                      <div
                        className={`h-10 rounded-2xl ${
                          n % 2 === 0 ? "w-48 bg-blue-100" : "w-56 bg-gray-200"
                        }`}
                      />
                    </div>
                  ))}
                </div>
              ) : messages.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full text-gray-400 text-center py-12">
                  <MessageCircle className="w-12 h-12 mb-3 opacity-25" />
                  <p className="text-sm font-medium text-gray-500">No messages yet</p>
                  <p className="text-xs mt-1">
                    Say hello to {activeChat.otherUser?.username || "them"}!
                  </p>
                </div>
              ) : (
                messages.map((msg) => (
                  <MessageBubble
                    key={msg._id || msg.tempId}
                    message={msg}
                    isMine={msg.sender === userId}
                    otherUserId={activeChat.otherUser?.clerkId}
                  />
                ))
              )}

              {/* Typing Indicator */}
              {typingUser && (
                <div className="flex justify-start">
                  <div className="bg-white border border-gray-100 rounded-2xl rounded-bl-sm px-4 py-2.5 shadow-sm">
                    <div className="flex gap-1 items-center">
                      <span
                        className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"
                        style={{ animationDelay: "0ms" }}
                      />
                      <span
                        className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"
                        style={{ animationDelay: "150ms" }}
                      />
                      <span
                        className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"
                        style={{ animationDelay: "300ms" }}
                      />
                    </div>
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* Input Area */}
            <form
              onSubmit={handleFormSubmit}
              className="flex items-end gap-2 px-4 py-3 border-t border-gray-100 bg-white"
            >
              <textarea
                rows={1}
                value={input}
                onChange={handleInputChange}
                onKeyDown={handleKeyDown}
                placeholder={`Message ${activeChat.otherUser?.username || ""}...`}
                className="flex-1 px-4 py-2.5 rounded-2xl bg-gray-100 text-sm text-gray-800 placeholder-gray-400 outline-none focus:ring-2 focus:ring-blue-200 resize-none max-h-32"
              />
              <button
                type="submit"
                disabled={!input.trim()}
                className="w-10 h-10 rounded-full bg-blue-600 hover:bg-blue-700 disabled:bg-gray-200 flex items-center justify-center transition-colors flex-shrink-0"
                aria-label="Send message"
              >
                <Send className="w-4 h-4 text-white" />
              </button>
            </form>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-gray-400 bg-gray-50 p-6 text-center">
            <MessageCircle className="w-16 h-16 mb-4 opacity-20" />
            <p className="text-base font-medium text-gray-600">Select a conversation</p>
            <p className="text-sm mt-1 opacity-80">
              Choose an existing chat or search for a user to start messaging
            </p>
          </div>
        )}
      </main>
    </div>
  );
};

export default ChatPage;
