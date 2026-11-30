export type PanelPosition = "inline" | "top";

export const PANEL_POSITION_LABELS: Record<PanelPosition, string> = {
  inline: "Inline",
  top: "Top",
};

export const DEFAULT_PANEL_POSITION: PanelPosition = "inline";

export const TOP_LAYOUT_CLASS = "roam-breadcrumbs-top-layout";

export const parsePanelPosition = (value: unknown): PanelPosition =>
  value === PANEL_POSITION_LABELS.top ? "top" : DEFAULT_PANEL_POSITION;

// Roam passes the selected label for select settings, but the declared type is a change event.
export const readSelectValue = (value: unknown): unknown => {
  if (typeof value === "string") return value;
  if (typeof value !== "object" || value === null) return undefined;
  const target = (value as { target?: { value?: unknown } }).target;
  return target?.value;
};

export const setTopLayout = ({ enabled }: { enabled: boolean }): void => {
  document.documentElement.classList.toggle(TOP_LAYOUT_CLASS, enabled);
};
