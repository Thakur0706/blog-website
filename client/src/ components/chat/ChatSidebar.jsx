import { Search, X, MessageCircle } from "lucide-react";
import { format } from "timeago.js";

const ChatSidebar = ({
  chats,
  isLoading,
  activeChat,
  onSelectChat,
  searchQuery,
  onSearchChange,
  searchResults,
  isSearching,
  onStartNewChat,
  onlineUsers,
  mobileShowChat,
}) => {
  const isOnline = (clerkId) => onlineUsers.includes(clerkId);
  const totalUnread = chats.reduce((sum, c) => sum + (c.unreadCount || 0), 0);

  return (
    <aside
      className={`flex flex-col border-r border-gray-100 bg-white w-full md:w-80 flex-shrink-0 ${
        mobileShowChat ? "hidden md:flex" : "flex"
      }`}
    >
      {/* Header */}
      <div className="p-4 border-b border-gray-100">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-lg font-bold text-gray-900">Messages</h2>
          {totalUnread > 0 && (
            <span className="bg-blue-600 text-white text-xs font-bold rounded-full px-2 py-0.5 min-w-[20px] text-center">
              {totalUnread > 99 ? "99+" : totalUnread}
            </span>
          )}
        </div>

        {/* Search Input */}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search people..."
            className="w-full pl-9 pr-8 py-2 rounded-xl bg-gray-100 text-sm text-gray-700 placeholder-gray-400 outline-none focus:ring-2 focus:ring-blue-200 transition-shadow"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
              aria-label="Clear search"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Search Results */}
      {searchQuery.trim() && (
        <div className="border-b border-gray-100 max-h-60 overflow-y-auto">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide px-4 pt-3 pb-1">
            People
          </p>
          {isSearching ? (
            <div className="px-4 py-3 space-y-2">
              {[1, 2].map((n) => (
                <div key={n} className="flex items-center gap-3 animate-pulse">
                  <div className="w-10 h-10 rounded-full bg-gray-200" />
                  <div className="h-3.5 w-28 bg-gray-200 rounded" />
                </div>
              ))}
            </div>
          ) : searchResults.length === 0 ? (
            <p className="text-xs text-gray-400 px-4 py-3">No users found</p>
          ) : (
            searchResults.map((u) => (
              <button
                key={u.clerkId}
                type="button"
                onClick={() => onStartNewChat(u)}
                className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-gray-50 transition-colors"
              >
                <div className="relative flex-shrink-0">
                  {u.img ? (
                    <img
                      src={u.img}
                      alt={u.username}
                      className="w-10 h-10 rounded-full object-cover"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center text-white font-bold text-sm">
                      {u.username?.[0]?.toUpperCase() || "?"}
                    </div>
                  )}
                  {isOnline(u.clerkId) && (
                    <span className="absolute bottom-0 right-0 w-3 h-3 bg-green-400 border-2 border-white rounded-full" />
                  )}
                </div>
                <span className="text-sm font-medium text-gray-800 truncate">
                  {u.username}
                </span>
              </button>
            ))
          )}
        </div>
      )}

      {/* Chat List */}
      <div className="flex-1 overflow-y-auto">
        {isLoading ? (
          <div className="p-4 space-y-4">
            {[1, 2, 3, 4, 5].map((n) => (
              <div key={n} className="flex items-center gap-3 animate-pulse">
                <div className="w-12 h-12 rounded-full bg-gray-200 flex-shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="flex justify-between">
                    <div className="h-3.5 w-24 bg-gray-200 rounded" />
                    <div className="h-3 w-10 bg-gray-100 rounded" />
                  </div>
                  <div className="h-3 w-36 bg-gray-100 rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : chats.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-gray-400 p-8 text-center">
            <MessageCircle className="w-12 h-12 mb-3 opacity-30" />
            <p className="text-sm font-medium text-gray-500">No conversations yet</p>
            <p className="text-xs mt-1">Search for a user above to start chatting!</p>
          </div>
        ) : (
          chats.map((chat) => {
            const other = chat.otherUser;
            const isActive = activeChat?._id === chat._id;
            const online = isOnline(other?.clerkId);

            return (
              <button
                key={chat._id}
                type="button"
                onClick={() => onSelectChat(chat)}
                className={`w-full flex items-center gap-3 px-4 py-3 transition-colors border-l-2 ${
                  isActive
                    ? "bg-blue-50/80 border-blue-600"
                    : "border-transparent hover:bg-gray-50"
                }`}
              >
                <div className="relative flex-shrink-0">
                  {other?.img ? (
                    <img
                      src={other.img}
                      alt={other.username}
                      className="w-12 h-12 rounded-full object-cover"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center text-white font-bold">
                      {other?.username?.[0]?.toUpperCase() || "?"}
                    </div>
                  )}
                  {online && (
                    <span className="absolute bottom-0.5 right-0.5 w-3 h-3 bg-green-400 border-2 border-white rounded-full" />
                  )}
                </div>

                <div className="flex-1 min-w-0 text-left">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-sm font-semibold truncate ${
                        chat.unreadCount > 0 ? "text-gray-900" : "text-gray-700"
                      }`}
                    >
                      {other?.username || "Unknown"}
                    </span>
                    <span className="text-[11px] text-gray-400 flex-shrink-0">
                      {chat.lastMessage?.createdAt ? format(chat.lastMessage.createdAt) : ""}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 mt-0.5">
                    <p
                      className={`text-xs truncate ${
                        chat.unreadCount > 0
                          ? "font-semibold text-gray-800"
                          : "text-gray-400"
                      }`}
                    >
                      {chat.lastMessage?.sharedPost?.title
                        ? `📰 ${chat.lastMessage.sharedPost.title}`
                        : chat.lastMessage?.content || "Start a conversation"}
                    </p>
                    {chat.unreadCount > 0 && (
                      <span className="bg-blue-600 text-white text-[11px] font-bold rounded-full px-1.5 py-0.5 min-w-[18px] text-center flex-shrink-0">
                        {chat.unreadCount}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
};

export default ChatSidebar;
