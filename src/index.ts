import { OnloadArgs } from "roamjs-components/types/native";
import runExtension from "roamjs-components/util/runExtension";
import openBlockInSidebar from "roamjs-components/writes/openBlockInSidebar";
import getOrCreatePanel, { PANEL_ID } from "~/getOrCreatePanel";
import {
  DEFAULT_PANEL_POSITION,
  PANEL_POSITION_LABELS,
  PanelPosition,
  TOP_LAYOUT_CLASS,
  parsePanelPosition,
  readSelectValue,
  setTopLayout,
} from "~/panelPosition";

type LocationType = "page" | "block";

type Location = {
  type: LocationType;
  uid: string;
};

type BreadcrumbItem = {
  uid: string;
  type: LocationType;
  title: string;
};

type ExtensionSettings = {
  maxBreadcrumbs: number;
  truncateLength: number;
  position: PanelPosition;
};

const DEFAULT_SETTINGS: ExtensionSettings = {
  maxBreadcrumbs: 8,
  truncateLength: 25,
  position: DEFAULT_PANEL_POSITION,
};

const TOP_BAR_HEIGHT_PX = 32;

const UI_IDS = {
  panel: PANEL_ID,
  styles: "roam-breadcrumbs-styles",
} as const;

const UI_SELECTORS = {
  content: ".breadcrumbs-content",
} as const;

let breadcrumbHistory: BreadcrumbItem[] = [];
let currentLocation: Location | null = null;
let hashChangeListener: (() => void) | null = null;
let navigationSeq = 0;
let activePosition: PanelPosition = DEFAULT_PANEL_POSITION;

const parsePositiveInteger = ({
  value,
  fallback,
}: {
  value: unknown;
  fallback: number;
}): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
};

const readSettings = ({
  extensionAPI,
}: {
  extensionAPI: OnloadArgs["extensionAPI"];
}): ExtensionSettings => ({
  maxBreadcrumbs: parsePositiveInteger({
    value: extensionAPI.settings.get("maxBreadcrumbs"),
    fallback: DEFAULT_SETTINGS.maxBreadcrumbs,
  }),
  truncateLength: parsePositiveInteger({
    value: extensionAPI.settings.get("truncateLength"),
    fallback: DEFAULT_SETTINGS.truncateLength,
  }),
  position: parsePanelPosition(extensionAPI.settings.get("position")),
});

const getLocationFromHash = (): Location | null => {
  const hash = window.location.hash;

  const blockMatch = hash.match(/\/page\/[^?]+\?.*block=([a-zA-Z0-9_-]+)/);
  if (blockMatch?.[1]) {
    return { type: "block", uid: blockMatch[1] };
  }

  const pageMatch = hash.match(/\/page\/([a-zA-Z0-9_-]+)/);
  if (pageMatch?.[1]) {
    return { type: "page", uid: pageMatch[1] };
  }

  return null;
};

const extractFirstString = ({ result }: { result: unknown }): string | null => {
  if (!Array.isArray(result) || !Array.isArray(result[0])) return null;
  const firstValue = result[0][0];
  return typeof firstValue === "string" ? firstValue : null;
};

const queryPageTitle = async ({
  uid,
}: {
  uid: string;
}): Promise<string | null> => {
  const pageResult = await window.roamAlphaAPI.q(`
    [:find ?title
     :where [?e :block/uid "${uid}"]
            [?e :node/title ?title]]
  `);

  return extractFirstString({ result: pageResult });
};

const queryBlockString = async ({
  uid,
}: {
  uid: string;
}): Promise<string | null> => {
  const blockResult = await window.roamAlphaAPI.q(`
    [:find ?string
     :where [?e :block/uid "${uid}"]
            [?e :block/string ?string]]
  `);

  const blockString = extractFirstString({ result: blockResult });
  if (blockString === null) return null;
  return blockString || "(empty block)";
};

const getBreadcrumbItemByUid = async ({
  uid,
}: {
  uid: string;
}): Promise<BreadcrumbItem | null> => {
  const pageTitle = await queryPageTitle({ uid });
  if (pageTitle) {
    return {
      uid,
      type: "page",
      title: pageTitle,
    };
  }

  const blockString = await queryBlockString({ uid });
  if (!blockString) return null;

  return {
    uid,
    type: "block",
    title: blockString,
  };
};

