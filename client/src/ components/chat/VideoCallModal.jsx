import { useEffect, useRef } from "react";
import {
  Video,
  VideoOff,
  Mic,
  MicOff,
  PhoneOff,
  Phone,
  Wifi,
  AlertCircle,
  X,
} from "lucide-react";

const RemoteVideoTile = ({ remoteUser }) => {
  const containerRef = useRef(null);

  useEffect(() => {
    const el = containerRef.current;
    if (el && remoteUser.videoTrack && remoteUser.hasVideo) {
      remoteUser.videoTrack.play(el);
    }
    return () => {
      if (remoteUser.videoTrack) {
        remoteUser.videoTrack.stop();
      }
    };
  }, [remoteUser.videoTrack, remoteUser.hasVideo]);

  return (
    <div className="relative w-full h-full bg-gray-900 flex items-center justify-center overflow-hidden">
      <div
        ref={containerRef}
        id={`remote-video-${remoteUser.uid}`}
        className="w-full h-full"
      />
      {!remoteUser.hasVideo && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-gray-900 text-gray-400 gap-2">
          <VideoOff className="w-8 h-8" />
          <span className="text-xs">Camera off</span>
        </div>
      )}
    </div>
  );
};

const getNetworkBadge = (quality) => {
  const score = Math.max(quality?.uplink || 0, quality?.downlink || 0);
  if (score === 0) return { label: "Connecting", dot: "bg-gray-400" };
  if (score <= 2) return { label: "Good", dot: "bg-green-400" };
  if (score === 3) return { label: "Fair", dot: "bg-yellow-400" };
  return { label: "Poor", dot: "bg-red-500" };
};

