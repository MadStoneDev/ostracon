"use client";

/** "I accept the Terms and Privacy Policy". The links open in a new tab. */
export default function TermsCheckbox({
  checked,
  onChange,
  disabled,
  id = "accept-terms",
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  id?: string;
}) {
  return (
    <div className="flex items-start gap-3">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        disabled={disabled}
        required
        className="mt-0.5 h-5 w-5 flex-shrink-0 accent-coral-ink"
      />
      <label htmlFor={id} className="text-ui text-ink">
        I accept the{" "}
        <a
          href="/terms-of-service"
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-coral-ink underline underline-offset-2 hover:no-underline"
        >
          Terms of Service
        </a>{" "}
        and{" "}
        <a
          href="/privacy-policy"
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-coral-ink underline underline-offset-2 hover:no-underline"
        >
          Privacy Policy
        </a>
        .
      </label>
    </div>
  );
}