const stripMarkdown = ({ text }: { text: string }): string =>
  text
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/_([^_]+)_/g, "$1")
    .replace(/~~([^~]+)~~/g, "$1")
    .replace(/\[\[([^\]]+)\]\]/g, "$1")
    .replace(/\(\(([^)]+)\)\)/g, "->")
    .replace(/```[^`]*```/g, "[code]")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[.*?\]\(.*?\)/g, "[img]")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/{{.*?}}/g, "")
    .replace(/#\[\[([^\]]+)\]\]/g, "#$1")
    .trim();

const truncateText = ({
  text,
  maxLength,
}: {
  text: string;
  maxLength: number;
}): string => {
  const cleaned = stripMarkdown({ text });
  if (cleaned.length <= maxLength) return cleaned;
  return `${cleaned.slice(0, maxLength - 1)}...`;
};

const openInMainWindow = ({
  uid,
  type,
}: {
  uid: string;
  type: LocationType;
}): void => {
  if (type === "page") {
    window.roamAlphaAPI.ui.mainWindow.openPage({ page: { uid } });
    return;
  }

  window.roamAlphaAPI.ui.mainWindow.openBlock({ block: { uid } });
};

const navigateTo = ({
  uid,
  type,
  inSidebar,
}: {
  uid: string;
  type: LocationType;
  inSidebar: boolean;
}): void => {
  if (inSidebar) {
    openBlockInSidebar(uid);
    return;
  }

  openInMainWindow({ uid, type });
};

const createSeparatorElement = (): HTMLSpanElement => {
  const separator = document.createElement("span");
  separator.className = "breadcrumb-separator";
  separator.textContent = ">";
  return separator;
};

const createBreadcrumbElement = ({
  item,
  isCurrent,
  truncateLength,
}: {
  item: BreadcrumbItem;
  isCurrent: boolean;
  truncateLength: number;
}): HTMLSpanElement => {
  const element = document.createElement("span");
  const typeClass =
    item.type === "page" ? "breadcrumb-page" : "breadcrumb-block";

  element.className =
    `breadcrumb-item ${typeClass} ${isCurrent ? "breadcrumb-current" : ""}`.trim();
  element.textContent = truncateText({
    text: item.title,
    maxLength: truncateLength,
  });
  element.title = stripMarkdown({ text: item.title });
  element.style.maxWidth = `${Math.max(truncateLength, 20)}ch`;
  element.addEventListener("mousedown", (event: MouseEvent) => {
    if (event.shiftKey) {
      event.preventDefault();
    }
  });

  if (!isCurrent) {
    element.addEventListener("click", (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.shiftKey) {
        // handle shift+click selecting text
        window.getSelection()?.removeAllRanges();
      }
      navigateTo({
        uid: item.uid,
        type: item.type,
        inSidebar: event.shiftKey,
      });
    });
  }

  return element;
};

const applyPanelPosition = ({
  position,
}: {
  position: PanelPosition;
}): HTMLElement | null => {
  activePosition = position;
  const panel = getOrCreatePanel({ position });
  setTopLayout({ enabled: position === "top" && panel !== null });
  return panel;
};

const getContentContainer = ({
  position,
}: {
  position: PanelPosition;
}): HTMLElement | null => {
  const panel = applyPanelPosition({ position });
  if (!panel) return null;

  const content = panel.querySelector(UI_SELECTORS.content);
  return content instanceof HTMLElement ? content : null;
};

const renderBreadcrumbs = ({
  truncateLength,
  position,
}: {
  truncateLength: number;
  position: PanelPosition;
}): void => {
  const content = getContentContainer({ position });
  if (!content) return;

  content.innerHTML = "";

  if (!breadcrumbHistory.length) {
    content.textContent = "No history yet";
    return;
  }

  const displayOrder = [...breadcrumbHistory].reverse();

  displayOrder.forEach((item, index) => {
    const isCurrent = index === displayOrder.length - 1;

    if (index > 0) {
      content.appendChild(createSeparatorElement());
    }

    content.appendChild(
      createBreadcrumbElement({ item, isCurrent, truncateLength }),
    );
  });
};

const updateBreadcrumbHistory = ({
  item,
  maxBreadcrumbs,
}: {
  item: BreadcrumbItem;
  maxBreadcrumbs: number;
}): void => {
  breadcrumbHistory = breadcrumbHistory.filter(
    (historyItem) => historyItem.uid !== item.uid,
  );
  breadcrumbHistory.unshift(item);

  const maxEntries = maxBreadcrumbs + 1;
  if (breadcrumbHistory.length > maxEntries) {
    breadcrumbHistory = breadcrumbHistory.slice(0, maxEntries);
  }
};

const handleNavigation = async ({
  maxBreadcrumbs,
  truncateLength,
}: ExtensionSettings): Promise<void> => {
  const mySeq = ++navigationSeq;
  const location = getLocationFromHash();
  if (!location) return;

  if (currentLocation?.uid === location.uid) return;

  const breadcrumbItem = await getBreadcrumbItemByUid({ uid: location.uid });
  if (mySeq !== navigationSeq) return;
  if (!breadcrumbItem) return;

  updateBreadcrumbHistory({ item: breadcrumbItem, maxBreadcrumbs });
  currentLocation = location;

  // Position may change while the lookup is pending; render with the latest selection.
  renderBreadcrumbs({ truncateLength, position: activePosition });
};

const injectStyles = (): void => {
  if (document.getElementById(UI_IDS.styles)) return;

  const styles = document.createElement("style");
  styles.id = UI_IDS.styles;
  styles.textContent = `
    #${UI_IDS.panel} {
      display: flex;
      align-items: center;
      padding: 0 12px;
      flex-grow: 1;
      min-width: 0;
      overflow: hidden;
    }

    #${UI_IDS.panel}[data-position="top"] {
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      z-index: 15;
      box-sizing: border-box;
      height: ${TOP_BAR_HEIGHT_PX}px;
      background-color: var(--roamjs-surface, #ffffff);
      border-bottom: 1px solid var(--roamjs-border, rgba(16, 22, 26, 0.15));
    }

    html.${TOP_LAYOUT_CLASS} .roam-body {
      margin-top: ${TOP_BAR_HEIGHT_PX}px;
      height: calc(100dvh - ${TOP_BAR_HEIGHT_PX}px);
    }

    .breadcrumbs-content {
      display: flex;
      align-items: center;
      gap: 4px;
      overflow: hidden;
      white-space: nowrap;
      font-size: 13px;
    }

    .breadcrumb-item {
      padding: 3px 8px;
      border-radius: 4px;
      cursor: pointer;
      transition: background-color 0.15s ease;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
      max-width: 200px;
      user-select: none;
      -webkit-user-select: none;
    }

    .breadcrumb-item:hover:not(.breadcrumb-current) {
      background-color: rgba(0, 0, 0, 0.08);
    }

    .breadcrumb-page {
      color: #137cbd;
      font-weight: 500;
    }

    .breadcrumb-block {
      color: #5c7080;
      font-style: italic;
    }

    .breadcrumb-block::before {
      content: "*";
      margin-right: 4px;
      opacity: 0.5;
    }

    .breadcrumb-current {
      background-color: rgba(19, 124, 189, 0.1);
      cursor: default;
    }

    .breadcrumb-separator {
      color: #8a9ba8;
      margin: 0 2px;
      user-select: none;
    }

    .bp3-dark #${UI_IDS.panel}[data-position="top"] {
      background-color: var(--roamjs-surface, #293742);
      border-bottom-color: var(--roamjs-border, rgba(16, 22, 26, 0.4));
    }

    .bp3-dark #${UI_IDS.panel} .breadcrumb-item:hover:not(.breadcrumb-current) {
      background-color: rgba(255, 255, 255, 0.1);
    }

    .bp3-dark #${UI_IDS.panel} .breadcrumb-page {
      color: #48aff0;
    }

    .bp3-dark #${UI_IDS.panel} .breadcrumb-block {
      color: #a7b6c2;
    }

    .bp3-dark #${UI_IDS.panel} .breadcrumb-current {
      background-color: rgba(72, 175, 240, 0.15);
    }

    .bp3-dark #${UI_IDS.panel} .breadcrumb-separator {
      color: #5c7080;
    }
  `;

  document.head.appendChild(styles);
};

const cleanup = (): void => {
  if (hashChangeListener) {
    window.removeEventListener("hashchange", hashChangeListener);
    hashChangeListener = null;
  }

  document.getElementById(UI_IDS.panel)?.remove();
  document.getElementById(UI_IDS.styles)?.remove();
  document.documentElement.classList.remove(TOP_LAYOUT_CLASS);

  breadcrumbHistory = [];
  currentLocation = null;
  navigationSeq = 0;
  activePosition = DEFAULT_PANEL_POSITION;
};

export default runExtension(async ({ extensionAPI }) => {
  extensionAPI.settings.panel.create({
    tabTitle: "Breadcrumbs",
    settings: [
      {
        id: "maxBreadcrumbs",
        name: "Max breadcrumbs",
        description: "Maximum number of previous locations to keep",
        action: {
          type: "input",
          placeholder: `${DEFAULT_SETTINGS.maxBreadcrumbs}`,
        },
      },
      {
        id: "truncateLength",
        name: "Truncate length",
        description: "Maximum breadcrumb label length before truncation",
        action: {
          type: "input",
          placeholder: `${DEFAULT_SETTINGS.truncateLength}`,
        },
      },
      {
        id: "position",
        name: "Position",
        description:
          "Inline shows breadcrumbs in the top bar. Top shows them in a full-width bar above the sidebars.",
        action: {
          type: "select",
          items: [PANEL_POSITION_LABELS.inline, PANEL_POSITION_LABELS.top],
          onChange: (event) => {
            renderBreadcrumbs({
              truncateLength: readSettings({ extensionAPI }).truncateLength,
              position: parsePanelPosition(readSelectValue(event)),
            });
          },
        },
      },
    ],
  });

  injectStyles();
  applyPanelPosition({ position: readSettings({ extensionAPI }).position });

  hashChangeListener = () => {
    const settings = readSettings({ extensionAPI });
    void handleNavigation(settings);
  };
  window.addEventListener("hashchange", hashChangeListener);

  const settings = readSettings({ extensionAPI });
  await handleNavigation(settings);

  return {
    unload: cleanup,
  };
});
