import { useEffect, useState } from "react";
import { friendlyError } from "@/api/http";
import { storiesApi } from "@/api/stories";
import { IconBell, IconBellCheck } from "@/components/icons";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { useSession } from "@/state/accounts";

/**
 * Follow a story for new chapters (StoryContents.dc.html, as the web's
 * follow-story-button.tsx): coral "Follow story" with a bell, or an
 * outlined "Following" with bell-check. `onChange` hears the new state
 * (the contents page's follower count).
 */
export function FollowStoryButton({
  storyId,
  initialFollowing,
  onChange,
}: {
  storyId: string;
  initialFollowing: boolean;
  onChange?: (following: boolean) => void;
}) {
  const { api } = useSession();
  const toast = useToast();
  const [following, setFollowing] = useState(initialFollowing);
  useEffect(() => setFollowing(initialFollowing), [initialFollowing]);

  async function toggle() {
    haptics.selection();
    const next = !following;
    setFollowing(next);
    onChange?.(next);
    try {
      await (next ? storiesApi.follow(api, storyId) : storiesApi.unfollow(api, storyId));
      toast(next ? "Following: you'll hear about new chapters" : "Unfollowed");
    } catch (e) {
      setFollowing(!next);
      onChange?.(!next);
      toast(friendlyError(e));
    }
  }

  return (
    <Button
      label={following ? "Following" : "Follow story"}
      kind={following ? "secondary" : "coral"}
      size="lg"
      icon={following ? IconBellCheck : IconBell}
      accessibilityLabel={following ? "Following this story. Tap to unfollow" : "Follow this story for new chapters"}
      onPress={toggle}
    />
  );
}
