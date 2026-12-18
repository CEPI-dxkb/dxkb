"use client";

import dynamic from "next/dynamic";

// Signed-in navbar widgets load only for authenticated sessions.
export const JobStatusPill = dynamic(
  () =>
    import("@/components/jobs/job-status-pill").then(
      (module) => module.JobStatusPill,
    ),
  { ssr: false },
);

export const CopilotLauncher = dynamic(
  () =>
    import("@/components/copilot/copilot-launcher").then(
      (module) => module.CopilotLauncher,
    ),
  { ssr: false },
);

function AvatarPlaceholder() {
  return <div className="size-9 shrink-0" aria-hidden="true" />;
}

export const UserAvatarDropdown = dynamic(
  () =>
    import("@/components/navbars/user-avatar-dropdown").then(
      (module) => module.UserAvatarDropdown,
    ),
  { ssr: false, loading: AvatarPlaceholder },
);
