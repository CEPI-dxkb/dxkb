import { type ReactNode } from "react";
import { ExternalLink } from "lucide-react";
import { PageHeader } from "@/components/headers/page-header";
import { Badge } from "@/components/ui/badge";
import type { ServiceInfoPopup } from "@/types/services";
import { DialogInfoPopup } from "./dialog-info-popup";

interface ServiceHeaderProps {
  title: string;
  description: ReactNode;
  infoPopupTitle?: string;
  infoPopupDescription?: string;
  infoPopupSections?: ServiceInfoPopup["sections"];
  quickReferenceGuide?: string;
  tutorial?: string;
  instructionalVideo?: string;
  version?: string;
  isHeader?: boolean;
}

interface ResourceLink {
  href: string;
  label: string;
}

export function ServiceHeader({
  title,
  description,
  infoPopupTitle,
  infoPopupDescription,
  infoPopupSections,
  quickReferenceGuide,
  tutorial,
  instructionalVideo,
  version,
}: ServiceHeaderProps) {
  const resourceLinks: ResourceLink[] = [
    ...(quickReferenceGuide
      ? [{ href: quickReferenceGuide, label: "Quick Reference Guide" }]
      : []),
    ...(tutorial ? [{ href: tutorial, label: "Tutorial" }] : []),
    ...(instructionalVideo
      ? [{ href: instructionalVideo, label: "Instructional Video" }]
      : []),
  ];

  return (
    <PageHeader
      variant="plain"
      entityType="Service"
      title={title}
      info={
        infoPopupTitle && infoPopupDescription ? (
          <DialogInfoPopup
            title={infoPopupTitle}
            description={infoPopupDescription}
            sections={infoPopupSections}
            isHeader={true}
          />
        ) : undefined
      }
      meta={version ? <Badge variant="default">{version}</Badge> : undefined}
      description={
        // Keeps the old 16px description; PageHeader's own wrapper is `text-sm`.
        // No `mb-4`: the old description's `mb-4` collapsed into the header's
        // `mb-6` (24px below, not 40), and the plain variant's `mb-6` is that 24px.
        <p className="text-base">
          {description}
          {resourceLinks.length > 0 && (
            <>
              <br />
              For more information, please see the{" "}
              {resourceLinks.map((link, index) => (
                <span key={link.label}>
                  {index > 0 && index < resourceLinks.length - 1 && ", "}
                  {index > 0 && index === resourceLinks.length - 1 && (resourceLinks.length > 2 ? ", and " : " and ")}
                  <a
                    href={link.href}
                    target="_blank"
                    rel="noopener"
                    className="inline-flex items-center text-link hover:underline dark:hover:text-foreground"
                  >
                    {link.label}
                    <ExternalLink className="ml-1 size-3" />
                  </a>
                </span>
              ))}
              .
            </>
          )}
        </p>
      }
    />
  );
}