const formatDuration = (seconds) => {
  const m = Math.floor(seconds / 60).toString().padStart(2, "0");
  const s = (seconds % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
};

const VideoCallModal = ({
  callStatus,
  incomingCall,
  activeChat,
  callDuration,
  callError,
  agoraError,
  onDismissError,
  remoteUsers,
  isMuted,
  isVideoOff,
  networkQuality,
  onAcceptCall,
  onEndCall,
  onToggleMute,
  onToggleVideo,
}) => {
  return (
    <>
      {/* Call Error Banner */}
      {(callError || agoraError) && callStatus === "idle" && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-xl shadow-lg max-w-md w-[90%]">
          <AlertCircle className="w-5 h-5 text-red-500 flex-shrink-0" />
          <p className="text-xs font-medium flex-1">{callError || agoraError}</p>
          <button
            type="button"
            onClick={onDismissError}
            className="text-red-400 hover:text-red-600"
            title="Dismiss"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Incoming Call Modal */}
      {callStatus === "receiving" && incomingCall && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="bg-white rounded-3xl p-8 shadow-2xl flex flex-col items-center gap-5 max-w-sm w-full mx-4">
            <div className="relative">
              <div
                className="absolute inset-0 rounded-full bg-green-400 animate-ping opacity-30"
                style={{ margin: "-8px" }}
              />
              {incomingCall.callerImg ? (
                <img
                  src={incomingCall.callerImg}
                  alt="caller"
                  className="w-20 h-20 rounded-full object-cover ring-4 ring-green-100 relative z-10"
                />
              ) : (
                <div className="w-20 h-20 rounded-full bg-gradient-to-br from-blue-400 to-purple-500 flex items-center justify-center text-white text-2xl font-bold ring-4 ring-green-100 relative z-10">
                  {incomingCall.callerName?.[0]?.toUpperCase() || "?"}
                </div>
              )}
            </div>
            <div className="text-center">
              <p className="text-lg font-bold text-gray-900">
                {incomingCall.callerName || "Someone"}
              </p>
              <p className="text-sm text-gray-500 mt-1">Incoming Video Call…</p>
            </div>
            <div className="flex gap-6 mt-2">
              <button
                type="button"
                onClick={onEndCall}
                className="w-14 h-14 rounded-full bg-red-500 hover:bg-red-600 flex items-center justify-center text-white shadow-lg transition-all hover:scale-105 active:scale-95"
                title="Reject"
              >
                <PhoneOff className="w-6 h-6" />
              </button>
              <button
                type="button"
                onClick={onAcceptCall}
                className="w-14 h-14 rounded-full bg-green-500 hover:bg-green-600 flex items-center justify-center text-white shadow-lg transition-all hover:scale-105 active:scale-95"
                title="Accept"
              >
                <Phone className="w-6 h-6" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Active Call Window (Agora) */}
      {(callStatus === "calling" || callStatus === "active") && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="w-[90%] max-w-[540px] rounded-2xl overflow-hidden shadow-2xl border border-white/10 flex flex-col bg-gray-900">
            <div className="relative w-full aspect-[4/3] bg-black">
              {remoteUsers.length > 0 ? (
                <div
                  className={`w-full h-full grid gap-1 ${
                    remoteUsers.length === 1
                      ? "grid-cols-1"
                      : remoteUsers.length <= 4
                      ? "grid-cols-2"
                      : "grid-cols-3"
                  }`}
                >
                  {remoteUsers.map((remoteUser) => (
                    <RemoteVideoTile key={remoteUser.uid} remoteUser={remoteUser} />
                  ))}
                </div>
              ) : (
                <div className="absolute inset-0 flex flex-col items-center justify-center text-white gap-3 bg-gray-900">
                  <div className="w-16 h-16 rounded-full bg-white/10 backdrop-blur flex items-center justify-center">
                    {activeChat?.otherUser?.img ? (
                      <img
                        src={activeChat.otherUser.img}
                        alt=""
                        className="w-14 h-14 rounded-full object-cover"
                      />
                    ) : (
                      <span className="text-xl font-bold">
                        {activeChat?.otherUser?.username?.[0]?.toUpperCase() || "?"}
                      </span>
                    )}
                  </div>
                  <p className="text-base font-semibold">
                    {callStatus === "calling"
                      ? `Calling ${activeChat?.otherUser?.username || "..."}`
                      : "Waiting for participant..."}
                  </p>
                  <div className="flex gap-1.5">
                    <span
                      className="w-2 h-2 bg-white rounded-full animate-bounce"
                      style={{ animationDelay: "0ms" }}
                    />
                    <span
                      className="w-2 h-2 bg-white rounded-full animate-bounce"
                      style={{ animationDelay: "150ms" }}
                    />
                    <span
                      className="w-2 h-2 bg-white rounded-full animate-bounce"
                      style={{ animationDelay: "300ms" }}
                    />
                  </div>
                </div>
              )}

              {/* Duration & Network Quality */}
              <div className="absolute top-3 left-3 right-3 flex items-center justify-between pointer-events-none">
                <div className="flex items-center gap-1.5 bg-black/60 backdrop-blur-sm text-white text-xs px-2.5 py-1 rounded-full">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      getNetworkBadge(networkQuality).dot
                    }`}
                  />
                  <Wifi className="w-3 h-3" />
                  <span>{getNetworkBadge(networkQuality).label}</span>
                </div>
                {callStatus === "active" && (
                  <div className="bg-black/60 backdrop-blur-sm text-white text-xs font-mono px-3 py-1 rounded-full">
                    {formatDuration(callDuration)}
                  </div>
                )}
              </div>

              {/* Local Video PiP */}
              <div className="absolute bottom-3 right-3 w-24 h-32 rounded-xl overflow-hidden shadow-lg border border-white/20 bg-gray-800">
                <div id="local-video-container" className="w-full h-full" />
                {isVideoOff && (
                  <div className="absolute inset-0 bg-gray-800 flex items-center justify-center">
                    <VideoOff className="w-5 h-5 text-gray-500" />
                  </div>
                )}
              </div>
            </div>

            {/* Call Controls */}
            <div className="flex items-center justify-center gap-3 py-3 bg-gray-900">
              <button
                type="button"
                onClick={onToggleMute}
                className={`w-10 h-10 rounded-full flex items-center justify-center transition-all hover:scale-105 active:scale-95 ${
                  isMuted
                    ? "bg-white text-gray-900"
                    : "bg-white/15 text-white hover:bg-white/25"
                }`}
                title={isMuted ? "Unmute" : "Mute"}
              >
                {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={onToggleVideo}
                className={`w-10 h-10 rounded-full flex items-center justify-center transition-all hover:scale-105 active:scale-95 ${
                  isVideoOff
                    ? "bg-white text-gray-900"
                    : "bg-white/15 text-white hover:bg-white/25"
                }`}
                title={isVideoOff ? "Turn on camera" : "Turn off camera"}
              >
                {isVideoOff ? (
                  <VideoOff className="w-4 h-4" />
                ) : (
                  <Video className="w-4 h-4" />
                )}
              </button>

              <button
                type="button"
                onClick={onEndCall}
                className="w-11 h-11 rounded-full bg-red-500 hover:bg-red-600 flex items-center justify-center text-white transition-all hover:scale-105 active:scale-95 shadow-lg shadow-red-500/30"
                title="End Call"
              >
                <PhoneOff className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default VideoCallModal;
