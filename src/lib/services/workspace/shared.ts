import { httpWorkspaceRepository } from "./adapters/http-workspace-repository";

export type WorkspaceGetResult = unknown[];

export async function getWorkspaceMetadata(
  objectPaths: string[],
  options?: { silent?: boolean },
): Promise<WorkspaceGetResult> {
  if (objectPaths.length === 0) return [];
  const result = await httpWorkspaceRepository.getRaw(objectPaths, {
    metadataOnly: true,
    silent: options?.silent,
  });
  return (result ?? []) as WorkspaceGetResult;
}
