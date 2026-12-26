// Build-time presentation choices. Servers still authorize every RPC and tool request.
export const features = {
  brandMark: true,
  git: true,
  codeReview: true,
  navigation: { pullRequests: true, issues: true, usage: true, wrapped: false },
  tools: { projectScripts: true, openInEditor: true, customFrontend: true, triage: false },
  hiddenSettings: [] as string[],
  intelligenceUi: true,
  artifacts: true,
};

export function productVisibility(config = features) {
  const review = config.git && config.codeReview;
  const navigation = {
    ...config.navigation,
    pullRequests: review && config.navigation.pullRequests,
  };
  const hidden = new Set(config.hiddenSettings);
  // Both the settings landing page and the attribution / license path must be reachable.
  hidden.delete("/settings/general");
  hidden.delete("/settings/about");
  if (!config.git) {
    hidden.add("/settings/source-control");
    hidden.add("/settings/worktrees");
  }
  if (!review) hidden.add("/settings/diffs");
  const details: Readonly<Record<string, boolean>> = {
    workspace: config.git,
    branch: config.git,
    gitActions: config.git,
    repositories: config.git,
    changes: review,
    scripts: config.tools.projectScripts,
    openIn: config.tools.openInEditor,
    usage: navigation.usage,
  };
  return {
    navigation,
    review,
    setting: (path: string) => !hidden.has(path),
    detail: (id: string) => details[id] !== false,
  };
}

export const visible = productVisibility();

// Per-device defaults. Explicit pins still pass through the product gates above.
export const developerDetails: ReadonlySet<string> = new Set([
  "workspace",
  "openIn",
  "scripts",
  "branch",
  "gitActions",
  "repositories",
  "changes",
  "servers",
]);
export const developerSettings: ReadonlySet<string> = new Set([
  "/settings/diffs",
  "/settings/source-control",
  "/settings/worktrees",
]);
