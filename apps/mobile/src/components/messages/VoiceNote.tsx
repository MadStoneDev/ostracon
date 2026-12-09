import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { View } from "react-native";
import { formatDuration } from "@/lib/chat";
import { useColors } from "@/theme/theme";
import { IconPlayerPause, IconPlayerPlay } from "../icons";
import { IconButton, Txt } from "../ui";

/** A voice message: play/pause, a progress line and the time. */
export function VoiceNote({ uri, mine }: { uri: string; mine: boolean }) {
  const c = useColors();
  const player = useAudioPlayer({ uri });
  const status = useAudioPlayerStatus(player);
  const duration = status.duration || 0;
  const progress = duration ? Math.min(1, status.currentTime / duration) : 0;

  function toggle() {
    if (status.playing) player.pause();
    else {
      if (status.didJustFinish || (duration && status.currentTime >= duration - 0.05)) player.seekTo(0);
      player.play();
    }
  }

  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, minWidth: 180 }}>
      <IconButton icon={status.playing ? IconPlayerPause : IconPlayerPlay} label={status.playing ? "Pause voice message" : "Play voice message"} onPress={toggle} tone={mine ? "ink" : "coral"} />
      <View style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: c.rule }}>
        <View style={{ width: `${Math.round(progress * 100)}%`, height: 3, borderRadius: 2, backgroundColor: c.coral }} />
      </View>
      <Txt variant="meta" style={{ minWidth: 34, textAlign: "right" }}>
        {formatDuration((status.playing || status.currentTime > 0 ? status.currentTime : duration) * 1000)}
      </Txt>
    </View>
  );
}
