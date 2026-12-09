import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from "expo-audio";
import { useEffect, useState } from "react";
import { Linking, View } from "react-native";
import { formatDuration, MAX_VOICE_MS } from "@/lib/chat";
import { haptics } from "@/lib/haptics";
import { useColors } from "@/theme/theme";
import { IconMicrophone, IconPlayerStop } from "../icons";
import { Button, Icon, Sheet, Txt } from "../ui";

/** Record a voice message (up to 2 minutes), then send or discard. */
export function VoiceSheet({ open, onClose, onSend }: { open: boolean; onClose: () => void; onSend: (uri: string) => Promise<void> }) {
  const c = useColors();
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const state = useAudioRecorderState(recorder, 200);
  const [denied, setDenied] = useState(false);
  const [uri, setUri] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (state.isRecording && state.durationMillis >= MAX_VOICE_MS) stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- stop is stable enough; only the time matters
  }, [state.durationMillis, state.isRecording]);

  async function start() {
    const p = await requestRecordingPermissionsAsync();
    if (!p.granted) {
      setDenied(true);
      return;
    }
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    setUri(null);
    await recorder.prepareToRecordAsync();
    recorder.record();
    haptics.light();
  }

  async function stop() {
    await recorder.stop();
    await setAudioModeAsync({ allowsRecording: false });
    setUri(recorder.uri);
    haptics.selection();
  }

  async function close() {
    if (state.isRecording) await stop();
    setUri(null);
    onClose();
  }

  async function send() {
    if (!uri) return;
    setSending(true);
    try {
      await onSend(uri);
      setUri(null);
      onClose();
    } finally {
      setSending(false);
    }
  }

  return (
    <Sheet open={open} onClose={close} title="Voice message">
      {denied ? (
        <View style={{ gap: 12 }}>
          <Txt variant="ui">Ostracon needs the microphone to record. You can allow it in Settings.</Txt>
          <Button label="Open Settings" kind="secondary" onPress={() => Linking.openSettings()} />
        </View>
      ) : (
        <View style={{ alignItems: "center", gap: 16, paddingVertical: 8 }}>
          <View style={{ width: 88, height: 88, borderRadius: 44, backgroundColor: state.isRecording ? c.coral : c.sand, alignItems: "center", justifyContent: "center" }}>
            <Icon icon={IconMicrophone} size={36} tone={state.isRecording ? "onCoral" : "ink"} />
          </View>
          <Txt variant="title" accessibilityLiveRegion="polite">
            {formatDuration(state.durationMillis)}
          </Txt>
          <Txt variant="meta">{state.isRecording ? "Recording. Up to 2 minutes." : uri ? "Ready to send." : "Tap Record to start."}</Txt>
          <View style={{ flexDirection: "row", gap: 10 }}>
            {state.isRecording ? (
              <Button label="Stop" icon={IconPlayerStop} kind="secondary" onPress={stop} />
            ) : (
              <Button label={uri ? "Record again" : "Record"} icon={IconMicrophone} kind={uri ? "secondary" : "coral"} onPress={start} />
            )}
            {uri && !state.isRecording ? <Button label="Send" kind="coral" loading={sending} onPress={send} /> : null}
          </View>
        </View>
      )}
    </Sheet>
  );
}
