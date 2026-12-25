// Where the knowledge comes from and how it is credited (ADR-0044). Apart
// from knowledgeFile.ts because the chat panel shows the credit in the
// browser, which has no zlib.

export const WIKIVOYAGE_LICENSE = "CC BY-SA 4.0";
export const WIKIVOYAGE_LICENSE_URL =
  "https://creativecommons.org/licenses/by-sa/4.0/";
/** English Wikivoyage: the Chinese edition covers few Japanese or Korean cities. */
export const WIKIVOYAGE_BASE_URL = "https://en.wikivoyage.org/wiki/";

export function articleUrl(title: string): string {
  return WIKIVOYAGE_BASE_URL + encodeURIComponent(title.replace(/ /g, "_"));
}
