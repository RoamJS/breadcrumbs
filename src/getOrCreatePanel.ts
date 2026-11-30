import { DEFAULT_PANEL_POSITION, PanelPosition } from "~/panelPosition";

export const PANEL_ID = "roam-breadcrumbs-panel";

const getPanelParent = ({
  position,
}: {
  position: PanelPosition;
}): HTMLElement | null => {
  // The top bar lives outside Roam's React tree so layout changes never reconcile it away.
  if (position === "top") return document.body;

  // Keep extension DOM out of the sibling list Roam reconciles on sidebar toggles.
  const spacer = document.querySelector(".rm-topbar .rm-topbar__left-spacer");
  return spacer instanceof HTMLElement ? spacer : null;
};

const createPanel = (): HTMLElement => {
  const panel = document.createElement("div");
  panel.id = PANEL_ID;

  const content = document.createElement("div");
  content.className = "breadcrumbs-content";
  panel.appendChild(content);
  return panel;
};

const getOrCreatePanel = ({
  position = DEFAULT_PANEL_POSITION,
}: { position?: PanelPosition } = {}): HTMLElement | null => {
  const parent = getPanelParent({ position });
  const existingPanel = document.getElementById(PANEL_ID);

  if (existingPanel instanceof HTMLElement) {
    if (existingPanel.parentElement === parent) return existingPanel;

    // A panel left in the wrong place would render unstyled until the next navigation.
    if (!parent) {
      existingPanel.remove();
      return null;
    }

    existingPanel.dataset.position = position;
    parent.appendChild(existingPanel);
    return existingPanel;
  }

  if (!parent) return null;

  const panel = createPanel();
  panel.dataset.position = position;
  parent.appendChild(panel);
  return panel;
};

export default getOrCreatePanel;
