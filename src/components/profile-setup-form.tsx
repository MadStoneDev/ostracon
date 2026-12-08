"use client";

import { useState } from "react";
import { useToast } from "@/hooks/use-toast";

import { updateProfileSetup } from "@/app/(private)/profile/setup/actions";
import { MAX_DISPLAY_NAME_LENGTH } from "@/lib/display-name";
import { YearDatePicker } from "@/components/ui/year-date-picker";
import TermsCheckbox from "@/components/legal/terms-checkbox";
import { IconCircleCheckFilled, IconCircleXFilled, IconLoader2 } from "@tabler/icons-react";

export default function ProfileSetupForm() {
  const { toast } = useToast();
  const [username, setUsername] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [loading, setLoading] = useState(false);
  const [usernameAvailable, setUsernameAvailable] = useState<boolean | null>(
    null,
  );
  const [usernameChecking, setUsernameChecking] = useState(false);

  // Existing username validation
  const usernamePattern = /^[a-zA-Z0-9_]{3,30}$/;
  const isUsernameFormatValid = usernamePattern.test(username);

  // Existing username check method
  const checkUsername = async (username: string) => {
    if (!isUsernameFormatValid) {
      setUsernameAvailable(null);
      return;
    }

    setUsernameChecking(true);

    try {
      const response = await fetch(
        `/api/check-username?username=${encodeURIComponent(username)}`,
      );
      const data = await response.json();
      setUsernameAvailable(data.available);
    } catch (error) {
      console.error("Error checking username:", error);
      setUsernameAvailable(null);
    } finally {
      setUsernameChecking(false);
    }
  };

  // Existing handleUsernameChange method
  const handleUsernameChange = (value: string) => {
    setUsername(value);

    const timeoutId = setTimeout(() => {
      if (value && isUsernameFormatValid) {
        checkUsername(value);
      } else {
        setUsernameAvailable(null);
      }
    }, 500);

    return () => clearTimeout(timeoutId);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Validate username
    if (!isUsernameFormatValid) {
      toast({
        title: "Invalid Username",
        description:
          "Username must be 3-30 characters and contain only letters, numbers, and underscores.",
        variant: "destructive",
      });
      return;
    }

    // Validate date of birth
    if (!dateOfBirth) {
      toast({
        title: "Missing Date of Birth",
        description: "Please enter your date of birth.",
        variant: "destructive",
      });
      return;
    }

    if (!acceptedTerms) {
      toast({
        title: "Terms not accepted",
        description:
          "Please accept the Terms of Service and Privacy Policy to continue.",
        variant: "destructive",
      });
      return;
    }

    setLoading(true);

    try {
      const result = await updateProfileSetup({
        username,
        displayName: displayName.trim() || undefined,
        dateOfBirth,
        bio: bio.trim() || undefined,
        acceptedTerms,
      });

      if (result.success) {
        toast({
          title: "Profile Updated",
          description: "Your profile has been set up successfully.",
          variant: "default",
        });
        // Redirect will be handled by the server action
      } else {
        toast({
          title: "Error",
          description: result.error || "Failed to update profile.",
          variant: "destructive",
        });
      }
    } catch (error) {
      console.error("Profile setup error:", error);
      toast({
        title: "Error",
        description: "Something went wrong. Please try again.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-md mt-6">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="username" className="block text-sm font-medium">
            Username
          </label>
          <div className="mt-1 relative">
            <input
              id="username"
              type="text"
              required
              value={username}
              onChange={(e) => handleUsernameChange(e.target.value)}
              className={`block w-full rounded-md border shadow-sm py-2 px-3 
                        bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 
                        focus:outline-none focus:ring-2 focus:ring-primary
                        ${
                          usernameAvailable === true
                            ? "border-green-500"
                            : usernameAvailable === false
                              ? "border-red-500"
                              : "border-gray-300 dark:border-gray-700"
                        }`}
              placeholder="cooluser123"
              disabled={loading}
              maxLength={30}
            />
            {usernameChecking && (
              <div className="absolute inset-y-0 right-0 flex items-center pr-3">
                <IconLoader2 size={20} strokeWidth={1.5} className="animate-spin text-gray-400" aria-hidden="true" />
              </div>
            )}
            {!usernameChecking && usernameAvailable === true && (
              <div className="absolute inset-y-0 right-0 flex items-center pr-3 text-green-500">
                <IconCircleCheckFilled size={20} aria-hidden="true" />
              </div>
            )}
            {!usernameChecking && usernameAvailable === false && (
              <div className="absolute inset-y-0 right-0 flex items-center pr-3 text-red-500">
                <IconCircleXFilled size={20} aria-hidden="true" />
              </div>
            )}
          </div>
          {/* Existing username validation messages */}
          <div className="mt-1">
            {!isUsernameFormatValid && username && (
              <p className="text-xs text-red-500">
                Username must be 3-30 characters and contain only letters,
                numbers, and underscores.
              </p>
            )}
            {usernameAvailable === false && (
              <p className="text-xs text-red-500">
                This username is already taken.
              </p>
            )}
            {usernameAvailable === true && (
              <p className="text-xs text-green-500">Username is available!</p>
            )}
          </div>
        </div>

        {/* Optional display name (migration 011) */}
        <div>
          <label htmlFor="displayName" className="block text-sm font-medium">
            Display name (Optional)
          </label>
          <input
            id="displayName"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="block w-full rounded-md border border-gray-300 shadow-sm py-2 px-3 
                       bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 
                       focus:outline-none focus:ring-2 focus:ring-primary"
            placeholder="Shown next to your @handle"
            maxLength={MAX_DISPLAY_NAME_LENGTH}
            autoComplete="nickname"
            disabled={loading}
            aria-describedby="displayName-hint"
          />
          <p id="displayName-hint" className="mt-1 text-xs opacity-70">
            Up to {MAX_DISPLAY_NAME_LENGTH} characters. Never shown on anonymous posts.
          </p>
        </div>

        {/* New date of birth input */}
        <div>
          <label htmlFor="dateOfBirth" className="block text-sm font-medium">
            Date of Birth
          </label>
          <YearDatePicker
            value={dateOfBirth ? new Date(dateOfBirth) : undefined}
            onChange={(date) => setDateOfBirth(date ? date.toISOString() : "")}
          />
        </div>

        {/* Optional bio input */}
        <div>
          <label htmlFor="bio" className="block text-sm font-medium">
            Bio (Optional)
          </label>
          <textarea
            id="bio"
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            className="block w-full rounded-md border border-gray-300 shadow-sm py-2 px-3 
                       bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 
                       focus:outline-none focus:ring-2 focus:ring-primary"
            placeholder="Tell us about yourself"
            maxLength={200}
            disabled={loading}
            rows={3}
          />
        </div>

        <TermsCheckbox
          checked={acceptedTerms}
          onChange={setAcceptedTerms}
          disabled={loading}
        />

        {/* Submit button */}
        <button
          type="submit"
          disabled={
            loading ||
            !isUsernameFormatValid ||
            usernameAvailable !== true ||
            !dateOfBirth ||
            !acceptedTerms
          }
          className="w-full py-2 px-4 border border-transparent rounded-md 
                   shadow-sm text-sm font-medium text-white bg-primary 
                   hover:bg-primary-dark focus:outline-none focus:ring-2 
                   focus:ring-offset-2 focus:ring-primary disabled:opacity-50"
        >
          {loading ? "Saving..." : "Complete Profile"}
        </button>
      </form>
    </div>
  );
}
