import { Link } from "react-router-dom";
import { format } from "timeago.js";
import { Check, CheckCheck } from "lucide-react";

const MessageBubble = ({ message, isMine, otherUserId }) => {
  const isReadByOther = otherUserId && message.readBy?.includes(otherUserId);

  return (
    <div className={`flex ${isMine ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-xs sm:max-w-sm lg:max-w-md flex flex-col gap-1 ${
          isMine ? "items-end" : "items-start"
        } ${message._optimistic ? "opacity-75" : ""}`}
      >
        {/* Shared Blog Post Card */}
        {message.sharedPost?.postId && (
          <Link
            to={`/${message.sharedPost.slug}`}
            className="block rounded-2xl overflow-hidden border border-gray-200 bg-white shadow-sm w-64 hover:shadow-md transition-shadow"
          >
            {message.sharedPost.img && (
              <img
                src={message.sharedPost.img}
                alt={message.sharedPost.title || "Shared post"}
                className="w-full h-32 object-cover"
              />
            )}
            <div className="p-3">
              <p className="text-xs font-bold text-gray-800 line-clamp-2">
                {message.sharedPost.title}
              </p>
              {message.sharedPost.desc && (
                <p className="text-xs text-gray-500 mt-1 line-clamp-2">
                  {message.sharedPost.desc}
                </p>
              )}
            </div>
          </Link>
        )}

        {/* Text Bubble */}
        {message.content && (
          <div
            className={`px-4 py-2.5 rounded-2xl text-sm leading-relaxed shadow-sm break-words whitespace-pre-wrap ${
              isMine
                ? "bg-blue-600 text-white rounded-br-sm"
                : "bg-white text-gray-800 rounded-bl-sm border border-gray-100"
            }`}
          >
            {message.content}
          </div>
        )}

        {/* Timestamp & Read Receipt */}
        <div className="flex items-center gap-1 px-1 text-[11px] text-gray-400">
          <span>{message.createdAt ? format(message.createdAt) : "sending..."}</span>
          {isMine && !message._optimistic && (
            isReadByOther ? (
              <CheckCheck className="w-3.5 h-3.5 text-blue-500" />
            ) : (
              <Check className="w-3.5 h-3.5 text-gray-400" />
            )
          )}
        </div>
      </div>
    </div>
  );
};

export default MessageBubble;
