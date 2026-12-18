import { z } from "zod";
import { spreadsheetMime } from "./picker";
import { SheetsSessionExpired } from "./sheets";
import { DataError } from "./snapshot";

const result = z.object({
  files: z.array(
    z.object({
      id: z.string().regex(/^[\w-]{15,200}$/),
      name: z.string(),
      mimeType: z.string(),
      capabilities: z.object({ canEdit: z.boolean().optional() }).optional(),
    }),
  ),
  nextPageToken: z.string().optional(),
});
export type AuthorizedSheets = Awaited<ReturnType<typeof authorizedSheets>>;

// Only call on an explicit request. The validated drive.file token limits
// the response to files this app already has permission to use.
export async function authorizedSheets(token: string, pageToken?: string) {
  const params = new URLSearchParams({
    q: "trashed = false and mimeType = '" + spreadsheetMime + "'",
    fields: "nextPageToken,files(id,name,mimeType,capabilities(canEdit))",
    orderBy: "modifiedTime desc",
    pageSize: "25",
    spaces: "drive",
  });
  if (pageToken) params.set("pageToken", pageToken);
  const response = await fetch(
    "https://www.googleapis.com/drive/v3/files?" + params,
    {
      headers: { Authorization: "Bearer " + token },
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
    },
  );
  if (response.status === 401)
    throw new SheetsSessionExpired("Sign in again to renew Google access.");
  if (!response.ok)
    throw new DataError(
      "Could not list authorized spreadsheets. Check that Google Drive API is enabled, or paste the existing sheet URL.",
    );
  const page = result.parse(await response.json());
  return {
    files: page.files.filter(
      (file) =>
        file.mimeType === spreadsheetMime &&
        file.capabilities?.canEdit === true,
    ),
    next: page.nextPageToken,
  };
}
