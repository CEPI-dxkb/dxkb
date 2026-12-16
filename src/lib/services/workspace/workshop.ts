import { encodePathSegment } from "@/lib/url";

/**
 * The one public folder legacy BV-BRC lists as "BV-BRC Workshop" in its file picker. Its owner is
 * a legacy `@patricbrc.org` account, so the path is a literal, never built from the signed-in
 * user's realm, and this module stays free of component imports for the navbar.
 */
const workshopOwner = "ARWattam@patricbrc.org";
const workshopFolderName = "BV-BRC Workshop";

export const workshopWorkspacePath = `/${workshopOwner}/${workshopFolderName}`;

/** The workspace browser's read-only public route for the same folder. */
export const workshopBrowserHref = `/workspace/public/${encodePathSegment(workshopOwner)}/${encodePathSegment(workshopFolderName)}`;
