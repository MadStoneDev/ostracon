import { router } from "expo-router";
import { View } from "react-native";
import { KeyboardScroll } from "@/components/Keyboard";
import { StoryForm } from "@/components/StoryForm";
import { TopBar } from "@/components/TopBar";
import { Screen, Txt } from "@/components/ui";
import { SPACE } from "@/theme/tokens";
import { STORY_FORM_COPY } from "@ostracon/shared/story-rules";

/**
 * New story (the website's /story/new, F.27): the story's details, then
 * straight on to writing chapter 1 (Write in Story mode with the new story
 * picked; words already in Write stay).
 */
export default function NewStory() {
  return (
    <Screen>
      <TopBar back title={STORY_FORM_COPY.newTitle} search={false} notifications={false} />
      <KeyboardScroll contentContainerStyle={{ padding: SPACE.screen, gap: 18, paddingBottom: 48 }}>
        <View style={{ gap: 6 }}>
          <Txt variant="small" tone="pencil">
            {STORY_FORM_COPY.intro}
          </Txt>
        </View>
        <StoryForm onCreated={(id) => router.replace(`/write?story=${id}`)} />
      </KeyboardScroll>
    </Screen>
  );
}
