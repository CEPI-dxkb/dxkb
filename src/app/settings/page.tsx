"use client";

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";

import { RetryAlert } from "@/components/errors/retry-alert";
import { Skeleton } from "@/components/ui/skeleton";
import { ProfileForm } from "@/components/settings/profile-form";
import { PreferencesForm } from "@/components/settings/preferences-form";
import { PasswordChangeForm } from "@/components/settings/password-change-form";
import { useRetryKeepingError } from "@/components/views/use-retry-keeping-error";

import { getProfile } from "@/lib/auth/client";
import { useAuth } from "@/lib/auth/provider";
import type { UserProfile } from "@/lib/auth/types";

export default function SettingsPage() {
  const { user, isSessionUnverified } = useAuth();
  const router = useRouter();
  const {
    data: profile,
    error,
    isLoading,
    isFetching,
    refetch,
  } = useQuery<UserProfile>({
    queryKey: ["user-profile"],
    queryFn: getProfile,
  });
  const profileRetry = useRetryKeepingError({
    error,
    isFetching,
    // `<AuthBoundary>` is fed by the root layout's `getCurrentUser()`, which a
    // client refetch does not reach, so when the session was unverified a
    // successful Retry re-renders the server components.
    refetch: async () => {
      const result = await refetch();
      if (isSessionUnverified && result.isSuccess) router.refresh();
    },
  });

  if (isLoading && !profileRetry.error) {
    return (
      <div className="grid gap-6">
        <Skeleton className="h-120 w-full rounded-xl" />
        <Skeleton className="h-80 w-full rounded-xl" />
      </div>
    );
  }

  // A failed refetch keeps the profile already loaded; only a profile that
  // never arrived replaces the forms.
  if (!profile) {
    return (
      <div className="grid gap-6">
        <h1 className="text-2xl font-bold">User Settings</h1>
        <RetryAlert
          title="Could not load your profile"
          error={profileRetry.error}
          fallback={
            user?.sessionUnverifiedReason ??
            "The profile service returned no profile."
          }
          retrying={profileRetry.retrying}
          onRetry={profileRetry.retry}
        />
      </div>
    );
  }

  return (
    <div className="grid gap-6">
      <h1 className="text-2xl font-bold">User Settings</h1>
      <ProfileForm profile={profile} />
      <PreferencesForm profile={profile} />
      <PasswordChangeForm />
    </div>
  );
}
