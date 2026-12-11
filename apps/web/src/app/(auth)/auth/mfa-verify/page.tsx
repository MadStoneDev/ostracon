import { SystemHeading, SystemPage } from "@/components/system/system-page";
import { TWO_STEP } from "@ostracon/shared/account-copy";
import MfaVerifyForm from "./mfa-verify-form";

export const metadata = {
  title: "Two-step sign-in | Ostracon",
};

/** The two-step sign-in code, after the email code (the app's MfaForm says the same). */
export default function MfaVerifyPage() {
  return (
    <SystemPage logo="inline">
      <div className="flex w-full max-w-[22rem] flex-col gap-4">
        <SystemHeading title={TWO_STEP.name}>
          <p>{TWO_STEP.codeHint}</p>
        </SystemHeading>
        <MfaVerifyForm />
      </div>
    </SystemPage>
  );
}
