import { useState, useEffect, useRef, useCallback } from "react";
import AgoraRTC from "agora-rtc-sdk-ng";

// Enable DEBUG logs in development, warnings/errors in production
AgoraRTC.setLogLevel(import.meta.env.DEV ? 0 : 2);

/**
 * Maps browser/Agora media errors into clear, actionable messages for users.
 */
function formatAgoraError(err) {
  const code = err?.code || "";
  const name = err?.name || "";
  const message = err?.message || "";

  if (
    code === "PERMISSION_DENIED" ||
    name === "NotAllowedError" ||
    name === "PermissionDeniedError" ||
    message.toLowerCase().includes("permission denied")
  ) {
    return "Camera or microphone permission was denied. Please click the lock/camera icon in your browser's address bar, allow access, and try again.";
  }

  if (
    code === "DEVICE_NOT_FOUND" ||
    name === "NotFoundError" ||
    message.toLowerCase().includes("requested device not found")
  ) {
    return "No camera or microphone was detected. Please connect a device and try again.";
  }

  if (code === "NOT_READABLE" || name === "NotReadableError") {
    return "Your camera or microphone is currently in use by another application.";
  }

  return message || "An unexpected video call error occurred.";
}

export const useAgora = () => {
  const clientRef = useRef(null);
  const localAudioTrackRef = useRef(null);
  const localVideoTrackRef = useRef(null);
  const isJoinedRef = useRef(false);

  const [isJoined, setIsJoined] = useState(false);
  const [remoteUsers, setRemoteUsers] = useState([]);
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(false);
  const [networkQuality, setNetworkQuality] = useState({ uplink: 0, downlink: 0 });
  const [error, setError] = useState(null);

  const clearError = useCallback(() => setError(null), []);

  const stopAndCloseLocalTracks = useCallback(() => {
    if (localAudioTrackRef.current) {
      try {
        localAudioTrackRef.current.stop();
        localAudioTrackRef.current.close();
      } catch (e) {
        console.warn("Error closing local audio track:", e);
      }
      localAudioTrackRef.current = null;
    }

    if (localVideoTrackRef.current) {
      try {
        localVideoTrackRef.current.stop();
        localVideoTrackRef.current.close();
      } catch (e) {
        console.warn("Error closing local video track:", e);
      }
      localVideoTrackRef.current = null;
    }
  }, []);

  const leave = useCallback(async () => {
    stopAndCloseLocalTracks();

    const client = clientRef.current;
    if (client && isJoinedRef.current) {
      try {
        await client.leave();
      } catch (e) {
        console.warn("Error leaving Agora channel:", e);
      }
    }

    isJoinedRef.current = false;
    setIsJoined(false);
    setRemoteUsers([]);
    setIsMuted(false);
    setIsVideoOff(false);
    setNetworkQuality({ uplink: 0, downlink: 0 });
  }, [stopAndCloseLocalTracks]);

  // Initialize Agora client early when the hook mounts
  useEffect(() => {
    const client = AgoraRTC.createClient({ mode: "rtc", codec: "h264" });
    clientRef.current = client;

    const handleConnectionStateChange = (curState, revState, reason) => {
      console.log(
        `[Agora] Connection state changed: ${revState} -> ${curState}${reason ? ` (${reason})` : ""}`
      );
    };

    const handleUserPublished = async (user, mediaType) => {
      try {
        await client.subscribe(user, mediaType);

        if (mediaType === "audio") {
          user.audioTrack?.play();
        }

        setRemoteUsers((prev) => {
          const exists = prev.some((u) => u.uid === user.uid);
          if (exists) {
            return prev.map((u) =>
              u.uid === user.uid
                ? {
                    ...u,
                    videoTrack: mediaType === "video" ? user.videoTrack : u.videoTrack,
                    audioTrack: mediaType === "audio" ? user.audioTrack : u.audioTrack,
                    hasVideo: mediaType === "video" ? true : u.hasVideo,
                    hasAudio: mediaType === "audio" ? true : u.hasAudio,
                  }
                : u
            );
          }
          return [
            ...prev,
            {
              uid: user.uid,
              videoTrack: mediaType === "video" ? user.videoTrack : null,
              audioTrack: mediaType === "audio" ? user.audioTrack : null,
              hasVideo: mediaType === "video",
              hasAudio: mediaType === "audio",
            },
          ];
        });
      } catch (err) {
        console.error("Failed to subscribe to remote user:", err);
      }
    };

    const handleUserUnpublished = (user, mediaType) => {
      if (mediaType === "audio") {
        user.audioTrack?.stop();
      }
      if (mediaType === "video") {
        user.videoTrack?.stop();
      }

      setRemoteUsers((prev) =>
        prev.map((u) =>
          u.uid === user.uid
            ? {
                ...u,
                videoTrack: mediaType === "video" ? null : u.videoTrack,
                audioTrack: mediaType === "audio" ? null : u.audioTrack,
                hasVideo: mediaType === "video" ? false : u.hasVideo,
                hasAudio: mediaType === "audio" ? false : u.hasAudio,
              }
            : u
        )
      );
    };

    const handleUserLeft = (user) => {
      user.videoTrack?.stop();
      user.audioTrack?.stop();
      setRemoteUsers((prev) => prev.filter((u) => u.uid !== user.uid));
    };

    const handleNetworkQuality = (stats) => {
      setNetworkQuality({
        uplink: stats.uplinkNetworkQuality ?? 0,
        downlink: stats.downlinkNetworkQuality ?? 0,
      });
    };

    client.on("connection-state-change", handleConnectionStateChange);
    client.on("user-published", handleUserPublished);
    client.on("user-unpublished", handleUserUnpublished);
    client.on("user-left", handleUserLeft);
    client.on("network-quality", handleNetworkQuality);

    return () => {
      client.off("connection-state-change", handleConnectionStateChange);
      client.off("user-published", handleUserPublished);
      client.off("user-unpublished", handleUserUnpublished);
      client.off("user-left", handleUserLeft);
      client.off("network-quality", handleNetworkQuality);

      stopAndCloseLocalTracks();
      if (isJoinedRef.current) {
        client.leave().catch(() => {});
        isJoinedRef.current = false;
      }
      clientRef.current = null;
    };
  }, [stopAndCloseLocalTracks]);

  const initialize = useCallback(
    async (appId, channelName, uid, token) => {
      setError(null);
      const client = clientRef.current;
      if (!client) {
        throw new Error("Agora client is not initialized.");
      }

      try {
        // Leave any stale session first
        if (isJoinedRef.current) {
          await leave();
        }

        await client.join(appId, channelName, token, uid);
        isJoinedRef.current = true;
        setIsJoined(true);

        const localAudioTrack = await AgoraRTC.createMicrophoneAudioTrack({
          encoderConfig: "speech_standard",
          AEC: true,
          ANS: true,
          AGC: true,
        });
        localAudioTrackRef.current = localAudioTrack;

        const localVideoTrack = await AgoraRTC.createCameraVideoTrack({
          encoderConfig: "720p_1",
        });
        localVideoTrackRef.current = localVideoTrack;

        // Play immediately if container is already in DOM
        const localContainer = document.getElementById("local-video-container");
        if (localContainer) {
          localVideoTrack.play(localContainer);
        }

        await client.publish([localAudioTrack, localVideoTrack]);
        setIsMuted(false);
        setIsVideoOff(false);
      } catch (err) {
        const friendlyMessage = formatAgoraError(err);
        setError(friendlyMessage);
        await leave();
        throw new Error(friendlyMessage);
      }
    },
    [leave]
  );

  const playLocalVideo = useCallback((containerId = "local-video-container") => {
    const el = document.getElementById(containerId);
    if (el && localVideoTrackRef.current) {
      localVideoTrackRef.current.play(el);
    }
  }, []);

  const toggleMute = useCallback(async () => {
    if (!localAudioTrackRef.current) return;
    const nextMuted = !isMuted;
    await localAudioTrackRef.current.setEnabled(!nextMuted);
    setIsMuted(nextMuted);
  }, [isMuted]);

  const toggleVideo = useCallback(async () => {
    if (!localVideoTrackRef.current) return;
    const nextVideoOff = !isVideoOff;
    await localVideoTrackRef.current.setEnabled(!nextVideoOff);
    setIsVideoOff(nextVideoOff);
  }, [isVideoOff]);

  return {
    initialize,
    leave,
    playLocalVideo,
    toggleMute,
    toggleVideo,
    remoteUsers,
    isJoined,
    isMuted,
    isVideoOff,
    networkQuality,
    error,
    clearError,
  };
};
