import { OPTIONAL_NAVIGATION_ENTRIES } from "@t3tools/client-runtime/navigation-entries";
import * as Schema from "effect/Schema";
import { useClientSettings } from "./useSettings";
import { useLocalStorage } from "./useLocalStorage";

const HiddenNavigationEntries = Schema.Array(Schema.Literals(OPTIONAL_NAVIGATION_ENTRIES));
const DEFAULT_HIDDEN_ENTRIES: typeof HiddenNavigationEntries.Type = [];

export function useHiddenNavigationEntries() {
  const developerTools = useClientSettings((settings) => settings.suyoDeveloperTools);
  // The original preference belongs to the expanded workbench. Pins in the two views are independent.
  const [standard, setStandard] = useLocalStorage(
    "suyo.standard.hiddenNavigationEntries",
    OPTIONAL_NAVIGATION_ENTRIES,
    HiddenNavigationEntries,
  );
  const [expanded, setExpanded] = useLocalStorage(
    "t3code.hiddenNavigationEntries",
    DEFAULT_HIDDEN_ENTRIES,
    HiddenNavigationEntries,
  );
  const standardChanged = OPTIONAL_NAVIGATION_ENTRIES.some((entry) => !standard.includes(entry));
  return {
    hidden: developerTools ? expanded : standard,
    setHidden: developerTools ? setExpanded : setStandard,
    changed: developerTools ? expanded.length > 0 : standardChanged,
    reset: () => (developerTools ? setExpanded([]) : setStandard(OPTIONAL_NAVIGATION_ENTRIES)),
    hasOverrides: standardChanged || expanded.length > 0,
    resetAll: () => {
      setExpanded([]);
      setStandard(OPTIONAL_NAVIGATION_ENTRIES);
    },
  };
}
