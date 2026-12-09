import { SignInForm } from "@/components/SignInForm";
import { Screen } from "@/components/ui";

export default function AddAccount() {
  return (
    <Screen edges={["top", "bottom"]}>
      <SignInForm mode="add" />
    </Screen>
  );
}
