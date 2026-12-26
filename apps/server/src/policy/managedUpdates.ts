import { product, updateFeedUrl } from "@suyo/product";
import {
  managedNightlyDeniedMessage,
  managedUpdatesMessage,
  type ManagedPolicyDocument,
} from "@t3tools/contracts/managedPolicy";
import type { CliReleaseChannel } from "@t3tools/shared/cliRelease";

/** A product build can only install from its configured feed. Managed policy may restrict it further. */
export function managedUpdateMirror(document: ManagedPolicyDocument | undefined) {
  const feedUrl = updateFeedUrl();
  return feedUrl ? { organization: document?.organization ?? product.name, feedUrl } : undefined;
}

/**
 * Why the managed policy refuses an update a user or maintainer asked for, or `undefined` when it
 * allows it. Background downloads follow the same limits as explicit requests.
 * Pass `targetChannel` when the caller picks the release; the desktop app gates its own channel.
 */
export function managedUpdateRefusal(
  document: ManagedPolicyDocument | undefined,
  targetChannel?: CliReleaseChannel,
): string | undefined {
  const updates = document?.limits?.updates;
  const feedUrl = updateFeedUrl();
  if (!feedUrl || (updates?.feedUrl && updates.feedUrl !== feedUrl))
    return `${product.name} updates are disabled.`;
  if (document === undefined || updates === undefined) return undefined;
  if (updates.mode === "off") return managedUpdatesMessage(document.organization);
  if (updates.allowNightly === false && targetChannel !== undefined && targetChannel !== "stable") {
    return managedNightlyDeniedMessage(document.organization);
  }
  return undefined;
}
