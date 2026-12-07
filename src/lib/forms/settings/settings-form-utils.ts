import * as z from "@/lib/zod-mini";

import type { ProfilePatch, UserProfile } from "@/lib/auth/types";

export const profileFormSchema = z.object({
  email: z.email("Invalid email address"),
  first_name: z.string().check(z.minLength(1, "First name is required")),
  middle_name: z.string(),
  last_name: z.string().check(z.minLength(1, "Last name is required")),
  affiliation: z.string(),
  organisms: z.string(),
  interests: z.string(),
});

export type ProfileFormData = z.infer<typeof profileFormSchema>;

export const passwordFormSchema = z
  .object({
    currentPassword: z
      .string()
      .check(z.minLength(1, "Current password is required")),
    newPassword: z
      .string()
      .check(z.minLength(8, "Password must be at least 8 characters")),
    confirmPassword: z
      .string()
      .check(z.minLength(1, "Please confirm your new password")),
  })
  .check(
    z.refine((data) => data.newPassword !== data.currentPassword, {
      error: "New password must be different from current password",
      path: ["newPassword"],
    }),
    z.refine((data) => data.newPassword === data.confirmPassword, {
      error: "Passwords do not match",
      path: ["confirmPassword"],
    }),
  );

export type PasswordFormData = z.input<typeof passwordFormSchema>;

const editableProfileFields = [
  "email",
  "first_name",
  "middle_name",
  "last_name",
  "affiliation",
  "organisms",
  "interests",
] as const;

export function buildProfilePatches(
  original: UserProfile,
  updated: ProfileFormData,
): ProfilePatch[] {
  const patches: ProfilePatch[] = [];

  for (const field of editableProfileFields) {
    const oldVal = original[field] ?? "";
    const newVal = updated[field];
    if (oldVal !== newVal) {
      patches.push({ op: "replace", path: `/${field}`, value: newVal });
    }
  }

  return patches;
}
