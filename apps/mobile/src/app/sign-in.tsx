import { SignInForm } from "@/components/SignInForm";
import { Screen } from "@/components/ui";

export default function SignIn() {
  return (
    <Screen edges={["top", "bottom"]}>
      <SignInForm mode="first" />
    </Screen>
  );
}
