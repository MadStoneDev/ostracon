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
        className="mt-1 h-4 w-4 flex-shrink-0 accent-primary"
      />
      <label htmlFor={id} className="text-sm">
        I accept the{" "}
        <a
          href="/terms-of-service"
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary font-bold"
        >
          Terms of Service
        </a>{" "}
        and{" "}
        <a
          href="/privacy-policy"
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary font-bold"
        >
          Privacy Policy
        </a>
        .
      </label>
    </div>
  );
}
